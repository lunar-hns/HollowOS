import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const D = await import(appModule('js/services/models/dinheiro.js'));
const { buildAgenda } = await import(appModule('js/services/lifeModel.js'));
const sum = (l) => l.reduce((a, b) => a + b, 0);

test('valores digitados e mostrados em centavos', () => {
  for (const [text, n] of [['1.234,56', 1234.56], ['45.90', 45.9], ['45,9', 45.9], ['1.234', 1234], ['R$ 10', 10], ['0,29', 0.29], ['abc', 0], ['-5', 0], ['', 0]]) assert.equal(D.parseMoney(text), n, text);
  assert.equal(D.fmtCents(123456789), 'R$ 1.234.567,89');
  assert.equal(D.fmtCents(-5), '−R$ 0,05');
  assert.equal(D.fmtCents(300000, true), 'R$ 3.000');
});

test('parcelas: soma igual ao total, mês curto e virada de ano', () => {
  for (const [c, n] of [[10000, 3], [99999, 7], [100, 3], [1, 1], [123457, 12]]) {
    const p = D.splitCents(c, n);
    assert.equal(sum(p), c);
    assert.ok(Math.max(...p) - Math.min(...p) <= 1);
  }
  const list = D.buildInstallments({ type: 'saida', amount: 100, date: '2026-11-30' }, 4, 'g');
  assert.deepEqual(list.map((e) => e.date), ['2026-11-30', '2026-12-30', '2027-01-30', '2027-02-28']);
  assert.equal(sum(list.map((e) => D.cents(e.amount))), 10000);
  assert.equal(new Set(list.map((e) => e.id)).size, 4);
});

test('repetição: um item por mês, dia 31 preservado, editar e parar não mexem no passado', () => {
  const r = { id: 'r', type: 'saida', amount: 10.1, category: 'Casa', from: '2026-12', day: 31, until: '', skip: ['2027-03'] };
  assert.equal(D.repeatIn(r, '2026-11'), null);
  assert.equal(D.repeatIn(r, '2027-02').date, '2027-02-28');
  assert.equal(D.repeatIn(r, '2027-03'), null);
  assert.equal(D.monthFlows({ repeats: [r] }, '2027-01').length, 1);
  const edited = D.editRepeat([r], 'r', '2027-02', { amount: 20, date: '2027-02-28', stop: false }, 'r2');
  assert.deepEqual(edited.map((x) => [x.id, x.from, x.until, x.amount, x.day]), [['r', '2026-12', '2027-01', 10.1, 31], ['r2', '2027-02', '', 20, 31]]);
  for (const m of ['2026-12', '2027-01', '2027-02', '2027-04']) assert.equal(D.monthFlows({ repeats: edited }, m).length, 1, m);
  const ended = D.endRepeat([r], 'r', '2027-01');
  assert.equal(D.monthFlows({ repeats: ended }, '2026-12').length, 1);
  assert.equal(D.monthFlows({ repeats: ended }, '2027-01').length, 0);
  assert.deepEqual(D.endRepeat([r], 'r', '2026-12'), []);
});

test('contas: último dia em mês curto e dezembro em aberto continua em janeiro', () => {
  const sub = { id: 's', name: 'Luz', day: 31, price: 80, using: true, paid: { '2026-11': '2026-11-30' } };
  assert.equal(D.billsNow([{ ...sub, paid: {} }], '2027-02-10')[0].due, '2027-02-28');
  const rows = D.billsNow([sub], '2027-01-02');
  assert.deepEqual(rows.map((r) => [r.due, r.prev, r.days]), [['2026-12-31', true, -2], ['2027-01-31', false, 29]]);
  assert.equal(D.billsNow([{ ...sub, paid: {} }], '2027-01-02').length, 1, 'sem histórico não inventa atraso');
  assert.equal(D.billsNow([{ ...sub, paid: {}, since: '2027-01-01' }], '2027-01-02').length, 1);

  const extra = D.agendaExtra({ subs: [sub] }, '2027-01-02');
  const all = buildAgenda({ subs: [sub] }, '2027-01-02', 30, extra);
  assert.deepEqual(all.map((a) => a.date), ['2026-12-31', '2027-01-31'], 'cada vencimento uma vez só');

  // Pagar depois da virada: sai do bolso em janeiro e o item de hoje fica marcado.
  D.togglePaid(sub, '2026-12', '2027-01-02');
  assert.deepEqual(D.todayBills([sub], '2027-01-02').map((i) => [i.id, i.done]), [['s@2026-12', true]]);
  assert.equal(D.flowTotals(D.monthFlows({ subs: [sub] }, '2027-01')).spent, 8000);
  assert.equal(D.flowTotals(D.monthFlows({ subs: [sub] }, '2026-12')).spent, 0);
});

