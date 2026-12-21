import { state, saveState, persistRawState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  todayISO,
  todayDayPT,
  isoDaysAgo,
  diffDaysFromToday,
  fmtShortDate,
  fmtDurationShort,
  fmtMinutesHours,
  toast,
  parseLinesToSub,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { playSfx } from '../services/sound.js';
import { applyTaskSync, syncLabel } from '../services/sync.js';
import { icon } from '../icons.js';
import {
  LOC_META,
  isTaskActiveToday,
  resolveItemRoutineAssignment,
  getTodayDynamicItems,
  getRoutedItemsForRoutine
} from '../services/sessionBuilders.js';

/* -------------------- HELPER: SCORE DE CONSISTÊNCIA DIÁRIO -------------------- */
function calcDayScore(dateIso) {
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

function calcCurrentStreak() {
  let streak = 0;
  let offset = calcDayScore(todayISO()) >= 25 ? 0 : 1;
  while (offset < 90 && calcDayScore(isoDaysAgo(offset)) >= 25) {
    streak++;
    offset++;
  }
  return streak;
}

/* -------------------- PAINEL ANTI-TDAH: APENAS ITENS FORA DA ROTINA -------------------- */
function renderOutOfRoutineRadar(today) {
  const dayKey = todayDayPT();
  const allDynamic = getTodayDynamicItems(dayKey, today);

  // Só mostra no topo o que está FORA de qualquer rotina hoje!
  const unroutedPending = allDynamic.filter(it => !it.assignment.routineId && !it.done);

  // Evita poluir com todas as 4 refeições de uma vez — mostra só a próxima refeição não encaixada
  let mealShown = false;
  const filteredPending = unroutedPending.filter(it => {
    if (it.kind === 'meal') {
      if (mealShown) return false;
      mealShown = true;
    }
    return true;
  });

  // Próximas ações de projetos ativos
  const nextProjectActions = [];
  (state.projects || []).filter(p => p.status === 'Ativo').forEach(p => {
    for (const ms of (p.milestones || [])) {
      const pending = (ms.tasks || []).find(t => !t.done);
      if (pending) {
        nextProjectActions.push({ pid: p.id, mid: ms.id, projectName: p.name, task: pending });
        break;
      }
    }
  });

  const routedCount = allDynamic.filter(it => !!it.assignment.routineId).length;
  const totalItems = filteredPending.length + nextProjectActions.slice(0, 2).length;

  if (!totalItems) {
    return `
      <div class="card done-card between mb-3" style="padding:10px 14px">
        <div>
          <span class="small primary bold">Tudo organizado!</span>
          <span class="tiny muted" style="margin-left:6px">${routedCount ? `${routedCount} itens já estão encaixados nas suas rotinas.` : 'Sem pendências fora da rotina agora.'}</span>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="routine-routing-hub">Gerenciar encaixes</button>
      </div>
    `;
  }

  return `
    <section class="panel" style="padding:14px 16px">
      <div class="between mb-2">
        <div>
          <div class="sec-kicker">Avisos fora da rotina · ${dayKey}${routedCount ? ` · ${routedCount} já nas rotinas` : ''}</div>
          <div class="sec-title">Fora da Rotina Hoje</div>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs btn-ghost" data-action="routine-routing-hub" title="Definir o que vai em qual rotina">Encaixar ⇄</button>
          <span class="badge badge-cyan">${totalItems}</span>
        </div>
      </div>

      <div class="focus-feed">
        ${filteredPending.map(it => {
          const isSessionBtn = it.kind === 'workout' || it.kind === 'study';
          const actionAttrs = it.kind === 'med'
            ? `data-action="med-toggle" data-gid="${esc(it.gid)}" data-id="${esc(it.refId)}"`
            : it.kind === 'maint'
              ? `data-action="radar-toggle" data-id="${esc(it.refId)}"`
              : it.kind === 'meal'
                ? `data-action="meal-toggle" data-id="${esc(it.refId)}"`
                : it.kind === 'hobby'
                  ? `data-action="hobby-log-min" data-id="${esc(it.refId)}" data-min="15"`
                  : `data-action="${it.action}"`;

          return `
            <div class="focus-chip-wrap ${it.warn ? 'warn' : ''}">
              <button type="button" class="focus-chip-main" ${actionAttrs} data-animate-check="${isSessionBtn ? '0' : '1'}">
                ${isSessionBtn ? icon('play', 12) : `<span class="chk" style="width:16px;height:16px" aria-hidden="true"></span>`}
                <span class="tiny mono ${it.warn ? 'amber' : 'primary'}">${esc(it.tag)}</span>
                <span class="small flex-1">${esc(it.title)}</span>
                ${it.actionLabel ? `<span class="tiny primary">${esc(it.actionLabel)}</span>` : (it.meta ? `<span class="tiny dim mono">${esc(it.meta)}</span>` : '')}
              </button>
              <button
                type="button"
                class="btn btn-icon focus-route-btn"
                data-action="route-item-open"
                data-key="${esc(it.itemKey)}"
                data-label="${esc(it.tag + ': ' + it.title)}"
                title="Colocar este item dentro de uma rotina"
                aria-label="Colocar na rotina"
              >↳</button>
            </div>
          `;
        }).join('')}

        ${nextProjectActions.slice(0, 2).map(pa => `
          <div class="focus-chip-wrap">
            <button type="button" class="focus-chip-main" data-action="ptask-toggle" data-pid="${esc(pa.pid)}" data-mid="${esc(pa.mid)}" data-tid="${esc(pa.task.id)}" data-animate-check="1">
              <span class="chk" style="width:16px;height:16px" aria-hidden="true"></span>
              <span class="tiny mono muted">${esc(pa.projectName)}</span>
              <span class="small flex-1">${esc(pa.task.text)}</span>
            </button>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: RESUMO COMPACTO (HOJE) -------------------- */
function renderTodayStrip(today) {
  const waterBlocks = Math.max(0, Math.min(6, Number(state.tracker.waterBlocks) || 0));
  const doneRoutines = state.routines.filter(r => r.completedDate === today).length;
  const totalRoutines = state.routines.length;
  const workoutDone = state.tracker.workoutDoneDate === today;
  const scoreToday = calcDayScore(today);
  const streak = calcCurrentStreak();
  const userName = String(state.profile?.name || '').trim();
  const focus = String(state.profile?.focus || '').trim();

  const greetingBar = (userName || focus || state.profile?.avatarUrl) ? `
    <div class="between mb-3">
      <div class="row">
        ${state.profile?.avatarUrl
          ? `<img src="${esc(state.profile.avatarUrl)}" alt="" class="user-avatar-sm">`
          : (userName ? `<span class="user-avatar-initials">${esc(userName.slice(0, 2).toUpperCase())}</span>` : '')
        }
        <div>
          ${userName ? `<div class="small bold">Olá, ${esc(userName)}</div>` : ''}
          ${focus ? `<div class="tiny muted">Foco atual: ${esc(focus)}</div>` : ''}
        </div>
      </div>
      <div class="row" style="gap:6px">
        ${streak > 0 ? `<span class="badge badge-cyan">🔥 ${streak} ${streak === 1 ? 'dia' : 'dias'}</span>` : ''}
        <button type="button" class="btn btn-xs btn-ghost" data-action="routine-sub" data-sub="stats">${scoreToday}% hoje ↗</button>
      </div>
    </div>
  ` : '';

  return `
    ${greetingBar}
    <div class="kpi-strip">
      <div class="kpi-cell">
        <span class="kpi-label">Água</span>
        <span class="kpi-val ${waterBlocks >= 6 ? 'primary' : ''}">${(waterBlocks * 0.5).toFixed(1)}L / 3L</span>
        <div class="prog"><i style="width:${Math.round((waterBlocks / 6) * 100)}%"></i></div>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Rotinas</span>
        <span class="kpi-val ${totalRoutines && doneRoutines >= totalRoutines ? 'primary' : ''}">${doneRoutines} / ${totalRoutines}</span>
        <div class="prog"><i style="width:${totalRoutines ? Math.round((doneRoutines / totalRoutines) * 100) : 0}%"></i></div>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Treino</span>
        <span class="kpi-val ${workoutDone ? 'primary' : 'muted'}">${workoutDone ? 'Feito ✓' : 'Pendente'}</span>
        <div class="prog"><i style="width:${workoutDone ? 100 : 0}%"></i></div>
      </div>
    </div>
  `;
}

/* -------------------- RENDER: TRACKER SEMANAL APRIMORADO -------------------- */
function getWeekdayShort(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()] || '';
}

function renderTrackerRow(label, last7, getCell) {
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

function renderWeeklyTracker() {
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const scores = last7.map(calcDayScore);
  const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / 7);
  const streak = calcCurrentStreak();

  return `
    <section class="panel">
      <div class="between mb-3" style="flex-wrap:wrap;gap:8px">
        <div>
          <div class="sec-kicker">Consistência · Últimos 7 dias</div>
          <div class="sec-title">Tracker da Última Semana</div>
          <div class="sec-sub">Toque em qualquer célula para ajustar manualmente.</div>
        </div>
        <div class="row" style="gap:6px">
          <span class="badge badge-cyan">Média: ${avgScore}%</span>
          <span class="badge">🔥 ${streak}d seguidos</span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="routine-sub" data-sub="stats">Ver Estatísticas →</button>
        </div>
      </div>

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
    </section>
  `;
}

/* -------------------- RENDER: ESTATÍSTICAS COMPLETAS NO INÍCIO -------------------- */
function renderStatisticsView() {
  const last14 = Array.from({ length: 14 }, (_, i) => isoDaysAgo(13 - i));
  const last30 = Array.from({ length: 30 }, (_, i) => isoDaysAgo(29 - i));
  const scores14 = last14.map(d => ({ date: d, day: getWeekdayShort(d), score: calcDayScore(d) }));
  const avg7 = Math.round(scores14.slice(-7).reduce((s, x) => s + x.score, 0) / 7);
  const avg30 = Math.round(last30.reduce((s, d) => s + calcDayScore(d), 0) / 30);
  const streak = calcCurrentStreak();

  const workouts30 = last30.filter(d => state.tracker.history?.[d]?.workout).length;
  const studyDays30 = last30.filter(d => state.tracker.history?.[d]?.study).length;
  const waterAvgL = (last7Sum(last30.slice(-7), h => (h.water || 0) * 0.5) / 7).toFixed(1);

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
        <div>
          <div class="sec-kicker">Pulso Geral · Últimos 30 dias</div>
          <div class="sec-title">Suas Estatísticas</div>
          <div class="sec-sub">Visão clara de constância sem culpa — progresso real ao longo dos dias.</div>
        </div>
        <span class="badge badge-cyan">🔥 ${streak} ${streak === 1 ? 'dia ativo' : 'dias ativos'}</span>
      </div>

      <div class="grid-4 mb-3">
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">MÉDIA 7 DIAS</span>
          <strong class="mono primary" style="font-size:22px">${avg7}%</strong>
          <span class="tiny dim">30 dias: ${avg30}%</span>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">TREINOS (30D)</span>
          <strong class="mono" style="font-size:22px">${workouts30}</strong>
          <span class="tiny dim">dias treinados</span>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">ESTUDOS (30D)</span>
          <strong class="mono" style="font-size:22px">${studyDays30}</strong>
          <span class="tiny dim">dias de foco</span>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">ÁGUA (7D)</span>
          <strong class="mono primary" style="font-size:22px">${waterAvgL}L</strong>
          <span class="tiny dim">média por dia</span>
        </div>
      </div>

      <!-- GRÁFICO DE BARRAS DOS ÚLTIMOS 14 DIAS -->
      <div class="card col" style="gap:10px">
        <div class="between">
          <span class="tiny mono bold muted">CONSISTÊNCIA DIÁRIA (ÚLTIMOS 14 DIAS)</span>
          <span class="tiny dim mono">Meta ideal ≥ 70%</span>
        </div>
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
        <div class="sec-kicker">Evolução</div>
        <div class="sec-title mb-2">Estudos, Hobbies & Projetos</div>
        <div class="col" style="gap:8px">
          <div class="card col" style="gap:5px">
            <div class="between">
              <span class="small bold">Cursos & Aulas</span>
              <span class="tiny mono primary">${doneLessons}/${totalLessons} aulas</span>
            </div>
            <div class="prog"><i style="width:${totalLessons ? Math.round((doneLessons / totalLessons) * 100) : 0}%"></i></div>
            <span class="tiny dim">${masteredSubs} matérias dominadas · Hobbies: ${fmtMinutesHours(hobbyMinTotal)} acumulados</span>
          </div>

          <div class="card col" style="gap:5px">
            <div class="between">
              <span class="small bold">Projetos Ativos (${activeProjects.length})</span>
              <span class="tiny mono primary">${pPct}%</span>
            </div>
            <div class="prog"><i style="width:${pPct}%"></i></div>
            <span class="tiny dim">${pTasksDone}/${pTasksTotal} etapas feitas · ${(state.inbox || []).filter(i => !i.done).length} itens no Inbox</span>
          </div>

          <div class="card between">
            <div>
              <div class="small bold">Manutenção em Dia</div>
              <div class="tiny dim">Casa, Pets, Beleza e cuidados periódicos</div>
            </div>
            <span class="badge ${maintOk === maintTotal ? 'badge-emerald' : 'badge-amber'}">${maintOk}/${maintTotal}</span>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="sec-kicker">Cadernos & Emoções (30 dias)</div>
        <div class="sec-title mb-2">Distribuição de Humor (${diary30.length} notas)</div>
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

function last7Sum(dates, fn) {
  return dates.reduce((acc, d) => acc + fn(state.tracker.history?.[d] || {}), 0);
}

/* -------------------- RENDER: ROTINAS DINÂMICAS & ITENS ENCAIXADOS -------------------- */
function renderTaskCard(routineId, task) {
  const expanded = !!state.ui.expandedTasks[task.id];
  const syncText = syncLabel(task);
  const preTasks = task.preTasks || [];
  const subTasks = task.subTasks || [];
  const childCount = preTasks.length + subTasks.length;
  const durLabel = fmtDurationShort(task.durationSec);
  const isSubroutine = task.syncType === 'subroutine' && task.syncTargetId;
  const nestedRoutine = isSubroutine ? state.routines.find(r => r.id === task.syncTargetId) : null;

  const subRow = (item, kind, isPre = false) => `
    <button
      type="button"
      class="sub-row"
      data-action="subtask-toggle"
      data-rid="${esc(routineId)}"
      data-tid="${esc(task.id)}"
      data-kind="${kind}"
      data-sid="${esc(item.id)}"
    >
      <span class="chk ${item.done ? 'on' : ''}" style="width:14px;height:14px;font-size:9px" aria-hidden="true">${item.done ? '✓' : ''}</span>
      ${isPre ? '<span class="amber tiny mono">pré</span>' : ''}
      <span class="${item.done ? 'strike' : ''}">${esc(item.text)}</span>
    </button>
  `;

  const metaParts = [];
  if (durLabel) metaParts.push(`<span>${durLabel}</span>`);
  if (task.essential) metaParts.push('<span class="primary">Lite</span>');
  if (task.onlyDate) metaParts.push('<span class="amber">Só hoje</span>');
  else if (Array.isArray(task.days) && task.days.length) metaParts.push(`<span class="primary">${esc(task.days.join('/'))}</span>`);
  if (syncText) metaParts.push(`<span class="${isSubroutine ? 'primary' : 'muted'}">${esc(syncText)}</span>`);

  return `
    <div class="task-item ${task.done ? 'done' : ''}">
      <div class="between" style="align-items:flex-start">
        <div class="row flex-1" style="align-items:flex-start;gap:9px">
          <button
            type="button"
            class="chk ${task.done ? 'on' : ''}"
            style="margin-top:2px"
            data-action="task-toggle"
            data-rid="${esc(routineId)}"
            data-tid="${esc(task.id)}"
            aria-label="Marcar ${esc(task.title)}"
            aria-pressed="${task.done}"
          >${task.done ? '✓' : ''}</button>

          <div class="flex-1">
            <div class="small bold ${task.done ? 'strike' : ''}">${esc(task.title)}</div>
            ${(metaParts.length || childCount > 0 || nestedRoutine) ? `
              <div class="task-meta">
                ${metaParts.join('')}
                ${nestedRoutine ? `
                  <button type="button" class="btn btn-xs btn-cyan" style="padding:1px 6px" data-action="routine-select" data-id="${esc(nestedRoutine.id)}">Abrir sub-rotina →</button>
                ` : ''}
                ${childCount > 0 ? `
                  <button type="button" class="btn btn-xs btn-ghost" style="padding:1px 6px" data-action="task-expand" data-tid="${esc(task.id)}">
                    ${expanded ? 'Ocultar' : `Passos (${childCount})`}
                  </button>
                ` : ''}
              </div>
            ` : ''}
          </div>
        </div>

        <div class="row" style="gap:2px">
          <button type="button" class="btn btn-icon" data-action="task-move" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" data-dir="-1" aria-label="Subir">↑</button>
          <button type="button" class="btn btn-icon" data-action="task-move" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" data-dir="1" aria-label="Descer">↓</button>
          <button type="button" class="btn btn-icon" data-action="task-edit" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" aria-label="Editar">${icon('edit', 13)}</button>
          <button type="button" class="btn btn-icon danger" data-action="task-del" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" aria-label="Excluir">${icon('trash', 13)}</button>
        </div>
      </div>

      ${expanded ? `
        <div class="sub-list">
          ${preTasks.map(item => subRow(item, 'preTasks', true)).join('')}
          ${subTasks.map(item => subRow(item, 'subTasks', false)).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderRoutedDynamicCard(it) {
  const isSessionBtn = it.kind === 'workout' || it.kind === 'study';
  const actionAttrs = it.kind === 'med'
    ? `data-action="med-toggle" data-gid="${esc(it.gid)}" data-id="${esc(it.refId)}"`
    : it.kind === 'maint'
      ? `data-action="radar-toggle" data-id="${esc(it.refId)}"`
      : it.kind === 'meal'
        ? `data-action="meal-toggle" data-id="${esc(it.refId)}"`
        : it.kind === 'hobby'
          ? `data-action="hobby-log-min" data-id="${esc(it.refId)}" data-min="15"`
          : `data-action="${it.action}"`;

  return `
    <div class="task-item routed-item ${it.done ? 'done' : ''}">
      <div class="between" style="align-items:center">
        <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:9px" ${actionAttrs}>
          ${isSessionBtn
            ? `<span class="chk ${it.done ? 'on' : ''}" aria-hidden="true">${it.done ? '✓' : '▶'}</span>`
            : `<span class="chk ${it.done ? 'on' : ''}" aria-hidden="true">${it.done ? '✓' : ''}</span>`
          }
          <div class="flex-1">
            <div class="small bold ${it.done ? 'strike' : ''}">${esc(it.title)}</div>
            <div class="task-meta">
              <span class="primary">${esc(it.tag)}</span>
              <span>Encaixado: ${esc(it.assignment.scopeLabel)}</span>
              ${it.meta ? `<span>${esc(it.meta)}</span>` : ''}
            </div>
          </div>
        </button>
        <button
          type="button"
          class="btn btn-xs btn-ghost"
          data-action="route-item-open"
          data-key="${esc(it.itemKey)}"
          data-label="${esc(it.tag + ': ' + it.title)}"
          title="Mudar rotina ou frequência"
        >Mover ⇄</button>
      </div>
    </div>
  `;
}

function renderRoutinesSection(today) {
  const dayKey = todayDayPT();
  const activeRoutine = state.routines.find(r => r.id === state.ui.activeRoutineId) || state.routines[0];
  const isDone = activeRoutine && activeRoutine.completedDate === today;

  const activeTodayTasks = activeRoutine
    ? activeRoutine.tasks.filter(t => isTaskActiveToday(t, dayKey, today))
    : [];
  const visibleTasks = state.ui.lowBattery
    ? activeTodayTasks.filter(task => task.essential)
    : activeTodayTasks;
  const routedItems = activeRoutine ? getRoutedItemsForRoutine(activeRoutine.id, dayKey, today) : [];

  const totalShown = visibleTasks.length + routedItems.length;
  const doneShown = visibleTasks.filter(t => t.done).length + routedItems.filter(r => r.done).length;
  const pct = totalShown ? Math.round((doneShown / totalShown) * 100) : 0;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Execução guiada · ${dayKey} · ${doneShown}/${totalShown} concluídos</div>
          <div class="sec-title">Rotinas</div>
        </div>
        <div class="row-wrap">
          <button
            type="button"
            class="btn btn-xs ${state.ui.lowBattery ? 'btn-amber' : 'btn-ghost'}"
            data-action="toggle-low-battery"
            aria-pressed="${state.ui.lowBattery}"
            title="Mostra apenas as tarefas essenciais para dias de baixa energia"
          >Modo Lite: ${state.ui.lowBattery ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="routine-add">+ Rotina</button>
        </div>
      </div>

      <div class="row-wrap mb-3">
        ${state.routines.map(routine => {
          const rCount = getRoutedItemsForRoutine(routine.id, dayKey, today).length;
          return `
            <button
              type="button"
              class="routine-pill ${activeRoutine && routine.id === activeRoutine.id ? 'active' : ''} ${routine.completedDate === today ? 'completed' : ''}"
              data-action="routine-select"
              data-id="${esc(routine.id)}"
            >
              <span>${routine.completedDate === today ? '✓' : '·'}</span>
              <span>${esc(routine.name)}</span>
              ${rCount ? `<span class="tiny primary">+${rCount}</span>` : ''}
              ${routine.reminderTime ? `<span class="tiny dim">${esc(routine.reminderTime)}</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      ${activeRoutine ? `
        <div class="between mb-2" style="padding-bottom:10px;border-bottom:1px solid var(--border-soft)">
          <div class="row-wrap">
            <strong class="small" style="font-size:15px">${esc(activeRoutine.name)}</strong>
            ${activeRoutine.reminderTime ? `<span class="badge">${icon('bell', 11)} ${esc(activeRoutine.reminderTime)}</span>` : ''}
            ${isDone ? `<span class="badge badge-emerald">Concluída</span>` : `<span class="tiny mono dim">${pct}%</span>`}
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-sm btn-primary" data-action="session-start-routine" data-id="${esc(activeRoutine.id)}">${icon('play', 12)} Iniciar</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="routine-toggle-complete" data-id="${esc(activeRoutine.id)}">
              ${isDone ? 'Desmarcar' : 'Concluir'}
            </button>
            <button type="button" class="btn btn-icon" data-action="routine-edit" data-id="${esc(activeRoutine.id)}" aria-label="Editar rotina">${icon('edit', 13)}</button>
            <button type="button" class="btn btn-icon danger" data-action="routine-del" data-id="${esc(activeRoutine.id)}" aria-label="Excluir rotina">${icon('trash', 13)}</button>
          </div>
        </div>

        <div class="prog mb-3"><i style="width:${pct}%"></i></div>

        <div class="col">
          ${visibleTasks.map(task => renderTaskCard(activeRoutine.id, task)).join('')}
          ${routedItems.map(it => renderRoutedDynamicCard(it)).join('')}
          ${!totalShown ? `<p class="small muted">Nenhuma tarefa exibida neste filtro hoje.</p>` : ''}
          <div class="row-wrap mt-1">
            <button type="button" class="btn btn-xs btn-primary" data-action="task-add" data-rid="${esc(activeRoutine.id)}">+ Tarefa</button>
            <button type="button" class="btn btn-xs btn-cyan" data-action="task-add-subroutine" data-rid="${esc(activeRoutine.id)}">${icon('layers', 12)} Inserir Sessão / Sub-rotina</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="routine-routing-hub">Encaixar Itens do Dia ⇄</button>
          </div>
        </div>
      ` : `<p class="small muted">Crie sua primeira rotina para começar.</p>`}
    </section>
  `;
}

function renderUnifiedWeeklySchedule() {
  const todayDay = todayDayPT();
  const workoutSched = state.workout?.weekSchedule || {};
  const studySched = state.studyWeekSchedule || {};
  const courses = state.courses || [];
  const combos = state.diet?.combos || [];
  const hobbies = state.hobbies || [];

  const resolveWorkoutText = (day) => {
    const entry = workoutSched[day];
    if (!entry || !entry.loc || entry.loc === 'off') return { text: 'Descanso', active: false };
    const splits = state.workout?.locations?.[entry.loc]?.splits || [];
    const sp = splits.find(s => s.id === entry.splitId) || splits[0];
    if (!sp) return { text: 'Descanso', active: false };
    return { text: `${LOC_META[entry.loc].short} · ${sp.name.split('—')[0].trim()}`, active: true };
  };

  const resolveStudyText = (day) => {
    const entry = studySched[day];
    if (entry?.courseId === 'off' || entry?.mode === 'off') return { text: 'Livre', active: false };
    const crs = courses.find(c => c.id === entry?.courseId) || courses[0];
    return crs ? { text: crs.name, active: true } : { text: 'Foco livre', active: false };
  };

  const resolveDietText = (day) => {
    const plan = state.diet?.weekPlan?.[day] || {};
    const count = ['cafe', 'almoco', 'lanche', 'jantar'].filter(k => plan[k]).length;
    const lunch = plan.almoco ? combos.find(c => c.id === plan.almoco) : null;
    if (!count) return { text: 'Livre', active: false };
    return {
      text: lunch ? `${count}/4 · ${lunch.name.split('+')[0].trim()}` : `${count}/4 refeições`,
      active: true
    };
  };

  const flexibleHobbies = hobbies.filter(hb => hb.scheduleMode !== 'fixed');

  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Visão Geral · Clique em qualquer bloco para configurar na aba</div>
          <div class="sec-title">Resumo da Semana (Seg–Dom)</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="04" data-mod="workout" data-sub="agenda">Treino ↗</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="03" data-mod="studies" data-sub="agenda">Estudos ↗</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="02" data-mod="diet" data-sub="week">Dieta ↗</button>
        </div>
      </div>

      <div class="grid-7">
        ${DAYS_PT.map(day => {
          const w = resolveWorkoutText(day);
          const s = resolveStudyText(day);
          const d = resolveDietText(day);
          const fixedHbs = hobbies.filter(hb => hb.scheduleMode === 'fixed' && Array.isArray(hb.scheduleDays) && hb.scheduleDays.includes(day));
          const isToday = day === todayDay;

          return `
            <div class="day-col" style="${isToday ? 'border-color:var(--primary)' : ''}">
              <h4>${day}${isToday ? ' · Hoje' : ''}</h4>

              <button type="button" class="sub-row" style="padding:5px 6px;flex-direction:column;align-items:flex-start;gap:2px" data-action="goto-tab-sub" data-tab="04" data-mod="workout" data-sub="agenda" title="Configurar semana de Treino">
                <span class="slot-lbl" style="margin:0">Treino</span>
                <span class="tiny ${w.active ? 'primary bold' : 'dim'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(w.text)}</span>
              </button>

              <button type="button" class="sub-row" style="padding:5px 6px;flex-direction:column;align-items:flex-start;gap:2px" data-action="goto-tab-sub" data-tab="03" data-mod="studies" data-sub="agenda" title="Configurar semana de Estudos">
                <span class="slot-lbl" style="margin:0">Estudos</span>
                <span class="tiny ${s.active ? 'bold' : 'dim'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(s.text)}</span>
                ${fixedHbs.length ? `<span class="tiny primary" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">+ ${esc(fixedHbs.map(h => h.name).join(', '))}</span>` : ''}
              </button>

              <button type="button" class="sub-row" style="padding:5px 6px;flex-direction:column;align-items:flex-start;gap:2px" data-action="goto-tab-sub" data-tab="02" data-mod="diet" data-sub="week" title="Configurar semana de Dieta">
                <span class="slot-lbl" style="margin:0">Dieta</span>
                <span class="tiny ${d.active ? '' : 'dim'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(d.text)}</span>
              </button>
            </div>
          `;
        }).join('')}
      </div>

      ${flexibleHobbies.length ? `
        <div class="between mt-3" style="padding-top:10px;border-top:1px solid var(--border-soft);flex-wrap:wrap;gap:6px">
          <span class="tiny mono muted">SEM DIA FIXO (FLEXÍVEL NA SEMANA):</span>
          <div class="row-wrap">
            ${flexibleHobbies.map(hb => `
              <button type="button" class="badge" style="cursor:pointer" data-action="goto-tab-sub" data-tab="03" data-mod="studies" data-sub="acervo">
                ${esc(hb.name)} · ${hb.weeklyGoal || 1}×/sem
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

export function renderTrackerAndRoutines(view = 'hoje') {
  const today = todayISO();
  if (view === 'semana') {
    return renderUnifiedWeeklySchedule() + renderWeeklyTracker();
  }
  if (view === 'stats') {
    return renderStatisticsView();
  }
  return renderTodayStrip(today) + renderOutOfRoutineRadar(today) + renderRoutinesSection(today);
}

/* -------------------- MODAL: ENCAIXAR ITEM EM ROTINA (SEMPRE / DIAS / SÓ HOJE) -------------------- */
function openRouteItemModal(itemKey, label, render) {
  const today = todayISO();
  const todayDay = todayDayPT();
  const current = resolveItemRoutineAssignment(itemKey, todayDay, today);
  const routines = state.routines || [];
  const rules = (state.routineRouting?.rules || []).filter(r => r.itemKey === itemKey);

  openModal(
    `Encaixar na Rotina — ${label}`,
    `
      <div class="col">
        <p class="tiny muted">Ao encaixar um item em uma rotina, ele sai dos avisos do topo e entra automaticamente na rotina escolhida (e no modo sessão!).</p>

        <div class="field mb-0">
          <label class="label">Em qual rotina executar?</label>
          <select class="select" id="rt-pick-routine">
            <option value="none">— Fora da rotina (mostrar aviso no topo) —</option>
            ${routines.map(r => `<option value="${esc(r.id)}" ${current.routineId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
          </select>
        </div>

        <div class="field mb-0">
          <label class="label">Quando aplicar esta regra?</label>
          <select class="select" id="rt-pick-scope">
            <option value="today">Somente hoje (${fmtShortDate(today)} · ${todayDay})</option>
            <option value="always" ${current.source === 'always' ? 'selected' : ''}>Sempre nessa rotina (todos os dias)</option>
            <option value="weekday" ${current.source === 'weekday' ? 'selected' : ''}>Em dias específicos da semana</option>
          </select>
        </div>

        <div id="rt-days-wrap" class="${current.source === 'weekday' ? 'col' : 'hidden'}" style="gap:6px">
          <label class="label mb-0">Escolha os dias da semana</label>
          <div class="row-wrap">
            ${DAYS_PT.map(d => `
              <label class="btn btn-xs btn-ghost" style="cursor:pointer;gap:5px">
                <input type="checkbox" class="rt-day-chk" value="${d}" ${d === todayDay ? 'checked' : ''}>
                ${d}
              </label>
            `).join('')}
          </div>
        </div>

        ${rules.length ? `
          <div class="card col mt-2" style="gap:5px">
            <div class="tiny mono muted bold">REGRAS SALVAS PARA ESTE ITEM</div>
            ${rules.map(rule => {
              const rName = routines.find(r => r.id === rule.routineId)?.name || 'Rotina';
              return `
                <div class="between tiny">
                  <span><strong>${esc(rName)}</strong> · ${rule.mode === 'always' ? 'Sempre' : rule.days.join(', ')}</span>
                  <button type="button" class="btn btn-xs btn-rose" data-del-rule="${esc(rule.id)}">Remover</button>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="rt-save-btn">Aplicar</button>
    `
  );

  const scopeSel = document.getElementById('rt-pick-scope');
  const daysWrap = document.getElementById('rt-days-wrap');
  if (scopeSel && daysWrap) {
    scopeSel.onchange = () => {
      daysWrap.classList.toggle('hidden', scopeSel.value !== 'weekday');
      daysWrap.classList.toggle('col', scopeSel.value === 'weekday');
    };
  }

  document.querySelectorAll('[data-del-rule]').forEach(btn => {
    btn.onclick = () => {
      state.routineRouting.rules = (state.routineRouting.rules || []).filter(r => r.id !== btn.dataset.delRule);
      saveState();
      render();
      openRouteItemModal(itemKey, label, render);
    };
  });

  document.getElementById('rt-save-btn').onclick = () => {
    const routineId = document.getElementById('rt-pick-routine').value;
    const scope = document.getElementById('rt-pick-scope').value;
    if (!state.routineRouting) state.routineRouting = { rules: [], todayOverrides: { date: '', map: {} } };

    if (scope === 'today') {
      if (state.routineRouting.todayOverrides.date !== today) {
        state.routineRouting.todayOverrides = { date: today, map: {} };
      }
      state.routineRouting.todayOverrides.map[itemKey] = routineId;
    } else if (scope === 'always') {
      state.routineRouting.rules = state.routineRouting.rules.filter(r => !(r.itemKey === itemKey && r.mode === 'always'));
      if (routineId !== 'none') {
        state.routineRouting.rules.push({ id: uid('rr'), itemKey, routineId, mode: 'always', days: [] });
      }
      if (state.routineRouting.todayOverrides.date === today) {
        delete state.routineRouting.todayOverrides.map[itemKey];
      }
    } else if (scope === 'weekday') {
      const pickedDays = Array.from(document.querySelectorAll('.rt-day-chk:checked')).map(c => c.value);
      if (!pickedDays.length) return toast('Selecione pelo menos um dia da semana.', 'amber');
      // Remove dias conflitantes deste item em outras regras weekday
      state.routineRouting.rules.forEach(r => {
        if (r.itemKey === itemKey && r.mode === 'weekday') {
          r.days = (r.days || []).filter(d => !pickedDays.includes(d));
        }
      });
      state.routineRouting.rules = state.routineRouting.rules.filter(r => r.mode !== 'weekday' || (r.days && r.days.length > 0));
      if (routineId !== 'none') {
        state.routineRouting.rules.push({ id: uid('rr'), itemKey, routineId, mode: 'weekday', days: pickedDays });
      }
      if (state.routineRouting.todayOverrides.date === today) {
        delete state.routineRouting.todayOverrides.map[itemKey];
      }
    }

    playSfx('pop');
    saveState();
    closeModal();
    render();
    toast('Encaixe da rotina atualizado!', 'emerald');
  };
}

function openRoutingHubModal(render) {
  const dayKey = todayDayPT();
  const today = todayISO();
  const all = getTodayDynamicItems(dayKey, today);
  const routines = state.routines || [];

  openModal(
    'Encaixar Itens do Dia nas Rotinas',
    `
      <div class="col">
        <p class="tiny muted">Escolha onde cada item aparece hoje (ou sempre / por dia da semana). O que entrar em uma rotina sai dos avisos do topo.</p>
        ${all.map(it => {
          const rName = it.assignment.routineId
            ? (routines.find(r => r.id === it.assignment.routineId)?.name || 'Rotina')
            : 'Fora (aviso no topo)';
          return `
            <div class="card between" style="padding:8px 10px">
              <div>
                <div class="small bold">${esc(it.title)}</div>
                <div class="tiny muted">${esc(it.tag)} · <strong class="${it.assignment.routineId ? 'primary' : ''}">${esc(rName)}</strong>${it.assignment.scopeLabel ? ` (${esc(it.assignment.scopeLabel)})` : ''}</div>
              </div>
              <button type="button" class="btn btn-xs btn-cyan" data-hub-route="${esc(it.itemKey)}" data-hub-lbl="${esc(it.tag + ': ' + it.title)}">Configurar</button>
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhum item dinâmico hoje.</p>`}
      </div>
    `,
    `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
  );

  document.querySelectorAll('[data-hub-route]').forEach(btn => {
    btn.onclick = () => openRouteItemModal(btn.dataset.hubRoute, btn.dataset.hubLbl, render);
  });
}

/* -------------------- MODAIS DE TAREFA & ROTINA -------------------- */
export function openTaskModal(routineId, taskId = null, render = () => {}) {
  const routine = state.routines.find(item => item.id === routineId);
  if (!routine) return;

  const task = taskId ? routine.tasks.find(item => item.id === taskId) : null;
  const currentSync = task?.syncType ? `${task.syncType}|${task.syncTargetId || ''}` : '';
  const otherRoutines = state.routines.filter(r => r.id !== routineId);
  const curDays = Array.isArray(task?.days) ? task.days : [];
  const curFreqMode = task?.onlyDate ? 'today' : (curDays.length ? 'days' : 'always');

  const syncOptions = [
    `<option value="">— Nenhum vínculo —</option>`,
    `<option value="water|" ${currentSync === 'water|' ? 'selected' : ''}>Somar água (+500ml)</option>`,
    ...otherRoutines.map(r =>
      `<option value="subroutine|${esc(r.id)}" ${currentSync === `subroutine|${r.id}` ? 'selected' : ''}>Sub-rotina: ${esc(r.name)}</option>`
    ),
    ...state.healthGroups.flatMap(group =>
      group.items.map(med =>
        `<option value="health|${esc(med.id)}" ${currentSync === `health|${med.id}` ? 'selected' : ''}>Saúde: ${esc(med.name)}</option>`
      )
    ),
    ...state.radar.map(entry =>
      `<option value="radar|${esc(entry.id)}" ${currentSync === `radar|${entry.id}` ? 'selected' : ''}>Manutenção: ${esc(entry.name)}</option>`
    ),
    ...state.diet.meals.map(meal =>
      `<option value="meal|${esc(meal.id)}" ${currentSync === `meal|${meal.id}` ? 'selected' : ''}>Refeição: ${esc(meal.name)}</option>`
    )
  ].join('');

  openModal(
    task ? 'Editar Tarefa' : 'Nova Tarefa',
    `
      <div class="field">
        <label class="label">Título</label>
        <input class="input" id="f-t-title" value="${esc(task ? task.title : '')}">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Duração (segundos)</label>
          <input class="input" type="number" min="0" id="f-t-sec" value="${esc(task ? task.durationSec : 180)}">
        </div>
        <div class="field">
          <label class="label">Sincronizar / Sub-rotina</label>
          <select class="select" id="f-t-sync">${syncOptions}</select>
        </div>
      </div>
      <div class="field">
        <label class="label">Frequência desta tarefa</label>
        <select class="select" id="f-t-freq">
          <option value="always" ${curFreqMode === 'always' ? 'selected' : ''}>Fixa (todos os dias)</option>
          <option value="days" ${curFreqMode === 'days' ? 'selected' : ''}>Apenas em dias específicos da semana</option>
          <option value="today" ${curFreqMode === 'today' ? 'selected' : ''}>Somente hoje (${fmtShortDate(todayISO())})</option>
        </select>
        <div id="f-t-days-box" class="row-wrap mt-2 ${curFreqMode === 'days' ? '' : 'hidden'}">
          ${DAYS_PT.map(d => `
            <label class="btn btn-xs btn-ghost" style="cursor:pointer;gap:4px">
              <input type="checkbox" class="ft-day-chk" value="${d}" ${curDays.includes(d) ? 'checked' : ''}> ${d}
            </label>
          `).join('')}
        </div>
      </div>
      <div class="field">
        <label class="row small" style="cursor:pointer">
          <input type="checkbox" id="f-t-ess" ${task?.essential ? 'checked' : ''}>
          Essencial (aparece no Modo Lite)
        </label>
      </div>
      <div class="field">
        <label class="label">Pré-tarefas (uma por linha)</label>
        <textarea class="textarea" id="f-t-pre">${esc(task ? (task.preTasks || []).map(x => x.text).join('\n') : '')}</textarea>
      </div>
      <div class="field mb-0">
        <label class="label">Subtarefas (uma por linha)</label>
        <textarea class="textarea" id="f-t-sub">${esc(task ? (task.subTasks || []).map(x => x.text).join('\n') : '')}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="f-save">Salvar</button>
    `
  );

  const freqSel = document.getElementById('f-t-freq');
  const daysBox = document.getElementById('f-t-days-box');
  if (freqSel && daysBox) {
    freqSel.onchange = () => daysBox.classList.toggle('hidden', freqSel.value !== 'days');
  }

  document.getElementById('f-save').onclick = () => {
    const title = document.getElementById('f-t-title').value.trim();
    if (!title) return toast('Informe o título.', 'amber');

    const [syncType, syncTargetId] = (document.getElementById('f-t-sync').value || '|').split('|');
    const freqMode = document.getElementById('f-t-freq').value;
    const days = freqMode === 'days'
      ? Array.from(document.querySelectorAll('.ft-day-chk:checked')).map(c => c.value)
      : [];
    const onlyDate = freqMode === 'today' ? todayISO() : '';

    const payload = {
      title,
      durationSec: Math.max(0, Number(document.getElementById('f-t-sec').value) || 0),
      essential: document.getElementById('f-t-ess').checked,
      days,
      onlyDate,
      syncType: syncType || '',
      syncTargetId: syncTargetId || '',
      preTasks: parseLinesToSub(document.getElementById('f-t-pre').value, task?.preTasks),
      subTasks: parseLinesToSub(document.getElementById('f-t-sub').value, task?.subTasks)
    };

    if (task) Object.assign(task, payload);
    else routine.tasks.push({ id: uid('t'), done: false, ...payload });

    saveState();
    closeModal();
    render();
    toast('Tarefa salva!', 'emerald');
  };
}

function openAddSubroutineModal(routineId, render) {
  const routine = state.routines.find(r => r.id === routineId);
  const others = state.routines.filter(r => r.id !== routineId);
  if (!routine) return;

  openModal(
    `Inserir Sessão ou Sub-rotina em "${routine.name}"`,
    `
      <p class="tiny muted mb-3">Integre sessões inteiras no meio de "${esc(routine.name)}". No modo sessão, ela executa o bloco e depois volta automaticamente para o restante da rotina.</p>
      <div class="field mb-0">
        <label class="label">Escolha o que inserir</label>
        <select class="select" id="fsr-target">
          <optgroup label="Sessões Automáticas do Dia">
            <option value="session_body_mind|">Sessão Corpo & Mente (sua ordem + treino de hoje)</option>
            <option value="session_study|">Sessão de Foco & Estudos (curso/matéria de hoje)</option>
            <option value="session_kitchen|">Modo Cozinha (abrir receitas & multi-timer)</option>
          </optgroup>
          ${others.length ? `
            <optgroup label="Outra Rotina (Sub-rotina)">
              ${others.map(r => `<option value="subroutine|${esc(r.id)}">Rotina: ${esc(r.name)} (${r.tasks.length} tarefas)</option>`).join('')}
            </optgroup>
          ` : ''}
        </select>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fsr-add-go">Inserir na Rotina</button>
    `
  );

  document.getElementById('fsr-add-go').onclick = () => {
    const [syncType, targetId] = (document.getElementById('fsr-target').value || '|').split('|');
    let title = 'Sessão';
    if (syncType === 'session_body_mind') title = 'Sessão Corpo & Mente (Automática do dia)';
    else if (syncType === 'session_study') title = 'Sessão de Foco & Estudos (Automática do dia)';
    else if (syncType === 'session_kitchen') title = 'Preparar refeição no Modo Cozinha';
    else if (syncType === 'subroutine') {
      const target = state.routines.find(r => r.id === targetId);
      if (!target) return;
      title = `Executar: ${target.name}`;
    }

    routine.tasks.push({
      id: uid('t'),
      title,
      durationSec: 0,
      essential: true,
      done: false,
      days: [],
      onlyDate: '',
      syncType,
      syncTargetId: targetId || '',
      preTasks: [],
      subTasks: []
    });
    saveState();
    playSfx('pop');
    closeModal();
    render();
    toast(`"${title}" inserido em ${routine.name}!`, 'emerald');
  };
}

function openRoutineModal(routine, render) {
  openModal(
    routine ? 'Editar Rotina' : 'Nova Rotina',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="fr-nm" value="${esc(routine ? routine.name : '')}" placeholder="Ex: Manhã, Skincare, Pós-Trabalho">
      </div>
      <div class="field mb-0">
        <label class="label">Horário de notificação (opcional)</label>
        <input class="input" type="time" id="fr-time" value="${esc(routine ? (routine.reminderTime || '') : '')}">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fr-save">Salvar</button>
    `
  );

  document.getElementById('fr-save').onclick = () => {
    const name = document.getElementById('fr-nm').value.trim();
    if (!name) return;
    const reminderTime = document.getElementById('fr-time').value.trim();

    if (routine) {
      routine.name = name;
      routine.reminderTime = reminderTime;
    } else {
      const id = uid('rt');
      state.routines.push({ id, name, reminderTime, completedDate: null, tasks: [] });
      state.ui.activeRoutineId = id;
    }

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const findRoutine = (id) => state.routines.find(item => item.id === id);

const CLICK_ACTIONS = {
  'route-item-open': (el, render) => openRouteItemModal(el.dataset.key, el.dataset.label || 'Item', render),
  'routine-routing-hub': (_, render) => openRoutingHubModal(render),
  'set-water': (el, render) => {
    const idx = Number(el.dataset.idx);
    state.tracker.waterBlocks = state.tracker.waterBlocks === idx ? idx - 1 : idx;
    playSfx('water');
    saveState();
    render();
  },
  'water-step': (el, render) => {
    state.tracker.waterBlocks = Math.max(0, Math.min(6, state.tracker.waterBlocks + Number(el.dataset.delta)));
    playSfx('water');
    saveState();
    render();
  },
  'tracker-toggle': (el, render) => {
    const date = el.dataset.date;
    const field = el.dataset.field;
    const entry = state.tracker.history[date] || {
      water: 0, routines: 0, meds: 0, meals: 0, workout: false, study: false
    };

    if (field === 'workout' || field === 'study') {
      entry[field] = !entry[field];
      if (date === todayISO() && field === 'workout') {
        state.tracker.workoutDoneDate = entry[field] ? date : null;
      }
    } else if (field === 'water') {
      entry.water = (entry.water || 0) >= 6 ? 0 : (entry.water || 0) + 3;
      if (entry.water > 6) entry.water = 6;
      if (date === todayISO()) state.tracker.waterBlocks = entry.water;
    } else if (field === 'meals') {
      entry.meals = (entry.meals || 0) >= 4 ? 0 : (entry.meals || 0) + 2;
    } else {
      entry[field] = (entry[field] || 0) >= 2 ? 0 : (entry[field] || 0) + 1;
    }

    state.tracker.history[date] = entry;
    playSfx('click');
    persistRawState();
    render();
  },
  'toggle-low-battery': (_, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    playSfx('click');
    saveState();
    render();
  },
  'routine-select': (el, render) => {
    state.ui.activeRoutineId = el.dataset.id;
    playSfx('click');
    saveState();
    render();
  },
  'routine-toggle-complete': (el, render) => {
    const routine = findRoutine(el.dataset.id);
    if (!routine) return;

    const today = todayISO();
    const markDone = routine.completedDate !== today;
    routine.completedDate = markDone ? today : null;
    routine.tasks.forEach(task => {
      if (isTaskActiveToday(task)) {
        task.done = markDone;
        applyTaskSync(task, markDone);
      }
    });

    playSfx(markDone ? 'complete' : 'uncheck');
    saveState();
    render();
    toast(markDone ? 'Rotina concluída!' : 'Rotina desmarcada.', markDone ? 'emerald' : 'amber');
  },
  'routine-add': (_, render) => openRoutineModal(null, render),
  'routine-edit': (el, render) => openRoutineModal(findRoutine(el.dataset.id), render),
  'routine-del': (el, render) => {
    confirmModal('Excluir Rotina', 'Deseja excluir esta rotina e suas tarefas?', () => {
      state.routines = state.routines.filter(item => item.id !== el.dataset.id);
      if (state.ui.activeRoutineId === el.dataset.id) {
        state.ui.activeRoutineId = state.routines[0]?.id || '';
      }
      saveState();
      render();
    });
  },
  'task-toggle': (el, render) => {
    const task = findRoutine(el.dataset.rid)?.tasks.find(item => item.id === el.dataset.tid);
    if (!task) return;
    task.done = !task.done;
    applyTaskSync(task, task.done);
    playSfx(task.done ? 'check' : 'uncheck');
    saveState();
    // Atualiza DOM com animação antes de re-renderizar para feedback tátil instantâneo
    el.classList.toggle('on', task.done);
    el.classList.add('chk-anim');
    el.textContent = task.done ? '✓' : '';
    const row = el.closest('.task-item');
    if (row) row.classList.toggle('done', task.done);
    setTimeout(() => render(), 180);
  },
  'task-expand': (el, render) => {
    state.ui.expandedTasks[el.dataset.tid] = !state.ui.expandedTasks[el.dataset.tid];
    render();
  },
  'task-add': (el, render) => openTaskModal(el.dataset.rid, null, render),
  'task-add-subroutine': (el, render) => openAddSubroutineModal(el.dataset.rid, render),
  'task-edit': (el, render) => openTaskModal(el.dataset.rid, el.dataset.tid, render),
  'task-del': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    if (!routine) return;
    routine.tasks = routine.tasks.filter(item => item.id !== el.dataset.tid);
    saveState();
    render();
  },
  'task-move': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    if (!routine) return;
    const fromIdx = routine.tasks.findIndex(item => item.id === el.dataset.tid);
    const toIdx = fromIdx + Number(el.dataset.dir);
    if (fromIdx >= 0 && toIdx >= 0 && toIdx < routine.tasks.length) {
      [routine.tasks[fromIdx], routine.tasks[toIdx]] = [routine.tasks[toIdx], routine.tasks[fromIdx]];
      saveState();
      render();
    }
  },
  'subtask-toggle': (el, render) => {
    const task = findRoutine(el.dataset.rid)?.tasks.find(item => item.id === el.dataset.tid);
    const subItem = task?.[el.dataset.kind]?.find(item => item.id === el.dataset.sid);
    if (!subItem) return;
    subItem.done = !subItem.done;
    playSfx(subItem.done ? 'check' : 'uncheck');
    saveState();
    render();
  }
};

export function handleRotinaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
