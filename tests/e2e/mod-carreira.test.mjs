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

test('carreira: focos e entrevista na tela inicial, entrega, conquista e fechamento', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const today = await page.evaluate(async () => (await import('./js/utils.js')).todayISO());
  await go(page, '07', 'carreira');
  await page.fill('#car-f', 'Terminar apresentação'); await page.press('#car-f', 'Enter');
  await go(page, '01', 'hoje');
  await page.click('[data-action="day-left-open"]');
  await page.locator('.day-left-row[data-action="day-toggle"]', { hasText: 'Terminar apresentação' }).first().click();
  await page.click('.modal-head [data-action="close-modal"]');
  assert.equal((await dayItem(page, 'Terminar apresentação')).done, true);

  await go(page, '07', 'carreira');
  await page.click('.car-add');
  await page.fill('#car-tt', 'Relatório trimestral de resultados da equipe'); await page.fill('#car-td', today); await page.click('#vg-save');
  assert.ok(await dayItem(page, 'Relatório trimestral de resultados da equipe'));
  await page.click('[data-action="carreira-entrega-foco"]');
  assert.equal(await dayItem(page, 'Relatório trimestral de resultados da equipe'), null, 'foco e prazo não repetem');
  assert.equal((await dayItem(page, 'Focos do trabalho')).part, 0.5);
  await page.click('[data-action="carreira-entrega-marcar"]');
  assert.equal((await dayItem(page, 'Focos do trabalho')).done, true);

  await openAll(page);
  await page.click('.car-wide[data-action="carreira-vaga"]');
  await page.fill('#car-jr', 'Analista'); await page.fill('#car-jc', 'Loja'); await page.selectOption('#car-js', 'Entrevista');
  await page.fill('#car-jd', today); await page.fill('#car-jh', '14:00'); await page.click('#vg-save');
  assert.equal((await dayItem(page, 'Entrevista: Analista, Loja')).sub, '14:00');
  await page.click('[data-action="carreira-vaga-feito"]');
  assert.equal((await dayItem(page, 'Entrevista: Analista, Loja')).done, true);
  // Virou proposta com dois toques; depois, segunda entrevista: o formulário já abre na etapa e com a data vazia.
  await page.click('[data-action="carreira-vaga-etapa"]'); await page.click('[data-picker-val="Proposta"]');
  assert.deepEqual(await st(page, (s) => [s.mods.carreira.jobs[0].stage, s.mods.carreira.jobs[0].nextDone]), ['Proposta', true]);
  await page.click('[data-action="carreira-vaga-etapa"]'); await page.click('[data-picker-val="Entrevista"]');
  assert.deepEqual([await page.inputValue('#car-js'), await page.inputValue('#car-jd')], ['Entrevista', '']);
  await page.fill('#car-jo', 'Falar com <b>Ana</b>'); await page.click('#vg-save');
  assert.ok((await page.textContent('#car-d-vagas')).includes('Falar com <b>Ana</b>'));
  await page.click('.diet-row-main[data-action="carreira-vaga"]'); await page.click('#vg-del');
  assert.equal(await st(page, (s) => s.mods.carreira.jobs.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.mods.carreira.jobs.length), 1);

  await page.click('[data-action="carreira-entrega-guardar"]');
  assert.equal(await st(page, (s) => s.mods.carreira.wins.length), 1);
  await page.click('[data-action="carreira-contador"]');
  await page.fill('#car-kn', 'Reuniões'); await page.click('#vg-save');
  await page.click('[data-action="carreira-contar"]'); await page.click('[data-action="carreira-contar"]');
  assert.ok((await page.textContent('#car-hoje')).includes('2 na semana'));
  await page.fill('#car-w-moved', 'Relatório pronto'); await page.click('[data-action="carreira-semana"]');
  assert.ok((await page.textContent('#car-d-semana > summary')).includes('salvo'));
  await fits(page, 'carreira');
  assert.deepEqual(errors, []);
  await ctx.close();
});
