/**
 * O dia em uma lista só: rotinas, tarefas, remédios, refeições, água, sono, treino, hábitos e o que
 * os módulos trazem. 100% = tudo que é de hoje foi feito.
 */
import { state } from '../state.js';
import { esc, todayDayPT, todayISO } from '../utils.js';
import { getTodayDynamicItems, routineSteps } from './sessionBuilders.js';
import { isStandaloneTaskActiveToday, isStandaloneTaskDoneToday, taskWhen } from './standaloneTasks.js';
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

/** Toque num item de módulo: marca na hora ou, com `open`, leva à página dele (`tab` = outra aba do app). */
export function moduleItemAction(it) {
  if (!it.open) return { action: 'day-toggle', attrs: { mod: it.mod, id: it.id } };
  return it.tab
    ? { action: 'switch-tab', attrs: { tab: it.tab } }
    : { action: 'goto-tab-sub', attrs: { tab: '07', mod: 'vida', sub: it.mod } };
}

/** Minutos do dia em "08:00", "8h30" (texto inteiro) ou no primeiro "HH:MM" dentro do texto; senão, null. */
export function minutesOf(text) {
  const raw = String(text || '').trim().toLowerCase();
  const m = /^(\d{1,2})\s*[:h]\s*(\d{2})?\s*h?$/.exec(raw) || /\b(\d{1,2}):(\d{2})\b/.exec(raw);
  const total = m ? Number(m[1]) * 60 + Number(m[2] || 0) : NaN;
  return total >= 0 && total < 1440 ? total : null;
}

/** Peso para ordenar pendências: atrasado (com hora antes de sem hora), depois com horário, depois o resto. */
export function urgency(it, now = new Date()) {
  const at = minutesOf(it.time || it.sub || it.meta);
  const late = it.late === true || /atrasad|vencid|venceu/i.test(it.sub || '') || (at !== null && at < now.getHours() * 60 + now.getMinutes());
  return { late, rank: (late ? 0 : at !== null ? 10000 : 20000) + (at ?? 5000) };
}

/** Pendências em ordem de urgência; empate mantém a ordem original. */
export const byUrgency = (items, now = new Date()) => items
  .map((it) => ({ it, rank: urgency(it, now).rank }))
  .sort((a, b) => a.rank - b.rank)
  .map((x) => x.it);

const moduleItemAttrs = (i) => { const a = moduleItemAction(i); return act(a.action, a.attrs); };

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

/** Dia ruim: no Lite só conta o que faz falta se não acontecer. O que já foi feito continua valendo. */
const LITE_GROUPS = new Set(['Rotinas', 'Tarefas', 'Remédios', 'Dieta', 'Água e sono']);
const LITE_MODS = new Set(['saude', 'dinheiro', 'pet', 'documentos']);
const LITE_LATE = new Set(['estudos', 'carreira']);
const inLite = (i) => i.done || (i.mod
  ? LITE_MODS.has(i.mod) || (i.late === true && LITE_LATE.has(i.mod))
  : LITE_GROUPS.has(i.group) || i.pets);

/**
 * Itens de hoje que contam para os 100%: { key, ico, group, title, sub, time, late, done, part, nav, attrs }.
 * Próximas ações de projeto e itens da biblioteca ficam de fora: são convites, não têm fim no dia.
 */
export function dayItems(today = todayISO()) {
  const dayKey = todayDayPT();
  const lite = !!state.ui.lowBattery;
  const out = [];

  (state.routines || []).forEach((rt) => {
    const tasks = routineSteps(rt, { dayKey, today, lite });
    if (!tasks.length) return;
    const n = tasks.filter((t) => t.done).length;
    out.push({ key: `rt_${rt.id}`, ico: 'play', group: 'Rotinas', title: rt.name, sub: `${n}/${tasks.length}`, done: rt.completedDate === today || n === tasks.length, part: n / tasks.length, nav: true, attrs: act('session-start-routine', { id: rt.id }) });
  });
  (state.standaloneTasks || []).filter((t) => isStandaloneTaskActiveToday(t, dayKey, today)).forEach((t) => {
    out.push({ key: `task_${t.id}`, ico: 'target', group: 'Tarefas', title: t.title, sub: t.onlyDate && t.onlyDate < today ? taskWhen(t, today) : t.time, time: t.onlyDate && t.onlyDate < today ? '' : t.time, done: isStandaloneTaskDoneToday(t, today), attrs: act('standalone-task-toggle', { id: t.id }) });
  });
  getTodayDynamicItems(dayKey, today).forEach((i) => {
    if (i.kind === 'news' && isHidden('noticias')) return;
    if ((i.kind === 'med' || i.kind === 'maint') && isHidden('saude')) return;
    // Sem curso cadastrado não há estudo marcado para hoje.
    if (i.kind === 'study' && !i.done && !(state.courses || []).length) return;
    const [ico, group, nav, attrs] = DYNAMIC[i.kind];
    // Cuidado de casa ou de bicho mora na área Casa.
    const care = i.kind === 'maint' ? (state.radar || []).find((r) => r.id === i.refId)?.category : '';
    out.push({ key: i.itemKey, area: care === 'Casa' || care === 'Pets' ? 'casa' : '', pets: care === 'Pets', kind: i.kind, refId: i.refId, ico, group, title: i.title, sub: i.meta, done: !!i.done, nav, attrs: attrs(i) });
  });
  const water = Math.min(WATER_GOAL, Number(state.tracker.waterBlocks) || 0);
  out.push({ key: 'water', ico: 'droplet', group: 'Água e sono', title: 'Beber água', sub: `${String(water * 0.5).replace('.', ',')} de 3 L`, done: water >= WATER_GOAL, part: water / WATER_GOAL, attrs: act('water-quick-inc') });
  out.push({ key: 'sleep', ico: 'moon', group: 'Água e sono', title: 'Anotar o sono', done: Number(state.tracker.sleepHours) > 0, nav: true, attrs: act('sleep-log-open') });
  if (!isHidden('bemestar')) habitsOn(today).forEach((h) => out.push({ key: `habit_${h.id}`, ico: h.ico, group: 'Hábitos', title: h.label, done: h.done, attrs: act('habit-toggle', { id: h.id }) }));
  moduleItems(today).forEach((i) => out.push({ key: `${i.mod}_${i.id}`, mod: i.mod, ico: i.ico, group: i.label, title: i.title, sub: i.sub, time: i.time, late: i.late, done: !!i.done, part: i.part, nav: !!i.open, attrs: moduleItemAttrs(i) }));
  return lite ? out.filter(inLite) : out;
}
