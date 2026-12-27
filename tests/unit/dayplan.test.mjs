import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { state } = await import(appModule('js/state.js'));
const { todayISO } = await import(appModule('js/utils.js'));
const { registerModules, modData } = await import(appModule('js/services/registry.js'));
const D = await import(appModule('js/services/dayPlan.js'));
const H = await import(appModule('js/services/habits.js'));

const today = todayISO();
const finish = () => {
  state.routines.forEach((r) => { r.completedDate = today; r.tasks.forEach((t) => { t.done = true; }); });
  state.standaloneTasks = [];
  state.healthGroups.forEach((g) => g.items.forEach((i) => { i.taken = true; }));
  state.diet.meals.forEach((m) => { m.done = true; });
  state.radar.forEach((r) => { r.history = [today]; });
  state.hobbies.forEach((h) => { h.practiceDates = [today]; });
  Object.assign(state.tracker, { waterBlocks: 6, sleepHours: 7, workoutDoneDate: today });
  state.tracker.history[today] = { ...state.tracker.history[today], study: true };
  state.news = { ...state.news, lastReadDate: today };
  H.habitsOn(today).filter((h) => !h.done).forEach((h) => H.toggleHabit(h.id, today));
};

test('100% só com tudo feito; um hábito ou um item de módulo pendente segura em menos de 100', () => {
  registerModules([{ id: 'teste', label: 'Teste', ico: 'home', today: () => [{ id: 'a', title: 'Limpar', done: modData('teste').ok === true }] }]);
  finish();
  assert.ok(D.scoreOf(D.dayItems(today)) < 100, 'falta o módulo');
  modData('teste').ok = true;
  assert.equal(D.scoreOf(D.dayItems(today)), 100);
  H.toggleHabit('luz', today);
  assert.ok(D.scoreOf(D.dayItems(today)) < 100, 'falta o hábito');
  H.toggleHabit('luz', today);
  state.ui.hiddenMods = ['teste'];
  modData('teste').ok = false;
  assert.equal(D.scoreOf(D.dayItems(today)), 100, 'seção escondida não conta');
  state.ui.hiddenMods = [];
});

test('módulo com erro não derruba o dia; parcial conta em parte e nunca arredonda para 100', () => {
  registerModules([{ id: 'ruim', label: 'Ruim', ico: 'home', today: () => { throw new Error('x'); } }]);
  assert.doesNotThrow(() => D.dayItems(today));
  assert.equal(D.scoreOf([{ done: true }, { done: false, part: 0.5 }]), 75);
  assert.equal(D.scoreOf([{ done: true }, { done: false, part: 1 }]), 99);
  assert.equal(D.scoreOf([]), 0);
  registerModules([]);
});

test('hábito com dias marcados só aparece neles', () => {
  const h = { id: 'x', label: 'X', ico: 'sun', days: ['Seg'] };
  assert.equal(H.habitActiveOn(h, '2026-12-28'), true);
  assert.equal(H.habitActiveOn(h, '2026-12-27'), false);
});

test('Saúde escondida tira remédios e cuidados do dia; sem curso não há estudo', () => {
  const kinds = () => new Set(D.dayItems().map((i) => i.group));
  state.healthGroups = [{ id: 'g', name: 'G', items: [{ id: 'm', name: 'Remédio', taken: false }] }];
  state.ui.hiddenMods = [];
  assert.ok(kinds().has('Remédios'));
  state.ui.hiddenMods = ['saude'];
  assert.ok(!kinds().has('Remédios') && !kinds().has('Cuidados'));
  state.ui.hiddenMods = [];
  state.courses = [];
  state.tracker.history = {};
  assert.ok(!kinds().has('Estudos'));
});

