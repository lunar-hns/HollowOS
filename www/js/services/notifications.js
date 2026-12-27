import { logError } from './logger.js';
import { addDays, buildAgenda, buildDateReminders } from './lifeModel.js';
import { isHidden, modulesAgenda } from './registry.js';
import { WATER_GOAL, dayItems } from './dayPlan.js';
import { habitsOn } from './habits.js';
import { isStandaloneTaskDoneToday } from './standaloneTasks.js';
import { state, onStateSaved } from '../state.js';
import { DAYS_PT, todayISO, toast } from '../utils.js';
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

/* -------------------- TOCOU NO AVISO: ABRE A TELA DO ASSUNTO -------------------- */
let openFromNotification = null;

/** Tocar num aviso traz { tab, sub, routine } do que ele falava; sem destino, o app só vem para a frente. */
export function onNotificationOpen(cb) {
  openFromNotification = cb;
  // O plugin guarda o toque que abriu o app fechado e entrega assim que alguém escuta.
  getNativeLocalNotifications()?.addListener?.('localNotificationActionPerformed', (ev) => {
    const go = ev?.notification?.extra?.go;
    if (go) openFromNotification?.(go);
  });
}

/**
 * Aviso imediato. Um som só: com o app na tela, o do app (e a mensagem na tela);
 * com o app em segundo plano, o da notificação do sistema. `system`: mostra a do sistema mesmo com o app aberto.
 */
export function fireSystemNotification(title, body, { go = null, system = false } = {}) {
  const inApp = document.visibilityState === 'visible';
  toast(`${title}: ${body}`, 'emerald');
  if (inApp) haptic('alarm');
  if ((inApp && !system) || getNotificationPermission() !== 'granted') {
    playSfx('timer_finish');
    return;
  }

  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.schedule) {
    try {
      nativeLN.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2147480000),
          title,
          body,
          schedule: { at: new Date(Date.now() + 250) },
          smallIcon: 'ic_stat_hollow',
          extra: { go }
        }]
      }).catch(() => {});
      return;
    } catch (err) { logError('notifications.js:48', err); }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png'
      });
      n.onclick = () => { window.focus(); n.close(); if (go) openFromNotification?.(go); };
    } catch (err) {
      // Alguns navegadores mobile exigem SW para Notification()
      navigator.serviceWorker?.getRegistration?.().then(reg => {
        reg?.showNotification?.(title, { body, icon: './icons/icon-192.png', data: { go } });
      }).catch(() => {});
    }
  }
}

/**
 * Agenda notificação local nativa no Android para o fim de um cronômetro em background.
 * Sai pouco depois do fim: com o app vivo, ele avisa e cancela esta antes (senão tocariam dois sons).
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
        schedule: { at: new Date(Date.now() + delayMs + 1500), allowWhileIdle: true },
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
/** O Android aceita no máximo 500 alarmes por app; a folga é dos cronômetros. Os mais próximos têm prioridade. */
const REMINDER_LIMIT = 450;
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

/** O que cada interruptor vale quando a pessoa nunca mexeu nele: o que já existia ligado, o que é novo desligado. */
const REMINDER_DEFAULTS = {
  routinesEnabled: true,
  medsEnabled: true,
  waterEveryHours: 0,
  habitsEnabled: false, habitsTime: '20:00',
  billsEnabled: false, billsTime: '09:00',
  datesEnabled: true, datesTime: '09:00',
  closeEnabled: false, closeTime: '21:00'
};

export const reminderConfig = (src = state) => ({ ...REMINDER_DEFAULTS, ...(src.notifications || {}) });

const timeOr = (value, fallback) => parseReminderTime(value) || parseReminderTime(fallback);

