/**
 * O dia em uma lista só: rotinas, tarefas, remédios, refeições, água, sono, treino, hábitos e o que
 * os módulos trazem. 100% = tudo que é de hoje foi feito.
 */
import { state } from '../state.js';
import { esc, todayDayPT, todayISO } from '../utils.js';
import { getTodayDynamicItems, isTaskActiveToday } from './sessionBuilders.js';
import { isStandaloneTaskActiveToday, isStandaloneTaskDoneToday } from './standaloneTasks.js';
import { habitsOn } from './habits.js';
import { getModule, isHidden, modulesToday } from './registry.js';

export const WATER_GOAL = 6; // copos de 500 ml

/** % do dia: média simples dos itens; `part` (0 a 1) vale para itens parciais, como a água. */
export function scoreOf(items) {
  if (!items.length) return 0;
  if (items.every((i) => i.done)) return 100;
  const sum = items.reduce((n, i) => n + (i.done ? 1 : Math.max(0, Math.min(1, Number(i.part) || 0))), 0);
  return Math.min(99, Math.floor((sum / items.length) * 100));
}

/** Itens dos módulos, já com o nome da seção. */
export const moduleItems = (today) => modulesToday(today).map((i) => ({ ...i, label: getModule(i.mod).label }));

const act = (action, data = {}) => `data-action="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ')}`;
const go = (sub) => act('goto-tab-sub', { tab: '07', mod: 'vida', sub });

/** De cada tipo: ícone, nome do grupo, se o toque abre outra tela, e a ação. */
const DYNAMIC = {
  workout: ['dumbbell', 'Treino', true, () => act('switch-tab', { tab: '04' })],
  study: ['book', 'Estudos', true, () => act('switch-tab', { tab: '03' })],
  hobby: ['music', 'Hobby', false, (i) => act('hobby-log-min', { id: i.refId, min: 15 })],
  med: ['heart', 'Remédios', false, (i) => act('med-toggle', { gid: i.gid, id: i.refId })],
  maint: ['shield', 'Cuidados', false, (i) => act('radar-toggle', { id: i.refId })],
  meal: ['utensils', 'Dieta', false, (i) => act('meal-toggle', { id: i.refId })],
  news: ['globe', 'Notícias', true, () => act('routine-sub', { sub: 'noticias' })]
};

/**
 * Itens de hoje que contam para os 100%: { key, ico, group, title, sub, done, part, nav, attrs }.
 * Próximas ações de projeto e itens da biblioteca ficam de fora: são convites, não têm fim no dia.
 */
export function dayItems(today = todayISO()) {
  const dayKey = todayDayPT();
  const lite = !!state.ui.lowBattery;
  const out = [];

  (state.routines || []).forEach((rt) => {
    const tasks = (rt.tasks || []).filter((t) => isTaskActiveToday(t, dayKey, today) && (!lite || t.essential));
    if (!tasks.length) return;
    const n = tasks.filter((t) => t.done).length;
    out.push({ key: `rt_${rt.id}`, ico: 'play', group: 'Rotina', title: rt.name, sub: `${n}/${tasks.length}`, done: rt.completedDate === today || n === tasks.length, part: n / tasks.length, nav: true, attrs: act('session-start-routine', { id: rt.id }) });
  });
  (state.standaloneTasks || []).filter((t) => isStandaloneTaskActiveToday(t, dayKey, today)).forEach((t) => {
    out.push({ key: `task_${t.id}`, ico: 'target', group: 'Tarefa', title: t.title, done: isStandaloneTaskDoneToday(t, today), attrs: act('standalone-task-toggle', { id: t.id }) });
  });
  getTodayDynamicItems(dayKey, today).forEach((i) => {
    if (i.kind === 'news' && isHidden('noticias')) return;
    const [ico, group, nav, attrs] = DYNAMIC[i.kind];
    out.push({ key: i.itemKey, ico, group, title: i.title, sub: i.meta, done: !!i.done, nav, attrs: attrs(i) });
  });
  const water = Math.min(WATER_GOAL, Number(state.tracker.waterBlocks) || 0);
  out.push({ key: 'water', ico: 'droplet', group: 'Água', title: 'Beber água', sub: `${String(water * 0.5).replace('.', ',')} de 3 L`, done: water >= WATER_GOAL, part: water / WATER_GOAL, attrs: act('water-quick-inc') });
  out.push({ key: 'sleep', ico: 'moon', group: 'Sono', title: 'Anotar o sono', done: Number(state.tracker.sleepHours) > 0, nav: true, attrs: act('sleep-log-open') });
  if (!isHidden('bemestar')) habitsOn(today).forEach((h) => out.push({ key: `habit_${h.id}`, ico: h.ico, group: 'Hábito', title: h.label, done: h.done, attrs: act('habit-toggle', { id: h.id }) }));
  moduleItems(today).forEach((i) => out.push({ key: `${i.mod}_${i.id}`, ico: i.ico, group: i.label, title: i.title, sub: i.sub, done: !!i.done, part: i.part, nav: !!i.open, attrs: i.open ? go(i.mod) : act('day-toggle', { mod: i.mod, id: i.id }) }));
  return out;
}
