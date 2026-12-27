import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const C = await import(appModule('js/services/models/casa.js'));
const S = await import(appModule('js/state.js'));
const { casaModule } = await import(appModule('js/modules/mod/casa.js'));

const HOJE = '2026-12-23'; // quarta-feira
const base = (extra) => ({ ...structuredClone(C.CASA_DEFAULTS), ...extra });

test('limpeza: a próxima data sai da última vez feita e o atraso não acumula', () => {
  assert.equal(C.choreDue({ freq: 'cada', every: 7, last: '2026-12-20' }, HOJE), '2026-12-27');
  assert.equal(C.choreDue({ freq: 'mes', last: '2027-01-31' }, HOJE), '2027-02-28');
  assert.equal(C.choreDue({ freq: 'semana', days: ['Seg', 'Sex'], last: '2026-12-21' }, HOJE), '2026-12-25');
  assert.equal(C.choreDue({ freq: 'semana', days: ['Qua'], start: HOJE }, HOJE), HOJE);

  const velha = { id: 'a', title: 'Varrer', freq: 'cada', every: 2, last: '2026-12-01' };
  const d = base({ chores: [velha] });
  assert.equal(C.splitChores(d, HOJE).mine.length, 1);
  C.toggleChore(velha, HOJE);
  assert.equal(C.choreDue(velha, HOJE), '2026-12-25');
  C.toggleChore(velha, HOJE);
  assert.equal(velha.last, '2026-12-01');

  assert.equal(C.choreLate({ freq: 'dia', last: '2026-12-01' }, HOJE), 0);
  assert.equal(C.choreLate({ freq: 'semana', days: ['Seg'], last: '2026-11-30' }, HOJE), 2);
});

test('limpeza: feita adiantada em dia fixo não volta logo em seguida', () => {
  const t = { freq: 'semana', days: ['Sex'], last: '2026-12-18' };
  C.toggleChore(t, HOJE);
  assert.equal(C.choreDue(t, HOJE), '2027-01-01');
  C.toggleChore(t, HOJE);
  assert.equal(C.choreDue(t, HOJE), '2026-12-25');
});

test('revezamento passa a vez e volta ao desmarcar; morador apagado vira "eu"', () => {
  const ana = { id: 'r1', name: 'Ana' };
  const t = { id: 't', freq: 'dia', who: '*', turn: 0 };
  assert.equal(C.choreOwner(t, [ana], HOJE), null);
  C.toggleChore(t, HOJE);
  assert.equal(C.choreOwner(t, [ana], HOJE), null); // hoje quem fez fui eu
  assert.equal(C.choreOwner(t, [ana], '2026-12-24'), ana);
  C.toggleChore(t, HOJE);
  assert.equal(t.turn, 0);
  assert.equal(C.choreOwner({ who: 'sumiu' }, [ana], HOJE), null);
});

test('10 minutos: até 3 curtas que cabem; sem curta hoje, adianta a próxima', () => {
  const mk = (id, min, start = HOJE) => ({ id, title: id, freq: 'cada', every: 7, min, start });
  const ids = (chores) => C.tenMinutes(C.splitChores(base({ chores }), HOJE)).map((r) => r.t.id);
  assert.deepEqual(ids([mk('longa', 40), mk('a', 5), mk('b', 2), mk('c', 2), mk('e', 2)]), ['b', 'c', 'e']);
  assert.deepEqual(ids([mk('longa', 40), mk('amanha', 5, '2026-12-24')]), ['amanha']);
});

test('modelo não repete tarefa e espalha o começo', () => {
  const novas = C.modelChores(C.CHORE_MODELS[1], ['lavar a LOUCA'], HOJE);
  assert.equal(novas.length, C.CHORE_MODELS[1].items.length - 1);
  assert.ok(novas.filter((t) => t.start === HOJE).length <= 2);
});

test('mercado: sem repetir item, comprado volta para "tem", desfazer devolve tudo', () => {
  const pantry = [{ id: 'l', title: 'Leite', place: 'Geladeira', level: 'tem', expires: '2026-12-30' }];
  let n = 0;
  const r = C.addToPantry(pantry, C.splitNames('leite, Detergente, , arroz'), 'acabou', () => `n${++n}`);
  assert.deepEqual([r.added, r.changed], [2, 1]);
  assert.deepEqual(pantry.map((p) => p.place), ['Geladeira', 'Limpeza', 'Armário']);
  assert.equal(C.shopping(pantry, HOJE).todo.length, 3);

  C.toggleBought(pantry[0], HOJE);
  assert.deepEqual([pantry[0].level, pantry[0].expires, C.shopping(pantry, HOJE).bought.length], ['tem', '', 1]);
  C.toggleBought(pantry[0], HOJE);
  assert.deepEqual([pantry[0].level, pantry[0].expires], ['acabou', '2026-12-30']);
  r.undo();
  assert.deepEqual(pantry.map((p) => [p.title, p.level]), [['Leite', 'tem']]);
  assert.equal(C.marketList([{ id: 'x', name: ' MERCADO ', items: [{}] }], []).id, 'x');
  assert.equal(C.marketList([{ id: 'x', name: 'Mercado', items: [{}] }], ['x']), null);
});

