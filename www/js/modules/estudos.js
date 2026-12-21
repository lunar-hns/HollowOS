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
  toast,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { safeBeep } from '../services/timer.js';
import { playSfx } from '../services/sound.js';
import { startCustomSession } from '../services/session.js';
import { STUDY_MODES, getTodayScheduledStudy, buildStudySteps } from '../services/sessionBuilders.js';
import { tabGearButton } from '../services/tabConfig.js';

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
      ${tabGearButton('03')}
    </div>
  `;
}

function renderStudyTodaySection() {
  const today = todayISO();
  const todayDay = todayDayPT();
  const sched = getTodayScheduledStudy();
  const doneToday = !!state.tracker.history?.[today]?.study;
  const openExtras = (state.extraStudies || []).filter(e => !e.done);
  const fixedTodayHobbies = (state.hobbies || []).filter(h => h.scheduleMode === 'fixed' && Array.isArray(h.scheduleDays) && h.scheduleDays.includes(todayDay));
  const flexHobbies = (state.hobbies || []).filter(h => h.scheduleMode !== 'fixed');

  return `
    <section class="panel panel-hero">
      <div class="between mb-2">
        <div>
          <div class="sec-kicker">Plano de Estudos · ${todayDay}</div>
          <div class="sec-title">
            ${sched.isOff
              ? 'Dia livre de estudos'
              : (sched.course ? `${esc(sched.course.name)}${sched.subject ? ` · ${esc(sched.subject.name)}` : ''}` : 'Sessão de Foco Livre')
            }
          </div>
          <div class="tiny muted">
            ${sched.subject ? `Progresso na matéria: ${sched.subject.completedLessons || 0}/${sched.subject.totalLessons || 0} aulas` : (STUDY_MODES[sched.mode]?.label || 'Pomodoro')}
          </div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="study-open-session">${icon('play', 12)} Iniciar Foco</button>
          ${sched.course && sched.subject ? `<button type="button" class="btn btn-sm btn-cyan" data-action="subject-step" data-cid="${esc(sched.course.id)}" data-sid="${esc(sched.subject.id)}" data-delta="1">+1 Aula</button>` : ''}
          ${sched.course?.driveUrl ? `<a class="btn btn-xs btn-ghost" href="${esc(safeHref(sched.course.driveUrl))}" target="_blank" rel="noopener noreferrer">📁 Drive ↗</a>` : ''}
          ${doneToday ? `<span class="badge badge-emerald">Estudado hoje ✓</span>` : ''}
        </div>
      </div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="between mb-2">
          <div class="sec-title">Hobbies de Hoje</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="studies-sub" data-sub="acervo">Ver todos →</button>
        </div>
        <div class="col" style="gap:6px">
          ${[...fixedTodayHobbies, ...flexHobbies].slice(0, 4).map(hb => {
            const st = getHobbyStats(hb);
            return `
              <div class="card ${st.doneToday ? 'done-card' : ''} between" style="padding:9px 10px">
                <div>
                  <div class="small bold">${esc(hb.name)} ${hb.scheduleMode === 'fixed' ? '<span class="badge badge-amber">Hoje</span>' : '<span class="tiny dim">flexível</span>'}</div>
                  <div class="tiny muted">${st.weekCount}/${hb.weeklyGoal || 1}× na semana · ${fmtMinutesHours(hb.totalMinutes)}</div>
                </div>
                <div class="row" style="gap:4px">
                  <button type="button" class="btn btn-xs btn-cyan" data-action="hobby-log-min" data-id="${esc(hb.id)}" data-min="15">+15m</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-action="hobby-timer" data-id="${esc(hb.id)}">⏱</button>
                </div>
              </div>
            `;
          }).join('') || `<p class="tiny muted">Nenhum hobby cadastrado no Acervo.</p>`}
        </div>
      </section>

      <section class="panel">
        <div class="between mb-2">
          <div class="sec-title">Revisões & Extras Pendentes</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="extra-add">+ Extra</button>
        </div>
        <div class="col" style="gap:6px">
          ${openExtras.map(ex => `
            <button type="button" class="sub-row" data-action="extra-toggle" data-id="${esc(ex.id)}" style="justify-content:space-between;width:100%">
              <span class="row"><span class="chk" style="width:15px;height:15px" aria-hidden="true"></span><span class="small">${esc(ex.title)}</span></span>
              <span class="tiny dim">${esc(ex.tag)}</span>
            </button>
          `).join('') || `<p class="tiny muted">Sem revisões avulsas pendentes hoje.</p>`}
        </div>
      </section>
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

