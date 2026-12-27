/**
 * Cópias de segurança locais (snapshots) em IndexedDB.
 *
 * Guardadas automaticamente ANTES de qualquer operação que substitui os dados
 * do aparelho (baixar do Drive, importar backup, resetar, restaurar cópia) e
 * quando o estado salvo no navegador aparece corrompido na inicialização.
 * IndexedDB tem cota bem maior que o localStorage, então a cópia não compete
 * com os dados principais pelo limite de ~5 MB.
 */

import { collectDiaryMediaIds, getDiaryMediaRecord, saveDiaryMediaBlob } from './diaryMedia.js';

const DB_NAME = 'hollowos_snapshots_v1';
const STORE = 'snapshots';
const MAX_SNAPSHOTS = 10;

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
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function reqResult(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Guarda uma cópia. `raw` é o JSON em texto (pode ser inválido, no caso de corrupção).
 * Mantém apenas as MAX_SNAPSHOTS mais recentes. Retorna o id salvo.
 */
export async function saveSnapshot(reason, raw) {
  const db = await openDB();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  const id = await reqResult(store.add({
    reason: String(reason || 'manual'),
    createdAt: new Date().toISOString(),
    size: String(raw || '').length,
    raw: String(raw || '')
  }));
  const keys = await reqResult(store.getAllKeys());
  const excess = keys.length - MAX_SNAPSHOTS;
  if (excess > 0) {
    keys.sort((a, b) => a - b).slice(0, excess).forEach(k => store.delete(k));
  }
  await txDone(tx);
  return id;
}

/** Igual a saveSnapshot, mas nunca lança erro: retorna true/false. */
export async function trySaveSnapshot(reason, raw) {
  try {
    await saveSnapshot(reason, raw);
    return true;
  } catch (err) {
    console.error('HollowOS: falha ao salvar cópia local de segurança', err);
    return false;
  }
}

/** Lista as cópias (sem o conteúdo), da mais recente para a mais antiga. */
export async function listSnapshots() {
  const db = await openDB();
  const tx = db.transaction(STORE, 'readonly');
  const all = await reqResult(tx.objectStore(STORE).getAll());
  return all
    .map(({ id, reason, createdAt, size }) => ({ id, reason, createdAt, size }))
    .sort((a, b) => b.id - a.id);
}

export async function getSnapshot(id) {
  const db = await openDB();
  const tx = db.transaction(STORE, 'readonly');
  return reqResult(tx.objectStore(STORE).get(Number(id)));
}

export async function deleteSnapshot(id) {
  const db = await openDB();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(Number(id));
  await txDone(tx);
}

export const SNAPSHOT_REASON_LABELS = {
  'corrupt-startup': 'Dados corrompidos na abertura',
  'before-drive-pull': 'Antes de baixar do Drive',
  'before-import': 'Antes de importar backup',
  'before-reset': 'Antes de resetar',
  'before-restore': 'Antes de restaurar cópia',
  manual: 'Cópia manual'
};

/* -------------------- ARQUIVO DE BACKUP -------------------- */
/** Fotos e áudios dos Cadernos vivem no IndexedDB: vão no arquivo numa chave à parte, que nunca entra no estado. */
const ATTACH_KEY = '_anexos';

const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Arquivo de backup completo: os dados e os anexos dos Cadernos. Devolve { blob, attached, missing }. */
export async function buildBackupFile(payload) {
  const parts = [JSON.stringify(payload).slice(0, -1), `,"${ATTACH_KEY}":{`];
  let attached = 0;
  let missing = 0;
  for (const id of collectDiaryMediaIds(payload)) {
    const rec = await getDiaryMediaRecord(id);
    if (!rec?.blob) { missing++; continue; }
    const item = { name: rec.name || '', mime: rec.mime || rec.blob.type || '', data: await readAsDataUrl(rec.blob) };
    parts.push(`${attached ? ',' : ''}${JSON.stringify(id)}:${JSON.stringify(item)}`);
    attached++;
  }
  parts.push('}}');
  return { blob: new Blob(parts, { type: 'application/json' }), attached, missing };
}

/** Separa os anexos dos dados lidos de um arquivo (altera `data`). */
export function takeAttachments(data) {
  const found = data?.[ATTACH_KEY];
  if (data && typeof data === 'object') delete data[ATTACH_KEY];
  return found && typeof found === 'object' && !Array.isArray(found) ? found : {};
}

function dataUrlToBlob(url) {
  const m = /^data:([^,]*?);base64,(.*)$/s.exec(String(url || ''));
  if (!m) return null;
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: m[1] });
}

/** Devolve ao aparelho os anexos que faltam nele. Retorna quantos não couberam ou vieram estragados. */
export async function restoreAttachments(attachments) {
  let failed = 0;
  for (const [id, item] of Object.entries(attachments || {})) {
    try {
      if (await getDiaryMediaRecord(id)) continue;
      const blob = dataUrlToBlob(item?.data);
      if (!blob) throw new Error('Anexo ilegível');
      await saveDiaryMediaBlob(id, blob, { name: item.name, mime: item.mime });
    } catch (err) {
      console.warn('HollowOS: anexo do backup não restaurado', id, err);
      failed++;
    }
  }
  return failed;
}

let endNativeSave = null;

/** No app Android o WebView ignora <a download>: a MainActivity abre o "Salvar em..." do sistema e grava. */
async function saveFileNative(bridge, blob, filename) {
  endNativeSave?.('cancel');
  const CHUNK = 768 * 1024;
  if (!bridge.begin()) return 'error';
  for (let i = 0; i < blob.size; i += CHUNK) {
    const url = await readAsDataUrl(blob.slice(i, i + CHUNK));
    if (!bridge.append(url.slice(url.indexOf(',') + 1))) return 'error';
  }
  return new Promise((resolve) => {
    const done = (ev) => endNativeSave?.(String(ev?.detail || 'error'));
    endNativeSave = (result) => {
      window.removeEventListener('hollow-file-saved', done);
      endNativeSave = null;
      resolve(result);
    };
    window.addEventListener('hollow-file-saved', done);
    if (!bridge.save(filename)) endNativeSave('error');
  });
}

/** Salva um arquivo no aparelho. Devolve 'ok', 'cancel' ou 'error' (no navegador, 'ok' = download iniciado). */
export async function saveFile(blob, filename) {
  if (window.HollowFiles) return saveFileNative(window.HollowFiles, blob, filename);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'ok';
}
