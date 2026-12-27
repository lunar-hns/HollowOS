/**
 * Sincronização com o Google Drive (appDataFolder): token OAuth, envio/download
 * em três vias com detecção de conflito, cópia da versão substituída e anexos
 * dos Cadernos. A tela de Configurações fica em settings.js.
 */
import { logError } from './logger.js';
import {
  state,
  saveState,
  onStateSaved,
  checkRollover,
  applyRemoteData,
  buildSyncPayload,
  hasLocalChangesSinceSync,
  serializeState,
  whenMediaReady
} from '../state.js';
import { getDiaryMediaRecord, saveDiaryMediaBlob, collectDiaryMediaIds } from './diaryMedia.js';
import { trySaveSnapshot } from './localBackup.js';
import {
  stripProtoPollution,
  esc,
  todayISO,
  fmtShortDate,
  nowHHMM,
  toast
} from '../utils.js';
import { openModal, closeModal, confirmModal, isModalOpen } from '../ui.js';
import { applyThemePreferences } from './themes.js';
import { signInWithGoogle, signOutOfGoogle, usesNativeGoogleLogin } from './googleAuth.js';

const DRIVE_FILENAME = 'hollowos_v3_sync.json';

/* -------------------- SESSÃO GOOGLE DRIVE -------------------- */
const driveSession = {
  accessToken: '',
  expiresAt: 0,
  syncing: false,
  fileId: null,
  statusText: 'Desconectado'
};

let autoSyncTimer = null;
let lastRenderFn = () => {};

function hasValidToken() {
  return !!driveSession.accessToken && Date.now() < driveSession.expiresAt - 15000;
}

function updateTopSyncIndicator() {
  const dot = document.getElementById('drive-sync-badge');
  if (!dot) return;
  if (driveSession.syncing) {
    dot.textContent = 'Sync…';
    dot.className = 'tiny mono amber hide-mob';
  } else if (isLinked()) {
    dot.textContent = 'Drive ON';
    dot.className = 'tiny mono primary hide-mob';
  } else {
    dot.textContent = '';
  }
}

/** Conta Google ligada a este aparelho (fica só aqui; não vai para o Drive nem para backups). */
function isLinked() {
  return !!state.driveAccount;
}

function applySession(session) {
  driveSession.accessToken = session.accessToken;
  driveSession.expiresAt = session.expiresAt;
  driveSession.statusText = 'Conectado';
  const acc = session.account || {};
  if (acc.email || acc.name) state.driveAccount = { ...(state.driveAccount || {}), ...acc };
  updateTopSyncIndicator();
  return session.accessToken;
}

/**
 * Token válido para o Drive. Renova sozinho quando dá (Android); se precisar da pessoa
 * e `interactive` for falso, devolve '' e a sincronização fica para o próximo toque.
 */
async function ensureToken(interactive = true) {
  if (hasValidToken()) return driveSession.accessToken;
  if (isLinked()) {
    const quiet = await signInWithGoogle({ silent: true });
    if (quiet) return applySession(quiet);
  }
  if (!interactive) return '';
  return applySession(await signInWithGoogle({ hint: state.driveAccount?.email || '' }));
}

/** O que dizer à pessoa quando o Drive falha, sem termo técnico. */
function friendlyError(err, fallback) {
  logError('drive.js:sync', err);
  const msg = String(err?.message || '');
  if (/failed to fetch|networkerror|load failed/i.test(msg) || navigator.onLine === false) return 'Sem internet agora. Nada se perdeu: suas mudanças ficam aqui e vão na próxima.';
  if (/\(401\)/.test(msg)) {
    driveSession.accessToken = '';
    return 'O acesso ao Google venceu. Toque em Sincronizar de novo.';
  }
  return msg || fallback;
}

const DRIVE_PREV_FILENAME = 'hollowos_v3_sync_prev.json';

