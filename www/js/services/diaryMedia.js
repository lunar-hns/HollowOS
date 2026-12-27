import { logError } from './logger.js';
/**
 * Armazenamento local offline em IndexedDB para anexos pesados dos Cadernos
 * (fotos fixadas, páginas escaneadas e gravações/arquivos de áudio),
 * evitando estourar o limite de 5 MB do localStorage.
 */

const DB_NAME = 'hollowos_diary_media_v1';
const STORE = 'attachments';
const urlCache = new Map(); // id -> objectUrl

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDiaryMediaBlob(id, blob, meta = {}) {
  if (!id || !blob) return '';
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({
      id,
      blob,
      mime: blob.type || meta.mime || '',
      name: meta.name || '',
      createdAt: Date.now()
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Sem espaço'));
  });
  if (urlCache.has(id)) {
    try { URL.revokeObjectURL(urlCache.get(id)); } catch (err) { logError('diaryMedia.js:46', err); }
  }
  const objUrl = URL.createObjectURL(blob);
  urlCache.set(id, objUrl);
  return objUrl;
}

export async function getDiaryMediaUrl(id) {
  if (!id) return '';
  if (urlCache.has(id)) return urlCache.get(id);
  try {
    const db = await openDB();
    const rec = await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (!rec?.blob) return '';
    const objUrl = URL.createObjectURL(rec.blob);
    urlCache.set(id, objUrl);
    return objUrl;
  } catch (err) {
    return '';
  }
}

export async function deleteDiaryMediaBlob(id) {
  if (!id) return;
  if (urlCache.has(id)) {
    try { URL.revokeObjectURL(urlCache.get(id)); } catch (err) { logError('diaryMedia.js:76', err); }
    urlCache.delete(id);
  }
  try {
    const db = await openDB();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) { logError('diaryMedia.js:87', err); }
}

/** Registro bruto { id, blob, mime, name } (ou null). Usado no backup da mídia no Drive. */
export async function getDiaryMediaRecord(id) {
  if (!id) return null;
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (err) {
    return null;
  }
}

/** Ids de todos os anexos referenciados pelos Cadernos. */
export function collectDiaryMediaIds(src) {
  const ids = new Set();
  (src?.diary || []).forEach(entry => {
    (entry?.attachments || []).forEach(att => { if (att?.id) ids.add(String(att.id)); });
  });
  return [...ids];
}