/* -------------------- RENDER: CURSOS & MATÉRIAS -------------------- */
function renderCourseDetail(course) {
  const stats = getCourseStats(course);
  const driveHref = safeHref(course.driveUrl);
  const platHref = safeHref(course.platformUrl);

  return `
    <section class="panel">
      <div class="between mb-3">
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-ghost" data-action="course-back">← Voltar</button>
          <div>
            <div class="sec-kicker">${esc(course.category || 'Trilha de Estudo')}${course.schedule ? ` · ${esc(course.schedule)}` : ''}</div>
            <div class="sec-title">
              ${esc(course.name)}
              ${stats.completed ? `<span class="badge badge-emerald">Trilha Concluída ★</span>` : ''}
            </div>
          </div>
        </div>
        <div class="row-wrap">
          ${driveHref
            ? `<a class="btn btn-sm btn-cyan" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">📁 Materiais Drive ↗</a>`
            : `<button type="button" class="btn btn-sm btn-ghost" data-action="course-link-drive" data-id="${esc(course.id)}">+ Link Drive</button>`
          }
          ${platHref ? `<a class="btn btn-sm btn-ghost" href="${esc(platHref)}" target="_blank" rel="noopener noreferrer">Abrir Curso ↗</a>` : ''}
          <button type="button" class="btn btn-icon" data-action="course-edit" data-id="${esc(course.id)}" aria-label="Editar curso">✎</button>
        </div>
      </div>

      ${course.notes ? `<p class="small muted mb-3">${esc(course.notes)}</p>` : ''}

      <div class="kpi-strip mb-4">
        <div class="kpi-cell">
          <span class="kpi-label">Progresso Geral</span>
          <span class="kpi-val primary">${stats.pct}%</span>
          <div class="prog"><i style="width:${stats.pct}%"></i></div>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Matérias Dominadas</span>
          <span class="kpi-val ${stats.completed ? 'primary' : ''}">${stats.masteredSubjects} / ${stats.totalSubjects}</span>
          <span class="tiny dim mono">Complete todas p/ concluir trilha</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Aulas Concluídas</span>
          <span class="kpi-val">${stats.completedLessons} / ${stats.totalLessons}</span>
          <span class="tiny dim mono">Avanço automático</span>
        </div>
      </div>

      <div class="between mb-3">
        <div class="label" style="margin:0">Matérias / Módulos</div>
        <button type="button" class="btn btn-sm btn-primary" data-action="subject-add" data-cid="${esc(course.id)}">+ Matéria</button>
      </div>

      <div class="col">
        ${(course.subjects || []).map(sub => {
          const tot = Math.max(1, Number(sub.totalLessons) || 1);
          const done = Math.max(0, Math.min(tot, Number(sub.completedLessons) || 0));
          const subPct = Math.round((done / tot) * 100);
          const mastered = done >= tot;
          const subDrive = safeHref(sub.driveUrl);

          return `
            <div class="card ${mastered ? 'done-card' : ''} col" style="gap:8px">
              <div class="between">
                <div class="flex-1">
                  <div class="row-wrap">
                    <strong class="small">${esc(sub.name)}</strong>
                    ${mastered
                      ? `<span class="badge badge-emerald">Dominada ★</span>`
                      : `<span class="badge">${done}/${tot} aulas (${subPct}%)</span>`
                    }
                  </div>
                  ${sub.notes ? `<div class="tiny muted mt-1">${esc(sub.notes)}</div>` : ''}
                </div>

                <div class="row" style="gap:4px">
                  ${subDrive ? `<a class="btn btn-xs btn-cyan" href="${esc(subDrive)}" target="_blank" rel="noopener noreferrer">📁 Drive</a>` : ''}
                  <button type="button" class="btn btn-icon" data-action="subject-edit" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" aria-label="Editar matéria">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="subject-del" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" aria-label="Excluir matéria">✕</button>
                </div>
              </div>

              <div class="row" style="gap:8px">
                <div class="prog flex-1"><i style="width:${subPct}%"></i></div>
                <button type="button" class="btn btn-xs btn-ghost" data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="-1" aria-label="Menos 1 aula">−1</button>
                <button type="button" class="btn btn-xs btn-primary" data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="1" aria-label="Mais 1 aula">+1 aula</button>
                ${!mastered ? `<button type="button" class="btn btn-xs btn-cyan" data-action="subject-master" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" title="Marcar todas as aulas como concluídas">Dominar</button>` : ''}
              </div>
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhuma matéria adicionada ainda. Clique em "+ Matéria" para começar.</p>`}
      </div>
    </section>
  `;
}

function renderCoursesList() {
  const todaySched = getTodayScheduledStudy();
  const todayText = todaySched.isOff
    ? `Hoje (${todaySched.day}): Dia livre de estudos`
    : (todaySched.course
        ? `Hoje (${todaySched.day}): ${todaySched.course.name}${todaySched.subject ? ` · ${todaySched.subject.name}` : ''}`
        : `Hoje (${todaySched.day}): Foco livre (${STUDY_MODES[todaySched.mode]?.label || 'Pomodoro'})`);

  return `
    <section class="panel panel-hero" style="padding:14px 16px">
      <div class="between">
        <div>
          <div class="sec-kicker">Sessão de Foco & Estudos</div>
          <div class="sec-title">${esc(todayText)}</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="study-open-session">${icon('play', 12)} Iniciar Foco</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="course-add">+ Novo Curso</button>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Cursos → Matérias → Aulas → Domínio</div>
          <div class="sec-title">Trilhas & Cursos</div>
        </div>
      </div>

      <div class="grid-2">
        ${state.courses.map(course => {
          const stats = getCourseStats(course);
          const driveHref = safeHref(course.driveUrl);
          return `
            <div class="card ${stats.completed ? 'done-card' : ''} col" style="gap:10px">
              <div class="between" style="align-items:flex-start">
                <button type="button" class="col flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:3px" data-action="course-open" data-id="${esc(course.id)}">
                  <div class="row-wrap">
                    <span class="tiny mono dim">${esc(course.category || 'Curso')}</span>
                    ${stats.completed ? `<span class="badge badge-emerald">Concluído ★</span>` : ''}
                  </div>
                  <strong class="small" style="font-size:14px">${esc(course.name)}</strong>
                  <span class="tiny muted">${esc(course.schedule || 'Ritmo livre')} · ${stats.masteredSubjects}/${stats.totalSubjects} matérias dominadas</span>
                </button>
                <div class="row" style="gap:0">
                  <button type="button" class="btn btn-icon" data-action="course-edit" data-id="${esc(course.id)}" aria-label="Editar curso">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="course-del" data-id="${esc(course.id)}" aria-label="Excluir curso">✕</button>
                </div>
              </div>

              <div>
                <div class="between tiny mono muted mb-1">
                  <span>${stats.completedLessons} de ${stats.totalLessons} aulas</span>
                  <span class="primary">${stats.pct}%</span>
                </div>
                <div class="prog"><i style="width:${stats.pct}%"></i></div>
              </div>

              <div class="between">
                <div class="row-wrap">
                  ${driveHref
                    ? `<a class="btn btn-xs btn-cyan" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">📁 Drive ↗</a>`
                    : `<button type="button" class="btn btn-xs btn-ghost" data-action="course-link-drive" data-id="${esc(course.id)}">+ Drive</button>`
                  }
                </div>
                <button type="button" class="btn btn-xs btn-primary" data-action="course-open" data-id="${esc(course.id)}">Abrir matérias →</button>
              </div>
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhum curso cadastrado. Crie seu primeiro curso ou trilha de estudo!</p>`}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: HOBBIES & HABILIDADES -------------------- */
function renderHobbiesSection() {
  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Constância + Prática Deliberada</div>
          <div class="sec-title">Hobbies & Habilidades</div>
          <div class="sec-sub">Habilidades crescem com consistência semanal e horas de prática — sem culpa nos dias corridos.</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="hobby-add">+ Habilidade</button>
      </div>

      <div class="grid-2">
        ${state.hobbies.map(hobby => {
          const stats = getHobbyStats(hobby);
          const goal = Math.max(1, Number(hobby.weeklyGoal) || 3);
          const goalHit = stats.weekCount >= goal;
          const driveHref = safeHref(hobby.driveUrl);
          const resHref = safeHref(hobby.resourcesUrl);
          const schedMode = hobby.scheduleMode === 'fixed' ? 'fixed' : 'flexible';
          const schedDays = Array.isArray(hobby.scheduleDays) ? hobby.scheduleDays : [];
          const isPlannedToday = schedMode === 'fixed' && schedDays.includes(todayDayPT());

          return `
            <div class="card ${stats.doneToday ? 'done-card' : ''} col" style="gap:10px">
              <div class="between" style="align-items:flex-start">
                <div>
                  <div class="row-wrap">
                    <strong class="small" style="font-size:14px">${esc(hobby.name)}</strong>
                    <span class="badge ${hobby.status === 'Ativo' ? 'badge-cyan' : ''}">${esc(hobby.status)}</span>
                    <span class="badge">${esc(stats.level.tier)}</span>
                    ${isPlannedToday && !stats.doneToday ? `<span class="badge badge-amber">Hoje é dia</span>` : ''}
                  </div>
                  <div class="tiny mono muted mt-1">
                    Total: <strong class="primary">${fmtMinutesHours(hobby.totalMinutes)}</strong>
                    · Semana: <strong class="${goalHit ? 'primary' : ''}">${stats.weekCount}/${goal}x</strong>
                    ${stats.streak > 0 ? ` · 🔥 ${stats.streak}d` : ''}
                  </div>
                </div>
                <div class="row" style="gap:0">
                  <button type="button" class="btn btn-icon" data-action="hobby-edit" data-id="${esc(hobby.id)}" aria-label="Editar hobby">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="hobby-del" data-id="${esc(hobby.id)}" aria-label="Excluir hobby">✕</button>
                </div>
              </div>

              ${hobby.currentFocus ? `
                <div class="tiny muted" style="border-left:2px solid var(--primary-line);padding-left:8px">
                  <span class="dim mono">FOCO ATUAL:</span> ${esc(hobby.currentFocus)}
                </div>
              ` : ''}

              <!-- Frequência opcional: Flexível (sem dia fixo) ou Dias Fixos -->
              <div class="col" style="gap:6px">
                <div class="between">
                  <span class="tiny dim mono">FREQUÊNCIA NA SEMANA</span>
                  <div class="row" style="gap:4px">
                    <button type="button" class="btn btn-xs ${schedMode === 'flexible' ? 'btn-cyan' : 'btn-ghost'}" data-action="hobby-sched-mode" data-id="${esc(hobby.id)}" data-mode="flexible">Flexível</button>
                    <button type="button" class="btn btn-xs ${schedMode === 'fixed' ? 'btn-cyan' : 'btn-ghost'}" data-action="hobby-sched-mode" data-id="${esc(hobby.id)}" data-mode="fixed">Dias fixos</button>
                  </div>
                </div>
                ${schedMode === 'fixed' ? `
                  <div class="row" style="gap:4px">
                    ${DAYS_PT.map(d => {
                      const active = schedDays.includes(d);
                      return `
                        <button
                          type="button"
                          class="btn btn-xs ${active ? 'btn-primary' : 'btn-ghost'}"
                          style="flex:1;padding:4px 2px;font-size:10px"
                          data-action="hobby-toggle-sched-day"
                          data-id="${esc(hobby.id)}"
                          data-day="${d}"
                          aria-pressed="${active}"
                        >${d}</button>
                      `;
                    }).join('')}
                  </div>
                ` : `
                  <div class="between" style="padding:5px 8px;background:var(--bg);border:1px solid var(--border-soft);border-radius:var(--radius)">
                    <span class="tiny muted">Sem dia fixo — meta livre: <strong class="primary">${goal}× na semana</strong></span>
                    <div class="row" style="gap:4px">
                      <button type="button" class="btn btn-xs btn-ghost" data-action="hobby-goal-step" data-id="${esc(hobby.id)}" data-delta="-1">−</button>
                      <button type="button" class="btn btn-xs btn-ghost" data-action="hobby-goal-step" data-id="${esc(hobby.id)}" data-delta="1">+</button>
                    </div>
                  </div>
                `}
              </div>

              <!-- Últimos 7 dias clicáveis -->
              <div>
                <div class="tiny dim mono mb-1">ÚLTIMOS 7 DIAS (TOQUE PARA MARCAR)</div>
                <div class="row" style="gap:6px">
                  ${stats.last7.map(date => {
                    const active = stats.dates.includes(date);
                    return `
                      <button
                        type="button"
                        class="t-dot ${active ? 'on' : ''}"
                        style="width:auto;flex:1;height:26px;font-size:10px;color:${active ? 'var(--primary-fg)' : 'var(--dim)'}"
                        data-action="hobby-toggle-date"
                        data-id="${esc(hobby.id)}"
                        data-date="${date}"
                        title="${fmtShortDate(date)}"
                      >${date.slice(8, 10)}</button>
                    `;
                  }).join('')}
                </div>
              </div>

              <!-- Ações rápidas de prática -->
              <div class="row-wrap">
                <button type="button" class="btn btn-xs btn-primary" data-action="hobby-timer" data-id="${esc(hobby.id)}">⏱ Praticar</button>
                <button type="button" class="btn btn-xs btn-cyan" data-action="hobby-log-min" data-id="${esc(hobby.id)}" data-min="15">+15m</button>
                <button type="button" class="btn btn-xs btn-ghost" data-action="hobby-log-min" data-id="${esc(hobby.id)}" data-min="30">+30m</button>
                <button type="button" class="btn btn-xs btn-ghost" data-action="hobby-log-min" data-id="${esc(hobby.id)}" data-min="60">+1h</button>
                ${driveHref ? `<a class="btn btn-xs btn-ghost" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">📁 Drive</a>` : ''}
                ${resHref ? `<a class="btn btn-xs btn-ghost" href="${esc(resHref)}" target="_blank" rel="noopener noreferrer">Referências ↗</a>` : ''}
              </div>
            </div>
          `;
        }).join('') || `<p class="small muted">Adicione um hobby ou habilidade que você quer evoluir com constância.</p>`}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: EXTRAS -------------------- */
function renderExtrasSection() {
  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Avulsos & Revisões</div>
          <div class="sec-title">Estudos Extras</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="extra-add">+ Extra</button>
      </div>

      <div class="col">
        ${state.extraStudies.map(extra => {
          const href = safeHref(extra.url);
          return `
            <div class="card ${extra.done ? 'done-card' : ''} between">
              <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:9px" data-action="extra-toggle" data-id="${esc(extra.id)}">
                <span class="chk ${extra.done ? 'on' : ''}" aria-hidden="true">${extra.done ? '✓' : ''}</span>
                <div>
                  <div class="small ${extra.done ? 'strike' : ''}">${esc(extra.title)}</div>
                  <div class="tiny dim">${esc(extra.tag)}</div>
                </div>
              </button>
              <div class="row" style="gap:4px">
                ${href ? `<a class="btn btn-xs btn-cyan" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>` : ''}
                <button type="button" class="btn btn-icon" data-action="extra-edit" data-id="${esc(extra.id)}" aria-label="Editar extra">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="extra-del" data-id="${esc(extra.id)}" aria-label="Excluir extra">✕</button>
              </div>
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhum estudo extra pendente.</p>`}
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
        <div>
          <div class="sec-kicker">Automático na sua rotina & sessão de foco</div>
          <div class="sec-title">Agenda Semanal de Estudos</div>
          <div class="sec-sub">Escolha qual curso/trilha (ou dia livre) estudar em cada dia da semana.</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="study-open-session">${icon('play', 12)} Estudar Agora</button>
      </div>

      <div class="grid-7">
        ${DAYS_PT.map(day => {
          const entry = sched[day] || { courseId: '', mode: 'pomodoro' };
          const isToday = day === todayDay;
          return `
            <div class="day-col" style="${isToday ? 'border-color:var(--primary)' : ''}">
              <h4>${day}${isToday ? ' · Hoje' : ''}</h4>
              <span class="slot-lbl">Curso / Trilha</span>
              <select class="select tiny" style="padding:4px" aria-label="Curso de ${day}" data-action="study-sched-course" data-day="${day}">
                <option value="off" ${entry.courseId === 'off' ? 'selected' : ''}>Folga / Livre</option>
                <option value="" ${entry.courseId === '' ? 'selected' : ''}>Automático (1º curso)</option>
                ${courses.map(c => `<option value="${esc(c.id)}" ${entry.courseId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              <span class="slot-lbl">Ritmo</span>
              <select class="select tiny" style="padding:4px" aria-label="Ritmo de ${day}" data-action="study-sched-mode" data-day="${day}">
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
  const sub = rawSub === 'agenda' ? 'agenda' : (rawSub === 'hoje' ? 'hoje' : 'acervo');
  const nav = renderSubNav(sub);

  if (sub === 'hoje') return nav + renderStudyTodaySection();
  if (sub === 'agenda') return nav + renderStudyAgendaSection();

  const activeCourse = state.ui.activeCourseId
    ? state.courses.find(c => c.id === state.ui.activeCourseId)
    : null;

  if (activeCourse) return nav + renderCourseDetail(activeCourse);

  return nav + renderCoursesList() + renderHobbiesSection() + renderExtrasSection();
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

  const updateView = () => {
    const el = document.getElementById('hb-timer-val');
    if (el) el.textContent = fmtTimer(elapsedSec);
  };

  timerId = setInterval(() => {
    if (!running) return;
    elapsedSec++;
    updateView();
  }, 1000);

  document.getElementById('hb-timer-toggle').onclick = (e) => {
    running = !running;
    e.target.textContent = running ? '⏸ Pausar' : '▶ Retomar';
  };
  document.getElementById('hb-timer-add').onclick = () => {
    elapsedSec += 300;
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
  'studies-sub': (el, render) => {
    state.subTabs.studies = el.dataset.sub;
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
    course.subjects = course.subjects.filter(s => s.id !== el.dataset.sid);
    saveState();
    render();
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
    state.hobbies = state.hobbies.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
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
    state.extraStudies = state.extraStudies.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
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
