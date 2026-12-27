/** Instalação nova nasce limpa; quem já usa o app não perde nem ganha nada com isso. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';
import { STORAGE_KEY, exampleState } from '../helpers/exemplos.mjs';

const storage = installEnv({ examples: false });
const S = await import(appModule('js/state.js'));

test('instalação nova não traz nada que a pessoa não cadastrou', () => {
  const s = S.state;
  assert.deepEqual(s.healthGroups.flatMap((g) => g.items), []);
  for (const k of ['radar', 'courses', 'extraStudies', 'hobbies', 'projects', 'inbox', 'ideaBank', 'subs', 'diary']) assert.deepEqual(s[k], [], k);
  for (const k of ['events', 'mediaItems', 'selfKnowledge', 'goals', 'lists', 'people', 'documents']) assert.deepEqual(s.vida[k], [], k);
  assert.deepEqual([s.news.items, s.diet.combos, s.diet.shoppingManual], [[], [], []]);
  assert.ok(Object.values(s.diet.plan).every((d) => !Object.keys(d.slots).length), 'cardápio em branco');
  assert.ok(Object.values(s.workout.weekSchedule).every((d) => d.loc === 'off'), 'sem treino marcado');
  assert.deepEqual(Object.keys(s.tracker.history).length, 1, 'só o registro de hoje');
  assert.equal(s.tracker.waterBlocks, 0);
  assert.equal(s.dataUpdatedAt, '', 'aparelho novo: o Drive pode baixar sem conflito');
});

test('instalação nova traz as ferramentas: duas rotinas curtas, treinos, respirações e cadernos', () => {
  const s = S.state;
  assert.deepEqual(s.routines.map((r) => [r.name, r.tasks.length]), [['Manhã', 3], ['Noite', 3]]);
  assert.ok(s.workout.locations.academia.splits.length && s.workout.mind.breathingPatterns.length && s.diaryBooks.length && s.diet.meals.length);
});

test('quem já usa: abrir a versão nova não muda, não apaga e não limpa os exemplos guardados', () => {
  const saved = { ...exampleState(), updatedAt: '2026-12-20T10:00:00.000Z', dataUpdatedAt: '2026-12-20T10:00:00.000Z' };
  saved.courses[0].name = 'Meu curso';
  saved.healthGroups[0].items = [];
  saved.workout.weekSchedule.Seg = { loc: 'off', splitId: '' };
  const out = S.normalizeState(structuredClone(saved));
  for (const k of ['routines', 'healthGroups', 'radar', 'courses', 'extraStudies', 'hobbies', 'diary', 'projects', 'inbox', 'ideaBank', 'subs']) assert.deepEqual(out[k], saved[k], k);
  for (const k of ['events', 'mediaItems', 'selfKnowledge']) assert.deepEqual(out.vida[k], saved.vida[k], k);
  assert.deepEqual([out.workout.weekSchedule, out.diet.combos, out.diet.weekPlan, out.news.items], [saved.workout.weekSchedule, saved.diet.combos, saved.diet.weekPlan, saved.news.items]);
  assert.equal(out.diet.plan.Seg.slots.almoco.dishId, 'cb_princ1');
  assert.deepEqual(S.normalizeState(structuredClone(out)), out, 'abrir de novo também não muda nada');
});

test('quem já usa: o que está gravado volta inteiro ao abrir o app', async () => {
  storage.set(STORAGE_KEY, JSON.stringify({ ...exampleState(), updatedAt: '2026-12-20T10:00:00.000Z' }));
  const again = await import(appModule('js/state.js') + '?usado');
  assert.equal(again.state.courses.length, 2);
  assert.equal(again.state.projects.length, 3);
  assert.equal(again.state.healthGroups.flatMap((g) => g.items).length, 5);
});
