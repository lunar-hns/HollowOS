import { state, saveState } from '../state.js';
import { esc, safeHref, safeImageUrl, extractYouTubeId, todayISO, fmtTimer, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { closeModal } from '../ui.js';
import { playSfx, playBreathCue } from './sound.js';
import { applyTaskSync } from './sync.js';
import { renderExerciseDemoBlock, preloadExerciseMedia, upgradeExerciseGifInDom } from './exerciseDemos.js';
import { isMusicPlaying, getMusicTitle, toggleQuickMusic, openMusicModal } from './musicPlayer.js';
import {
  buildBodyMindSteps,
  getTodayScheduledStudy,
  buildStudySteps,
  isTaskActiveToday,
  getRoutedItemsForRoutine
} from './sessionBuilders.js';

/* -------------------- GUIA EMBUTIDO DE MEDITAÇÃO & RESPIRAÇÃO -------------------- */
export const MIND_GUIDES_HTML = `
  <div class="col" style="text-align:left;gap:8px">
    <details class="card" open>
      <summary class="small bold primary" style="cursor:pointer">O que realmente funciona na meditação</summary>
      <ul class="tiny muted mt-2" style="padding-left:16px;line-height:1.6">
        <li><strong>Não tente "zerar" a mente:</strong> o exercício é perceber que se distraiu e voltar gentilmente à respiração. Cada retorno é uma "repetição" de foco.</li>
        <li><strong>Postura confortável e alerta:</strong> coluna alongada sem rigidez, ombros soltos, mandíbula relaxada.</li>
        <li><strong>Curto e consistente ganha:</strong> 3 a 5 minutos todos os dias mudam muito mais do que 40 minutos uma vez por mês.</li>
      </ul>
    </details>
    <details class="card">
      <summary class="small bold" style="cursor:pointer">Técnicas de Respiração Rápidas</summary>
      <ul class="tiny muted mt-2" style="padding-left:16px;line-height:1.6">
        <li><strong>Box Breathing (4-4-4-4):</strong> inspira 4s, segura 4s, expira 4s, pausa 4s. Equilíbrio imediato.</li>
        <li><strong>4-7-8 Relaxante:</strong> inspira 4s, segura 7s, expira lento em 8s. Reduz ansiedade e aceleração.</li>
        <li><strong>Suspiro Fisiológico:</strong> duas inspirações curtas pelo nariz + expiração longa pela boca.</li>
      </ul>
    </details>
  </div>
`;

/* -------------------- ESTADO DA SESSÃO ZEN -------------------- */
export const session = {
  active: false,
  mode: 'routine', // 'routine' | 'workout' | 'study' | 'mind' | 'stretch'
  refId: null,
  title: '',
  steps: [],
  idx: 0,
  secLeft: 0,
  secTotal: 0,
  stopwatchSec: 0,
  running: false,
  finished: false,
  checklistOpen: false,
  stepsDrawerOpen: false,
  timerId: null,
  breath: {
    phaseIdx: 0,
    phaseSecLeft: 0,
    cycle: 1,
    totalCycles: 1,
    phases: []
  }
};

/* -------------------- CONTROLE DE TIMER & ATUALIZAÇÃO IN-PLACE (ZERO FLICKER/TRAVAMENTO) -------------------- */
function clearSessionTimer() {
  if (session.timerId) {
    clearInterval(session.timerId);
    session.timerId = null;
  }
  session.running = false;
  syncSessionTimerButtonDom();
}

function syncSessionTimerButtonDom() {
  const btn = document.getElementById('sess-toggle-btn');
  if (btn) {
    btn.textContent = session.running ? '⏸ Pausar' : '▶ Iniciar';
  }
}

function syncSessionMusicDom() {
  const pill = document.getElementById('zen-music-pill');
  if (!pill) return;
  const playing = isMusicPlaying();
  const title = getMusicTitle();
  pill.innerHTML = `
    <div class="eq-bars ${playing ? 'playing primary' : 'muted'}" aria-hidden="true"><span></span><span></span><span></span></div>
    <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 5px" data-action="session-music-toggle">
      ${playing ? `■ ${esc(title.slice(0, 14))}` : '▶ Lo-fi'}
    </button>
    <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 5px" data-action="session-music-picker" title="Escolher playlist / MP3">♪</button>
  `;
}

function initBreathState(pattern) {
  const phases = [];
  if (Number(pattern.inhale) > 0) phases.push({ label: 'Inspire', dur: Number(pattern.inhale), cls: 'inhale' });
  if (Number(pattern.hold1) > 0) phases.push({ label: 'Segure', dur: Number(pattern.hold1), cls: 'hold' });
  if (Number(pattern.exhale) > 0) phases.push({ label: 'Expire', dur: Number(pattern.exhale), cls: 'exhale' });
  if (Number(pattern.hold2) > 0) phases.push({ label: 'Pausa', dur: Number(pattern.hold2), cls: 'pause' });
  if (!phases.length) phases.push({ label: 'Inspire', dur: 4, cls: 'inhale' }, { label: 'Expire', dur: 4, cls: 'exhale' });

  session.breath = {
    phaseIdx: 0,
    phaseSecLeft: phases[0].dur,
    cycle: 1,
    totalCycles: Math.max(1, Number(pattern.cycles) || 5),
    phases
  };
}

function updateBreathDom() {
  const phase = session.breath.phases[session.breath.phaseIdx];
  const circle = document.getElementById('breath-circle');
  const lbl = document.getElementById('breath-phase-lbl');
  const sec = document.getElementById('breath-phase-sec');
  const cyc = document.getElementById('breath-cycle-lbl');
  if (!phase) return;
  if (circle) circle.className = `breath-circle ${phase.cls}`;
  if (lbl) lbl.textContent = phase.label;
  if (sec) sec.textContent = `${session.breath.phaseSecLeft}s`;
  if (cyc) cyc.textContent = `Ciclo ${session.breath.cycle} de ${session.breath.totalCycles}`;
}

function updateTimerDom() {
  const step = session.steps[session.idx];
  const timerEl = document.getElementById('sess-timer-val');
  const barEl = document.getElementById('sess-timer-bar');

  if (step?.stopwatch) {
    if (timerEl) timerEl.textContent = fmtTimer(session.stopwatchSec);
    return;
  }

  if (timerEl) {
    timerEl.textContent = fmtTimer(session.secLeft);
    timerEl.classList.toggle('urgent', session.secLeft <= 10 && session.secLeft > 0);
  }
  if (barEl && session.secTotal > 0) {
    const pct = Math.round(((session.secTotal - session.secLeft) / session.secTotal) * 100);
    barEl.style.width = `${pct}%`;
  }
}

function startSessionTimer() {
  clearSessionTimer();
  const step = session.steps[session.idx];
  if (!step) return;

  if (step.kind === 'breathing') {
    session.running = true;
    syncSessionTimerButtonDom();
    const curPhase = session.breath.phases[session.breath.phaseIdx];
    if (curPhase) playBreathCue(curPhase.cls, curPhase.dur);

    session.timerId = setInterval(() => {
      if (!session.active || session.finished) {
        clearSessionTimer();
        return;
      }
      session.breath.phaseSecLeft--;
      if (session.breath.phaseSecLeft <= 0) {
        session.breath.phaseIdx++;
        if (session.breath.phaseIdx >= session.breath.phases.length) {
          session.breath.phaseIdx = 0;
          session.breath.cycle++;
          if (session.breath.cycle > session.breath.totalCycles) {
            clearSessionTimer();
            playSfx('complete');
            toast('Respiração concluída!', 'emerald');
            return;
          }
        }
        const nextPhase = session.breath.phases[session.breath.phaseIdx];
        session.breath.phaseSecLeft = nextPhase.dur;
        playBreathCue(nextPhase.cls, nextPhase.dur);
      }
      updateBreathDom();
    }, 1000);
    return;
  }

  if (step.stopwatch) {
    session.running = true;
    syncSessionTimerButtonDom();
    session.timerId = setInterval(() => {
      if (!session.active || session.finished) {
        clearSessionTimer();
        return;
      }
      session.stopwatchSec++;
      updateTimerDom();
    }, 1000);
    return;
  }

  if (session.secLeft <= 0) return;

  session.running = true;
  syncSessionTimerButtonDom();
  session.timerId = setInterval(() => {
    if (!session.active || session.finished) {
      clearSessionTimer();
      return;
    }
    session.secLeft = Math.max(0, session.secLeft - 1);
    updateTimerDom();

    if (session.secLeft === 0) {
      clearSessionTimer();
      if (step.kind === 'guided-cue') {
        playSfx('calm');
        // Em meditação guiada, avança suavemente para a próxima orientação
        if (session.idx + 1 < session.steps.length && session.steps[session.idx + 1].kind === 'guided-cue') {
          loadSessionStep(session.idx + 1);
          return;
        }
      } else {
        playSfx('alarm');
      }
      toast('Tempo da etapa concluído!', 'emerald');
    }
  }, 1000);
}

/* -------------------- INÍCIO & EXPANSÃO DE ROTINAS + SESSÕES EMBUTIDAS -------------------- */
export function startCustomSession({ mode, refId, title, steps }) {
  if (!steps || !steps.length) {
    toast('Nenhuma etapa disponível para iniciar.', 'amber');
    return;
  }
  session.active = true;
  session.mode = mode;
  session.refId = refId;
  session.title = title;
  session.steps = steps;
  session.idx = 0;
  session.finished = false;
  session.stepsDrawerOpen = false;
  session.checklistOpen = false;

  loadSessionStep(0);
  document.getElementById('session-overlay').classList.remove('hidden');
}

function applySessionOverlayBackground(overlay) {
  if (!overlay) return;
  const bg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };
  overlay.dataset.bgMode = bg.mode || 'aurora';

  if (bg.mode === 'image' && bg.imageUrl) {
    const safeUrl = safeImageUrl(bg.imageUrl);
    if (safeUrl) {
      const dim = Math.max(0.25, Math.min(0.92, Number(bg.dim) || 0.72));
      overlay.style.backgroundImage = `linear-gradient(rgba(5,5,8,${dim}), rgba(5,5,8,${Math.min(0.96, dim + 0.12)})), url("${safeUrl}")`;
      overlay.style.backgroundSize = 'cover';
      overlay.style.backgroundPosition = 'center';
      return;
    }
  }
  overlay.style.backgroundImage = '';
  overlay.style.backgroundSize = '';
  overlay.style.backgroundPosition = '';
}

