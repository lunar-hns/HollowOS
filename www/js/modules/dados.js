/**
 * Dados & Hábitos: score diário de consistência, sequência, tracker semanal,
 * estatísticas e o widget de sequência usado em Dieta/Treino/Mente.
 * Tudo derivado de state.tracker.history (somente leitura).
 */
import { state } from '../state.js';
import {
  esc,
  todayISO,
  isoDaysAgo,
  fmtShortDate,
  fmtMinutesHours
} from '../utils.js';
import { dayItems, scoreOf } from '../services/dayPlan.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { renderWeeklyReviewCard } from './revisao.js';
import { renderVidaHeader } from './vidaShell.js';
/* -------------------- HELPER: SCORE DE CONSISTÊNCIA DIÁRIO -------------------- */
export function calcDayScore(dateIso) {
  const h = state.tracker.history?.[dateIso];
  if (dateIso === todayISO()) return scoreOf(dayItems(dateIso));
  if (!h) return 0;
  if (Number.isFinite(h.dayScore)) return h.dayScore;
  // Dias de antes da v7: pontos por área.
  let pts = 0;
  if ((h.water || 0) >= 6) pts += 20;
  else if ((h.water || 0) >= 3) pts += 10;
  if ((h.routines || 0) >= 2) pts += 25;
  else if ((h.routines || 0) >= 1) pts += 12;
  const totalMeds = h.medsTotal || state.healthGroups.reduce((s, g) => s + g.items.length, 0);
  if (totalMeds > 0 && (h.meds || 0) >= totalMeds) pts += 15;
  else if ((h.meds || 0) > 0) pts += 8;
  if ((h.meals || 0) >= 3) pts += 15;
  else if ((h.meals || 0) > 0) pts += 7;
  if (h.workout) pts += 15;
  if (h.study) pts += 10;
  return Math.min(100, pts);
}
export function calcCurrentStreak() {
  let streak = 0;
  let offset = calcDayScore(todayISO()) >= 25 ? 0 : 1;
  while (offset < 90 && calcDayScore(isoDaysAgo(offset)) >= 25) {
    streak++;
    offset++;
  }
  return streak;
}
/* -------------------- RENDER: TRACKER SEMANAL APRIMORADO -------------------- */
export function getWeekdayShort(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()] || '';
}
export function renderTrackerRow(label, last7, getCell) {
  const cells = last7.map(date => {
    const history = state.tracker.history[date] || {};
    const { cls, symbol, field, aria } = getCell(history);
    return `
      <td>
        <button
          type="button"
          class="t-dot ${cls}"
          data-action="tracker-toggle"
          data-date="${date}"
          data-field="${field}"
          aria-label="${esc(label)} em ${fmtShortDate(date)}: ${esc(aria)}"
        >${symbol}</button>
      </td>
    `;
  }).join('');

  return `<tr><td>${label}</td>${cells}</tr>`;
}
export function renderWeeklyTracker() {
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const scores = last7.map(calcDayScore);

  const tableHtml = `
      <div style="overflow-x:auto">
        <table class="tracker-table">
          <thead>
            <tr>
              <th>Hábito</th>
              ${last7.map((date, idx) => {
                const isToday = idx === 6;
                return `<th class="${isToday ? 'primary' : ''}"><div>${getWeekdayShort(date)}</div><div class="tiny dim">${fmtShortDate(date)}</div></th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${renderTrackerRow('Água', last7, h => {
              const ok = (h.water || 0) >= 6;
              const part = (h.water || 0) > 0 && !ok;
              return { field: 'water', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'meta batida' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Sono', last7, h => {
              const goal = Math.max(4, Number(state.tracker.sleepGoal) || 8);
              const hrs = Number(h.sleep) || 0;
              const ok = hrs >= Math.min(goal, 7);
              const part = hrs > 0 && !ok;
              return { field: 'sleep', cls: ok ? 'on' : (part ? 'part' : ''), symbol: hrs > 0 ? `${Math.round(hrs)}h` : '', aria: hrs > 0 ? `${hrs}h` : 'vazio' };
            })}
            ${renderTrackerRow('Rotinas', last7, h => {
              const ok = (h.routines || 0) >= 2;
              const part = (h.routines || 0) > 0 && !ok;
              return { field: 'routines', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'concluídas' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Saúde', last7, h => {
              const ok = totalMeds > 0 && (h.meds || 0) >= totalMeds;
              const part = (h.meds || 0) > 0 && !ok;
              return { field: 'meds', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'feito' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Dieta', last7, h => {
              const ok = (h.meals || 0) >= 4;
              const part = (h.meals || 0) > 0 && !ok;
              return { field: 'meals', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'completa' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Treino', last7, h => ({
              field: 'workout',
              cls: h.workout ? 'on' : '',
              symbol: h.workout ? '✓' : '',
              aria: h.workout ? 'feito' : 'não feito'
            }))}
            ${renderTrackerRow('Estudos', last7, h => ({
              field: 'study',
              cls: h.study ? 'on' : '',
              symbol: h.study ? '✓' : '',
              aria: h.study ? 'feito' : 'não feito'
            }))}
            <tr>
              <td class="primary bold">Dia</td>
              ${scores.map(sc => `
                <td>
                  <div class="tracker-score-pill ${sc >= 70 ? 'hi' : (sc >= 35 ? 'mid' : '')}">${sc}%</div>
                </td>
              `).join('')}
            </tr>
          </tbody>
        </table>
      </div>
  `;

  return tableHtml;
}
/* -------------------- RENDER: HISTÓRICO -------------------- */
/** Dia aberto no gráfico; só da tela. */
let openDay = '';
let weeksBack = 0;

/** O dia em palavras: só o que foi registrado. */
export function daySummary(h = {}) {
  const liters = (Number(h.water) || 0) * 0.5;
  return [
    liters ? `água ${String(liters).replace('.', ',')} L` : '',
    Number(h.sleep) ? `sono ${String(h.sleep).replace('.', ',')} h` : '',
    h.workout ? 'treino' : '',
    h.study ? 'estudo' : '',
    Number(h.meals) ? `${h.meals} ${Number(h.meals) === 1 ? 'refeição' : 'refeições'}` : '',
    Number(h.routines) ? `${h.routines} ${Number(h.routines) === 1 ? 'rotina' : 'rotinas'}` : ''
  ].filter(Boolean).join(', ');
}

const mean = (list) => Math.round(list.reduce((n, x) => n + x, 0) / (list.length || 1));

export function renderHistory() {
  const oldest = Object.keys(state.tracker.history || {}).sort()[0] || todayISO();
  const week = (n) => Array.from({ length: 7 }, (_, i) => isoDaysAgo(n * 7 + 6 - i)).map((date) => ({ date, day: getWeekdayShort(date), score: calcDayScore(date) }));
  const days = week(weeksBack);
  const avg = mean(days.map((d) => d.score));
  const older = days[0].date > oldest;
  const before = older ? mean(week(weeksBack + 1).map((d) => d.score)) : 0;
  const streak = calcCurrentStreak();
  const sel = days.find((d) => d.date === openDay) || days[6];
  const text = daySummary(state.tracker.history?.[sel.date]);
  const nav = (dir, label, on) => `<button type="button" class="btn btn-icon" data-action="dados-semana" data-dir="${dir}" aria-label="${label}" ${on ? '' : 'disabled'}>${icon(dir > 0 ? 'chevronLeft' : 'chevronRight', 16)}</button>`;
  return `
    <div class="between dd-top">
      <span><strong class="dd-big mono">${avg}%</strong> <span class="small muted">${weeksBack ? `de ${fmtShortDate(days[0].date)} a ${fmtShortDate(days[6].date)}` : 'nos últimos 7 dias'}</span>${before ? `<span class="tiny muted dd-prev">Semana anterior: ${before}%</span>` : ''}</span>
      <span class="row" style="gap:4px">${nav(1, 'Semana anterior', older)}${nav(-1, 'Semana seguinte', weeksBack > 0)}</span>
    </div>
    <div class="dd-bars" role="group" aria-label="Como foi cada dia">
      ${days.map((d) => `
        <button type="button" data-action="dados-dia" data-date="${d.date}" class="${d === sel ? 'on' : ''}" aria-pressed="${d === sel}" aria-label="${d.day}, ${fmtShortDate(d.date)}: ${d.score}%">
          <span><i style="height:${Math.max(3, d.score)}%"></i></span><b>${d.date === todayISO() ? 'Hoje' : d.day}</b>
        </button>`).join('')}
    </div>
    <div class="dd-day" aria-live="polite">
      <strong class="small">${sel.date === todayISO() ? 'Hoje' : `${sel.day}, ${fmtShortDate(sel.date)}`} · ${sel.score}%</strong>
      <span class="tiny muted">${text || 'Nada anotado'}</span>
    </div>
    ${streak > 1 && !weeksBack ? `<div class="tiny muted mt-2">${streak} dias seguidos de cuidado</div>` : ''}`;
}

/** O que não é do dia a dia: cursos, projetos e humor dos Cadernos, só quando existem. */
function renderMore() {
  const rows = [];
  const bar = (label, value, pct) => `
    <div class="col" style="gap:5px"><div class="between"><span class="small">${label}</span><span class="tiny mono muted">${value}</span></div><div class="prog"><i style="width:${pct}%"></i></div></div>`;
  const subjects = (state.courses || []).flatMap((c) => c.subjects || []);
  const total = subjects.reduce((n, x) => n + (Number(x.totalLessons) || 0), 0);
  const done = subjects.reduce((n, x) => n + Math.min(Number(x.totalLessons) || 0, Number(x.completedLessons) || 0), 0);
  if (total) rows.push(bar('Aulas', `${done} de ${total}`, Math.round((done / total) * 100)));
  const tasks = (state.projects || []).filter((p) => p.status === 'Ativo').flatMap((p) => (p.milestones || []).flatMap((m) => m.tasks || []));
  const ready = tasks.filter((t) => t.done).length;
  if (tasks.length) rows.push(bar('Etapas de projetos', `${ready} de ${tasks.length}`, Math.round((ready / tasks.length) * 100)));
  const hobby = (state.hobbies || []).reduce((n, h) => n + (Number(h.totalMinutes) || 0), 0);
  if (hobby) rows.push(`<div class="between"><span class="small">Tempo de hobbies</span><span class="tiny mono muted">${fmtMinutesHours(hobby)}</span></div>`);
  const from = isoDaysAgo(29);
  const moods = {};
  (state.diary || []).filter((e) => e.date >= from && e.mood).forEach((e) => { moods[e.mood] = (moods[e.mood] || 0) + 1; });
  const list = Object.entries(moods).sort((x, y) => y[1] - x[1]);
  if (list.length) rows.push(`<div class="between" style="gap:12px;align-items:flex-start"><span class="small">Humor nos Cadernos</span><span class="tiny muted" style="text-align:right">${list.map(([m, n]) => `${esc(m)} ${n}`).join(' · ')}</span></div>`);
  if (!rows.length) return '';
  return `<details class="vida-details" id="dados-mais"><summary><span class="label mb-0">Estudos e projetos</span></summary><div class="col mt-2 mb-3" style="gap:14px">${rows.join('')}</div></details>`;
}

export function renderDadosSection() {
  return `
    <section class="panel">
      ${renderVidaHeader('dados', { pencil: false })}
      ${renderHistory()}
    </section>
    ${renderWeeklyReviewCard()}
    <section class="panel">
      <details class="vida-details" id="dados-tabela">
        <summary><span class="label mb-0">Semana por hábito</span><span class="tiny muted">toque para corrigir</span></summary>
        <div class="mt-2 mb-3">${renderWeeklyTracker()}</div>
      </details>
      ${renderMore()}
    </section>`;
}

export const DADOS_ACTIONS = {
  'dados-dia': (el, render) => { openDay = el.dataset.date; playSfx('click'); render(); },
  'dados-semana': (el, render) => { weeksBack = Math.max(0, weeksBack + Number(el.dataset.dir)); openDay = ''; playSfx('click'); render(); }
};
export function renderBodyStreakWidget(kind = 'workout') {
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const checkDay = (dateIso) => {
    const h = state.tracker.history?.[dateIso] || {};
    if (kind === 'workout') return !!h.workout || (dateIso === todayISO() && state.tracker.workoutDoneDate === dateIso);
    if (kind === 'diet') {
      if (dateIso === todayISO()) {
        const meals = state.diet?.meals || [];
        const done = meals.filter(m => m.done).length;
        return done >= Math.min(3, meals.length || 3);
      }
      return (h.meals || 0) >= 3;
    }
    if (kind === 'mind') return !!h.mind || (h.routines || 0) >= 1;
    return calcDayScore(dateIso) >= 25;
  };

  let streak = 0;
  let offset = checkDay(todayISO()) ? 0 : 1;
  while (offset < 90 && checkDay(isoDaysAgo(offset))) {
    streak++;
    offset++;
  }

  return `
    <div class="body-streak-card" aria-label="Sequência dos últimos 7 dias">
      <div class="row" style="gap:6px;flex-shrink:0">
        <span class="tiny mono muted">Sequência</span>
        <strong class="tiny mono ${streak > 0 ? 'primary' : 'dim'}">${streak}d</strong>
      </div>
      <div class="body-streak-days">
        ${last7.map((d, idx) => {
          const on = checkDay(d);
          const isToday = idx === 6;
          return `
            <div class="body-streak-day" title="${fmtShortDate(d)}">
              <span class="body-streak-dot ${on ? 'on' : ''} ${isToday ? 'today' : ''}">${getWeekdayShort(d).slice(0, 1)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}
