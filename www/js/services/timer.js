import { fmtTimer, toast } from '../utils.js';
import { playSfx } from './sound.js';
import { haptic, acquireWakeLock, releaseWakeLock } from './permissions.js';
import { scheduleTimerNotification, cancelTimerNotification, fireSystemNotification } from './notifications.js';

export function safeBeep() {
  playSfx('timer_finish');
}

/* -------------------- TIMER DE DESCANSO (TREINO) — PRECISÃO POR TIMESTAMP -------------------- */
const REST_NOTIF_ID = 9003; // 9001 = sessão, 9002 = notificação fixa de sessão, 500000+ = lembretes
export const restTimer = { sec: 0, endTime: 0, id: null };

function updateRestDisplay() {
  const valueEl = document.getElementById('rest-val');
  if (valueEl) valueEl.textContent = fmtTimer(restTimer.sec);
}

function tickRest() {
  if (!restTimer.endTime) return;
  const remMs = Math.max(0, restTimer.endTime - Date.now());
  restTimer.sec = Math.ceil(remMs / 1000);
  updateRestDisplay();

  if (remMs <= 0) {
    clearInterval(restTimer.id);
    restTimer.id = null;
    restTimer.endTime = 0;
    restTimer.sec = 0;
    cancelTimerNotification(REST_NOTIF_ID);
    releaseWakeLock('rest-timer');
    fireSystemNotification('Treino', 'Descanso finalizado! Próxima série.');
  }
}

export function startRest(seconds) {
  const dur = Math.max(1, Math.round(Number(seconds) || 60));
  clearInterval(restTimer.id);
  restTimer.sec = dur;
  restTimer.endTime = Date.now() + dur * 1000;
  updateRestDisplay();
  playSfx('timer_start');
  haptic('light');
  acquireWakeLock('rest-timer');
  scheduleTimerNotification(REST_NOTIF_ID, 'HollowOS Treino', 'Descanso finalizado! Próxima série.', dur * 1000);

  restTimer.id = setInterval(tickRest, 250);
}

export function adjustRest(delta) {
  const d = Number(delta) || 0;
  if (restTimer.endTime) {
    const remMs = Math.max(0, restTimer.endTime - Date.now() + d * 1000);
    if (remMs <= 0) {
      stopRest();
      return;
    }
    restTimer.endTime = Date.now() + remMs;
    restTimer.sec = Math.ceil(remMs / 1000);
    cancelTimerNotification(REST_NOTIF_ID);
    scheduleTimerNotification(REST_NOTIF_ID, 'HollowOS Treino', 'Descanso finalizado! Próxima série.', remMs);
  } else {
    restTimer.sec = Math.max(0, restTimer.sec + d);
  }
  haptic('light');
  updateRestDisplay();
}

export function stopRest() {
  clearInterval(restTimer.id);
  restTimer.id = null;
  restTimer.endTime = 0;
  restTimer.sec = 0;
  cancelTimerNotification(REST_NOTIF_ID);
  releaseWakeLock('rest-timer');
  updateRestDisplay();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && restTimer.endTime) {
      tickRest();
    }
  });
}
