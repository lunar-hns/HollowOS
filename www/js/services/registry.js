/**
 * Registro dos módulos da Vida. Sem imports de módulos aqui: a lista chega por registerModules()
 * (chamada em app.js), o que evita dependência circular. O contrato está em docs/MODULOS.md.
 */
import { state } from '../state.js';
import { logError } from './logger.js';

let modules = [];
export function registerModules(list) { modules = list; }
export const getModules = () => modules;
export const getModule = (id) => modules.find((m) => m.id === id) || null;

/**
 * Para LER (render, today, agenda, status): os dados do módulo com os campos que faltam vindos de
 * `defaults`, sem gravar nada. Abrir uma tela não pode contar como edição para o sync.
 */
export const modView = (id, defaults = {}) => ({ ...structuredClone(defaults), ...(state.mods?.[id] || {}) });

/** Para ALTERAR (dentro de ações): a referência viva em state.mods[id]; depois chame saveState(). */
export function modData(id, defaults = {}) {
  if (!state.mods || typeof state.mods !== 'object') state.mods = {};
  const cur = state.mods[id] && typeof state.mods[id] === 'object' ? state.mods[id] : (state.mods[id] = {});
  Object.keys(defaults).forEach((k) => { if (cur[k] === undefined || cur[k] === null) cur[k] = structuredClone(defaults[k]); });
  return cur;
}

export const isHidden = (id) => (state.ui.hiddenMods || []).includes(id);

/** Um módulo com defeito não pode derrubar a tela inicial. */
function safe(m, fn, fallback) {
  try { return fn() ?? fallback; } catch (err) { logError(`registry.js:${m.id}`, err); return fallback; }
}

/** Pendências de hoje de todos os módulos visíveis: [{ mod, id, title, sub, ico, done, open }]. */
export function modulesToday(today) {
  return modules.filter((m) => m.today && !isHidden(m.id))
    .flatMap((m) => safe(m, () => m.today(today), []).map((i) => ({ ico: m.ico, ...i, mod: m.id })));
}

/** Itens com data: [{ date, time, kind, id, sub, title, label, ico, amount, remind }]. */
export function modulesAgenda(today, days = 30) {
  return modules.filter((m) => m.agenda && !isHidden(m.id))
    .flatMap((m) => safe(m, () => m.agenda(today, days), []).map((i) => ({ time: '', kind: m.id, sub: m.id, ico: m.ico, label: m.label, ...i })));
}

export function modulesStatus() {
  return Object.fromEntries(modules.map((m) => [m.id, safe(m, () => m.status?.(), {})]));
}
