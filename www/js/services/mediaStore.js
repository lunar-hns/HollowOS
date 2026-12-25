/**
 * Armazém de imagens grandes (data URLs) fora do localStorage.
 *
 * O estado em memória continua com as data URLs normais (nada muda para quem renderiza).
 * Só na hora de gravar no localStorage o state.js troca cada imagem grande por
 * `hmedia:<chave>` e guarda o conteúdo aqui, no IndexedDB (cota muito maior).
 * Na abertura, hydrateStateMedia() devolve as imagens para o estado em memória.
 */

const DB_NAME = 'hollowos_media_v1';
const STORE = 'media';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function run(mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    const req = fn(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  }));
}

export function putMedia(key, dataUrl) {
  return run('readwrite', store => store.put(String(dataUrl), key));
}

export function getMedia(key) {
  return run('readonly', store => store.get(key));
}

export function listMediaKeys() {
  return run('readonly', store => store.getAllKeys());
}

export function deleteMedia(key) {
  return run('readwrite', store => store.delete(key));
}