function flattenRoutineSteps(routineId, visited = new Set(), prefix = '') {
  if (!routineId || visited.has(routineId)) return [];
  visited.add(routineId);

  const routine = state.routines.find(item => item.id === routineId);
  if (!routine) return [];

  const todayTasks = routine.tasks.filter(t => isTaskActiveToday(t));
  const essentialOnly = state.ui.lowBattery ? todayTasks.filter(task => task.essential) : todayTasks;
  const list = essentialOnly.length ? essentialOnly : todayTasks;
  const routed = getRoutedItemsForRoutine(routine.id);
  const out = [];

  for (let tIdx = 0; tIdx < list.length; tIdx++) {
    const task = list[tIdx];
    const nextMainTitle = list[tIdx + 1]?.title || (routed[0]?.title || '');

    if (task.syncType === 'subroutine' && task.syncTargetId) {
      const nested = flattenRoutineSteps(task.syncTargetId, new Set(visited), `${task.title} · `);
      if (nested.length) {
        nested.forEach((s, i) => out.push({
          ...s,
          sectionName: task.title,
          sectionPos: `${i + 1}/${nested.length}`,
          returnToTitle: nextMainTitle
        }));
        continue;
      }
    }

    if (task.syncType === 'session_body_mind') {
      const bmSteps = buildBodyMindSteps();
      if (bmSteps.length) {
        bmSteps.forEach((s, i) => out.push({
          ...s,
          badge: s.badge || 'Corpo & Mente',
          sectionName: 'Sessão Corpo & Mente',
          sectionPos: `${i + 1}/${bmSteps.length}`,
          returnToTitle: nextMainTitle,
          parentTaskId: task.id,
          routineId: routine.id
        }));
        continue;
      }
    }

    if (task.syncType === 'session_study') {
      const sched = getTodayScheduledStudy();
      if (!sched.isOff) {
        const stSteps = buildStudySteps({
          courseId: sched.course?.id || '',
          subjectId: sched.subject?.id || '',
          mode: sched.mode || state.studyPlan?.defaultMode || 'pomodoro'
        });
        if (stSteps.length) {
          stSteps.forEach((s, i) => out.push({
            ...s,
            sectionName: 'Sessão de Estudos',
            sectionPos: `${i + 1}/${stSteps.length}`,
            returnToTitle: nextMainTitle,
            parentTaskId: task.id,
            routineId: routine.id
          }));
          continue;
        }
      }
    }

    if (task.syncType === 'session_kitchen') {
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'kitchen-jump',
        badge: 'Modo Cozinha',
        title: task.title,
        durationSec: 0
      });
      continue;
    }

    out.push({
      id: task.id,
      routineId: routine.id,
      kind: 'routine',
      badge: prefix ? prefix.replace(/\s·\s$/, '') : '',
      title: task.title,
      durationSec: task.durationSec || 0
    });
  }

  // Inclui itens encaixados dinamicamente nesta rotina hoje (Sempre / Por Dia / Só Hoje)
  for (let rIdx = 0; rIdx < routed.length; rIdx++) {
    const it = routed[rIdx];
    if (it.done) continue;
    const nextAfter = routed[rIdx + 1]?.title || '';

    if (it.kind === 'workout') {
      const bmSteps = buildBodyMindSteps();
      if (bmSteps.length) {
        bmSteps.forEach((s, i) => out.push({
          ...s,
          badge: s.badge || 'Corpo & Mente',
          sectionName: 'Corpo & Mente (Encaixado)',
          sectionPos: `${i + 1}/${bmSteps.length}`,
          returnToTitle: nextAfter,
          routineId: routine.id
        }));
        continue;
      }
    }

    if (it.kind === 'study') {
      const sched = getTodayScheduledStudy();
      if (!sched.isOff) {
        const stSteps = buildStudySteps({
          courseId: sched.course?.id || '',
          subjectId: sched.subject?.id || '',
          mode: sched.mode || state.studyPlan?.defaultMode || 'pomodoro'
        });
        if (stSteps.length) {
          stSteps.forEach((s, i) => out.push({
            ...s,
            sectionName: 'Foco & Estudos (Encaixado)',
            sectionPos: `${i + 1}/${stSteps.length}`,
            returnToTitle: nextAfter,
            routineId: routine.id
          }));
          continue;
        }
      }
    }

    out.push({
      id: `routed_${it.itemKey}`,
      routineId: routine.id,
      kind: 'routed-item',
      routedItem: it,
      badge: `${it.tag} · ${it.assignment.scopeLabel}`,
      title: it.title,
      subtitle: it.meta || '',
      durationSec: it.kind === 'hobby' ? 900 : 0
    });
  }

  return out;
}

