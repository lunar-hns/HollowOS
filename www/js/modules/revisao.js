/**
 * Revisão semanal: compara os últimos 7 dias com os 7 anteriores (a partir do
 * tracker.history) e guarda uma reflexão curta com um foco para a semana seguinte.
 * O foco escolhido na semana passada aparece de volta, para dar continuidade.
 */
import { state, saveState } from '../state.js';
import { esc, todayISO, isoDaysAgo, fmtShortDate, toast, dispatchAction } from '../utils.js';
import { playSfx } from '../services/sound.js';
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
  const now = computeWeekMetrics(state.tracker.history, 0);
  const prev = computeWeekMetrics(state.tracker.history, 7);
  const weekKey = weekKeyFor(todayISO());
  const current = getReviews().find((r) => r.week === weekKey) || {};
  const last = getReviews().filter((r) => r.week < weekKey && String(r.focus || '').trim()).sort((a, b) => (a.week < b.week ? 1 : -1))[0];

  const rows = [
    { label: 'Rotinas feitas', value: String(now.routines), d: delta(now.routines, prev.routines) },
    { label: 'Treinos', value: `${now.workouts} ${now.workouts === 1 ? 'dia' : 'dias'}`, d: delta(now.workouts, prev.workouts) },
    { label: 'Estudos', value: `${now.studyDays} ${now.studyDays === 1 ? 'dia' : 'dias'}`, d: delta(now.studyDays, prev.studyDays) },
    { label: 'Água por dia', value: `${now.waterLitersAvg.toFixed(1).replace('.', ',')} L`, d: delta(now.waterLitersAvg, prev.waterLitersAvg, { decimals: 1, suffix: ' L' }) },
    { label: 'Sono médio', value: now.sleepAvg ? `${now.sleepAvg.toFixed(1).replace('.', ',')} h` : '—', d: now.sleepAvg && prev.sleepAvg ? delta(now.sleepAvg, prev.sleepAvg, { decimals: 1, suffix: ' h' }) : '' },
    { label: 'Medicação em dia', value: now.medsPct == null ? '—' : `${now.medsPct}%`, d: delta(now.medsPct, prev.medsPct, { suffix: ' pts' }) }
  ].filter((r) => parseFloat(r.value) || r.d.includes('review-delta down')); // sem registro nas duas semanas, sem quadro

  return `
    <section class="card col review-card" aria-labelledby="review-title">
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

      ${now.loggedDays === 0 ? '<div class="tiny muted">Ainda sem dias registrados nesta semana.</div>' : `
        <dl class="review-metrics">
          ${rows.map((r) => `
            <div class="review-metric">
              <dt class="tiny muted">${esc(r.label)}</dt>
              <dd><strong>${esc(r.value)}</strong> ${r.d}</dd>
            </div>`).join('')}
        </dl>
        ${now.bestDay ? `<div class="tiny muted">Melhor dia: <strong>${esc(fmtShortDate(now.bestDay))}</strong></div>` : ''}
      `}

      <details class="vida-details">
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
    const week = weekKeyFor(todayISO());
    const values = Object.fromEntries(PROMPTS.map((p) => [p.id, String(document.getElementById(`review-${p.id}`)?.value || '').trim().slice(0, 1000)]));
    if (!Object.values(values).some(Boolean)) {
      toast('Toque em pelo menos uma resposta.', 'amber');
      return;
    }
    const metrics = computeWeekMetrics(state.tracker.history, 0);
    const entry = { week, ...values, metrics: { ...metrics, days: undefined }, savedAt: new Date().toISOString() };
    const list = getReviews().filter((r) => r.week !== week);
    // Guarda as últimas 52 semanas.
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