async function findDriveFileByName(token, name) {
  const q = encodeURIComponent(`name='${name}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(`Drive API (${res.status})`);
  const data = await res.json();
  return data.files?.[0] || null;
}

async function findDriveFile(token) {
  const file = await findDriveFileByName(token, DRIVE_FILENAME);
  driveSession.fileId = file?.id || null;
  return file;
}

async function downloadDriveJson(token, fileId) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`Erro ao baixar (${res.status}).`);
  const data = stripProtoPollution(await res.json());
  if (!data || typeof data !== 'object') throw new Error('Arquivo remoto inválido.');
  return data;
}

/** Cria ou atualiza um arquivo JSON no appDataFolder. Retorna { id, modifiedTime }. */
async function writeDriveJson(token, fileId, name, jsonText) {
  if (!fileId) {
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({ name, parents: ['appDataFolder'] })], { type: 'application/json' }));
    form.append('file', new Blob([jsonText], { type: 'application/json' }));
    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    if (!res.ok) throw new Error(`Erro ao criar arquivo no Drive (${res.status}).`);
    return res.json();
  }
  const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,modifiedTime`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: jsonText
  });
  if (!res.ok) throw new Error(`Erro ao atualizar arquivo no Drive (${res.status}).`);
  return res.json();
}

/** Guarda a versão da nuvem que está prestes a ser substituída em um arquivo separado. */
async function backupRemoteToPrev(token, remoteData) {
  const prev = await findDriveFileByName(token, DRIVE_PREV_FILENAME);
  await writeDriveJson(token, prev?.id || null, DRIVE_PREV_FILENAME, JSON.stringify(remoteData));
}

function remoteDataTs(remoteData, file) {
  return String(remoteData?.dataUpdatedAt || remoteData?.updatedAt || file?.modifiedTime || '');
}

/** `baseTs`: a versão que de fato foi para a nuvem. O que a pessoa mudou durante o envio continua pendente. */
function markSynced(modifiedTime, label, baseTs = state.dataUpdatedAt) {
  state.syncMeta = {
    ...(state.syncMeta || {}),
    baseDataTs: baseTs || '',
    remoteModifiedTime: modifiedTime || ''
  };
  state.driveLastSync = `${fmtShortDate(todayISO())} ${nowHHMM()}`;
  state.driveLastSyncAt = new Date().toISOString();
  driveSession.statusText = `${label} (${state.driveLastSync})`;
  saveState({ notify: false, keepDataTs: true, immediate: true });
}

/** A nuvem mudou desde a última vez que ESTE aparelho sincronizou? */
function remoteChangedSinceSync(file) {
  if (!file) return false;
  return (file.modifiedTime || '') !== (state.syncMeta?.remoteModifiedTime || '');
}

async function uploadLocal(token, file, { backupRemote = null } = {}) {
  // Imagens ainda carregando do IndexedDB não podem ir como referência para a nuvem.
  await whenMediaReady();
  if (backupRemote) await backupRemoteToPrev(token, backupRemote);
  saveState({ notify: false, immediate: true }); // a data da última alteração precisa valer para o que vai agora
  const payload = buildSyncPayload();
  const meta = await writeDriveJson(token, file?.id || null, DRIVE_FILENAME, JSON.stringify(payload));
  driveSession.fileId = meta.id || file?.id || null;
  markSynced(meta.modifiedTime, 'Sincronizado', payload.dataUpdatedAt);
}

/** Depois de enviar os dados, sobe também os anexos novos dos Cadernos. */
async function uploadLocalWithMedia(token, file, opts = {}, { silent = false, refresh = false } = {}) {
  await uploadLocal(token, file, opts);
  await syncDiaryMediaSafely(token, 'push', { silent, refresh });
}

async function applyRemoteLocally(remoteData, file, render, label) {
  const saved = await trySaveSnapshot('before-drive-pull', serializeState());
  if (!saved && !window.confirm('Não foi possível guardar uma cópia local antes de baixar. Continuar mesmo assim?')) {
    throw new Error('Download cancelado: sem cópia de segurança local.');
  }
  applyRemoteData(remoteData);
  checkRollover();
  applyThemePreferences();
  markSynced(file?.modifiedTime, label);
  render();
  const token = driveSession.accessToken;
  if (token && await syncDiaryMediaSafely(token, 'pull')) render();
}

