import { state, saveState } from '../state.js';
import { esc, safeHref, extractYouTubeId, todayISO, fmtTimer, toast, dispatchAction } from '../utils.js';
import { closeModal } from '../ui.js';
import { safeBeep } from './timer.js';
import { applyTaskSync, syncLabel } from './sync.js';
import { renderExerciseDemoBlock } from './exerciseDemos.js';

/* -------------------- GUIA EMBUTIDO DE MEDITAÇÃO & RESPIRAÇÃO -------------------- */
export const MIND_GUIDES_HTML = `
  <div class="col" style="text-align:left;gap:8px">
    <details class="card" open>
      <summary class="small bold primary" style="cursor:pointer">O que realmente funciona na meditação</summary>
      <ul class="tiny muted mt-2" style="padding-left:16px;line-height:1.6">
        <li><strong>Não tente "zerar" a mente:</strong> o exercício é perceber que se distraiu e voltar gentilmente à âncora (respiração ou som). Cada retorno é uma "repetição" de foco.</li>
        <li><strong>Postura confortável e alerta:</strong> coluna ereta sem rigidez, ombros soltos, mandíbula relaxada.</li>
        <li><strong>Curto e consistente ganha:</strong> 3 a 5 minutos todos os dias mudam muito mais do que 40 minutos uma vez por mês.</li>
      </ul>
    </details>
    <details class="card">
      <summary class="small bold" style="cursor:pointer">Tipos de Meditação</summary>
      <ul class="tiny muted mt-2" style="padding-left:16px;line-height:1.6">
        <li><strong>Mindfulness (Atenção Plena):</strong> foco no ar entrando e saindo pelas narinas ou no movimento do abdômen.</li>
        <li><strong>Body Scan (Escaneamento Corporal):</strong> leve a atenção dos pés até a cabeça, soltando cada músculo tensionado.</li>
        <li><strong>Âncora Sonora:</strong> escute todos os sons ao redor sem julgar ou rotular, como se fossem ondas.</li>
        <li><strong>Visualização Pré-Treino:</strong> imagine-se executando os exercícios com postura firme, calma e energia.</li>
      </ul>
    </details>
    <details class="card">
      <summary class="small bold" style="cursor:pointer">Técnicas de Respiração Rápidas</summary>
      <ul class="tiny muted mt-2" style="padding-left:16px;line-height:1.6">
        <li><strong>Box Breathing (4-4-4-4):</strong> inspira 4s, segura 4s, expira 4s, segura vazio 4s. Foco imediato.</li>
        <li><strong>4-7-8 Relaxante:</strong> inspira 4s, segura 7s, expira lento em 8s. Reduz ansiedade e aceleração.</li>
        <li><strong>Suspiro Fisiológico:</strong> duas inspirações curtas seguidas pelo nariz + expiração bem longa pela boca.</li>
      </ul>
    </details>
  </div>
`;

/* -------------------- ESTADO DA SESSÃO GUIADA -------------------- */
export const session = {
  active: false,
  mode: 'routine', // 'routine' | 'prep' | 'workout'
  refId: null,
  title: '',
  steps: [],
  idx: 0,
  secLeft: 0,
  secTotal: 0,
  stopwatchSec: 0,
  running: false,
  finished: false,
  checklistOpen: true,
  timerId: null,
  // Estado da respiração guiada
  breath: {
    phaseIdx: 0,
    phaseSecLeft: 0,
    cycle: 1,
    totalCycles: 1,
    phases: []
  }
};

/* -------------------- CONTROLE DE TIMER & RESPIRAÇÃO -------------------- */
function clearSessionTimer() {
  if (session.timerId) {
    clearInterval(session.timerId);
    session.timerId = null;
  }
  session.running = false;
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
            safeBeep(820, 0.25);
            setTimeout(() => safeBeep(980, 0.25), 200);
            toast('Respiração concluída!', 'emerald');
            renderSessionOverlay();
            return;
          }
        }
        session.breath.phaseSecLeft = session.breath.phases[session.breath.phaseIdx].dur;
        safeBeep(session.breath.phaseIdx === 0 ? 640 : 520, 0.08);
      }
      updateBreathDom();
    }, 1000);
    return;
  }

  if (step.stopwatch) {
    session.running = true;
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
  session.timerId = setInterval(() => {
    if (!session.active || session.finished) {
      clearSessionTimer();
      return;
    }

    session.secLeft = Math.max(0, session.secLeft - 1);
    updateTimerDom();

    if (session.secLeft === 0) {
      clearSessionTimer();
      safeBeep(820, 0.28);
      setTimeout(() => safeBeep(980, 0.25), 220);
      toast('Tempo da etapa concluído!', 'amber');
      renderSessionOverlay();
    }
  }, 1000);
}

