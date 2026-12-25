/**
 * Cópias de segurança locais (snapshots) em IndexedDB.
 *
 * Guardadas automaticamente ANTES de qualquer operação que substitui os dados
 * do aparelho (baixar do Drive, importar backup, resetar, restaurar cópia) e
 * quando o estado salvo no navegador aparece corrompido na inicialização.
 * IndexedDB tem cota bem maior que o localStorage, então a cópia não compete
 * com os dados principais pelo limite de ~5 MB.
 */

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
