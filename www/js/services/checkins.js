/**
 * Fila dinâmica de Check-ins da Home (aparece um por vez e some quando não há pendências).
 * Diários (Energia, Humor + sugestão de Modo Lite), Semanais (Ritmo da semana, Peso)
 * e Periódicos (cuidados espaçados de Autocuidado e Saúde/Radar).
 */
import { wellnessDay } from './wellness.js';
import { careState, caresToday } from './models/autocuidado.js';
import { addDays, daysBetween } from './lifeModel.js';
import { lifeCheck } from './models/eu.js';
import { latest } from './models/saude.js';

export const ENERGY_LABELS = ['Esgotado', 'Baixa', 'Normal', 'Boa', 'Alta'];
export const MOOD_LABELS = ['Pesado', 'Cansado', 'Neutro', 'Bem', 'Ótimo'];
export const WEEK_RHYTHMS = [
  { id: 'leve', label: 'Leve' },
  { id: 'ritmo', label: 'No ritmo' },
  { id: 'corrido', label: 'Corrido' },
  { id: 'pesado', label: 'Pesado' }
];

/** Segunda-feira ISO da semana da data informada (evita UTC shift usando meio-dia local). */
export function weekStartISO(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return String(iso || '');
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  const diff = (dt.getDay() + 6) % 7; // seg = 0, dom = 6
  dt.setDate(dt.getDate() - diff);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Verdadeiro no último dia da semana (domingo, considerando semana seg..dom). */
export function isLastDayOfWeek(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return false;
  return new Date(y, m - 1, d, 12, 0, 0).getDay() === 0;
}

function buildWeekReviewStats(state, today, week) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const hist = state.tracker?.history || {};
  let routines = 0;
  let workouts = 0;
  let studyDays = 0;
  const moods = [];
  for (const iso of days) {
    const h = hist[iso];
    if (h) {
      routines += Number(h.routines) || 0;
      if (h.workout) workouts += 1;
      if (h.study) studyDays += 1;
    }
    const m = Number(wellnessDay(state, iso).mood) || 0;
    if (m > 0) moods.push(m);
  }
  const moodAvg = moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null;
  const life = lifeCheck(state.mods?.eu?.checks || {}, week);
  const rated = life.areas.filter((a) => a.value > 0);
  const lifeAvg = rated.length ? rated.reduce((s, a) => s + a.value, 0) / rated.length : null;
  return {
    moodAvg,
    lifeAvg,
    lifeFilled: life.filled,
    lifeTotal: life.areas.length,
    routines,
    workouts,
    studyDays
  };
}

function ensureStore(state) {
  if (!state.ui) state.ui = {};
  if (!state.ui.checkinDismissed || typeof state.ui.checkinDismissed !== 'object') {
    state.ui.checkinDismissed = {};
  }
  return state.ui.checkinDismissed;
}

function isSkipped(state, key, token) {
  return ensureStore(state)[key] === token;
}

/**
 * Monta a fila ordenada de check-ins pendentes para o dia.
 * Retorna [] quando tudo foi preenchido ou pulado — permitindo que o bloco suma da Home.
 */
