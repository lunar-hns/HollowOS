import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const M = await import(appModule('js/services/models/carreira.js'));
const T = '2026-12-26';

test('hoje: focos agrupados, no máximo 3 itens e sem repetir entrega que já é foco', () => {
  const c = {
    focus: { date: T, items: [{ id: 'a', text: 'A', done: true }, { id: 'b', text: 'B', taskId: 't1' }] },
    tasks: [{ id: 't1', title: 'X', due: T }, { id: 't2', title: 'Y', due: T }, { id: 't3', title: 'Z', due: T, done: true, doneOn: T }, { id: 't4', title: 'W', due: '2026-12-25' }],
    jobs: [{ id: 'j', role: 'Dev', company: 'Loja', stage: 'Entrevista', nextDate: T, nextTime: '14:00' }]
  };
  const t = M.careerToday(c, T);
  assert.deepEqual(t.map((i) => [i.id, i.part, !!i.open]), [['focos', 0.5, true], ['vaga:j', undefined, false], ['prazos', 0.5, true]]);
  assert.equal(t[1].title, 'Entrevista: Dev, Loja');
  assert.equal(M.careerToday({ focus: { date: T, items: [{ id: 'a', text: 'A' }] } }, T)[0].id, 'foco:a');
  assert.deepEqual(M.careerToday({ focus: { date: '2026-12-25', items: [{ id: 'a', text: 'A' }] } }, T), []);
  assert.equal(M.focusLeft(c, '2026-12-27').length, 1);
});

test('agenda: prazo atrasado continua, entrevista passada e vaga encerrada saem', () => {
  const c = {
    tasks: [{ id: 't', title: 'R', due: '2026-12-20' }, { id: 'd', title: 'D', due: T, done: true }, { id: 'l', title: 'L', due: '2027-06-01' }],
    jobs: [
      { id: '1', role: 'A', stage: 'Entrevista', nextDate: '2026-12-20' },
      { id: '2', role: 'B', stage: 'Enviei', nextText: 'Cobrar retorno', nextDate: '2026-12-24' },
      { id: '3', role: 'C', stage: 'Não deu', nextDate: '2026-12-28' },
      { id: '4', role: 'D', stage: 'Quero', nextDate: '2026-12-28', nextDone: true }
    ]
  };
  assert.deepEqual(M.careerAgenda(c, T, 30).map((i) => i.title), ['Prazo: R', 'Cobrar retorno: B']);
  assert.deepEqual(M.sortJobs(c.jobs).map((j) => j.id), ['1', '2', '4', '3']);
  assert.equal(M.careerStatus(c, T).badge, 1);
});

test('semana e texto das conquistas', () => {
  const c = {
    tasks: [{ id: 't', done: true, doneOn: '2026-12-21' }, { id: 'u', done: true, doneOn: '2026-12-20' }],
    wins: [{ title: 'Site novo', date: '2026-12-22', detail: '20% mais vendas' }, { title: 'Curso', date: '2026-12-28' }],
    counters: [{ label: 'Reuniões', counts: { '2026-12-21': 2, '2026-12-27': 1, '2026-12-28': 9 } }]
  };
  assert.deepEqual(M.weekSummary(c, '2026-12-21'), { tasks: 1, wins: 1, counters: [{ label: 'Reuniões', total: 3 }] });
  assert.equal(M.winsText(c.wins), '28/12/2026: Curso\n22/12/2026: Site novo (20% mais vendas)');
});

test('começar o dia com um foco novo não perde o que ficou de ontem', () => {
  const c = { focus: { date: '2026-12-25', items: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B', done: true }, { id: 'c', text: 'C' }] } };
  c.focus = M.focusWith(c, T, [{ id: 'n', text: 'Novo' }]);
  assert.deepEqual([M.focusToday(c, T).length, M.focusLeft(c, T).map((f) => f.id), M.focusLeftDate(c, T)], [1, ['a', 'c'], '2026-12-25']);
  c.focus = M.focusWith(c, T, [...M.focusToday(c, T), ...M.focusLeft(c, T)], []);
  assert.deepEqual([M.focusToday(c, T).length, M.focusLeft(c, T), M.focusLeftDate(c, T)], [3, [], '']);
});

test('vaga: entrevista feita não volta a cobrar quando muda de etapa', () => {
  const j = { role: 'Dev', stage: 'Entrevista', nextDate: '2026-12-25', nextTime: '14:00' };
  const moved = { ...j, ...M.moveStage(j, 'Proposta', T) };
  assert.deepEqual([M.jobNext(moved), moved.nextText], [null, 'Entrevista']);
  assert.equal(M.jobNext({ ...j, nextDate: '2026-12-30', nextText: 'Mandar teste', ...M.moveStage({ ...j, nextDate: '2026-12-30', nextText: 'Mandar teste' }, 'Enviei', T) }).date, '2026-12-30');
});
