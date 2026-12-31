import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp, waitForApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const st = (page, fn) => page.evaluate(async (src) => { const S = await import('./js/state.js'); return new Function('state', `return (${src})(state)`)(S.state); }, fn.toString());
const openDiet = (page, sub, ui = {}) => page.evaluate(async ([s, u]) => {
  const S = await import('./js/state.js');
  Object.assign(S.state.ui, u);
  S.state.activeTab = '02'; S.state.subTabs.diet = s;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [sub, ui]);
const fits = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'estoura a largura');

test('fora do plano: anota, edita, apaga com desfazer e continua depois de reabrir', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'today');
  const all = () => page.click('[data-action="diet-off-all"]');
  await all();
  await page.click('[data-action="diet-off-add"]');
  await page.fill('#do-t', 'Pastel na feira'); await page.click('#vg-save');
  assert.equal(await page.textContent('[data-action="diet-off-all"] .pending-badge'), '1');
  await all();
  await page.click('[data-action="diet-off-edit"]');
  await page.fill('#do-t', 'Pastel e caldo de cana '.repeat(6)); await page.click('#vg-save');
  await fits(page);
  await all();
  await page.click('[data-action="diet-off-edit"]'); await page.click('#vg-del');
  assert.equal(await st(page, (s) => s.diet.offPlan.length), 0);
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => s.diet.offPlan.length), 1);
  await page.waitForTimeout(800);
  await page.reload(); await waitForApp(page);
  assert.equal(await st(page, (s) => s.diet.offPlan.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('semana: copiar e limpar um dia, os dois com desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'plan', { dietEditMode: true, dietWeekDay: 'Seg' });
  await page.evaluate(async () => { (await import('./js/state.js')).state.diet.plan.Seg.slots.cafe = { dishId: 'c_mingau', portion: 1 }; });
  const old = await st(page, (s) => JSON.stringify([s.diet.plan.Ter, s.diet.plan.Qui]));
  await page.click('[data-action="diet-day-copy"]');
  await page.check('.diet-copy-day[value="Ter"]'); await page.check('.diet-copy-day[value="Qui"]');
  await page.click('[data-action="diet-day-copy-go"]');
  assert.equal(await st(page, (s) => s.diet.plan.Qui.slots.cafe.dishId), 'c_mingau');
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => JSON.stringify([s.diet.plan.Ter, s.diet.plan.Qui])), old);
  await page.click('[data-action="diet-day-clear"]');
  assert.equal(await st(page, (s) => Object.keys(s.diet.plan.Seg.slots).length), 0);
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => s.diet.plan.Seg.slots.cafe.dishId), 'c_mingau');
  await fits(page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('receita própria com ingrediente escrito à mão vai para a semana e para as compras', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'cardapio');
  await page.click('[data-action="diet-dish-new"]');
  await page.fill('#dd-name', 'Torta da vó'); await page.fill('#dd-sv', '4');
  await page.selectOption('#dd-food', 'ovo'); await page.fill('#dd-amount', '4'); await page.click('[data-action="diet-draft-add"]');
  await page.selectOption('#dd-food', '_free');
  await page.fill('#dd-free-name', 'Zimbro'); await page.fill('#dd-free-unit', 'colher'); await page.fill('#dd-amount', '2');
  await page.click('[data-action="diet-draft-add"]');
  await page.fill('#dd-steps', 'Misture\nAsse');
  await page.click('[data-action="diet-draft-save"]');
  await page.locator('.dish-card', { hasText: 'Torta da vó' }).click();
  assert.ok((await page.textContent('#modal-box')).includes('Zimbro'));
  await page.click('[data-action="diet-dish-plan"]'); await page.click('[data-action="diet-plan-save"]');
  await openDiet(page, 'prep', { shopRange: 'week' });
  assert.match(await page.textContent('.page-diet-panel'), /Zimbro\s*0,5 colher/, 'uma de quatro porções');
  await fits(page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('trocar um prato em dois toques, com desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const slot = () => page.evaluate(async () => { const S = await import('./js/state.js'); const U = await import('./js/utils.js'); return S.state.diet.plan[U.todayDayPT()].slots.almoco?.dishId; });
  await page.evaluate(async () => { const S = await import('./js/state.js'); const U = await import('./js/utils.js'); S.state.diet.plan[U.todayDayPT()] = { free: false, slots: { almoco: { dishId: 'p_moqueca', portion: 1.5 } } }; });
  await openDiet(page, 'today', { dietEditMode: false });
  await page.click('.diet-meal-main[data-slot="almoco"]');
  const to = await page.locator('.diet-swap').first().getAttribute('data-id');
  await page.locator('.diet-swap').first().click();
  assert.equal(await slot(), to);
  await fits(page);
  await page.click('.toast-undo-btn');
  assert.equal(await slot(), 'p_moqueca');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('refeição livre: escolher um prato muda o plano de hoje', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { const S = await import('./js/state.js'); const U = await import('./js/utils.js'); S.state.diet.plan[U.todayDayPT()] = { free: false, slots: { lanche: { free: true } } }; });
  await openDiet(page, 'today', { dietEditMode: false });
  await page.click('.diet-meal-main[data-slot="lanche"]');
  await page.click('#mb-pick-dish');
  await page.click('[data-action="diet-pick"][data-id="l_pipoca"]');
  assert.match(await page.textContent('.diet-meal-list'), /Pipoca/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('compras: riscar, vários extras de uma vez, recomeçar com desfazer; extras novas não dividem prato', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.diet.shoppingManual = []; });
  await openDiet(page, 'prep', { shopRange: 'week' });
  await page.locator('[data-action="shop-auto-toggle"]').first().click();
  await page.click('.shop-add-row');
  await page.fill('#fs-txt', 'Sabão, Suco 1,5 L');
  await page.press('#fs-txt', 'Enter');
  assert.deepEqual(await st(page, (s) => s.diet.shoppingManual.map((x) => x.text)), ['Sabão', 'Suco 1,5 L']);
  await page.click('.swipe-surface[data-action="shop-man-toggle"]');
  assert.match(await page.textContent('.shop-progress'), /^\s*2\//);
  await fits(page);
  await page.click('[data-action="shop-reset-checks"]');
  assert.deepEqual(await st(page, (s) => [Object.keys(s.diet.shoppingAutoDone).length, s.diet.shoppingManual.length]), [0, 1]);
  await page.click('.toast-undo-btn');
  assert.deepEqual(await st(page, (s) => [Object.keys(s.diet.shoppingAutoDone).length, s.diet.shoppingManual.length]), [1, 2]);

  await openDiet(page, 'today', { dietEditMode: true });
  for (const name of ['Ceia', 'Pré-treino']) {
    await page.click('.page-diet-panel [data-action="meal-add"]');
    await page.fill('#fml-n', name); await page.fill('#fml-h', '10:00'); await page.click('#fml-save');
  }
  const keys = await st(page, (s) => s.diet.meals.map((m) => m.slotKey));
  assert.equal(new Set(keys).size, 6);
  assert.ok(!keys.includes(''));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cozinha: o tempo do passo vira timer em um toque, e o que estava escrito não some', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => (await import('./js/services/kitchen.js')).openKitchenMode('p_carne_panela'));
  await page.fill('#kt-new-lbl', 'arroz');
  await page.locator('[data-action="kitchen-spawn-timer"]').first().click();
  assert.match(await page.textContent('.kt-timer-card'), /Cozinhe na pressão[\s\S]*30:00|Cozinhe na pressão[\s\S]*29:5/);
  assert.equal(await page.inputValue('#kt-new-lbl'), 'arroz');
  await page.evaluate(async () => { (await import('./js/services/kitchen.js')).kitchen.timers[0].endTime = Date.now(); });
  await page.waitForSelector('.kt-timer-card.ringing');
  await page.click('[data-action="kitchen-plus-timer"]');
  assert.equal(await page.locator('.kt-timer-card.running').count(), 1);
  assert.equal(await page.evaluate(() => { const o = document.getElementById('kitchen-overlay'); return o.scrollWidth > o.clientWidth; }), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('compras: o que falta em Casa aparece na mesma lista e é marcado lá', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.mods.casa = { pantry: [{ id: 'p1', title: 'Papel higiênico', place: 'Banheiro', level: 'acabou' }] }; });
  await openDiet(page, 'prep');
  await page.click('[data-action="casa-buy"]');
  assert.equal(await st(page, (s) => s.mods.casa.pantry[0].level), 'tem');
  assert.equal(await page.getAttribute('[data-action="casa-buy"]', 'aria-pressed'), 'true');
  await page.click('[data-action="casa-buy"]');
  assert.equal(await st(page, (s) => s.mods.casa.pantry[0].level), 'acabou');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('montar com pouco tempo: só pratos rápidos, sem repetir no mesmo dia', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page } = await openApp(ctx, server.url);
  const res = await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    const { autofillWeek, AUTOFILL_STYLES } = await import('./js/modules/dietaPlanner.js');
    const { findDish } = await import('./js/services/dietModel.js');
    return AUTOFILL_STYLES.map(({ id }) => {
      autofillWeek(id, { onlyEmpty: false });
      const days = Object.values(state.diet.plan).filter((d) => !d.free).map((d) => Object.values(d.slots).map((x) => x.dishId));
      return { id, repeat: days.some((d) => new Set(d).size < d.length), max: Math.max(...days.flat().map((x) => findDish(state, x).timeMin)), variety: new Set(days.flat()).size };
    });
  });
  res.forEach((r) => { assert.equal(r.repeat, false, r.id); assert.ok(r.variety >= 10, `${r.id}: ${r.variety}`); });
  assert.ok(res.find((r) => r.id === 'rapido').max <= 20);
  await ctx.close();
});