/* -------------------- INÍCIO & PROGRESSÃO DE SESSÕES -------------------- */
export function startCustomSession({ mode, refId, title, steps }) {
  if (!steps || !steps.length) {
    toast('Nenhuma etapa selecionada para iniciar.', 'amber');
    return;
  }
  session.active = true;
  session.mode = mode;
  session.refId = refId;
  session.title = title;
  session.steps = steps;
  session.idx = 0;
  session.finished = false;

  loadSessionStep(0);
  document.getElementById('session-overlay').classList.remove('hidden');
}

function flattenRoutineSteps(routineId, visited = new Set(), prefix = '') {
  if (!routineId || visited.has(routineId)) return [];
  visited.add(routineId);

  const routine = state.routines.find(item => item.id === routineId);
  if (!routine) return [];

  const essentialOnly = state.ui.lowBattery ? routine.tasks.filter(task => task.essential) : routine.tasks;
  const list = essentialOnly.length ? essentialOnly : routine.tasks;
  const out = [];

  for (const task of list) {
    if (task.syncType === 'subroutine' && task.syncTargetId) {
      const nested = flattenRoutineSteps(task.syncTargetId, new Set(visited), `${task.title} · `);
      if (nested.length) {
        out.push(...nested);
        continue;
      }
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
    title: `${routine.name}`,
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
  if (session.mode === 'routine') {
    const routine = state.routines.find(item => item.id === session.refId);
    if (routine) routine.completedDate = todayISO();
  } else if (session.mode === 'workout') {
    state.tracker.workoutDoneDate = todayISO();
  }

  saveState();
  safeBeep(880, 0.25);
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

  renderSessionOverlay();

  if (step.kind === 'breathing') {
    startSessionTimer();
  } else if (state.ui.autoTimer && (session.secTotal > 0 || step.stopwatch)) {
    startSessionTimer();
  }
}

function getSessionRealItem(step) {
  if (!step) return null;
  if (session.mode === 'routine') {
    const routine = state.routines.find(item => item.id === (step.routineId || session.refId));
    return routine ? routine.tasks.find(task => task.id === step.id) : null;
  }
  if (session.mode === 'prep') {
    return state.diet.prepSteps.find(item => item.id === step.id);
  }
  return null;
}

/* -------------------- RENDERIZAÇÃO FULLSCREEN -------------------- */
function renderFinishedScreen() {
  const restartBtn =
    session.mode === 'routine'
      ? `<button type="button" class="btn btn-lg btn-ghost" data-action="session-unmark-restart">Desmarcar e refazer</button>`
      : '';

  return `
    <div class="session-inner" style="margin:auto">
      <div class="session-card">
        <div style="font-size:32px;color:var(--primary)">✓</div>
        <h2 class="mt-2" style="font-family:var(--display);font-size:20px;font-weight:500;color:var(--primary)">Sessão Concluída</h2>
        <p class="small muted mt-2">${esc(session.title)} salva no seu histórico de hoje.</p>
        <div class="row-wrap mt-4" style="justify-content:center">
          <button type="button" class="btn btn-lg btn-primary" data-action="session-close">Voltar ao HollowOS</button>
          ${restartBtn}
        </div>
      </div>
    </div>
  `;
}

function renderChecklistSection(pre, sub) {
  const total = pre.length + sub.length;
  if (!total) return '';

  const doneCount = [...pre, ...sub].filter(item => item.done).length;
  const rowsHtml = session.checklistOpen
    ? `
      <div class="col mt-2" style="gap:6px">
        ${pre.map(item => `
          <button type="button" class="sub-row" data-action="session-check-item" data-kind="preTasks" data-id="${esc(item.id)}">
            <span class="chk ${item.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
            <span class="small ${item.done ? 'strike' : ''}"><span class="amber tiny mono">pré</span> ${esc(item.text)}</span>
          </button>
        `).join('')}
        ${sub.map(item => `
          <button type="button" class="sub-row" data-action="session-check-item" data-kind="subTasks" data-id="${esc(item.id)}">
            <span class="chk ${item.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
            <span class="small ${item.done ? 'strike' : ''}">${esc(item.text)}</span>
          </button>
        `).join('')}
      </div>
    `
    : '';

  return `
    <div class="session-check mt-4">
      <div class="between" style="cursor:pointer" data-action="session-toggle-checklist">
        <span class="mono tiny bold muted">PRÉ & SUBTAREFAS (${doneCount}/${total})</span>
        <span class="tiny muted">${session.checklistOpen ? '▲' : '▼'}</span>
      </div>
      ${rowsHtml}
    </div>
  `;
}

function renderStepSpecificBody(step) {
  if (step.kind === 'breathing') {
    const phase = session.breath.phases[session.breath.phaseIdx] || { label: 'Inspire', cls: 'inhale' };
    return `
      <div class="breath-wrap mt-3">
        <div class="breath-circle ${phase.cls}" id="breath-circle">
          <div class="mono bold" id="breath-phase-lbl" style="font-size:15px">${esc(phase.label)}</div>
          <div class="mono primary" id="breath-phase-sec" style="font-size:28px">${session.breath.phaseSecLeft}s</div>
        </div>
        <div class="tiny mono muted mt-2" id="breath-cycle-lbl">Ciclo ${session.breath.cycle} de ${session.breath.totalCycles}</div>
        ${step.note ? `<p class="tiny muted mt-2">${esc(step.note)}</p>` : ''}
        <div class="row mt-3" style="justify-content:center">
          <button type="button" class="btn btn-sm btn-cyan" data-action="session-timer-toggle">
            ${session.running ? '⏸ Pausar' : '▶ Retomar'}
          </button>
        </div>
      </div>
    `;
  }

  if (step.kind === 'video') {
    const href = safeHref(step.url);
    const ytId = extractYouTubeId(href);
    return `
      <div class="mt-3 col">
        ${ytId ? `
          <div class="yt-embed-wrap">
            <iframe
              src="https://www.youtube-nocookie.com/embed/${esc(ytId)}"
              title="${esc(step.title)}"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
            ></iframe>
          </div>
        ` : ''}
        ${href ? `
          <div class="row" style="justify-content:center">
            <a class="btn btn-sm btn-primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir vídeo / playlist no YouTube ↗</a>
          </div>
        ` : ''}
      </div>
    `;
  }

  if (step.kind === 'mind-free') {
    return `<div class="mt-3">${MIND_GUIDES_HTML}</div>`;
  }

  if (step.kind === 'exercise' || step.kind === 'stretch-item') {
    return `<div class="mt-3">${renderExerciseDemoBlock(step.demoItem || { name: step.rawName || step.title, note: step.note, demoKey: step.demoKey, mediaUrl: step.mediaUrl })}</div>`;
  }

  return '';
}

export function renderSessionOverlay() {
  const overlay = document.getElementById('session-overlay');
  if (!session.active) {
    overlay.classList.add('hidden');
    return;
  }

  if (session.finished) {
    overlay.innerHTML = renderFinishedScreen();
    return;
  }

  const step = session.steps[session.idx];
  const realItem = getSessionRealItem(step);
  const progressPct = Math.round((session.idx / session.steps.length) * 100);
  const timerPct =
    session.secTotal > 0 ? Math.round(((session.secTotal - session.secLeft) / session.secTotal) * 100) : 0;
  const syncText = realItem?.syncType ? syncLabel(realItem) : '';
  const urgentClass = !step.stopwatch && session.secLeft <= 10 && session.secLeft > 0 ? 'urgent' : '';

  const showStandardTimer = step.kind !== 'breathing' && (session.secTotal > 0 || step.stopwatch);

  overlay.innerHTML = `
    <div class="session-inner">
      <div class="between">
        <div class="row-wrap">
          <div class="mono tiny primary bold">${esc(session.title)}</div>
          <div class="mono tiny muted">${session.idx + 1} / ${session.steps.length}</div>
        </div>
        <div class="row">
          <button type="button" class="btn btn-sm ${state.ui.autoTimer ? 'btn-cyan' : 'btn-ghost'}" data-action="session-toggle-auto">
            Auto-timer: ${state.ui.autoTimer ? 'ON' : 'OFF'}
          </button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="session-close">Sair</button>
        </div>
      </div>
      <div class="prog"><i style="width:${progressPct}%"></i></div>
    </div>

    <div class="session-inner">
      <div class="session-card">
        ${step.badge ? `<div class="mb-2"><span class="badge badge-cyan">${esc(step.badge)}</span></div>` : ''}
        ${syncText ? `<div class="mb-2"><span class="badge badge-emerald">Sincroniza: ${esc(syncText)}</span></div>` : ''}
        <h1 style="font-family:var(--display);font-size:19px;line-height:1.35;font-weight:500">${esc(step.title)}</h1>
        ${step.subtitle ? `<p class="small muted mt-1">${esc(step.subtitle)}</p>` : ''}
        ${step.load ? `<p class="tiny mono primary mt-1">Última carga: ${esc(step.load)}</p>` : ''}

        ${showStandardTimer
          ? `
            <div class="session-timer ${urgentClass}" id="sess-timer-val">${fmtTimer(step.stopwatch ? session.stopwatchSec : session.secLeft)}</div>
            ${!step.stopwatch ? `<div class="prog amber-bar mb-3"><i id="sess-timer-bar" style="width:${timerPct}%"></i></div>` : ''}
            <div class="row" style="justify-content:center">
              <button type="button" class="btn btn-sm btn-cyan" data-action="session-timer-toggle">
                ${session.running ? '⏸ Pausar' : '▶ Retomar'}
              </button>
              ${!step.stopwatch ? `<button type="button" class="btn btn-sm" data-action="session-timer-add">+30s</button>` : ''}
            </div>
          `
          : (step.kind === 'breathing' ? '' : `<p class="tiny dim mono mt-3">Sem cronômetro nesta etapa</p>`)
        }

        ${renderStepSpecificBody(step)}
        ${renderChecklistSection(realItem?.preTasks || [], realItem?.subTasks || [])}
      </div>
    </div>

    <div class="session-inner">
      <div class="row" style="gap:10px">
        ${session.idx > 0 ? `<button type="button" class="btn btn-lg btn-ghost" data-action="session-prev">←</button>` : ''}
        <button type="button" class="btn btn-lg btn-ghost" data-action="session-skip">Pular</button>
        <button type="button" class="btn btn-lg btn-primary flex-1" data-action="session-done-next">Concluir etapa →</button>
      </div>
    </div>
  `;
}

/* -------------------- EVENTOS -------------------- */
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
  'session-toggle-auto': () => {
    state.ui.autoTimer = !state.ui.autoTimer;
    saveState();
    renderSessionOverlay();
  },
  'session-timer-toggle': () => {
    if (session.running) clearSessionTimer();
    else startSessionTimer();
    renderSessionOverlay();
  },
  'session-timer-add': () => {
    session.secLeft += 30;
    session.secTotal += 30;
    renderSessionOverlay();
  },
  'session-toggle-checklist': () => {
    session.checklistOpen = !session.checklistOpen;
    renderSessionOverlay();
  },
  'session-check-item': (el) => {
    const realItem = getSessionRealItem(session.steps[session.idx]);
    const item = realItem?.[el.dataset.kind]?.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    saveState();
    renderSessionOverlay();
  },
  'session-prev': () => {
    if (session.idx > 0) loadSessionStep(session.idx - 1);
  },
  'session-skip': () => loadSessionStep(session.idx + 1),
  'session-done-next': () => {
    const realItem = getSessionRealItem(session.steps[session.idx]);
    if (realItem) {
      realItem.done = true;
      if (session.mode === 'routine') applyTaskSync(realItem, true);
    }
    saveState();
    safeBeep(720, 0.1);
    loadSessionStep(session.idx + 1);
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
