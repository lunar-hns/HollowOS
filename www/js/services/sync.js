import { state } from '../state.js';
import { todayISO, nowHHMM } from '../utils.js';
import { settleRoutine } from './sessionBuilders.js';
import { habitsOn, toggleHabit } from './habits.js';
import { logDose } from './models/saude.js';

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
        state.tracker.waterBlocks = Math.min(6, state.tracker.waterBlocks + 1);
        task._waterCredited = true;
      } else if (!isDone && task._waterCredited) {
        state.tracker.waterBlocks = Math.max(0, state.tracker.waterBlocks - 1);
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
