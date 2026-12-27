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
const plus = (page, n) => page.evaluate(async (d) => { const { todayISO } = await import('./js/utils.js'); return (await import('./js/services/lifeModel.js')).addDays(todayISO(), d); }, n);
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const open = async (page, title) => { const add = page.locator('.fk-adds [data-reveal]', { hasText: { Orçamento: 'Gastos' }[title] || title }); if (await add.count()) return add.click(); const d = page.locator('.vj-block', { has: page.locator(`summary:has-text("${title}")`) }); if (!(await d.evaluate((el) => el.open))) await d.locator('summary').click(); };

test('viagem: criar, mala, reserva, gasto sem duplicar, roteiro de hoje e apagar com desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'viagens');
  await page.click('[data-action="viagens-add"]');
  await page.fill('#vj-t', 'Lisboa <b>com</b> a Ana');
  await page.fill('#vj-s', await plus(page, 1)); await page.fill('#vj-e', await plus(page, 4));
  await page.click('#vg-save');
  assert.ok((await page.textContent('.vj-title')).includes('<b>com</b>'));

  await page.fill('#qa-todo', 'Comprar passagem'); await page.press('#qa-todo', 'Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'qa-todo');
  assert.equal(await st(page, (s) => s.mods.viagens.trips[0].todo.length), 1);

  const start = await plus(page, 1);
  await page.evaluate(async (d) => { (await import('./js/state.js')).state.mods.viagens.trips[0].start = d; }, ''); await go(page, '07', 'viagens');
  await page.click('[data-action="viagens-idea"] >> nth=1');
  assert.equal(await st(page, (s) => s.mods.viagens.trips[0].todo.length), 2, 'sugestão entra num toque');
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.mods.viagens.trips[0].todo.length), 1);
  await page.evaluate(async (d) => { (await import('./js/state.js')).state.mods.viagens.trips[0].start = d; }, start); await go(page, '07', 'viagens');

  await open(page, 'Mala');
  await page.click('[data-action="viagens-pack-model"][data-id="praia"]');
  const n = await st(page, (s) => s.mods.viagens.trips[0].pack.length);
  await page.click('[data-action="viagens-pack-model"][data-id="praia"]');
  assert.equal(await st(page, (s) => s.mods.viagens.trips[0].pack.length), n);
  await page.locator('.vj-pack-item').first().click();

  await page.click('.fk-chip[data-action="viagens-book"]');
  await page.fill('#vj-t', 'Hotel'); await page.fill('#vj-c', 'ABC123XYZ'); await page.fill('#vj-w', 'javascript:alert(1)'); await page.click('#vg-save');
  assert.ok((await page.locator('.vj-row a').first().getAttribute('href')).startsWith('https://www.google.com/maps/'));

  await open(page, 'Orçamento');
  await page.click('[data-action="viagens-cost"]');
  await page.fill('#vj-a', '80'); await page.click('#vg-save');
  const where = () => st(page, (s) => [s.vida.money.entries.filter((e) => e.tripId).length, (s.mods.viagens.trips[0].costs || []).length]);
  assert.deepEqual(await where(), [1, 0]);
  await page.click('.vj-cost'); await page.uncheck('#vj-m'); await page.click('#vg-save');
  assert.deepEqual(await where(), [0, 1]);
  assert.equal(await st(page, (s) => s.mods.viagens.trips[0].costs[0].tripId), undefined);
  await page.click('.vj-cost'); await page.check('#vj-m'); await page.click('#vg-save');
  assert.deepEqual(await where(), [1, 0]);
  assert.ok(await fits(page));

  // Véspera: a mala cai na tela inicial. Agenda: ida, volta e reserva.
  const items = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => i.key.startsWith('viagens_')).map((i) => [i.title, i.sub, i.done]));
  assert.deepEqual(await items(), [['Fechar a mala', `1/${n}`, false]]);
  await go(page, '07', 'agenda');
  const agenda = await page.textContent('#app-main');
  ['Ida: Lisboa', 'Volta: Lisboa', 'Reserva: Hotel'].forEach((t) => assert.ok(agenda.includes(t), t));

  // Viagem começando hoje, com um plano para hoje: marcar no destaque da lista completa o item.
  await st(page, (s) => { const t = s.mods.viagens.trips[0]; const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); t.start = d.toISOString().slice(0, 10); t.plan = [{ id: 'p1', title: 'Castelo', date: t.start, time: '10:00', done: false }]; s.ui.openTripId = ''; });
  await go(page, '01', 'hoje');
  await page.click('[data-action="day-left-open"]');
  await page.locator('.day-left-row', { hasText: 'Roteiro de hoje' }).click();
  await page.click('.vj-hero-day .vj-check');
  assert.equal((await items())[0][2], true);

  await page.click('button.vj-hero-main');
  await page.click('[data-action="viagens-edit"]'); await page.click('#vg-del');
  assert.equal(await st(page, (s) => s.mods.viagens.trips.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.mods.viagens.trips.length), 1);
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await ctx.close();
});
