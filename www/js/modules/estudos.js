import { state, saveState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  safeHref,
  todayISO,
  todayDayPT,
  isoDaysAgo,
  fmtShortDate,
  fmtTimer,
  fmtMinutesHours,
  plural,
  toast,
  toastUndo,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { safeBeep } from '../services/timer.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { startCustomSession } from '../services/session.js';
import { STUDY_MODES, getTodayScheduledStudy, buildStudySteps } from '../services/sessionBuilders.js';
import { renderSwipeRow } from '../services/swipe.js';

/* -------------------- CÁLCULOS DE CURSOS & HOBBIES -------------------- */
function getCourseStats(course) {
  const subjects = course.subjects || [];
  let totalLessons = 0;
  let completedLessons = 0;
  let masteredSubjects = 0;

  subjects.forEach(sub => {
    const tot = Math.max(0, Number(sub.totalLessons) || 0);
    const done = Math.max(0, Math.min(tot || 9999, Number(sub.completedLessons) || 0));
    totalLessons += tot;
    completedLessons += done;
    if (tot > 0 && done >= tot) masteredSubjects++;
  });

  const pct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
  const completed = subjects.length > 0 && masteredSubjects === subjects.length;

  return {
    totalSubjects: subjects.length,
    masteredSubjects,
    totalLessons,
    completedLessons,
    pct,
    completed
  };
}

function getHobbyLevel(totalMinutes) {
  const hours = (Number(totalMinutes) || 0) / 60;
  if (hours >= 100) return { tier: 'Nv. 5 · Avançado', nextHours: 200, pct: 100 };
  if (hours >= 40) return { tier: 'Nv. 4 · Consistente', nextHours: 100, pct: Math.round(((hours - 40) / 60) * 100) };
  if (hours >= 15) return { tier: 'Nv. 3 · Praticante', nextHours: 40, pct: Math.round(((hours - 15) / 25) * 100) };
  if (hours >= 5) return { tier: 'Nv. 2 · Aprendiz', nextHours: 15, pct: Math.round(((hours - 5) / 10) * 100) };
  return { tier: 'Nv. 1 · Curioso', nextHours: 5, pct: Math.round((hours / 5) * 100) };
}

function getHobbyStats(hobby) {
  const dates = Array.from(new Set(hobby.practiceDates || [])).sort();
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const weekCount = last7.filter(d => dates.includes(d)).length;
  const today = todayISO();
  const doneToday = dates.includes(today);

  // Calcula sequência atual (dias seguidos contando hoje ou ontem)
  let streak = 0;
  let offset = doneToday ? 0 : 1;
  while (dates.includes(isoDaysAgo(offset))) {
    streak++;
    offset++;
  }

  return { dates, last7, weekCount, doneToday, streak, level: getHobbyLevel(hobby.totalMinutes) };
}

function markStudyToday() {
  const today = todayISO();
  state.tracker.history[today] = state.tracker.history[today] || {
    water: state.tracker.waterBlocks,
    routines: 0,
    meds: 0,
    meals: 0,
    workout: state.tracker.workoutDoneDate === today,
    study: true
  };
  state.tracker.history[today].study = true;
}

/* -------------------- RENDER SUB-NAV (3 ABAS LIMPAS: HOJE · SEMANA · ACERVO) -------------------- */
function renderSubNav(sub) {
  const tabs = [
    ['hoje', 'Hoje'],
    ['agenda', 'Semana'],
    ['acervo', 'Acervo']
  ];
  return `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões de estudos">
        ${tabs.map(([id, lbl]) => `
          <button type="button" role="tab" aria-selected="${sub === id}" class="sub-tab ${sub === id ? 'active' : ''}" data-action="studies-sub" data-sub="${id}">${lbl}</button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderHobbyRow(hb) {
  const st = getHobbyStats(hb);
  const goal = Math.max(1, Number(hb.weeklyGoal) || 3);
  // Microcopy curta e escaneável (detalhes/foco atual aparecem ao abrir ou editar)
  const metaParts = [
    `<span>${st.weekCount}/${goal}× sem</span>`,
    `<span class="primary">${fmtMinutesHours(hb.totalMinutes)}</span>`,
    st.streak > 0 ? `<span>🔥 ${st.streak}d</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return renderSwipeRow({
    id: hb.id,
    cls: st.doneToday ? 'is-done' : '',
    surfaceAttrs: `data-action="hobby-timer" data-id="${esc(hb.id)}" role="button" tabindex="0"`,
    titleHtml: `${esc(hb.name)}${st.doneToday ? ' <span class="primary">✓</span>' : ''}`,
    metaHtml: metaParts,
    trailingHtml: `<button type="button" class="btn btn-xs btn-cyan" data-action="hobby-log-min" data-id="${esc(hb.id)}" data-min="15">+15m</button>`,
    rightSwipe: {
      label: '+15m',
      ico: 'clock',
      tone: 'accent',
      action: 'hobby-log-min',
      attrs: { id: hb.id, min: '15' }
    },
    leftActions: [
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'hobby-edit', attrs: { id: hb.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'hobby-del', attrs: { id: hb.id } }
    ]
  });
}

function renderExtraRow(ex) {
  const href = safeHref(ex.url);
  return renderSwipeRow({
    id: ex.id,
    cls: ex.done ? 'is-done' : '',
    surfaceAttrs: `data-action="extra-toggle" data-id="${esc(ex.id)}" role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${ex.done ? 'on' : ''}" aria-hidden="true">${ex.done ? '✓' : ''}</span>`,
    titleHtml: esc(ex.title),
    metaHtml: esc(ex.tag || 'Extra'),
    trailingHtml: href ? `<a class="btn btn-xs btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">↗</a>` : '',
    rightSwipe: {
      label: ex.done ? 'Reabrir' : 'Feito',
      ico: 'check',
      tone: 'accent',
      action: 'extra-toggle',
      attrs: { id: ex.id }
    },
    leftActions: [
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'extra-edit', attrs: { id: ex.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'extra-del', attrs: { id: ex.id } }
    ]
  });
}

/* -------------------- POMODORO DE ESTUDOS -------------------- */
const POMO_DEFAULT_PHASES = [
  { id: 'focus', label: 'Foco', minutes: 25, tone: 'var(--accent)', isBreak: false },
  { id: 'deep',  label: 'Deep', minutes: 50, tone: '#c084fc', isBreak: false },
  { id: 'sprint',label: 'Sprint', minutes: 15, tone: '#fbbf24', isBreak: false },
  { id: 'short', label: 'Pausa Curta', minutes: 5, tone: '#38bdf8', isBreak: true },
  { id: 'long',  label: 'Pausa Longa', minutes: 15, tone: '#4ade80', isBreak: true }
];
const POMO_RING_CIRC = 2 * Math.PI * 68;

const pomo = {
  phase: 'focus',
  running: false,
  totalSec: 25 * 60,
  remainingSec: 25 * 60,
  endAt: 0,
  timerId: null,
  renderCb: null
};

function getAllPomoPhases() {
  const custom = Array.isArray(state.studyPlan?.customPomoPresets) ? state.studyPlan.customPomoPresets : [];
  return [...POMO_DEFAULT_PHASES, ...custom];
}

function getPomoPhaseMeta(id = pomo.phase) {
  return getAllPomoPhases().find(p => p.id === id) || POMO_DEFAULT_PHASES[0];
}

function getTodayPomoCount() {
  const today = todayISO();
  const log = state.studyPlan?.pomodoroLog;
  return log && log.date === today ? (Number(log.count) || 0) : 0;
}

function incTodayPomoCount() {
  const today = todayISO();
  state.studyPlan = state.studyPlan || {};
  const prev = getTodayPomoCount();
  state.studyPlan.pomodoroLog = { date: today, count: prev + 1 };
  return prev + 1;
}

function getPomoRemainingSec() {
  if (!pomo.running) return Math.max(0, Math.round(pomo.remainingSec));
  return Math.max(0, Math.ceil((pomo.endAt - Date.now()) / 1000));
}

function syncPomoDom() {
  const timeEl = document.getElementById('pomo-time');
  const ringEl = document.getElementById('pomo-ring-fill');
  if (!timeEl && !ringEl) return;
  const rem = getPomoRemainingSec();
  if (timeEl) timeEl.textContent = fmtTimer(rem);
  if (ringEl) {
    const progress = pomo.totalSec > 0 ? Math.max(0, Math.min(1, (pomo.totalSec - rem) / pomo.totalSec)) : 0;
    ringEl.style.strokeDashoffset = String((POMO_RING_CIRC * (1 - progress)).toFixed(2));
  }
}

function stopPomoInterval() {
  if (pomo.timerId) {
    clearInterval(pomo.timerId);
    pomo.timerId = null;
  }
}

function finishPomoPhase(render) {
  stopPomoInterval();
  pomo.running = false;
  pomo.endAt = 0;

  const meta = getPomoPhaseMeta();
  const wasFocus = !meta.isBreak;
  playSfx('timer_finish');
  haptic('success');

  if (wasFocus) {
    const count = incTodayPomoCount();
    markStudyToday();
    saveState();
    const nextPhase = count % 4 === 0 ? 'long' : 'short';
    setPomoPhase(nextPhase, false);
    toast(nextPhase === 'long' ? '4 ciclos concluídos! Pausa longa ✓' : 'Pomodoro concluído! Hora da pausa ✓', 'emerald');
  } else {
    setPomoPhase('focus', false);
    toast('Pausa concluída! Pronto para focar.', 'emerald');
  }

  const cb = render || pomo.renderCb;
  if (typeof cb === 'function' && state.activeTab === '03') cb();
}

function ensurePomoTicker(render) {
  if (render) pomo.renderCb = render;
  stopPomoInterval();
  if (!pomo.running) return;
  pomo.timerId = setInterval(() => {
    const rem = getPomoRemainingSec();
    pomo.remainingSec = rem;
    syncPomoDom();
    if (rem <= 0) {
      finishPomoPhase(pomo.renderCb);
    }
  }, 250);
}

function setPomoPhase(phaseId, withSfx = true) {
  stopPomoInterval();
  const meta = getPomoPhaseMeta(phaseId);
  pomo.phase = meta.id;
  pomo.running = false;
  pomo.totalSec = meta.minutes * 60;
  pomo.remainingSec = meta.minutes * 60;
  pomo.endAt = 0;
  if (withSfx) playSfx('tap_soft');
}

export function hydrateStudyPomodoro(render) {
  if (render) pomo.renderCb = render;
  if (pomo.running) {
    const rem = getPomoRemainingSec();
    if (rem <= 0) {
      finishPomoPhase(render);
      return;
    }
    syncPomoDom();
    ensurePomoTicker(render);
  }
}

function openPomoConfigModal(render) {
  const all = getAllPomoPhases();
  const custom = Array.isArray(state.studyPlan?.customPomoPresets) ? state.studyPlan.customPomoPresets : [];

  openModal(
    'Configurar Pomodoro',
    `
      <div class="col" style="gap:14px">
        <div class="col" style="gap:6px">
          <div class="label mb-0">Tempos padrão</div>
          <div class="grid-2" style="gap:7px">
            ${all.map(p => `
              <div class="row" style="gap:4px">
                <button
                  type="button"
                  class="btn ${pomo.phase === p.id ? 'btn-primary' : 'btn-ghost'} flex-1"
                  style="justify-content:space-between"
                  data-pomo-pick="${esc(p.id)}"
                >
                  <span class="trunc-1">${esc(p.label)}</span>
                  <span class="tiny mono">${p.minutes}m</span>
                </button>
                ${custom.some(c => c.id === p.id) ? `<button type="button" class="btn btn-icon danger" data-pomo-del="${esc(p.id)}" aria-label="Remover">${icon('trash', 13)}</button>` : ''}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card col" style="gap:8px">
          <div class="label mb-0">Adicionar tempo</div>
          <div class="grid-2" style="gap:8px">
            <input class="input" id="pomo-add-lbl" placeholder="Nome (ex: Revisão)">
            <input class="input" type="number" min="1" max="180" id="pomo-add-min" placeholder="Minutos" value="30">
          </div>
          <button type="button" class="btn btn-sm btn-cyan" id="pomo-add-go">+ Adicionar e usar</button>
        </div>
      </div>
    `,
    '',
    { noAutoFocus: true }
  );

  document.querySelectorAll('[data-pomo-pick]').forEach(btn => {
    btn.onclick = () => {
      setPomoPhase(btn.dataset.pomoPick, true);
      haptic('light');
      closeModal();
      render();
    };
  });

  document.querySelectorAll('[data-pomo-del]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.pomoDel;
      state.studyPlan = state.studyPlan || {};
      state.studyPlan.customPomoPresets = (state.studyPlan.customPomoPresets || []).filter(c => c.id !== id);
      if (pomo.phase === id) setPomoPhase('focus', false);
      saveState();
      openPomoConfigModal(render);
      render();
    };
  });

  document.getElementById('pomo-add-go')?.addEventListener('click', () => {
    const mins = Math.max(1, Math.min(180, Number(document.getElementById('pomo-add-min')?.value) || 0));
    const lbl = (document.getElementById('pomo-add-lbl')?.value || '').trim() || `Foco ${mins}m`;
    const id = uid('pm');
    state.studyPlan = state.studyPlan || {};
    state.studyPlan.customPomoPresets = state.studyPlan.customPomoPresets || [];
    state.studyPlan.customPomoPresets.push({ id, label: lbl, minutes: mins, tone: 'var(--accent)', isBreak: false });
    setPomoPhase(id, true);
    saveState();
    closeModal();
    render();
    toast(`Tempo "${lbl}" (${mins}m) adicionado!`, 'emerald');
  });
}

function renderStudyTodaySection() {
  const phase = getPomoPhaseMeta();
  const rem = getPomoRemainingSec();
  const progress = pomo.totalSec > 0 ? Math.max(0, Math.min(1, (pomo.totalSec - rem) / pomo.totalSec)) : 0;
  const dashOffset = (POMO_RING_CIRC * (1 - progress)).toFixed(2);
  const doneCount = getTodayPomoCount();
  const cyclePos = doneCount % 4;
  const filledDots = doneCount > 0 && cyclePos === 0 ? 4 : cyclePos;
  const openExtrasCount = (state.extraStudies || []).filter(e => !e.done).length;

  return `
    <section class="panel panel-hero page-study-studio pomo-widget" id="pomo-widget" style="--pomo-tone:${phase.tone}">
      <div class="between" style="gap:8px">
        <div class="row" style="gap:8px">
          <div class="sec-title">Pomodoro</div>
          ${doneCount > 0 ? `<span class="done-pill">${doneCount} ✓</span>` : ''}
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="pomo-config" aria-label="Configurar tempo do Pomodoro">
          ${icon('sliders', 13)} ${phase.minutes}m
        </button>
      </div>

      <div class="pomo-stage">
        <div class="pomo-ring-wrap">
          <svg class="pomo-ring-svg" viewBox="0 0 160 160" aria-hidden="true">
            <circle class="pomo-ring-track" cx="80" cy="80" r="68"></circle>
            <circle
              class="pomo-ring-fill"
              id="pomo-ring-fill"
              cx="80"
              cy="80"
              r="68"
              stroke-dasharray="${POMO_RING_CIRC.toFixed(2)}"
              stroke-dashoffset="${dashOffset}"
            ></circle>
          </svg>
          <div class="pomo-ring-center">
            <div class="pomo-time" id="pomo-time">${fmtTimer(rem)}</div>
            <div class="pomo-phase-lbl" id="pomo-phase-lbl">${esc(phase.label)}</div>
            <div class="pomo-cycles" aria-label="Ciclos concluídos hoje">
              ${[0, 1, 2, 3].map(i => `<span class="pomo-dot ${i < filledDots ? 'filled' : ''}"></span>`).join('')}
            </div>
          </div>
        </div>

        <div class="pomo-controls">
          <button type="button" class="btn btn-icon" data-action="pomo-reset" aria-label="Reiniciar" title="Reiniciar">${icon('refresh', 16)}</button>
          <button type="button" class="btn btn-primary pomo-main-btn" data-action="pomo-toggle">
            ${icon(pomo.running ? 'pause' : 'play', 14)} ${pomo.running ? 'Pausar' : 'Iniciar'}
          </button>
          <button type="button" class="btn btn-icon" data-action="pomo-skip" aria-label="Pular fase" title="Próxima fase">${icon('chevronRight', 16)}</button>
        </div>
      </div>
    </section>

    <div class="hub-grid">
      <button type="button" class="hub-tile" data-action="studies-sub" data-sub="cursos">
        <span class="hub-tile-ico">${icon('book', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Cursos</span>
        </span>
      </button>
      <button type="button" class="hub-tile" data-action="studies-sub" data-sub="hobbies">
        <span class="hub-tile-ico">${icon('sparkles', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Hobbies</span>
        </span>
      </button>
      <button type="button" class="hub-tile" data-action="studies-sub" data-sub="extras">
        <span class="hub-tile-ico">${icon('check', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Revisões</span>
        </span>
        ${openExtrasCount > 0 ? `<span class="pending-badge">${openExtrasCount}</span>` : ''}
      </button>
      <button type="button" class="hub-tile" data-action="study-open-session">
        <span class="hub-tile-ico">${icon('play', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Sessão</span>
        </span>
      </button>
    </div>
  `;
}

/* -------------------- MODAL: SESSÃO DE FOCO & ESTUDOS -------------------- */
export function openStudySessionModal(preselectCourseId = '') {
  const todaySched = getTodayScheduledStudy();
  const courses = state.courses || [];
  let chosenCourseId = preselectCourseId || (todaySched.course?.id || '');
  let chosenSubjectId = (!preselectCourseId && todaySched.subject?.id) || '';
  let chosenMode = todaySched.mode && STUDY_MODES[todaySched.mode] ? todaySched.mode : 'pomodoro';

  const renderBody = () => {
    const body = document.getElementById('modal-body');
    if (!body) return;
    const crs = courses.find(c => c.id === chosenCourseId) || null;
    const subjects = crs?.subjects || [];
    if (subjects.length && !subjects.some(s => s.id === chosenSubjectId)) {
      const nextUnfinished = subjects.find(s => (Number(s.completedLessons) || 0) < (Number(s.totalLessons) || 1)) || subjects[0];
      chosenSubjectId = nextUnfinished?.id || '';
    }

    body.innerHTML = `
      <div class="col">
        <div class="field mb-0">
          <label class="label">O que você vai estudar / focar?</label>
          <select class="select" id="st-ses-crs">
            <option value="">— Foco Livre / Tarefa avulsa —</option>
            ${courses.map(c => `<option value="${esc(c.id)}" ${chosenCourseId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        ${crs && subjects.length ? `
          <div class="field mb-0">
            <label class="label">Matéria / Módulo</label>
            <select class="select" id="st-ses-sub">
              ${subjects.map(s => `<option value="${esc(s.id)}" ${chosenSubjectId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.completedLessons || 0}/${s.totalLessons || 0})</option>`).join('')}
            </select>
          </div>
        ` : `
          <div class="field mb-0">
            <label class="label">Título do foco (opcional)</label>
            <input class="input" id="st-ses-title" placeholder="Ex: Leitura, Revisão, Projeto, Trabalho profundo">
          </div>
        `}

        <div class="col" style="gap:6px">
          <label class="label mb-0">Ritmo de Foco</label>
          <div class="grid-2">
            ${Object.entries(STUDY_MODES).map(([k, m]) => `
              <button type="button" class="card ${chosenMode === k ? 'done-card' : ''}" style="text-align:left;cursor:pointer;padding:9px 10px" data-st-mode="${k}">
                <div class="tiny bold ${chosenMode === k ? 'primary' : ''}">${esc(m.label)}</div>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    const crsSel = document.getElementById('st-ses-crs');
    if (crsSel) crsSel.onchange = () => { chosenCourseId = crsSel.value; chosenSubjectId = ''; renderBody(); };
    const subSel = document.getElementById('st-ses-sub');
    if (subSel) subSel.onchange = () => { chosenSubjectId = subSel.value; };
    body.querySelectorAll('[data-st-mode]').forEach(b => {
      b.onclick = () => { chosenMode = b.dataset.stMode; playSfx('click'); renderBody(); };
    });
  };

  openModal(
    'Sessão de Foco & Estudos',
    `<div id="st-ses-ph"></div>`,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="st-ses-go">${icon('play', 12)} Iniciar Foco</button>
    `
  );
  renderBody();

  document.getElementById('st-ses-go').onclick = () => {
    const customTitle = document.getElementById('st-ses-title')?.value.trim() || '';
    const steps = buildStudySteps({
      courseId: chosenCourseId,
      subjectId: chosenSubjectId,
      mode: chosenMode,
      customTitle
    });
    closeModal();
    startCustomSession({
      mode: 'study',
      refId: chosenCourseId || 'free',
      title: 'Foco & Estudos',
      steps
    });
  };
}

/* -------------------- RENDER: CURSOS & MATÉRIAS (NOTION LEVE + SWIPE) -------------------- */
function renderCourseDetail(course) {
  const stats = getCourseStats(course);
  const driveHref = safeHref(course.driveUrl);
  const platHref = safeHref(course.platformUrl);

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="course-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(course.name)}</div>
          ${stats.completed ? `<span class="done-pill">Concluído ✓</span>` : ''}
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          ${driveHref ? `<a class="btn btn-xs btn-ghost" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">Drive ↗</a>` : ''}
          ${platHref ? `<a class="btn btn-xs btn-ghost" href="${esc(platHref)}" target="_blank" rel="noopener noreferrer">Curso ↗</a>` : ''}
          <button type="button" class="btn btn-icon" data-action="course-edit" data-id="${esc(course.id)}" aria-label="Editar">${icon('edit', 14)}</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="subject-add" data-cid="${esc(course.id)}">+ Matéria</button>
        </div>
      </div>

      ${course.notes ? `<p class="small muted mb-3">${esc(course.notes)}</p>` : ''}

      <div class="macro-header mb-4">
        <div class="between">
          <span class="tiny mono muted">${stats.completedLessons}/${stats.totalLessons} aulas · ${stats.masteredSubjects}/${stats.totalSubjects} matérias</span>
          <span class="mono bold primary">${stats.pct}%</span>
        </div>
        <div class="prog"><i style="width:${stats.pct}%"></i></div>
      </div>

      <div class="list-stack">
        ${(course.subjects || []).map(sub => {
          const tot = Math.max(1, Number(sub.totalLessons) || 1);
          const done = Math.max(0, Math.min(tot, Number(sub.completedLessons) || 0));
          const subPct = Math.round((done / tot) * 100);
          const mastered = done >= tot;

          return renderSwipeRow({
            id: sub.id,
            cls: mastered ? 'is-done' : '',
            surfaceAttrs: `data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="1" role="button" tabindex="0"`,
            titleHtml: `${esc(sub.name)}${mastered ? ' <span class="primary">★</span>' : ''}`,
            metaHtml: `<span class="primary">${done}/${tot} aulas (${subPct}%)</span>${sub.notes ? `<span class="dim">· ${esc(sub.notes)}</span>` : ''}`,
            trailingHtml: `
              <div class="row" style="gap:4px">
                <button type="button" class="btn btn-xs btn-ghost" data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="-1" ${done <= 0 ? 'disabled' : ''} aria-label="Reduzir 1 aula">−1</button>
                ${!mastered
                  ? `<button type="button" class="btn btn-xs btn-cyan" data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="1">+1</button>`
                  : `<span class="tiny mono primary" style="padding:0 4px">100%</span>`}
              </div>
            `,
            rightSwipe: {
              label: '+1 Aula',
              ico: 'plus',
              tone: 'accent',
              action: 'subject-step',
              attrs: { cid: course.id, sid: sub.id, delta: '1' }
            },
            leftActions: [
              ...(!mastered ? [{ label: 'Dominar', ico: 'check', tone: 'accent', action: 'subject-master', attrs: { cid: course.id, sid: sub.id } }] : []),
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'subject-edit', attrs: { cid: course.id, sid: sub.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'subject-del', attrs: { cid: course.id, sid: sub.id } }
            ]
          });
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Sem matérias</div>
          </div>
        `}
      </div>
    </section>
  `;
}

function renderCoursesList() {
  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="studies-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Cursos</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="course-add">+ Curso</button>
      </div>

      <div class="list-stack">
        ${state.courses.map(course => {
          const stats = getCourseStats(course);
          return renderSwipeRow({
            id: course.id,
            cls: stats.completed ? 'is-done' : '',
            surfaceAttrs: `data-action="course-open" data-id="${esc(course.id)}" role="button" tabindex="0"`,
            titleHtml: `${esc(course.name)}${stats.completed ? ' <span class="primary">★</span>' : ''}`,
            metaHtml: `<span>${esc(course.category || 'Curso')}</span><span class="meta-sep">·</span><span>${stats.completedLessons}/${stats.totalLessons} aulas</span><span class="meta-sep">·</span><span>${stats.masteredSubjects}/${stats.totalSubjects} matérias</span>`,
            trailingHtml: `<span class="mono bold primary">${stats.pct}%</span><span class="dim">${icon('chevronRight', 14)}</span>`,
            rightSwipe: {
              label: 'Focar',
              ico: 'play',
              tone: 'accent',
              action: 'study-open-session',
              attrs: { cid: course.id }
            },
            leftActions: [
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'course-edit', attrs: { id: course.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'course-del', attrs: { id: course.id } }
            ]
          });
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum curso</div>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: HOBBIES & HABILIDADES (LIMPO + SWIPE) -------------------- */
function renderHobbiesSection() {
  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="studies-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Hobbies</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="hobby-add">+ Hobby</button>
      </div>

      <div class="list-stack">
        ${state.hobbies.map(renderHobbyRow).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Sem hobbies</div>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: EXTRAS (LIMPO + SWIPE) -------------------- */
function renderExtrasSection() {
  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="studies-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Revisões & Extras</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="extra-add">+ Extra</button>
      </div>

      <div class="list-stack">
        ${state.extraStudies.map(renderExtraRow).join('') || `<p class="tiny muted">Nenhum estudo extra pendente.</p>`}
      </div>
    </section>
  `;
}

function renderStudyAgendaSection() {
  const todayDay = todayDayPT();
  const sched = state.studyWeekSchedule || {};
  const courses = state.courses || [];

  return `
    <section class="panel">
      <div class="between mb-3">
        <div class="sec-title">Agenda Semanal</div>
        <button type="button" class="btn btn-sm btn-primary" data-action="study-open-session">${icon('play', 12)} Focar</button>
      </div>

      <div class="col" style="gap:8px">
        ${DAYS_PT.map(day => {
          const entry = sched[day] || { courseId: '', mode: 'pomodoro' };
          const isToday = day === todayDay;
          return `
            <div class="week-day-row ${isToday ? 'is-today' : ''}">
              <div class="week-day-badge ${isToday ? 'primary' : 'muted'}">
                <strong>${day}</strong>
                ${isToday ? `<span class="tiny">Hoje</span>` : ''}
              </div>
              <select class="select flex-1" aria-label="Curso de ${day}" data-action="study-sched-course" data-day="${day}">
                <option value="off" ${entry.courseId === 'off' ? 'selected' : ''}>Folga / Livre</option>
                <option value="" ${entry.courseId === '' ? 'selected' : ''}>Automático (1º curso)</option>
                ${courses.map(c => `<option value="${esc(c.id)}" ${entry.courseId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              <select class="select" style="width:108px;flex-shrink:0" aria-label="Ritmo de ${day}" data-action="study-sched-mode" data-day="${day}">
                ${Object.entries(STUDY_MODES).map(([k, m]) => `<option value="${k}" ${(entry.mode || 'pomodoro') === k ? 'selected' : ''}>${esc(m.label.split(' ')[0])}</option>`).join('')}
              </select>
            </div>
          `;
        }).join('')}
      </div>

      ${state.hobbies.length ? `
        <div class="mt-4">
          <div class="label">Hobbies na Semana (Dias Fixos ou Flexíveis)</div>
          <div class="grid-2">
            ${state.hobbies.map(hb => {
              const mode = hb.scheduleMode === 'fixed' ? 'fixed' : 'flexible';
              const days = Array.isArray(hb.scheduleDays) ? hb.scheduleDays : [];
              return `
                <div class="card between">
                  <div>
                    <div class="small bold">${esc(hb.name)}</div>
                    <div class="tiny muted">${mode === 'fixed' ? (days.length ? `Dias fixos: ${days.join(', ')}` : 'Nenhum dia fixo marcado') : `Flexível: ${hb.weeklyGoal || 1}× na semana (sem dia fixo)`}</div>
                  </div>
                  <button type="button" class="btn btn-xs btn-ghost" data-action="studies-sub" data-sub="acervo">Ajustar</button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

export function renderEstudos() {
  const rawSub = state.subTabs.studies || 'hoje';

  if (rawSub === 'cursos' || rawSub === 'acervo') {
    const activeCourse = state.ui.activeCourseId
      ? state.courses.find(c => c.id === state.ui.activeCourseId)
      : null;
    if (activeCourse) return renderCourseDetail(activeCourse);
    return renderCoursesList();
  }

  if (rawSub === 'hobbies') return renderHobbiesSection();
  if (rawSub === 'extras') return renderExtrasSection();

  return renderStudyTodaySection();
}

/* -------------------- MODAIS -------------------- */
function openCourseModal(course, render) {
  openModal(
    course ? 'Editar Curso / Trilha' : 'Novo Curso / Trilha',
    `
      <div class="field">
        <label class="label">Nome do Curso ou Trilha</label>
        <input class="input" id="fcrs-n" value="${esc(course ? course.name : '')}" placeholder="Ex: Curso Preparatório, Desenvolvimento Web, Japonês">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Categoria</label>
          <input class="input" id="fcrs-c" value="${esc(course ? course.category : 'Carreira / Concurso')}">
        </div>
        <div class="field">
          <label class="label">Ritmo / Frequência</label>
          <input class="input" id="fcrs-s" value="${esc(course ? course.schedule : 'Diário')}">
        </div>
      </div>
      <div class="field">
        <label class="label">📁 Link da pasta de materiais no Google Drive</label>
        <input class="input" id="fcrs-d" value="${esc(course ? course.driveUrl : '')}" placeholder="https://drive.google.com/drive/folders/...">
      </div>
      <div class="field">
        <label class="label">Link da plataforma / aulas (opcional)</label>
        <input class="input" id="fcrs-p" value="${esc(course ? course.platformUrl : '')}" placeholder="https://...">
      </div>
      <div class="field mb-0">
        <label class="label">Notas da trilha</label>
        <textarea class="textarea" id="fcrs-no">${esc(course ? course.notes : '')}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fcrs-save">Salvar</button>
    `
  );

  document.getElementById('fcrs-save').onclick = () => {
    const name = document.getElementById('fcrs-n').value.trim();
    if (!name) return toast('Informe o nome do curso.', 'amber');

    const payload = {
      name,
      category: document.getElementById('fcrs-c').value.trim() || 'Curso',
      schedule: document.getElementById('fcrs-s').value.trim(),
      driveUrl: document.getElementById('fcrs-d').value.trim(),
      platformUrl: document.getElementById('fcrs-p').value.trim(),
      notes: document.getElementById('fcrs-no').value.trim()
    };

    if (course) {
      Object.assign(course, payload);
    } else {
      const id = uid('crs');
      state.courses.push({ id, ...payload, subjects: [] });
      state.ui.activeCourseId = id;
    }

    saveState();
    closeModal();
    render();
    toast('Curso salvo!', 'emerald');
  };
}

function openQuickDriveLinkModal(course, render) {
  openModal(
    `Vincular Drive — ${course.name}`,
    `
      <div class="field mb-0">
        <label class="label">Cole o link da pasta ou arquivo no Google Drive</label>
        <input class="input" id="fqd-url" value="${esc(course.driveUrl || '')}" placeholder="https://drive.google.com/...">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fqd-save">Salvar link</button>
    `
  );

  document.getElementById('fqd-save').onclick = () => {
    course.driveUrl = document.getElementById('fqd-url').value.trim();
    saveState();
    closeModal();
    render();
    toast('Link do Drive salvo!', 'emerald');
  };
}

function openSubjectModal(course, subject, render) {
  openModal(
    subject ? 'Editar Matéria' : 'Nova Matéria / Módulo',
    `
      <div class="field">
        <label class="label">Nome da Matéria</label>
        <input class="input" id="fsub-n" value="${esc(subject ? subject.name : '')}" placeholder="Ex: Direito Constitucional, Módulo 1...">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Aulas concluídas</label>
          <input class="input" type="number" min="0" id="fsub-c" value="${esc(subject ? subject.completedLessons : 0)}">
        </div>
        <div class="field">
          <label class="label">Total de aulas</label>
          <input class="input" type="number" min="1" id="fsub-t" value="${esc(subject ? subject.totalLessons : 10)}">
        </div>
      </div>
      <div class="field">
        <label class="label">📁 Link Drive / PDF desta matéria (opcional)</label>
        <input class="input" id="fsub-d" value="${esc(subject ? subject.driveUrl : '')}" placeholder="https://drive.google.com/...">
      </div>
      <div class="field mb-0">
        <label class="label">Anotação / Foco</label>
        <input class="input" id="fsub-no" value="${esc(subject ? subject.notes : '')}" placeholder="Ex: Priorizar questões da banca">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fsub-save">Salvar</button>
    `
  );

  document.getElementById('fsub-save').onclick = () => {
    const name = document.getElementById('fsub-n').value.trim();
    if (!name) return toast('Informe o nome da matéria.', 'amber');

    const totalLessons = Math.max(1, Number(document.getElementById('fsub-t').value) || 1);
    const completedLessons = Math.max(0, Math.min(totalLessons, Number(document.getElementById('fsub-c').value) || 0));
    const payload = {
      name,
      completedLessons,
      totalLessons,
      driveUrl: document.getElementById('fsub-d').value.trim(),
      notes: document.getElementById('fsub-no').value.trim()
    };

    if (subject) Object.assign(subject, payload);
    else course.subjects.push({ id: uid('sub'), ...payload });

    saveState();
    closeModal();
    render();
  };
}

function openHobbyModal(hobby, render) {
  openModal(
    hobby ? 'Editar Habilidade / Hobby' : 'Nova Habilidade / Hobby',
    `
      <div class="grid-2">
        <div class="field">
          <label class="label">Nome</label>
          <input class="input" id="fhb-n" value="${esc(hobby ? hobby.name : '')}" placeholder="Ex: Violão, Desenho, Inglês Falado">
        </div>
        <div class="field">
          <label class="label">Status</label>
          <select class="select" id="fhb-s">
            ${['Ativo', 'Leve', 'Em espera'].map(val => `<option ${hobby?.status === val ? 'selected' : ''}>${val}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Meta semanal (dias/sem)</label>
          <input class="input" type="number" min="1" max="7" id="fhb-g" value="${esc(hobby ? hobby.weeklyGoal : 3)}">
        </div>
        <div class="field">
          <label class="label">Minutos já praticados</label>
          <input class="input" type="number" min="0" id="fhb-m" value="${esc(hobby ? hobby.totalMinutes : 0)}">
        </div>
      </div>
      <div class="field">
        <label class="label">Foco atual de prática (o que treinar agora)</label>
        <input class="input" id="fhb-f" value="${esc(hobby ? hobby.currentFocus : '')}" placeholder="Ex: Troca de acordes, anatomia, improvisação">
      </div>
      <div class="grid-2">
        <div class="field mb-0">
          <label class="label">📁 Pasta no Drive (opcional)</label>
          <input class="input" id="fhb-d" value="${esc(hobby ? hobby.driveUrl : '')}" placeholder="https://drive.google.com/...">
        </div>
        <div class="field mb-0">
          <label class="label">Link de aulas / referências</label>
          <input class="input" id="fhb-r" value="${esc(hobby ? hobby.resourcesUrl : '')}" placeholder="https://...">
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fhb-save">Salvar</button>
    `
  );

  document.getElementById('fhb-save').onclick = () => {
    const name = document.getElementById('fhb-n').value.trim();
    if (!name) return;

    const payload = {
      name,
      status: document.getElementById('fhb-s').value,
      weeklyGoal: Math.max(1, Math.min(7, Number(document.getElementById('fhb-g').value) || 3)),
      totalMinutes: Math.max(0, Number(document.getElementById('fhb-m').value) || 0),
      currentFocus: document.getElementById('fhb-f').value.trim(),
      driveUrl: document.getElementById('fhb-d').value.trim(),
      resourcesUrl: document.getElementById('fhb-r').value.trim()
    };

    if (hobby) Object.assign(hobby, payload);
    else state.hobbies.push({ id: uid('hb'), practiceDates: [], note: '', ...payload });

    saveState();
    closeModal();
    render();
  };
}

function openHobbyTimerModal(hobby, render) {
  let elapsedSec = 0;
  let running = true;
  let timerId = null;

  openModal(
    `Prática — ${hobby.name}`,
    `
      <div style="text-align:center;padding:10px 0">
        ${hobby.currentFocus ? `<div class="tiny muted mb-2">Foco: ${esc(hobby.currentFocus)}</div>` : ''}
        <div class="session-timer" id="hb-timer-val" style="margin:8px 0">00:00</div>
        <div class="row" style="justify-content:center">
          <button type="button" class="btn btn-sm btn-cyan" id="hb-timer-toggle">⏸ Pausar</button>
          <button type="button" class="btn btn-sm btn-ghost" id="hb-timer-add">+5 min</button>
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="hb-timer-finish">Concluir e registrar</button>
    `,
    {
      onClose: () => {
        if (timerId) clearInterval(timerId);
      }
    }
  );

  let startMs = Date.now();
  const updateView = () => {
    const el = document.getElementById('hb-timer-val');
    if (el) el.textContent = fmtTimer(elapsedSec);
  };

  timerId = setInterval(() => {
    if (!running) return;
    elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
    updateView();
  }, 250);

  document.getElementById('hb-timer-toggle').onclick = (e) => {
    running = !running;
    if (running) startMs = Date.now() - elapsedSec * 1000;
    e.target.textContent = running ? 'Pausar' : 'Retomar';
  };
  document.getElementById('hb-timer-add').onclick = () => {
    elapsedSec += 300;
    startMs -= 300000;
    updateView();
  };
  document.getElementById('hb-timer-finish').onclick = () => {
    const mins = Math.max(1, Math.round(elapsedSec / 60));
    hobby.totalMinutes = (Number(hobby.totalMinutes) || 0) + mins;
    hobby.practiceDates = hobby.practiceDates || [];
    const today = todayISO();
    if (!hobby.practiceDates.includes(today)) hobby.practiceDates.push(today);
    markStudyToday();
    safeBeep(780, 0.16);
    saveState();
    closeModal();
    render();
    toast(`+${mins} min registrados em ${hobby.name}!`, 'emerald');
  };
}

function openExtraModal(extra, render) {
  openModal(
    extra ? 'Editar Estudo Extra' : 'Novo Estudo Extra',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fx-t" value="${esc(extra ? extra.title : '')}"></div>
      <div class="grid-2">
        <div class="field"><label class="label">Tag</label><input class="input" id="fx-g" value="${esc(extra ? extra.tag : 'Revisão')}"></div>
        <div class="field"><label class="label">Link opcional (Drive / Vídeo)</label><input class="input" id="fx-u" value="${esc(extra ? extra.url : '')}" placeholder="https://..."></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fx-save">Salvar</button>`
  );

  document.getElementById('fx-save').onclick = () => {
    const title = document.getElementById('fx-t').value.trim();
    if (!title) return;

    const payload = {
      title,
      tag: document.getElementById('fx-g').value.trim() || 'Extra',
      url: document.getElementById('fx-u').value.trim()
    };
    if (extra) Object.assign(extra, payload);
    else state.extraStudies.push({ id: uid('xe'), ...payload, done: false });

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const findCourse = (id) => state.courses.find(c => c.id === id);

const CLICK_ACTIONS = {
  'pomo-config': (_, render) => {
    playSfx('panel_open');
    openPomoConfigModal(render);
  },
  'pomo-phase': (el, render) => {
    setPomoPhase(el.dataset.phase || 'focus', true);
    haptic('light');
    render();
  },
  'pomo-toggle': (_, render) => {
    if (pomo.running) {
      pomo.remainingSec = getPomoRemainingSec();
      pomo.running = false;
      pomo.endAt = 0;
      stopPomoInterval();
      playSfx('toggle_off');
      haptic('light');
    } else {
      if (pomo.remainingSec <= 0) {
        const meta = getPomoPhaseMeta();
        pomo.totalSec = meta.minutes * 60;
        pomo.remainingSec = meta.minutes * 60;
      }
      pomo.running = true;
      pomo.endAt = Date.now() + pomo.remainingSec * 1000;
      playSfx('timer_start');
      haptic('medium');
      ensurePomoTicker(render);
    }
    render();
  },
  'pomo-reset': (_, render) => {
    setPomoPhase(pomo.phase, true);
    haptic('light');
    render();
  },
  'pomo-skip': (_, render) => {
    const meta = getPomoPhaseMeta();
    setPomoPhase(!meta.isBreak ? 'short' : 'focus', true);
    haptic('light');
    render();
  },
  'study-quick-start': () => {
    const sched = getTodayScheduledStudy();
    const mode = sched.mode && sched.mode !== 'off' ? sched.mode : (state.studyPlan?.defaultMode || 'pomodoro');
    const steps = buildStudySteps({
      courseId: sched.course?.id || '',
      subjectId: sched.subject?.id || '',
      mode,
      customTitle: ''
    });
    haptic('medium');
    startCustomSession({
      mode: 'study',
      refId: sched.course?.id || 'free',
      title: sched.course ? sched.course.name : 'Foco',
      steps
    });
  },
  'studies-sub': (el, render) => {
    state.subTabs.studies = el.dataset.sub;
    saveState();
    render();
  },
  'study-pick-mode': (el, render) => {
    state.studyPlan = state.studyPlan || {};
    state.studyPlan.defaultMode = el.dataset.mode || 'pomodoro';
    playSfx('click');
    haptic('light');
    saveState();
    render();
  },
  'course-open': (el, render) => {
    state.ui.activeCourseId = el.dataset.id;
    saveState();
    render();
  },
  'course-back': (_, render) => {
    state.ui.activeCourseId = '';
    saveState();
    render();
  },
  'course-add': (_, render) => openCourseModal(null, render),
  'course-edit': (el, render) => openCourseModal(findCourse(el.dataset.id), render),
  'course-link-drive': (el, render) => {
    const course = findCourse(el.dataset.id);
    if (course) openQuickDriveLinkModal(course, render);
  },
  'course-del': (el, render) => {
    confirmModal('Excluir Curso', 'Remover este curso e todas as suas matérias?', () => {
      state.courses = state.courses.filter(c => c.id !== el.dataset.id);
      if (state.ui.activeCourseId === el.dataset.id) state.ui.activeCourseId = '';
      saveState();
      render();
    });
  },
  'subject-add': (el, render) => {
    const course = findCourse(el.dataset.cid);
    if (course) openSubjectModal(course, null, render);
  },
  'subject-edit': (el, render) => {
    const course = findCourse(el.dataset.cid);
    const subject = course?.subjects.find(s => s.id === el.dataset.sid);
    if (course && subject) openSubjectModal(course, subject, render);
  },
  'subject-del': (el, render) => {
    const course = findCourse(el.dataset.cid);
    if (!course) return;
    const idx = course.subjects.findIndex(s => s.id === el.dataset.sid);
    if (idx < 0) return;
    const [removed] = course.subjects.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removida`, () => {
      course.subjects.splice(Math.min(idx, course.subjects.length), 0, removed);
      saveState();
      render();
    });
  },
  'subject-step': (el, render) => {
    const course = findCourse(el.dataset.cid);
    const subject = course?.subjects.find(s => s.id === el.dataset.sid);
    if (!subject) return;
    const delta = Number(el.dataset.delta) || 0;
    const tot = Math.max(1, Number(subject.totalLessons) || 1);
    const prev = Number(subject.completedLessons) || 0;
    subject.completedLessons = Math.max(0, Math.min(tot, prev + delta));
    if (delta > 0) {
      markStudyToday();
      if (subject.completedLessons >= tot && prev < tot) {
        safeBeep(860, 0.2);
        const courseStats = getCourseStats(course);
        toast(
          courseStats.completed
            ? `★ Trilha "${course.name}" concluída!`
            : `★ Matéria "${subject.name}" dominada!`,
          'emerald'
        );
      }
    }
    saveState();
    render();
  },
  'subject-master': (el, render) => {
    const course = findCourse(el.dataset.cid);
    const subject = course?.subjects.find(s => s.id === el.dataset.sid);
    if (!subject) return;
    subject.completedLessons = Math.max(1, Number(subject.totalLessons) || 1);
    markStudyToday();
    safeBeep(860, 0.2);
    saveState();
    render();
    const courseStats = getCourseStats(course);
    toast(
      courseStats.completed ? `★ Trilha "${course.name}" concluída!` : `★ "${subject.name}" dominada!`,
      'emerald'
    );
  },
  'hobby-add': (_, render) => openHobbyModal(null, render),
  'hobby-edit': (el, render) => openHobbyModal(state.hobbies.find(x => x.id === el.dataset.id), render),
  'hobby-del': (el, render) => {
    const idx = state.hobbies.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.hobbies.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removido`, () => {
      state.hobbies.splice(Math.min(idx, state.hobbies.length), 0, removed);
      saveState();
      render();
    });
  },
  'hobby-sched-mode': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (!hobby) return;
    hobby.scheduleMode = el.dataset.mode === 'fixed' ? 'fixed' : 'flexible';
    playSfx('click');
    saveState();
    render();
  },
  'hobby-goal-step': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (!hobby) return;
    hobby.weeklyGoal = Math.max(1, Math.min(7, (Number(hobby.weeklyGoal) || 1) + Number(el.dataset.delta)));
    playSfx('click');
    saveState();
    render();
  },
  'hobby-toggle-sched-day': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (!hobby) return;
    hobby.scheduleMode = 'fixed';
    hobby.scheduleDays = Array.isArray(hobby.scheduleDays) ? hobby.scheduleDays : [];
    const day = el.dataset.day;
    const idx = hobby.scheduleDays.indexOf(day);
    if (idx >= 0) hobby.scheduleDays.splice(idx, 1);
    else hobby.scheduleDays.push(day);
    if (hobby.scheduleDays.length > 0) hobby.weeklyGoal = hobby.scheduleDays.length;
    playSfx('click');
    saveState();
    render();
  },
  'hobby-toggle-date': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (!hobby) return;
    const date = el.dataset.date;
    hobby.practiceDates = hobby.practiceDates || [];
    const idx = hobby.practiceDates.indexOf(date);
    if (idx >= 0) {
      hobby.practiceDates.splice(idx, 1);
    } else {
      hobby.practiceDates.push(date);
      if (date === todayISO()) markStudyToday();
    }
    saveState();
    render();
  },
  'hobby-log-min': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (!hobby) return;
    const mins = Number(el.dataset.min) || 15;
    hobby.totalMinutes = (Number(hobby.totalMinutes) || 0) + mins;
    hobby.practiceDates = hobby.practiceDates || [];
    const today = todayISO();
    if (!hobby.practiceDates.includes(today)) hobby.practiceDates.push(today);
    markStudyToday();
    safeBeep(720, 0.1);
    saveState();
    render();
    toast(`+${mins} min em ${hobby.name}!`, 'emerald');
  },
  'hobby-timer': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (hobby) openHobbyTimerModal(hobby, render);
  },
  'extra-toggle': (el, render) => {
    const extra = state.extraStudies.find(x => x.id === el.dataset.id);
    if (!extra) return;
    extra.done = !extra.done;
    if (extra.done) markStudyToday();
    saveState();
    render();
  },
  'extra-add': (_, render) => openExtraModal(null, render),
  'extra-edit': (el, render) => openExtraModal(state.extraStudies.find(x => x.id === el.dataset.id), render),
  'study-open-session': (el) => openStudySessionModal(el?.dataset?.cid || ''),
  'extra-del': (el, render) => {
    const idx = state.extraStudies.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.extraStudies.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      state.extraStudies.splice(Math.min(idx, state.extraStudies.length), 0, removed);
      saveState();
      render();
    });
  }
};

export function handleEstudosClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleEstudosChange(act, el, render) {
  if (act === 'study-sched-course' || act === 'study-sched-mode') {
    const day = el.dataset.day;
    state.studyWeekSchedule = state.studyWeekSchedule || {};
    state.studyWeekSchedule[day] = state.studyWeekSchedule[day] || { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' };
    if (act === 'study-sched-course') {
      state.studyWeekSchedule[day].courseId = el.value;
      if (el.value === 'off') state.studyWeekSchedule[day].mode = 'off';
      else if (state.studyWeekSchedule[day].mode === 'off') state.studyWeekSchedule[day].mode = 'pomodoro';
    } else {
      state.studyWeekSchedule[day].mode = el.value;
    }
    saveState();
    playSfx('click');
    render();
    return true;
  }
  return false;
}