test('mudar o preço não reescreve os meses pagos', () => {
  const sub = { id: 's', name: 'Net', day: 5, price: 100, using: true, paid: { '2026-11': '2026-11-05', '2026-12': '2026-12-05' } };
  sub.paidValues = D.freezePastPrices(sub, '2026-12-20');
  sub.price = 120;
  assert.deepEqual(D.billPayments(sub).map((p) => p.amount), [10000, 12000]);
});

test('hoje: no máximo 3, o terceiro junta o resto; exemplo do app não conta', () => {
  const subs = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, name: id, day: 5 + i, price: 10.1, using: true }));
  assert.equal(D.todayBills(subs, '2026-12-04').length, 0);
  assert.equal(D.todayBills(subs, '2026-12-07').length, 3);
  subs[3].paid = { '2026-12': '2026-12-20' };
  const items = D.todayBills(subs, '2026-12-20');
  assert.equal(items.length, 3);
  assert.deepEqual([items[2].open, items[2].part, items[2].done], [true, 1 / 3, false]);
  assert.ok(items[2].sub.includes('R$ 30,30'));
  assert.equal(D.todayBills([{ id: 'sb1', name: 'Plataforma de Cursos', price: 99.90, day: 10, using: true }], '2026-12-20').length, 0);
});

test('pode gastar hoje: pagar conta não muda a sobra; último dia divide por 1', () => {
  const src = { budget: 1000, entries: [{ id: '1', type: 'saida', amount: 0.1, date: '2026-12-01' }, { id: '2', type: 'saida', amount: 0.2, date: '2026-12-02' }], subs: [{ id: 's', name: 'x', day: 10, price: 99.7, using: true }], reserve: { months: 1, cost: 1200, until: '2027-11', moves: [] } };
  const a = D.freeToday(src, '2026-12-22');
  assert.deepEqual([a.spent, a.bills, a.reserve, a.free, a.days, a.perDay], [30, 9970, 10000, 80000, 10, 8000]);
  D.togglePaid(src.subs[0], '2026-12', '2026-12-22');
  src.reserve.moves.push({ id: 'm', amount: 100, date: '2026-12-22' });
  assert.equal(D.freeToday(src, '2026-12-22').free, 80000);
  assert.equal(D.freeToday(src, '2026-12-31').days, 1);
  assert.equal(D.freeToday({ entries: [] }, '2026-12-31'), null);
  assert.equal(D.freeToday({ entries: [{ type: 'entrada', amount: 310, date: '2026-12-01' }] }, '2026-12-01').perDay, 1000);
  assert.equal(D.freeToday({ budget: 10, entries: [{ type: 'saida', amount: 20, date: '2026-12-01' }] }, '2026-12-01').perDay, 0);
});

test('reserva: guardar neste mês não muda o valor do mês; prazo vencido não cobra', () => {
  const res = { months: 6, cost: 0, until: '2027-01', moves: [{ amount: 100, date: '2026-11-01' }] };
  const subs = [{ price: 100, using: true }, { price: 50, using: false }];
  assert.equal(D.reservePlan(res, subs, '2026-12-10').monthly, 25000);
  res.moves.push({ amount: 50, date: '2026-12-10' });
  assert.equal(D.reservePlan(res, subs, '2026-12-11').monthly, 25000);
  assert.deepEqual([D.reservePlan(res, subs, '2027-02-01').monthly, D.reservePlan(res, subs, '2027-02-01').expired], [0, true]);
});

