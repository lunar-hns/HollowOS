import { state } from '../state.js';
import { todayISO, nowHHMM, toast } from '../utils.js';
import { playSfx } from './sound.js';
import {
  getCachedNotificationStatus,
  requestNotificationWithRationale,
  getNativeLocalNotifications,
  haptic
} from './permissions.js';

let notifInterval = null;
const firedKeys = new Set();

export function getNotificationPermission() {
  return getCachedNotificationStatus();
}

export async function requestNotificationPermission(onAfter = () => {}) {
  return requestNotificationWithRationale(onAfter);
}

/**
 * Dispara notificação imediata:
 * - No Android APK (Capacitor): usa LocalNotifications nativo (funciona mesmo com tela bloqueada).
 * - Na Web / PWA: usa Notification API / Service Worker.
 * - Sempre dá feedback sonoro, tátil (haptic) e toast dentro do app.
 */
export function fireSystemNotification(title, body) {
  playSfx('timer_finish');
  haptic('alarm');
  toast(`${title}: ${body}`, 'emerald');

  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.schedule) {
    try {
      nativeLN.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2147480000),
          title,
          body,
          schedule: { at: new Date(Date.now() + 250) },
          smallIcon: 'ic_launcher_foreground'
        }]
      }).catch(() => {});
      return;
    } catch (err) {}
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png'
      });
    } catch (err) {
      // Alguns navegadores mobile exigem SW para Notification()
      navigator.serviceWorker?.getRegistration?.().then(reg => {
        reg?.showNotification?.(title, { body, icon: './icons/icon-192.png' });
      }).catch(() => {});
    }
  }
}

/**
 * Agenda notificação local nativa no Android para o fim exato de um cronômetro em background.
 * No navegador web, funciona como no-op gracioso (fallback in-app permanece ativo).
 */
export function scheduleTimerNotification(notifId, title, body, delayMs) {
  const nativeLN = getNativeLocalNotifications();
  if (!nativeLN?.schedule || !delayMs || delayMs < 1000) return;
  if (getCachedNotificationStatus() !== 'granted') return;

  try {
    nativeLN.schedule({
      notifications: [{
        id: Number(notifId) || 9001,
        title,
        body,
        schedule: { at: new Date(Date.now() + delayMs), allowWhileIdle: true },
        smallIcon: 'ic_launcher_foreground'
      }]
    }).catch(() => {});
  } catch (err) {}
}

const ONGOING_CHANNEL_ID = 'hollowos_active_session';
const ONGOING_NOTIF_ID = 9002;
let ongoingChannelReady = false;

async function ensureOngoingChannel(nativeLN) {
  if (ongoingChannelReady || !nativeLN?.createChannel) return;
  try {
    await nativeLN.createChannel({
      id: ONGOING_CHANNEL_ID,
      name: 'Sessão em Andamento',
      description: 'Mostra o passo e o cronômetro ativo enquanto você usa outros apps.',
      importance: 2, // LOW (visível na bandeja sem bipar toda vez)
      visibility: 1,
      vibration: false,
      lights: false
    });
    ongoingChannelReady = true;
  } catch (err) {}
}

/**
 * Exibe ou atualiza notificação persistente (widget na central de notificações do celular)
 * para manter a sessão visível ao sair do app.
 */
export async function showOngoingSessionNotification(title, body) {
  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.schedule && getCachedNotificationStatus() === 'granted') {
    try {
      await ensureOngoingChannel(nativeLN);
      await nativeLN.schedule({
        notifications: [{
          id: ONGOING_NOTIF_ID,
          title: title || 'HollowOS em Foco',
          body: body || 'Sessão ativa em andamento',
          channelId: ONGOING_CHANNEL_ID,
          ongoing: true,
          autoCancel: false,
          smallIcon: 'ic_launcher_foreground'
        }]
      });
      return;
    } catch (err) {}
  }

  // Fallback silencioso na Web/PWA via Service Worker (tag única sem re-alertar)
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (reg?.showNotification) {
        await reg.showNotification(title || 'HollowOS em Foco', {
          body: body || 'Sessão ativa em andamento',
          icon: './icons/icon-192.png',
          badge: './icons/icon-192.png',
          tag: 'hollowos-ongoing-session',
          renotify: false,
          silent: true
        });
      }
    } catch (err) {}
  }
}

export function clearOngoingSessionNotification() {
  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.cancel) {
    try {
      nativeLN.cancel({ notifications: [{ id: ONGOING_NOTIF_ID }] }).catch(() => {});
    } catch (err) {}
  }
  try {
    navigator.serviceWorker?.getRegistration?.().then(reg => {
      reg?.getNotifications?.({ tag: 'hollowos-ongoing-session' }).then(list => {
        list.forEach(n => n.close());
      }).catch(() => {});
    }).catch(() => {});
  } catch (err) {}
}

export function cancelTimerNotification(notifId) {
  const nativeLN = getNativeLocalNotifications();
  if (!nativeLN?.cancel) return;
  try {
    nativeLN.cancel({ notifications: [{ id: Number(notifId) || 9001 }] }).catch(() => {});
  } catch (err) {}
}

function checkScheduledReminders() {
  const cfg = state.notifications;
  if (!cfg?.enabled) return;

  const today = todayISO();
  const hhmm = nowHHMM();
  const now = new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();

  // 1. Lembretes de Rotinas
  (state.routines || []).forEach(rt => {
    if (!rt.reminderTime || rt.completedDate === today) return;
    if (rt.reminderTime === hhmm) {
      const key = `rt_${rt.id}_${today}_${hhmm}`;
      if (!firedKeys.has(key)) {
        firedKeys.add(key);
        fireSystemNotification(`Rotina: ${rt.name}`, 'Hora de iniciar sua rotina no HollowOS.');
      }
    }
  });

  // 2. Lembretes de Saúde (Medicação / Suplementos)
  if (cfg.medsEnabled) {
    (state.healthGroups || []).forEach(g => {
      (g.items || []).forEach(item => {
        if (item.taken || !item.timeHint) return;
        if (item.timeHint.trim() === hhmm) {
          const key = `med_${item.id}_${today}_${hhmm}`;
          if (!firedKeys.has(key)) {
            firedKeys.add(key);
            fireSystemNotification(`Saúde: ${item.name}`, `${item.dose || 'Lembrete programado'}`);
          }
        }
      });
    });
  }

  // 3. Lembrete periódico de Água (ex: a cada 2h entre 08h e 22h)
  const waterHours = Number(cfg.waterEveryHours) || 0;
  if (waterHours > 0 && state.tracker.waterBlocks < 6 && hour >= 8 && hour <= 22 && minute === 0) {
    if ((hour - 8) % waterHours === 0) {
      const key = `water_${today}_${hour}`;
      if (!firedKeys.has(key)) {
        firedKeys.add(key);
        fireSystemNotification('Hidratação', `Você bebeu ${(state.tracker.waterBlocks * 0.5).toFixed(1)}L hoje. Hora de mais 500ml!`);
      }
    }
  }
}

export function startNotificationScheduler() {
  if (notifInterval) clearInterval(notifInterval);
  notifInterval = setInterval(checkScheduledReminders, 25000);
}