function fmtSyncTs(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return 'desconhecido';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Pergunta qual versão manter quando os dois lados mudaram. Resolve 'local' | 'remote' | null. */
function askConflictChoice(remoteData, file) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    openModal(
      'Conflito de sincronização',
      `
        <div class="col" style="gap:10px">
          <p class="small">Este aparelho e o Google Drive foram alterados desde a última sincronização. Escolha qual versão manter.</p>
          <div class="card col" style="gap:2px">
            <div class="small bold">Este aparelho</div>
            <div class="tiny muted mono">Última alteração: ${esc(fmtSyncTs(state.dataUpdatedAt))}</div>
          </div>
          <div class="card col" style="gap:2px">
            <div class="small bold">Google Drive</div>
            <div class="tiny muted mono">Última alteração: ${esc(fmtSyncTs(remoteDataTs(remoteData, file)))}</div>
          </div>
          <p class="tiny muted">A versão descartada não é apagada: fica guardada como cópia de segurança (local ou no Drive).</p>
        </div>
      `,
      `
        <button type="button" class="btn btn-ghost" data-action="close-modal" id="sync-conflict-cancel">Cancelar</button>
        <button type="button" class="btn btn-cyan" id="sync-conflict-remote">Usar do Drive</button>
        <button type="button" class="btn btn-primary" id="sync-conflict-local">Manter deste aparelho</button>
      `,
      { noAutoFocus: true }
    );
    document.getElementById('sync-conflict-local')?.addEventListener('click', () => { done('local'); closeModal(); });
    document.getElementById('sync-conflict-remote')?.addEventListener('click', () => { done('remote'); closeModal(); });
    document.getElementById('sync-conflict-cancel')?.addEventListener('click', () => done(null));
    const backdrop = document.getElementById('modal-backdrop');
    const obs = new MutationObserver(() => {
      if (backdrop?.classList.contains('hidden')) { obs.disconnect(); done(null); }
    });
    if (backdrop) obs.observe(backdrop, { attributes: true, attributeFilter: ['class'] });
  });
}

function confirmAsync(title, message) {
  return new Promise((resolve) => {
    let settled = false;
    confirmModal(title, message, () => { settled = true; resolve(true); });
    const backdrop = document.getElementById('modal-backdrop');
    const obs = new MutationObserver(() => {
      if (backdrop?.classList.contains('hidden')) {
        obs.disconnect();
        setTimeout(() => { if (!settled) resolve(false); }, 0);
      }
    });
    if (backdrop) obs.observe(backdrop, { attributes: true, attributeFilter: ['class'] });
  });
}

/* -------------------- MÍDIA DOS CADERNOS NO DRIVE --------------------
 * Fotos e áudios ficam no IndexedDB (não cabem no JSON). Cada anexo vira um arquivo
 * `hollowos_media_<id>` no appDataFolder. Ids são imutáveis: cada um sobe uma vez só.
 */
const DRIVE_MEDIA_PREFIX = 'hollowos_media_';
let driveMediaNames = null; // cache por sessão: Map<nome, fileId>

async function listDriveMedia(token, { refresh = false } = {}) {
  if (driveMediaNames && !refresh) return driveMediaNames;
  const names = new Map();
  let pageToken = '';
  do {
    const q = encodeURIComponent(`name contains '${DRIVE_MEDIA_PREFIX}' and trashed=false`);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=nextPageToken,files(id,name)&pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) throw new Error(`Drive API (${res.status})`);
    const data = await res.json();
    (data.files || []).forEach(f => names.set(f.name, f.id));
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  driveMediaNames = names;
  return names;
}

/** Sobe os anexos deste aparelho que ainda não estão no Drive. Retorna quantos subiram. */
async function pushDiaryMedia(token, { refresh = false } = {}) {
  const ids = collectDiaryMediaIds(state);
  if (!ids.length) return 0;
  const remote = await listDriveMedia(token, { refresh });
  let uploaded = 0;
  for (const id of ids) {
    const name = DRIVE_MEDIA_PREFIX + id;
    if (remote.has(name)) continue;
    const rec = await getDiaryMediaRecord(id);
    if (!rec?.blob) continue;
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({
      name,
      parents: ['appDataFolder'],
      mimeType: rec.mime || rec.blob.type || 'application/octet-stream',
      appProperties: { originalName: String(rec.name || '').slice(0, 100) }
    })], { type: 'application/json' }));
    form.append('file', rec.blob);
    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    if (!res.ok) throw new Error(`Erro ao enviar anexo (${res.status}).`);
    const meta = await res.json();
    remote.set(name, meta.id);
    uploaded++;
  }
  return uploaded;
}

