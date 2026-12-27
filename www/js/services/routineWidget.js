/**
 * Widget de tela inicial do cronômetro da rotina (só no APK Android).
 *
 * O lado nativo (RoutineTimerWidget.java) expõe `window.HollowWidget`. Aqui só
 * mandamos uma "foto" do estado da sessão quando algo muda (início, pausa, troca
 * de passo, fim): o próprio widget conta os segundos sozinho com um Chronometer
 * nativo, então ele continua certo com o app em segundo plano ou fechado.
 *
 * Preferência local do aparelho: state.ui.routineWidget (padrão: ligado).
 */
import { logError } from './logger.js';
import { state } from '../state.js';
import { todayISO, plural } from '../utils.js';
import { routineSteps } from './sessionBuilders.js';
import { remainingSeconds } from './wellness.js';
import { addDays } from './lifeModel.js';

let snapshotProvider = null;
let lastSent = '';

function bridge() {
  return (typeof window !== 'undefined' && window.HollowWidget) || null;
}

/** true quando o app roda no Android com o widget compilado. */
export function widgetSupported() {
  return !!bridge();
}

export function widgetEnabled() {
  return state.ui?.routineWidget !== false;
}

/** A sessão registra aqui a função que descreve o passo atual. */
export function setWidgetSnapshotProvider(fn) {
  snapshotProvider = typeof fn === 'function' ? fn : null;
}

/** O que o widget mostra depois da meia-noite, sem o app abrir: a primeira rotina do dia seguinte, inteira. */
function nextDayText() {
  const iso = addDays(todayISO(), 1);
  const dayKey = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(`${iso}T12:00:00`).getDay()];
  for (const r of state.routines || []) {
    const steps = routineSteps(r, { dayKey, today: iso, lite: false });
    if (steps.length) return { newDayTitle: r.name, newDaySub: `${plural(steps.length, 'passo', 'passos')} · cerca de ${Math.max(1, Math.round(remainingSeconds(steps) / 60))} min` };
  }
  return {};
}

/**
 * Reenvia o estado atual ao widget (sem custo se nada mudou).
 * force: manda mesmo igual ao último envio (o widget pode ter mudado sozinho pelos botões).
 */
export function refreshRoutineWidget(force = false) {
  const b = bridge();
  if (!b) return;
  try {
    const snap = (snapshotProvider && snapshotProvider()) || { active: false };
    const payload = { enabled: widgetEnabled(), day: todayISO(), ...nextDayText(), ...snap };
    const json = JSON.stringify(payload);
    if (!force && json === lastSent) return;
    lastSent = json;
    b.update(JSON.stringify({ ...payload, savedAt: Date.now() }));
  } catch (err) { logError('routineWidget.js:refresh', err); }
}

/** Quantos widgets do HollowOS estão na tela inicial (-1 se desconhecido). */
export function widgetCount() {
  try { return Number(bridge()?.count()) || 0; } catch { return -1; }
}

export function canPinWidget() {
  try { return !!bridge()?.canPin(); } catch { return false; }
}

/** Abre o diálogo do Android "Adicionar widget à tela inicial". */
export function requestPinWidget() {
  try { return !!bridge()?.requestPin(); } catch (err) {
    logError('routineWidget.js:pin', err);
    return false;
  }
}

/**
 * Estado que o widget calculou sozinho depois de um toque em Pausar/Pular enquanto o
 * app estava fechado (null se nada mudou). Ler descarta: o app passa a ser a fonte.
 */
export function takePendingWidgetState() {
  try {
    const raw = bridge()?.takePending();
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    logError('routineWidget.js:pending', err);
    return null;
  }
}

/** Botões do widget com o app vivo: o lado nativo chama window.hollowWidgetCommand('toggle' | 'skip'). */
export function setWidgetCommandHandler(fn) {
  if (typeof window === 'undefined') return;
  window.hollowWidgetCommand = (cmd) => {
    try { fn(String(cmd)); } catch (err) { logError('routineWidget.js:command', err); }
  };
}