export function getPendingCheckins(state, today) {
  const queue = [];
  const week = weekStartISO(today);
  const w = wellnessDay(state, today);
  const reopened = state.ui?.checkinReopenDate === today;

  // 1. Sugestão inteligente de Modo Lite quando energia está baixa (1 ou 2)
  if (w.energy > 0 && w.energy <= 2 && !state.ui?.lowBattery && !isSkipped(state, 'lite_suggest', today)) {
    queue.push({
      id: 'lite_suggest',
      kind: 'smart',
      scope: 'daily',
      badge: 'Sugestão',
      title: 'Energia baixa hoje',
      sub: 'Quer ativar o Modo Lite para focar só no essencial?'
    });
  }

  // 2. Diário: Energia agora
  if ((!w.energy || reopened) && !isSkipped(state, 'energy', today)) {
    if (!w.energy) {
      queue.push({
        id: 'energy',
        kind: 'energy',
        scope: 'daily',
        badge: 'Diário',
        title: 'Como está sua energia agora?',
        value: w.energy || 0
      });
    }
  }

  // 3. Diário: Humor agora
  if (!w.mood && !isSkipped(state, 'mood', today)) {
    queue.push({
      id: 'mood',
      kind: 'mood',
      scope: 'daily',
      badge: 'Diário',
      title: 'Como está seu humor hoje?',
      value: w.mood || 0
    });
  }

  // 4. Fim da semana (domingo): Revisão semanal com os dados dos últimos 7 dias
  if (isLastDayOfWeek(today)) {
    const reviews = Array.isArray(state.weeklyReviews) ? state.weeklyReviews : [];
    const reviewDone = reviews.some((r) => r && r.week === week);
    if (!reviewDone && !isSkipped(state, 'week_review', week)) {
      queue.push({
        id: 'week_review',
        kind: 'week_review',
        scope: 'weekly',
        week,
        badge: 'Fim da semana',
        title: 'Revisão da semana pronta',
        sub: 'Veja seus dados dos últimos 7 dias e escolha um foco para a próxima.',
        stats: buildWeekReviewStats(state, today, week)
      });
    }
  }

  // 5. Semanal: Ritmo da semana
  const pulseMap = state.vida?.weeklyPulse && typeof state.vida.weeklyPulse === 'object' ? state.vida.weeklyPulse : {};
  const pulse = pulseMap[week];
  if (!pulse && !isSkipped(state, 'week_rhythm', week)) {
    queue.push({
      id: 'week_rhythm',
      kind: 'week_rhythm',
      scope: 'weekly',
      week,
      badge: 'Semanal',
      title: 'Como está o ritmo da semana?',
      value: ''
    });
  }

  // 5. Semanal: Peso (só se ainda não pesou nos últimos 7 dias)
  const bioList = Array.isArray(state.diet?.bioimpedance) ? state.diet.bioimpedance : [];
  const lastWeight = latest(bioList, 'weightKg');
  const weighedRecently = lastWeight?.iso && daysBetween(lastWeight.iso, today) < 7;
  if (!weighedRecently && !isSkipped(state, 'week_weight', week)) {
    queue.push({
      id: 'week_weight',
      kind: 'week_weight',
      scope: 'weekly',
      week,
      badge: 'Semanal',
      title: 'Registrar peso da semana?',
      lastWeight: lastWeight?.v || 0
    });
  }

  // 6. Esporádicos / Periódicos (cuidados vencidos de Autocuidado e Saúde/Radar)
  const hidden = new Set(Array.isArray(state.ui?.hiddenMods) ? state.ui.hiddenMods : []);
  const rawAc = state.mods?.autocuidado?.cares;
  const acCares = !hidden.has('autocuidado') && Array.isArray(rawAc) ? rawAc.filter((c) => c && typeof c === 'object') : [];
  const dueAc = caresToday(acCares, today).filter((c) => careState(c, today).due);
  for (const c of dueAc) {
    const key = `care_ac_${c.id}`;
    if (!isSkipped(state, key, today)) {
      queue.push({
        id: key,
        kind: 'periodic',
        scope: 'daily',
        source: 'ac',
        refId: c.id,
        badge: 'Periódico',
        title: c.name,
        sub: c.every ? `A cada ${c.every} dias` : 'Cuidado periódico'
      });
    }
  }

  // Cuidados periódicos de Saúde/Radar
  const rawRadar = Array.isArray(state.radar) ? state.radar : [];
  const dueRadar = rawRadar.filter((r) => {
    if (!r || typeof r !== 'object') return false;
    const hist = Array.isArray(r.history) ? r.history : [];
    const last = hist.at(-1);
    if (last === today) return false;
    if (!last) return true;
    return daysBetween(last, today) >= Math.max(1, Number(r.intervalDays) || 7);
  });
  for (const r of dueRadar) {
    const key = `care_radar_${r.id}`;
    if (!isSkipped(state, key, today)) {
      queue.push({
        id: key,
        kind: 'periodic',
        scope: 'daily',
        source: 'radar',
        refId: r.id,
        badge: 'Periódico',
        title: r.name,
        sub: r.intervalDays ? `A cada ${r.intervalDays} dias` : 'Lembrete periódico'
      });
    }
  }

  return queue;
}

/** Marca um check-in como pulado no escopo dele (dia ou semana). */
export function skipCheckin(state, id, scope, today) {
  const store = ensureStore(state);
  store[id] = scope === 'weekly' ? weekStartISO(today) : today;
  if (state.ui?.checkinReopenDate === today) state.ui.checkinReopenDate = '';
}

/** Reabre os check-ins pulados de hoje/esta semana para revisão manual. */
export function reopenCheckins(state, today) {
  const store = ensureStore(state);
  const week = weekStartISO(today);
  for (const [k, v] of Object.entries(store)) {
    if (v === today || v === week) delete store[k];
  }
  state.ui.checkinReopenDate = today;
}

/** Quantos check-ins já foram respondidos hoje (para feedback discreto). */
export function answeredCheckinsToday(state, today) {
  const w = wellnessDay(state, today);
  const week = weekStartISO(today);
  let count = 0;
  if (w.energy > 0) count += 1;
  if (w.mood > 0) count += 1;
  if (state.vida?.weeklyPulse?.[week]) count += 1;
  if (isLastDayOfWeek(today) && (state.weeklyReviews || []).some((r) => r && r.week === week)) count += 1;
  return count;
}