test('dívidas, agenda, desejos, ano e simulador', () => {
  const debts = [
    { id: 'd', dir: 'devo', name: 'Ana', total: 100, date: '2026-12-01', payments: [{ id: 'p', amount: 33.33, date: '2026-12-31' }] },
    { id: 'e', dir: 'receber', name: 'Bia', total: 10, date: '2027-01-05', payments: [{ id: 'q', amount: 10, date: '2027-01-01' }] }
  ];
  assert.deepEqual(D.debtTotals(debts), { owe: 6667, owed: 0 });
  const entries = D.buildInstallments({ type: 'saida', amount: 30, date: '2026-12-05', label: 'TV' }, 3, 'g');
  assert.deepEqual(D.agendaExtra({ debts, entries }, '2026-12-20').map((a) => [a.title, a.date, a.amount]), [['Pagar Ana', '2026-12-01', 66.67], ['TV (parcela 2 de 3)', '2027-01-05', 10]]);

  assert.equal(D.wishDaysLeft({ added: '2026-12-30', wait: 7 }, '2027-01-02'), 4);
  assert.equal(D.wishDaysLeft({ added: '2026-12-01', wait: 7 }, '2027-01-02'), 0);

  const y = D.yearSummary({ debts, entries }, '2026', '2027-01-10');
  assert.deepEqual(y.rows, [{ month: '2026-12', income: 0, spent: 4333, balance: -4333 }]);
  assert.equal(D.yearSummary({ debts, entries }, '2027', '2027-01-10').rows.length, 1, 'mês futuro fica fora');

  assert.deepEqual(D.compound({ start: 1000, monthly: 0, rate: 10, years: 2 }), { total: 121000, put: 100000, interest: 21000 });
  assert.deepEqual(D.compound({ start: 0, monthly: 100, rate: 0, years: 1 }), { total: 120000, put: 120000, interest: 0 });
});

test('de sempre: agrupa por descrição e categoria, com o valor mais recente e sem parcelas nem futuro', () => {
  const e = (id, date, amount, label, more = {}) => ({ id, type: 'saida', date, amount, label, category: 'Mercado', ...more });
  const list = [e('a', '2026-05-10', 30, 'Pão'), e('b', '2026-05-12', 80, 'Feira'), e('c', '2026-05-02', 70, 'feira '), e('d', '2026-01-01', 5, 'Velho'), e('f', '2026-06-01', 9, 'Futuro'), e('g', '2026-05-11', 9, 'TV', { parc: { g: 'x', n: 1, of: 3 } })];
  assert.deepEqual(D.usualEntries(list, 'saida', '2026-05-15').map((x) => x.id), ['b', 'a']);
  assert.deepEqual(D.usualEntries(undefined, 'saida', '2026-05-15'), []);
  assert.equal(D.lastPay([e('a', '2026-05-10', 1, ''), e('b', '2026-05-10', 1, '', { pay: 'Pix' })]), 'Pix');
});

test('pode gastar hoje: o gasto de hoje sai da parte de hoje, e dívida do mês fica separada', () => {
  const src = { budget: 310, entries: [], debts: [] };
  const day = '2026-12-01';
  assert.equal(D.freeToday(src, day).perDay, 1000);
  src.entries.push({ id: '1', type: 'saida', amount: 4, date: day });
  assert.equal(D.freeToday(src, day).perDay, 600);
  src.entries.push({ id: '2', type: 'saida', amount: 6, date: day });
  assert.deepEqual([D.freeToday(src, day).perDay, D.freeToday(src, day).next], [0, 1000]);
  assert.equal(D.freeToday(src, '2026-12-02').perDay, 1000);
  src.debts.push({ id: 'd', dir: 'devo', name: 'Ana', total: 150, date: '2026-12-28', payments: [] }, { id: 'r', dir: 'receber', name: 'Bia', total: 99, date: '2026-12-28' }, { id: 'j', dir: 'devo', name: 'Caio', total: 99, date: '2027-01-02' });
  const before = D.freeToday(src, '2026-12-02');
  assert.deepEqual([before.debts, before.perDay], [15000, 500]);
  src.debts[0].payments.push({ id: 'p', amount: 150, date: '2026-12-02' });
  assert.equal(D.freeToday(src, '2026-12-02').perDay, 500);
});
