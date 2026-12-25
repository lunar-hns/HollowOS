import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const B = await import(appModule('js/services/backupPreview.js'));
const R = await import(appModule('js/modules/revisao.js'));

test('backup: rejeita arquivos que não são do HollowOS', () => {
  assert.equal(B.validateBackup(null).ok, false);
  assert.equal(B.validateBackup([1, 2]).ok, false);
  assert.equal(B.validateBackup({ nome: 'outra coisa', itens: [] }).ok, false);
  assert.equal(B.validateBackup({ version: '6.0', routines: 'x', diet: {} }).ok, false, 'rotinas inválidas');
  assert.equal(B.validateBackup({ version: '6.0', routines: [], diet: {}, diary: [] }).ok, true);
});

test('backup: resume e aponta o que seria perdido', () => {
  const backup = { version: '6.0', routines: [{ tasks: [1, 2] }], diary: [{}], diet: { combos: [] } };
  const current = { routines: [{ tasks: [1] }, { tasks: [1, 2, 3] }], diary: [{}, {}, {}], diet: { combos: [] } };
  const { rows, losing } = B.compareWithCurrent(backup, current);
  const get = (label) => rows.find((r) => r.label === label);
  assert.deepEqual([get('Rotinas').backup, get('Rotinas').current], [1, 2]);
  assert.deepEqual([get('Tarefas nas rotinas').backup, get('Tarefas nas rotinas').current], [2, 4]);
  assert.deepEqual(losing.map((r) => r.label), ['Rotinas', 'Tarefas nas rotinas', 'Entradas nos Cadernos']);
  assert.equal(B.backupDate({ updatedAt: 'x' }), 'x');
  assert.equal(B.backupDate({ dataUpdatedAt: 'y', updatedAt: 'x' }), 'y');
});

test('revisão: semana começa na segunda-feira', () => {
  assert.equal(R.weekKeyFor('2026-12-25'), '2026-12-21'); // sexta -> segunda
  assert.equal(R.weekKeyFor('2026-12-21'), '2026-12-21'); // segunda
  assert.equal(R.weekKeyFor('2026-12-27'), '2026-12-21'); // domingo pertence à semana anterior
  assert.equal(R.weekKeyFor('2027-01-01'), '2026-12-28'); // virada de ano
});

test('revisão: métricas de 7 dias a partir do histórico', () => {
  const day = (n) => `2026-12-${String(25 - n).padStart(2, '0')}`;
  const history = {
    [day(0)]: { water: 6, sleep: 8, routines: 2, meds: 2, medsTotal: 2, meals: 3, workout: true, study: true },
    [day(1)]: { water: 2, sleep: 6, routines: 1, meds: 1, medsTotal: 2, meals: 1, workout: false, study: false },
    [day(8)]: { water: 6, routines: 5, workout: true } // semana anterior
  };
  const m = R.computeWeekMetrics(history, 0, day);
  assert.equal(m.loggedDays, 2);
  assert.equal(m.routines, 3);
  assert.equal(m.workouts, 1);
  assert.equal(m.studyDays, 1);
  assert.equal(m.waterLitersAvg, 2); // (6+2) blocos * 0.5 L / 2 dias
  assert.equal(m.sleepAvg, 7);
  assert.equal(m.medsPct, 75);
  assert.equal(m.bestDay, day(0));
  const prev = R.computeWeekMetrics(history, 7, day);
  assert.equal(prev.routines, 5);
  assert.equal(prev.medsPct, null, 'sem dados de medicação');
  assert.equal(R.computeWeekMetrics({}, 0, day).bestDay, '');
});
