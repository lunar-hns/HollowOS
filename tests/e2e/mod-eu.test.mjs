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
  S.state.activeTab = t; S.state.subTabs.vida = s;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub]);
const st = (page, fn) => page.evaluate(async (src) => { const S = await import('./js/state.js'); return new Function('state', `return (${src})(state)`)(S.state); }, fn.toString());
const dayItem = (page, title) => page.evaluate(async (t) => (await import('./js/services/dayPlan.js')).dayItems().find((i) => i.title === t) || null, title);
const fits = async (page, name) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `${name} cabe em 360 px`);
const openAll = (page) => page.evaluate(() => document.querySelectorAll('#app-main .panel details').forEach((d) => { d.open = true; }));
const PNG = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };

test('eu: semana vira tarefa, quadro com desfazer, mural, carta de hoje e pausa', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'dados');

  for (const [i, id] of ['saude', 'mente', 'trabalho', 'dinheiro', 'casa', 'relacoes', 'lazer', 'aprender'].entries()) await page.click(`[data-action="eu-nota"][data-id="${id}"][data-v="${(i % 5) + 1}"]`);
  await page.click('[data-action="eu-area"][data-id="casa"]');
  await page.click('.fk-chip[data-fill="eu-step"] >> nth=0');
  assert.equal(await page.inputValue('#eu-step'), 'Arrumar uma gaveta', 'a sugestão preenche o campo');
  await page.fill('#eu-step', 'Arrumar a gaveta'); await page.click('#eu-step-task');
  assert.equal((await dayItem(page, 'Arrumar a gaveta')).done, false);
  await openAll(page);
  await page.click('[data-action="eu-area"][data-id="lazer"]');
  await page.fill('#eu-step', 'Tocar violão'); await page.click('#eu-step-goal');
  assert.deepEqual(await st(page, (s) => [s.vida.goals[0].title, s.vida.goals[0].horizon]), ['Tocar violão', 'mes']);
  await fits(page, 'dados');

  await go(page, '07', 'eu');
  await page.click('[data-action="eu-refletir"]');
  await page.fill('#eu-ans', 'Voltei a ler'); await page.click('#vg-save');
  assert.equal(await st(page, (s) => s.vida.selfReflectionLog[0].answer), 'Voltei a ler');

  // Modo visualização padrão esconde botões de edição; lápis ativa o modo edição
  assert.equal(await page.locator('[data-action="eu-pk-look"]').count(), 0);
  await page.click('[data-action="vida-toggle-edit"]');
  assert.equal(await page.locator('[data-action="eu-pk-look"]').count(), 1);

  await openAll(page);
  await fits(page, 'eu');
  const n = await st(page, (s) => s.vida.selfKnowledge.length);
  await page.click('.eu-block[data-id="sk_valores"]');
  await page.click('#vg-del');
  assert.equal(await st(page, (s) => s.vida.selfKnowledge.length), n - 1);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.vida.selfKnowledge.length), n);
  await page.click('.eu-block[data-id="sk_forcas"]');
  await page.selectOption('#eu-bp', '0'); await page.click('#vg-save');
  assert.equal(await page.locator('.eu-block').first().getAttribute('data-id'), 'sk_forcas');

  await page.setInputFiles('[data-action="eu-foto"]', PNG);
  await page.fill('#eu-cap', 'Praia'); await page.click('#vg-save');
  assert.ok((await page.textContent('.eu-wall')).includes('Praia'));

  await page.click('[data-action="eu-carta"]');
  await page.fill('#eu-lt', 'Segredo daqui a meses'); await page.click('#vg-save');
  assert.ok(!(await page.textContent('#app-main')).includes('Segredo'));
  await openAll(page);
  await page.click('[data-action="eu-carta-abrir"]');
  assert.ok(!(await page.textContent('#modal-box')).includes('Segredo'));
  await page.click('.modal-foot [data-action="close-modal"]');
  assert.equal(await dayItem(page, 'Abrir sua carta'), null);
  await page.evaluate(async () => { const S = await import('./js/state.js'); S.state.mods.eu.letters[0].openOn = (await import('./js/utils.js')).todayISO(); });
  assert.equal((await dayItem(page, 'Abrir sua carta')).done, false);
  await go(page, '07', 'eu');
  await page.click('[data-action="eu-carta-abrir"]');
  assert.ok((await page.textContent('#modal-box')).includes('Segredo'));
  await page.click('.modal-foot [data-action="close-modal"]');
  assert.equal((await dayItem(page, 'Abrir sua carta')).done, true);

  if (!(await page.locator('.fk-chip[data-action="eu-pausa"]').count())) {
    await page.click('[data-action="vida-toggle-edit"]');
  }
  await page.click('.fk-chip[data-action="eu-pausa"]');
  await page.fill('#eu-pl', 'comer doce'); await page.click('#vg-save');
  assert.equal(await st(page, (s) => s.mods.eu.pauses.length), 0);
  await page.fill('#eu-pl', 'Instagram'); await page.click('#vg-save');
  await openAll(page);
  await page.evaluate(async () => { (await import('./js/state.js')).state.mods.eu.pauses[0].startedAt = new Date(Date.now() - 2 * 86400000).toISOString(); });
  await page.click('[data-action="eu-pausa-recomecar"]');
  assert.ok((await page.textContent('#eu-d-pausas')).includes('Maior pausa: 2 dias'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('metas: passos, fazer hoje e tarefa concluída que marca o passo', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'metas');
  await page.locator('[data-action="vg-goal-add"]').first().click();
  await page.fill('#vg-t', 'Renovar o passaporte antes da viagem da família'); await page.fill('#vg-ps', 'Separar documentos\nPagar a taxa');
  await page.click('#modal-body summary');
  await page.setInputFiles('#vg-pf', PNG);
  await page.waitForFunction(() => document.getElementById('vg-ph').src.startsWith('data:image/'));
  await page.click('#vg-save');
  await page.click('[data-action="vg-goal-today"]');
  assert.equal(await page.locator('[data-action="vg-goal-today"]').count(), 0);
  await go(page, '01', 'hoje');
  if (!(await page.locator('.area-body[data-area="tarefas"]').count())) {
    await page.click('[data-action="home-area"][data-id="tarefas"]');
  }
  await page.locator('[data-action="standalone-task-toggle"]', { hasText: 'Separar documentos' }).first().click();
  await page.waitForFunction(async () => (await import('./js/state.js')).state.standaloneTasks[0].done);
  await go(page, '07', 'metas');
  await page.click('.btn[data-action="vg-goal-check"]');
  assert.deepEqual(await st(page, (s) => s.vida.goals[0].steps.map((x) => x.done)), [true, false]);
  assert.ok((await page.textContent('.meta-next')).includes('Pagar a taxa'));
  assert.equal(await page.getAttribute('.meta .prog i', 'style'), 'width:50%');
  await fits(page, 'metas');
  await page.click('[data-action="vg-goal-edit"]'); await page.click('#vg-del');
  assert.equal(await st(page, (s) => s.vida.goals.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.vida.goals.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});
