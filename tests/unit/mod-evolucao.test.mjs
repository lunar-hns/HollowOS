import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const E = await import(appModule('js/services/models/evolucao.js'));
const { EXERCISE_POOL } = await import(appModule('js/services/exercisePool.js'));
const { addDays } = await import(appModule('js/services/lifeModel.js'));

const T = '2026-12-23'; // quarta
const ex = (o = {}) => ({ id: 'e1', name: 'Supino reto', sets: 3, reps: '8-12', history: [], ...o });
const wk = (exercises = [ex()]) => ({ locations: { academia: { splits: [{ id: 's1', name: 'A', exercises }] } }, weekSchedule: {} });
let n = 0;
const id = (p) => `${p}${++n}`;

test('lê carga e repetições de textos antigos', () => {
  assert.equal(E.parseKg('22,5kg cada lado'), 22.5);
  assert.equal(E.parseKg('2x10 kg'), 10);
  assert.equal(E.parseKg('30'), 30);
  assert.equal(E.parseKg('Peso corporal'), 0);
  assert.equal(E.parseReps('8-12'), 8);
  assert.equal(E.parseReps('No Reps (até falha)'), 0);
});

test('registro: um por dia, corrige no mesmo dia, recusa vazio', () => {
  const w = wk();
  E.logLoad(w, { name: 'Supino reto', kg: 20, reps: 10, sets: 3 }, T);
  E.logLoad(w, { name: ' supino  RETO', kg: '22,5', reps: 8, sets: 3 }, T);
  const s = E.exerciseSeries(w, 'Supino reto');
  assert.equal(s.entries.length, 1);
  assert.equal(s.last.kg, 22.5);
  assert.equal(E.logLoad(w, { name: 'Supino reto', kg: 0, reps: 0, sets: 3 }, addDays(T, 1)), null);
  assert.equal(E.logLoad(w, { name: 'Supino reto', kg: -5, reps: 8, sets: 0 }, addDays(T, 1)).kg, 0);
});

test('histórico antigo continua valendo e o registro novo do mesmo dia ganha', () => {
  const w = wk([ex({ history: [{ date: '2026-12-01', load: '30kg', reps: '6' }, { date: T, load: '10kg', reps: '6' }] })]);
  E.logLoad(w, { name: 'Supino reto', kg: 25, reps: 8, sets: 3 }, T);
  const s = E.exerciseSeries(w, 'Supino reto');
  assert.deepEqual(s.entries.map((e) => e.kg), [30, 25]);
  assert.equal(s.best.kg, 30);
  const undo = E.removeLoad(w, 'Supino reto', '2026-12-01');
  assert.equal(E.exerciseSeries(w, 'Supino reto').entries.length, 1);
  undo();
  assert.equal(E.exerciseSeries(w, 'Supino reto').entries.length, 2);
});

test('repetir a última: não inventa carga, não passa por cima e sai ao desmarcar', () => {
  const w = wk();
  assert.equal(E.repeatLastLoad(w, ex(), T), null);
  E.logLoad(w, { name: 'Supino reto', kg: 20, reps: 10, sets: 3 }, addDays(T, -2));
  assert.equal(E.repeatLastLoad(w, ex(), T).kg, 20);
  E.dropAutoLoad(w, 'Supino reto', T);
  assert.equal(E.exerciseSeries(w, 'Supino reto').entries.length, 1);
  E.logLoad(w, { name: 'Supino reto', kg: 30, reps: 5, sets: 3 }, T);
  assert.equal(E.repeatLastLoad(w, ex(), T), null);
  E.dropAutoLoad(w, 'Supino reto', T);
  assert.equal(E.exerciseSeries(w, 'Supino reto').last.kg, 30);
});

