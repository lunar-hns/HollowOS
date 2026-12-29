import { state } from '../state.js';
import { todayISO, nowHHMM } from '../utils.js';
import { settleRoutine } from './sessionBuilders.js';
import { habitsOn, toggleHabit } from './habits.js';
import { logDose } from './models/saude.js';
import { careState, caresToday, isStepDone, lastDone, shiftMatches, stepLogKey, toggleCare, turnProgress } from './models/autocuidado.js';
import { addWaterMl, waterProgress } from './dayPlan.js';

function ensureAutocuidadoStore() {
  if (!state.mods || typeof state.mods !== 'object') state.mods = {};
  if (!state.mods.autocuidado || typeof state.mods.autocuidado !== 'object') {
    state.mods.autocuidado = { steps: [], log: {}, skin: {}, cares: [], products: [] };
  }
  const ac = state.mods.autocuidado;
  if (!Array.isArray(ac.steps)) ac.steps = [];
  if (!ac.log || typeof ac.log !== 'object') ac.log = {};
  if (!Array.isArray(ac.cares)) ac.cares = [];
  return ac;
}

/** Separa `stepId@manha` / `stepId@noite` em `{ stepId, turn }`. */
export function parseAutocuidadoTarget(targetId = '', fallbackTurn = '') {
  const raw = String(targetId || '');
  const atIdx = raw.lastIndexOf('@');
  if (atIdx > 0) {
    const t = raw.slice(atIdx + 1);
    if (t === 'manha' || t === 'noite') return { stepId: raw.slice(0, atIdx), turn: t };
  }
  return { stepId: raw, turn: fallbackTurn || '' };
}

/** Consulta o estado vivo (fonte única de verdade) de um vínculo de Autocuidado. */
export function isAutocuidadoTargetDone(syncType, syncTargetId, syncTurn = '', today = todayISO()) {
  const ac = state.mods?.autocuidado;
  if (!ac) return false;
  if (syncType === 'autocuidado_turn') {
    const turn = syncTargetId === 'noite' ? 'noite' : 'manha';
    const p = turnProgress(ac.steps || [], ac.log || {}, turn, today);
    return p.total > 0 && p.done === p.total;
  }
  if (syncType === 'autocuidado_step') {
    const { stepId, turn } = parseAutocuidadoTarget(syncTargetId, syncTurn);
    const step = (ac.steps || []).find((s) => s.id === stepId);
    if (!step) return false;
    return isStepDone(step, ac.log?.[today] || [], turn);
  }
  if (syncType === 'autocuidado_care') {
    const care = (ac.cares || []).find((c) => c.id === syncTargetId)
      || (state.radar || []).find((r) => r.id === syncTargetId);
    return care ? lastDone(care) === today : false;
  }
  return false;
}

/** Lista os passos e cuidados de um turno de Autocuidado (Manhã ou Noite) com estado vivo. */
export function autocuidadoTurnItems(turn, today = todayISO()) {
  const ac = state.mods?.autocuidado || {};
  const t = turn === 'noite' ? 'noite' : 'manha';
  const marked = new Set(ac.log?.[today] || []);
  const steps = turnProgress(ac.steps || [], ac.log || {}, t, today).list.map((s) => ({
    kind: 'step',
    id: s.id,
    turn: t,
    name: s.name,
    meta: s.product || '',
    done: isStepDone(s, marked, t)
  }));
  const cares = caresToday(ac.cares || [], today)
    .filter((c) => shiftMatches(c.turn, t) !== false)
    .map((c) => ({
      kind: 'care',
      id: c.id,
      turn: t,
      name: c.name,
      meta: 'cuidado de hoje',
      done: careState(c, today).done
    }));
  return [...steps, ...cares];
}

/** Alterna um passo ou cuidado individual de Autocuidado e reflete nas rotinas vinculadas. */
export function toggleAutocuidadoItem(kind, id, turn = 'manha', today = todayISO()) {
  const ac = ensureAutocuidadoStore();
  let nextDone;
  if (kind === 'care') {
    const care = ac.cares.find((c) => c.id === id);
    if (!care) return false;
    nextDone = toggleCare(care, today);
  } else {
    const step = ac.steps.find((s) => s.id === id);
    if (!step) return false;
    const t = turn === 'noite' ? 'noite' : 'manha';
    const key = stepLogKey(step, t);
    const set = new Set(ac.log[today] || []);
    if (isStepDone(step, set, t)) {
      set.delete(key);
      if (key !== step.id) set.delete(step.id);
      nextDone = false;
    } else {
      set.add(key);
      nextDone = true;
    }
    ac.log[today] = [...set];
  }
  reflectAutocuidadoToRoutines(today);
  return nextDone;
}

