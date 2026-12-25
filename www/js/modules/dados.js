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
  diffDaysFromToday,
  fmtShortDate,
  fmtMinutesHours
} from '../utils.js';
import { renderWeeklyReviewCard } from './revisao.js';
/* -------------------- HELPER: SCORE DE CONSISTÊNCIA DIÁRIO -------------------- */
export function calcDayScore(dateIso) {
  const h = state.tracker.history?.[dateIso];
  if (!h) return 0;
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
export function renderWeeklyTracker({ embedded = false } = {}) {
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const scores = last7.map(calcDayScore);
  const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / 7);
  const streak = calcCurrentStreak();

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
              <td class="primary bold">Score</td>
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

  if (embedded) return tableHtml;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="flex-wrap:wrap;gap:8px">
        <div class="sec-title">Hábitos</div>
        <div class="row" style="gap:6px">
          <span class="badge badge-cyan">${avgScore}%</span>
          <span class="badge">${streak}d</span>
        </div>
      </div>
      ${tableHtml}
    </section>
  `;
}
/* -------------------- RENDER: ESTATÍSTICAS COMPLETAS NO INÍCIO -------------------- */
export function renderStatisticsView() {
  const last14 = Array.from({ length: 14 }, (_, i) => isoDaysAgo(13 - i));
  const last30 = Array.from({ length: 30 }, (_, i) => isoDaysAgo(29 - i));
  const scores14 = last14.map(d => ({ date: d, day: getWeekdayShort(d), score: calcDayScore(d) }));
  const avg7 = Math.round(scores14.slice(-7).reduce((s, x) => s + x.score, 0) / 7);
  const avg30 = Math.round(last30.reduce((s, d) => s + calcDayScore(d), 0) / 30);
  const streak = calcCurrentStreak();

  const workouts30 = last30.filter(d => state.tracker.history?.[d]?.workout).length;
  const studyDays30 = last30.filter(d => state.tracker.history?.[d]?.study).length;
  const waterAvgL = (last7Sum(last30.slice(-7), h => (h.water || 0) * 0.5) / 7).toFixed(1);
  const sleepDays = last30.slice(-7).map(d => Number(state.tracker.history?.[d]?.sleep) || 0).filter(v => v > 0);
  const sleepAvgH = sleepDays.length ? (sleepDays.reduce((a, b) => a + b, 0) / sleepDays.length).toFixed(1) : '—';

  // Cursos & Hobbies
  let totalLessons = 0, doneLessons = 0, masteredSubs = 0;
  (state.courses || []).forEach(c => (c.subjects || []).forEach(s => {
    const t = Number(s.totalLessons) || 0;
    const d = Math.min(t, Number(s.completedLessons) || 0);
    totalLessons += t; doneLessons += d;
    if (t > 0 && d >= t) masteredSubs++;
  }));
  const hobbyMinTotal = (state.hobbies || []).reduce((s, h) => s + (Number(h.totalMinutes) || 0), 0);

  // Cadernos & Humor (30 dias)
  const moodCounts = { Inspirado: 0, Bem: 0, Neutro: 0, Cansado: 0, Ansioso: 0 };
  const moodColors = { Inspirado: 'var(--primary)', Bem: '#58d68d', Neutro: 'var(--muted)', Cansado: 'var(--warn)', Ansioso: 'var(--danger)' };
  const diary30 = (state.diary || []).filter(e => last30.includes(e.date));
  diary30.forEach(e => { if (moodCounts[e.mood] !== undefined) moodCounts[e.mood]++; });
  const maxMood = Math.max(1, ...Object.values(moodCounts));

  // Projetos & Manutenção
  const activeProjects = (state.projects || []).filter(p => p.status === 'Ativo');
  let pTasksTotal = 0, pTasksDone = 0;
  activeProjects.forEach(p => (p.milestones || []).forEach(m => (m.tasks || []).forEach(t => {
    pTasksTotal++; if (t.done) pTasksDone++;
  })));
  const pPct = pTasksTotal ? Math.round((pTasksDone / pTasksTotal) * 100) : 0;
  const today = todayISO();
  const maintOk = (state.radar || []).filter(r => {
    const last = r.history?.length ? r.history[r.history.length - 1] : null;
    return last === today || diffDaysFromToday(last) < r.intervalDays;
  }).length;
  const maintTotal = (state.radar || []).length;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div class="sec-title">Dados</div>
        <span class="badge badge-cyan">🔥 ${streak} ${streak === 1 ? 'dia' : 'dias'}</span>
      </div>

      <div class="grid-4 mb-3">
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">MÉDIA 7D</span>
          <strong class="mono primary" style="font-size:22px">${avg7}%</strong>
          <span class="tiny dim">30d: ${avg30}%</span>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">TREINOS (30D)</span>
          <strong class="mono" style="font-size:22px">${workouts30}</strong>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">ESTUDOS (30D)</span>
          <strong class="mono" style="font-size:22px">${studyDays30}</strong>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">SONO (7D)</span>
          <strong class="mono primary" style="font-size:22px">${sleepAvgH === '—' ? '—' : `${sleepAvgH}h`}</strong>
          <span class="tiny dim">água: ${waterAvgL}L</span>
        </div>
      </div>

      <!-- GRÁFICO DE BARRAS DOS ÚLTIMOS 14 DIAS -->
      <div class="card col" style="gap:10px">
        <span class="tiny mono bold muted">CONSISTÊNCIA (14 DIAS)</span>
        <div class="stat-bars">
          ${scores14.map((item, idx) => `
            <div class="stat-bar-col" title="${fmtShortDate(item.date)} (${item.day}): ${item.score}%">
              <div class="stat-bar-track">
                <div class="stat-bar-fill ${item.score >= 70 ? 'hi' : (item.score >= 35 ? 'mid' : '')}" style="height:${Math.max(4, item.score)}%"></div>
              </div>
              <span class="tiny mono ${idx === 13 ? 'primary bold' : 'dim'}" style="font-size:9px">${item.day.slice(0, 1)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="sec-title mb-2">Estudos, Hobbies & Projetos</div>
        <div class="col" style="gap:8px">
          <div class="card col" style="gap:5px">
            <div class="between">
              <span class="small bold">Cursos & Aulas</span>
              <span class="tiny mono primary">${doneLessons}/${totalLessons}</span>
            </div>
            <div class="prog"><i style="width:${totalLessons ? Math.round((doneLessons / totalLessons) * 100) : 0}%"></i></div>
            <span class="tiny dim">${masteredSubs} dominadas · ${fmtMinutesHours(hobbyMinTotal)} hobbies</span>
          </div>

          <div class="card col" style="gap:5px">
            <div class="between">
              <span class="small bold">Projetos (${activeProjects.length})</span>
              <span class="tiny mono primary">${pPct}%</span>
            </div>
            <div class="prog"><i style="width:${pPct}%"></i></div>
            <span class="tiny dim">${pTasksDone}/${pTasksTotal} etapas</span>
          </div>

          <div class="card between">
            <div class="small bold">Manutenção</div>
            <span class="badge ${maintOk === maintTotal ? 'badge-emerald' : 'badge-amber'}">${maintOk}/${maintTotal}</span>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="sec-title mb-2">Humor (${diary30.length})</div>
        <div class="col" style="gap:8px">
          ${Object.entries(moodCounts).map(([mood, count]) => `
            <div class="col" style="gap:3px">
              <div class="between tiny">
                <span>${mood}</span>
                <span class="mono muted">${count}</span>
              </div>
              <div class="prog" style="height:6px;border-radius:3px">
                <i style="width:${Math.round((count / maxMood) * 100)}%;background:${moodColors[mood]}"></i>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `;
}
export function last7Sum(dates, fn) {
  return dates.reduce((acc, d) => acc + fn(state.tracker.history?.[d] || {}), 0);
}
export function renderDadosSection() {
  return renderWeeklyReviewCard() + renderStatisticsView() + renderWeeklyTracker();
}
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
              <span class="body-streak-dot ${on ? 'on' : ''} ${isToday ? 'today' : ''}">${on ? '✓' : ''}</span>
              <span class="body-streak-lbl">${getWeekdayShort(d).slice(0, 1)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}