export function launchRoutineSession(routineId) {
  const routine = state.routines.find(item => item.id === routineId) || state.routines[0];
  if (!routine || !routine.tasks.length) {
    toast('Essa rotina não tem tarefas ainda.', 'amber');
    return;
  }

  const steps = flattenRoutineSteps(routine.id);
  if (!steps.length) {
    toast('Nenhuma etapa disponível.', 'amber');
    return;
  }

  startCustomSession({
    mode: 'routine',
    refId: routine.id,
    title: routine.name,
    steps
  });
}

export function launchPrepSession() {
  if (!state.diet.prepSteps.length) {
    toast('Adicione passos de preparo primeiro.', 'amber');
    return;
  }

  startCustomSession({
    mode: 'prep',
    refId: 'prep',
    title: 'Preparo da Dieta',
    steps: state.diet.prepSteps.map(step => ({
      id: step.id,
      kind: 'prep',
      title: step.title,
      durationSec: step.durationSec || 0
    }))
  });
}

function finishSession() {
  session.finished = true;
  const today = todayISO();

  if (session.mode === 'routine') {
    const routine = state.routines.find(item => item.id === session.refId);
    if (routine) routine.completedDate = today;
  }
  if (session.mode === 'workout' || session.steps.some(s => s.kind === 'exercise')) {
    state.tracker.workoutDoneDate = today;
  }
  if (session.mode === 'study' || session.steps.some(s => s.kind === 'study-focus')) {
    state.tracker.history[today] = state.tracker.history[today] || {
      water: state.tracker.waterBlocks, routines: 0, meds: 0, meals: 0, workout: false, study: true
    };
    state.tracker.history[today].study = true;
  }

  saveState();
  playSfx('complete');
  renderSessionOverlay();
}

