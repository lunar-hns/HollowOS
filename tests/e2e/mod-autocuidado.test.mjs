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
  S.state.activeTab = t; if (s) S.state.subTabs.vida = s;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub]);
const mod = (page) => page.evaluate(async () => (await import('./js/state.js')).state.mods.autocuidado);
const day = (page) => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => i.group === 'Autocuidado' || i.key === 'maint:rad_cabelo').map((i) => [i.key, i.sub, i.done]));

/** Tela inicial com a lista de tarefas inteira (ela dobra quando passa de 6 linhas). */
async function openHome(page) {
  await go(page, '01');
  const more = page.locator('[data-action="tasks-more"][aria-expanded="false"]');
  if (await more.count()) await more.click();
}

test('autocuidado: rotina, cuidado do dia na tela inicial, radar sem repetir e desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'autocuidado');

  // Rotina pronta do turno aberto e um passo marcado.
  const turn = await page.locator('details.ac-turn[open]').getAttribute('id');
  await page.click(`#${turn} [data-action="autocuidado-model"]`);
  await page.locator(`#${turn} [data-action="autocuidado-step"]`).first().click();
  assert.equal((await page.textContent(`#${turn} .ac-sum`)).trim(), '1/3');

  // Ordem pelo formulário.
  const first = (await mod(page)).steps[0].name;
  await page.locator(`#${turn} [data-action="autocuidado-step-edit"]`).first().click();
  await page.evaluate(() => { document.getElementById('ac-p').value = '3º'; });
  await page.click('#vg-save');
  assert.equal((await mod(page)).steps[2].name, first);

  // Cuidado novo a partir de uma ideia: vale hoje e marca direto na tela inicial.
  await page.click('[data-action="autocuidado-care-add"]');
  await page.click('[data-action="form-fill"]:has-text("Barba")');
  await page.click('#vg-save');
  await openHome(page);
  await page.click('[data-action="home-area"][data-id="corpo"]');
  const row = page.locator('.swipe-surface[data-action="day-toggle"][data-mod="autocuidado"]').first();
  if (!(await row.count())) await page.click('[data-action="tasks-more"]');
  await row.click();
  assert.equal((await mod(page)).cares[0].history.length, 1);
  assert.ok((await day(page)).some(([k, , done]) => k === 'autocuidado_cuidados' && done));

  // O "Lavar cabelo" antigo não ganha um gêmeo no cronograma.
  await go(page, '07', 'autocuidado');
  await page.click('#ac-mais > summary'); await page.click('[data-action="autocuidado-hair-model"]');
  assert.deepEqual((await mod(page)).cares.filter((c) => c.kind === 'cabelo').map((c) => c.name), ['Hidratar o cabelo', 'Nutrir o cabelo', 'Reconstruir o cabelo']);
  await page.click('[data-action="autocuidado-care"][data-id="rad_cabelo"]');
  assert.deepEqual((await day(page)).filter(([k]) => k === 'maint:rad_cabelo').map((x) => x[2]), [true]);

  // Apagar com desfazer.
  await page.click(`[data-action="autocuidado-care-edit"][data-id="${(await mod(page)).cares[0].id}"]`);
  await page.click('#vg-del');
  assert.equal((await mod(page)).cares.length, 3);
  await page.locator('.toast', { hasText: 'apagado' }).locator('.toast-undo-btn').click();
  assert.equal((await mod(page)).cares.length, 4);

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});
