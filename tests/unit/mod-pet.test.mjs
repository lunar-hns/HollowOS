import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const P = await import(appModule('js/services/models/pet.js'));
const { state } = await import(appModule('js/state.js'));
const { petModule } = await import(appModule('js/modules/mod/pet.js'));
const TODAY = '2026-12-26'; // sábado

test('idade em dias, meses e anos', () => {
  assert.equal(P.petAge('2026-12-14', TODAY), '12 dias');
  assert.equal(P.petAge('2026-07-27', TODAY), '4 meses');
  assert.equal(P.petAge('2023-10-26', TODAY), '3 anos e 2 meses');
  assert.equal(P.petAge('2025-12-26', TODAY), '1 ano');
  assert.equal(P.petAge('', TODAY), '');
});

test('cuidados: conta em vezes, respeita os dias e volta a zero', () => {
  const pet = { cares: [{ id: 'r', times: 2 }, { id: 'a', times: 1 }, { id: 'x', times: 1, days: ['Seg'] }] };
  assert.deepEqual([1, 2, 0, 1].map(() => P.stepCare(pet, pet.cares[0], TODAY)), [1, 2, 0, 1]);
  const g = P.petProgress(pet, TODAY);
  assert.deepEqual([g.list.length, g.done, g.total], [2, 1, 3]);
});

test('saúde: só o registro mais recente de cada tipo vale; feito repete o intervalo', () => {
  const old = { type: 'Vacina', name: 'V10', date: '2024-12-01', next: '2025-12-01' };
  const cur = { type: 'Vacina', name: 'v10', date: '2025-12-20', next: '2026-12-20' };
  const visit = { type: 'Consulta', date: '2027-01-05' };
  assert.deepEqual(P.petPending({ health: [cur, visit, old] }, TODAY).map((x) => x.date), ['2026-12-20', '2027-01-05']);
  assert.deepEqual(P.repeatHealth(cur, TODAY), { type: 'Vacina', name: 'v10', date: TODAY, next: '2027-12-26' });
});

test('aniversário, gráfico de peso e gastos', () => {
  assert.deepEqual(P.petBirthday({ birth: '2022-01-10' }, TODAY), { date: '2027-01-10', years: 5 });
  assert.equal(P.petBirthday({ birth: TODAY }, TODAY), null);
  assert.deepEqual(P.weightPoints([{ date: '2026-01-01', kg: 10 }, { date: '2026-01-11', kg: 12 }], 100, 50, 10), [{ x: 10, y: 40 }, { x: 90, y: 10 }]);
  const entries = [
    { type: 'saida', category: 'Pets', amount: 10, date: '2026-12-01', petId: 'a' },
    { type: 'saida', category: 'Pets', amount: 5, date: '2026-11-01' },
    { type: 'saida', category: 'Pets', amount: 7, date: '2026-12-02', petId: 'b' }
  ];
  const one = P.petSpending(entries, 'a', true, TODAY);
  assert.deepEqual([one.month, one.year], [10, 15]);
  assert.equal(P.petSpending(entries, 'a', false, TODAY).year, 10);
});

test('hoje: nunca passa de 3 linhas, e a última junta os demais', () => {
  state.mods = { pet: { pets: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, cares: [{ id: `${id}1`, name: 'Ração', times: 1 }], log: {} })) } };
  const list = petModule.today(TODAY);
  assert.deepEqual(list.map((i) => [i.sub, i.open]), [['0/1', false], ['0/1', false], ['0/2', true]]);
  petModule.toggle('a', TODAY);
  assert.equal(petModule.today(TODAY)[0].done, true);
});
