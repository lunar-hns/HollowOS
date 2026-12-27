import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const F = await import(appModule('js/services/models/flashcards.js'));
const T = '2026-12-26';
const card = (x = {}) => ({ id: 'c', ...F.newCard(T, { front: 'a', back: 'b' }), ...x });

test('intervalos: bom cresce, difícil cresce pouco, errei volta amanhã; facilidade tem piso', () => {
  let c = card();
  const ivls = [];
  let day = T;
  for (let i = 0; i < 5; i++) { c = F.gradeCard(c, 'bom', day); ivls.push(c.ivl); day = c.due; }
  assert.deepEqual(ivls, [2, 5, 13, 33, 83]);
  assert.equal(F.gradeCard(card({ ivl: 10 }), 'dificil', T).ivl, 12);
  assert.equal(F.gradeCard(card(), 'dificil', T).due, '2026-12-27');
  const wrong = F.gradeCard(card({ ivl: 30, ease: 1.4 }), 'errei', T);
  assert.deepEqual([wrong.ivl, wrong.ease, wrong.due, wrong.last], [1, 1.3, '2026-12-27', T]);
  assert.equal(F.gradeCard(card({ ivl: 300 }), 'bom', T).ivl, 365);
});

test('segunda nota no mesmo dia e treino antes da hora não mexem na agenda; errar antes traz para amanhã', () => {
  const once = F.gradeCard(card(), 'errei', T);
  assert.deepEqual(F.gradeCard(once, 'bom', T), once);
  const early = card({ due: '2027-01-10', ivl: 15, last: '2026-12-20' });
  assert.deepEqual(F.gradeCard(early, 'bom', T), early);
  const back = F.gradeCard(early, 'errei', T);
  assert.deepEqual([back.due, back.ivl, back.last], ['2026-12-27', 1, '2026-12-20']);
  assert.deepEqual(F.gradeCard(back, 'errei', T), back);
});

test('fila do dia: respeita o limite, desconta o que já foi e põe a matéria da prova na frente', () => {
  const cards = Array.from({ length: 30 }, (_, i) => card({ id: `c${i}`, sid: i < 25 ? 'x' : 'prova', due: '2026-12-01' }));
  assert.equal(F.dueQueue(cards, T).length, 20);
  assert.equal(F.dueQueue(cards, T, 20, ['prova'])[0].sid, 'prova');
  cards.slice(0, 15).forEach((c) => { c.last = T; });
  assert.equal(F.dueQueue(cards, T).length, 5);
  assert.equal(F.dueQueue([card({ due: '2026-12-27' })], T).length, 0);
  assert.equal(F.dueQueue(undefined, T).length, 0);
});

test('colar vários: ponto e vírgula ou tabulação; devolve as linhas incompletas', () => {
  const r = F.parseCards('Capital da França ; Paris\n\nH2O\tágua; líquida\nsem verso\n; só verso');
  assert.deepEqual(r.ok, [{ front: 'Capital da França', back: 'Paris' }, { front: 'H2O', back: 'água; líquida' }]);
  assert.deepEqual(r.rest, ['sem verso', '; só verso']);
});

test('provas: passada some, entrega atrasada fica, perto = 7 dias', () => {
  const ex = [
    { id: 'p', type: 'Prova', date: '2026-12-25' }, { id: 'e', type: 'Entrega', date: '2026-12-25' },
    { id: 'n', type: 'Prova', date: '2027-01-02' }, { id: 'l', type: 'Prova', date: '2027-01-03' }, { id: 'd', type: 'Prova', date: T, done: T }
  ];
  assert.deepEqual(F.openExams(ex, T).map((e) => e.id), ['e', 'n', 'l']);
  assert.deepEqual(F.nearExams(ex, T).map((e) => e.id), ['e', 'n']);
});

test('dividir revisão: termina na véspera, junta assuntos e não inventa dia', () => {
  const plan = (date, topics) => F.planReviews({ date, topics }, T);
  assert.deepEqual(plan('2026-12-30', 'A, B\nC'), [
    { date: '2026-12-26', title: 'A' }, { date: '2026-12-27', title: 'B' }, { date: '2026-12-28', title: 'C' }, { date: '2026-12-29', title: 'Revisão geral' }
  ]);
  assert.deepEqual(plan('2026-12-27', 'A;B'), [{ date: T, title: 'A, B' }]);
  assert.deepEqual(plan(T, 'A'), []);
  assert.deepEqual(plan('2027-02-01', '').map((r) => r.date), ['2027-01-22', '2027-01-27', '2027-01-31']);
  const many = plan('2027-02-01', 'a,b,c,d,e,f,g,h,i,j,k');
  assert.equal(many.length, 7);
  assert.equal(many.slice(0, 6).map((r) => r.title).join(', '), 'a, b, c, d, e, f, g, h, i, j, k');
});

test('revisões de hoje: a de ontem anda junto, prova passada não cobra, feita hoje continua na lista', () => {
  const exams = [{ id: 'a', type: 'Prova', date: '2026-12-30' }, { id: 'b', type: 'Prova', date: '2026-12-20' }];
  const reviews = [
    { id: 1, examId: 'a', date: '2026-12-25' }, { id: 2, examId: 'a', date: '2026-12-27' },
    { id: 3, examId: 'b', date: '2026-12-19' }, { id: 4, examId: 'a', date: T, done: T }, { id: 5, examId: 'a', date: '2026-12-24', done: '2026-12-24' }
  ];
  assert.deepEqual(F.reviewsOn(reviews, exams, T).map((r) => r.id), [1, 4]);
});

test('como estudar agora: uma sugestão conforme o contexto', () => {
  const exam = { title: 'Prova de História', days: 1, cards: 3 };
  const subject = { name: 'Lógica', unfinished: true };
  assert.equal(F.suggestStudy({ tired: true, exam, due: 5, subject }).kind, 'curto');
  assert.deepEqual(F.suggestStudy({ exam, due: 5, subject }), { kind: 'cartoes-prova', text: 'Prova de História amanhã: revisar cartões' });
  assert.equal(F.suggestStudy({ exam: { ...exam, cards: 0 } }).kind, 'explicar');
  assert.equal(F.suggestStudy({ due: 5, subject }).kind, 'cartoes');
  assert.equal(F.suggestStudy({ subject }).kind, 'ler');
  assert.equal(F.suggestStudy({}).kind, 'foco');
});

test('prova marcada: cartão que só voltaria depois dela volta na véspera', () => {
  const seen = { ...F.newCard(T, { front: 'a', back: 'b' }), ivl: 2, last: '2026-12-24' };
  assert.equal(F.gradeCard(seen, 'bom', T).due, '2026-12-31');
  assert.deepEqual([F.gradeCard(seen, 'bom', T, '2026-12-30').due, F.gradeCard(seen, 'bom', T, '2026-12-30').ivl], ['2026-12-29', 3]);
  assert.equal(F.gradeCard(seen, 'bom', T, '2027-02-01').due, '2026-12-31', 'prova longe não muda nada');
  assert.equal(F.gradeCard(seen, 'bom', T, '2026-12-27').due, '2026-12-31', 'na véspera não há mais o que antecipar');
});