/** Baixa os anexos referenciados que faltam neste aparelho. Retorna quantos baixaram. */
async function pullDiaryMedia(token) {
  const ids = collectDiaryMediaIds(state);
  const missing = [];
  for (const id of ids) if (!await getDiaryMediaRecord(id)) missing.push(id);
  if (!missing.length) return 0;
  const remote = await listDriveMedia(token, { refresh: true });
  let downloaded = 0;
  for (const id of missing) {
    const fileId = remote.get(DRIVE_MEDIA_PREFIX + id);
    if (!fileId) continue;
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`Erro ao baixar anexo (${res.status}).`);
    const blob = await res.blob();
    const att = state.diary.flatMap(e => e.attachments || []).find(a => String(a.id) === id);
    await saveDiaryMediaBlob(id, blob, { name: att?.name || '', mime: att?.mime || blob.type });
    downloaded++;
  }
  return downloaded;
}

/** Sincroniza a mídia sem derrubar o sync dos dados se falhar. */
async function syncDiaryMediaSafely(token, direction, { silent = false, refresh = false } = {}) {
  try {
    const n = direction === 'push' ? await pushDiaryMedia(token, { refresh }) : await pullDiaryMedia(token);
    if (n && !silent) toast(`${n} anexo(s) dos Cadernos ${direction === 'push' ? 'enviado(s)' : 'baixado(s)'}.`, 'emerald');
    return n;
  } catch (err) {
    console.warn('HollowOS: falha ao sincronizar anexos', err);
    if (!silent) toast('Dados sincronizados, mas alguns anexos dos Cadernos falharam. Tente de novo depois.', 'amber');
    return 0;
  }
}

let conflictToastShown = false;
const CONFLICT_STATUS = 'Alterações aqui e em outro aparelho: toque em Sincronizar';
function warnConflict() {
  driveSession.statusText = CONFLICT_STATUS;
  if (conflictToastShown) return;
  conflictToastShown = true;
  toast('Mudou aqui e em outro aparelho. Escolha em Configurações › Backup › Sincronizar.', 'amber');
}

/** Grava o que está pendente e diz se há algo aqui que a nuvem ainda não tem. */
function localChangesNow() {
  saveState({ notify: false, immediate: true });
  return hasLocalChangesSinceSync();
}

/** Trocar os dados agora atropelaria um formulário, uma sessão ou um texto sendo escrito. */
function isBusy() {
  const open = (id) => { const el = document.getElementById(id); return !!el && !el.classList.contains('hidden'); };
  if (open('session-overlay') || open('kitchen-overlay')) return true;
  if (isModalOpen() && !document.querySelector('#modal-box [data-action="cfg-tab"]')) return true;
  return !!document.activeElement?.matches?.('input, textarea, [contenteditable="true"]');
}

function scheduleAutoPush(delayMs = 2500) {
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    if (driveSession.syncing) scheduleAutoPush();
    else pushStateToDrive({ silent: true, interactive: false });
  }, delayMs);
}

/**
 * Envia os dados deste aparelho.
 * - Automático (force=false): se a nuvem mudou desde o último sync, NÃO envia e avisa.
 * - Manual (force=true): pede confirmação se a nuvem mudou e guarda a versão dela antes de substituir.
 */
