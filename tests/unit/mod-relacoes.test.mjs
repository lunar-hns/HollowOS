import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const M = await import(appModule('js/services/models/relacoes.js'));
const L = await import(appModule('js/services/lifeModel.js'));
const T = '2027-03-10';

test('idade e datas da pessoa, da mais próxima para a mais distante', () => {
  assert.equal(M.turningAge('1990-03-10', T), 37);
  assert.equal(M.turningAge('1990-03-09', T), 38);
  assert.equal(M.turningAge('', T), 0);
  const p = { birthday: '1990-06-01', dates: [{ id: 'd', title: 'Casamento', date: '2015-03-12' }] };
  assert.deepEqual(M.personDates(p, T).map((d) => [d.label, d.days]), [['Casamento', 2], ['Aniversário', 83]]);
  assert.equal(M.nextGiftDate(p, T).label, 'Aniversário');
});

test('separa quem pede atenção agora do resto, sem repetir ninguém', () => {
  const list = [{ id: 'z', name: 'Zeca' }, { id: 'a', name: 'Ana', birthday: '1990-03-15' }, { id: 'b', name: 'Bia', everyDays: 7, lastContact: '2027-02-01' }, { id: 'c', name: 'Caio', birthday: '1990-09-01' }];
  const { near, rest } = M.splitPeople(list, T);
  assert.deepEqual(near.map((x) => x.p.id), ['a', 'b']);
  assert.deepEqual(rest.map((x) => x.p.id), ['c', 'z']);
});

test('hoje: parabéns, no máximo uma conversa e só com lembrete ligado', () => {
  const list = [
    { id: 'a', name: 'Ana', birthday: '1990-03-10', everyDays: 1, lastContact: '' },
    { id: 'b', name: 'Bia', everyDays: 7, lastContact: '2027-02-20' },
    { id: 'c', name: 'Caio', everyDays: 7, lastContact: '2027-01-01' },
    { id: 'd', name: 'Duda', everyDays: 0, lastContact: '2020-01-01' }
  ];
  const titles = () => M.peopleToday(list, T).map((i) => [i.title, i.done]);
  assert.deepEqual(titles(), [['Dar parabéns para Ana', false], ['Falar com Caio', false]]);
  M.markTalk(list[2], T);
  assert.deepEqual(titles(), [['Dar parabéns para Ana', false], ['Falar com Caio', true]], 'feito continua na lista e não puxa outra pessoa');
  M.unmarkTalk(list[2], T);
  assert.equal(list[2].lastContact, '2027-01-01');
  M.markTalk(list[0], T);
  assert.equal(titles()[0][1], true);
  assert.deepEqual(M.peopleToday([list[3]], T), []);
  const many = ['x', 'y', 'w'].map((id) => ({ id, name: id, birthday: '1990-03-10' }));
  assert.equal(M.peopleToday(many, T).length, 1);
});

test('agenda: não repete o aniversário; presente 7 dias antes só sem nada comprado', () => {
  const p = { id: 'a', name: 'Ana', birthday: '1990-03-20', gifts: [{ status: 'ideia' }], dates: [{ id: 'd', title: 'Casamento', date: '2015-03-25' }] };
  const mine = M.peopleAgenda([p], T, 30);
  assert.deepEqual(mine.map((i) => [i.date, i.title]), [['2027-03-25', 'Casamento · Ana'], ['2027-03-13', 'Comprar presente para Ana']]);
  const all = L.buildAgenda({ vida: { people: [p] } }, T, 30, mine);
  assert.equal(all.filter((i) => i.title.includes('Aniversário')).length, 1);
  p.gifts.push({ status: 'comprado' });
  assert.equal(M.peopleAgenda([p], T, 30).length, 1);
  assert.equal(M.peopleAgenda([{ ...p, gifts: [] }], T, 30).length, 1);
});

test('presentes por data, momentos em ordem e restrições juntas', () => {
  const list = [
    { name: 'Ana', birthday: '1990-09-01', food: 'Sem lactose, camarão', gifts: [{ title: 'Livro', status: 'ideia' }, { title: 'Dado', status: 'dado' }], moments: [{ date: '2027-01-01' }] },
    { name: 'Bia', birthday: '1990-03-12', food: 'sem lactose', gifts: [{ title: 'Vaso', status: 'comprado' }], moments: [{ date: '2027-02-01' }] },
    { name: 'Caio' }
  ];
  assert.deepEqual(M.openGifts(list, T).map((x) => x.g.title), ['Vaso', 'Livro']);
  assert.deepEqual(M.allMoments(list).map((x) => x.p.name), ['Bia', 'Ana']);
  assert.deepEqual(M.guestFood(list), { rows: [{ food: 'Sem lactose', names: ['Ana', 'Bia'] }, { food: 'camarão', names: ['Ana'] }], none: ['Caio'] });
  assert.equal(M.nextGiftState('dado'), 'ideia');
});

test('presente lembrado já dentro da última semana fica para hoje, sem repetir o aviso', () => {
  const p = { id: 'a', name: 'Ana', birthday: '1990-03-20', gifts: [{ status: 'ideia' }] };
  const [i] = M.peopleAgenda([p], '2027-03-15', 30);
  assert.deepEqual([i.date, i.remind], ['2027-03-15', false]);
});
