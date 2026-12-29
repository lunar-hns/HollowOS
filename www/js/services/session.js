import { logError } from './logger.js';
import { state, saveState } from '../state.js';
import { esc, safeHref, safeImageUrl, extractYouTubeId, todayISO, todayDayPT, fmtShortDate, fmtTimer, uid, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal } from '../ui.js';
import { playSfx, playBreathCue } from './sound.js';
import { acquireWakeLock, releaseWakeLock, haptic } from './permissions.js';
import {
  scheduleTimerNotification,
  cancelTimerNotification,
  fireSystemNotification,
  showOngoingSessionNotification,
  clearOngoingSessionNotification
} from './notifications.js';
import { applyTaskSync, autocuidadoTurnItems, toggleAutocuidadoItem } from './sync.js';
import { setWidgetSnapshotProvider, refreshRoutineWidget, takePendingWidgetState, setWidgetCommandHandler } from './routineWidget.js';
import { renderExerciseDemoBlock, preloadExerciseMedia, upgradeExerciseGifInDom } from './exerciseDemos.js';
import { isMusicPlaying, getMusicTitle, toggleQuickMusic, openMusicModal } from './musicPlayer.js';
import {
  buildBodyMindSteps,
  getTodayScheduledStudy,
  buildStudySteps,
  getWorkoutModalityLabel,
  routineDone,
  routineSteps,
  settleRoutine
} from './sessionBuilders.js';
import { LEVELS, remainingSeconds, wellnessDay } from './wellness.js';
import { exerciseLoadLabel, repeatLastLoad } from './models/evolucao.js';
import { dayMeals } from './dietModel.js';
import { dueQueue } from './models/flashcards.js';
import { collectSlotPendingItems, isLifeRefDone, lifeRefNavigation, makeLifeRef, setLifeRefDone } from './lifeActions.js';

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

/* -------------------- ESTADO DA SESSÃO IMERSIVA (MOTOR DE TIMESTAMP REAL) -------------------- */
const SESSION_NOTIF_ID = 9001;
const ACTIVE_SESSION_STORAGE_KEY = 'hollowos_active_session_v1';
const RING_RADIUS = 96;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ~603.186
const IMMERSION_IDLE_MS = 3500;

function formatEndHHMM(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function persistActiveSession() {
  try {
    if (!session.active || session.finished) {
      localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      return;
    }
    const safeSteps = (session.steps || []).map(s => {
      const copy = { ...s };
      delete copy.demoItem; // evita duplicação pesada no localStorage
      return copy;
    });
    localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now(),
      stepAt: stepShownAt,
      mode: session.mode,
      refId: session.refId,
      sid: session.sid,
      title: session.title,
      steps: safeSteps,
      idx: session.idx,
      secLeft: session.secLeft,
      secTotal: session.secTotal,
      endTime: session.endTime,
      stopwatchSec: session.stopwatchSec,
      stopwatchStartMs: session.stopwatchStartMs,
      startedAt: session.startedAt,
      running: session.running,
      alertEnabled: session.alertEnabled
    }));
  } catch (err) { logError('session.js:87', err); }
}

function clearPersistedSession() {
  try { localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY); } catch (err) { logError('session.js:91', err); }
}

/** Sem sessão aberta, o widget mostra a próxima rotina do dia em vez de um relógio vazio. */
function idleWidgetText() {
  const next = (state.routines || []).find((r) => routineSteps(r).some((t) => !t.done));
  if (!next) return { idleTitle: 'Tudo feito por hoje', idleSub: 'Bom descanso' };
  const left = routineSteps(next).filter((t) => !t.done);
  const min = Math.max(1, Math.round(remainingSeconds(left) / 60));
  return { idleTitle: next.name, idleSub: `${left.length} ${left.length === 1 ? 'passo' : 'passos'} · cerca de ${min} min` };
}

/** Descreve o passo atual para o widget da tela inicial (ver routineWidget.js). */
function buildWidgetSnapshot() {
  const step = session.steps[session.idx];
  if (!session.active || session.finished || !step) return { active: false, ...idleWidgetText() };
  const next = session.steps[session.idx + 1];
  const snap = {
    active: true,
    sid: session.sid,
    auto: !!state.ui.autoTimer,
    // Próximos passos: deixam o widget pular sozinho com o app fechado
    queue: session.steps.slice(session.idx + 1, session.idx + 31).map(s => ({
      t: s.title || '',
      d: Math.max(0, Number(s.durationSec) || 0),
      sw: !!s.stopwatch,
      k: s.kind === 'breathing' ? 'b' : (s.kind === 'guided-cue' ? 'g' : '')
    })),
    title: session.title || 'HollowOS',
    step: step.title || '',
    pos: session.idx + 1,
    total: session.steps.length,
    next: next?.title || '',
    running: !!session.running,
    timer: 'none',
    endAt: 0,
    startAt: 0,
    sec: 0
  };
  if (step.kind === 'breathing') return snap;
  if (step.stopwatch) {
    snap.timer = 'stopwatch';
    if (session.running && session.stopwatchStartMs) snap.startAt = session.stopwatchStartMs;
    else snap.sec = session.stopwatchSec;
  } else if (session.secTotal > 0 || session.secLeft > 0) {
    snap.timer = 'countdown';
    if (session.running && session.endTime) snap.endAt = session.endTime;
    else snap.sec = session.secLeft;
  }
  return snap;
}
setWidgetSnapshotProvider(buildWidgetSnapshot);

/** Botões Pausar/Pular do widget com o app vivo (em primeiro ou segundo plano). */
function handleWidgetCommand(cmd) {
  if (session.active && !session.finished && session.steps[session.idx]) {
    if (cmd === 'toggle') {
      if (session.running) clearSessionTimer();
      else startSessionTimer();
      syncSessionTimerButtonDom();
    } else if (cmd === 'skip') {
      markStep('skip');
      loadSessionStep(session.idx + 1);
    }
    persistActiveSession();
  }
  takePendingWidgetState(); // o app já aplicou: descarta a versão calculada pelo widget
  refreshRoutineWidget(true);
}
setWidgetCommandHandler(handleWidgetCommand);

/**
 * Se o widget pausou/pulou com o app fechado, adota o que ele mostra
 * (mesmo passo, mesmo tempo) para o app e o widget não discordarem.
 */
export function applyPendingWidgetState() {
  const w = takePendingWidgetState();
  if (!w || !session.active || session.finished || Number(w.sid) !== Number(session.sid)) return;
  const idx = Number(w.pos) - 1;
  if (!(idx >= 0)) return;
  if (idx >= session.steps.length) {
    finishSession();
    return;
  }
  if (idx !== session.idx) loadSessionStep(idx);
  const step = session.steps[session.idx];
  clearSessionTimer();
  const now = Date.now();
  if (w.timer === 'countdown') {
    session.secLeft = w.running
      ? Math.max(0, Math.ceil((Number(w.endAt) - now) / 1000))
      : Math.max(0, Number(w.sec) || 0);
  } else if (w.timer === 'stopwatch') {
    session.stopwatchSec = w.running
      ? Math.max(0, Math.floor((now - Number(w.startAt)) / 1000))
      : Math.max(0, Number(w.sec) || 0);
  }
  if (w.running && (step.kind === 'breathing' || w.timer === 'stopwatch' || session.secLeft > 0)) {
    startSessionTimer();
  }
  renderSessionOverlay();
  persistActiveSession();
  refreshRoutineWidget(true);
}

function syncMediaSessionAndNotification() {
  refreshRoutineWidget();
  const step = session.steps[session.idx];
  if (!session.active || session.finished || !step) {
    clearOngoingSessionNotification();
    try {
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'none';
      }
    } catch (err) { logError('session.js:102', err); }
    return;
  }

  const posText = step.kind === 'break' ? 'Pausa' : `Passo ${stepPos()}/${stepsTotal()}`;
  let timeText = '';
  if (session.running && session.endTime > Date.now()) {
    timeText = ` · até ${formatEndHHMM(session.endTime)}`;
  } else if (session.running && step.stopwatch) {
    timeText = ' · cronômetro ativo';
  } else if (!session.running && session.secLeft > 0) {
    timeText = ` · pausado (${fmtTimer(session.secLeft)})`;
  }

  if (session.running) {
    showOngoingSessionNotification(
      `${step.title}`,
      `${session.title || 'HollowOS'} · ${posText}${timeText}`
    );
  } else {
    clearOngoingSessionNotification();
  }

  try {
    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: step.title,
        artist: `${session.title || 'HollowOS'} · ${posText}`,
        album: 'HollowOS Foco',
        artwork: [{ src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
      });
      navigator.mediaSession.playbackState = session.running ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => { if (!session.running) startSessionTimer(); });
      navigator.mediaSession.setActionHandler('pause', () => { if (session.running) clearSessionTimer(); });
      navigator.mediaSession.setActionHandler('nexttrack', () => loadSessionStep(session.idx + 1));
      navigator.mediaSession.setActionHandler('previoustrack', () => { if (session.idx > 0) loadSessionStep(session.idx - 1); });
    }
  } catch (err) { logError('session.js:139', err); }
}

export function restoreActiveSessionIfAny() {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return false;
    const snap = JSON.parse(raw);
    if (!snap || !Array.isArray(snap.steps) || !snap.steps.length) return false;
    // Ignora snapshots muito antigos (> 6h)
    if (Date.now() - (Number(snap.savedAt) || 0) > 6 * 3600 * 1000 || leftOvernight(Number(snap.stepAt) || Number(snap.savedAt) || 0)) {
      clearPersistedSession();
      return false;
    }
    session.active = true;
    session.mode = snap.mode || 'routine';
    session.refId = snap.refId || null;
    stepShownAt = Number(snap.stepAt) || Number(snap.savedAt) || 0;
    session.sid = Number(snap.sid) || Number(snap.savedAt) || Date.now();
    session.title = snap.title || 'Sessão';
    session.startedAt = Number(snap.startedAt) || Number(snap.savedAt) || Date.now();
    session.steps = snap.steps;
    session.idx = Math.max(0, Math.min(snap.steps.length - 1, Number(snap.idx) || 0));
    session.secTotal = Number(snap.secTotal) || 0;
    session.secLeft = Number(snap.secLeft) || 0;
    session.stopwatchSec = Number(snap.stopwatchSec) || 0;
    session.alertEnabled = snap.alertEnabled !== false;
    session.finished = false;
    session.stepsDrawerOpen = false;
    session.checklistOpen = false;

    const step = session.steps[session.idx];
    if (step?.kind === 'breathing' && step.pattern) initBreathState(step.pattern);
    if (snap.running) {
      if (step?.stopwatch && snap.stopwatchStartMs) {
        session.stopwatchSec = Math.max(0, Math.floor((Date.now() - snap.stopwatchStartMs) / 1000));
      } else if (snap.endTime) {
        session.secLeft = Math.max(0, Math.ceil((snap.endTime - Date.now()) / 1000));
      }
    }

    acquireWakeLock('session');
    bindImmersionListeners();
    document.body.classList.add('session-open');
    document.getElementById('session-overlay')?.classList.remove('hidden');
    renderSessionOverlay();
    if (snap.running && (step?.stopwatch || session.secLeft > 0)) {
      startSessionTimer();
    }
    return true;
  } catch (err) {
    clearPersistedSession();
    return false;
  }
}

