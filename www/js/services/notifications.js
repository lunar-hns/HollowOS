import { logError } from './logger.js';
import { buildDateReminders } from './lifeModel.js';
import { modulesAgenda } from './registry.js';
import { state, onStateSaved } from '../state.js';
import { todayISO, nowHHMM, toast } from '../utils.js';
import { playSfx } from './sound.js';
import {
  getCachedNotificationStatus,
  requestNotificationWithRationale,
  getNativeLocalNotifications,
  checkNotificationPermission,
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
          smallIcon: 'ic_stat_hollow'
        }]
      }).catch(() => {});
      return;
    } catch (err) { logError('notifications.js:48', err); }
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
        smallIcon: 'ic_stat_hollow'
      }]
    }).catch(() => {});
  } catch (err) { logError('notifications.js:86', err); }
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
  } catch (err) { logError('notifications.js:106', err); }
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
          smallIcon: 'ic_stat_hollow'
        }]
      });
      return;
    } catch (err) { logError('notifications.js:130', err); }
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
    } catch (err) { logError('notifications.js:147', err); }
  }
}

export function clearOngoingSessionNotification() {
  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.cancel) {
    try {
      nativeLN.cancel({ notifications: [{ id: ONGOING_NOTIF_ID }] }).catch(() => {});
    } catch (err) { logError('notifications.js:156', err); }
  }
  try {
    navigator.serviceWorker?.getRegistration?.().then(reg => {
      reg?.getNotifications?.({ tag: 'hollowos-ongoing-session' }).then(list => {
        list.forEach(n => n.close());
      }).catch(() => {});
    }).catch(() => {});
  } catch (err) { logError('notifications.js:164', err); }
}

export function cancelTimerNotification(notifId) {
  const nativeLN = getNativeLocalNotifications();
  if (!nativeLN?.cancel) return;
  try {
    nativeLN.cancel({ notifications: [{ id: Number(notifId) || 9001 }] }).catch(() => {});
  } catch (err) { logError('notifications.js:172', err); }
}

/* ==================== LEMBRETES AGENDADOS NO SISTEMA (ANDROID) ====================
 * O polling em JS só roda com o app aberto: no Android o WebView congela em segundo plano.
 * Aqui cada lembrete vira um alarme pontual do sistema para os próximos dias, o que:
 *  - dispara com o app fechado ou a tela bloqueada;
 *  - permite pular o aviso de HOJE quando a rotina já foi concluída / o remédio já foi tomado.
 * A janela é renovada sempre que o app abre, volta ao primeiro plano, vira o dia ou os dados mudam.
 */
const REMINDER_CHANNEL_ID = 'hollowos_reminders';
const REMINDER_ID_BASE = 500000;
const REMINDER_ID_MAX = 500999;
const REMINDER_DAYS_AHEAD = 7;
const REMINDER_SIG_KEY = 'hollowos_reminders_sig_v1';

let reminderChannelReady = false;
let reminderTimer = null;
let reminderRunning = false;
let reminderRerun = false;
let exactAlarmStatus = 'unknown';

/** Lembretes agendados pelo sistema estão ativos (então o polling em JS não deve duplicar). */
export function nativeRemindersActive() {
  const nativeLN = getNativeLocalNotifications();
  return !!nativeLN?.schedule && getCachedNotificationStatus() === 'granted';
}

export function getExactAlarmStatus() {
  return exactAlarmStatus;
}

/** Abre a tela do Android para permitir alarmes exatos (Android 12+). */
export async function openExactAlarmSettings() {
  const nativeLN = getNativeLocalNotifications();
  if (!nativeLN?.changeExactNotificationSetting) return false;
  try {
    const res = await nativeLN.changeExactNotificationSetting();
    exactAlarmStatus = res?.exact_alarm || exactAlarmStatus;
    scheduleNativeRemindersSoon(0, true);
    return true;
  } catch (err) {
    return false;
  }
}