/** Avisos que se repetem todo dia, no dia `iso`; `isToday` liga as contas de "já foi feito". */
function dailyReminders(src, cfg, iso, isToday) {
  const today = todayISO();
  const out = [];
  const HOME = { tab: '01' };
  const vida = (sub) => ({ tab: '07', sub });
  const add = (key, time, title, body, done = false, go = HOME) => { if (time && !(isToday && done)) out.push({ key, ...time, title, body, go }); };

  if (cfg.routinesEnabled) {
    (src.routines || []).forEach((rt) => add(`rt_${rt.id}`, parseReminderTime(rt.reminderTime), `Rotina: ${rt.name}`, 'Hora de iniciar sua rotina no HollowOS.', rt.completedDate === today, { ...HOME, routine: rt.id }));
  }
  if (cfg.medsEnabled && !isHidden('saude')) {
    (src.healthGroups || []).forEach((g) => (g.items || []).forEach((item) => add(`med_${item.id}`, parseReminderTime(item.timeHint), `Saúde: ${item.name}`, item.dose ? `Dose: ${item.dose}` : 'Lembrete programado', !!item.taken, vida('saude'))));
  }
  const waterHours = Number(cfg.waterEveryHours) || 0;
  if (waterHours > 0) {
    const done = (Number(src.tracker?.waterBlocks) || 0) >= WATER_GOAL;
    for (let hour = 8; hour <= 22; hour += waterHours) add(`water_${hour}`, { hour, minute: 0 }, 'Hidratação', 'Hora de mais 500ml de água!', done);
  }
  if (cfg.habitsEnabled && !isHidden('bemestar')) {
    const list = habitsOn(iso, src);
    const left = list.filter((h) => !h.done).length;
    if (list.length) add('habits', timeOr(cfg.habitsTime, REMINDER_DEFAULTS.habitsTime), 'Hábitos', isToday ? (left === 1 ? 'Falta 1 hábito hoje.' : `Faltam ${left} hábitos hoje.`) : 'Veja os hábitos de hoje.', !left, vida('bemestar'));
  }
  if (cfg.datesEnabled) {
    // Tarefa com hora: no dia dela ou nos dias em que se repete.
    const weekday = DAYS_PT[(new Date(`${iso}T12:00:00`).getDay() + 6) % 7];
    const falls = (t) => t.recurrence === 'daily' || (t.recurrence === 'weekdays' ? (t.days || []).includes(weekday) : t.recurrence === 'today' && t.onlyDate === iso && !t.done);
    (src.standaloneTasks || []).filter((t) => t.time && falls(t)).forEach((t) => add(`task_${t.id}`, parseReminderTime(t.time), t.title, 'Está na hora.', isStandaloneTaskDoneToday(t, today)));
  }
  if (cfg.closeEnabled) {
    // O número só existe para hoje; nos próximos dias o texto é geral e ganha o número quando o app abrir.
    const left = isToday ? dayItems(today).filter((i) => !i.done).length : 0;
    add('close', timeOr(cfg.closeTime, REMINDER_DEFAULTS.closeTime), 'Fechamento do dia', isToday ? `${left === 1 ? 'Falta 1' : `Faltam ${left}`} para fechar o dia.` : 'Veja o que falta para fechar o dia.', !left);
  }
  return out;
}

const isBill = (i) => i.kind === 'conta' || i.sub === 'dinheiro';

