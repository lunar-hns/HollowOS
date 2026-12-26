import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const M = await import(appModule('js/services/models/eu.js'));

test('como vai a vida: compara com a última semana registrada, mesmo pulando semanas', () => {
  const full = Object.fromEntries(M.LIFE_AREAS.map((a) => [a.id, 3]));
  const checks = { '2026-11-30': { scores: { ...full, saude: 1 } }, '2026-12-07': { scores: {} }, '2026-12-21': { scores: { ...full, casa: 0 } } };
  const c = M.lifeCheck(checks, '2026-12-21');
  assert.deepEqual([c.filled, c.complete, c.prevWeek], [7, false, '2026-11-30']);
  assert.equal(c.areas.find((a) => a.id === 'saude').delta, 2);
  assert.equal(c.areas.find((a) => a.id === 'casa').delta, null);
  assert.equal(M.lifeCheck({}, '2026-12-21').filled, 0);
});

test('cartas: fechadas até a data; as prontas vêm primeiro', () => {
  const l = [{ id: 'f', openOn: '2027-05-01' }, { id: 'lida', openOn: '2026-01-01', openedOn: '2026-01-02' }, { id: 'hoje', openOn: '2026-12-26' }];
  assert.deepEqual(M.sortLetters(l, '2026-12-26').map((x) => x.id), ['hoje', 'f', 'lida']);
  assert.equal(M.letterReady(l[0], '2027-04-30'), false);
  assert.equal(M.waitLabel('2026-12-26', '2026-12-27'), 'amanhã');
  assert.equal(M.waitLabel('2026-12-26', '2028-12-26'), 'em 2 anos');
});

test('pausa de tela: tempo, melhor sequência e nada de comida, peso ou jejum', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const p = { startedAt: '2026-12-24T09:00:00Z', best: 100 };
  assert.equal(M.spanLabel(M.pauseMinutes(p, now)), '2 dias e 3 h');
  assert.equal(M.pauseBest(p, now), 3060);
  assert.equal(M.pauseBest({ ...p, best: 9999 }, now), 9999);
  ['comida', 'comer doce', 'Jejum', 'açúcar', 'refeição', 'dieta', 'peso', 'iFood', 'lanche'].forEach((t) => assert.equal(M.isFoodOrWeight(t), true, t));
  ['Instagram', 'TikTok', 'jogos', 'compras online', 'celular na cama', 'comentários', 'pesquisar sintomas'].forEach((t) => assert.equal(M.isFoodOrWeight(t), false, t));
});

test('quadro: muda de posição sem mexer na frase do topo', () => {
  const b = [{ id: 'a', kind: 'chips' }, { id: 'm', kind: 'mantra' }, { id: 'b', kind: 'note' }, { id: 'c', kind: 'split' }];
  assert.deepEqual(M.moveBlock(b, 'c', 0).map((x) => x.id), ['m', 'c', 'a', 'b']);
  assert.equal(M.moveBlock(b, 'x', 0), b);
});

test('metas: horizonte pelo prazo, progresso e próximo passo', () => {
  const h = (goal) => M.goalHorizon(goal, '2026-12-26');
  assert.deepEqual([h({ deadline: '2026-12-31' }), h({ deadline: '2026-10-01' }), h({ deadline: '2027-01-02' }), h({ deadline: '2027-11-01' }), h({ deadline: '2029-01-01' })], ['mes', 'mes', 'semestre', 'ano', 'dia']);
  assert.deepEqual([h({}), h({ horizon: 'ano' }), h({ horizon: 'ano', deadline: '2026-12-30' })], ['dia', 'ano', 'mes']);
  const steps = [{ id: '1', text: 'A', done: true }, { id: '2', text: 'B', done: false }];
  assert.equal(M.goalProgress({ steps }).pct, 50);
  assert.equal(M.goalProgress({ steps, target: 10, current: 1 }).pct, 10);
  assert.equal(M.goalProgress({}).has, false);
  assert.equal(M.nextStep({ steps }).id, '2');
});

test('passos: editar o texto não perde o que já foi feito nem a tarefa ligada', () => {
  let n = 0;
  const id = () => `n${++n}`;
  const old = [{ id: '1', text: 'A', done: true }, { id: '2', text: 'B', done: false, taskId: 't' }];
  assert.deepEqual(M.linesToSteps('B\nC\nA', old, id).map((s) => [s.id, s.done]), [['2', false], ['n1', false], ['1', true]]);
  assert.deepEqual(M.linesToSteps('A\nB melhor', old, id)[1], { id: '2', text: 'B melhor', done: false, taskId: 't' });
  assert.equal(new Set(M.linesToSteps('X\nX', [], id).map((s) => s.id)).size, 2);
  const st = (task) => M.stepTaskState({ taskId: 't' }, [{ id: 't', ...task }], '2026-12-26');
  assert.deepEqual([st({ onlyDate: '2026-12-26' }), st({ onlyDate: '2026-12-25' }), st({ done: true }), M.stepTaskState({}, [], '2026-12-26')], ['na-lista', 'livre', 'feita', 'livre']);
});
