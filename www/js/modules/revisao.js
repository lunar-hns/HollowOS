/**
 * Revisão semanal: compara os últimos 7 dias com os 7 anteriores (consistência,
 * humor, áreas da vida) e guarda uma reflexão curta com um foco para a semana seguinte.
 * O foco escolhido na semana passada aparece de volta, para dar continuidade.
 */
import { state, saveState } from '../state.js';
import { esc, todayISO, isoDaysAgo, fmtShortDate, toast, dispatchAction } from '../utils.js';
import { playSfx } from '../services/sound.js';
import { wellnessDay } from '../services/wellness.js';
import { lifeCheck } from '../services/models/eu.js';
import { addDays } from '../services/lifeModel.js';
import { suggest } from './formKit.js';

const PROMPTS = [
  { id: 'worked', label: 'O que funcionou?', ideas: ['Dormir melhor', 'Rotina da manhã', 'Treinar', 'Estar com alguém', 'Começar pequeno'] },
  { id: 'blocked', label: 'O que atrapalhou?', ideas: ['Sono ruim', 'Celular', 'Cansaço', 'Muita coisa junta', 'Imprevisto'] },
  { id: 'focus', label: 'Um foco para a próxima semana', one: true, ideas: ['Dormir no horário', 'Treinar 3 vezes', 'Menos tela à noite', 'Uma coisa por vez', 'Beber água'] }
];

