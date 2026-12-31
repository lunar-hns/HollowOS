import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const go = (page, tab, sub) => page.evaluate(async ([t, s]) => {
  const S = await import('./js/state.js');
  S.state.activeTab = t; S.state.subTabs.vida = s; S.state.subTabs.routine = 'hoje';
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub]);
const st = (page, fn) => page.evaluate(async (src) => { const S = await import('./js/state.js'); return new Function('state', `return (${src})(state)`)(S.state); }, fn.toString());
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('pessoa: criar, falar hoje pela tela inicial, presente, momento com foto e apagar com desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  // O endereço antigo da seção continua valendo.
  await go(page, '07', 'pessoas');
  await page.click('[data-action="relacoes-add"]');
  await page.fill('#rel-n', 'Bia'); await page.check('#rel-track'); await page.fill('#rel-e', '7'); await page.click('#vg-save');
  assert.ok((await page.textContent('#app-main')).includes('Hora de falar'));

  await go(page, '01', 'hoje');
  await page.click('[data-action="day-left-open"]');
  await page.locator('.day-left-row', { hasText: 'Falar com Bia' }).click();
  const today = await page.evaluate(async () => (await import('./js/utils.js')).todayISO());
  assert.equal(await st(page, (s) => s.vida.people[0].lastContact), today);
  const mine = await page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => i.key.startsWith('relacoes_')).map((i) => i.done));
  assert.deepEqual(mine, [true]);
  await page.locator('.day-left-nav').click().catch(() => {});
  await page.evaluate(async () => (await import('./js/ui.js')).closeModal());

  await go(page, '07', 'relacoes');
  assert.ok((await page.textContent('#app-main')).includes('Falou hoje'));
  await page.click('.rel-talk');
  assert.equal(await st(page, (s) => s.vida.people[0].lastContact), '');

  await page.click('[data-action="relacoes-open"]');
  assert.equal(await page.locator('[data-action="relacoes-edit"]').count(), 0, 'abre em modo visualização padrão');
  await page.click('[data-action="vida-toggle-edit"]');
  const summary = (t) => page.locator('.vj-block > summary', { hasText: t });
  const add = (t) => page.locator('.fk-adds .fk-chip', { hasText: t }).click();
  assert.equal(await page.locator('.vj-block:visible').count(), 0, 'nada vazio ocupa a página');
  await add('presente');
  await page.fill('#qa-gifts', 'Vaso <i>azul</i>'); await page.press('#qa-gifts', 'Enter');
  await page.click('[data-action="relacoes-gift-step"]');
  assert.deepEqual(await st(page, (s) => s.vida.people[0].gifts.map((g) => [g.title, g.status])), [['Vaso <i>azul</i>', 'comprado']]);
  await add('Combinado');
  await page.fill('#qa-pending', 'Devolver o livro'); await page.click('.vj-add[data-kind="pending"]');
  await page.click('.vj-check');
  assert.equal(await st(page, (s) => s.vida.people[0].pending[0].done), true);
  await add('Gostos');
  await page.fill('#rel-f', 'sem lactose'); await page.click('#vg-save');
  assert.equal(await st(page, (s) => s.vida.people.length), 1);

  await add('Momento');
  await page.fill('#rel-t', 'Café na padaria');
  await page.setInputFiles('#rel-file', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForFunction(() => document.getElementById('rel-img').src.startsWith('data:image/'));
  await page.click('#vg-save');
  assert.equal(await st(page, (s) => s.vida.people[0].lastContact), today, 'momento de hoje conta como conversa');
  assert.ok(await fits(page));

  await page.click('[data-action="relacoes-edit"]'); await page.click('#vg-del');
  assert.equal(await st(page, (s) => s.vida.people.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.vida.people[0].moments.length), 1);

  await page.click('[data-action="relacoes-open"][data-id=""]');
  await summary('Receber gente').click();
  await page.click('[data-action="relacoes-guest"]');
  assert.ok((await page.textContent('#rel-guests')).includes('sem lactose'));
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('aniversário: parabéns na tela inicial e uma vez só na agenda, com dados da tela antiga', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    const { todayISO } = await import('./js/utils.js');
    state.vida.people = [{ id: 'p1', name: 'Ana', relation: 'Irmã', birthday: `1990${todayISO().slice(4)}`, everyDays: 0, notes: 'Gosta de chá', lastContact: '' }];
  });
  await go(page, '07', 'agenda');
  assert.equal((await page.textContent('#app-main')).split('Aniversário de Ana').length, 2);
  await page.evaluate(async () => {
    const { getModule } = await import('./js/services/registry.js');
    const { todayISO } = await import('./js/utils.js');
    const m = getModule('relacoes');
    m.toggle(m.today(todayISO())[0].id, todayISO());
  });
  await go(page, '07', 'relacoes');
  assert.ok((await page.textContent('#app-main')).includes('Parabéns ✓'));
  assert.deepEqual(errors, []);
  await ctx.close();
});
