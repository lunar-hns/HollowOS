import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });
const OV = '#session-overlay';

async function start(ctx) {
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/services/session.js')).launchRoutineSession((await import('./js/state.js')).state.routines[0].id); });
  return { page, errors, tasks: () => page.evaluate(async () => (await import('./js/state.js')).state.routines[0].tasks.map((t) => !!t.done)) };
}

test('sprint: concluir tudo fecha a rotina com um único certo por item', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const { page, errors, tasks } = await start(ctx);
  assert.match(await page.textContent('#sess-eta'), /Este passo até \d\d:\d\d · tudo até/);
  const n = (await tasks()).length;
  for (let i = 0; i < n; i++) await page.click(`${OV} [data-action="session-done-next"]`);
  assert.ok((await page.textContent(OV)).includes('Tudo feito'));
  await page.click(`${OV} [data-action="session-close"]`);
  await page.click('#routine-dock [data-action="routine-screen-open"]');
  const pill = page.locator('.rt-tab-pill.is-done').first();
  assert.equal(await pill.locator('svg').count(), 1);
  assert.ok(!(await pill.textContent()).includes('✓'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sprint: travei divide, adia e pula; o final é honesto e retoma o que faltou', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const { page, errors, tasks } = await start(ctx);
  const first = await page.textContent(`${OV} .zen-title`);
  await page.click(`${OV} [data-action="session-stuck"]`);
  await page.fill('#sess-split', 'Pegar o copo\nEncher');
  await page.click('[data-action="session-split-save"]');
  assert.ok((await page.textContent('#sess-checklist-rows')).includes('Pegar o copo'));
  await page.click(`${OV} [data-action="session-stuck"]`);
  await page.click('[data-action="session-two-min"]');
  assert.match(await page.textContent('#sess-timer-val'), /0?2:00|0?1:5\d/);
  await page.click(`${OV} [data-action="session-stuck"]`);
  await page.click('[data-action="session-later"]');
  assert.notEqual(await page.textContent(`${OV} .zen-title`), first);
  await page.click(`${OV} [data-action="session-stuck"]`);
  await page.click('.modal-box [data-action="session-skip"]');
  const n = (await tasks()).length;
  for (let i = 0; i < n - 1; i++) await page.click(`${OV} [data-action="session-done-next"]`);
  assert.ok((await page.textContent(OV)).includes(`Você fez ${n - 1} de ${n}`));
  assert.equal(await page.evaluate(async () => { const S = (await import('./js/state.js')).state; return S.routines[0].completedDate === (await import('./js/utils.js')).todayISO(); }), false);
  await page.click(`${OV} [data-action="session-close"]`);
  await page.evaluate(async () => { (await import('./js/services/session.js')).launchRoutineSession((await import('./js/state.js')).state.routines[0].id); });
  await page.click(`${OV} [data-action="session-done-next"]`);
  assert.ok((await page.textContent(OV)).includes('Tudo feito'), 'retoma só o que faltava');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('exercícios: fotos embutidas aparecem sem internet e GIF quebrado cai para elas', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/exercisedb|githubusercontent/, (r) => r.abort());
  const { page } = await openApp(ctx, server.url);
  const open = (mediaUrl) => page.evaluate(async (url) => {
    const ex = { ...(await import('./js/state.js')).state.workout.locations.academia.splits[0].exercises[0], mediaUrl: url };
    (await import('./js/services/session.js')).startCustomSession({ mode: 'workout', refId: 'x', title: 'Treino', steps: [{ id: ex.id, kind: 'exercise', title: ex.name, rawName: ex.name, demoItem: ex, durationSec: 0 }] });
  }, mediaUrl);
  const loaded = () => page.waitForFunction(() => { const i = [...document.querySelectorAll('#sess-demo-slot img')]; return i.length === 2 && i.every((x) => x.complete && x.naturalWidth > 100 && x.src.includes('/assets/exercises/')); }, null, { timeout: 5000 });
  await open('');
  await loaded();
  await open('https://static.exercisedb.dev/media/sumiu.gif');
  await loaded();
  await ctx.close();
});

test('hoje: energia baixa oferece o Lite e o cartão Agora troca de sugestão', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.click('.checkin-slot [data-action="wl-set"][data-field="energy"][data-v="1"]');
  await page.click('.checkin-slot [data-action="toggle-low-battery"]');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.ui.lowBattery), true);
  const a = await page.textContent('.now-title');
  if (await page.locator('[data-action="now-other"]').count()) {
    await page.click('[data-action="now-other"]');
    assert.notEqual(await page.textContent('.now-title'), a);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** Rotina de três passos com pausa entre eles; abre o app na hora pedida. */
async function withRoutine(at) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  await ctx.clock.install({ time: new Date(at) });
  const { page, errors } = await openApp(ctx, server.url);
  const get = (fn) => page.evaluate(async (code) => new Function('s', `return (${code})(s)`)((await import('./js/state.js')).state), fn.toString());
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    const step = (id) => ({ id, title: `Passo ${id}`, durationSec: 60, done: false, syncType: '', preTasks: [], subTasks: [] });
    state.routines = [{ id: 'n', name: 'Noite', breakSec: 30, completedDate: null, tasks: [step('a'), step('b'), step('c')] }];
    state.healthGroups = []; state.diet.meals = []; state.tracker.waterBlocks = 6;
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  return { ctx, page, errors, get, launch: () => page.evaluate(async () => (await import('./js/services/session.js')).launchRoutineSession('n')) };
}
const next = (page) => page.click(`${OV} [data-action="session-done-next"]`);

test('sprint: retomar não pede de novo a pausa de um passo feito', async () => {
  const { ctx, page, errors, launch } = await withRoutine('2026-06-10T21:00:00');
  await launch();
  await next(page); await next(page); await next(page); // a, pausa, b
  await page.click(`${OV} [data-action="session-close"]`);
  await launch();
  assert.equal(await page.textContent(`${OV} .zen-title`), 'Passo c');
  await next(page);
  assert.ok((await page.textContent(OV)).includes('Tudo feito'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sprint: rotina da noite que passa da meia-noite não marca o dia seguinte', async () => {
  const { ctx, page, errors, get, launch } = await withRoutine('2026-06-10T23:55:00');
  await launch();
  await next(page); await next(page);
  await page.clock.setFixedTime(new Date('2026-06-11T00:10:00'));
  await page.evaluate(async () => (await import('./js/state.js')).checkRollover());
  for (let i = 0; i < 3; i++) await next(page);
  assert.ok((await page.textContent(OV)).includes('Tudo feito'));
  assert.deepEqual(await get((s) => [s.lastDate, s.routines[0].completedDate, s.routines[0].tasks.filter((t) => t.done).length]), ['2026-06-11', null, 0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('agora: "Só 5 min" de uma tarefa começa sozinho, não conta como estudo e pergunta se acabou', async () => {
  const { ctx, page, errors, get } = await withRoutine('2026-06-10T10:00:00');
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.routines = []; state.standaloneTasks = [{ id: 'x', title: 'Lavar a louça', recurrence: 'once', done: false }];
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  await page.click('.now-card [data-action="session-start-task-focus"]');
  assert.equal(await page.textContent('#sess-timer-status'), 'EM FOCO');
  await next(page);
  await page.click('[data-action="session-task-more"]');
  await next(page);
  await page.click('[data-action="session-task-done"]');
  assert.deepEqual(await get((s) => [s.standaloneTasks[0].completedDate, !!s.tracker.history['2026-06-10']?.study]), ['2026-06-10', false]);
  assert.equal(await page.locator('.now-card').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});