/** Converte "08:00", "8:00", "8h", "08h30" em { hour, minute }. Texto livre ("Manhã") retorna null. */
export function parseReminderTime(value) {
  const raw = String(value || '').trim().toLowerCase();
  const m = /^(\d{1,2})\s*(?::|h)\s*(\d{2})?\s*h?$/.exec(raw);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2] || 0);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/**
 * Lista o que deve estar agendado: [{ key, at: Date, title, body }].
 * Exportada para testes. `now` injetável.
 */
export function buildReminderPlan(src = state, now = new Date()) {
  const cfg = src.notifications || {};
  if (!cfg.enabled) return [];

  const today = todayISO();
  const daily = [];

  (src.routines || []).forEach(rt => {
    const t = parseReminderTime(rt.reminderTime);
    if (!t) return;
    daily.push({
      key: `rt_${rt.id}`, ...t,
      title: `Rotina: ${rt.name}`,
      body: 'Hora de iniciar sua rotina no HollowOS.',
      doneToday: rt.completedDate === today
    });
  });

  if (cfg.medsEnabled) {
    (src.healthGroups || []).forEach(g => {
      (g.items || []).forEach(item => {
        const t = parseReminderTime(item.timeHint);
        if (!t) return;
        daily.push({
          key: `med_${item.id}`, ...t,
          title: `Saúde: ${item.name}`,
          body: item.dose ? `Dose: ${item.dose}` : 'Lembrete programado',
          doneToday: !!item.taken
        });
      });
    });
  }

  const waterHours = Number(cfg.waterEveryHours) || 0;
  if (waterHours > 0) {
    const waterDone = (Number(src.tracker?.waterBlocks) || 0) >= 6;
    for (let hour = 8; hour <= 22; hour += waterHours) {
      daily.push({
        key: `water_${hour}`, hour, minute: 0,
        title: 'Hidratação',
        body: 'Hora de mais 500ml de água!',
        doneToday: waterDone
      });
    }
  }

  const plan = [];
  for (let d = 0; d < REMINDER_DAYS_AHEAD; d++) {
    daily.forEach(r => {
      if (d === 0 && r.doneToday) return;
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, r.hour, r.minute, 0, 0);
      if (at.getTime() <= now.getTime() + 15000) return;
      plan.push({ key: `${r.key}_${d}`, at, title: r.title, body: r.body });
    });
  }
  // Véspera e dia de eventos, aniversários e documentos da Vida.
  const nowIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  buildDateReminders(src, nowIso, REMINDER_DAYS_AHEAD, modulesAgenda(nowIso, REMINDER_DAYS_AHEAD + 1)).forEach(r => {
    const [y, m, d] = r.date.split('-').map(Number);
    const at = new Date(y, m - 1, d, r.hour, r.minute, 0, 0);
    if (at.getTime() > now.getTime() + 15000) plan.push({ key: r.key, at, title: r.title, body: r.body });
  });

  plan.sort((a, b) => a.at - b.at);
  return plan.slice(0, REMINDER_ID_MAX - REMINDER_ID_BASE + 1);
}

async function ensureReminderChannel(nativeLN) {
  if (reminderChannelReady || !nativeLN?.createChannel) return;
  try {
    await nativeLN.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Lembretes',
      description: 'Rotinas, medicação e hidratação nos horários definidos.',
      importance: 4, // HIGH: aparece no topo e toca
      visibility: 1,
      vibration: true,
      lights: true
    });
    reminderChannelReady = true;
  } catch (err) {
    console.warn('HollowOS: não foi possível criar o canal de lembretes', err);
  }
}

async function refreshExactAlarmStatus(nativeLN) {
  if (!nativeLN?.checkExactNotificationSetting) return;
  try {
    const res = await nativeLN.checkExactNotificationSetting();
    exactAlarmStatus = res?.exact_alarm || 'unknown';
  } catch (err) { logError('notifications.js:315', err); }
}

