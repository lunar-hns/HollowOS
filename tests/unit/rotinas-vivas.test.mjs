import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { state } = await import(appModule('js/state.js'));
const { todayISO, todayDayPT, uid } = await import(appModule('js/utils.js'));
const { registerModules, modData } = await import(appModule('js/services/registry.js'));
const D = await import(appModule('js/services/dayPlan.js'));
const L = await import(appModule('js/services/lifeActions.js'));
const R = await import(appModule('js/services/models/rotinas.js'));

const today = todayISO();
const dayKey = todayDayPT();

test('scoreOf não conta em dobro rotina composta só de blocos automáticos (auto_slot)', () => {
  registerModules([{ id: 'casa', label: 'Casa', ico: 'home', today: () => [{ id: 'm1', title: 'Trocar filtro', done: modData('casa').done === true }] }]);
  state.routines = [
    {
      id: 'rt_auto',
      name: 'Só pendências',
      tasks: [{ id: 't_slot', title: 'Pendências', done: false, syncType: 'auto_slot', slotConfig: { areas: ['casa'], shift: 'any', maxItems: 10 } }]
    }
  ];
  state.standaloneTasks = [];
  state.healthGroups = [];
  state.radar = [];
  state.hobbies = [];
  state.diet.meals = [];
  state.courses = [];
  state.news = { ...state.news, lastReadDate: today };
  state.ui.hiddenMods = ['bemestar'];
  Object.assign(state.tracker, { waterBlocks: 6, sleepHours: 8, workoutDoneDate: today });

  const before = D.dayItems(today);
  const rtItem = before.find((i) => i.key === 'rt_rt_auto');
  assert.equal(rtItem.scoreWeight, 0, 'rotina 100% auto_slot não duplica peso no scoreOf');
  assert.ok(D.scoreOf(before) < 100, 'pendência da casa ainda segura abaixo de 100%');

  modData('casa').done = true;
  const after = D.dayItems(today);
  assert.equal(D.scoreOf(after), 100, 'mesmo sem marcar task.done na rotina auto_slot, resolver o item fecha o dia em 100%');

  state.ui.hiddenMods = [];
  registerModules([]);
});

test('collectSlotPendingItems filtra por área e turno e inclui eventos e próxima ação de projeto', () => {
  state.standaloneTasks = [
    { id: 'st1', title: 'Ligar cedo', recurrence: 'today', onlyDate: today, time: '08:00', done: false },
    { id: 'st2', title: 'Ler à noite', recurrence: 'today', onlyDate: today, time: '22:30', done: false }
  ];
  state.vida.events = [{ id: 'ev1', title: 'Dentista hoje', date: today, time: '14:00', done: false }];
  state.projects = [{
    id: 'p1', name: 'Site', status: 'Ativo', tracked: true,
    milestones: [{ id: 'm1', title: 'M1', tasks: [{ id: 'pt1', text: 'Subir página', done: false }] }]
  }];

  const focoOnly = L.collectSlotPendingItems({ areas: ['foco'], shift: 'any', maxItems: 10, includeExtras: true }, today, dayKey);
  assert.ok(focoOnly.some((i) => i.sourceKind === 'ptask' && i.refId === 'pt1'), 'inclui próxima ação de projeto na área foco');
  assert.ok(!focoOnly.some((i) => i.sourceKind === 'event'), 'não mistura evento de tarefas na área foco');

  const tarefasAll = L.collectSlotPendingItems({ areas: ['tarefas'], shift: 'any', maxItems: 10, includeExtras: true }, today, dayKey);
  assert.ok(tarefasAll.some((i) => i.sourceKind === 'event' && i.refId === 'ev1'), 'inclui evento de hoje');

  // Turno manhã com relógio às 07:00 não traz item das 22:30
  const morningNow = new Date(`${today}T07:00:00`);
  const morning = L.collectSlotPendingItems({ areas: ['tarefas'], shift: 'manha', maxItems: 10, includeUndated: false, includeExtras: false }, today, dayKey, morningNow);
  assert.ok(morning.some((i) => i.refId === 'st1'), 'traz item das 08:00 na manhã');
  assert.ok(!morning.some((i) => i.refId === 'st2'), 'não traz item das 22:30 na manhã');
});

