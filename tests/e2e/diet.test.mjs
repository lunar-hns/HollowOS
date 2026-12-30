import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

async function openDiet(page, sub, ui = {}) {
  await page.evaluate(async ([s, u]) => {
    const S = await import('./js/state.js');
    Object.assign(S.state.ui, u);
    S.state.activeTab = '02'; S.state.subTabs.diet = s;
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  }, [sub, ui]);
}
const st = (page, fn) => page.evaluate(async (src) => { const S = await import('./js/state.js'); return new Function('state', `return (${src})(state)`)(S.state); }, fn.toString());

test('instalação nova: Hoje mostra o plano padrão com calorias coerentes', async () => {
  const ctx = await browser.newContext();
  // Quarta-feira: no fim de semana o plano padrão tem refeições em aberto de propósito.
  await ctx.clock.setFixedTime(new Date('2026-12-23T12:00:00'));
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'today');
  const rows = await page.locator('.diet-meal-card').count();
  assert.ok(rows >= 4);
  const text = await page.textContent('.diet-meal-list');
  assert.ok(!text.includes('Escolher prato'), 'o plano padrão aparece');
  const planned = await page.textContent('.page-diet-panel');
  const kcal = Number(planned.match(/Planejado: (\d+)/)?.[1] || 0);
  assert.ok(kcal > 800 && kcal < 3500, `planejado ${kcal}`);
  for (const sub of ['cardapio', 'plan', 'prep']) {
    await page.click(`.hub-tile[data-action="diet-sub"][data-sub="${sub}"]`);
    await page.click('[data-action="diet-sub"][data-sub="today"]');
  }
  await page.locator('.diet-meal-check-wrap').first().click();
  assert.equal(await page.locator('.diet-meal-card.is-done').count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('semana: sem lápis só visualiza; com lápis escolhe prato, ajusta porção, dia livre e copia', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'plan', { dietEditMode: false, dietWeekDay: 'Seg' });
  assert.equal(await page.locator('[data-action="diet-portion"]').count(), 0, 'sem controles de edição');

  await page.click('[data-action="diet-toggle-edit"]');
  await page.locator('.diet-row-main').first().click(); // abre o prato
  await page.click('[data-action="diet-slot-swap"]');   // trocar
  await page.fill('#diet-pick-q', 'cuscuz');
  await page.waitForSelector('[data-action="diet-pick"][data-id="c_cuscuz_ovo"]');
  await page.click('[data-action="diet-pick"][data-id="c_cuscuz_ovo"]');
  assert.equal(await st(page, (s) => s.diet.plan.Seg.slots.cafe.dishId), 'c_cuscuz_ovo');

  await page.locator('[data-action="diet-portion"][data-dir="1"]').first().click();
  assert.equal(await st(page, (s) => s.diet.plan.Seg.slots.cafe.portion), 1.25);

  await page.click('[data-action="diet-day-copy"]');
  await page.check('.diet-copy-day[value="Ter"]');
  await page.click('[data-action="diet-day-copy-go"]');
  assert.equal(await st(page, (s) => s.diet.plan.Ter.slots.cafe.dishId), 'c_cuscuz_ovo');

  await page.click('[data-action="diet-day-free"]');
  assert.equal(await st(page, (s) => s.diet.plan.Seg.free), true);
  assert.ok((await page.textContent('.page-diet-panel')).includes('Dia livre'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('catálogo: vitrine por categoria, filtro, prato → adicionar à semana, criar prato e cozinhar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'cardapio', { dietCat: '', dietTag: '', dietQuery: '', dietSource: 'catalog' });
  assert.ok(await page.locator('.dish-shelf').count() >= 10, 'uma fileira por categoria');

  await page.click('[data-action="diet-cat"][data-cat="drink"]');
  await page.click('[data-action="diet-tag"][data-tag="vegano"]');
  const names = await page.locator('.dish-grid .dish-name').allTextContents();
  assert.ok(names.length > 0 && !names.some((n) => /whey|milkshake/i.test(n)), names.join(', '));

  await page.click('[data-action="diet-tag"][data-tag="vegano"]');
  await page.locator('.dish-card', { hasText: 'Suco verde' }).click();
  assert.ok((await page.textContent('#modal-box')).includes('Benefícios'));
  await page.click('[data-action="diet-dish-plan"]');
  const quaBtn = page.locator('[data-action="diet-plan-toggle-day"][data-day="Qua"]');
  if ((await quaBtn.getAttribute('aria-pressed')) !== 'true') await quaBtn.click();
  await page.selectOption('#diet-plan-slot', 'lanche');
  await page.click('[data-action="diet-plan-save"]');
  assert.equal(await st(page, (s) => s.diet.plan.Qua.slots.lanche.dishId), 'r_suco_verde');

  await page.click('[data-action="diet-dish-new"]');
  await page.fill('#dd-name', 'Omelete da casa');
  await page.selectOption('#dd-food', 'ovo'); await page.fill('#dd-amount', '3'); await page.click('[data-action="diet-draft-add"]');
  await page.selectOption('#dd-food', 'espinafre'); await page.fill('#dd-amount', '50'); await page.click('[data-action="diet-draft-add"]');
  assert.ok((await page.textContent('#modal-box')).includes('Por porção: 231 kcal'), await page.textContent('#modal-box'));
  await page.click('[data-action="diet-draft-save"]');
  const mine = await st(page, (s) => s.diet.combos.find((c) => c.name === 'Omelete da casa'));
  assert.equal(mine.ingredients.length, 2);

  await page.locator('.dish-card', { hasText: 'Omelete da casa' }).click();
  await page.click('[data-action="diet-dish-cook"]');
  await page.waitForSelector('#kt-recipe-sel');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('compras: soma o plano considerando porções e pessoas', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.diet.plan = Object.fromEntries(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => [d, { free: false, slots: {} }]));
    S.state.diet.plan.Seg.slots.cafe = { dishId: 'c_mingau', portion: 1 };
    S.state.diet.household = 2;
    S.state.ui.shopRange = 'week';
  });
  await openDiet(page, 'prep');
  const txt = await page.textContent('.page-diet-panel');
  assert.ok(/Aveia em flocos[\s\S]*80 g/.test(txt), 'mingau 40 g de aveia x 2 pessoas');
  await ctx.close();
});
