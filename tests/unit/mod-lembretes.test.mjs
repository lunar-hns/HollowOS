import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { state } = await import(appModule('js/state.js'));
const { todayISO } = await import(appModule('js/utils.js'));
const { addDays } = await import(appModule('js/services/lifeModel.js'));
const { registerModules } = await import(appModule('js/services/registry.js'));
const N = await import(appModule('js/services/notifications.js'));
const D = await import(appModule('js/services/dayPlan.js'));
const H = await import(appModule('js/services/habits.js'));

const today = todayISO();
const [y, m, d] = today.split('-').map(Number);
const at = (h, min = 0) => new Date(y, m - 1, d, h, min);
const plan = (now = at(6)) => N.buildReminderPlan(state, now);
const keys = (prefix, now) => plan(now).filter((p) => p.key.startsWith(prefix));

beforeEach(() => {
  state.notifications = { enabled: true, medsEnabled: false, waterEveryHours: 0 };
  state.routines = [];
  state.healthGroups = [];
  state.subs = [];
  state.vida.events = []; state.vida.people = []; state.vida.documents = [];
  state.vida.wellness = {}; state.vida.habits = [{ id: 'a', label: 'A', ico: 'sun' }, { id: 'b', label: 'B', ico: 'sun' }];
  state.ui.hiddenMods = [];
  registerModules([]);
});

test('avisos novos nascem desligados', () => {
  state.subs = [{ id: 's', name: 'Luz', using: true, day: 1, price: 10 }];
  assert.deepEqual(plan(), []);
});

test('hábitos: um aviso por dia, só se faltar, no horário escolhido', () => {
  Object.assign(state.notifications, { habitsEnabled: true, habitsTime: '19:30' });
  let list = keys('habits');
  assert.equal(list.length, 7);
  assert.equal(`${list[0].at.getHours()}:${list[0].at.getMinutes()}`, '19:30');
  assert.equal(list[0].body, 'Faltam 2 hábitos hoje.');
  H.toggleHabit('a', today);
  assert.equal(keys('habits')[0].body, 'Falta 1 hábito hoje.');
  H.toggleHabit('b', today);
  list = keys('habits');
  assert.equal(list.length, 6, 'tudo feito: pula só hoje');
  state.ui.hiddenMods = ['bemestar'];
  assert.equal(keys('habits').length, 0);
});

test('hábito com dia marcado: sem aviso nos outros dias', () => {
  state.vida.habits = [{ id: 'a', label: 'A', ico: 'sun', days: ['Seg'] }];
  state.notifications.habitsEnabled = true;
  const list = keys('habits');
  assert.equal(list.length, 1);
  assert.equal(list[0].at.getDay(), 1);
});

test('fechamento do dia: número de hoje, texto geral depois e silêncio com tudo feito', () => {
  state.notifications.closeEnabled = true;
  const left = D.dayItems(today).filter((i) => !i.done).length;
  const list = keys('close');
  assert.equal(list.length, 7);
  assert.equal(list[0].at.getHours(), 21);
  assert.equal(list[0].body, `Faltam ${left} para fechar o dia.`);
  assert.ok(!/\d/.test(list[1].body));

  state.standaloneTasks = [];
  state.diet.meals = []; state.radar = []; state.hobbies = []; state.vida.habits = [];
  Object.assign(state.tracker, { waterBlocks: 6, sleepHours: 7, workoutDoneDate: today });
  state.tracker.history[today] = { ...state.tracker.history[today], study: true };
  state.news = { ...state.news, lastReadDate: today };
  assert.equal(D.scoreOf(D.dayItems(today)), 100);
  assert.equal(keys('close').length, 6);
});

test('contas: véspera e dia, uma vez só mesmo vindo da tela antiga e do módulo', () => {
  const due = addDays(today, 3);
  state.subs = [{ id: 's', name: 'Luz', using: true, day: Number(due.slice(8)), price: 10 }];
  registerModules([{ id: 'dinheiro', label: 'Dinheiro', ico: 'wallet', agenda: () => [{ id: 's', date: due, title: 'Luz', remind: true }, { id: 'x', date: due, title: 'Salário' }] }]);
  assert.equal(plan().length, 0, 'conta não entra em "compromissos"');
  Object.assign(state.notifications, { billsEnabled: true, billsTime: '10:15' });
  const list = plan();
  assert.deepEqual(list.map((p) => [p.title, p.at.getHours(), p.at.getMinutes()]), [['Amanhã: Luz', 19, 0], ['Hoje: Luz', 10, 15]]);
  state.ui.hiddenMods = ['dinheiro'];
  assert.equal(plan().length, 0);
});