/** Sincroniza de volta todas as tarefas de rotina ligadas a um passo/turno/cuidado de Autocuidado. */
export function reflectAutocuidadoToRoutines(today = todayISO()) {
  const ac = state.mods?.autocuidado;
  if (!ac) return;
  (state.routines || []).forEach((routine) => {
    let touched = false;
    (routine.tasks || []).forEach((task) => {
      if (task.syncType === 'autocuidado_step' || task.syncType === 'autocuidado_care' || task.syncType === 'autocuidado_turn') {
        const next = isAutocuidadoTargetDone(task.syncType, task.syncTargetId, task.syncTurn, today);
        if (!!task.done !== next) {
          task.done = next;
          touched = true;
        }
      }
    });
    if (touched) settleRoutine(routine, today);
  });
}

/* -------------------- SINCRONIZAÇÃO BIDIRECIONAL -------------------- */
export function findHealthItem(id) {
  for (const group of state.healthGroups) {
    const item = group.items.find(entry => entry.id === id);
    if (item) return { group, item };
  }
  return null;
}

/** Propaga o check de uma tarefa de rotina para o módulo vinculado. */
export function applyTaskSync(task, isDone) {
  if (!task?.syncType) return;
  const today = todayISO();

  switch (task.syncType) {
    case 'water': {
      if (isDone && !task._waterCredited) {
        if (!waterProgress(state.tracker).done) addWaterMl(500, state.tracker);
        task._waterCredited = true;
      } else if (!isDone && task._waterCredited) {
        addWaterMl(-500, state.tracker);
        task._waterCredited = false;
      }
      break;
    }

    case 'health': {
      if (!task.syncTargetId) break;
      const found = findHealthItem(task.syncTargetId);
      if (found) {
        found.item.taken = isDone;
        found.item.takenAt = isDone ? nowHHMM() : null;
        logDose(found.item, today, isDone);
      }
      break;
    }

    case 'habit': {
      if (!task.syncTargetId) break;
      const cur = habitsOn(today).find((h) => h.id === task.syncTargetId);
      if (cur && !!cur.done !== !!isDone) toggleHabit(task.syncTargetId, today);
      break;
    }

    case 'radar': {
      if (!task.syncTargetId) break;
      const entry = state.radar.find(item => item.id === task.syncTargetId);
      if (!entry) break;
      const lastDate = entry.history[entry.history.length - 1];
      if (isDone && lastDate !== today) entry.history.push(today);
      if (!isDone && lastDate === today) entry.history.pop();
      break;
    }

    case 'meal': {
      if (!task.syncTargetId) break;
      const meal = state.diet.meals.find(item => item.id === task.syncTargetId);
      if (meal) {
        meal.done = isDone;
        meal.doneAt = isDone ? nowHHMM() : null;
      }
      break;
    }

    case 'autocuidado_step': {
      if (!task.syncTargetId) break;
      const ac = ensureAutocuidadoStore();
      const { stepId, turn } = parseAutocuidadoTarget(task.syncTargetId, task.syncTurn);
      const step = ac.steps.find((s) => s.id === stepId);
      if (!step) break;
      const key = stepLogKey(step, turn);
      const set = new Set(ac.log[today] || []);
      if (isDone) set.add(key);
      else {
        set.delete(key);
        if (key !== step.id) set.delete(step.id);
      }
      ac.log[today] = [...set];
      reflectAutocuidadoToRoutines(today);
      break;
    }

    case 'autocuidado_turn': {
      if (!task.syncTargetId) break;
      const ac = ensureAutocuidadoStore();
      const turn = task.syncTargetId === 'noite' ? 'noite' : 'manha';
      const set = new Set(ac.log[today] || []);
      turnProgress(ac.steps, ac.log, turn, today).list.forEach((step) => {
        const key = stepLogKey(step, turn);
        if (isDone) set.add(key);
        else {
          set.delete(key);
          if (key !== step.id) set.delete(step.id);
        }
      });
      ac.log[today] = [...set];
      reflectAutocuidadoToRoutines(today);
      break;
    }

    case 'autocuidado_care': {
      if (!task.syncTargetId) break;
      const ac = ensureAutocuidadoStore();
      const care = ac.cares.find((c) => c.id === task.syncTargetId)
        || (state.radar || []).find((r) => r.id === task.syncTargetId);
      if (!care) break;
      if (!Array.isArray(care.history)) care.history = [];
      const last = care.history[care.history.length - 1];
      if (isDone && last !== today) care.history.push(today);
      if (!isDone && last === today) care.history.pop();
      reflectAutocuidadoToRoutines(today);
      break;
    }

    case 'subroutine': {
      if (!task.syncTargetId) break;
      const sub = state.routines.find(r => r.id === task.syncTargetId);
      if (sub) {
        sub.completedDate = isDone ? today : null;
        sub.tasks.forEach(t => {
          if (t.syncType !== 'subroutine') t.done = isDone;
        });
      }
      break;
    }

    case 'session_body_mind': {
      if (isDone) state.tracker.workoutDoneDate = today;
      break;
    }

    case 'session_study': {
      if (isDone) {
        state.tracker.history[today] = state.tracker.history[today] || {
          water: state.tracker.waterBlocks, routines: 0, meds: 0, meals: 0, workout: false, study: true
        };
        state.tracker.history[today].study = true;
      }
      break;
    }
  }
}

