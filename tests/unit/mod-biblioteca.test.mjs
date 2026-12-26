import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const B = await import(appModule('js/services/models/biblioteca.js'));
const T = '2026-05-20';
const book = (x = {}) => ({ id: 'b', type: 'Livro', title: 'Livro', status: 'Consumindo', progress: 100, total: 300, unit: 'pág', ...x });

test('avançar, terminar e voltar: estado, data e ritmo do dia', () => {
  const b = book({ status: 'Na fila', progress: 0, total: 25 });
  assert.equal(B.setProgress(b, 10, T), false);
  assert.deepEqual([b.status, b.days[T]], ['Consumindo', 10]);
  assert.equal(B.setProgress(b, 40, T), true, 'passou do total');
  assert.deepEqual([b.progress, b.status, b.finishedAt, b.days[T]], [25, 'Concluído', T, 25]);
  assert.equal(B.setProgress(b, 25, T), false, 'não termina duas vezes');
  B.setProgress(b, 20, T);
  assert.deepEqual([b.status, b.finishedAt, b.days[T]], ['Consumindo', '', 20]);

  const game = { type: 'Jogo', status: 'Concluído', progress: 5, total: 0, unit: 'h', finishedAt: '2026-01-01' };
  B.setProgress(game, 6, T);
  assert.equal(game.finishedAt, '2026-01-01', 'sem total, terminado continua terminado');
});

test('previsão: precisa de dois dias, senão usa a leitura diária', () => {
  assert.equal(B.forecast(book({ days: { [T]: 10 } }), T), '');
  assert.equal(B.forecast(book({ days: { [T]: 10 } }), T, 20), '2026-05-30');
  // 40 páginas em 4 dias (17 a 20) = 10 por dia; faltam 200.
  assert.equal(B.forecast(book({ days: { '2026-05-17': 30, [T]: 10 } }), T), '2026-06-09');
  assert.equal(B.forecast(book({ total: 0 }), T, 20), '');
  assert.equal(B.forecast(book({ status: 'Pausado' }), T, 20), '');
});

test('leitura do dia soma páginas de todos os livros e aceita a marca manual', () => {
  const list = [book({ days: { [T]: 10 } }), book({ days: { [T]: 5 } }), { unit: 'ep', days: { [T]: 9 } }];
  assert.equal(B.readingToday(list, { pagesPerDay: 0 }, T), null);
  assert.deepEqual(B.readingToday(list, { pagesPerDay: 20 }, T), { goal: 20, pages: 15, done: false, part: 0.75 });
  assert.equal(B.readingToday(list, { pagesPerDay: 20, readDone: T }, T).done, true);
});

test('meta do ano conta só terminados com data naquele ano', () => {
  const done = (type, finishedAt) => ({ type, status: 'Concluído', finishedAt });
  assert.deepEqual(B.yearCount([done('Livro', '2026-01-01'), done('Livro', '2025-12-31'), done('Livro', ''), done('Filme', T), done('Jogo', T), book({ finishedAt: T })], 2026), { Livro: 1, Filme: 1, undated: 1 });
});

test('empréstimos: agenda só com os que têm prazo e estão em aberto', () => {
  const loans = [
    { id: '1', title: 'Duna', dir: 'out', who: 'Ana', due: '2026-05-10', returned: '' },
    { id: '2', title: 'Furadeira', dir: 'in', who: 'Rui', due: '2026-05-25', returned: '' },
    { id: '3', title: 'X', dir: 'in', who: 'Y', due: '2026-05-25', returned: T },
    { id: '4', title: 'Z', dir: 'in', who: 'Y', due: '', returned: '' }
  ];
  assert.deepEqual(B.loanAgenda(loans, T, 30).map((a) => [a.date, a.title]), [['2026-05-10', 'Pegar Duna de volta com Ana'], ['2026-05-25', 'Devolver Furadeira para Rui']]);
});

test('importar de novo não duplica nem apaga o que é só do app', () => {
  const old = [
    { id: 'mi_1', type: 'Anime', title: 'Frieren', url: 'https://anilist.co/anime/1', source: 'anilist', status: 'Consumindo', progress: 12, total: 28, tracked: true, rating: 0 },
    { id: 'x', type: 'Livro', title: 'Meu livro', source: 'manual' }
  ];
  const incoming = [
    { id: 'anilist_1', type: 'Anime', title: 'Frieren', url: 'https://anilist.co/anime/1', source: 'anilist', status: 'Consumindo', progress: 10, total: 28, rating: 9 },
    { id: 'anilist_2', type: 'Anime', title: 'Mushishi', url: 'https://anilist.co/anime/2', source: 'anilist', status: 'Na fila', progress: 0, total: 26 }
  ];
  const r = B.mergeImport(old, incoming);
  assert.equal(r.added, 1);
  assert.deepEqual(r.items.map((i) => i.title), ['Mushishi', 'Frieren', 'Meu livro']);
  assert.deepEqual([r.items[1].id, r.items[1].tracked, r.items[1].progress, r.items[1].rating], ['mi_1', true, 12, 9]);
  assert.equal(B.mergeImport(r.items, incoming).added, 0);
  const film = (url) => ({ id: url, type: 'Filme', title: 'Duna', url, source: 'letterboxd' });
  assert.equal(B.mergeImport([film('https://a')], [film('https://b')]).added, 1, 'refilmagem com o mesmo nome');
});

test('citação ao acaso fica dentro da lista', () => {
  assert.equal(B.pickQuote([], T), null);
  for (let i = 0; i < 9; i++) assert.ok(B.pickQuote([{ id: 1 }, { id: 2 }], T, i).id);
});
