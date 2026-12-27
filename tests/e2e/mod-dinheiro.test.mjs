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
const get = (page, fn) => page.evaluate(`(async () => (${fn})((await import('./js/state.js')).state))()`);
const text = (page) => page.textContent('#app-main');
const undo = (page) => page.locator('.toast-undo-btn').last().click();
async function start() {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.subs = []; });
  await go(page, '07', 'dinheiro');
  return { ctx, page, errors };
}

test('limite, gasto parcelado, repetição e apagar com desfazer', async () => {
  const { ctx, page, errors } = await start();
  await page.click('.din-hero [data-action="dinheiro-limites"]');
  await page.fill('#vg-b', '3.000,00'); await page.click('#vg-save');
  assert.ok((await text(page)).includes('Pode gastar hoje'));

  await page.click('.din-big[data-type="saida"]');
  await page.fill('#vg-a', '100'); await page.click('.din-chip:has-text("Compras")');
  await page.click('#modal-body summary'); await page.fill('#din-n', '3');
  assert.equal(await page.textContent('#din-prev'), '1x de R$ 33,34 e 2x de R$ 33,33');
  await page.click('#vg-save');
  assert.deepEqual(await get(page, (s) => s.vida.money.entries.map((e) => e.amount)), [33.34, 33.33, 33.33]);

  await page.click('.din-big[data-type="entrada"]');
  await page.fill('#vg-a', '2000'); await page.click('.din-chip:has-text("Salário")'); await page.check('#din-rep'); await page.click('#vg-save');
  await go(page, '01'); await go(page, '07', 'dinheiro');
  assert.equal(await page.locator('.din-flows .din-row:has-text("Salário")').count(), 1);
  await page.click('[data-action="dinheiro-mes"][data-dir="1"]');
  assert.equal(await page.locator('.din-flows .din-row:has-text("Salário")').count(), 1);
  assert.ok((await page.textContent('.din-flows')).includes('2/3'));
  await page.click('[data-action="dinheiro-mes"][data-dir="0"]');

  await page.click('.din-flows .din-main:has-text("1/3")'); await page.click('#vg-del');
  await page.click('.action-sheet-opt:has-text("A compra inteira")');
  assert.equal(await get(page, (s) => s.vida.money.entries.length), 0);
  await undo(page);
  assert.equal(await get(page, (s) => s.vida.money.entries.length), 3);

  await page.click('.din-flows .din-main:has-text("Salário")'); await page.click('#vg-del');
  await page.click('.action-sheet-opt:has-text("em diante")');
  assert.equal(await get(page, (s) => s.mods.dinheiro.repeats.length), 0);
  await undo(page);
  assert.equal(await get(page, (s) => s.mods.dinheiro.repeats.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('conta que vence hoje: aparece na tela inicial, marca lá e apaga com desfazer', async () => {
  const { ctx, page, errors } = await start();
  await page.locator('[data-action="dinheiro-conta"]').first().click();
  await page.fill('#din-n', 'Internet'); await page.fill('#din-v', '99,90'); await page.click('#vg-save');
  const item = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().find((i) => i.key.startsWith('dinheiro_')));
  assert.deepEqual([(await item()).title, (await item()).done], ['Pagar Internet', false]);
  await go(page, '01');
  await page.click('[data-action="day-left-open"]');
  await page.click('.day-left-row[data-action="day-toggle"][data-mod="dinheiro"]');
  assert.equal((await item()).done, true);
  await page.evaluate(async () => (await import('./js/ui.js')).closeModal());

  await go(page, '07', 'dinheiro');
  assert.ok((await text(page)).includes('Tudo pago neste mês'));
  await page.click('.din-check-btn');
  assert.equal(await page.getAttribute('.din-check-btn', 'aria-pressed'), 'false');
  await page.click('.din-check-btn');
  await page.click('.din-link'); await page.click('#vg-del');
  assert.deepEqual(await get(page, (s) => [s.subs.length, s.vida.money.entries.map((e) => e.amount)]), [0, [99.9]]);
  await undo(page);
  assert.deepEqual(await get(page, (s) => [s.subs.length, s.vida.money.entries.length]), [1, 0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('blocos: dívida com pagamento parcial, reserva, desejo, investimento e largura', async () => {
  const { ctx, page, errors } = await start();
  const open = (id) => page.click(`#din-${id} > summary`);
  const add = (action) => page.click(`#din-mais [data-action="dinheiro-${action}"]`);
  await open('mais'); await add('divida');
  await page.fill('#din-n', 'Um nome bem comprido para testar a largura da linha'); await page.fill('#din-v', '100'); await page.click('#vg-save');
  await open('dividas'); await page.click('[data-action="dinheiro-abater"]'); await page.fill('#din-v', '33,33'); await page.click('#vg-save');
  assert.ok((await page.textContent('#din-dividas > summary')).includes('R$ 66,67'));
  await page.click('#din-dividas .din-main'); await page.click('#modal-body [data-action="dinheiro-parcial"]');
  await page.click('#vg-del');
  assert.ok((await page.textContent('#din-dividas > summary')).includes('R$ 100,00'));
  await undo(page);

  await add('reserva');
  await page.fill('#din-v', '1000'); await page.fill('#din-u', '12'); await page.click('#vg-save');
  assert.ok((await page.textContent('#din-reserva')).includes('Guardar R$ 500,00 por mês'));

  await add('desejo');
  await page.fill('#din-n', 'Fone'); await page.fill('#din-v', '300'); await page.click('#vg-save');
  assert.equal(await page.locator('[data-action="dinheiro-comprei"]').count(), 0, 'só decide depois da espera');
  await page.evaluate(async () => { (await import('./js/state.js')).state.mods.dinheiro.wishes[0].added = '2020-01-01'; });
  await go(page, '07', 'dinheiro');
  await open('desejos'); await page.click('[data-action="dinheiro-desisti"]');
  assert.deepEqual(await get(page, (s) => [s.mods.dinheiro.wishes.length, s.impulseHistory[0].amount]), [0, 300]);
  await undo(page);
  await page.click('[data-action="dinheiro-comprei"]'); await page.click('#vg-save');
  assert.deepEqual(await get(page, (s) => [s.mods.dinheiro.wishes.length, s.impulseHistory.length, s.vida.money.entries[0].label]), [0, 0, 'Fone']);
  await page.click('[data-action="open-impulse-modal"]'); await page.fill('#imp-val', '20'); await page.click('#imp-save');
  assert.ok((await page.textContent('#din-desejos > summary')).includes('R$ 20,00'));

  await add('invest');
  await page.fill('#din-n', 'CDB'); await page.fill('#din-v', '1000'); await page.click('#vg-save');
  await open('invest'); await open('simulador');
  for (const [k, v] of [['monthly', '0'], ['rate', '10'], ['years', '2']]) { await page.fill(`#din-sim-${k}`, v); await page.press(`#din-sim-${k}`, 'Tab'); }
  assert.equal(await page.textContent('#din-sim-total'), 'R$ 1.210,00');
  await open('ano');
  assert.ok((await page.textContent('#din-ano')).includes('Total'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('gasto em três toques: o de sempre volta com valor, categoria e pagamento; exemplos ficam fora da conta', async () => {
  const { ctx, page, errors } = await start();
  await page.click('.din-big[data-type="saida"]');
  await page.fill('#vg-a', '32,50'); await page.press('#vg-a', 'Enter');
  assert.equal(await get(page, (s) => s.vida.money?.entries?.length || 0), 0, 'Enter sem categoria não salva');
  await page.click('.din-chip:has-text("Comida fora")'); await page.click('#modal-body summary');
  await page.fill('#vg-l', 'Almoço "da" <Bia>'); await page.click('.din-chip:has-text("Pix")'); await page.click('#vg-save');

  await page.click('.din-big[data-type="saida"]');
  await page.click('.vc-strip .btn');
  await page.click('#vg-save');
  assert.deepEqual(await get(page, (s) => s.vida.money.entries.map((e) => [e.amount, e.category, e.label, e.pay])), [0, 1].map(() => [32.5, 'Comida fora', 'Almoço "da" <Bia>', 'Pix']));

  await page.evaluate(async () => { (await import('./js/state.js')).state.subs = [{ id: 'sb1', name: 'Plataforma de Cursos', price: 99.9, day: 10, using: true }]; });
  await go(page, '07', 'dinheiro');
  assert.ok((await text(page)).includes('Nenhuma conta fixa'));
  await page.click('#din-exemplos > summary'); await page.click('[data-action="dinheiro-exemplos"]');
  assert.equal(await get(page, (s) => s.subs.length), 0);
  await undo(page);
  assert.equal(await get(page, (s) => s.subs.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});
