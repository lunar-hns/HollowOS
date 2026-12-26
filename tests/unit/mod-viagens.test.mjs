import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const M = await import(appModule('js/services/models/viagens.js'));
const T = '2027-03-10';

test('próxima viagem, contagem e estado que vale hoje', () => {
  const trips = [
    { id: 'a', title: 'A', status: 'marcada', start: '2027-04-01', end: '2027-04-05' },
    { id: 'b', title: 'B', status: 'planejando', start: '2027-03-09', end: '2027-03-12' },
    { id: 'c', title: 'C', status: 'marcada', start: '2027-01-01', end: '2027-01-02' },
    { id: 'd', title: 'D', status: 'sonho', start: '2027-03-11' }
  ];
  assert.equal(M.nextTrip(trips, T).id, 'b');
  assert.deepEqual(M.tripCountdown(trips[1], T), { days: -1, total: 4, day: 2 });
  assert.deepEqual(M.tripCountdown(trips[0], T), { days: 22, total: 5, day: 0 });
  assert.equal(M.tripStage(trips[2], T), 'fui');
  assert.deepEqual(M.groupTrips(trips, T).map((g) => [g.id, g.trips.map((t) => t.id).join()]), [['sonho', 'd'], ['planejando', 'b'], ['marcada', 'a'], ['fui', 'c']]);
  assert.equal(M.nextTrip([], T), null);
});

test('roteiro: dias, ordem por hora, longas só com conteúdo e o que anda junto', () => {
  const t = { start: '2027-03-30', end: '2027-04-01', plan: [{ id: '1', date: '2027-03-31', time: '' }, { id: '2', date: '2027-03-31', time: '09:00' }, { id: '3', date: '' }], bookings: [{ id: 'v', date: '2027-03-30' }] };
  const days = M.planDays(t);
  assert.deepEqual(days.map((d) => d.date), ['2027-03-30', '2027-03-31', '2027-04-01']);
  assert.deepEqual(days[1].items.map((i) => i.id), ['2', '1']);
  assert.equal(days[0].bookings.length, 1);
  assert.deepEqual(M.wishPlaces(t).map((i) => i.id), ['3']);
  assert.equal(M.planDays({ start: '2027-01-01', end: '2027-02-01', plan: [{ date: '2027-01-05' }] }).length, 1);
  assert.equal(M.planShift({ start: '2027-03-01', end: '2027-03-03' }, { start: '2027-03-08', end: '2027-03-10' }), 7);
  assert.equal(M.planShift({ start: '2027-03-01', end: '2027-03-03' }, { start: '2027-02-28', end: '2027-03-03' }), 0);
});

test('mala: modelo não duplica, categoria conhecida e edição por linhas mantém o marcado', () => {
  const pack = [{ id: 'x', title: 'carregador', cat: 'Eletrônicos', done: true }];
  const add = M.packMissing(pack, 'praia');
  assert.ok(add.some((i) => i.title === 'Protetor solar') && !add.some((i) => i.title === 'Carregador'));
  assert.equal(M.packMissing([...pack, ...add], 'praia').length, 0);
  assert.equal(M.packCatOf('casaco'), 'Roupas');
  assert.equal(M.packCatOf('violão'), 'Outros');
  const out = M.linesToItems('Carregador\n\n Adaptador ', pack, (title) => ({ id: 'n', title, done: false }));
  assert.deepEqual(out.map((i) => [i.id, i.title, i.done]), [['x', 'Carregador', true], ['n', 'Adaptador', false]]);
});

test('orçamento soma os dois lugares sem contar duas vezes', () => {
  const t = { id: 't', budget: { Comida: 100 }, costs: [{ id: 'c', amount: 30, tripCat: 'Comida', date: T }] };
  const entries = [
    { id: 'e', type: 'saida', tripId: 't', tripCat: 'Hospedagem', amount: 200, date: T },
    { id: 'f', type: 'saida', tripId: 'outra', amount: 999, date: T }, { id: 'g', type: 'saida', amount: 5, date: T }
  ];
  const b = M.tripBudget(t, entries);
  assert.equal(b.spent, 230);
  assert.equal(b.planned, 100);
  assert.deepEqual(b.rows.map((r) => r.cat), ['Hospedagem', 'Comida']);
});

test('hoje: roteiro em um item, mala só na véspera; agenda e documentos', () => {
  const t = {
    id: 't', title: 'Lisboa', status: 'marcada', start: '2027-03-11', end: '2027-03-14',
    pack: [{ done: true }, { done: false }], plan: [{ date: '2027-03-11', done: true }, { date: '2027-03-11' }],
    bookings: [{ id: 'h', title: 'Hotel', date: '2027-03-11', time: '15:00' }, { id: 's', title: 'Sem dia', date: '' }]
  };
  assert.deepEqual(M.tripsToday([t], T).map((i) => [i.title, i.sub, i.done]), [['Fechar a mala', '1/2', false]]);
  const day = M.tripsToday([t], '2027-03-11');
  assert.deepEqual(day.map((i) => [i.id, i.sub, i.part, i.open]), [['dia_t', '1/2', 0.5, true]]);
  assert.deepEqual(M.tripsToday([{ ...t, status: 'sonho' }], T), []);
  assert.deepEqual(M.tripsAgenda([t], T, 30).map((i) => [i.date, i.title]), [['2027-03-11', 'Ida: Lisboa'], ['2027-03-14', 'Volta: Lisboa'], ['2027-03-11', 'Reserva: Hotel']]);
  assert.equal(M.tripsAgenda([t], T, 2).length, 2);
  assert.equal(M.tripsAgenda([{ ...t, end: t.start }], T, 30).filter((i) => i.title.startsWith('Volta')).length, 0);
  const docs = [{ name: 'Passaporte', type: 'Documento', expires: '2027-03-12' }, { name: 'Geladeira', type: 'Garantia', expires: '2027-03-12' }];
  assert.deepEqual(M.expiringDocs(t, docs, T).map((d) => d.name), ['Passaporte']);
});

test('endereço ou link', () => {
  ['https://a.com/x', 'booking.com', 'www.hotel.com.br/r?id=1'].forEach((s) => assert.ok(M.looksLikeLink(s), s));
  ['Rua das Flores, 12', 'Av. Paulista', 'javascript:alert(1)', 'https://a b'].forEach((s) => assert.ok(!M.looksLikeLink(s), s));
});
