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
import { isRoutineRequiredToday } from './models/rotinas.js';

export const DEFAULT_WATER_GOAL_ML = 3000;

/** Leitura única de hidratação (compatível com waterMl novo e waterBlocks legado). */
export function waterProgress(tracker = state.tracker) {
  const rawGoal = Number(tracker?.waterGoalMl);
  const goalMl = Number.isFinite(rawGoal) && rawGoal >= 500 ? Math.min(8000, rawGoal) : DEFAULT_WATER_GOAL_ML;
  const hasMl = tracker && tracker.waterMl !== undefined && tracker.waterMl !== null && tracker.waterMl !== '';
  const blocks = Math.max(0, Number(tracker?.waterBlocks) || 0);
  // Se código legado alterou waterBlocks direto (ex.: testes ou sync antigo), respeita se divergir de waterMl
  let ml = hasMl ? Math.max(0, Number(tracker.waterMl) || 0) : blocks * 500;
  if (hasMl && blocks !== Math.floor(ml / 500)) ml = blocks * 500;
  const pct = goalMl > 0 ? Math.min(100, Math.round((ml / goalMl) * 100)) : 0;
  const fmtL = (v) => (v / 1000).toFixed(v % 1000 === 0 ? 1 : v % 500 === 0 ? 1 : 2).replace('.', ',');
  return { ml, goalMl, pct, done: ml >= goalMl, part: Math.min(1, ml / goalMl), label: `${fmtL(ml)} de ${fmtL(goalMl)} L` };
}

/** Soma/subtrai água em ml mantendo waterBlocks sincronizado. */
export function addWaterMl(deltaMl, tracker = state.tracker) {
  const cur = waterProgress(tracker);
  const nextMl = Math.max(0, Math.min(Math.max(cur.goalMl * 2, 6000), cur.ml + (Number(deltaMl) || 0)));
  tracker.waterMl = nextMl;
  tracker.waterBlocks = Math.floor(nextMl / 500);
  return waterProgress(tracker);
}

