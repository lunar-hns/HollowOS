import { fmtTimer, toast } from '../utils.js';

/* -------------------- SOM (WEB AUDIO API — CONTEXTO REUTILIZÁVEL) -------------------- */
let sharedAudioCtx = null;

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function safeBeep(frequency = 660, duration = 0.12) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (err) {}
}

/* -------------------- TIMER DE DESCANSO (TREINO) -------------------- */
export const restTimer = { sec: 0, id: null };

function updateRestDisplay() {
  const valueEl = document.getElementById('rest-val');
  if (valueEl) valueEl.textContent = fmtTimer(restTimer.sec);
}

export function startRest(seconds) {
  clearInterval(restTimer.id);
  restTimer.sec = seconds;
  updateRestDisplay();

  restTimer.id = setInterval(() => {
    restTimer.sec = Math.max(0, restTimer.sec - 1);
    updateRestDisplay();

    if (restTimer.sec === 0) {
      clearInterval(restTimer.id);
      restTimer.id = null;
      safeBeep(760, 0.22);
      toast('Descanso finalizado!', 'emerald');
    }
  }, 1000);
}

export function adjustRest(delta) {
  restTimer.sec = Math.max(0, restTimer.sec + Number(delta));
  updateRestDisplay();
}

export function stopRest() {
  clearInterval(restTimer.id);
  restTimer.id = null;
  restTimer.sec = 0;
  updateRestDisplay();
}