/** Véspera (19:00) e dia, no horário escolhido: contas a vencer e demais datas, sem seções escondidas. */
function dateReminders(src, cfg, iso, days) {
  const v = src.vida || {};
  const mods = modulesAgenda(iso, days + 1).filter((i) => i.remind);
  // Dois módulos podem usar o mesmo id, e um item pode se repetir na semana: a chave leva a origem e a data.
  const own = (i, prefix) => { const id = `${prefix}_${i.id}_${i.date}`; goTo(id, i); return { ...i, id }; };
  const goes = new Map();
  const goTo = (key, i) => goes.set(key, i.tab ? { tab: i.tab } : { tab: '07', sub: i.sub });
  [['eventos', v.events], ['relacoes', v.people], ['documentos', v.documents]].forEach(([sub, list]) => (list || []).forEach((i) => goTo(i.id, { sub })));
  const at = (list, time) => list.map((r) => ({ ...r, ...(r.key.endsWith('_d') ? time : {}), go: goes.get(r.key.slice(3, -2)) || { tab: '01' } }));
  const out = [];
  if (cfg.datesEnabled) {
    const vida = {
      events: isHidden('eventos') ? [] : v.events,
      people: isHidden('relacoes') ? [] : v.people,
      documents: isHidden('documentos') ? [] : v.documents
    };
    out.push(...at(buildDateReminders({ vida }, iso, days, mods.filter((i) => !isBill(i)).map((i) => own(i, i.kind))), timeOr(cfg.datesTime, REMINDER_DEFAULTS.datesTime)));
  }
  if (cfg.billsEnabled && !isHidden('dinheiro')) {
    const bills = [...buildAgenda({ subs: src.subs }, iso, days + 1), ...mods.filter(isBill)].map((i) => ({ ...own(i, 'conta'), remind: true, time: '' }));
    out.push(...at(buildDateReminders({}, iso, days, bills), timeOr(cfg.billsTime, REMINDER_DEFAULTS.billsTime)).map((r) => ({ ...r, body: 'Conta a vencer' })));
  }
  // A mesma data pode chegar por dois caminhos (tela antiga e módulo): avisa uma vez.
  const seen = new Set();
  return out.filter((r) => { const k = `${r.date}|${r.title.trim().toLowerCase()}`; return !seen.has(k) && seen.add(k); });
}

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Lista o que deve estar agendado: [{ key, at: Date, title, body }].
 * Exportada para testes. `now` injetável.
 */
export function buildReminderPlan(src = state, now = new Date()) {
  const cfg = reminderConfig(src);
  if (!cfg.enabled) return [];

  const plan = [];
  const push = (key, iso, r) => {
    const [y, m, d] = iso.split('-').map(Number);
    const at = new Date(y, m - 1, d, r.hour, r.minute, 0, 0);
    if (at.getTime() > now.getTime() + 15000) plan.push({ key, at, title: r.title, body: r.body, go: r.go });
  };
  const nowIso = isoOf(now);
  for (let d = 0; d < REMINDER_DAYS_AHEAD; d++) {
    const iso = addDays(nowIso, d);
    dailyReminders(src, cfg, iso, d === 0).forEach((r) => push(`${r.key}_${d}`, iso, r));
  }
  dateReminders(src, cfg, nowIso, REMINDER_DAYS_AHEAD).forEach((r) => push(r.key, r.date, r));

  plan.sort((a, b) => a.at - b.at);
  return plan.slice(0, Math.min(REMINDER_LIMIT, REMINDER_ID_MAX - REMINDER_ID_BASE + 1));
}

async function ensureReminderChannel(nativeLN) {
  if (reminderChannelReady || !nativeLN?.createChannel) return;
  try {
    await nativeLN.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Lembretes',
      description: 'Rotinas, remédios, hábitos, contas e compromissos nos horários definidos.',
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
    const sig = JSON.stringify(plan.map(p => [p.key, p.at.getTime(), p.title, p.body, p.go]));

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
          extra: { kind: 'hollowos-reminder', key: p.key, go: p.go }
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

/** Com o app aberto no navegador: dispara o que vence neste minuto, pelas mesmas regras do Android. */
function checkScheduledReminders() {
  const cfg = reminderConfig();
  if (!cfg.enabled) return;
  // No Android os alarmes do sistema já cuidam disso: evita notificação duplicada.
  if (nativeRemindersActive()) return;

  const today = todayISO();
  const now = new Date();
  [...dailyReminders(state, cfg, today, true), ...dateReminders(state, cfg, today, 1).filter((r) => r.date === today)].forEach((r) => {
    if (r.hour !== now.getHours() || r.minute !== now.getMinutes()) return;
    const key = `${r.key}_${today}_${r.hour}:${r.minute}`;
    if (firedKeys.has(key)) return;
    firedKeys.add(key);
    fireSystemNotification(r.title, r.body, { go: r.go });
  });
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
    // A permissão pode ser dada bem depois do pedido: os lembretes entram assim que ela chega.
    window.addEventListener('hollow-android-perms-updated', () => scheduleNativeRemindersSoon(300, true));
    scheduleNativeRemindersSoon(1200);
  }
}
