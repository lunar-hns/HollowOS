import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const Q = await import(appModule('js/services/models/conquistas.js'));
const T = '2026-05-20';
const run = (s, today = T) => Q.collect(s, today, (d) => s.tracker?.history?.[d]?.dayScore || 0);
const days = (list, h = {}) => ({ tracker: { history: Object.fromEntries(list.map((d) => [d, { dayScore: 100, ...h }])) } });
const state = (f, id, got = {}) => Q.medalStates(f, got).find((x) => x.id === id);

test('30 medalhas em 5 famílias; estado vazio ou torto não quebra', () => {
  assert.equal(Q.MEDALS.length, 30);
  assert.equal(new Set(Q.MEDALS.map((m) => m.id)).size, 30);
  Q.FAMILIES.forEach((f) => assert.equal(Q.MEDALS.filter((m) => m.family === f.id).length, 6));
  for (const s of [{}, { mods: { casa: null, carreira: { tasks: 'x' } }, subs: null, projects: [null], vida: { wellness: [], goals: {} } }]) {
    assert.equal(Q.medalStates(run(s)).filter((x) => x.earned).length, 0);
  }
});

test('dias completos: total, sequência que já aconteceu e volta depois de pausa', () => {
  const f = run(days(['2026-04-01', '2026-04-02', '2026-04-03', '2026-04-20', '2026-05-01', '2027-01-01']));
  assert.equal(f.full.length, 5, 'data futura não conta');
  assert.deepEqual([state(f, 'dia5').earned, state(f, 'dia5').date], [true, '2026-05-01']);
  assert.deepEqual([state(f, 'fio3').earned, state(f, 'fio3').date], [true, '2026-04-03']);
  assert.deepEqual([state(f, 'fio7').earned, state(f, 'fio7').n], [false, 3]);
  assert.equal(state(f, 'volta').date, '2026-04-20');
});

test('medalha ganha não se perde e novidade usa a data real', () => {
  const f = run(days(['2026-04-01']));
  assert.deepEqual(Q.newAwards(f, {}, T), { dia1: '2026-04-01' });
  assert.deepEqual(Q.newAwards(f, { dia1: '2026-04-01' }, T), {});
  const lost = state(run({}), 'dia1', { dia1: '2026-04-01' });
  assert.deepEqual([lost.earned, lost.date], [true, '2026-04-01']);
  assert.deepEqual(Q.newAwards(run({ vida: { goals: [{ title: 'Ler mais', done: true }] } }), {}, T), { meta1: T }, 'sem data no dado, vale hoje');
});

test('metas de peso e comida não viram medalha', () => {
  const goals = [{ title: 'Perder peso', done: true }, { title: 'Chegar lá', unit: 'kg', done: true }, { title: 'Contar calorias', done: true }];
  assert.equal(state(run({ vida: { goals } }), 'meta1').earned, false);
});

test('mês dentro do limite: só mês fechado, com gastos de verdade', () => {
  const entries = (m, n, amount) => Array.from({ length: n }, (_, i) => ({ type: 'saida', amount, date: `${m}-0${i + 1}` }));
  const src = (list) => ({ vida: { money: { budget: 100, entries: list } } });
  assert.equal(state(run(src(entries('2026-04', 5, 20))), 'limite1').date, '2026-04-30');
  assert.equal(state(run(src(entries('2026-04', 5, 21))), 'limite1').earned, false);
  assert.equal(state(run(src(entries('2026-05', 5, 1))), 'limite1').earned, false);
  assert.equal(state(run(src(entries('2026-04', 4, 1))), 'limite1').earned, false);
});

test('mais perto, o que falta e a mais recente', () => {
  const s = Q.medalStates(run(days(['2026-05-01', '2026-05-03', '2026-05-05', '2026-05-07'])), {});
  const next = Q.nearest(s);
  assert.equal(next.id, 'dia5');
  assert.equal(Q.missing(next), 'Falta 1 dia completo');
  assert.equal(Q.latest(s).id, 'dia1');
  const six = Q.medalStates(run(days(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06'])), {});
  assert.notEqual(Q.nearest(six).measure, 'run', 'total vem antes de sequência');
  assert.equal(Q.missing(six.find((x) => x.id === 'fio7')), 'Melhor até agora: 6 de 7');
});

test('calendário e números do mês', () => {
  const s = { ...days(['2026-05-01', '2026-05-02'], { workout: true, sleep: 7 }), vida: { wellness: { '2026-05-02': { habits: ['a', 'b'] } }, money: { entries: [{ type: 'saida', amount: 10.5, date: '2026-05-03' }] }, mediaItems: [{ type: 'Livro', status: 'Concluído', finishedAt: '2026-05-09' }] } };
  s.tracker.history['2026-05-03'] = { sleep: 0 };
  const f = run(s);
  const g = Q.monthGrid(f.full, '2026-05', T);
  assert.deepEqual([g.blanks, g.days.length, g.days.filter((d) => d.on).length], [4, 31, 2]);
  assert.deepEqual(Q.monthStats(s, f, '2026-05'), { full: 2, workouts: 2, sleep: 7, habits: 2, books: 1, spent: 1050 });
  assert.equal(Q.monthStats(s, f, '2026-04').full, 0);
  assert.equal(Q.firstMonth(s, T), '2026-05');
});

test('toque errado: medalha de hoje sai se o registro for desfeito hoje; a de ontem fica', () => {
  const f = run({ vida: { goals: [{ title: 'Ler mais', done: false }] } });
  assert.deepEqual(Q.undoneAwards(f, { meta1: T, livro1: '2026-05-19' }, T), ['meta1']);
  assert.deepEqual(Q.undoneAwards(run({ vida: { goals: [{ title: 'Ler mais', done: true }] } }), { meta1: T }, T), []);
});