export async function pushStateToDrive({ silent = false, interactive = true, force = false } = {}) {
  try {
    const token = await ensureToken(interactive);
    if (!token) return false;
    driveSession.syncing = true;
    updateTopSyncIndicator();

    const file = await findDriveFile(token);
    let backupRemote = null;
    if (remoteChangedSinceSync(file)) {
      if (!force) {
        warnConflict();
        return false;
      }
      driveSession.syncing = false;
      updateTopSyncIndicator();
      const ok = await confirmAsync('Substituir dados do Drive?', 'O Drive tem alterações feitas em outro aparelho. Enviar vai substituí-las (a versão atual da nuvem fica guardada como cópia no Drive).');
      if (!ok) return false;
      driveSession.syncing = true;
      updateTopSyncIndicator();
      backupRemote = await downloadDriveJson(token, file.id);
    }
    if (!force && file && !localChangesNow()) return true; // nada novo para enviar

    await uploadLocalWithMedia(token, file, { backupRemote }, { silent });
    conflictToastShown = false;
    if (!silent) toast('Backup salvo no Google Drive!', 'emerald');
    return true;
  } catch (err) {
    if (!silent) toast(friendlyError(err, 'Falha ao enviar para o Drive.'), 'rose');
    else driveSession.statusText = 'Falha no envio automático';
    return false;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

export async function pullStateFromDrive(render = lastRenderFn) {
  try {
    const token = await ensureToken(true);
    driveSession.syncing = true;
    updateTopSyncIndicator();

    const file = await findDriveFile(token);
    if (!file) {
      toast('Nenhum backup encontrado no Google Drive.', 'amber');
      return false;
    }
    const remoteData = await downloadDriveJson(token, file.id);

    if (localChangesNow()) {
      driveSession.syncing = false;
      updateTopSyncIndicator();
      const ok = await confirmAsync('Substituir dados deste aparelho?', 'Há alterações aqui que ainda não foram enviadas ao Drive. Baixar vai substituí-las (uma cópia local fica guardada em Backup › Cópias automáticas).');
      if (!ok) return false;
      driveSession.syncing = true;
      updateTopSyncIndicator();
    }

    await applyRemoteLocally(remoteData, file, render, 'Restaurado');
    toast('Dados restaurados do Google Drive!', 'emerald');
    return true;
  } catch (err) {
    toast(friendlyError(err, 'Falha ao baixar do Drive.'), 'rose');
    return false;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

/**
 * Sincronização em três vias: compara cada lado com a última sincronização deste aparelho.
 * - só o aparelho mudou → envia
 * - só a nuvem mudou → baixa (com cópia local antes)
 * - os dois mudaram → pergunta qual manter (a outra versão fica guardada)
 */
export async function smartSyncDrive(render = lastRenderFn) {
  try {
    const token = await ensureToken(true);
    driveSession.syncing = true;
    updateTopSyncIndicator();

    const file = await findDriveFile(token);
    if (!file) {
      await uploadLocalWithMedia(token, null, {}, { refresh: true });
      toast('Primeiro backup criado no Google Drive!', 'emerald');
      return true;
    }

    if (!remoteChangedSinceSync(file)) {
      if (!localChangesNow()) {
        driveSession.statusText = `Já sincronizado (${state.driveLastSync || 'agora'})`;
        // Os dados batem, mas anexos podem faltar de um lado (ex.: sync feito antes desta versão).
        const moved = await syncDiaryMediaSafely(token, 'push', { refresh: true }) + await syncDiaryMediaSafely(token, 'pull');
        if (moved) render();
        else toast('Tudo já está sincronizado.', 'emerald');
        return true;
      }
      await uploadLocalWithMedia(token, file, {}, { refresh: true });
      toast('Alterações enviadas ao Google Drive!', 'emerald');
      return true;
    }

    const remoteData = await downloadDriveJson(token, file.id);

    // Mesmo conteúdo dos dois lados (ex.: primeira sincronização após atualizar o app).
    if (state.dataUpdatedAt && remoteDataTs(remoteData, file) === state.dataUpdatedAt) {
      markSynced(file.modifiedTime, 'Sincronizado');
      await syncDiaryMediaSafely(token, 'push', { refresh: true });
      if (await syncDiaryMediaSafely(token, 'pull')) render();
      toast('Tudo já está sincronizado.', 'emerald');
      return true;
    }

    // Medido depois de baixar: o que a pessoa mudou nesse meio tempo também conta.
    if (!localChangesNow()) {
      await applyRemoteLocally(remoteData, file, render, 'Nuvem aplicada');
      toast('Versão mais recente do Drive aplicada!', 'emerald');
      return true;
    }

    driveSession.syncing = false;
    updateTopSyncIndicator();
    const choice = await askConflictChoice(remoteData, file);
    if (!choice) {
      toast('Sincronização cancelada. Nada foi alterado.', '');
      return false;
    }
    driveSession.syncing = true;
    updateTopSyncIndicator();

    if (choice === 'local') {
      await uploadLocalWithMedia(token, file, { backupRemote: remoteData }, { refresh: true });
      toast('Versão deste aparelho enviada. A anterior do Drive foi guardada.', 'emerald');
    } else {
      await applyRemoteLocally(remoteData, file, render, 'Nuvem aplicada');
      toast('Versão do Drive aplicada. A deste aparelho foi guardada localmente.', 'emerald');
    }
    conflictToastShown = false;
    return true;
  } catch (err) {
    toast(friendlyError(err, 'Falha na sincronização.'), 'rose');
    return false;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

async function disconnectDrive({ quiet = false } = {}) {
  const token = driveSession.accessToken;
  driveSession.accessToken = '';
  driveSession.expiresAt = 0;
  driveSession.fileId = null;
  driveSession.statusText = 'Desconectado';
  state.driveAccount = null;
  state.driveAutoSync = false;
  saveState({ notify: false });
  updateTopSyncIndicator();
  await signOutOfGoogle(token);
  if (!quiet) toast('Conta Google desconectada. Seus dados continuam neste aparelho.', '');
}

onStateSaved(() => {
  if (!state.driveAutoSync || !isLinked()) return;
  // Na web, sem token válido não dá para renovar sem um toque: espera o próximo "Sincronizar".
  if (!hasValidToken() && !usesNativeGoogleLogin()) return;
  scheduleAutoPush();
});


/* -------------------- API PARA A TELA DE CONFIGURAÇÕES -------------------- */
export function isDriveConnected() {
  return isLinked();
}

export function getDriveStatusText() {
  return driveSession.statusText;
}

export function isDriveSyncing() {
  return driveSession.syncing;
}

/** Entra com o Google, liga a sincronização automática e faz a primeira sincronização. */
export async function connectDrive(render = lastRenderFn) {
  applySession(await signInWithGoogle());
  if (!state.driveAccount) state.driveAccount = { email: '', name: '' };
  state.driveAutoSync = true;
  saveState({ notify: false });
  await smartSyncDrive(render);
}

/**
 * Sincronização sem perguntas, ao abrir o app e ao voltar para ele:
 * envia o que mudou aqui, aplica o que mudou na nuvem (com cópia local antes) e,
 * se os dois lados mudaram, não decide sozinha: avisa para a pessoa escolher.
 */
let lastQuietSync = 0;
let quietRetryTimer = null;
export async function quietSyncDrive(render = lastRenderFn) {
  if (!state.driveAutoSync || !isLinked() || driveSession.syncing) return false;
  if (Date.now() - lastQuietSync < 60000) return false;
  lastQuietSync = Date.now();
  try {
    const token = await ensureToken(false);
    if (!token) return false;
    driveSession.syncing = true;
    updateTopSyncIndicator();
    const file = await findDriveFile(token);
    if (!file) {
      await uploadLocalWithMedia(token, null, {}, { silent: true });
      return true;
    }
    if (!remoteChangedSinceSync(file)) {
      if (localChangesNow()) await uploadLocalWithMedia(token, file, {}, { silent: true });
      else {
        // Fotos e áudios que ficaram pelo caminho quando a internet caiu.
        await syncDiaryMediaSafely(token, 'push', { silent: true });
        if (await syncDiaryMediaSafely(token, 'pull', { silent: true })) render();
      }
      return true;
    }
    if (localChangesNow()) {
      warnConflict();
      return false;
    }
    const remoteData = await downloadDriveJson(token, file.id);
    if (localChangesNow()) {
      warnConflict();
      return false;
    }
    if (isBusy()) {
      lastQuietSync = 0;
      clearTimeout(quietRetryTimer);
      quietRetryTimer = setTimeout(() => quietSyncDrive(render), 15000);
      return false;
    }
    await applyRemoteLocally(remoteData, file, render, 'Atualizado');
    toast('Dados atualizados com as mudanças de outro aparelho.', 'emerald');
    return true;
  } catch (err) {
    logError('drive.js:quietSync', err);
    lastQuietSync = 0; // tenta de novo assim que a internet ou o app voltar
    driveSession.statusText = 'Não foi possível sincronizar agora';
    return false;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

/**
 * Apaga tudo o que o HollowOS guardou no Drive desta conta (dados, versão anterior e anexos)
 * e desconecta. Os dados deste aparelho não mudam. Retorna quantos arquivos foram apagados.
 */
export async function deleteAllDriveData() {
  const token = await ensureToken(true);
  driveSession.syncing = true;
  updateTopSyncIndicator();
  try {
    const ids = [];
    let pageToken = '';
    do {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=nextPageToken,files(id)&pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error(`Drive API (${res.status})`);
      const data = await res.json();
      (data.files || []).forEach(f => ids.push(f.id));
      pageToken = data.nextPageToken || '';
    } while (pageToken);
    for (const id of ids) {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok && res.status !== 404) throw new Error(`Drive API (${res.status})`);
    }
    driveMediaNames = null;
    state.syncMeta = {};
    state.driveLastSync = null;
    state.driveLastSyncAt = '';
    return ids.length;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

/** Função de render usada pelos fluxos de sync iniciados fora da tela de Configurações. */
export function setDriveRenderFn(fn) {
  if (typeof fn === 'function') lastRenderFn = fn;
}

export { disconnectDrive, fmtSyncTs };
