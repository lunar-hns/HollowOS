/** Hábitos diários: lista editável em state.vida.habits; os dias marcados ficam em state.vida.wellness[data].habits. */
import { state } from '../state.js';
import { BASE_HABITS, wellnessDay } from './wellness.js';
import { addDays } from './lifeModel.js';
import { DAYS_PT } from '../utils.js';

export function habitList(src = state) {
  return Array.isArray(src.vida?.habits) ? src.vida.habits : BASE_HABITS;
}

/** Copia a lista padrão para o estado na primeira edição. */
export function editableHabits() {
  if (!Array.isArray(state.vida.habits)) state.vida.habits = structuredClone(BASE_HABITS);
  return state.vida.habits;
}

const dayKey = (iso) => { const d = new Date(`${iso}T12:00:00`).getDay(); return DAYS_PT[(d + 6) % 7]; };

/** `days` vazio = todo dia. */
export const habitActiveOn = (h, iso) => !h.days?.length || h.days.includes(dayKey(iso));

export function habitsOn(iso, src = state) {
  const done = wellnessDay(src, iso).habits;
  return habitList(src).filter((h) => habitActiveOn(h, iso)).map((h) => ({ ...h, done: done.includes(h.id) }));
}

export function toggleHabit(id, iso) {
  if (!state.vida.wellness || typeof state.vida.wellness !== 'object') state.vida.wellness = {};
  const day = { ...wellnessDay(state, iso) };
  const on = day.habits.includes(id);
  day.habits = on ? day.habits.filter((h) => h !== id) : [...day.habits, id];
  state.vida.wellness[iso] = day;
  return !on;
}

/** 16 semanas (112 dias), do mais antigo para hoje; level de 0 a 4 pela fração de hábitos feitos. */
export function habitHeat(src, today, days = 112) {
  return Array.from({ length: days }, (_, i) => {
    const iso = addDays(today, i - days + 1);
    const marked = wellnessDay(src, iso).habits.length;
    const total = Math.max(1, habitsOn(iso, src).length);
    return { iso, level: marked ? Math.min(4, Math.ceil((marked / total) * 4)) : 0 };
  });
}