function loadSessionStep(index) {
  clearSessionTimer();
  session.idx = index;

  const step = session.steps[index];
  if (!step) {
    finishSession();
    return;
  }

  session.secTotal = Math.max(0, Number(step.durationSec) || 0);
  session.secLeft = session.secTotal;
  session.stopwatchSec = 0;

  if (step.kind === 'breathing' && step.pattern) {
    initBreathState(step.pattern);
  }

  // Pré-carrega imagem/GIF do próximo exercício para transição instantânea sem travar!
  const nextStep = session.steps[index + 1];
  if (nextStep && (nextStep.kind === 'exercise' || nextStep.kind === 'stretch-item')) {
    preloadExerciseMedia(nextStep.demoItem || nextStep);
  }

  renderSessionOverlay();

  if (step.kind === 'exercise' || step.kind === 'stretch-item') {
    upgradeExerciseGifInDom(step.demoItem || step, 'sess-demo-slot');
  }

  if (step.kind === 'breathing' || step.kind === 'guided-cue') {
    startSessionTimer();
  } else if (state.ui.autoTimer && (session.secTotal > 0 || step.stopwatch)) {
    startSessionTimer();
  }
}

function getSessionRealItem(step) {
  if (!step) return null;
  if (session.mode === 'routine') {
    const routine = state.routines.find(item => item.id === (step.routineId || session.refId));
    return routine ? routine.tasks.find(task => task.id === (step.parentTaskId || step.id)) : null;
  }
  if (session.mode === 'prep') {
    return state.diet.prepSteps.find(item => item.id === step.id);
  }
  return null;
}