/** Segunda-feira (ISO) da semana que contém a data. */
export function weekKeyFor(dateIso) {
  const [y, m, d] = dateIso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const shift = (date.getDay() + 6) % 7; // 0 = segunda
  date.setDate(date.getDate() - shift);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

/**
 * Métricas de 7 dias terminando em `endOffset` dias atrás (0 = hoje).
 * Função pura sobre o histórico; `daysAgo` injetável para testes.
 */
export function computeWeekMetrics(history, endOffset = 0, daysAgo = isoDaysAgo) {
  const days = Array.from({ length: 7 }, (_, i) => daysAgo(endOffset + 6 - i));
  const entries = days.map((d) => ({ date: d, h: history?.[d] || null }));
  const logged = entries.filter((e) => e.h);
  const sum = (fn) => logged.reduce((s, e) => s + (Number(fn(e.h)) || 0), 0);
  const medsTotal = sum((h) => h.medsTotal);
  const dayScore = (h) => (h ? (Number(h.routines) || 0) * 2 + (h.workout ? 2 : 0) + (h.study ? 1 : 0) + ((Number(h.meals) || 0) >= 3 ? 1 : 0) : 0);
  const best = entries.reduce((a, b) => (dayScore(b.h) > dayScore(a.h) ? b : a), entries[0]);
  return {
    days,
    loggedDays: logged.length,
    waterLitersAvg: logged.length ? (sum((h) => h.water) * 0.5) / logged.length : 0,
    sleepAvg: (() => {
      const slept = logged.filter((e) => Number(e.h.sleep) > 0);
      return slept.length ? slept.reduce((s, e) => s + Number(e.h.sleep), 0) / slept.length : 0;
    })(),
    routines: sum((h) => h.routines),
    medsPct: medsTotal ? Math.round((sum((h) => h.meds) / medsTotal) * 100) : null,
    workouts: logged.filter((e) => e.h.workout).length,
    studyDays: logged.filter((e) => e.h.study).length,
    bestDay: best?.h && dayScore(best.h) > 0 ? best.date : ''
  };
}

/** Calcula humor médio de um conjunto de datas ISO. */
function moodAverage(st, days) {
  const vals = days.map((iso) => Number(wellnessDay(st, iso).mood) || 0).filter((v) => v > 0);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Resumo consolidado da semana (hábitos + humor + Como vai a vida) para Revisão e Check-in de domingo. */
export function weeklyDataDigest(st = state, today = todayISO()) {
  const daysAgo = (n) => addDays(today, -n);
  const now = computeWeekMetrics(st?.tracker?.history, 0, daysAgo);
  const prev = computeWeekMetrics(st?.tracker?.history, 7, daysAgo);
  const weekKey = weekKeyFor(today);
  const moodAvg = moodAverage(st, now.days);
  const prevMoodAvg = moodAverage(st, prev.days);
  const life = lifeCheck(st?.mods?.eu?.checks || {}, weekKey);
  const lifeRated = life.areas.filter((a) => a.value > 0);
  const lifeAvg = lifeRated.length ? lifeRated.reduce((s, a) => s + a.value, 0) / lifeRated.length : null;
  return {
    weekKey,
    now,
    prev,
    moodAvg,
    prevMoodAvg,
    lifeAvg,
    lifeFilled: life.filled,
    lifeTotal: life.areas.length
  };
}

function delta(curr, prev, { decimals = 0, suffix = '' } = {}) {
  if (curr == null || prev == null) return '';
  const diff = curr - prev;
  if (Math.abs(diff) < (decimals ? 0.05 : 0.5)) return '<span class="review-delta same" aria-label="igual à semana anterior">=</span>';
  const up = diff > 0;
  const txt = `${up ? '+' : '−'}${Math.abs(diff).toFixed(decimals).replace('.', ',')}${suffix}`;
  return `<span class="review-delta ${up ? 'up' : 'down'}" aria-label="${up ? 'mais' : 'menos'} que a semana anterior">${up ? '▲' : '▼'} ${txt}</span>`;
}

function getReviews() {
  return Array.isArray(state.weeklyReviews) ? state.weeklyReviews : [];
}

export function renderWeeklyReviewCard() {
  const today = todayISO();
  const digest = weeklyDataDigest(state, today);
  const { now, prev, weekKey, moodAvg, prevMoodAvg, lifeAvg, lifeFilled, lifeTotal } = digest;
  const current = getReviews().find((r) => r.week === weekKey) || {};
  const last = getReviews().filter((r) => r.week < weekKey && String(r.focus || '').trim()).sort((a, b) => (a.week < b.week ? 1 : -1))[0];

  const rows = [
    moodAvg != null
      ? { label: 'Humor médio', value: `${moodAvg.toFixed(1).replace('.', ',')}/5`, d: delta(moodAvg, prevMoodAvg, { decimals: 1 }) }
      : null,
    lifeAvg != null
      ? { label: 'Como vai a vida', value: `${lifeAvg.toFixed(1).replace('.', ',')}/5 (${lifeFilled}/${lifeTotal})`, d: '' }
      : null,
    { label: 'Rotinas feitas', value: String(now.routines), d: delta(now.routines, prev.routines) },
    { label: 'Treinos', value: `${now.workouts} ${now.workouts === 1 ? 'dia' : 'dias'}`, d: delta(now.workouts, prev.workouts) },
    { label: 'Estudos', value: `${now.studyDays} ${now.studyDays === 1 ? 'dia' : 'dias'}`, d: delta(now.studyDays, prev.studyDays) },
    { label: 'Água por dia', value: `${now.waterLitersAvg.toFixed(1).replace('.', ',')} L`, d: delta(now.waterLitersAvg, prev.waterLitersAvg, { decimals: 1, suffix: ' L' }) },
    { label: 'Sono médio', value: now.sleepAvg ? `${now.sleepAvg.toFixed(1).replace('.', ',')} h` : '—', d: now.sleepAvg && prev.sleepAvg ? delta(now.sleepAvg, prev.sleepAvg, { decimals: 1, suffix: ' h' }) : '' },
    { label: 'Medicação em dia', value: now.medsPct == null ? '—' : `${now.medsPct}%`, d: delta(now.medsPct, prev.medsPct, { suffix: ' pts' }) }
  ].filter((r) => r && (parseFloat(r.value) || r.d.includes('review-delta down')));

  return `
    <section class="card col review-card" id="dados-revisao-card" aria-labelledby="review-title">
      <div class="between">
        <div>
          <h3 class="small bold" id="review-title" style="margin:0">Revisão da semana</h3>
          <div class="tiny muted">${esc(fmtShortDate(now.days[0]))} a ${esc(fmtShortDate(now.days[6]))}, ao lado dos 7 dias anteriores</div>
        </div>
        ${current.savedAt ? '<span class="badge badge-cyan">Salva</span>' : ''}
      </div>

      ${last ? `
        <div class="review-last-focus">
          <span class="tiny muted">Seu foco da semana passada</span>
          <div class="small">${esc(last.focus)}</div>
        </div>` : ''}

      ${!rows.length && now.loggedDays === 0 ? '<div class="tiny muted">Ainda sem dias registrados nesta semana.</div>' : `
        <dl class="review-metrics">
          ${rows.map((r) => `
            <div class="review-metric">
              <dt class="tiny muted">${esc(r.label)}</dt>
              <dd><strong>${esc(r.value)}</strong> ${r.d}</dd>
            </div>`).join('')}
        </dl>
      `}

      <details class="vida-details" id="dados-revisao-details" ${!current.savedAt && new Date().getDay() === 0 ? 'open' : ''}>
        <summary><span class="small">${current.savedAt ? 'Sua revisão desta semana' : 'Fechar a semana'}</span><span class="tiny muted">3 toques</span></summary>
      <div class="col mt-2" style="gap:16px">
        ${PROMPTS.map((p) => `
          <div class="field" style="margin:0">
            <label class="label" for="review-${p.id}">${esc(p.label)}</label>
            ${suggest(`review-${p.id}`, p.ideas, { add: !p.one, value: current[p.id] || '' })}
            <textarea class="input rv-text" id="review-${p.id}" rows="1" placeholder="Ou escreva">${esc(current[p.id] || '')}</textarea>
          </div>`).join('')}
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn btn-sm btn-primary" data-action="review-save">${current.savedAt ? 'Atualizar revisão' : 'Salvar revisão'}</button>
        </div>
      </div>
      </details>
    </section>
  `;
}

const CLICK_ACTIONS = {
  'review-save': (_, render) => {
    const today = todayISO();
    const week = weekKeyFor(today);
    const values = Object.fromEntries(PROMPTS.map((p) => [p.id, String(document.getElementById(`review-${p.id}`)?.value || '').trim().slice(0, 1000)]));
    if (!Object.values(values).some(Boolean)) {
      toast('Toque em pelo menos uma resposta.', 'amber');
      return;
    }
    const digest = weeklyDataDigest(state, today);
    const entry = {
      week,
      ...values,
      metrics: { ...digest.now, days: undefined, moodAvg: digest.moodAvg, lifeAvg: digest.lifeAvg },
      savedAt: new Date().toISOString()
    };
    const list = getReviews().filter((r) => r.week !== week);
    state.weeklyReviews = [...list, entry].sort((a, b) => (a.week < b.week ? -1 : 1)).slice(-52);
    saveState();
    playSfx('task_complete');
    toast('Revisão da semana salva!', 'emerald');
    render();
  }
};

export function handleRevisaoClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
