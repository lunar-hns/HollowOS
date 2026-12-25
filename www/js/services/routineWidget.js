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

/** Reenvia o estado atual ao widget (sem custo se nada mudou). */
export function refreshRoutineWidget() {
  const b = bridge();
  if (!b) return;
  try {
    const snap = (snapshotProvider && snapshotProvider()) || { active: false };
    const payload = { enabled: widgetEnabled(), ...snap };
    const json = JSON.stringify(payload);
    if (json === lastSent) return;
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