/* -------------------- RENDERIZAÇÃO ZEN CLEAN -------------------- */
function renderFinishedScreen() {
  const studyStep = session.steps.find(s => s.kind === 'study-focus' && s.courseId && s.subjectId);
  const restartBtn = session.mode === 'routine'
    ? `<button type="button" class="btn btn-sm btn-ghost" data-action="session-unmark-restart">Refazer</button>`
    : '';

  return `
    <div class="zen-stage" style="margin:auto">
      <div style="font-size:38px;color:var(--primary)">✓</div>
      <h2 class="zen-title primary">Sessão Concluída</h2>
      <p class="small muted">${esc(session.title)} registrada no seu histórico de hoje.</p>
      <div class="row-wrap mt-2" style="justify-content:center">
        ${studyStep ? `
          <button type="button" class="btn btn-sm btn-cyan" data-action="session-study-plus-lesson" data-cid="${esc(studyStep.courseId)}" data-sid="${esc(studyStep.subjectId)}">
            +1 Aula Concluída na Matéria
          </button>
        ` : ''}
        <button type="button" class="btn btn-sm btn-primary" data-action="session-close">Voltar ao HollowOS</button>
        ${restartBtn}
      </div>
    </div>
  `;
}

function renderChecklistSection(pre, sub) {
  const total = pre.length + sub.length;
  if (!total) return '';
  const doneCount = [...pre, ...sub].filter(item => item.done).length;

  return `
    <div id="sess-checklist-wrap" class="session-check mt-2" style="width:100%;max-width:520px;text-align:left">
      <button type="button" class="between" style="width:100%;background:none;border:none;cursor:pointer;padding:0" data-action="session-toggle-checklist">
        <span class="mono tiny muted">SUBTAREFAS (${doneCount}/${total})</span>
        <span class="tiny muted">${session.checklistOpen ? '▲' : '▼'}</span>
      </button>
      <div id="sess-checklist-rows" class="${session.checklistOpen ? 'col mt-2' : 'hidden'}" style="gap:6px">
        ${pre.map(item => `
          <button type="button" class="sub-row" data-action="session-check-item" data-kind="preTasks" data-id="${esc(item.id)}">
            <span class="chk ${item.done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
            <span class="small ${item.done ? 'strike' : ''}"><span class="amber tiny mono">pré</span> ${esc(item.text)}</span>
          </button>
        `).join('')}
        ${sub.map(item => `
          <button type="button" class="sub-row" data-action="session-check-item" data-kind="subTasks" data-id="${esc(item.id)}">
            <span class="chk ${item.done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
            <span class="small ${item.done ? 'strike' : ''}">${esc(item.text)}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderStepSpecificBody(step) {
  if (step.kind === 'breathing') {
    const phase = session.breath.phases[session.breath.phaseIdx] || { label: 'Inspire', cls: 'inhale' };
    return `
      <div class="breath-wrap">
        <div class="breath-circle ${phase.cls}" id="breath-circle">
          <div class="mono bold" id="breath-phase-lbl" style="font-size:15px">${esc(phase.label)}</div>
          <div class="mono primary" id="breath-phase-sec" style="font-size:28px">${session.breath.phaseSecLeft}s</div>
        </div>
        <div class="tiny mono muted mt-2" id="breath-cycle-lbl">Ciclo ${session.breath.cycle} de ${session.breath.totalCycles}</div>
        ${step.note ? `<p class="tiny muted mt-1">${esc(step.note)}</p>` : ''}
      </div>
    `;
  }

  if (step.kind === 'guided-cue') {
    return `<div class="zen-cue-card">${esc(step.cueText || '')}</div>`;
  }

  if (step.kind === 'study-focus') {
    const driveHref = safeHref(step.driveUrl);
    const platHref = safeHref(step.platformUrl);
    return (driveHref || platHref) ? `
      <div class="row-wrap" style="justify-content:center">
        ${driveHref ? `<a class="btn btn-xs btn-cyan" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">📁 Materiais no Drive ↗</a>` : ''}
        ${platHref ? `<a class="btn btn-xs btn-ghost" href="${esc(platHref)}" target="_blank" rel="noopener noreferrer">Abrir Aula ↗</a>` : ''}
      </div>
    ` : '';
  }

  if (step.kind === 'kitchen-jump') {
    return `
      <div class="zen-cue-card">
        <p class="small muted mb-2">Esta etapa usa o Modo Cozinha com receitas e múltiplos timers simultâneos.</p>
        <button type="button" class="btn btn-sm btn-primary" data-action="session-open-kitchen">${icon('flame', 13)} Abrir Modo Cozinha</button>
      </div>
    `;
  }

  if (step.kind === 'video') {
    const href = safeHref(step.url);
    const ytId = extractYouTubeId(href);
    return `
      <div class="col" style="width:100%;max-width:520px">
        ${ytId ? `
          <div class="yt-embed-wrap">
            <iframe src="https://www.youtube-nocookie.com/embed/${esc(ytId)}" title="${esc(step.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
          </div>
        ` : ''}
        ${href ? `<a class="btn btn-xs btn-cyan" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir no YouTube ↗</a>` : ''}
      </div>
    `;
  }

  if (step.kind === 'mind-free') {
    return `<div style="width:100%;max-width:520px">${MIND_GUIDES_HTML}</div>`;
  }

  if (step.kind === 'exercise' || step.kind === 'stretch-item') {
    return `<div id="sess-demo-slot" style="width:100%;max-width:480px">${renderExerciseDemoBlock(step.demoItem || { name: step.rawName || step.title, note: step.note, demoKey: step.demoKey, mediaUrl: step.mediaUrl })}</div>`;
  }

  return '';
}

export function renderSessionOverlay() {
  const overlay = document.getElementById('session-overlay');
  if (!overlay) return;
  if (!session.active) {
    overlay.classList.add('hidden');
    return;
  }

  applySessionOverlayBackground(overlay);

  if (session.finished) {
    overlay.innerHTML = renderFinishedScreen();
    return;
  }

  const step = session.steps[session.idx];
  const realItem = getSessionRealItem(step);
  const remainingCount = Math.max(0, session.steps.length - session.idx - 1);
  const upcomingSteps = session.steps.slice(session.idx + 1, session.idx + 3);
  const timerPct = session.secTotal > 0 ? Math.round(((session.secTotal - session.secLeft) / session.secTotal) * 100) : 0;
  const urgentClass = !step.stopwatch && session.secLeft <= 10 && session.secLeft > 0 ? 'urgent' : '';
  const showStandardTimer = step.kind !== 'breathing' && (session.secTotal > 0 || step.stopwatch);
  const playing = isMusicPlaying();
  const musicTitle = getMusicTitle();
  const curBgMode = state.ui.sessionBg?.mode || 'aurora';

  const segBars = session.steps.length <= 24
    ? `<div class="zen-seg-track" aria-hidden="true">${session.steps.map((_, i) => `<span class="zen-seg ${i < session.idx ? 'done' : (i === session.idx ? 'now' : '')}"></span>`).join('')}</div>`
    : `<div class="zen-progress-rail"><i style="width:${Math.round(((session.idx + 1) / session.steps.length) * 100)}%"></i></div>`;

  overlay.innerHTML = `
    ${segBars}

    <div class="zen-topbar">
      <button type="button" class="btn btn-xs btn-ghost" data-action="session-toggle-drawer" title="Ver fila completa de etapas">
        <span class="mono primary">${session.idx + 1}/${session.steps.length}</span>
        <span class="hide-mob muted">${esc(session.title)}</span>
        <span class="tiny dim">▾</span>
      </button>

      <div class="zen-music-bar" id="zen-music-pill">
        <div class="eq-bars ${playing ? 'playing primary' : 'muted'}" aria-hidden="true"><span></span><span></span><span></span></div>
        <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 5px" data-action="session-music-toggle">
          ${playing ? `■ ${esc(musicTitle.slice(0, 14))}` : '▶ Lo-fi'}
        </button>
        <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 5px" data-action="session-music-picker" title="Escolher playlist / MP3">♪</button>
      </div>

      <button type="button" class="btn btn-xs btn-ghost" data-action="session-close" aria-label="Sair da sessão">✕</button>
    </div>

    <div id="zen-steps-drawer" class="zen-steps-drawer ${session.stepsDrawerOpen ? '' : 'hidden'}">
      <div class="between mb-2" style="flex-wrap:wrap;gap:6px">
        <span class="tiny mono muted">FILA DA SESSÃO · Faltam ${remainingCount}</span>
        <div class="row" style="gap:4px">
          ${[['aurora', 'Aurora'], ['theme', 'Limpo'], ['topo', 'Relevo']].map(([m, l]) => `
            <button type="button" class="btn btn-xs ${curBgMode === m ? 'btn-primary' : 'btn-ghost'}" data-action="session-bg-mode" data-mode="${m}">${l}</button>
          `).join('')}
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-toggle-auto" id="sess-auto-btn">Auto: ${state.ui.autoTimer ? 'ON' : 'OFF'}</button>
        </div>
      </div>
      <div class="col" style="gap:4px">
        ${session.steps.map((s, i) => `
          <button type="button" class="sub-row ${i === session.idx ? 'primary bold' : (i < session.idx ? 'muted' : '')}" style="justify-content:space-between;width:100%" data-action="session-jump-step" data-idx="${i}">
            <span>${i < session.idx ? '✓' : (i === session.idx ? '▸' : '○')} ${esc(s.title)}</span>
            <span class="tiny dim">${esc(s.sectionName || s.badge || '')}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="zen-stage">
      ${step.sectionName ? `
        <div class="zen-context-pill">
          <span class="primary bold">${esc(step.sectionName)} (${esc(step.sectionPos || '')})</span>
          ${step.returnToTitle ? `<span class="dim">→ depois: ${esc(step.returnToTitle)}</span>` : ''}
        </div>
      ` : ''}
      ${step.badge ? `<span class="badge badge-cyan">${esc(step.badge)}</span>` : ''}
      <h1 class="zen-title">${esc(step.title)}</h1>
      ${step.subtitle ? `<p class="small muted" style="margin-top:-6px">${esc(step.subtitle)}</p>` : ''}
      ${step.load ? `<span class="badge">Última carga: ${esc(step.load)}</span>` : ''}

      ${showStandardTimer ? `
        <div style="width:100%;max-width:340px">
          <div class="session-timer ${urgentClass}" id="sess-timer-val" style="margin:2px 0 8px">${fmtTimer(step.stopwatch ? session.stopwatchSec : session.secLeft)}</div>
          ${!step.stopwatch ? `<div class="prog amber-bar"><i id="sess-timer-bar" style="width:${timerPct}%"></i></div>` : ''}
        </div>
      ` : ''}

      ${renderStepSpecificBody(step)}
      ${renderChecklistSection(realItem?.preTasks || [], realItem?.subTasks || [])}
    </div>

    <div class="zen-bottom-dock">
      ${upcomingSteps.length ? `
        <button type="button" class="zen-upnext-bar" data-action="session-toggle-drawer" title="Clique para ver todas as etapas restantes">
          <span class="tiny mono primary bold">FALTAM ${remainingCount}</span>
          <span class="tiny muted flex-1" style="text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
            A seguir: <strong>${esc(upcomingSteps[0].title)}</strong>${upcomingSteps[1] ? ` → ${esc(upcomingSteps[1].title)}` : ''}
          </span>
          <span class="tiny dim">ver fila ▴</span>
        </button>
      ` : `
        <div class="zen-upnext-bar" style="justify-content:center">
          <span class="tiny mono primary bold">★ ÚLTIMA ETAPA DA SESSÃO</span>
        </div>
      `}

      <div class="zen-footer">
        ${session.idx > 0 ? `<button type="button" class="btn btn-sm btn-ghost" data-action="session-prev" aria-label="Etapa anterior">←</button>` : ''}
        ${(showStandardTimer || step.kind === 'breathing') ? `
          <button type="button" class="btn btn-sm btn-ghost" id="sess-toggle-btn" data-action="session-timer-toggle">
            ${session.running ? '⏸ Pausar' : '▶ Iniciar'}
          </button>
        ` : ''}
        ${(showStandardTimer && !step.stopwatch) ? `
          <button type="button" class="btn btn-sm btn-ghost" data-action="session-timer-add">+30s</button>
        ` : ''}
        <button type="button" class="btn btn-sm btn-ghost" data-action="session-skip">Pular</button>
        <button type="button" class="btn btn-sm btn-primary flex-1" data-action="session-done-next">Concluir →</button>
      </div>
    </div>
  `;
}

/* -------------------- EVENTOS (SEM RE-RENDERIZAR IMAGENS/GIFS!) -------------------- */
const CLICK_ACTIONS = {
  'session-start-routine': (el) => {
    closeModal();
    launchRoutineSession(el.dataset.id);
  },
  'session-start-prep': () => {
    closeModal();
    launchPrepSession();
  },
  'session-close': (_, render) => {
    clearSessionTimer();
    session.active = false;
    document.getElementById('session-overlay').classList.add('hidden');
    render();
  },
  'session-toggle-drawer': () => {
    session.stepsDrawerOpen = !session.stepsDrawerOpen;
    const dr = document.getElementById('zen-steps-drawer');
    if (dr) dr.classList.toggle('hidden', !session.stepsDrawerOpen);
  },
  'session-jump-step': (el) => {
    session.stepsDrawerOpen = false;
    loadSessionStep(Number(el.dataset.idx) || 0);
  },
  'session-music-toggle': () => {
    toggleQuickMusic();
    syncSessionMusicDom();
  },
  'session-music-picker': (_, render) => {
    openMusicModal(render);
  },
  'session-open-kitchen': () => {
    clearSessionTimer();
    session.active = false;
    document.getElementById('session-overlay').classList.add('hidden');
    import('./kitchen.js').then(m => m.openKitchenMode());
  },
  'session-bg-mode': (el) => {
    state.ui.sessionBg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };
    state.ui.sessionBg.mode = el.dataset.mode || 'aurora';
    saveState({ notify: false });
    applySessionOverlayBackground(document.getElementById('session-overlay'));
    playSfx('click');
    renderSessionOverlay();
  },
  'session-toggle-auto': () => {
    state.ui.autoTimer = !state.ui.autoTimer;
    saveState();
    const btn = document.getElementById('sess-auto-btn');
    if (btn) btn.textContent = `Auto-timer: ${state.ui.autoTimer ? 'ON' : 'OFF'}`;
  },
  'session-timer-toggle': () => {
    if (session.running) clearSessionTimer();
    else startSessionTimer();
    // Atualiza APENAS o botão — nunca destrói o GIF ou embed na tela!
    syncSessionTimerButtonDom();
  },
  'session-timer-add': () => {
    session.secLeft += 30;
    session.secTotal += 30;
    updateTimerDom();
    playSfx('click');
  },
  'session-toggle-checklist': () => {
    session.checklistOpen = !session.checklistOpen;
    const rows = document.getElementById('sess-checklist-rows');
    if (rows) {
      rows.classList.toggle('hidden', !session.checklistOpen);
      rows.classList.toggle('col', session.checklistOpen);
      rows.classList.toggle('mt-2', session.checklistOpen);
    }
  },
  'session-check-item': (el) => {
    const realItem = getSessionRealItem(session.steps[session.idx]);
    const item = realItem?.[el.dataset.kind]?.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    playSfx(item.done ? 'check' : 'uncheck');
    saveState();
    const chk = el.querySelector('.chk');
    if (chk) {
      chk.classList.toggle('on', item.done);
      chk.textContent = item.done ? '✓' : '';
    }
    const span = el.querySelector('.small');
    if (span) span.classList.toggle('strike', item.done);
  },
  'session-prev': () => {
    if (session.idx > 0) loadSessionStep(session.idx - 1);
  },
  'session-skip': () => loadSessionStep(session.idx + 1),
  'session-done-next': () => {
    const curStep = session.steps[session.idx];
    const realItem = getSessionRealItem(curStep);
    if (realItem) {
      realItem.done = true;
      if (session.mode === 'routine') applyTaskSync(realItem, true);
    }
    // Se for item dinâmico encaixado (saúde, manutenção, refeição, hobby), marca no estado real!
    if (curStep?.kind === 'routed-item' && curStep.routedItem) {
      const r = curStep.routedItem;
      const today = todayISO();
      if (r.kind === 'med') {
        const it = state.healthGroups.find(g => g.id === r.gid)?.items.find(x => x.id === r.refId);
        if (it) it.taken = true;
      } else if (r.kind === 'meal') {
        const m = state.diet.meals.find(x => x.id === r.refId);
        if (m) m.done = true;
      } else if (r.kind === 'maint') {
        const rad = state.radar.find(x => x.id === r.refId);
        if (rad) {
          rad.history = rad.history || [];
          if (!rad.history.includes(today)) rad.history.push(today);
        }
      } else if (r.kind === 'hobby') {
        const hb = state.hobbies.find(x => x.id === r.refId);
        if (hb) {
          hb.totalMinutes = (Number(hb.totalMinutes) || 0) + 15;
          hb.practiceDates = hb.practiceDates || [];
          if (!hb.practiceDates.includes(today)) hb.practiceDates.push(today);
        }
      }
    }
    saveState();
    playSfx('check');
    loadSessionStep(session.idx + 1);
  },
  'session-study-plus-lesson': (el, render) => {
    const crs = state.courses.find(c => c.id === el.dataset.cid);
    const sub = crs?.subjects?.find(s => s.id === el.dataset.sid);
    if (!sub) return;
    sub.completedLessons = Math.min(Number(sub.totalLessons) || 9999, (Number(sub.completedLessons) || 0) + 1);
    saveState();
    playSfx('complete');
    toast(`+1 aula em "${sub.name}" (${sub.completedLessons}/${sub.totalLessons})!`, 'emerald');
    el.disabled = true;
    el.textContent = `✓ Aula registrada (${sub.completedLessons}/${sub.totalLessons})`;
    render();
  },
  'session-unmark-restart': () => {
    const routine = state.routines.find(item => item.id === session.refId);
    if (routine) {
      routine.completedDate = null;
      routine.tasks.forEach(task => {
        task.done = false;
        applyTaskSync(task, false);
      });
    }
    saveState();
    session.finished = false;
    loadSessionStep(0);
  }
};

export function handleSessionClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