/** Recalcula e (re)agenda os lembretes no sistema. Seguro para chamar várias vezes. */
export async function syncNativeReminders({ force = false } = {}) {
  const nativeLN = getNativeLocalNotifications();
  if (!nativeLN?.schedule || !nativeLN?.getPending || !nativeLN?.cancel) return false;
  if (reminderRunning) { reminderRerun = true; return false; }
  reminderRunning = true;
  try {
    await checkNotificationPermission();
    const granted = getCachedNotificationStatus() === 'granted';
    const plan = granted ? buildReminderPlan() : [];
    const sig = JSON.stringify(plan.map(p => [p.key, p.at.getTime(), p.title, p.body]));

    const pending = (await nativeLN.getPending())?.notifications || [];
    const ours = pending.filter(n => Number(n.id) >= REMINDER_ID_BASE && Number(n.id) <= REMINDER_ID_MAX);
    let lastSig = '';
    try { lastSig = localStorage.getItem(REMINDER_SIG_KEY) || ''; } catch (err) { logError('notifications.js:333', err); }
    // O sistema descarta os já disparados: compara pela assinatura + quantidade ainda pendente.
    if (!force && sig === lastSig && ours.length === plan.length) return true;

    if (ours.length) await nativeLN.cancel({ notifications: ours.map(n => ({ id: Number(n.id) })) });

    if (plan.length) {
      await ensureReminderChannel(nativeLN);
      await refreshExactAlarmStatus(nativeLN);
      await nativeLN.schedule({
        notifications: plan.map((p, i) => ({
          id: REMINDER_ID_BASE + i,
          title: p.title,
          body: p.body,
          channelId: REMINDER_CHANNEL_ID,
          schedule: { at: p.at, allowWhileIdle: true },
          smallIcon: 'ic_stat_hollow',
          extra: { kind: 'hollowos-reminder', key: p.key }
        }))
      });
    }
    try { localStorage.setItem(REMINDER_SIG_KEY, sig); } catch (err) { logError('notifications.js:354', err); }
    return true;
  } catch (err) {
    console.error('HollowOS: falha ao agendar lembretes no sistema', err);
    return false;
  } finally {
    reminderRunning = false;
    if (reminderRerun) {
      reminderRerun = false;
      scheduleNativeRemindersSoon(500);
    }
  }
}

/** Agenda um recálculo (debounce) — chamado após salvar dados, virar o dia ou voltar ao app. */
export function scheduleNativeRemindersSoon(delayMs = 1500, force = false) {
  if (!getNativeLocalNotifications()?.schedule) return;
  clearTimeout(reminderTimer);
  reminderTimer = setTimeout(() => { syncNativeReminders({ force }); }, delayMs);
}

function checkScheduledReminders() {
  const cfg = state.notifications;
  if (!cfg?.enabled) return;
  // No Android os alarmes do sistema já cuidam disso: evita notificação duplicada.
  if (nativeRemindersActive()) return;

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

  // 3. Eventos, aniversários e documentos (véspera e no dia)
  buildDateReminders(state, today, 1, modulesAgenda(today, 2)).forEach(r => {
    if (r.date !== today || r.hour !== hour || r.minute !== minute || firedKeys.has(r.key)) return;
    firedKeys.add(r.key);
    fireSystemNotification(r.title, r.body);
  });

  // 4. Lembrete periódico de Água (ex: a cada 2h entre 08h e 22h)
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

let reminderHooksBound = false;

export function startNotificationScheduler() {
  if (notifInterval) clearInterval(notifInterval);
  notifInterval = setInterval(checkScheduledReminders, 25000);

  if (!reminderHooksBound && getNativeLocalNotifications()?.schedule) {
    reminderHooksBound = true;
    onStateSaved(() => scheduleNativeRemindersSoon());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') scheduleNativeRemindersSoon(800);
    });
    scheduleNativeRemindersSoon(1200);
  }
}