let immersionTimer = null;
let immersionBound = false;
let suppressImmersionClickUntil = 0;
let stepShownAt = 0;

function clearImmersionTimer() {
  if (immersionTimer) {
    clearTimeout(immersionTimer);
    immersionTimer = null;
  }
}

function setImmersed(flag) {
  const overlay = document.getElementById('session-overlay');
  if (!overlay) return;
  overlay.classList.toggle('is-immersed', !!flag);
}

function scheduleImmersion() {
  clearImmersionTimer();
  if (!session.active || !session.running || session.finished || session.stepsDrawerOpen || session.checklistOpen) {
    setImmersed(false);
    return;
  }
  immersionTimer = setTimeout(() => {
    if (session.active && session.running && !session.finished && !session.stepsDrawerOpen && !session.checklistOpen) {
      setImmersed(true);
    }
  }, IMMERSION_IDLE_MS);
}

function wakeSessionHud(fromInteraction = false) {
  const overlay = document.getElementById('session-overlay');
  const wasImmersed = !!overlay?.classList.contains('is-immersed');
  if (wasImmersed) {
    setImmersed(false);
    if (fromInteraction) suppressImmersionClickUntil = Date.now() + 260;
  }
  scheduleImmersion();
}

function bindImmersionListeners() {
  if (immersionBound || typeof document === 'undefined') return;
  immersionBound = true;
  const overlay = document.getElementById('session-overlay');
  if (!overlay) return;

  let lastMove = 0;
  const onWake = (e) => {
    if (!session.active) return;
    if (e.type === 'mousemove') {
      const now = Date.now();
      if (now - lastMove < 350) return;
      lastMove = now;
    }
    wakeSessionHud(e.type === 'touchstart' || e.type === 'pointerdown');
  };

  overlay.addEventListener('touchstart', onWake, { passive: true });
  overlay.addEventListener('pointerdown', onWake, { passive: true });
  overlay.addEventListener('mousemove', onWake, { passive: true });
  overlay.addEventListener('click', (e) => {
    // Toque duplo sem querer em "Concluir" não fecha também o passo seguinte.
    if (e.detail > 1 && Date.now() - stepShownAt < 450 && e.target.closest('.zen-done-btn')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // "Concluir" fica à vista no descanso da tela: um toque só já vale.
    if (Date.now() < suppressImmersionClickUntil && !e.target.closest('.zen-done-btn')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

export const session = {
  active: false,
  minimized: false,
  mode: 'routine', // 'routine' | 'dayrun' | 'workout' | 'study' | 'mind' | 'stretch'
  refId: null,
  sid: 0, // identifica a sessão (o widget só aplica mudanças da mesma sessão)
  title: '',
  steps: [],
  idx: 0,
  secLeft: 0,
  secTotal: 0,
  endTime: 0,
  stopwatchSec: 0,
  stopwatchStartMs: 0,
  running: false,
  finished: false,
  startedAt: 0,
  alertEnabled: true,
  checklistOpen: false,
  stepsDrawerOpen: false,
  timerId: null,
  breath: {
    phaseIdx: 0,
    phaseSecLeft: 0,
    phaseEndMs: 0,
    cycle: 1,
    totalCycles: 1,
    phases: []
  }
};

/* -------------------- CONTROLE DE TIMER POR TIMESTAMP (ZERO DRIFT EM BACKGROUND) -------------------- */
function clearSessionTimer() {
  if (session.timerId) {
    clearInterval(session.timerId);
    session.timerId = null;
  }
  session.endTime = 0;
  session.stopwatchStartMs = 0;
  session.breath.phaseEndMs = 0;
  session.running = false;
  cancelTimerNotification(SESSION_NOTIF_ID);
  clearOngoingSessionNotification();
  clearImmersionTimer();
  setImmersed(false);
  syncSessionTimerButtonDom();
  syncMediaSessionAndNotification();
  persistActiveSession();
}

function syncSessionTimerButtonDom() {
  const btn = document.getElementById('sess-toggle-btn');
  if (btn) {
    btn.innerHTML = session.running ? icon('pause', 24) : icon('play', 24);
    btn.setAttribute('aria-label', session.running ? 'Pausar cronômetro' : 'Iniciar cronômetro');
    btn.classList.toggle('is-running', session.running);
  }
  const stateLbl = document.getElementById('sess-timer-status');
  if (stateLbl) {
    const step = session.steps[session.idx];
    if (session.running) stateLbl.textContent = step?.stopwatch ? 'CONTANDO' : 'EM FOCO';
    else if (!step?.stopwatch && session.secLeft === 0 && session.secTotal > 0) stateLbl.textContent = 'CONCLUÍDO';
    else stateLbl.textContent = 'PAUSADO';
  }
}

function syncSessionMusicDom() {
  const pill = document.getElementById('zen-music-pill');
  if (!pill) return;
  const playing = isMusicPlaying();
  const title = getMusicTitle();
  pill.innerHTML = `
    <div class="eq-bars ${playing ? 'playing primary' : 'muted'}" aria-hidden="true"><span></span><span></span><span></span></div>
    <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 6px;min-height:30px" data-action="session-music-toggle">
      ${playing ? esc(title.slice(0, 12)) : 'Lo-fi'}
    </button>
    <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 6px;min-height:30px" data-action="session-music-picker" title="Escolher playlist / MP3" aria-label="Escolher música">♪</button>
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
    phaseEndMs: 0,
    cycle: 1,
    totalCycles: Math.max(1, Number(pattern.cycles) || 5),
    phases
  };
}

function updateBreathDom() {
  const phase = session.breath.phases[session.breath.phaseIdx];
  const stage = document.getElementById('breath-stage');
  const circle = document.getElementById('breath-circle');
  const lbl = document.getElementById('breath-phase-lbl');
  const sec = document.getElementById('breath-phase-sec');
  const cyc = document.getElementById('breath-cycle-lbl');
  if (!phase) return;
  if (stage) stage.className = `breath-orb-stage ${phase.cls}`;
  if (circle) circle.className = `breath-circle ${phase.cls}`;
  if (lbl) lbl.textContent = phase.label;
  if (sec) sec.textContent = `${session.breath.phaseSecLeft}s`;
  if (cyc) cyc.textContent = `Ciclo ${session.breath.cycle} de ${session.breath.totalCycles}`;
}

function updateTimerDom() {
  const step = session.steps[session.idx];
  const timerEl = document.getElementById('sess-timer-val');
  const barEl = document.getElementById('sess-timer-bar');
  const ringEl = document.getElementById('sess-ring-fill');
  const pctEl = document.getElementById('sess-timer-pct');

  if (step?.stopwatch) {
    if (timerEl) timerEl.textContent = fmtTimer(session.stopwatchSec);
    return;
  }

  const isUrgent = session.secLeft <= 10 && session.secLeft > 0;
  if (timerEl) {
    timerEl.textContent = fmtTimer(session.secLeft);
    timerEl.classList.toggle('urgent', isUrgent);
  }

  const etaEl = document.getElementById('sess-eta');
  if (etaEl) etaEl.textContent = etaText();

  const ratio = session.secTotal > 0
    ? Math.max(0, Math.min(1, (session.secTotal - session.secLeft) / session.secTotal))
    : 0;
  const pct = Math.round(ratio * 100);

  if (barEl) {
    barEl.style.width = `${pct}%`;
    barEl.classList.toggle('urgent', isUrgent);
  }
  if (ringEl) {
    ringEl.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    ringEl.classList.toggle('urgent', isUrgent);
  }
  if (pctEl) {
    pctEl.textContent = `${pct}%`;
  }
}

function tickSessionNow() {
  if (!session.active || session.finished || !session.running) return;
  const step = session.steps[session.idx];
  if (!step) {
    clearSessionTimer();
    return;
  }

  const now = Date.now();

  if (step.kind === 'breathing') {
    const remMs = Math.max(0, session.breath.phaseEndMs - now);
    session.breath.phaseSecLeft = Math.ceil(remMs / 1000);
    if (remMs <= 0) {
      session.breath.phaseIdx++;
      if (session.breath.phaseIdx >= session.breath.phases.length) {
        session.breath.phaseIdx = 0;
        session.breath.cycle++;
        if (session.breath.cycle > session.breath.totalCycles) {
          clearSessionTimer();
          if (session.alertEnabled) {
            playSfx('timer_finish');
            haptic('success');
          }
          toast('Respiração concluída!', 'emerald');
          return;
        }
      }
      const nextPhase = session.breath.phases[session.breath.phaseIdx];
      session.breath.phaseSecLeft = nextPhase.dur;
      session.breath.phaseEndMs = now + nextPhase.dur * 1000;
      if (session.alertEnabled) {
        playBreathCue(nextPhase.cls, nextPhase.dur);
        haptic('light');
      }
    }
    updateBreathDom();
    return;
  }

  if (step.stopwatch) {
    session.stopwatchSec = Math.max(0, Math.floor((now - session.stopwatchStartMs) / 1000));
    updateTimerDom();
    return;
  }

  const remMs = Math.max(0, session.endTime - now);
  session.secLeft = Math.ceil(remMs / 1000);
  updateTimerDom();

  if (remMs <= 0) {
    clearSessionTimer();
    if (step.kind === 'guided-cue') {
      if (session.alertEnabled) {
        playSfx('calm');
        haptic('light');
      }
      if (session.idx + 1 < session.steps.length && session.steps[session.idx + 1].kind === 'guided-cue') {
        loadSessionStep(session.idx + 1);
        return;
      }
    } else if (step.kind === 'task-focus') {
      if (session.alertEnabled) fireSystemNotification('Tempo cumprido', step.title);
      markStep('done');
      finishSession();
    } else if (session.alertEnabled) {
      fireSystemNotification(session.title || 'HollowOS', `Etapa concluída: ${step.title}`);
    } else {
      haptic('success');
      toast(`Etapa concluída: ${step.title}`, 'emerald');
    }
  }
}

function startSessionTimer() {
  clearSessionTimer();
  const step = session.steps[session.idx];
  if (!step) return;

  const now = Date.now();

  if (step.kind === 'breathing') {
    session.running = true;
    const curPhase = session.breath.phases[session.breath.phaseIdx];
    const dur = Math.max(1, session.breath.phaseSecLeft || curPhase?.dur || 4);
    session.breath.phaseEndMs = now + dur * 1000;
    syncSessionTimerButtonDom();
    if (curPhase && session.alertEnabled) playBreathCue(curPhase.cls, curPhase.dur);
    session.timerId = setInterval(tickSessionNow, 250);
    syncMediaSessionAndNotification();
    persistActiveSession();
    scheduleImmersion();
    return;
  }

  if (step.stopwatch) {
    session.running = true;
    session.stopwatchStartMs = now - session.stopwatchSec * 1000;
    syncSessionTimerButtonDom();
    session.timerId = setInterval(tickSessionNow, 250);
    syncMediaSessionAndNotification();
    persistActiveSession();
    scheduleImmersion();
    return;
  }

  if (session.secLeft <= 0) {
    if (session.secTotal > 0) {
      session.secLeft = session.secTotal;
    } else {
      return;
    }
  }

  session.running = true;
  session.endTime = now + session.secLeft * 1000;
  syncSessionTimerButtonDom();
  updateTimerDom();

  if (session.alertEnabled && step.kind !== 'guided-cue') {
    scheduleTimerNotification(
      SESSION_NOTIF_ID,
      session.title || 'HollowOS',
      `Tempo encerrado: ${step.title}`,
      session.secLeft * 1000
    );
  }

  session.timerId = setInterval(tickSessionNow, 250);
  syncMediaSessionAndNotification();
  persistActiveSession();
  scheduleImmersion();
}

/** Ficou aberta de um dia para o outro: a manhã não começa na sessão de ontem. */
const leftOvernight = (since) => since > 0 && isoOf(since) !== todayISO() && Date.now() - since > 2 * 3600 * 1000;

/** Renderiza (ou oculta) a barra flutuante de rotina minimizada. */
function renderSessionMiniBar() {
  const bar = document.getElementById('session-mini-bar');
  const dock = document.getElementById('routine-dock');
  if (dock && session.active) dock.classList.add('hidden');
  if (!bar) return;
  if (!session.active || !session.minimized || session.finished) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  const step = session.steps[session.idx];
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <button type="button" class="session-mini-main" data-action="session-restore" aria-label="Voltar para a rotina em andamento">
      <span class="session-mini-dot" aria-hidden="true"></span>
      <span class="col flex-1" style="min-width:0;gap:1px">
        <span class="tiny mono primary">ROTINA · ${stepPos()}/${stepsTotal()}</span>
        <strong class="small trunc-1">${esc(step?.title || session.title)}</strong>
      </span>
      <span class="btn btn-xs btn-primary">Voltar</span>
    </button>
    <button type="button" class="btn btn-icon btn-ghost" style="min-width:34px;min-height:34px" data-action="session-close" aria-label="Encerrar rotina">${icon('x', 14)}</button>
  `;
}

/** Minimiza a sessão sem perdê-la para o usuário resolver algo em outra tela e voltar depois. */
function minimizeSession() {
  if (!session.active) return;
  clearSessionTimer();
  session.minimized = true;
  document.body.classList.remove('session-open');
  document.getElementById('session-overlay')?.classList.add('hidden');
  renderSessionMiniBar();
}

/** Restaura a sessão minimizada exatamente no passo em que estava. */
function restoreSession() {
  if (!session.active) return;
  session.minimized = false;
  renderSessionMiniBar();
  document.body.classList.add('session-open');
  document.getElementById('session-overlay')?.classList.remove('hidden');
  renderSessionOverlay();
  refreshRoutineWidget(true);
}

/** Fecha a tela da sessão; o que já foi marcado fica. */
function hideSession() {
  clearSessionTimer();
  clearPersistedSession();
  releaseWakeLock('session');
  session.active = false;
  session.minimized = false;
  renderSessionMiniBar();
  refreshRoutineWidget();
  document.body.classList.remove('session-open');
  document.getElementById('session-overlay').classList.add('hidden');
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!session.active || session.finished) return;
    if (document.visibilityState === 'hidden') {
      persistActiveSession();
      if (session.running) syncMediaSessionAndNotification();
    } else if (document.visibilityState === 'visible') {
      if (leftOvernight(stepShownAt)) { hideSession(); return; }
      applyPendingWidgetState();
      if (session.running) tickSessionNow();
    }
  });
}

/* -------------------- INÍCIO & EXPANSÃO DE ROTINAS + SESSÕES EMBUTIDAS -------------------- */
export function startCustomSession({ mode, refId, title, steps, startIdx = 0 }) {
  if (!steps || !steps.length) {
    toast('Nenhuma etapa disponível para iniciar.', 'amber');
    return;
  }
  session.active = true;
  session.minimized = false;
  session.sid = Date.now();
  session.mode = mode;
  session.refId = refId;
  session.title = title;
  session.steps = steps;
  session.startedAt = Date.now();
  session.finished = false;
  session.stepsDrawerOpen = false;
  session.checklistOpen = false;
  renderSessionMiniBar();

  loadSessionStep(startIdx);
  acquireWakeLock('session');
  bindImmersionListeners();
  document.body.classList.add('session-open');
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

  const list = routineSteps(routine);
  const breakSec = Math.max(0, Number(routine.breakSec) || 0);
  const dayKey = todayDayPT();
  const out = [];

  for (let tIdx = 0; tIdx < list.length; tIdx++) {
    const task = list[tIdx];
    const nextMainTitle = list[tIdx + 1]?.title || '';

    if (tIdx > 0 && breakSec > 0) {
      out.push({
        id: `brk_${routine.id}_${tIdx}`,
        routineId: routine.id,
        kind: 'break',
        badge: 'Pausa',
        title: 'Pausa',
        subtitle: `Próximo: ${task.title}`,
        durationSec: breakSec
      });
    }

    if (task.syncType === 'auto_slot') {
      const pending = collectSlotPendingItems(task.slotConfig || {}, todayISO(), dayKey);
      if (pending.length) {
        pending.forEach((it, i) => out.push({
          id: `slot_${task.id}_${it.key}`,
          routineId: routine.id,
          parentTaskId: task.id,
          kind: 'life-item',
          badge: it.group || 'Hoje',
          title: it.title,
          subtitle: it.sub || '',
          durationSec: 0,
          sectionName: task.title || 'Pendências do dia',
          sectionPos: `${i + 1}/${pending.length}`,
          returnToTitle: nextMainTitle,
          lifeRef: makeLifeRef(it)
        }));
      } else {
        task.done = true;
      }
      continue;
    }

    if (task.syncType === 'workout_item') {
      const fixedVal = task.workoutMode === 'fixed' ? (task.workoutByDay?.[dayKey] || '') : '';
      if (fixedVal && fixedVal.includes('::')) {
        const [loc, splitId] = fixedVal.split('::');
        const wSteps = buildBodyMindSteps([{ type: 'workout_auto', loc, splitId }]);
        if (wSteps.length) {
          wSteps.forEach((s, i) => out.push({
            ...s,
            sectionName: task.title || 'Treino',
            sectionPos: `${i + 1}/${wSteps.length}`,
            returnToTitle: nextMainTitle,
            parentTaskId: task.id,
            routineId: routine.id
          }));
          continue;
        }
      }
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'workout-pick',
        badge: 'Treino',
        title: task.title || 'Escolher treino',
        returnToTitle: nextMainTitle,
        durationSec: task.durationSec || 0
      });
      continue;
    }

    if (task.syncType === 'sleep') {
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'sleep-quick',
        badge: 'Sono',
        title: task.title || 'Registrar sono',
        durationSec: 0
      });
      continue;
    }

    if (task.syncType === 'energy_mood') {
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'energy-mood',
        badge: 'Bem-estar',
        title: task.title || 'Check-in de energia',
        durationSec: 0
      });
      continue;
    }

    if (task.syncType === 'flashcards') {
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'flashcards-run',
        badge: 'Estudos',
        title: task.title || 'Revisar cartões',
        durationSec: task.durationSec || 0
      });
      continue;
    }

    if (task.syncType === 'project_sprint') {
      let picked = null;
      const list = (state.projects || []).filter((p) => p.status === 'Ativo');
      const ordered = [...list.filter((p) => p.id === task.syncTargetId), ...list.filter((p) => p.tracked && p.id !== task.syncTargetId), ...list.filter((p) => !p.tracked && p.id !== task.syncTargetId)];
      for (const p of ordered) {
        for (const ms of (p.milestones || [])) {
          const pt = (ms.tasks || []).find((x) => !x.done);
          if (pt) { picked = { pid: p.id, mid: ms.id, tid: pt.id, projectName: p.name, text: pt.text }; break; }
        }
        if (picked) break;
      }
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'project-sprint',
        badge: 'Projetos',
        title: picked ? picked.text : (task.title || 'Avançar em um projeto'),
        subtitle: picked ? picked.projectName : 'Sem próxima etapa cadastrada',
        projectRef: picked ? { pid: picked.pid, mid: picked.mid, tid: picked.tid } : null,
        durationSec: task.durationSec || 1500
      });
      continue;
    }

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
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'study-pick',
        badge: 'Estudos',
        title: task.title || 'Sessão de foco',
        returnToTitle: nextMainTitle,
        durationSec: task.durationSec || 0
      });
      continue;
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

    if (task.syncType === 'session_news') {
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'news-briefing',
        badge: 'Notícias do dia',
        title: task.title || 'Notícias do dia',
        durationSec: task.durationSec || 300
      });
      continue;
    }

    if (task.syncType === 'session_journal') {
      out.push({
        id: task.id,
        routineId: routine.id,
        kind: 'journal-focus',
        badge: 'Cadernos',
        title: task.title || 'Escrita nos Cadernos',
        durationSec: task.durationSec || 600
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
    settleRoutine(routine);
    saveState();
    toast('Tudo em dia nesta rotina! Nenhuma pendência agora.', 'emerald');
    return;
  }

  // Retoma de onde parou: o que já foi marcado hoje não volta a ser pedido.
  const doneToday = (st) => {
    if (st.kind === 'life-item' && st.lifeRef) return isLifeRefDone(st.lifeRef, todayISO());
    return !!(state.routines.find(r => r.id === st.routineId)?.tasks.find(t => t.id === (st.parentTaskId || st.id))?.done);
  };
  // Tudo já feito: recomeça do primeiro, sem nada marcado.
  if (!steps.every(st => st.kind === 'break' || doneToday(st))) steps.forEach(st => { if (doneToday(st)) st.result = 'done'; });
  // Pausa ao lado de um passo já feito não volta a ser pedida.
  steps.forEach((st, i) => { if (st.kind === 'break' && (steps[i - 1]?.result === 'done' || steps[i + 1]?.result === 'done')) st.result = 'done'; });
  const firstOpen = steps.findIndex(st => st.result !== 'done');

  startCustomSession({
    mode: 'routine',
    refId: routine.id,
    title: routine.name,
    steps,
    startIdx: Math.max(0, firstOpen)
  });
}

/** Roda uma fila guiada com TUDO o que falta hoje (pendências reais de todos os módulos). */
export function launchDayRunSession(slotConfig = null, title = 'Resolver o dia') {
  const today = todayISO();
  const dayKey = todayDayPT();
  const pending = collectSlotPendingItems(
    slotConfig || { areas: [], shift: 'any', maxItems: 25, includeUndated: true, includeExtras: true },
    today,
    dayKey
  );
  if (!pending.length) {
    toast('Tudo resolvido por hoje!', 'emerald');
    return;
  }
  const steps = pending.map((it) => ({
    id: `day_${it.key}`,
    kind: 'life-item',
    badge: it.group || 'Hoje',
    title: it.title,
    subtitle: it.sub || '',
    durationSec: 0,
    lifeRef: makeLifeRef(it)
  }));
  startCustomSession({
    mode: 'dayrun',
    refId: 'dayrun',
    title,
    steps,
    startIdx: 0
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

/** Anota o que aconteceu com o passo atual: 'done' (feito) ou 'skip' (pulado). */
function markStep(result) {
  const step = session.steps[session.idx];
  // Pular a pausa é seguir em frente, não é deixar algo para depois.
  if (step && step.result !== 'done') step.result = step.kind === 'break' ? 'done' : result;
}

/** Dia em que a sessão começou: quem termina depois da meia-noite não marca o dia novo. */
const isoOf = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const sessionDay = () => isoOf(session.startedAt || Date.now());
const crossedMidnight = () => sessionDay() !== todayISO();

/** Pausa não é passo: fica fora de toda contagem. */
const isStep = (s) => s.kind !== 'break';
const stepsTotal = () => session.steps.filter(isStep).length;
const stepsDone = () => session.steps.filter(s => isStep(s) && s.result === 'done').length;
const stepPos = (idx = session.idx) => Math.max(1, session.steps.slice(0, idx + 1).filter(isStep).length);

/** Depois de pular ou adiar não há do que descansar: a pausa seguinte some. */
function dropNextBreak(from) {
  const next = session.steps[nextOpenIndex(from)];
  if (next?.kind === 'break') next.result = 'done';
}

/** Próximo passo ainda não feito depois de `from` (pula os que já estavam marcados). */
function nextOpenIndex(from) {
  const i = session.steps.findIndex((s, k) => k > from && s.result !== 'done');
  return i < 0 ? session.steps.length : i;
}

function finishSession() {
  clearSessionTimer();
  clearPersistedSession();
  releaseWakeLock('session');
  session.finished = true;
  const today = sessionDay();
  const late = crossedMidnight();

  if (session.mode === 'routine' && !late) {
    const routine = state.routines.find(item => item.id === session.refId);
    // Rotina dentro da rotina, de dentro para fora: passos dela fechados fecham o item que a chama.
    const used = [...new Set([routine, ...session.steps.map(s => state.routines.find(r => r.id === s.routineId))])].filter(Boolean).reverse();
    used.forEach(r => {
      routineSteps(r).filter(t => t.syncType === 'subroutine' && !t.done && routineDone(state.routines.find(x => x.id === t.syncTargetId)))
        .forEach(t => { t.done = true; applyTaskSync(t, true); });
      settleRoutine(r); // só conta como concluída se nada foi pulado
    });
  }
  const didKind = (kind) => session.steps.some(s => s.kind === kind && s.result === 'done');
  if (didKind('exercise') || (session.mode === 'workout' && !session.steps.some(s => s.kind === 'exercise') && stepsDone())) {
    if (late) {
      if (state.tracker.history[today]) state.tracker.history[today].workout = true;
    } else {
      state.tracker.workoutDoneDate = today;
      state.tracker.workoutAutoDate = null;
    }
  }
  if (didKind('study-focus')) {
    state.tracker.history[today] = state.tracker.history[today] || {
      water: state.tracker.waterBlocks, routines: 0, meds: 0, meals: 0, workout: false, study: true
    };
    state.tracker.history[today].study = true;
  }

  saveState();
  haptic('success');
  playSfx('complete');
  refreshRoutineWidget();
  renderSessionOverlay();
}

function loadSessionStep(index) {
  clearSessionTimer();
  session.idx = index;
  stepShownAt = Date.now();

  const step = session.steps[index];
  if (!step) {
    finishSession();
    return;
  }

  session.secTotal = Math.max(0, Number(step.durationSec) || 0);
  session.secLeft = session.secTotal;
  session.stopwatchSec = 0;
  const realItem = getSessionRealItem(step);
  session.checklistOpen = ((realItem?.preTasks?.length || 0) + (realItem?.subTasks?.length || 0)) > 0;

  if (step.kind === 'breathing' && step.pattern) {
    initBreathState(step.pattern);
  }

  // Pré-carrega a demonstração do próximo exercício
  const nextStep = session.steps[nextOpenIndex(index)];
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
  refreshRoutineWidget();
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
/** Fim do "só 5 min": começar já valeu; a pessoa diz se acabou ou se quer mais um pouco. */
function renderTaskFinished() {
  const task = (state.standaloneTasks || []).find(t => t.id === session.refId);
  const min = Math.max(1, Math.round((Date.now() - (session.startedAt || Date.now())) / 60000));
  return `
    <div class="zen-stage" style="margin:auto">
      <div class="zen-finish-ico" aria-hidden="true">${icon('check', 34)}</div>
      <h2 class="zen-title">Você começou</h2>
      <p class="small muted">${esc(task?.title || session.steps[0]?.title || '')} · ${min} min</p>
      <div class="col mt-2 zen-finish-acts">
        ${task ? '<button type="button" class="btn btn-primary" data-action="session-task-done">Terminei a tarefa</button>' : ''}
        <button type="button" class="btn" data-action="session-task-more">Mais 5 min</button>
        <button type="button" class="btn btn-ghost" data-action="session-close">Continuo depois</button>
      </div>
    </div>`;
}

function renderFinishedScreen() {
  if (session.mode === 'task') return renderTaskFinished();
  const studyStep = session.steps.find(s => s.kind === 'study-focus' && s.courseId && s.subjectId);
  const restartBtn = session.mode === 'routine'
    ? `<button type="button" class="btn btn-sm btn-ghost" data-action="session-restart">Refazer</button>`
    : '';

  const total = stepsTotal();
  const done = stepsDone();
  const left = total - done;
  const min = Math.max(1, Math.round((Date.now() - (session.startedAt || Date.now())) / 60000));
  const leftSteps = session.steps.filter(s => isStep(s) && s.result !== 'done');

  return `
    <div class="zen-stage" style="margin:auto">
      <div class="zen-finish-ico ${left ? 'is-partial' : ''}" aria-hidden="true">${left ? `${done}/${total}` : icon('check', 34)}</div>
      <h2 class="zen-title">${left ? (done ? `Você fez ${done} de ${total}` : 'Sessão encerrada') : 'Tudo feito'}</h2>
      <p class="small muted">${esc(session.title)}${min <= 180 ? ` · ${min} min` : ''}${left && done ? '. O que você fez já conta.' : ''}</p>
      ${left ? `
        <div class="card col" style="width:100%;max-width:420px;text-align:left;gap:6px">
          <span class="tiny muted">Ficou para depois</span>
          ${leftSteps.slice(0, 4).map(s => `<span class="small trunc-1">${esc(s.title)}</span>`).join('')}
          ${leftSteps.length > 4 ? `<span class="tiny muted">e mais ${leftSteps.length - 4}</span>` : ''}
        </div>` : ''}
      <div class="row-wrap mt-2" style="justify-content:center">
        ${studyStep ? `
          <button type="button" class="btn btn-sm btn-cyan" data-action="session-study-plus-lesson" data-cid="${esc(studyStep.courseId)}" data-sid="${esc(studyStep.subjectId)}">
            +1 aula concluída na matéria
          </button>
        ` : ''}
        ${left ? '<button type="button" class="btn btn-ghost" data-action="session-do-left">Fazer o que faltou</button>' : ''}
        <button type="button" class="btn btn-primary" data-action="session-close">Voltar</button>
        ${left ? '' : restartBtn}
      </div>
    </div>
  `;
}

/** "Este passo até 21:40 · tudo até 22:05": ajuda quem perde a noção do tempo. */
function etaText() {
  const step = session.steps[session.idx];
  if (!step) return '';
  const now = Date.now();
  const stepLeft = step.stopwatch || step.kind === 'breathing' ? null : session.secLeft;
  const open = session.steps.filter((s, i) => i === session.idx || (i > session.idx && s.result !== 'done'));
  const all = formatEndHHMM(now + remainingSeconds(open, 0, stepLeft > 0 ? stepLeft : null) * 1000);
  const parts = [];
  if (stepLeft > 0) parts.push(`Este passo até ${formatEndHHMM(now + stepLeft * 1000)}`);
  if (open.length > 1) parts.push(`${parts.length ? 'tudo' : 'Tudo'} até cerca de ${all}`);
  return parts.join(' · ');
}

function renderChecklistSection(pre, sub) {
  const total = pre.length + sub.length;
  if (!total) return '';
  const doneCount = [...pre, ...sub].filter(item => item.done).length;

  return `
    <div id="sess-checklist-wrap" class="session-check mt-2" style="width:100%;max-width:520px;text-align:left">
      <button type="button" class="between" style="width:100%;background:none;border:none;cursor:pointer;padding:0" data-action="session-toggle-checklist">
        <span class="small muted">Passos pequenos <span id="sess-check-count">${doneCount}/${total}</span></span>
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

function renderAutocuidadoChecklist(realItem) {
  if (realItem?.syncType !== 'autocuidado_turn') return '';
  const turn = realItem.syncTargetId === 'noite' ? 'noite' : 'manha';
  const items = autocuidadoTurnItems(turn, todayISO());
  if (!items.length) {
    return `<div class="zen-life-card"><span class="tiny mono primary">AUTOCUIDADO · ${turn === 'noite' ? 'NOITE' : 'MANHÃ'}</span><p class="tiny muted">Nenhum cuidado cadastrado neste turno ainda.</p></div>`;
  }
  const doneCount = items.filter((x) => x.done).length;
  return `
    <div id="sess-ac-wrap" class="session-check mt-2" style="width:100%;max-width:520px;text-align:left">
      <div class="between mb-2">
        <span class="small muted">Autocuidado · ${turn === 'noite' ? 'Noite' : 'Manhã'}</span>
        <span class="tiny mono primary" id="sess-ac-count">${doneCount}/${items.length}</span>
      </div>
      <div class="col" style="gap:6px">
        ${items.map((item) => `
          <button type="button" class="sub-row" data-action="session-ac-toggle" data-kind="${esc(item.kind)}" data-id="${esc(item.id)}" data-turn="${esc(item.turn)}">
            <span class="chk ${item.done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
            <span class="small flex-1 ${item.done ? 'strike' : ''}">${esc(item.name)}</span>
            ${item.meta ? `<span class="tiny muted">${esc(item.meta)}</span>` : ''}
          </button>`).join('')}
      </div>
    </div>`;
}

function renderStepSpecificBody(step) {
  if (step.kind === 'breathing') {
    const phase = session.breath.phases[session.breath.phaseIdx] || { label: 'Inspire', cls: 'inhale' };
    return `
      <div class="breath-wrap">
        <div class="breath-orb-stage ${phase.cls}" id="breath-stage">
          <div class="breath-halo" aria-hidden="true"></div>
          <div class="breath-circle ${phase.cls}" id="breath-circle">
            <div class="mono bold" id="breath-phase-lbl" style="font-size:15px">${esc(phase.label)}</div>
            <div class="mono primary" id="breath-phase-sec" style="font-size:30px;font-variant-numeric:tabular-nums">${session.breath.phaseSecLeft}s</div>
          </div>
        </div>
        <div class="tiny mono muted" id="breath-cycle-lbl">Ciclo ${session.breath.cycle} de ${session.breath.totalCycles}</div>
        ${step.note ? `<p class="tiny muted">${esc(step.note)}</p>` : ''}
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
        ${driveHref ? `<a class="btn btn-xs btn-cyan" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">Materiais no Drive</a>` : ''}
        ${platHref ? `<a class="btn btn-xs btn-ghost" href="${esc(platHref)}" target="_blank" rel="noopener noreferrer">Abrir aula</a>` : ''}
      </div>
    ` : '';
  }

  if (step.kind === 'kitchen-jump') {
    return `
      <div class="zen-cue-card">
        <p class="small muted mb-2">Abra o Modo Cozinha para ver ingredientes e timers. Ao fechar, você volta direto para este passo da rotina.</p>
        <button type="button" class="btn btn-sm btn-primary" data-action="session-open-kitchen">${icon('flame', 13)} Abrir Modo Cozinha</button>
      </div>
    `;
  }

  if (step.kind === 'workout-pick') {
    const locs = state.workout?.locations || {};
    const chips = Object.keys(locs).flatMap((locKey) => {
      const loc = locs[locKey];
      const lbl = loc?.label || getWorkoutModalityLabel(locKey);
      return (loc?.splits || []).map((sp) => `
        <button type="button" class="fill-chip" data-action="session-splice-workout" data-loc="${esc(locKey)}" data-split="${esc(sp.id)}">
          ${icon('dumbbell', 13)} ${esc(lbl)} · ${esc(sp.name.split('—')[0].trim())}
        </button>`);
    });
    return `
      <div class="zen-life-card">
        <span class="tiny mono primary">ESCOLHA O TREINO DE HOJE</span>
        <div class="zen-inline-picks">${chips.join('') || '<span class="tiny muted">Nenhum treino cadastrado.</span>'}</div>
        <p class="tiny muted">Ao terminar os exercícios, a rotina continua de onde parou.</p>
      </div>
    `;
  }

  if (step.kind === 'study-pick') {
    const modes = [['sprint', 'Sprint 15m'], ['pomodoro', 'Pomodoro 25m'], ['deep', 'Foco 50m'], ['free', 'Livre']];
    return `
      <div class="zen-life-card">
        <span class="tiny mono primary">ESCOLHA O RITMO DE FOCO</span>
        <div class="zen-inline-picks">
          ${modes.map(([m, lbl]) => `<button type="button" class="fill-chip" data-action="session-splice-study" data-mode="${m}">${icon('book', 13)} ${lbl}</button>`).join('')}
        </div>
      </div>
    `;
  }

  if (step.kind === 'sleep-quick') {
    const cur = Number(state.tracker.sleepHours) || 0;
    const opts = [5, 6, 7, 7.5, 8, 9];
    return `
      <div class="zen-life-card">
        <span class="tiny mono primary">QUANTAS HORAS VOCÊ DORMIU?</span>
        <div class="zen-inline-picks">
          ${opts.map((h) => `<button type="button" class="fill-chip ${cur === h ? 'on' : ''}" data-action="session-set-sleep" data-hours="${h}">${String(h).replace('.', ',')}h</button>`).join('')}
        </div>
      </div>
    `;
  }

  if (step.kind === 'energy-mood') {
    const cur = wellnessDay(state, todayISO());
    const row = (field, label, val) => `
      <div>
        <div class="between mb-1"><span class="tiny mono muted">${label}</span><span class="tiny primary">${val ? LEVELS[val - 1] : 'Toque para marcar'}</span></div>
        <div class="zen-inline-picks">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="fill-chip ${val === n ? 'on' : ''}" data-action="session-set-wellness" data-field="${field}" data-val="${n}">${n}</button>`).join('')}
        </div>
      </div>`;
    return `<div class="zen-life-card">${row('energy', 'ENERGIA', cur.energy)}${row('mood', 'HUMOR', cur.mood)}</div>`;
  }

  if (step.kind === 'flashcards-run') {
    const cards = state.mods?.estudos?.cards || [];
    const due = dueQueue(cards, todayISO()).length;
    return `
      <div class="zen-life-card">
        <span class="tiny mono primary">CARTÕES DE REVISÃO</span>
        <p class="small">${due ? `${due} ${due === 1 ? 'cartão vencendo' : 'cartões vencendo'} hoje.` : 'Nenhum cartão pendente hoje.'}</p>
        ${due ? `<button type="button" class="btn btn-sm btn-primary" data-action="estudos-review-deck" data-sid="">${icon('sparkles', 13)} Revisar cartões agora</button>` : ''}
      </div>
    `;
  }

  if (step.kind === 'project-sprint') {
    return step.projectRef ? `
      <div class="zen-life-card">
        <span class="tiny mono primary">PRÓXIMA AÇÃO DO PROJETO</span>
        <p class="small muted">Ao tocar em Concluir, esta etapa já é marcada como feita em <strong>${esc(step.subtitle || 'Projetos')}</strong>.</p>
      </div>
    ` : '';
  }

  if (step.kind === 'life-item' && step.lifeRef) {
    const ref = step.lifeRef;
    const doneNow = isLifeRefDone(ref, todayISO());
    if (ref.sourceKind === 'sleep') {
      const cur = Number(state.tracker.sleepHours) || 0;
      const opts = [5, 6, 7, 7.5, 8, 9];
      return `
        <div class="zen-life-card">
          <span class="tiny mono primary">ANOTAR SONO EM 1 TOQUE</span>
          <div class="zen-inline-picks">
            ${opts.map((h) => `<button type="button" class="fill-chip ${cur === h ? 'on' : ''}" data-action="session-set-sleep" data-hours="${h}">${String(h).replace('.', ',')}h</button>`).join('')}
          </div>
        </div>`;
    }
    if (ref.sourceKind === 'workout') {
      const locs = state.workout?.locations || {};
      const chips = Object.keys(locs).flatMap((locKey) => {
        const loc = locs[locKey];
        const lbl = loc?.label || getWorkoutModalityLabel(locKey);
        return (loc?.splits || []).slice(0, 3).map((sp) => `
          <button type="button" class="fill-chip" data-action="session-splice-workout" data-loc="${esc(locKey)}" data-split="${esc(sp.id)}">
            ${icon('dumbbell', 13)} ${esc(lbl)} · ${esc(sp.name.split('—')[0].trim())}
          </button>`);
      });
      return `
        <div class="zen-life-card">
          <span class="tiny mono primary">INICIAR TREINO DENTRO DA ROTINA</span>
          <div class="zen-inline-picks">${chips.join('')}</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-go-life-ref">Abrir tela de Treino (volto depois)</button>
        </div>`;
    }
    if (ref.sourceKind === 'study') {
      const modes = [['sprint', 'Sprint 15m'], ['pomodoro', 'Pomodoro 25m'], ['deep', 'Foco 50m']];
      return `
        <div class="zen-life-card">
          <span class="tiny mono primary">ESTUDAR DENTRO DA ROTINA</span>
          <div class="zen-inline-picks">
            ${modes.map(([m, lbl]) => `<button type="button" class="fill-chip" data-action="session-splice-study" data-mode="${m}">${icon('book', 13)} ${lbl}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-go-life-ref">Abrir Estudos (volto depois)</button>
        </div>`;
    }
    if (ref.sourceKind === 'mod' && ref.mod === 'estudos' && ref.modId === 'cards') {
      return `
        <div class="zen-life-card">
          <span class="tiny mono primary">FLASHCARDS</span>
          <p class="small muted">Revise os cartões sem sair da rotina.</p>
          <button type="button" class="btn btn-sm btn-primary" data-action="estudos-review-deck" data-sid="">${icon('sparkles', 13)} Revisar cartões</button>
        </div>`;
    }
    if (ref.sourceKind === 'meal') {
      const meal = dayMeals(state, todayDayPT()).find((m) => m.meal.id === ref.refId);
      const dish = meal?.dish && !meal.free ? meal.dish : null;
      return `
        <div class="zen-life-card">
          <span class="tiny mono primary">${esc(dish ? dish.name : 'REFEIÇÃO')}</span>
          <div class="row-wrap" style="gap:6px">
            <button type="button" class="btn btn-xs btn-cyan" data-action="session-open-kitchen" data-dish="${esc(dish?.id || '')}">${icon('flame', 13)} Cozinhar</button>
            <span class="tiny muted" style="align-self:center">Ou toque em Concluir se já comeu.</span>
          </div>
        </div>`;
    }
    const nav = lifeRefNavigation(ref);
    if ((ref.open || ref.nav) && nav) {
      return `
        <div class="zen-life-card">
          <div class="between"><span class="tiny mono primary">${esc(ref.group || 'VIDA')}</span>${doneNow ? '<span class="badge badge-cyan">Feito</span>' : ''}</div>
          <p class="small muted">Resolva em ${esc(ref.group || 'sua seção')}: a rotina fica minimizada embaixo para você voltar com 1 toque.</p>
          <button type="button" class="btn btn-sm btn-primary" data-action="session-go-life-ref">${icon('chevronRight', 14)} Abrir ${esc(ref.group || 'seção')} e voltar depois</button>
        </div>`;
    }
    return `
      <div class="zen-life-card">
        <div class="between"><span class="tiny mono primary">${esc(ref.group || 'HOJE')}</span>${doneNow ? '<span class="badge badge-cyan">Já feito</span>' : ''}</div>
        <p class="tiny muted">${doneNow ? 'Já marcado como feito hoje — pode avançar.' : 'Toque em Concluir abaixo para marcar como feito no app.'}</p>
      </div>`;
  }

  if (step.kind === 'news-briefing') {
    const brief = state.news?.todayBrief;
    const feed = brief?.feedItems || state.news?.feedItems || [];
    const topItems = feed.slice(0, 6);
    return `
      <div class="zen-news-card col" style="width:100%;max-width:520px;text-align:left;gap:10px">
        <div class="between">
          <span class="tiny mono primary bold">DESTAQUES DE HOJE</span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-news-refresh">${icon('refresh', 12)} Atualizar</button>
        </div>
        ${topItems.length ? `
          <div class="col" style="gap:6px">
            ${topItems.map(item => `
              <a class="zen-news-row" href="${esc(safeHref(item.url || item.link) || '#')}" target="_blank" rel="noopener noreferrer">
                <div class="tiny mono primary">${esc(item.category || 'Geral')} · ${esc(item.source || '')}</div>
                <div class="small">${esc(item.title)}</div>
              </a>
            `).join('')}
          </div>
        ` : `<p class="tiny muted">Nenhum destaque carregado hoje. Toque em Atualizar para puxar o briefing.</p>`}
      </div>
    `;
  }

  if (step.kind === 'journal-focus') {
    return `
      <div class="col" style="width:100%;max-width:520px;text-align:left;gap:8px">
        <textarea class="textarea" id="sess-journal-txt" style="min-height:140px;line-height:1.6" placeholder="Escreva seus pensamentos livremente... Ao concluir o passo, salvamos automaticamente nos Cadernos."></textarea>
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
  overlay.dataset.stepKind = step?.kind || '';
  const realItem = getSessionRealItem(step);
  const remainingCount = session.steps.filter((x, i) => i > session.idx && isStep(x) && x.result !== 'done').length;
  const nextIdx = nextOpenIndex(session.idx);
  const nextStep = session.steps[nextIdx] || null;
  const isLastStep = !nextStep;
  const nextReal = session.steps.find((s, i) => i >= nextIdx && isStep(s) && s.result !== 'done');
  const ratio = session.secTotal > 0 ? Math.max(0, Math.min(1, (session.secTotal - session.secLeft) / session.secTotal)) : 0;
  const timerPct = Math.round(ratio * 100);
  const ringOffset = RING_CIRCUMFERENCE * (1 - ratio);
  const urgentClass = !step.stopwatch && session.secLeft <= 10 && session.secLeft > 0 ? 'urgent' : '';
  const showStandardTimer = step.kind !== 'breathing' && (session.secTotal > 0 || step.stopwatch);
  const canAdjustTime = !step.stopwatch && step.kind !== 'breathing';
  const playing = isMusicPlaying();
  const musicTitle = getMusicTitle();
  const curBgMode = state.ui.sessionBg?.mode || 'aurora';
  const statusText = session.running
    ? (step.stopwatch ? 'CONTANDO' : 'EM FOCO')
    : (!step.stopwatch && session.secLeft === 0 && session.secTotal > 0 ? 'CONCLUÍDO' : 'PAUSADO');

  const segBars = session.steps.length <= 24
    ? `<div class="zen-seg-track" aria-hidden="true">${session.steps.map((_, i) => `<span class="zen-seg ${i === session.idx ? 'now' : (session.steps[i].result || '')}"></span>`).join('')}</div>`
    : `<div class="zen-progress-rail"><i style="width:${Math.round(((session.idx + 1) / session.steps.length) * 100)}%"></i></div>`;

  overlay.innerHTML = `
    ${segBars}

    <div class="zen-topbar">
      <button type="button" class="btn btn-xs btn-ghost zen-step-pill" data-action="session-toggle-drawer" title="Ver fila de passos">
        <span class="mono primary bold">${step.kind === 'break' ? 'Pausa' : `Passo ${stepPos()} de ${stepsTotal()}`}</span>
        <span class="hide-mob muted">· ${esc(session.title)}</span>
        <span class="tiny dim">▾</span>
      </button>

      <div class="row" style="gap:6px">
        <div class="zen-music-bar" id="zen-music-pill">
          <div class="eq-bars ${playing ? 'playing primary' : 'muted'}" aria-hidden="true"><span></span><span></span><span></span></div>
          <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 6px;min-height:30px" data-action="session-music-toggle">
            ${playing ? esc(musicTitle.slice(0, 12)) : 'Lo-fi'}
          </button>
          <button type="button" class="btn btn-xs btn-ghost" style="border:none;padding:2px 6px;min-height:30px" data-action="session-music-picker" title="Escolher playlist / MP3" aria-label="Escolher música">♪</button>
        </div>

        <button
          type="button"
          class="btn btn-icon zen-top-ico ${session.alertEnabled ? 'primary' : ''}"
          data-action="session-toggle-alert"
          aria-label="${session.alertEnabled ? 'Desativar alerta sonoro e vibração' : 'Ativar alerta sonoro e vibração'}"
          title="${session.alertEnabled ? 'Som e vibração ao encerrar: ON' : 'Som e vibração ao encerrar: OFF'}"
        >${icon(session.alertEnabled ? 'volume' : 'volumeX', 16)}</button>

        <button
          type="button"
          class="btn btn-icon zen-top-ico"
          data-action="session-minimize"
          aria-label="Minimizar rotina para usar o app"
          title="Minimizar rotina"
        >${icon('chevronDown', 16)}</button>

        <button type="button" class="btn btn-icon zen-top-ico" data-action="session-close" aria-label="Sair da sessão">✕</button>
      </div>
    </div>

    <div id="zen-steps-drawer" class="zen-steps-drawer ${session.stepsDrawerOpen ? '' : 'hidden'}">
      <div class="between mb-2" style="flex-wrap:wrap;gap:6px">
        <span class="tiny mono muted">FILA · ${remainingCount === 0 ? 'Último passo' : `Faltam ${remainingCount}`}</span>
        <div class="row" style="gap:4px">
          ${[['aurora', 'Aurora'], ['theme', 'Limpo'], ['topo', 'Relevo']].map(([m, l]) => `
            <button type="button" class="btn btn-xs ${curBgMode === m ? 'btn-cyan' : 'btn-ghost'}" data-action="session-bg-mode" data-mode="${m}">${l}</button>
          `).join('')}
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-toggle-auto" id="sess-auto-btn">Auto: ${state.ui.autoTimer ? 'ON' : 'OFF'}</button>
        </div>
      </div>
      <div class="col" style="gap:4px">
        ${session.steps.map((s, i) => `
          <button type="button" class="sub-row ${i === session.idx ? 'primary bold' : (s.result ? 'muted' : '')}" style="justify-content:space-between;width:100%;min-height:36px" data-action="session-jump-step" data-idx="${i}">
            <span class="row" style="gap:8px;min-width:0"><span class="zen-step-mark ${i === session.idx ? 'now' : (s.result || '')}" aria-label="${s.result === 'done' ? 'Feito' : (s.result === 'skip' ? 'Pulado' : 'A fazer')}">${s.result === 'done' ? icon('check', 11) : ''}</span><span class="trunc-1">${esc(s.title)}</span></span>
            <span class="tiny dim">${esc(s.sectionName || s.badge || '')}</span>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="zen-stage">
      ${step.sectionName ? `
        <div class="zen-context-pill">
          <span class="primary bold">${esc(step.sectionName)} (${esc(step.sectionPos || '')})</span>
          ${step.returnToTitle ? `<span class="dim">→ ${esc(step.returnToTitle)}</span>` : ''}
        </div>
      ` : (step.badge ? `<span class="badge badge-cyan">${esc(step.badge)}</span>` : '')}

      <div class="zen-step-head">
        <h1 class="zen-title">${esc(step.title)}</h1>
        ${step.subtitle ? `<p class="small muted">${esc(step.subtitle)}</p>` : ''}
        ${step.kind === 'exercise' ? `<button type="button" class="btn btn-sm btn-ghost treino-sess-load mt-1" data-action="ex-log" data-id="${esc(step.id)}">Carga: <span data-load-of="${esc(step.id)}">${esc(exerciseLoadLabel(state.workout, step.demoItem || step) || 'registrar')}</span></button>` : ''}
      </div>

      ${showStandardTimer ? `
        <div class="zen-timer-shell ${step.stopwatch ? 'is-stopwatch' : ''}">
          <!-- Anel SVG de precisão (modos Arredondado & Equilibrado) -->
          <div class="zen-ring-wrap">
            <svg class="zen-ring-svg" viewBox="0 0 220 220" aria-hidden="true">
              <circle class="zen-ring-track" cx="110" cy="110" r="${RING_RADIUS}" />
              ${!step.stopwatch ? `
                <circle
                  id="sess-ring-fill"
                  class="zen-ring-fill ${urgentClass}"
                  cx="110"
                  cy="110"
                  r="${RING_RADIUS}"
                  stroke-dasharray="${RING_CIRCUMFERENCE}"
                  stroke-dashoffset="${ringOffset}"
                />
              ` : ''}
            </svg>
            <div class="zen-ring-center">
              <span class="zen-timer-status" id="sess-timer-status">${statusText}</span>
              <div class="zen-digits ${urgentClass}" id="sess-timer-val">${fmtTimer(step.stopwatch ? session.stopwatchSec : session.secLeft)}</div>
              ${!step.stopwatch ? `<span class="zen-timer-pct" id="sess-timer-pct">${timerPct}%</span>` : `<span class="zen-timer-pct">LIVRE</span>`}
            </div>
          </div>

          <!-- Barra técnica calibrada (visível no modo Quadrado / Técnico) -->
          ${!step.stopwatch ? `
            <div class="zen-tech-meter" aria-hidden="true">
              <div class="zen-tech-track">
                <i id="sess-timer-bar" class="zen-tech-fill ${urgentClass}" style="width:${timerPct}%"></i>
              </div>
              <div class="zen-tech-ticks">
                <span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span>
              </div>
            </div>
          ` : ''}
        </div>
      ` : ''}

      ${renderStepSpecificBody(step)}
      ${renderAutocuidadoChecklist(realItem)}
      ${renderChecklistSection(realItem?.preTasks || [], realItem?.subTasks || [])}

      ${nextReal ? `
        <button type="button" class="zen-next-pill" data-action="session-toggle-drawer" title="Ver próximos passos">
          <span class="tiny mono dim">PRÓXIMO</span>
          <span class="small flex-1" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nextReal.title)}</span>
          ${nextReal.durationSec ? `<span class="tiny mono muted">${fmtTimer(nextReal.durationSec)}</span>` : ''}
        </button>
      ` : (session.steps.length > 1 ? '<div class="tiny mono dim" style="letter-spacing:0.08em">ÚLTIMO PASSO</div>' : '')}

      <div class="zen-eta tiny muted" id="sess-eta">${esc(etaText())}</div>

      <div class="zen-immersion-hint" aria-hidden="true">Toque na tela para mostrar controles</div>
    </div>

    <!-- DOCK ERGONÔMICO NA ZONA DO DEDÃO -->
    <div class="zen-dock">
      ${(showStandardTimer || step.kind === 'breathing') ? `
        <div class="zen-transport">
          ${canAdjustTime ? `
            <button type="button" class="btn btn-ghost zen-delta-btn" data-action="session-timer-delta" data-delta="-60" aria-label="Remover 1 minuto">−1m</button>
          ` : `<span class="zen-delta-spacer" aria-hidden="true"></span>`}

          <button
            type="button"
            class="zen-play-btn ${session.running ? 'is-running' : ''}"
            id="sess-toggle-btn"
            data-action="session-timer-toggle"
            aria-label="${session.running ? 'Pausar cronômetro' : 'Iniciar cronômetro'}"
          >${session.running ? icon('pause', 24) : icon('play', 24)}</button>

          ${canAdjustTime ? `
            <button type="button" class="btn btn-ghost zen-delta-btn" data-action="session-timer-delta" data-delta="60" aria-label="Adicionar 1 minuto">+1m</button>
          ` : `<span class="zen-delta-spacer" aria-hidden="true"></span>`}
        </div>
      ` : `
        <div class="zen-quick-timer-row">
          ${step.kind === 'exercise' && step.demoItem?.restSec ? `<button type="button" class="btn btn-sm btn-cyan" data-action="rest-start" data-sec="${Number(step.demoItem.restSec)}">Descanso <span data-rest-val>${fmtTimer(step.demoItem.restSec)}</span></button>` : ''}
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-timer-delta" data-delta="60">+ Cronometrar 1m</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-timer-delta" data-delta="300">+ 5m</button>
        </div>
      `}

      <div class="zen-cta-row">
        ${session.steps.length > 1 ? `<button type="button" class="btn btn-ghost zen-nav-btn" data-action="session-prev" ${session.idx === 0 ? 'disabled' : ''} aria-label="Passo anterior">${icon('chevronLeft', 18)}</button>` : ''}
        ${step.result === 'done' && isStep(step)
          ? '<button type="button" class="btn btn-ghost zen-skip-btn" data-action="session-undo">Não fiz</button>'
          : '<button type="button" class="btn btn-ghost zen-skip-btn" data-action="session-stuck">Travei</button>'}
        <button type="button" class="btn btn-primary zen-done-btn" data-action="session-done-next">
          ${icon('check', 16)}
          <span>${isLastStep ? 'Finalizar' : 'Concluir'}</span>
        </button>
      </div>
    </div>
  `;
}

/** Travou no passo: quatro saídas prontas, sem precisar pensar no que fazer. */
function openStuckModal() {
  const step = session.steps[session.idx];
  if (!step) return;
  const canSplit = !!getSessionRealItem(step) && !step.parentTaskId;
  const canTime = !step.stopwatch && step.kind !== 'breathing';
  const option = (action, ico, title, sub) => `
    <button type="button" class="diet-pick-row" data-action="${action}">
      <span class="hub-tile-ico" aria-hidden="true">${icon(ico, 15)}</span>
      <span class="flex-1"><span class="small bold" style="display:block">${title}</span><span class="tiny muted">${sub}</span></span>
    </button>`;
  openModal('Travou? Tudo bem', `
    <div class="col" style="gap:8px">
      <p class="small muted">${esc(step.title)}</p>
      ${canTime ? option('session-two-min', 'clock', 'Fazer só 2 minutos', 'Começar é a parte mais difícil') : ''}
      ${nextOpenIndex(session.idx) < session.steps.length ? option('session-later', 'refresh', 'Deixar para o fim', 'Vai para o fim da fila de hoje') : ''}
      ${option('session-skip', 'chevronRight', 'Pular hoje', 'Sem culpa: segue para o próximo')}
      ${canSplit ? `
        <div class="card col" style="gap:8px">
          <label class="small bold" for="sess-split">Dividir em passos pequenos</label>
          <textarea class="textarea" id="sess-split" rows="3" placeholder="Um por linha. Ex: pegar o copo"></textarea>
          <button type="button" class="btn btn-sm btn-primary" data-action="session-split-save">Dividir</button>
        </div>` : ''}
    </div>`, '<button type="button" class="btn btn-ghost" data-action="close-modal">Voltar</button>', { noAutoFocus: true });
}

/* -------------------- EVENTOS (SEM RE-RENDERIZAR IMAGENS/GIFS!) -------------------- */
const CLICK_ACTIONS = {
  'session-start-routine': (el) => {
    closeModal();
    launchRoutineSession(el.dataset.id);
  },
  'session-start-news': () => {
    closeModal();
    startCustomSession({
      mode: 'news',
      refId: 'briefing',
      title: 'Notícias do dia',
      steps: [{
        id: 'brief_step',
        kind: 'news-briefing',
        badge: 'Leitura Rápida · 5m',
        title: 'Notícias do dia',
        durationSec: 300
      }]
    });
  },
  'session-start-journal': () => {
    closeModal();
    startCustomSession({
      mode: 'journal',
      refId: 'journal',
      title: 'Escrita em Foco',
      steps: [{
        id: 'journal_step',
        kind: 'journal-focus',
        badge: 'Cadernos · 10m',
        title: 'Escrita Livre',
        durationSec: 600
      }]
    });
  },
  'session-start-task-focus': (el) => {
    closeModal();
    const title = el.dataset.title || 'Bloco de Foco';
    const min = Math.max(5, Number(el.dataset.min) || 25);
    if ((state.standaloneTasks || []).some(t => t.id === el.dataset.id)) {
      startCustomSession({
        mode: 'task',
        refId: el.dataset.id,
        title: 'Tarefa',
        steps: [{ id: el.dataset.id, kind: 'task-focus', title, subtitle: `Só ${min} minutos. Depois você decide.`, durationSec: min * 60 }]
      });
      if (!session.running) startSessionTimer();
      return;
    }
    startCustomSession({
      mode: 'study',
      refId: el.dataset.id || 'task',
      title: 'Foco em Tarefa',
      steps: [{
        id: el.dataset.id || 'task_f',
        kind: 'study-focus',
        badge: `Foco · ${min}m`,
        title,
        subtitle: 'Uma coisa de cada vez. Você pode sair do app que continuamos rodando.',
        durationSec: min * 60
      }]
    });
  },
  'session-news-refresh': async () => {
    const mod = await import('../modules/noticias.js');
    await mod.runNewsBriefingFetch({ silent: false, render: () => renderSessionOverlay() });
  },
  'session-start-prep': () => {
    closeModal();
    launchPrepSession();
  },
  'session-start-dayrun': () => {
    closeModal();
    launchDayRunSession();
  },
  'session-start-all-tasks': () => {
    closeModal();
    launchDayRunSession(
      { areas: ['tarefas'], shift: 'any', maxItems: 50, includeUndated: true, includeExtras: true },
      'Fazer todas as tarefas'
    );
  },
  'session-minimize': (_, render) => {
    minimizeSession();
    playSfx('tap_soft');
    render();
  },
  'session-restore': () => {
    playSfx('pop');
    restoreSession();
  },
  'session-close': (_, render) => {
    hideSession();
    render();
  },
  'session-toggle-drawer': () => {
    session.stepsDrawerOpen = !session.stepsDrawerOpen;
    const dr = document.getElementById('zen-steps-drawer');
    if (dr) dr.classList.toggle('hidden', !session.stepsDrawerOpen);
    scheduleImmersion();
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
  'session-open-kitchen': (el) => {
    clearSessionTimer();
    const explicitDish = el?.dataset?.dish || '';
    const nextMealDish = !explicitDish
      ? dayMeals(state, todayDayPT()).find((m) => !m.meal.done && m.dish && !m.free)?.dish?.id || ''
      : '';
    import('./kitchen.js').then((m) => m.openKitchenMode(explicitDish || nextMealDish || null, {
      fromRoutine: true,
      onClose: (completed) => {
        if (!session.active) return;
        if (completed) CLICK_ACTIONS['session-done-next']();
        else renderSessionOverlay();
      }
    }));
  },
  'session-splice-workout': (el) => {
    const loc = el.dataset.loc;
    const splitId = el.dataset.split;
    const cur = session.steps[session.idx];
    if (!cur || !loc || !splitId) return;
    const wSteps = buildBodyMindSteps([{ type: 'workout_auto', loc, splitId }]);
    if (!wSteps.length) return toast('Este treino não tem exercícios cadastrados.', 'amber');
    const compiled = wSteps.map((s, i) => ({
      ...s,
      sectionName: cur.title || 'Treino',
      sectionPos: `${i + 1}/${wSteps.length}`,
      returnToTitle: cur.returnToTitle || '',
      parentTaskId: cur.parentTaskId || cur.id,
      routineId: cur.routineId || ''
    }));
    session.steps.splice(session.idx, 1, ...compiled);
    session.sid = Date.now();
    playSfx('pop');
    loadSessionStep(session.idx);
    refreshRoutineWidget(true);
  },
  'session-splice-study': (el) => {
    const mode = el.dataset.mode || 'pomodoro';
    const cur = session.steps[session.idx];
    if (!cur) return;
    const sched = getTodayScheduledStudy();
    const stSteps = buildStudySteps({
      courseId: sched.course?.id || state.courses?.[0]?.id || '',
      subjectId: sched.subject?.id || '',
      mode
    });
    if (!stSteps.length) return;
    const compiled = stSteps.map((s, i) => ({
      ...s,
      sectionName: cur.title || 'Estudos',
      sectionPos: `${i + 1}/${stSteps.length}`,
      returnToTitle: cur.returnToTitle || '',
      parentTaskId: cur.parentTaskId || cur.id,
      routineId: cur.routineId || ''
    }));
    session.steps.splice(session.idx, 1, ...compiled);
    session.sid = Date.now();
    playSfx('pop');
    loadSessionStep(session.idx);
    refreshRoutineWidget(true);
  },
  'session-set-sleep': (el) => {
    const hours = Number(el.dataset.hours) || 0;
    if (!hours) return;
    state.tracker.sleepHours = hours;
    saveState();
    toast(`Sono registrado: ${String(hours).replace('.', ',')}h`, 'emerald');
    CLICK_ACTIONS['session-done-next']();
  },
  'session-set-wellness': (el) => {
    const field = el.dataset.field;
    const val = Number(el.dataset.val) || 0;
    if (!['energy', 'mood'].includes(field) || !val) return;
    const today = todayISO();
    state.vida = state.vida || {};
    state.vida.wellness = state.vida.wellness || {};
    state.vida.wellness[today] = { ...(state.vida.wellness[today] || {}), [field]: val };
    playSfx('click');
    haptic('light');
    saveState();
    renderSessionOverlay();
  },
  'session-go-life-ref': (_, render) => {
    const cur = session.steps[session.idx];
    const nav = lifeRefNavigation(cur?.lifeRef);
    if (!nav) return;
    minimizeSession();
    if (nav.tab) state.activeTab = nav.tab;
    if (nav.mod && nav.sub) state.subTabs[nav.mod] = nav.sub;
    if (nav.projectId) state.ui.activeProjectId = nav.projectId;
    playSfx('click');
    saveState({ notify: false });
    render();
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
    if (btn) btn.textContent = `Auto: ${state.ui.autoTimer ? 'ON' : 'OFF'}`;
  },
  'session-toggle-alert': () => {
    session.alertEnabled = !session.alertEnabled;
    if (!session.alertEnabled) cancelTimerNotification(SESSION_NOTIF_ID);
    else if (session.running && session.secLeft > 0) {
      const step = session.steps[session.idx];
      if (step && !step.stopwatch && step.kind !== 'breathing' && step.kind !== 'guided-cue') {
        scheduleTimerNotification(SESSION_NOTIF_ID, session.title || 'HollowOS', `Tempo encerrado: ${step.title}`, session.secLeft * 1000);
      }
    }
    haptic('light');
    renderSessionOverlay();
  },
  'session-timer-toggle': () => {
    haptic('medium');
    if (session.running) clearSessionTimer();
    else startSessionTimer();
    syncSessionTimerButtonDom();
  },
  'session-timer-delta': (el) => {
    const delta = Number(el.dataset.delta) || 60;
    const wasEmpty = session.secTotal === 0 && session.secLeft === 0;
    const nextLeft = Math.max(10, session.secLeft + delta);
    session.secLeft = nextLeft;
    if (delta > 0) {
      session.secTotal = Math.max(session.secTotal + delta, nextLeft);
    } else {
      session.secTotal = Math.max(session.secTotal, nextLeft);
    }
    if (session.running) {
      session.endTime = Date.now() + session.secLeft * 1000;
      cancelTimerNotification(SESSION_NOTIF_ID);
      const step = session.steps[session.idx];
      if (session.alertEnabled && step && step.kind !== 'guided-cue') {
        scheduleTimerNotification(SESSION_NOTIF_ID, session.title || 'HollowOS', `Tempo encerrado: ${step.title}`, session.secLeft * 1000);
      }
    }
    haptic('light');
    playSfx('click');
    if (wasEmpty) {
      renderSessionOverlay();
      startSessionTimer();
    } else {
      updateTimerDom();
    }
  },
  'session-timer-add': () => {
    session.secLeft += 30;
    session.secTotal += 30;
    if (session.running) session.endTime = Date.now() + session.secLeft * 1000;
    haptic('light');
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
  'session-ac-toggle': (el) => {
    const done = toggleAutocuidadoItem(el.dataset.kind || 'step', el.dataset.id || '', el.dataset.turn || 'manha', todayISO());
    playSfx(done ? 'check' : 'uncheck');
    haptic('light');
    saveState();
    const chk = el.querySelector('.chk');
    if (chk) {
      chk.classList.toggle('on', done);
      chk.textContent = done ? '✓' : '';
    }
    const span = el.querySelector('.small');
    if (span) span.classList.toggle('strike', done);
    const items = autocuidadoTurnItems(el.dataset.turn || 'manha', todayISO());
    const count = document.getElementById('sess-ac-count');
    if (count) count.textContent = `${items.filter((x) => x.done).length}/${items.length}`;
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
    const all = [...(realItem.preTasks || []), ...(realItem.subTasks || [])];
    const count = document.getElementById('sess-check-count');
    if (count) count.textContent = `${all.filter(x => x.done).length}/${all.length}`;
  },
  'session-prev': () => {
    if (session.idx > 0) loadSessionStep(session.idx - 1);
  },
  'session-skip': () => {
    closeModal();
    markStep('skip');
    dropNextBreak(session.idx);
    loadSessionStep(nextOpenIndex(session.idx));
  },
  'session-stuck': () => openStuckModal(),
  /** Marcou sem querer e voltou: o passo reabre aqui e na rotina. */
  'session-undo': () => {
    const step = session.steps[session.idx];
    const item = getSessionRealItem(step);
    delete step.result;
    if (step?.kind === 'life-item' && step.lifeRef && !crossedMidnight()) {
      setLifeRefDone(step.lifeRef, false, todayISO());
    }
    if (step?.kind === 'project-sprint' && step.projectRef) {
      const p = (state.projects || []).find((x) => x.id === step.projectRef.pid);
      const t = p?.milestones?.find((m) => m.id === step.projectRef.mid)?.tasks?.find((x) => x.id === step.projectRef.tid);
      if (t) { t.done = false; t.completedDate = ''; }
    }
    if (item && !(session.mode === 'routine' && crossedMidnight())) {
      item.done = false;
      if (session.mode === 'routine') {
        applyTaskSync(item, false);
        const routine = state.routines.find(r => r.id === (step.routineId || session.refId));
        if (routine) settleRoutine(routine);
      }
    }
    haptic('light');
    playSfx('uncheck');
    saveState();
    loadSessionStep(session.idx);
  },
  'session-two-min': () => {
    closeModal();
    clearSessionTimer();
    session.secTotal = 120;
    session.secLeft = 120;
    renderSessionOverlay();
    startSessionTimer();
    toast('Só 2 minutos. Depois você decide se continua.', 'emerald');
  },
  'session-later': () => {
    closeModal();
    if (nextOpenIndex(session.idx) >= session.steps.length) return toast('Este já é o último passo.', '');
    const [step] = session.steps.splice(session.idx, 1);
    session.steps.push(step);
    dropNextBreak(session.idx - 1);
    loadSessionStep(nextOpenIndex(session.idx - 1));
    toast('Foi para o fim da fila.', '');
  },
  'session-split-save': () => {
    const item = getSessionRealItem(session.steps[session.idx]);
    const lines = (document.getElementById('sess-split')?.value || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (!item || !lines.length) return toast('Escreva pelo menos um passo pequeno.', 'amber');
    item.subTasks = [...(item.subTasks || []), ...lines.map(text => ({ id: uid('s'), text, done: false }))];
    session.checklistOpen = true;
    saveState();
    closeModal();
    renderSessionOverlay();
  },
  'session-task-done': (_, render) => {
    const task = (state.standaloneTasks || []).find(t => t.id === session.refId);
    if (task) Object.assign(task, { done: true, completedDate: todayISO() });
    saveState();
    CLICK_ACTIONS['session-close'](null, render);
    toast('Tarefa feita.', 'emerald');
  },
  'session-task-more': () => {
    session.steps.forEach(s => { delete s.result; s.durationSec = 300; });
    session.finished = false;
    acquireWakeLock('session');
    loadSessionStep(0);
    if (!session.running) startSessionTimer();
  },
  'session-do-left': () => {
    session.steps = session.steps.filter(s => s.result !== 'done');
    session.steps.forEach(s => { delete s.result; });
    session.finished = false;
    session.startedAt = Date.now();
    acquireWakeLock('session');
    loadSessionStep(0);
  },
  'session-done-next': () => {
    const curStep = session.steps[session.idx];
    const realItem = getSessionRealItem(curStep);
    markStep('done');
    // Treino ou estudo dentro da rotina vira vários passos: a tarefa só fecha quando todos foram feitos.
    const taskClosed = !curStep?.parentTaskId || session.steps.every(s => s.parentTaskId !== curStep.parentTaskId || s.result === 'done');
    if (realItem && taskClosed && !(session.mode === 'routine' && crossedMidnight())) {
      realItem.done = true;
      if (session.mode === 'routine') applyTaskSync(realItem, true);
    }
    if (curStep?.kind === 'exercise') {
      const d = todayISO();
      const done = state.tracker.workoutExDone || (state.tracker.workoutExDone = {});
      (done[d] || (done[d] = {}))[curStep.id] = true;
      repeatLastLoad(state.workout, curStep.demoItem || curStep, d);
    }
    if (curStep?.kind === 'news-briefing') {
      state.news = state.news || {};
      state.news.lastReadDate = todayISO();
    }
    if (curStep?.kind === 'journal-focus') {
      const txt = document.getElementById('sess-journal-txt')?.value.trim() || '';
      if (txt) {
        const today = todayISO();
        const firstLine = txt.split('\n')[0].slice(0, 48);
        state.diary.unshift({
          id: uid('d'),
          book: state.diaryBooks?.[0]?.id || 'noite',
          title: firstLine || `Foco · ${fmtShortDate(today)}`,
          content: txt,
          mood: 'Neutro',
          tags: ['foco'],
          favorite: false,
          date: today,
          updatedAt: today
        });
        toast('Texto salvo nos Cadernos!', 'emerald');
      }
    }
    if (curStep?.kind === 'life-item' && curStep.lifeRef && !crossedMidnight()) {
      setLifeRefDone(curStep.lifeRef, true, todayISO());
    }
    if (curStep?.kind === 'project-sprint' && curStep.projectRef) {
      const p = (state.projects || []).find((x) => x.id === curStep.projectRef.pid);
      const t = p?.milestones?.find((m) => m.id === curStep.projectRef.mid)?.tasks?.find((x) => x.id === curStep.projectRef.tid);
      if (t) { t.done = true; t.completedDate = todayISO(); }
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
    const next = nextOpenIndex(session.idx);
    // No último passo quem toca é a tela final: um som só.
    if (next < session.steps.length) {
      haptic('success');
      playSfx('check');
    }
    loadSessionStep(next);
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
    el.textContent = `Aula registrada (${sub.completedLessons}/${sub.totalLessons})`;
    render();
  },
  /** De novo do começo, sem apagar o dia: remédio tomado e refeição feita continuam marcados. */
  'session-restart': () => {
    session.steps.forEach(s => { delete s.result; });
    session.startedAt = Date.now();
    session.finished = false;
    loadSessionStep(0);
  }
};

export function handleSessionClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
