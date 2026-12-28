/** Bem-estar e "o que fazer agora": contas puras (sem DOM), testadas em tests/unit/wellness.test.mjs. */
import { addDays } from './lifeModel.js';

/** Referências para adultos: OMS (150 min de movimento, força 2x por semana) e pelo menos 7 h de sono. */
export const WEEK_GOALS = { moveMin: 150, strengthDays: 2, sleepHours: 7 };

export const BASE_HABITS = [
  { id: 'luz', label: 'Luz do dia', ico: 'sun' },
  { id: 'verde', label: 'Fruta/verdura', ico: 'trees' },
  { id: 'gente', label: 'Conversar', ico: 'user' },
  { id: 'dentes', label: 'Escovar dentes', ico: 'sparkles' },
  { id: 'pausa', label: 'Pausa sem tela', ico: 'coffee' },
  { id: 'tela', label: 'Noite sem tela', ico: 'moon' }
];

export const LEVELS = ['Muito baixa', 'Baixa', 'Média', 'Boa', 'Alta'];

export function wellnessDay(src, iso) {
  const d = src.vida?.wellness?.[iso] || {};
  return { energy: Number(d.energy) || 0, mood: Number(d.mood) || 0, moveMin: Number(d.moveMin) || 0, habits: Array.isArray(d.habits) ? d.habits : [] };
}

/** Últimos 7 dias, com médias só dos dias que têm registro. */
export function weekWellness(src, today) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((iso) => {
    const h = src.tracker?.history?.[iso] || {};
    return { iso, ...wellnessDay(src, iso), sleep: Number(h.sleep) || 0, strength: !!h.workout };
  });
  const avg = (key) => { const v = days.map((d) => d[key]).filter((n) => n > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  return {
    days,
    moveMin: days.reduce((n, d) => n + d.moveMin, 0),
    strengthDays: days.filter((d) => d.strength).length,
    sleepAvg: Math.round(avg('sleep') * 10) / 10,
    energyAvg: Math.round(avg('energy') * 10) / 10
  };
}

const minutes = (hhmm) => { const m = /^(\d{1,2})[:h](\d{2})?/.exec(String(hhmm || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : null; };

/**
 * Uma coisa por vez: o que faz mais sentido agora, em ordem de urgência.
 * `routine` = { id, name, next, left } da rotina do turno; `tasks` = tarefas avulsas pendentes.
 */
export function suggestNow(src, nowMin, { routine = null, tasks = [] } = {}) {
  const out = [];
  (src.healthGroups || []).forEach((g) => (g.items || []).forEach((i) => {
    const at = minutes(i.timeHint);
    if (!i.taken && at != null && at <= nowMin) out.push({ kind: 'med', key: `med_${i.id}`, title: i.name, sub: `Era para ${i.timeHint}`, id: i.id, gid: g.id });
  }));
  const task = (t) => ({ kind: 'task', key: `task_${t.id}`, title: t.title, sub: t.time ? `Marcado para ${t.time}` : 'Só começar já conta', time: t.time || '', id: t.id });
  out.push(...tasks.filter((t) => t.time).map(task));
  if (routine?.next) out.push({ kind: 'routine', key: `rt_${routine.id}`, title: routine.next, sub: `${routine.name} · ${routine.left === 1 ? 'falta 1 passo' : `faltam ${routine.left} passos`}`, id: routine.id });
  (src.diet?.meals || []).forEach((m) => {
    const at = minutes(m.time);
    if (!m.done && at != null && nowMin >= at - 20 && nowMin <= at + 120) out.push({ kind: 'meal', key: `meal_${m.id}`, title: m.name, sub: 'Está na hora de comer', id: m.id });
  });
  out.push(...tasks.filter((t) => !t.time).map(task));
  // Água no ritmo do dia: acompanha meta configurável (padrão 3 L) entre 8h e 22h.
  const goalMl = Math.max(500, Number(src.tracker?.waterGoalMl) || 3000);
  const blocks = Math.max(0, Number(src.tracker?.waterBlocks) || 0);
  const hasMl = src.tracker && src.tracker.waterMl !== undefined && src.tracker.waterMl !== null && src.tracker.waterMl !== '';
  let ml = hasMl ? Math.max(0, Number(src.tracker.waterMl) || 0) : blocks * 500;
  if (hasMl && blocks !== Math.floor(ml / 500)) ml = blocks * 500;
  const expectedMl = nowMin >= 480 ? Math.floor(((Math.min(nowMin, 1320) - 480) / 840) * goalMl) : 0;
  if (ml < goalMl && nowMin >= 480 && ml + 500 <= expectedMl) {
    const fmt = (v) => (v / 1000).toFixed(v % 500 === 0 ? 1 : 2).replace('.', ',');
    out.push({ kind: 'water', key: 'water', title: 'Beber água', sub: `${fmt(ml)} de ${fmt(goalMl)} L hoje` });
  }
  return out;
}

/** Soma do tempo que falta numa lista de passos, em segundos (passos sem duração contam 2 min). */
export function remainingSeconds(steps, fromIdx = 0, currentLeft = null) {
  return steps.slice(fromIdx).reduce((n, s, i) => n + (i === 0 && currentLeft != null ? currentLeft : (Number(s.durationSec) || 120)), 0);
}