test('cardápio: foto real do prato continua visível depois de carregar e de outro render', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  // Fotos do catálogo vêm de fora; aqui um PNG local faz o papel delas.
  const png = await (await fetch(`${server.url}icons/icon-192.png`)).arrayBuffer();
  await ctx.route(/themealdb|thecocktaildb|wikimedia/, (r) => r.fulfill({ contentType: 'image/png', body: Buffer.from(png) }));
  const { page, errors } = await openApp(ctx, server.url);
  await openDiet(page, 'cardapio');
  await page.waitForFunction(() => [...document.querySelectorAll('#app-main img.dish-real-photo')].some((i) => i.naturalWidth > 0));
  await openDiet(page, 'cardapio'); // o morph remove classes fora do template
  await page.waitForTimeout(200);
  const r = await page.$$eval('#app-main img.dish-real-photo', (imgs) => {
    const loaded = imgs.filter((i) => i.naturalWidth > 0);
    return { loaded: loaded.length, hidden: loaded.filter((i) => getComputedStyle(i).opacity === '0').length };
  });
  assert.ok(r.loaded > 0, 'alguma foto carregou');
  assert.equal(r.hidden, 0, `${r.hidden} de ${r.loaded} fotos carregadas ficaram invisíveis`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cozinha: depois que o último timer toca com a cozinha fechada, o relógio de fundo para', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const tick = () => page.evaluate(async () => (await import('./js/services/kitchen.js')).kitchen.tickId);
  await page.evaluate(async () => {
    const K = await import('./js/services/kitchen.js');
    K.openKitchenMode();
    K.addKitchenTimer('Arroz', 10);
    K.closeKitchenMode();
  });
  assert.ok(await tick(), 'timer rodando mantém o relógio');
  // O timer acaba com a cozinha fechada.
  await page.evaluate(async () => { (await import('./js/services/kitchen.js')).kitchen.timers[0].endTime = Date.now() - 1; });
  await page.waitForTimeout(900); // 3 tiques de 250 ms: toca no primeiro, para no seguinte
  assert.equal(await tick(), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});
