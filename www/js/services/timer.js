import { fmtTimer, toast } from '../utils.js';
import { playSfx } from './sound.js';

export function safeBeep(frequency = 660, duration = 0.12) {
  playSfx(frequency >= 800 || duration >= 0.2 ? 'complete' : 'alarm');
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
