import { state, saveState } from '../state.js';
import { todayISO, nowHHMM, toast } from '../utils.js';
import { safeBeep } from './timer.js';

let notifInterval = null;
const firedKeys = new Set();

export function getNotificationPermission() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function requestNotificationPermission() {
  if (typeof Notification === 'undefined') {
    toast('Este navegador não suporta notificações do sistema.', 'amber');
    return 'unsupported';
  }
  const perm = await Notification.requestPermission();
  if (perm === 'granted') {
    state.notifications.enabled = true;
    saveState();
    fireSystemNotification('HollowOS', 'Notificações ativadas! Você será avisado nos horários das suas rotinas.');
    toast('Notificações ativadas!', 'emerald');
  } else {
    toast('Permissão de notificação não concedida.', 'amber');
  }
  return perm;
}

export function fireSystemNotification(title, body) {
  safeBeep(720, 0.14);
  toast(`${title}: ${body}`, 'emerald');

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
