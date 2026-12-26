import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { state } = await import(appModule('js/state.js'));
const { todayISO } = await import(appModule('js/utils.js'));
const { registerModules, modData } = await import(appModule('js/services/registry.js'));
const D = await import(appModule('js/services/dayPlan.js'));
const H = await import(appModule('js/services/habits.js'));

const today = todayISO();
const finish = () => {
  state.routines.forEach((r) => { r.completedDate = today; });
  state.standaloneTasks = [];
  state.healthGroups.forEach((g) => g.items.forEach((i) => { i.taken = true; }));
  state.diet.meals.forEach((m) => { m.done = true; });
  state.radar.forEach((r) => { r.history = [today]; });
  state.hobbies.forEach((h) => { h.practiceDates = [today]; });
  Object.assign(state.tracker, { waterBlocks: 6, sleepHours: 7, workoutDoneDate: today });
  state.tracker.history[today] = { ...state.tracker.history[today], study: true };
  state.news = { ...state.news, lastReadDate: today };
  H.habitsOn(today).filter((h) => !h.done).forEach((h) => H.toggleHabit(h.id, today));
};

test('100% só com tudo feito; um hábito ou um item de módulo pendente segura em menos de 100', () => {
  registerModules([{ id: 'teste', label: 'Teste', ico: 'home', today: () => [{ id: 'a', title: 'Limpar', done: modData('teste').ok === true }] }]);
  finish();
  assert.ok(D.scoreOf(D.dayItems(today)) < 100, 'falta o módulo');
  modData('teste').ok = true;
  assert.equal(D.scoreOf(D.dayItems(today)), 100);
  H.toggleHabit('luz', today);
  assert.ok(D.scoreOf(D.dayItems(today)) < 100, 'falta o hábito');
  H.toggleHabit('luz', today);
  state.ui.hiddenMods = ['teste'];
  modData('teste').ok = false;
  assert.equal(D.scoreOf(D.dayItems(today)), 100, 'seção escondida não conta');
  state.ui.hiddenMods = [];
});

test('módulo com erro não derruba o dia; parcial conta em parte e nunca arredonda para 100', () => {
  registerModules([{ id: 'ruim', label: 'Ruim', ico: 'home', today: () => { throw new Error('x'); } }]);
  assert.doesNotThrow(() => D.dayItems(today));
  assert.equal(D.scoreOf([{ done: true }, { done: false, part: 0.5 }]), 75);
  assert.equal(D.scoreOf([{ done: true }, { done: false, part: 1 }]), 99);
  assert.equal(D.scoreOf([]), 0);
  registerModules([]);
});

test('hábito com dias marcados só aparece neles', () => {
  const h = { id: 'x', label: 'X', ico: 'sun', days: ['Seg'] };
  assert.equal(H.habitActiveOn(h, '2026-12-28'), true);
  assert.equal(H.habitActiveOn(h, '2026-12-27'), false);
});

test('Saúde escondida tira remédios e cuidados do dia; sem curso não há estudo', () => {
  const kinds = () => new Set(D.dayItems().map((i) => i.group));
  state.healthGroups = [{ id: 'g', name: 'G', items: [{ id: 'm', name: 'Remédio', taken: false }] }];
  state.ui.hiddenMods = [];
  assert.ok(kinds().has('Remédios'));
  state.ui.hiddenMods = ['saude'];
  assert.ok(!kinds().has('Remédios') && !kinds().has('Cuidados'));
  state.ui.hiddenMods = [];
  state.courses = [];
  state.tracker.history = {};
  assert.ok(!kinds().has('Estudos'));
});