test('setLifeRefDone é idempotente e desfaz corretamente sem double-toggle', () => {
  state.standaloneTasks = [{ id: 'st_idem', title: 'Pagar conta', recurrence: 'once', done: false }];
  state.healthGroups = [{ id: 'hg1', name: 'Remédios', items: [{ id: 'med1', name: 'Vitamina', taken: false }] }];
  state.vida.events = [{ id: 'ev_idem', title: 'Consulta', date: today, done: false }];

  const taskRef = { sourceKind: 'task', refId: 'st_idem' };
  assert.equal(L.setLifeRefDone(taskRef, true, today), true);
  assert.equal(L.isLifeRefDone(taskRef, today), true);
  assert.equal(L.setLifeRefDone(taskRef, true, today), false, 'segunda chamada true não desmarca');
  assert.equal(L.isLifeRefDone(taskRef, today), true);
  assert.equal(L.setLifeRefDone(taskRef, false, today), true, 'desfazer funciona');
  assert.equal(L.isLifeRefDone(taskRef, today), false);

  const medRef = { sourceKind: 'med', refId: 'med1', gid: 'hg1' };
  assert.equal(L.setLifeRefDone(medRef, true, today), true);
  assert.equal(L.setLifeRefDone(medRef, true, today), false);
  assert.equal(state.healthGroups[0].items[0].taken, true);

  const evRef = { sourceKind: 'event', refId: 'ev_idem' };
  assert.equal(L.setLifeRefDone(evRef, true, today), true);
  assert.equal(state.vida.events[0].done, true);
});

test('LIVE_ROUTINE_MODEL gera rotina pronta com blocos auto_slot e conectores', () => {
  const rt = R.buildRoutine(R.LIVE_ROUTINE_MODEL, uid);
  assert.equal(rt.name, 'Resolver o dia');
  assert.ok(rt.tasks.some((t) => t.syncType === 'auto_slot' && Array.isArray(t.slotConfig?.areas)));
  assert.ok(rt.tasks.some((t) => t.syncType === 'sleep'));
  assert.ok(rt.tasks.some((t) => t.syncType === 'session_journal'));
});

test('modo Pendências não vaza autocuidado da noite para a manhã e nem da manhã para a noite', async () => {
  const { autocuidadoModule } = await import(appModule('js/modules/mod/autocuidado.js'));
  registerModules([autocuidadoModule]);
  state.mods.autocuidado = {
    steps: [
      { id: 'ac_m1', name: 'Protetor solar', turn: 'manha', days: [] },
      { id: 'ac_n1', name: 'Skincare noturno', turn: 'noite', days: [] }
    ],
    log: {},
    skin: {},
    cares: [
      { id: 'ac_c_n', name: 'Creme noturno', turn: 'noite', every: 1, days: [], history: [] }
    ],
    products: []
  };
  const morningNow = new Date(`${today}T08:00:00`);
  const nightNow = new Date(`${today}T21:00:00`);

  const morning = L.collectSlotPendingItems({ areas: ['corpo'], shift: 'manha', maxItems: 10, includeUndated: true, includeExtras: false }, today, dayKey, morningNow);
  assert.ok(morning.some((i) => i.mod === 'autocuidado' && i.modId === 'manha'), 'inclui autocuidado da manhã na manhã');
  assert.ok(!morning.some((i) => i.mod === 'autocuidado' && (i.modId === 'noite' || i.shift === 'noite')), 'nunca vaza autocuidado da noite para a manhã');

  const night = L.collectSlotPendingItems({ areas: ['corpo'], shift: 'noite', maxItems: 10, includeUndated: true, includeExtras: false }, today, dayKey, nightNow);
  assert.ok(night.some((i) => i.mod === 'autocuidado' && i.modId === 'noite'), 'inclui autocuidado da noite à noite');
  assert.ok(!night.some((i) => i.mod === 'autocuidado' && (i.modId === 'manha' || i.shift === 'manha')), 'nunca vaza autocuidado da manhã para a noite');
  registerModules([]);
});

