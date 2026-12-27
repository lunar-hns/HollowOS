import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });
const st = (page, fn) => page.evaluate(`(async () => { const S = (await import('./js/state.js')).state; return (${fn})(S); })()`);
const go = (page, tab) => page.evaluate(async (t) => {
  const { state } = await import('./js/state.js');
  Object.assign(state, { activeTab: t }); state.subTabs.vida = 'hoje';
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, tab);

test('Dieta, Treino, Mente e Vida cabem na tela sem rolar (celular do dono: 393 x 800)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => (await import('./js/modules/dietaPlanner.js')).autofillWeek('', {}));
  for (const tab of ['02', '04', '08', '07']) {
    await go(page, tab);
    await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    assert.ok(over <= (tab === '07' ? 90 : 4), `aba ${tab} passa ${over}px`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('preencher: responder, adiar, "Não uso" esconde a seção, desfazer remédios, e nada se repete', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const { page, errors } = await openApp(ctx, server.url);
  const one = async (id) => { await page.click('.fill-card-main'); await page.click(`[data-action="fill-one"][data-id="${id}"]`); };
  const save = () => page.click('[data-action="fill-save"]');

  await one('contas');
  await page.click('.fill-chip:has-text("Internet")'); await page.fill('[aria-label="Valor de Internet"]', '99,90');
  await page.click('.fill-chip:has-text("Aluguel")'); // entra antes na lista: o valor digitado fica com a Internet
  await save();
  assert.ok(await page.locator('.fill-step').isVisible(), 'falta o valor do aluguel');
  await page.fill('[aria-label="Valor de Aluguel"]', '1.200'); await save();
  assert.deepEqual(await st(page, (s) => s.subs.filter((x) => x.since).map((x) => [x.name, x.price])), [['Aluguel', 1200], ['Internet', 99.9]]);

  await one('pet'); await page.click('.fill-chip:has-text("Gato")'); await page.fill('#fl-a', '<b>Mel</b>'); await save();
  assert.equal(await st(page, (s) => s.mods.pet.pets[0].cares.length), 4);
  await one('viagens'); await page.click('[data-action="fill-none"]');
  assert.ok(await st(page, (s) => s.ui.hiddenMods.includes('viagens')));
  const meds = await st(page, (s) => s.healthGroups.flatMap((g) => g.items).length);
  await one('remedios'); await page.click('[data-action="fill-none"]');
  assert.equal(await st(page, (s) => s.healthGroups.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.healthGroups.flatMap((g) => g.items).length), meds);
  await one('casa'); await page.click('[data-action="fill-later"]');

  await page.click('.fill-card-main');
  const open = await page.$$eval('[data-action="fill-one"]', (l) => l.map((x) => x.dataset.id));
  assert.ok(!open.some((id) => ['contas', 'pet', 'viagens', 'remedios', 'casa'].includes(id)), open.join());
  await page.click('[data-action="fill-start"] >> nth=-1');
  for (const id of open) { assert.equal(await page.getAttribute('.fill-step', 'data-step'), id); await page.click('[data-action="fill-later"]'); }
  assert.equal(await page.locator('.fill-card').count(), 0, 'tudo adiado: o convite some');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cores por assunto acompanham o tema e a escolha vale na hora', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const tone = () => page.locator('.area-tile[data-id="casa"] .area-ring').evaluate((el) => getComputedStyle(el).color);
  const seen = [];
  for (const [themeId, tones] of [['obsidian', 'suaves'], ['ember', 'suaves'], ['obsidian', 'vivas'], ['ember', 'vivas']]) {
    await page.evaluate(async ([id, t]) => {
      const { state } = await import('./js/state.js');
      Object.assign(state.ui, { themeMode: 'manual', themeId: id, tones: t });
      (await import('./js/services/themes.js')).applyThemePreferences();
    }, [themeId, tones]);
    seen.push(await tone());
  }
  assert.notEqual(seen[0], seen[1], 'suaves mudam com o tema');
  assert.equal(seen[2], seen[3], 'vivas são fixas');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('rotina pronta em um toque com desfazer; curso com capa', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const { page, errors } = await openApp(ctx, server.url);
  const n = await st(page, (s) => s.routines.length);
  await page.click('[data-action="home-area"][data-id="rotinas"]');
  await page.click('[data-action="routine-models"]'); await page.click('[data-action="routine-model"] >> nth=0');
  assert.ok((await page.textContent('.rt-row.is-open')).includes('Manhã leve'));
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => s.routines.length), n);

  await go(page, '03');
  await page.click('[data-action="studies-sub"][data-sub="cursos"]'); await page.click('[data-action="course-add"]');
  await page.fill('#fcrs-n', 'Piano'); await page.click('[data-cvp-style="folder"]'); await page.click('[data-cvp-bg="rose"]');
  assert.ok((await page.textContent('#cvp-prev')).includes('Piano'));
  await page.click('#fcrs-save');
  assert.deepEqual(await st(page, (s) => { const c = s.courses.at(-1); return [c.name, c.coverStyle, c.coverBg]; }), ['Piano', 'folder', 'rose']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await ctx.close();
});
