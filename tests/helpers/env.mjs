/**
 * Ambiente mínimo para importar os módulos do app no Node (testes de unidade):
 * localStorage em memória e um DOM "permissivo" (qualquer acesso devolve algo chamável).
 * Chame installEnv() ANTES de importar módulos do app (use import() dinâmico).
 * O app nasce limpo; os testes partem dos dados de exemplo (exemplos.mjs). `examples: false` = instalação nova.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { STORAGE_KEY, exampleState } from './exemplos.mjs';

export const WWW = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../www');
export const appModule = (p) => new URL(`file://${path.join(WWW, p)}`).href;

export function permissive() {
  return new Proxy(function () {}, {
    get: (t, k) => {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined;
      if (!(k in t)) t[k] = permissive();
      return t[k];
    },
    apply: () => permissive(),
    construct: () => permissive(),
    set: (t, k, v) => { t[k] = v; return true; }
  });
}

export function installEnv({ storage = new Map(), capacitor = null, examples = true } = {}) {
  if (examples && !storage.size) storage.set(STORAGE_KEY, JSON.stringify(exampleState()));
  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k)
  };
  globalThis.document = permissive();
  globalThis.window = permissive();
  window.confirm = () => true;
  if (capacitor) window.Capacitor = capacitor;
  Object.defineProperty(globalThis, 'navigator', { value: permissive(), configurable: true });
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.indexedDB = undefined;
  // Silencia avisos esperados (IndexedDB indisponível no Node, etc.).
  console.warn = () => {};
  console.error = () => {};
  console.debug = () => {};
  return storage;
}
