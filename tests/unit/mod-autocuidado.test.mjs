import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const A = await import(appModule('js/services/models/autocuidado.js'));
const TODAY = '2026-12-26'; // sábado

test('rotina: conta só os passos que valem no dia', () => {
  const steps = [{ id: 'a', turn: 'manha' }, { id: 'b', turn: 'manha', days: ['Seg'] }, { id: 'c', turn: 'noite', days: ['Sáb'] }];
  const log = { [TODAY]: ['a', 'b'] };
  assert.deepEqual([A.turnProgress(steps, log, 'manha', TODAY).done, A.turnProgress(steps, log, 'manha', TODAY).total], [1, 1]);
  assert.deepEqual([A.turnProgress(steps, log, 'noite', TODAY).done, A.turnProgress(steps, log, 'noite', TODAY).total], [0, 1]);
  assert.deepEqual([3, 4, 14, 15, 23].map(A.currentTurn), ['noite', 'manha', 'manha', 'noite', 'noite']);
});

test('ordem: muda dentro do turno e não mexe no outro', () => {
  const s = [{ id: 'a', turn: 'manha' }, { id: 'n', turn: 'noite' }, { id: 'b', turn: 'manha' }, { id: 'c', turn: 'manha' }];
  A.moveStep(s, s[3], 1);
  assert.deepEqual(s.filter((x) => x.turn === 'manha').map((x) => x.id), ['c', 'a', 'b']);
  assert.equal(s.length, 4);
});

test('próxima data: intervalo, início marcado, dias da semana e item do radar antigo', () => {
  assert.equal(A.nextCare({ every: 7, history: ['2026-12-25'] }, TODAY), '2027-01-01');
  assert.equal(A.nextCare({ every: 7, history: [] }, TODAY), TODAY);
  assert.equal(A.nextCare({ every: 7, history: [], start: '2026-12-30' }, TODAY), '2026-12-30');
  assert.equal(A.nextCare({ intervalDays: 2, history: ['2026-12-20'] }, TODAY), '2026-12-22');
  assert.equal(A.nextCare({ days: ['Sáb'], history: [] }, TODAY), TODAY);
  assert.equal(A.nextCare({ days: ['Sáb'], history: [TODAY] }, TODAY), '2027-01-02');
  assert.equal(A.nextCare({ days: ['Seg'], history: [] }, TODAY), '2026-12-28');
});

test('marcar e desmarcar volta ao que era, e o feito continua na conta do dia', () => {
  const c = { id: 'x', name: 'Unhas', every: 10, history: ['2026-12-10'] };
  assert.equal(A.careState(c, TODAY).due, true);
  assert.equal(A.toggleCare(c, TODAY), true);
  assert.equal(A.caresToday([c], TODAY).length, 1);
  assert.equal(A.careState(c, TODAY).due, false);
  assert.equal(A.toggleCare(c, TODAY), false);
  assert.deepEqual(c.history, ['2026-12-10']);
  assert.deepEqual(A.withLast(['2026-12-01', '2026-12-10'], '2026-12-12'), ['2026-12-01', '2026-12-12']);
});

test('produto: vale a validade que vier antes; meses curtos', () => {
  assert.equal(A.productExpires({ opened: '2026-08-31', months: 6 }), '2027-02-28');
  assert.equal(A.productExpires({ opened: '2026-08-31', months: 6, expires: '2027-01-10' }), '2027-01-10');
  assert.equal(A.productExpires({ opened: '2026-08-31', months: 0 }), '');
});

test('pele: conta os últimos 30 dias', () => {
  assert.deepEqual(A.skinSummary({ [TODAY]: 'Bem', '2026-12-20': 'Bem', '2026-12-21': 'Seca', '2026-10-01': 'Seca' }, TODAY), [['Bem', 2], ['Seca', 1]]);
});

test('turnos: manhã, dia, noite e ambos ficam estritamente isolados', () => {
  const steps = [
    { id: 's_m', turn: 'manha' },
    { id: 's_d', turn: 'dia' },
    { id: 's_n', turn: 'noite' },
    { id: 's_a', turn: 'ambos' }
  ];
  const log = { [TODAY]: ['s_m', 's_a@manha'] };
  const manha = A.turnProgress(steps, log, 'manha', TODAY);
  const noite = A.turnProgress(steps, log, 'noite', TODAY);
  assert.deepEqual(manha.list.map((s) => s.id), ['s_m', 's_d', 's_a']);
  assert.equal(manha.done, 2);
  assert.deepEqual(noite.list.map((s) => s.id), ['s_n', 's_a']);
  assert.equal(noite.done, 0, 'marcar passo "ambos" na manhã não marca na noite');

  assert.equal(A.shiftMatches('noite', 'manha'), false);
  assert.equal(A.shiftMatches('manha', 'noite'), false);
  assert.equal(A.shiftMatches('dia', 'manha'), true);
  assert.equal(A.shiftMatches('dia', 'noite'), false);
  assert.equal(A.shiftMatches('ambos', 'manha'), true);
  assert.equal(A.shiftMatches('ambos', 'noite'), true);
  assert.equal(A.shiftMatches('qualquer', 'manha'), null);
});
