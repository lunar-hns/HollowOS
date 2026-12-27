import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp, waitForApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const st = (page, fn) => page.evaluate(async (src) => { const S = await import('./js/state.js'); return new Function('state', `return (${src})(state)`)(S.state); }, fn.toString());
const goTab = (page, tab, ui = {}) => page.evaluate(async ([t, u]) => {
  const S = await import('./js/state.js');
  S.state.activeTab = t;
  Object.assign(S.state.ui, { openWorkoutGroupId: '', openWorkoutLoc: '', openWorkoutSplitId: '', workoutView: '', workoutEditMode: false }, u);
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, ui]);
const fits = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'estoura a largura');
const open360 = async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await ctx.route(/exercisedb|githubusercontent/, (r) => r.abort());
  return { ctx, ...(await openApp(ctx, server.url)) };
};

test('modelo de plano: prévia, troca, aparece na semana e desfaz', async () => {
  const { ctx, page, errors } = await open360();
  await goTab(page, '04');
  await fits(page);
  const before0 = await st(page, (s) => JSON.stringify(s.workout.weekSchedule));
  await page.click('[data-action="workout-plans"]');
  await page.click('[data-action="workout-plan-preview"][data-id="upper"]');
  assert.ok((await page.textContent('#modal-box')).includes('A · Superior'));
  assert.equal(await st(page, (s) => JSON.stringify(s.workout.weekSchedule)), before0, 'prévia não muda nada');
  await page.click('[data-action="workout-plan-apply"]');
  assert.match(await page.textContent('.treino-goal'), /\/4/);
  assert.equal(await st(page, (s) => s.workout.locations.plano.splits.length), 4);
  await fits(page);
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => JSON.stringify(s.workout.weekSchedule)), before0);
  assert.equal(await st(page, (s) => !!s.workout.locations.plano), false);
  await page.click('[data-action="workout-goal"]');
  await page.click('[data-goal="2"]');
  assert.match(await page.textContent('.treino-goal'), /\/2/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('carga: registra, repete ao marcar, mostra a evolução, apaga com desfazer', async () => {
  const { ctx, page, errors } = await open360();
  const sp = { openWorkoutGroupId: 'academia', openWorkoutLoc: 'academia', openWorkoutSplitId: 'sp_ac_a' };
  await goTab(page, '04', sp);
  await page.locator('[data-action="ex-log"]').first().click();
  await page.fill('#fl-c', '20');
  await page.click('[data-step="fl-c"][data-by="2.5"]');
  await page.fill('#fl-r', '10');
  await page.click('#fl-save');
  assert.match(await page.locator('.ex-load-pill').first().textContent(), /22,5 kg/);

  // Ontem no lugar de hoje: marcar o exercício repete a última carga; desmarcar tira.
  await page.evaluate(async () => {
    const S = (await import('./js/state.js')).state;
    Object.values(S.workout.log)[0].s[0][0] = (await import('./js/utils.js')).isoDaysAgo(1);
  });
  const rows = () => st(page, (s) => Object.values(s.workout.log)[0].s.length);
  await page.locator('[data-action="ex-check-today"]').first().click();
  assert.equal(await rows(), 2);
  await page.locator('[data-action="ex-check-today"]').first().click();
  assert.equal(await rows(), 1);

  await page.click('[data-action="workout-rest-cfg"]');
  await page.click('[data-rest="180"]');
  assert.ok(await st(page, (s) => s.workout.locations.academia.splits[0].exercises.every((e) => e.restSec === 180)));
  await fits(page);

  await goTab(page, '04');
  await page.click('#treino-evo summary');
  await page.locator('#treino-evo [data-action="workout-evo-open"]').first().click();
  await page.click('[data-evo-del]');
  assert.equal(await st(page, (s) => Object.keys(s.workout.log).length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await rows(), 1);
  await fits(page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sessão guiada: a carga muda ali mesmo e a última se repete ao concluir', async () => {
  const { ctx, page, errors } = await open360();
  await goTab(page, '04', { openWorkoutGroupId: 'academia', openWorkoutLoc: 'academia', openWorkoutSplitId: 'sp_ac_a' });
  await page.click('.page-workout-panel [data-action="workout-start-open"]');
  await page.click('#session-overlay [data-action="ex-log"]');
  await page.fill('#fl-c', '40');
  await page.click('#fl-save');
  assert.match(await page.textContent('#session-overlay .treino-sess-load'), /40 kg/);
  await page.evaluate(async () => {
    const S = (await import('./js/state.js')).state;
    Object.values(S.workout.log)[0].s[0][0] = (await import('./js/utils.js')).isoDaysAgo(1);
  });
  await page.click('#session-overlay [data-action="session-done-next"]');
  assert.deepEqual(await st(page, (s) => Object.values(s.workout.log)[0].s.map((r) => r[1])), [40, 40]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('treino de hoje do modelo aparece na lista do dia com o nome do plano e fecha ao marcar tudo', async () => {
  const { ctx, page, errors } = await open360();
  await page.evaluate(async () => {
    const S = (await import('./js/state.js')).state;
    const E = await import('./js/services/models/evolucao.js');
    const U = await import('./js/utils.js');
    E.applyPlan(S.workout, E.PLAN_TEMPLATES[0], (await import('./js/services/exercisePool.js')).EXERCISE_POOL, U.uid);
    S.workout.weekSchedule[U.todayDayPT()] = { loc: 'plano', splitId: S.workout.locations.plano.splits[0].id };
  });
  const item = () => page.evaluate(async () => (await import('./js/services/sessionBuilders.js')).getTodayDynamicItems().find((i) => i.itemKey === 'workout'));
  assert.match((await item()).title, /^Corpo inteiro · A/);
  const sid = await st(page, (s) => s.workout.locations.plano.splits[0].id);
  await goTab(page, '04', { openWorkoutGroupId: 'plano', openWorkoutLoc: 'plano', openWorkoutSplitId: sid });
  const n = await page.locator('[data-action="ex-check-today"]').count();
  for (let i = 0; i < n; i++) await page.locator('[data-action="ex-check-today"]').nth(i).click();
  assert.equal((await item()).done, true);
  // Marcado por engano: desmarcar um exercício reabre o treino do dia.
  await page.locator('[data-action="ex-check-today"]').first().click();
  assert.equal((await item()).done, false);
  // Quem tocou em "Concluir" decidiu: mexer nos exercícios não desfaz.
  await page.click('[data-action="workout-toggle-today"]');
  await page.locator('[data-action="ex-check-today"]').first().click();
  await page.locator('[data-action="ex-check-today"]').first().click();
  assert.equal((await item()).done, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cargas e meta continuam depois de reabrir o app', async () => {
  const { ctx, page } = await open360();
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    (await import('./js/services/models/evolucao.js')).logLoad(S.state.workout, { name: 'Supino', kg: 30, reps: 8, sets: 3 }, '2026-01-02');
    S.state.workout.weekGoal = 5;
    S.saveState();
  });
  await page.waitForTimeout(800);
  await page.reload();
  await waitForApp(page);
  assert.equal(await st(page, (s) => s.workout.log?.supino?.s[0][1]), 30);
  assert.equal(await st(page, (s) => s.workout.weekGoal), 5);
  await ctx.close();
});

test('cinco grupos cabem na tela sem buraco e apagar um grupo tem desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.workout.locations.g5 = { label: 'Corrida no parque', splits: [] }; });
  await goTab(page, '04');
  const [grid, last] = await page.evaluate(() => ['.workout-group-grid', '.workout-group-grid > :last-child'].map((q) => document.querySelector(q).getBoundingClientRect().right));
  assert.ok(Math.abs(grid - last) < 2, 'a última linha vai até a borda');
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), true, 'cabe sem rolar');
  await page.click('[data-action="workout-toggle-edit"]');
  await page.click('[data-action="workout-group-del"][data-group="g5"]');
  assert.equal(await st(page, (s) => !!s.workout.locations.g5), false);
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => s.workout.locations.g5.label), 'Corrida no parque');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sair do treino guiado no meio e tocar em Treinar volta para onde parou; Evolução não fecha sozinha', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const draw = () => page.evaluate(async () => (await import(document.querySelector('script[type=module]').getAttribute('src'))).render());
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.activeTab = '04';
    const day = (await import('./js/utils.js')).todayDayPT();
    state.workout.weekSchedule[day] = { loc: 'academia', splitId: state.workout.locations.academia.splits[0].id };
  });
  await draw();
  await page.click('#treino-evo summary');
  await page.waitForTimeout(100);
  await draw();
  assert.equal(await page.evaluate(() => document.getElementById('treino-evo').open), true);
  await page.click('[data-action="workout-start-today"]');
  await page.click('[data-action="session-done-next"]');
  await page.waitForTimeout(300);
  const second = await page.textContent('.zen-title');
  await page.click('[data-action="session-close"]');
  await page.click('[data-action="workout-start-today"]');
  assert.equal(await page.textContent('.zen-title'), second);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('respirar 5 minutos: um toque no tempo calcula os ciclos sem mudar a prática salva', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.activeTab = '08';
    state.workout.mind.breathingPatterns = [{ id: 'x', name: 'Calma', inhale: 4, hold1: 4, exhale: 4, hold2: 4, cycles: 6 }];
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  await page.click('[data-action="mind-time"][data-min="5"]');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.click('[data-action="mind-start-breath"]');
  assert.match(await page.textContent('#breath-cycle-lbl'), /de 19/);
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.workout.mind.breathingPatterns[0].cycles), 6);
  assert.deepEqual(errors, []);
  await ctx.close();
});
