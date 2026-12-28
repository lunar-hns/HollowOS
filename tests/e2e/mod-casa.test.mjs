import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const go = (page, tab, sub) => page.evaluate(async ([t, s]) => {
  const { state } = await import('./js/state.js');
  state.activeTab = t; if (s) state.subTabs.vida = s;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub]);
const casa = (page) => page.evaluate(async () => (await import('./js/state.js')).state.mods.casa);
const dayCasa = (page) => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => i.key.startsWith('casa_')));
/** Só a despensa: sem cardápio nem itens extras da Dieta. */
const noDiet = (page) => page.evaluate(async () => { Object.assign((await import('./js/state.js')).state.diet, { plan: {}, shoppingManual: [] }); });

test('casa: tarefa, mercado, manutenção na tela inicial, garantia e desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await noDiet(page);
  await go(page, '07', 'casa');
  assert.deepEqual(await dayCasa(page), []);

  // Tarefa sem cadastrar cômodo; nome comprido não estoura.
  await page.click('[data-action="casa-chore-add"]');
  await page.fill('#cs-t', 'Organizar a bancada da cozinha inteira com calma hoje');
  await page.click('#vg-save');
  assert.equal((await dayCasa(page))[0].sub, '0/1');
  await page.click('[data-action="casa-chore-toggle"]');
  assert.equal((await dayCasa(page))[0].done, true);

  // Mercado: Enter adiciona, comprado volta para a despensa.
  await page.fill('#casa-buy-in', 'leite, detergente');
  await page.press('#casa-buy-in', 'Enter');
  assert.equal(await page.inputValue('#casa-buy-in'), '');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'casa-buy-in');
  await page.click('[data-action="casa-market-day"]');
  await page.click('[data-action="casa-buy"][aria-pressed="false"]');
  assert.equal((await dayCasa(page)).find((i) => i.key === 'casa_compras').sub, '1/2');

  // Garantia fica em Documentos (um dado só).
  await page.click('#casa-mais > summary');
  await page.click('[data-action="casa-warranty-add"]');
  await page.fill('#cs-t', 'Garantia do fogão'); await page.click('#vg-save');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.vida.documents.filter((d) => d.type === 'Garantia').length), 1);
  assert.equal(await page.locator('#casa-b-warranty').count(), 1);
  assert.equal(await page.locator('#casa-mais [data-action="casa-warranty-add"]').count(), 0, 'sai do + Adicionar');

  // Apagar com desfazer.
  await page.click('.casa-main[data-action="casa-chore-edit"]');
  await page.click('#vg-del');
  assert.equal((await casa(page)).chores.length, 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal((await casa(page)).chores.length, 1);

  // Todos os blocos abertos cabem em 360 px.
  await page.evaluate(() => document.querySelectorAll('.casa details').forEach((d) => { d.open = true; }));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

  // Manutenção vencida marca direto na tela inicial.
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.mods.casa.maint = [{ id: 'mt1', title: 'Trocar filtro', every: 1, unit: 'meses', last: '2020-01-01' }];
  });
  await go(page, '01');
  await page.locator('[data-action="day-left-open"]').first().click();
  await page.locator('.day-left-row[data-action="day-toggle"][data-id="mt1"]').first().click();
  assert.equal((await dayCasa(page)).find((i) => i.key === 'casa_mt1').done, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('casa: modelo em um toque, 10 minutos e lista Mercado trazida sem duplicar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.vida.lists = [{ id: 'ls1', name: 'Mercado', items: [{ id: 'a', text: 'Arroz', done: false }, { id: 'b', text: 'Café', done: true }] }];
  });
  await go(page, '07', 'casa');
  await page.click('[data-action="casa-chore-model"][data-idx="1"]');
  assert.ok((await casa(page)).chores.length >= 5);
  await page.click('[data-action="casa-quick"]');
  assert.ok(await page.locator('[data-action="casa-quick-off"]').isVisible());
  await page.click('[data-action="casa-quick-off"]');

  await page.click('[data-action="casa-list-move"]');
  const lists = () => page.evaluate(async () => (await import('./js/state.js')).state.vida.lists.length);
  assert.deepEqual([await lists(), (await casa(page)).pantry.map((p) => p.level)], [0, ['acabou', 'tem']]);
  await page.locator('.toast-undo-btn').last().click();
  assert.deepEqual([await lists(), (await casa(page)).pantry.length], [1, 0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('casa: tarefa e compra sem digitar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await noDiet(page);
  await go(page, '07', 'casa');
  await page.click('[data-action="casa-chore-add"]');
  await page.click('.vc-strip .btn:has-text("Limpar a geladeira")');
  assert.equal(await page.locator('#cs-every').isVisible(), false, 'o campo de dias acompanha a escolha');
  await page.click('#vg-save');
  const [t] = (await casa(page)).chores;
  assert.deepEqual([t.title, t.freq, t.min, t.room], ['Limpar a geladeira', 'mes', 20, 'Cozinha']);
  await page.click('[data-action="casa-buy-one"][data-name="Leite"]');
  assert.deepEqual((await casa(page)).pantry.map((p) => [p.title, p.level, p.place]), [['Leite', 'acabou', 'Geladeira']]);
  assert.equal(await page.locator('[data-action="casa-buy-one"][data-name="Leite"]').count(), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal((await casa(page)).pantry.length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('casa: a compra da Dieta aparece no Mercado e marca nas duas telas', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'casa');
  await page.fill('#casa-buy-in', 'arroz'); await page.press('#casa-buy-in', 'Enter');
  await page.click('[data-action="casa-market-day"]');
  const total = Number((await dayCasa(page))[0].sub.split('/')[1]);
  assert.equal(await page.locator('.casa-diet').count() + 1, total);
  await page.click('#casa-b-diet summary');
  await page.locator('.casa-diet').first().click();
  await page.click('[data-action="casa-buy"]');
  assert.equal((await dayCasa(page))[0].sub, `2/${total}`);
  const marks = await page.evaluate(async () => Object.keys((await import('./js/state.js')).state.diet.shoppingAutoDone));
  assert.equal(marks.length, 2);
  assert.ok(marks.includes('arroz'));
  assert.deepEqual(errors, []);
  await ctx.close();
});
