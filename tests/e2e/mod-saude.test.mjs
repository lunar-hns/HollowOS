import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const go = (page, tab) => page.evaluate(async (t) => {
  const S = await import('./js/state.js');
  S.state.activeTab = t; S.state.subTabs.vida = 'saude'; S.state.subTabs.routine = 'hoje'; S.state.ui.vidaEditMode = false;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, tab);
const get = (page, fn, arg) => page.evaluate(async ([f, a]) => new Function('s', 'a', `return (${f})(s, a)`)((await import('./js/state.js')).state, a), [String(fn), arg]);
const fits = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'cabe em 360 px');
const main = (page) => page.textContent('#app-main');

async function start() {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07');
  return { ctx, page, errors };
}

test('remédio: criar com estoque, tomar aqui e na tela inicial, virar o dia, editar, apagar e desfazer', async () => {
  const { ctx, page, errors } = await start();
  await page.click('[data-action="med-add"]');
  await page.fill('#fm-nm', 'Vitamina teste'); await page.fill('#fm-st', '6');
  await page.selectOption('#fm-gr', ''); await page.fill('#fm-gn', 'Manhã nova');
  await page.click('#vg-save');
  assert.match(await main(page), /Manhã nova[\s\S]*Vitamina teste[\s\S]*restam 6, dá para 6 dias/);
  const id = await get(page, (s) => s.healthGroups.at(-1).items[0].id);
  const count = await get(page, (s, i) => s.healthGroups.flatMap((g) => g.items).filter((x) => x.id === i).length, id);
  assert.equal(count, 1);

  await page.click(`.sd-check[data-id="${id}"]`);
  assert.match(await main(page), /restam 5/);
  await page.click(`.sd-check[data-id="${id}"]`);
  assert.match(await main(page), /restam 6/);

  await go(page, '01');
  await page.click('[data-action="day-left-open"]');
  await page.locator(`[data-action="med-toggle"][data-id="${id}"]`).last().click();
  await page.waitForFunction(async (i) => (await import('./js/state.js')).state.healthGroups.flatMap((g) => g.items).find((x) => x.id === i).taken, id);
  await page.evaluate(async () => (await import('./js/ui.js')).closeModal());
  await go(page, '07');
  assert.match(await main(page), /restam 5/);
  await page.evaluate(async () => { const S = await import('./js/state.js'); S.state.lastDate = '2020-01-01'; S.checkRollover(); });
  // O relógio não andou: a tomada continua sendo de hoje no log, então o próximo dia é simulado na data do log.
  await page.evaluate(async (i) => { const S = await import('./js/state.js'); S.state.healthGroups.flatMap((g) => g.items).find((x) => x.id === i).stock.log = ['2020-01-01']; }, id);
  await go(page, '07');
  assert.match(await main(page), /restam 5/);

  await page.click(`.swipe-surface[data-action="med-edit"][data-id="${id}"] .list-row-title`);
  assert.equal(await page.inputValue('#fm-st'), '5');
  await page.fill('#fm-nm', 'Vitamina editada'); await page.selectOption('#fm-gr', 'hg_meds'); await page.click('#vg-save');
  assert.equal(await get(page, (s, i) => s.healthGroups.find((g) => g.items.some((x) => x.id === i)).id, id), 'hg_meds');
  await page.click(`.swipe-surface[data-action="med-edit"][data-id="${id}"] .list-row-title`);
  await page.click('#vg-del');
  assert.ok(!(await main(page)).includes('Vitamina editada'));
  await page.click('.toast-undo-btn');
  assert.ok((await main(page)).includes('Vitamina editada'));
  await fits(page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cuidado com intervalo e água: criar, marcar e desmarcar sem o lápis', async () => {
  const { ctx, page, errors } = await start();
  await page.click('#sd-mais > summary'); await page.click('[data-action="radar-add"]');
  await page.fill('#frd-nm', 'Trocar filtro'); await page.fill('#frd-int', '30'); await page.click('#vg-save');
  const id = await get(page, (s) => s.radar.at(-1).id);
  await page.click(`.sd-check[data-id="${id}"]`);
  assert.equal(await get(page, (s, i) => s.radar.find((x) => x.id === i).history.length, id), 1);
  await page.click(`.sd-check[data-id="${id}"]`);
  assert.equal(await get(page, (s, i) => s.radar.find((x) => x.id === i).history.length, id), 0);
  const water = await get(page, (s) => s.tracker.waterBlocks);
  await page.click('[data-action="corpo-water-add"][data-ml="500"]');
  assert.equal(await get(page, (s) => s.tracker.waterBlocks), water + 1);
  assert.equal(await page.locator('.sd-bars').first().locator('span').count(), 14);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('consulta de hoje aparece na tela inicial e marca; apagar com desfazer', async () => {
  const { ctx, page, errors } = await start();
  const today = await page.evaluate(async () => (await import('./js/utils.js')).todayISO());
  await page.click('#sd-mais > summary');
  await page.click('.btn[data-action="saude-consult"]');
  await page.click('[data-action="form-fill"]:has-text("Dentista")'); await page.click('#modal-body summary'); await page.fill('#sd-date', today); await page.fill('#sd-time', '15:30'); await page.fill('#sd-q', 'Primeira\nSegunda');
  await page.click('#vg-save');
  assert.match(await page.textContent('#sd-consultas'), /hoje · Dentista[\s\S]*2 perguntas/);
  await go(page, '01');
  const item = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => i.key.startsWith('saude_')).map((i) => [i.title, i.sub, i.done]));
  assert.deepEqual(await item(), [['Consulta: Dentista', '15:30', false]]);
  const onHome = page.locator('[data-action="day-toggle"][data-mod="saude"]');
  if (!(await onHome.count())) await page.click('[data-action="day-left-open"]');
  await onHome.first().dispatchEvent('click');
  await page.waitForTimeout(400);
  assert.equal((await item())[0][2], true);
  await page.evaluate(async () => (await import('./js/ui.js')).closeModal());
  await go(page, '07');
  await page.click('#sd-consultas > summary');
  await page.click('.diet-pick-row[data-action="saude-consult"]'); await page.click('#vg-del');
  assert.equal(await page.locator('.diet-pick-row[data-action="saude-consult"]').count(), 0);
  await page.click('.toast-undo-btn');
  assert.equal(await page.locator('.diet-pick-row[data-action="saude-consult"]').count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('medidas, exame com foto, vacina, ciclo e emergência', async () => {
  const { ctx, page, errors } = await start();
  // Cada bloco nasce fechado depois do primeiro registro.
  const openAll = () => page.evaluate(() => document.querySelectorAll('#sd-records details').forEach((d) => { d.open = true; }));
  await openAll();
  const measure = async (date, kg, cm) => {
    await openAll(); await page.click('.btn[data-action="saude-measure"]');
    await page.fill('#sd-date', date); await page.fill('#sd-weightKg', kg); if (cm) await page.fill('#sd-heightCm', cm);
    await page.click('#vg-save');
  };
  await measure('2026-02-01', '70');
  assert.ok(!(await page.textContent('#sd-medidas')).includes('IMC'));
  await measure('2026-01-01', '72', '175');
  assert.match(await page.textContent('#sd-medidas'), /IMC 22,9/);
  assert.equal(await page.locator('.sd-line circle').count(), 2);
  assert.equal(await get(page, (s) => s.diet.bioimpedance[0].weightKg), 70);

  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1400; c.height = 700; c.getContext('2d').fillRect(0, 0, 700, 700); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.click('.btn[data-action="saude-exam"]');
  await page.click('[data-action="form-fill"]:has-text("Raio X")');
  await page.setInputFiles('#sd-photo', { name: 'x.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('#sd-photo-box img');
  await page.click('#vg-save');
  assert.match(await get(page, (s) => s.mods.saude.exams[0].photo), /^data:image\/jpeg/);
  await openAll(); await page.click('.diet-pick-row[data-action="saude-exam"]');
  assert.equal(await page.locator('#sd-photo-box img').evaluate((i) => i.naturalWidth), 900);
  await page.fill('#sd-res', 'Sem alterações'); await page.click('#vg-save');
  assert.match(await get(page, (s) => s.mods.saude.exams[0].photo), /^data:image/);

  await page.click('.btn[data-action="saude-vaccine"]');
  await page.fill('#sd-name', 'Gripe'); await page.fill('#sd-next', '2099-01-01'); await page.click('#vg-save');
  assert.match(await page.textContent('#sd-vacinas'), /01\/01 · Gripe/);

  assert.equal(await page.locator('#sd-ciclo').count(), 0);
  await page.click('[data-action="saude-cycle-switch"]');
  await page.click('#sd-ciclo > summary');
  await page.click('[data-action="saude-cycle-today"]');
  assert.match(await page.textContent('#sd-ciclo'), /dia 1[\s\S]*Terminou hoje/);
  await page.click('.diet-pick-row[data-action="saude-cycle"]'); await page.click('#vg-del');
  assert.match(await page.locator('.toast').last().textContent(), /Registro de/);

  await openAll();
  await page.click('[data-action="saude-emergency"]');
  await page.selectOption('#sd-blood', 'O+'); await page.fill('#sd-contact', 'Ana'); await page.fill('#sd-phone', '(11) 99999-0000'); await page.click('#vg-save');
  assert.equal(await page.getAttribute('#sd-emergencia a', 'href'), 'tel:11999990000');
  await fits(page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('remédio acabando: "Comprei 30" soma ao que resta e lembra a caixa', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.healthGroups = [{ id: 'g', name: 'Manhã', items: [{ id: 'm', name: 'Losartana', taken: false, takenAt: null, stock: { qty: 3, per: 1, log: [] } }] }];
    state.activeTab = '07'; state.subTabs.vida = 'saude';
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  await page.click('#sd-meds [data-action="med-edit"]');
  await page.click('#modal-body .btn:has-text("Comprei 30")');
  await page.click('#vg-save');
  const stock = await page.evaluate(async () => (await import('./js/state.js')).state.healthGroups[0].items[0].stock);
  assert.deepEqual([stock.qty, stock.box], [33, 30]);
  assert.deepEqual(errors, []);
  await ctx.close();
});