test('datas: módulos com o mesmo id não se atropelam; escondida e desligada não avisam', () => {
  const day = addDays(today, 2);
  const mod = (id, title) => ({ id, label: id, ico: 'home', agenda: () => [{ id: '1', date: day, title, remind: true }] });
  registerModules([mod('pet', 'Vacina'), mod('casa', 'Dedetização')]);
  state.vida.events = [{ id: 'e', title: 'Prova', date: day }];
  const list = plan();
  assert.equal(list.length, 6);
  assert.equal(new Set(list.map((p) => p.key)).size, 6);
  state.ui.hiddenMods = ['pet', 'eventos'];
  assert.equal(plan().length, 2);
  state.notifications.datesEnabled = false;
  assert.equal(plan().length, 0);
});

test('saúde escondida não avisa remédio; limite de alarmes do Android respeitado', () => {
  state.notifications.medsEnabled = true;
  state.healthGroups = [{ id: 'g', name: 'G', items: Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, name: `R${i}`, timeHint: '08:00', taken: false })) }];
  const list = plan();
  assert.equal(list.length, 450);
  assert.ok(list.every((p, i) => !i || p.at >= list[i - 1].at));
  state.ui.hiddenMods = ['saude'];
  assert.equal(plan().length, 0);
});

test('urgência: atrasado, com horário, resto; hora só quando é hora', () => {
  assert.equal(D.minutesOf('8h30'), 510);
  assert.equal(D.minutesOf('Ração · 18:00'), 1080);
  assert.equal(D.minutesOf('1/4'), null);
  assert.equal(D.minutesOf('Manhã'), null);
  assert.equal(D.minutesOf('99:00'), null);
  const list = [{ id: 'resto' }, { id: 'noite', sub: '21:00' }, { id: 'cedo', sub: '08:00' }, { id: 'vencida', late: true }, { id: 'resto2' }];
  assert.deepEqual(D.byUrgency(list, at(12)).map((i) => i.id), ['cedo', 'vencida', 'noite', 'resto', 'resto2']);
});

test('item de módulo com tab leva à aba; sem tab, à página da Vida; sem open, marca', () => {
  assert.deepEqual(D.moduleItemAction({ mod: 'x', id: '1', open: true, tab: '03' }), { action: 'switch-tab', attrs: { tab: '03' } });
  assert.equal(D.moduleItemAction({ mod: 'casa', id: '1', open: true }).attrs.sub, 'casa');
  assert.equal(D.moduleItemAction({ mod: 'casa', id: '1', tab: '03' }).action, 'day-toggle');
  registerModules([{ id: 'est', label: 'Estudos', ico: 'book', today: () => [{ id: '1', title: 'Revisar', open: true, tab: '03' }] }]);
  assert.match(D.dayItems(today).find((i) => i.key === 'est_1').attrs, /data-action="switch-tab" data-tab="03"/);
});

test('tarefa com hora avisa no dia dela; feita, sem hora ou com Compromissos desligado não avisa', () => {
  const t = (id, extra) => ({ id, title: id, recurrence: 'today', onlyDate: today, days: [], done: false, time: '15:00', ...extra });
  state.standaloneTasks = [t('hoje'), t('depois', { onlyDate: addDays(today, 2) }), t('ontem', { onlyDate: addDays(today, -1) }), t('feita', { done: true }), t('semhora', { time: '' }), t('todo', { recurrence: 'daily', onlyDate: '', completedDate: today })];
  const got = keys('task_').map((p) => p.title);
  assert.deepEqual(got.filter((x) => x !== 'todo'), ['hoje', 'depois']);
  assert.equal(got.filter((x) => x === 'todo').length, 6, 'a diária feita hoje volta a avisar amanhã');
  assert.equal(keys('task_')[0].at.getHours(), 15);
  state.notifications.datesEnabled = false;
  assert.equal(keys('task_').length, 0);
  state.standaloneTasks = [];
});

test('dinheiro com ponto de milhar volta igual ao ser lido', async () => {
  const { money } = await import(appModule('js/utils.js'));
  const { parseMoney } = await import(appModule('js/services/models/dinheiro.js'));
  assert.deepEqual([4400, 1234567.8, 999.9, 0].map(money), ['R$ 4.400,00', 'R$ 1.234.567,80', 'R$ 999,90', 'R$ 0,00']);
  assert.equal(parseMoney(money(1234567.8)), 1234567.8);
});