test('teto por exercício e geral, sem perder o recorde', () => {
  const w = wk();
  E.logLoad(w, { name: 'Supino reto', kg: 100, reps: 5, sets: 1 }, '2025-01-01');
  for (let i = 0; i < 80; i++) E.logLoad(w, { name: 'Supino reto', kg: 50, reps: 5, sets: 1 }, addDays('2025-01-02', i));
  const s = E.exerciseSeries(w, 'Supino reto');
  assert.equal(s.entries.length, E.MAX_PER_EXERCISE);
  assert.equal(s.best.kg, 100);
  for (let k = 0; k < 30; k++) for (let i = 0; i < 55; i++) E.logLoad(w, { name: `Ex ${k}`, kg: 10, reps: 5, sets: 1 }, addDays('2025-06-01', i));
  assert.ok(Object.values(w.log).reduce((a, r) => a + r.s.length, 0) <= E.MAX_ENTRIES);
  assert.ok(JSON.stringify(w.log).length < 60000);
});

test('volume da semana (segunda a domingo), recordes e troca de nome', () => {
  assert.equal(E.weekStart(T), '2026-12-21');
  assert.equal(E.weekStart('2026-12-27'), '2026-12-21');
  const w = wk();
  E.logLoad(w, { name: 'Supino reto', kg: 20, reps: 10, sets: 3 }, '2026-12-20');
  E.logLoad(w, { name: 'Supino reto', kg: 30, reps: 10, sets: 2 }, '2026-12-21');
  E.logLoad(w, { name: 'Prancha', kg: 5, reps: 30, sets: 3, unit: 's' }, T);
  assert.equal(E.entryLabel(E.exerciseSeries(w, 'Prancha').last), '5 kg × 30 s');
  assert.ok(E.isTimed('30s') && !E.isTimed('10-15') && !E.isTimed('10 repetições'));
  assert.deepEqual(E.weekVolume(w, T), { now: { kg: 600, sets: 5 }, prev: { kg: 600, sets: 3 } });
  assert.deepEqual(E.recentRecords(w, '2026-12-01').map((r) => r.name), ['Supino reto'], 'primeiro registro não é recorde');
  w.locations.academia.splits[0].exercises[0].name = 'Supino barra';
  E.renameLoads(w, 'Supino reto', 'Supino barra');
  assert.equal(E.exerciseSeries(w, 'Supino barra').entries.length, 2);
});

test('meta da semana: segue a agenda ou o número escolhido', () => {
  const w = wk();
  const tracker = { workoutDoneDate: T, history: { '2026-12-20': { workout: true }, '2026-12-21': { workout: true }, [T]: { workout: false } } };
  assert.deepEqual(E.weekProgress(w, tracker, T), { done: 2, goal: 3 });
  w.weekSchedule = { Seg: { loc: 'academia', splitId: 's1' }, Ter: { loc: 'off' }, Sex: { loc: 'sumiu' } };
  assert.equal(E.weekProgress(w, tracker, T).goal, 1);
  w.weekGoal = 5;
  assert.equal(E.weekProgress(w, tracker, T).goal, 5);
});

test('modelos: exercícios do catálogo, dias certos, outros grupos intactos e desfazer', () => {
  assert.deepEqual(E.PLAN_TEMPLATES.map((t) => t.days.length), [3, 4, 3, 3]);
  for (const tpl of E.PLAN_TEMPLATES) {
    const w = wk();
    w.weekSchedule = { Seg: { loc: 'academia', splitId: 's1' } };
    w.weekGoal = 6;
    const before = structuredClone(w);
    const undo = E.applyPlan(w, tpl, EXERCISE_POOL, id);
    assert.equal(E.scheduledDays(w), tpl.days.length);
    assert.equal(tpl.splits.length, tpl.days.length);
    assert.deepEqual(w.locations.academia, before.locations.academia);
    assert.ok(w.locations.plano.splits.every((s) => s.exercises.length >= 5 && s.exercises.every((x) => x.fdbId)));
    undo();
    assert.deepEqual(w, before);
  }
  assert.equal(E.commonRest([{ restSec: 60 }, { restSec: 90 }, { restSec: 60 }]), 60);
  assert.equal(E.commonRest([]), 0);
});
