import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

test('hábitos na tela inicial, lista do que falta e hábito novo', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const items = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => !i.done).length);
  const before0 = await items();
  await page.click('[data-action="home-area"][data-id="habitos"]');
  await page.locator('#hoje-habits-card .habit-chip').first().click();
  assert.equal(await items(), before0 - 1);

  await page.click('[data-action="day-left-open"]');
  assert.equal(await page.locator('.day-left-row').count(), before0 - 1);
  await page.locator('.day-left-row[data-action="habit-toggle"]').first().click();
  await page.waitForFunction((n) => document.querySelectorAll('.day-left-row').length === n, before0 - 2);
  await page.click('.day-left-nav');
  assert.equal(await page.locator('#modal-backdrop').evaluate((el) => el.classList.contains('hidden')), true);

  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.activeTab = '07'; S.state.subTabs.vida = 'bemestar';
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  await page.click('.btn[data-action="habit-edit"]:not([data-id])');
  await page.fill('#hb-n', 'Ler 5 min'); await page.click('#vg-save');
  assert.ok((await page.textContent('#app-main')).includes('Ler 5 min'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** Abre o app em uma quarta-feira às 10h, para os textos com dia darem sempre o mesmo resultado. */
async function openWed(width = 393) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } });
  await ctx.clock.install({ time: new Date('2026-06-10T10:00:00') });
  const { page, errors } = await openApp(ctx, server.url);
  const get = (fn) => page.evaluate(async (code) => new Function('s', `return (${code})(s)`)((await import('./js/state.js')).state), fn.toString());
  const draw = (fn) => page.evaluate(async (code) => {
    new Function('s', `(${code})(s)`)((await import('./js/state.js')).state);
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  }, fn.toString());
  return { ctx, page, errors, get, draw };
}

test('tarefa em um campo: o texto escolhe dia e hora, o toque corrige, e dá para deixar para amanhã', async () => {
  const { ctx, page, errors, get, draw } = await openWed();
  await draw((s) => { s.standaloneTasks = []; });
  const first = () => get((s) => { const { title, recurrence, days, onlyDate, time } = s.standaloneTasks[0]; return [title, recurrence, days.join('/'), onlyDate, time]; });
  const add = async (text) => { await page.click('.area-body [data-action="standalone-task-add"]'); await page.fill('#fst-title', text); };
  await page.click('[data-action="home-area"][data-id="tarefas"]');

  await add('dentista sexta 15h');
  assert.equal(await page.textContent('[data-when].on'), 'Sexta');
  assert.equal(await page.inputValue('#fst-time'), '15:00');
  await page.press('#fst-title', 'Enter');
  assert.deepEqual(await first(), ['Dentista', 'today', '', '2026-06-12', '15:00']);
  await page.click('#hoje-other-tasks summary');
  assert.match(await page.textContent('#hoje-other-tasks'), /Dentista\s*Sexta 15:00/);

  await add('ligar amanhã');
  await page.click('[data-when="hoje"]');
  assert.equal(await page.inputValue('#fst-title'), 'Ligar');
  await page.click('#fst-save');
  assert.deepEqual(await first(), ['Ligar', 'today', '', '2026-06-10', '']);

  await add('lavar roupa segunda');
  await page.click('[data-when="livre"]');
  await page.click('#fst-save');
  assert.deepEqual(await first(), ['lavar roupa segunda', 'once', '', '', ''], '"Sem dia" deixa o texto como foi escrito');

  await add('Regar plantas');
  await page.click('[data-when="repete"]');
  for (const d of ['Seg', 'Ter', 'Qui', 'Sáb', 'Dom']) await page.click(`[data-day="${d}"]`);
  await page.click('#fst-save');
  assert.deepEqual(await first(), ['Regar plantas', 'weekdays', 'Qua/Sex', '', '']);

  const id = await get((s) => s.standaloneTasks.find((t) => t.title === 'Ligar').id);
  await page.locator(`[data-action="standalone-task-later"][data-id="${id}"]`).evaluate((el) => el.click());
  assert.equal(await get((s) => s.standaloneTasks.find((t) => t.title === 'Ligar').onlyDate), '2026-06-11');
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await get((s) => s.standaloneTasks.find((t) => t.title === 'Ligar').onlyDate), '2026-06-10');

  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('rotina: criar já abre os passos, um campo só, editar não perde o vínculo e apagar tem desfazer', async () => {
  const { ctx, page, errors, get, draw } = await openWed(360);
  await draw((s) => { s.routines = [{ id: 'v', name: 'Velha', completedDate: null, reminderTime: '', tasks: [{ id: 'w', title: 'Copo', syncType: 'water', syncTargetId: '', durationSec: 0, preTasks: [], subTasks: [] }] }]; Object.assign(s.ui, { homeArea: 'rotinas', homeAreaDate: s.lastDate }); });
  await page.click('[data-action="routine-models"]');
  await page.click('[data-action="routine-add"]');
  await page.fill('#fr-nm', 'Manhã');
  await page.press('#fr-nm', 'Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'rt-quick');
  await page.keyboard.type('café 10 min');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Ler');
  await page.keyboard.press('Enter');
  await page.locator('[data-action="routine-idea"]').first().click();
  await page.fill('#rcfg-name', 'Manhã de folga');
  await page.fill('#rcfg-time', '08:15');
  await page.click('[data-action="routine-close-detail"]');
  assert.deepEqual(await get((s) => { const r = s.routines[1]; return [r.name, r.reminderTime, r.tasks.map((t) => [t.title, t.durationSec / 60])]; }), ['Manhã de folga', '08:15', [['Café', 10], ['Ler', 0], ['Beber água', 1]]]);

  await draw((s) => { s.ui.openRoutineDetailId = 'v'; });
  await page.locator('.swipe-surface[data-action="routine-item-edit"]').click();
  await page.fill('#ri-title', 'Copo grande');
  await page.click('[data-action="ri-min"][data-min="5"]');
  await page.click('[data-action="ri-toggle-day"][data-day="Dom"]');
  await page.click('[data-action="routine-item-save"]');
  assert.deepEqual(await get((s) => { const t = s.routines[0].tasks[0]; return [t.title, t.syncType, t.durationSec, t.days.length]; }), ['Copo grande', 'water', 300, 6]);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('[data-action="routine-del"]');
  assert.equal(await get((s) => s.routines.length), 1);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await get((s) => s.routines[0].name), 'Velha');
  assert.deepEqual(errors, []);
  await ctx.close();
});