test('modo Lite: o dia conta só o essencial, e o que já foi feito continua valendo', () => {
  registerModules([
    { id: 'casa', label: 'Casa', ico: 'home', today: () => [{ id: 'a', title: 'Varrer', late: true }] },
    { id: 'pet', label: 'Pet', ico: 'paw', today: () => [{ id: 'b', title: 'Ração' }] }
  ]);
  const step = (id, essential) => ({ id, title: id, essential, done: false });
  state.routines = [{ id: 'r1', name: 'Com essencial', tasks: [step('a'), step('b', true)] }, { id: 'r2', name: 'Sem marcar nada', tasks: [step('c'), step('d')] }];
  state.vida.wellness = {};
  state.news = { ...state.news, lastReadDate: '' };
  H.toggleHabit('luz', today);
  const full = D.dayItems(today).length;
  state.ui.lowBattery = true;
  const items = D.dayItems(today);
  assert.ok(items.length < full);
  const titles = items.map((i) => i.title);
  assert.ok(titles.includes('Ração') && titles.includes('Beber água') && titles.includes('Luz do dia'), titles.join('|'));
  assert.ok(!titles.includes('Varrer') && !titles.includes('Conversar') && !titles.includes('Notícias do dia'), titles.join('|'));
  assert.deepEqual(items.filter((i) => i.group === 'Rotinas').map((i) => i.sub), ['0/1', '0/1'], 'sem essencial marcado, vale o primeiro passo');
  state.ui.lowBattery = false;
  registerModules([]);
});

const { parseStep, stepIdeas } = await import(appModule('js/services/models/rotinas.js'));
test('passo em uma linha: tempo no fim vira duração, e as ideias não repetem', () => {
  assert.deepEqual(parseStep('café 10 min'), { title: 'Café', min: 10 });
  assert.deepEqual(parseStep('Banho (1h)'), { title: 'Banho', min: 60 });
  assert.deepEqual(parseStep('Tomar 2 copos'), { title: 'Tomar 2 copos', min: 0 });
  assert.ok(!stepIdeas('Manhã', ['beber ÁGUA']).some(([t]) => t === 'Beber água'));
  assert.ok(stepIdeas('Qualquer nome').length > 0);
});

const { parseTask, taskWhen, isStandaloneTaskActiveToday: active } = await import(appModule('js/services/standaloneTasks.js'));
const SUN = '2026-12-27';
const read = (text) => { const r = parseTask(text, SUN, 14 * 60); return [r.title, taskWhen(r, SUN)]; };

test('tarefa em um campo: entende dia, repetição e hora', () => {
  const cases = {
    'dentista sexta 15h': ['Dentista', 'Sexta 15:00'],
    'Pagar boleto amanhã às 9': ['Pagar boleto', 'Amanhã 09:00'],
    'ligar para a Ana na terça às 3': ['Ligar para a Ana', 'Terça 15:00'],
    'domingo mercado': ['Mercado', '03/01'],
    'aniversário 15/01': ['Aniversário', '15/01'],
    'reunião dia 5 às 14:30': ['Reunião', '05/01 14:30'],
    'almoço meio-dia': ['Almoço', 'Amanhã 12:00'],
    'jantar 8 da noite': ['Jantar', 'Hoje 20:00'],
    'toda segunda e quarta academia 7h30': ['Academia', 'Seg/Qua 07:30'],
    'academia seg, qua e sex': ['Academia', 'Seg/Qua/Sex'],
    'levar o lixo às segundas': ['Levar o lixo', 'Seg'],
    'todo dia tomar água 8h': ['Tomar água', 'Todo dia 08:00']
  };
  for (const [text, want] of Object.entries(cases)) assert.deepEqual(read(text), want, text);
});

test('tarefa em um campo: o que não é data fica no título, igual', () => {
  for (const text of ['Pagar segunda via do boleto', 'ver quinta temporada', 'ter paciência', 'estudar 2h', 'remédio de 8 em 8h', 'comprar 1/2 kg de carne', 'reunião dia 31/02', 'aluguel todo dia 10', 'trabalho da sexta', 'amanhã', 'Lavar roupa']) {
    assert.deepEqual(read(text), [text, ''], text);
  }
});

test('passagem de dia: tarefa com dia que passou continua à vista por uma semana, até ser feita', () => {
  const t = { recurrence: 'today', onlyDate: '2026-12-26', done: false };
  assert.equal(active(t, 'Dom', SUN), true);
  assert.equal(taskWhen(t, SUN), 'Era ontem');
  assert.equal(active({ ...t, onlyDate: '2026-12-28' }, 'Dom', SUN), false, 'amanhã ainda não');
  assert.equal(active({ ...t, onlyDate: '2026-12-01' }, 'Dom', SUN), false, 'antiga não vira pilha');
  assert.equal(active({ ...t, done: true, completedDate: SUN }, 'Dom', SUN), true, 'feita hoje aparece no olhinho');
  assert.equal(active({ ...t, done: true, completedDate: '2026-12-26' }, 'Dom', SUN), false);
});
