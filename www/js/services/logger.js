/**
 * Registro de erros local (sem enviar nada para fora).
 *
 * Substitui os `catch (err) {}` silenciosos: o erro continua sem interromper o app,
 * mas fica visível em Configurações › Sobre › Registro de erros (e no console).
 * Guarda os últimos MAX_ENTRIES, agrupando repetições seguidas do mesmo erro.
 * Não importa nenhum outro módulo do app (evita import circular).
 */

const STORAGE_KEY = 'hollowos_error_log_v1';
const MAX_ENTRIES = 60;
const listeners = new Set();

let entries = loadEntries();
let persistTimer = null;

function loadEntries() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-MAX_ENTRIES) : [];
  } catch (err) {
    return [];
  }
}

function persistSoon() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); } catch (err) { /* sem espaço: só memória */ }
  }, 1000);
}

function describe(err) {
  if (err == null) return { msg: String(err), stack: '' };
  if (typeof err === 'string') return { msg: err, stack: '' };
  const msg = String(err.message || err.name || err.type || err);
  const stack = String(err.stack || '').split('\n').slice(1, 4).map(s => s.trim()).join(' | ');
  return { msg: msg.slice(0, 300), stack: stack.slice(0, 400) };
}

/**
 * Registra um erro tratado. `context` identifica onde (ex.: 'notifications.js:47').
 * Nunca lança exceção.
 */
export function logError(context, err) {
  try {
    const { msg, stack } = describe(err);
    const now = new Date().toISOString();
    const last = entries[entries.length - 1];
    if (last && last.ctx === context && last.msg === msg) {
      last.count = (last.count || 1) + 1;
      last.t = now;
    } else {
      entries.push({ t: now, ctx: String(context || '?'), msg, stack, count: 1 });
      if (entries.length > MAX_ENTRIES) entries = entries.slice(-MAX_ENTRIES);
    }
    if (typeof console !== 'undefined') console.debug(`[HollowOS] ${context}: ${msg}`);
    persistSoon();
    listeners.forEach(cb => { try { cb(); } catch (e) { /* ouvinte com erro não pode derrubar o log */ } });
  } catch (e) { /* o logger nunca pode quebrar quem o chama */ }
}

export function getErrorLog() {
  return entries.slice().reverse();
}

export function clearErrorLog() {
  entries = [];
  try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
  listeners.forEach(cb => { try { cb(); } catch (e) { /* ignore */ } });
}

export function onErrorLogged(cb) {
  if (typeof cb === 'function') listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Texto para copiar e colar num relato de bug. */
export function formatErrorLog() {
  return getErrorLog()
    .map(e => `${e.t} [${e.ctx}]${e.count > 1 ? ` x${e.count}` : ''} ${e.msg}${e.stack ? `\n    ${e.stack}` : ''}`)
    .join('\n');
}

let globalHandlersInstalled = false;

/** Captura erros não tratados e promessas rejeitadas sem catch. */
export function installGlobalErrorHandlers() {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;
  window.addEventListener('error', (ev) => {
    // Falha ao carregar <img>/<audio> chega aqui sem `error`: registra a origem.
    if (!ev.error && ev.target && ev.target !== window) {
      logError('recurso', `Falha ao carregar ${ev.target.tagName || ''} ${String(ev.target.src || ev.target.href || '').slice(0, 120)}`);
      return;
    }
    logError(`não tratado${ev.filename ? ` ${String(ev.filename).split('/').pop()}:${ev.lineno}` : ''}`, ev.error || ev.message);
  }, true);
  window.addEventListener('unhandledrejection', (ev) => {
    logError('promessa sem catch', ev.reason);
  });
}