test('manutenção, consumo e agenda', () => {
  const m = { id: 'm', title: 'Filtro', every: 6, unit: 'meses', last: '2026-06-01' };
  assert.equal(C.maintDue(m, HOJE), '2026-12-01');
  assert.equal(C.maintToday([m], HOJE).length, 1);
  C.toggleMaint(m, HOJE);
  assert.equal(C.maintDue(m, HOJE), '2027-06-23');
  assert.equal(C.maintToday([m], HOJE).length, 1); // feita hoje continua na lista
  assert.equal(C.maintToday([m], '2026-12-24').length, 0);
  C.toggleMaint(m, HOJE);

  const [luz] = C.billSummary([
    { kind: 'Luz', month: '2026-11', value: 180, reading: 1000 },
    { kind: 'Luz', month: '2026-12', value: 150.5, reading: 1160 }
  ]);
  assert.deepEqual([luz.last.month, luz.diff, luz.used], ['2026-12', -29.5, 160]);

  const agenda = C.casaAgenda(base({
    maint: [m, { id: 'longe', title: 'Extintor', every: 12, unit: 'meses', last: HOJE }],
    pantry: [
      { id: 'q', title: 'Queijo', level: 'tem', expires: '2026-12-26' },
      { id: 'f', title: 'Fim', level: 'acabou', expires: '2026-12-26' },
      { id: 'v', title: 'Velho', level: 'tem', expires: '2026-11-01' }
    ]
  }), HOJE, 30);
  assert.deepEqual(agenda.map((a) => a.id), ['m', 'q']);
});

test('hoje: vazio sem cadastro, no máximo 3 itens, compras só no dia do mercado, tarefa dos outros não conta', () => {
  S.state.mods = {};
  Object.assign(S.state.diet, { plan: {}, shoppingManual: [] });
  assert.deepEqual(casaModule.today(HOJE), []);
  S.state.mods.casa = {
    residents: [{ id: 'r', name: 'Ana' }],
    chores: [{ id: 'a', title: 'Louça', freq: 'dia', last: HOJE }, { id: 'b', title: 'Lixo', freq: 'dia' }, { id: 'c', title: 'Pano', freq: 'dia', who: 'r' }],
    pantry: [{ id: 'p', title: 'Arroz', place: 'Armário', level: 'acabou' }],
    maint: [{ id: 'm1', title: 'Filtro', every: 1, unit: 'dias', last: '2026-12-01' }, { id: 'm2', title: 'Extintor', every: 1, unit: 'dias', last: '2026-12-01' }]
  };
  assert.deepEqual(casaModule.today(HOJE).map((i) => [i.id, i.sub]), [['limpeza', '1/2'], ['manutencao', '0/2']]);
  S.state.mods.casa.marketDay = HOJE;
  assert.equal(casaModule.today(HOJE)[1].title, 'Compras: 1');
  S.state.mods.casa.maint.pop();
  casaModule.toggle('m1', HOJE);
  assert.deepEqual(casaModule.today(HOJE).map((i) => i.done), [false, false, true]);
});

test('mercado: despensa e Dieta numa conta só, sem contar o mesmo item duas vezes', async () => {
  const { dietShopping, fullShopping, marketIdeas, tenMinutes } = await import('../../www/js/services/models/casa.js');
  const today = '2026-12-16';
  const diet = { meals: [], shoppingAutoDone: {}, shoppingManual: [{ id: 'a', text: 'Arroz branco', done: false }, { id: 'b', text: 'Leite de coco', done: false }, { id: 'c', text: 'Azeite', done: true }] };
  const pantry = [{ id: 'p', title: 'arroz', level: 'acabou' }, { id: 'q', title: 'Leite', level: 'acabando' }];
  const s = fullShopping(pantry, dietShopping({ diet, ui: {} }, today), today);
  assert.deepEqual([s.dietTodo.map((x) => x.name), s.left, s.got], [['Leite de coco'], 3, 1]);
  assert.ok(!marketIdeas([], today, 8, ['Feijão carioca']).includes('Feijão'));
  const r = (min) => ({ t: { min }, done: false, owner: null });
  assert.deepEqual(tenMinutes({ mine: [r(10), r(2), r(20)], next: [] }).map((x) => x.t.min), [2, 10]);
});