/** Retorna o texto da badge que mostra com qual módulo a tarefa sincroniza. */
export function syncLabel(task) {
  if (!task?.syncType) return '';

  switch (task.syncType) {
    case 'water':
      return 'água';
    case 'health': {
      const found = findHealthItem(task.syncTargetId);
      return found ? found.item.name : 'saúde';
    }
    case 'radar': {
      const entry = state.radar.find(item => item.id === task.syncTargetId);
      return entry ? entry.name : 'tracker';
    }
    case 'meal': {
      const meal = state.diet.meals.find(item => item.id === task.syncTargetId);
      return meal ? meal.name : 'refeição';
    }
    case 'subroutine': {
      const sub = state.routines.find(r => r.id === task.syncTargetId);
      return sub ? `Sub-rotina: ${sub.name} (${sub.tasks.length})` : 'sub-rotina';
    }
    case 'habit': {
      const h = habitsOn(todayISO()).find((x) => x.id === task.syncTargetId);
      return h ? `Hábito: ${h.label}` : 'hábito';
    }
    case 'autocuidado_step': {
      const { stepId, turn } = parseAutocuidadoTarget(task.syncTargetId, task.syncTurn);
      const step = (state.mods?.autocuidado?.steps || []).find((s) => s.id === stepId);
      if (!step) return 'Autocuidado';
      const tLbl = turn === 'noite' ? ' · Noite' : turn === 'manha' ? ' · Manhã' : '';
      return `Autocuidado: ${step.name}${tLbl}`;
    }
    case 'autocuidado_turn':
      return task.syncTargetId === 'noite' ? 'Autocuidado · Noite' : 'Autocuidado · Manhã';
    case 'autocuidado_care': {
      const care = (state.mods?.autocuidado?.cares || []).find((c) => c.id === task.syncTargetId)
        || (state.radar || []).find((r) => r.id === task.syncTargetId);
      return care ? `Autocuidado: ${care.name}` : 'Autocuidado';
    }
    case 'sleep':
      return 'Registrar sono';
    case 'energy_mood':
      return 'Check-in de energia';
    case 'flashcards':
      return 'Revisar cartões';
    case 'project_sprint':
      return 'Próxima ação de projeto';
    case 'auto_slot':
      return 'Pendências do dia';
    case 'session_body_mind':
      return 'Corpo & Mente';
    case 'session_study':
      return 'Foco & Estudos';
    case 'session_kitchen':
      return 'Modo Cozinha';
    case 'session_news':
      return 'Notícias do dia';
    case 'session_journal':
      return 'Anotar no Caderno';
    default:
      return '';
  }
}

/** Reflete de volta na rotina quando o item é marcado em Saúde, Radar ou Dieta. */
export function reflectSyncToTasks(syncType, syncTargetId, isDone) {
  state.routines.forEach(routine => {
    const linked = routine.tasks.filter(task => task.syncType === syncType && task.syncTargetId === syncTargetId);
    linked.forEach(task => { task.done = isDone; });
    if (linked.length) settleRoutine(routine);
  });
}