/** % do dia: média simples dos itens contáveis; `part` (0 a 1) vale para itens parciais, como a água. */
export function scoreOf(items) {
  const counted = items.filter((i) => (i.scoreWeight ?? 1) > 0);
  if (!counted.length) return 0;
  const doneOf = (i) => (i.scoreDone !== undefined ? !!i.scoreDone : !!i.done);
  const partOf = (i) => (i.scorePart !== undefined ? i.scorePart : i.part);
  if (counted.every(doneOf)) return 100;
  const sum = counted.reduce((n, i) => n + (doneOf(i) ? 1 : Math.max(0, Math.min(1, Number(partOf(i)) || 0))), 0);
  return Math.min(99, Math.floor((sum / counted.length) * 100));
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

/** Chave canônica em `dayItems` de um passo de rotina vinculado (para evitar contagem dupla em `scoreOf`). */
function linkedDayKeyOf(task) {
  if (!task?.syncType) return '';
  if (task.syncType === 'auto_slot') return '__auto_slot__';
  if (task.syncType === 'health' && task.syncTargetId) return `med:${task.syncTargetId}`;
  if (task.syncType === 'meal' && task.syncTargetId) return `meal:${task.syncTargetId}`;
  if (task.syncType === 'radar' && task.syncTargetId) return `maint:${task.syncTargetId}`;
  if (task.syncType === 'habit' && task.syncTargetId) return `habit_${task.syncTargetId}`;
  if (task.syncType === 'autocuidado_turn' && task.syncTargetId) return `autocuidado_${task.syncTargetId}`;
  if (task.syncType === 'autocuidado_step' && task.syncTargetId) {
    if (task.syncTurn === 'noite' || String(task.syncTargetId).endsWith('@noite')) return 'autocuidado_noite';
    return 'autocuidado_manha';
  }
  if (task.syncType === 'autocuidado_care' && task.syncTargetId) return 'autocuidado_cuidados';
  if (task.syncType === 'sleep') return 'sleep';
  if (task.syncType === 'workout_item' || task.syncType === 'session_body_mind') return 'workout';
  if (task.syncType === 'session_study') return 'study';
  if (task.syncType === 'session_news') return 'news';
  return '';
}

/**
 * Coleta todos os itens do dia EXCETO rotinas (usado por `dayItems` e pelos blocos dinâmicos das rotinas,
 * sem risco de recursão circular).
 */
export function collectNonRoutineDayItems(today = todayISO(), dayKey = todayDayPT(), { applyLite = false } = {}) {
  const out = [];
  (state.standaloneTasks || []).filter((t) => isStandaloneTaskActiveToday(t, dayKey, today)).forEach((t) => {
    out.push({ key: `task_${t.id}`, sourceKind: 'task', refId: t.id, ico: 'target', group: 'Tarefas', title: t.title, sub: t.onlyDate && t.onlyDate < today ? taskWhen(t, today) : t.time, time: t.onlyDate && t.onlyDate < today ? '' : t.time, done: isStandaloneTaskDoneToday(t, today), attrs: act('standalone-task-toggle', { id: t.id }) });
  });
  getTodayDynamicItems(dayKey, today).forEach((i) => {
    if (i.kind === 'news' && isHidden('noticias')) return;
    if ((i.kind === 'med' || i.kind === 'maint') && isHidden('saude')) return;
    // Sem curso cadastrado não há estudo marcado para hoje.
    if (i.kind === 'study' && !i.done && !(state.courses || []).length) return;
    const [ico, group, nav, attrs] = DYNAMIC[i.kind];
    // Cuidado de casa ou de bicho mora na área Casa.
    const care = i.kind === 'maint' ? (state.radar || []).find((r) => r.id === i.refId)?.category : '';
    out.push({ key: i.itemKey, sourceKind: i.kind, gid: i.gid || '', area: care === 'Casa' || care === 'Pets' ? 'casa' : '', pets: care === 'Pets', kind: i.kind, refId: i.refId, ico, group, title: i.title, sub: i.meta, done: !!i.done, nav, attrs: attrs(i) });
  });
  const water = waterProgress(state.tracker);
  out.push({ key: 'water', sourceKind: 'water', ico: 'droplet', group: 'Água e sono', title: 'Beber água', sub: water.label, done: water.done, part: water.part, attrs: act('water-quick-inc') });
  out.push({ key: 'sleep', sourceKind: 'sleep', ico: 'moon', group: 'Água e sono', title: 'Anotar o sono', done: Number(state.tracker.sleepHours) > 0, nav: true, attrs: act('sleep-log-open') });
  if (!isHidden('bemestar')) habitsOn(today).forEach((h) => out.push({ key: `habit_${h.id}`, sourceKind: 'habit', refId: h.id, ico: h.ico, group: 'Hábitos', title: h.label, done: h.done, attrs: act('habit-toggle', { id: h.id }) }));
  moduleItems(today).forEach((i) => out.push({ key: `${i.mod}_${i.id}`, sourceKind: 'mod', mod: i.mod, modId: i.id, area: i.area || '', open: !!i.open, tab: i.tab || '', ico: i.ico, group: i.label, title: i.title, sub: i.sub, time: i.time, shift: i.shift || '', late: i.late, done: !!i.done, part: i.part, nav: !!i.open, attrs: moduleItemAttrs(i) }));
  return applyLite && state.ui.lowBattery ? out.filter(inLite) : out;
}

/**
 * Itens de hoje que contam para os 100%: { key, ico, group, title, sub, time, late, done, part, nav, attrs }.
 * Próximas ações de projeto e itens da biblioteca ficam de fora: são convites, não têm fim no dia.
 */
export function dayItems(today = todayISO()) {
  const dayKey = todayDayPT();
  const lite = !!state.ui.lowBattery;
  const nonRoutine = collectNonRoutineDayItems(today, dayKey);
  const nonRoutineKeys = new Set(nonRoutine.map((i) => i.key));
  const out = [];

  (state.routines || []).forEach((rt) => {
    const tasks = routineSteps(rt, { dayKey, today, lite });
    if (!tasks.length) return;
    const n = tasks.filter((t) => t.done).length;
    const own = tasks.filter((t) => {
      const k = linkedDayKeyOf(t);
      return !k || (k !== '__auto_slot__' && !nonRoutineKeys.has(k));
    });
    const hasLinked = own.length < tasks.length;
    const ownDone = own.filter((t) => t.done).length;
    const isDone = n === tasks.length;
    const requiredToday = isRoutineRequiredToday(rt, dayKey, today);
    const entry = {
      key: `rt_${rt.id}`, ico: 'play', group: 'Rotinas', title: rt.name,
      sub: `${n}/${tasks.length}`, done: isDone, part: n / tasks.length,
      nav: true, attrs: act('session-start-routine', { id: rt.id })
    };
    if (!requiredToday && !isDone) {
      entry.scoreWeight = 0;
    } else if (hasLinked) {
      if (!own.length) {
        entry.scoreWeight = 0;
      } else {
        entry.scoreDone = ownDone === own.length;
        entry.scorePart = ownDone / own.length;
      }
    }
    out.push(entry);
  });
  out.push(...nonRoutine);
  return lite ? out.filter(inLite) : out;
}
