import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const M = await import(appModule('js/services/models/saude.js'));

test('estoque: baixa ao tomar, volta ao desmarcar e não conta em dobro na virada', () => {
  const item = { taken: false, stock: M.newStock(10, 2, false, '2026-12-30') };
  const left = (d) => M.stockInfo(item, d).left;
  const mark = (on, d) => { item.taken = on; M.logDose(item, d, on); };
  assert.equal(left('2026-12-30'), 10);
  mark(true, '2026-12-30');
  assert.equal(left('2026-12-30'), 8);
  mark(false, '2026-12-30'); assert.equal(left('2026-12-30'), 10);
  mark(true, '2026-12-30'); M.logDose(item, '2026-12-30', true);
  item.taken = false; // virada do dia
  assert.equal(left('2026-12-31'), 8);
  item.taken = true; // marcado pela rotina, sem passar pelo log
  assert.equal(left('2026-12-31'), 6);
  M.logDose(item, '2026-12-31', true);
  assert.equal(left('2026-12-31'), 6);
});

test('estoque: anotado depois de tomar hoje, meio comprimido e aviso', () => {
  const item = { taken: true, stock: M.newStock(5, 1, true, '2026-12-30') };
  assert.deepEqual(M.stockInfo(item, '2026-12-30'), { left: 5, days: 5, low: true, ends: '2027-01-05' });
  item.taken = false; M.logDose(item, '2026-12-30', false);
  assert.equal(M.stockInfo(item, '2026-12-30').left, 6);
  assert.equal(M.stockInfo({ stock: M.newStock(5, 0.5, false, 'x') }, '2026-12-30').days, 10);
  assert.equal(M.stockInfo({ stock: M.newStock(0, 1, false, 'x'), taken: true }, '2026-12-30').left, 0);
  assert.equal(M.stockInfo({ name: 'x' }, '2026-12-30'), null);
});

test('água e sono: hoje vem do registro vivo; média ignora dias sem registro', () => {
  const days = M.lastDays({ waterBlocks: 3, sleepHours: 7, history: { '2026-12-29': { water: 6, sleep: 6 }, '2026-12-30': { water: 1 } } }, '2026-12-30');
  assert.equal(days.length, 14);
  assert.deepEqual(days.slice(-2), [{ iso: '2026-12-29', water: 3, sleep: 6 }, { iso: '2026-12-30', water: 1.5, sleep: 7 }]);
  assert.equal(M.average(days.map((d) => d.sleep)), 6.5);
});

test('cuidado: marcar hoje não muda a posição', () => {
  const r = { intervalDays: 7, history: ['2026-12-20'] };
  const before = M.careInfo(r, '2026-12-30');
  assert.equal(before.left, -3); assert.equal(before.due, true);
  r.history.push('2026-12-30');
  const after = M.careInfo(r, '2026-12-30');
  assert.equal(after.left, -3); assert.equal(after.done, true); assert.equal(after.due, false);
  assert.equal(M.careInfo({ intervalDays: 7 }, '2026-12-30').never, true);
});

test('medidas: IMC só com altura; a Dieta continua vendo o peso mais novo na frente', () => {
  const list = [{ date: '2026-12-30', waistCm: 80 }, { date: '2026-12-01', weightKg: 72 }, { date: '2026-12-20', weightKg: 70 }];
  assert.equal(M.bmi(list), null);
  list.push({ date: '2026-01-01', heightCm: 175 });
  assert.equal(M.bmi(list), 22.9);
  assert.equal(M.sortMeasures(list)[0].weightKg, 70);
  assert.deepEqual(M.series(list, 'weightKg').map((p) => p.v), [72, 70]);
  const pts = M.linePoints([{ iso: '2026-01-01', v: 1 }, { iso: '2026-01-02', v: 2 }, { iso: '2026-01-11', v: 3 }], { w: 120, h: 60, pad: 10 });
  assert.deepEqual(pts.map((p) => [p.x, p.y]), [[10, 50], [20, 30], [110, 10]]);
  assert.equal(M.linePoints([{ iso: '2026-01-01', v: 5 }, { iso: '2026-01-02', v: 5 }], { w: 120, h: 60, pad: 10 })[0].y, 30);
});

test('agenda: consulta, retorno sem repetir, exame, vacina e remédio acabando', () => {
  const today = '2026-12-30';
  const data = {
    consults: [
      { id: 'a', name: 'Dentista', date: '2026-12-01', back: '2027-01-10' }, { id: 'b', name: 'dentista ', date: '2027-01-10', time: '09:00' },
      { id: 'c', name: 'Pele', date: '2026-12-02', back: '2027-02-01' }, { id: 'd', name: 'Feita', date: today, done: true }
    ],
    exams: [{ id: 'e', name: 'Sangue', date: '2027-01-02' }, { id: 'f', name: 'Pronto', date: '2027-01-02', result: 'ok' }],
    vaccines: [{ id: 'v1', name: 'Gripe', date: '2025-01-01', next: '2026-01-01' }, { id: 'v2', name: 'gripe', date: '2026-02-01', next: '2027-02-01' }]
  };
  const groups = [{ items: [{ id: 'm', name: 'X', stock: M.newStock(3, 1, false, today) }, { id: 'n', name: 'Y', stock: M.newStock(60, 1, false, today) }] }];
  assert.deepEqual(M.buildHealthAgenda(data, groups, today).map((a) => [a.id, a.date]), [
    ['b', '2027-01-10'], ['c:r', '2027-02-01'], ['e', '2027-01-02'], ['v2', '2027-02-01'], ['m:estoque', '2027-01-02']
  ]);
});

test('ciclo: estimativa com faixa, só a partir de dois inícios', () => {
  assert.deepEqual(M.cycleStats([{ start: '2026-12-01' }], '2026-12-10'), { day: 10, avg: 0, from: '', to: '' });
  const s = M.cycleStats([{ start: '2026-12-01' }, { start: '2026-11-03' }, { start: '2026-10-04' }, { start: '2026-09-06' }], '2026-12-10');
  assert.deepEqual(s, { day: 10, avg: 29, from: '2026-12-28', to: '2027-01-01' });
  assert.equal(M.cycleStats([{ start: '2026-12-01' }, { start: '2026-05-01' }], '2026-12-10').avg, 0, 'intervalo com registro faltando fica de fora');
});

test('telefone para discar', () => {
  assert.equal(M.dialNumber('+55 (11) 99999-0000'), '+5511999990000');
  assert.equal(M.dialNumber('javascript:1'), '');
});
