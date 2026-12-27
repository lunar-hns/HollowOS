import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const L = await import(appModule('js/services/lifeModel.js'));
const N = await import(appModule('js/services/news.js'));

test('repetição anual: vira o ano, conta hoje e trata 29/02', () => {
  assert.equal(L.nextYearly('1990-12-25', '2026-12-25'), '2026-12-25');
  assert.equal(L.nextYearly('1990-12-24', '2026-12-25'), '2027-12-24');
  assert.equal(L.nextYearly('1992-02-29', '2027-01-10'), '2027-02-28');
  assert.equal(L.nextYearly('1992-02-29', '2028-01-10'), '2028-02-29');
});

test('agenda junta as fontes em ordem e contas usam o último dia em mês curto', () => {
  const src = {
    subs: [{ id: 's', name: 'Aluguel', day: 31, price: 10, using: true, paid: { '2027-01': 'x' } }, { id: 'p', name: 'Pausada', day: 5, using: false }],
    vida: {
      events: [{ id: 'e', title: 'Jantar', date: '2027-02-02', time: '20:00', status: 'Planejando' }, { id: 'f', title: 'Feito', date: '2027-02-02', status: 'Feito' }],
      people: [{ id: 'a', name: 'Ana', birthday: '1990-02-01' }],
      documents: [{ id: 'd', name: 'CNH', expires: '2027-01-20' }]
    }
  };
  assert.deepEqual(L.buildAgenda(src, '2027-01-31', 30).map((a) => [a.date, a.kind]), [
    ['2027-01-20', 'documento'], ['2027-02-01', 'aniversario'], ['2027-02-02', 'evento'], ['2027-02-28', 'conta']
  ]);
});

test('avisos: véspera e dia; respeita evento sem lembrete', () => {
  const vida = { events: [{ id: 'e', title: 'Jantar', date: '2026-12-27', time: '20:00' }, { id: 'm', title: 'Mudo', date: '2026-12-27', remind: false }] };
  assert.deepEqual(L.buildDateReminders({ vida }, '2026-12-25').map((r) => [r.date, r.hour]), [['2026-12-26', 19], ['2026-12-27', 9]]);
});

test('mês: entradas, saídas, categorias e troca de mês', () => {
  const m = L.monthMoney([
    { type: 'entrada', amount: 100, date: '2026-12-01', category: 'Salário' },
    { type: 'saida', amount: 30, date: '2026-12-02', category: 'Mercado' },
    { type: 'saida', amount: 5, date: '2026-11-02', category: 'Mercado' }
  ], '2026-12');
  assert.deepEqual([m.income, m.spent, m.balance, m.categories[0].name], [100, 30, 70, 'Mercado']);
  assert.equal(L.shiftMonth('2026-12', 1), '2027-01');
});

test('notícias: datas em UTC, idade máxima e link real do Bing', () => {
  assert.equal(N.parseFeedDate('2026-12-25 18:14:00'), '2026-12-25T18:14:00.000Z');
  assert.equal(N.parseFeedDate('sem data'), '');
  const now = Date.parse('2026-12-25T20:00:00Z');
  assert.equal(N.isFresh('2026-12-20T00:00:00Z', now), true);
  assert.equal(N.isFresh('2018-07-23T00:00:00Z', now), false);
  assert.equal(N.isFresh('', now), false);
  assert.equal(N.unwrapLink('http://www.bing.com/news/apiclick.aspx?ref=x&url=https%3A%2F%2Fsite.com%2Fa%2F&c=1'), 'https://site.com/a/');
  assert.deepEqual(N.feedsForCategory('Sua Cidade', ''), []);
  assert.ok(N.feedsForCategory('TI & IA')[0].includes('g1.globo.com'));
});

test('agenda: tarefa de outro dia entra; a de hoje fica só na tela inicial', () => {
  const src = { standaloneTasks: [{ id: 'a', title: 'Dentista', onlyDate: '2027-01-04', time: '15:00' }, { id: 'b', title: 'Hoje', onlyDate: '2026-12-27' }, { id: 'c', title: 'Sem dia' }] };
  assert.deepEqual(L.buildAgenda(src, '2026-12-27', 30).map((i) => [i.id, i.time, i.tab]), [['a', '15:00', '01']]);
});

test('busca: sem ligar para acento, todas as palavras, começo do nome primeiro', async () => {
  const { searchItems } = await import(appModule('js/services/lifeModel.js'));
  const items = [{ title: 'Seguro da casa', words: 'Documento' }, { title: 'Limpar a cozinha', words: 'casa' }, { title: 'Casa' }, { title: 'Mãe', words: 'Pessoa Família' }, { title: '' }];
  const names = (q) => searchItems(items, q).map((i) => i.title);
  assert.deepEqual(names('MAE'), ['Mãe']);
  assert.deepEqual(names('casa'), ['Casa', 'Seguro da casa', 'Limpar a cozinha']);
  assert.deepEqual(names('documento seguro'), ['Seguro da casa']);
  assert.deepEqual(names('  '), []);
});
