import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const openSettings = (page, tab) => page.evaluate(async (t) => {
  const S = await import('./js/state.js'); S.state.ui.settingsTab = t;
  (await import('./js/services/settings.js')).openSettingsModal();
}, tab);

test('importar: mostra prévia, recusa arquivo estranho e só substitui ao confirmar', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  await openSettings(page, 'sync');

  await page.setInputFiles('[data-action="drive-import"]', { name: 'lista.json', mimeType: 'application/json', buffer: Buffer.from('{"compras":["pão"]}') });
  await page.waitForFunction(() => document.getElementById('toast-wrap')?.textContent.includes('não parece um backup'));

  const backup = { version: '6.0', routines: [], diet: { combos: [] }, diary: [{ id: 'd1', title: 'Do arquivo' }], inbox: [], updatedAt: '2026-01-01T10:00:00.000Z' };
  await page.setInputFiles('[data-action="drive-import"]', { name: 'hollowos_backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.waitForSelector('#import-confirm');
  const preview = await page.textContent('#modal-box');
  assert.ok(preview.includes('hollowos_backup.json'));
  assert.ok(preview.includes('Você tem mais'), 'avisa o que seria perdido');
  const before = await page.evaluate(async () => (await import('./js/state.js')).state.routines.length);
  assert.ok(before > 0, 'nada mudou ainda');

  await page.click('#import-confirm');
  await page.waitForFunction(async () => (await import('./js/state.js')).state.diary[0]?.id === 'd1');
  const reasons = await page.evaluate(async () => (await (await import('./js/services/localBackup.js')).listSnapshots()).map((s) => s.reason));
  assert.ok(reasons.includes('before-import'), 'cópia guardada antes');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('revisão semanal: compara semanas, salva e mostra o foco na semana seguinte', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const U = await import('./js/utils.js');
    for (let i = 0; i < 14; i++) {
      S.state.tracker.history[U.isoDaysAgo(i)] = { water: i < 7 ? 6 : 2, sleep: 7, routines: i < 7 ? 2 : 1, meds: 1, medsTotal: 1, meals: 3, workout: i % 2 === 0, study: i < 7 };
    }
    S.snapshotToday(); // sem depender do salvamento adiado, que nem sempre terminava a tempo
    // foco salvo numa semana anterior
    S.state.weeklyReviews = [{ week: '2000-01-03', focus: 'Dormir antes da meia-noite', savedAt: '2000-01-09T20:00:00Z' }];
    S.state.activeTab = '07'; S.state.subTabs.vida = 'dados';
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    app.render();
  });
  await page.waitForSelector('#review-title');
  const card = await page.textContent('.review-card');
  assert.ok(card.includes('Dormir antes da meia-noite'), 'foco da semana passada aparece');
  assert.ok(card.includes('▲'), 'mostra melhora em relação à semana anterior');

  // aos domingos o painel já vem aberto
  if (!await page.isVisible('#review-focus')) await page.click('.review-card details > summary');
  await page.fill('#review-focus', 'Treinar 3x');
  await page.click('[data-action="review-save"]');
  const saved = await page.evaluate(async () => (await import('./js/state.js')).state.weeklyReviews.at(-1));
  assert.equal(saved.focus, 'Treinar 3x');
  assert.equal(saved.metrics.routines, 12, 'hoje é recalculado do estado real (0 rotinas); 6 dias x 2');
  assert.ok((await page.textContent('.review-card')).includes('Atualizar revisão'));
  assert.ok(await page.isVisible('#review-focus'), 'o painel continua aberto depois de salvar');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('acessibilidade do modal: foco entra, fundo fica inerte e foco volta ao fechar', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  const opener = page.locator('[data-action="open-drive-modal"]').first();
  await opener.focus();
  await opener.press('Enter');
  await page.waitForFunction(() => !document.getElementById('modal-backdrop').classList.contains('hidden'));
  await page.waitForTimeout(150);
  const state1 = await page.evaluate(() => ({
    focusInside: document.getElementById('modal-box').contains(document.activeElement),
    mainInert: document.getElementById('app-main').hasAttribute('inert'),
    labelled: document.getElementById('modal-backdrop').getAttribute('aria-labelledby')
  }));
  assert.deepEqual(state1, { focusInside: true, mainInert: true, labelled: 'modal-title' });

  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.getElementById('modal-box').contains(document.activeElement)), true, 'Tab não sai do modal');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'));
  const state2 = await page.evaluate(() => ({
    action: document.activeElement?.dataset?.action,
    mainInert: document.getElementById('app-main').hasAttribute('inert')
  }));
  assert.deepEqual(state2, { action: 'open-drive-modal', mainInert: false });
  await ctx.close();
});

test('Configurações: nome e cidade salvam ao sair do campo; apagar tudo deixa limpo e tem desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const get = () => page.evaluate(async () => { const S = (await import('./js/state.js')).state; return [S.profile.name, S.userCity, S.courses.length, S.subs.length]; });
  await openSettings(page, 'perfil');
  await page.fill('#cfg-prof-name', 'Lu'); await page.press('#cfg-prof-name', 'Tab');
  await page.fill('#cfg-city', 'Recife, PE'); await page.press('#cfg-city', 'Tab');
  assert.deepEqual(await get(), ['Lu', 'Recife, PE', 2, 2]);
  await openSettings(page, 'aparencia');
  await page.click('[data-action="ui-geometry"][data-geom="sharp"]');
  await page.click('[data-action="open-wallpaper-studio"]');
  await page.waitForSelector('.wp-studio-page');
  await page.click('[data-action="wp-studio-mode"][data-mode="custom"]');
  await page.click('[data-action="wp-custom-style"][data-style="aurora"]');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.ui.wallpaper.mode), 'custom', 'criador de fundo aplica modo personalizado');
  await page.click('[data-action="wp-studio-back"]');
  await openSettings(page, 'sync');
  await page.click('[data-cfg-open="mais"] > summary');
  await page.click('[data-action="drive-reset"]');
  await page.click('#modal-confirm-yes');
  await page.click('.toast-undo-btn');
  assert.deepEqual(await get(), ['Lu', 'Recife, PE', 2, 2], 'desfazer devolve tudo');
  await openSettings(page, 'sync');
  await page.click('[data-action="drive-reset"]');
  await page.click('#modal-confirm-yes');
  await page.waitForFunction(() => document.getElementById('toast-wrap')?.textContent.includes('Tudo apagado'));
  assert.deepEqual(await get(), ['', '', 0, 0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});