test('vínculo por ID entre Autocuidado e Rotina sincroniza nos dois sentidos e água aceita 250ml/meta', async () => {
  const S = await import(appModule('js/services/sync.js'));
  state.mods.autocuidado = {
    steps: [{ id: 'st_spf', name: 'Protetor solar', turn: 'manha', days: [] }],
    log: {},
    skin: {},
    cares: [],
    products: []
  };
  state.routines = [{
    id: 'rt_m',
    name: 'Manhã',
    completedDate: null,
    tasks: [{ id: 't_spf', title: 'Protetor solar', done: false, syncType: 'autocuidado_step', syncTargetId: 'st_spf', syncTurn: '' }]
  }];

  // Rotina -> Autocuidado
  state.routines[0].tasks[0].done = true;
  S.applyTaskSync(state.routines[0].tasks[0], true);
  assert.equal(S.isAutocuidadoTargetDone('autocuidado_step', 'st_spf', '', today), true);

  // Autocuidado -> Rotina (desmarcar)
  state.mods.autocuidado.log[today] = [];
  S.reflectAutocuidadoToRoutines(today);
  assert.equal(state.routines[0].tasks[0].done, false);

  // Água com meta configurável e incrementos de 250ml/500ml
  state.tracker.waterGoalMl = 2500;
  state.tracker.waterMl = 0;
  state.tracker.waterBlocks = 0;
  D.addWaterMl(250, state.tracker);
  D.addWaterMl(500, state.tracker);
  assert.equal(state.tracker.waterMl, 750);
  assert.equal(D.waterProgress(state.tracker).pct, 30);
});

test('autocuidadoTurnItems lista passos e cuidados do turno e toggleAutocuidadoItem sincroniza com rotina', async () => {
  const { state } = await import('../../www/js/state.js');
  const S = await import('../../www/js/services/sync.js');
  const { todayISO } = await import('../../www/js/utils.js');
  const today = todayISO();

  state.mods = state.mods || {};
  state.mods.autocuidado = {
    steps: [
      { id: 'st_m1', name: 'Lavar o rosto', turn: 'manha', product: 'Gel' },
      { id: 'st_m2', name: 'Protetor solar', turn: 'manha', product: '' },
      { id: 'st_n1', name: 'Hidratante noturno', turn: 'noite', product: '' }
    ],
    cares: [
      { id: 'cr_m1', name: 'Esfoliar', turn: 'manha', intervalDays: 1, start: today, history: [] },
      { id: 'cr_n1', name: 'Máscara noturna', turn: 'noite', intervalDays: 1, start: today, history: [] }
    ],
    log: {},
    skin: {},
    products: []
  };
  state.routines = [{
    id: 'rt_ac_list',
    name: 'Manhã',
    completedDate: null,
    tasks: [{
      id: 'tk_ac_turn',
      title: 'Autocuidado da Manhã',
      done: false,
      syncType: 'autocuidado_turn',
      syncTargetId: 'manha',
      preTasks: [],
      subTasks: []
    }]
  }];

  const list = S.autocuidadoTurnItems('manha', today);
  assert.deepEqual(list.map((x) => x.name), ['Lavar o rosto', 'Protetor solar', 'Esfoliar']);
  assert.equal(list.every((x) => !x.done), true);

  S.toggleAutocuidadoItem('step', 'st_m1', 'manha', today);
  S.toggleAutocuidadoItem('step', 'st_m2', 'manha', today);
  assert.equal(state.routines[0].tasks[0].done, true, 'marcar os passos do turno completa a tarefa vinculada');

  S.toggleAutocuidadoItem('care', 'cr_m1', 'manha', today);
  assert.equal(S.autocuidadoTurnItems('manha', today).every((x) => x.done), true);
});

test('capas personalizadas em Projetos renderizam <img> válido e subTabs abrem direto nas estantes', async () => {
  const { createDefaultState } = await import('../../www/js/defaultState.js');
  const { renderProjectVisualCover } = await import('../../www/js/modules/projetos.js');
  const def = createDefaultState();
  assert.equal(def.subTabs.projects, 'ativos');
  assert.equal(def.subTabs.studies, 'cursos');

  const dataImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const html = renderProjectVisualCover({ name: 'Meu Projeto', coverStyle: 'folder', coverBg: 'slate', coverImage: dataImg }, { pct: 50 });
  assert.ok(html.includes(`src="${dataImg}"`), 'imagem personalizada entra como <img>');
  assert.ok(!html.includes('background-image:url("'), 'sem url() com aspas duplas quebrando o atributo style');
});
