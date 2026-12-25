import {
  state,
  saveState,
  resetState,
  onStateSaved,
  checkRollover,
  applyRemoteData,
  applyBackupData,
  buildSyncPayload,
  buildExportPayload,
  hasLocalChangesSinceSync,
  serializeState,
  whenMediaReady
} from '../state.js';
import { APP_VERSION } from '../version.js';
import { getDiaryMediaRecord, saveDiaryMediaBlob, collectDiaryMediaIds } from './diaryMedia.js';
import { trySaveSnapshot, listSnapshots, getSnapshot, deleteSnapshot, SNAPSHOT_REASON_LABELS } from './localBackup.js';
import { esc, todayISO, fmtShortDate, nowHHMM, toast, safeCopy, dispatchAction, compressImageFileToDataUrl } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import {
  BUILTIN_THEMES,
  WALLPAPER_MODES,
  GEOMETRY_MODES,
  SURFACE_MODES,
  getAllThemes,
  getActiveTheme,
  isDeviceDarkMode,
  applyThemePreferences,
  openCustomThemeCreatorModal
} from './themes.js';
import { applyWallpaper, WALLPAPER_PRESETS } from './wallpaper.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  fireSystemNotification,
  nativeRemindersActive,
  getExactAlarmStatus,
  openExactAlarmSettings,
  scheduleNativeRemindersSoon
} from './notifications.js';
import {
  SFX_EVENTS,
  getCustomEventName,
  saveCustomSfxFile,
  deleteCustomSfxFile,
  playSfx
} from './sound.js';
import { audioManager, MUSIC_TRACKS } from './audioManager.js';
import { isNativeAndroid } from './permissions.js';
import { openMusicModal, stopMusic } from './musicPlayer.js';
import { callGeminiAPI, hasGeminiKey } from './ai.js';
import { detectCurrentCity } from './weather.js';
import { icon } from '../icons.js';

export { applyThemePreferences };

const CONTACT_EMAIL = 'Luans.almeida@outlook.com';
const SITE_URL = 'https://hollowns.com';
const GITHUB_URL = 'https://github.com/lunar-hns/HollowOS';

function stripProtoPollution(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripProtoPollution);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = stripProtoPollution(v);
  }
  return clean;
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const DRIVE_FILENAME = 'hollowos_v3_sync.json';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

/* -------------------- SESSÃO GOOGLE DRIVE -------------------- */
const driveSession = {
  accessToken: '',
  expiresAt: 0,
  syncing: false,
  fileId: null,
  statusText: 'Desconectado'
};

let gisLoadPromise = null;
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
  } else if (hasValidToken()) {
    dot.textContent = 'Drive ON';
    dot.className = 'tiny mono primary hide-mob';
  } else {
    dot.textContent = '';
  }
}

function loadGisScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Falha ao carregar Google Identity Services.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Sem conexão para carregar Google Sign-In.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function requestDriveToken(promptMode = 'consent') {
  const clientId = String(state.driveClientId || '').trim();
  if (!clientId) throw new Error('Informe seu Google OAuth Client ID antes de conectar.');

  await loadGisScript();
  if (!window.google?.accounts?.oauth2) throw new Error('Google Sign-In indisponível.');

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (!resp || resp.error) {
          reject(new Error(resp?.error_description || resp?.error || 'Autorização cancelada.'));
          return;
        }
        driveSession.accessToken = resp.access_token;
        driveSession.expiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
        driveSession.statusText = 'Conectado';
        updateTopSyncIndicator();
        resolve(resp.access_token);
      },
      error_callback: (err) => reject(new Error(err?.message || 'Popup bloqueado ou cancelado.'))
    });
    tokenClient.requestAccessToken({ prompt: promptMode });
  });
}

async function ensureToken(interactive = true) {
  if (hasValidToken()) return driveSession.accessToken;
  if (!interactive) return '';
  return requestDriveToken(driveSession.accessToken ? '' : 'consent');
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

function markSynced(modifiedTime, label) {
  state.syncMeta = {
    ...(state.syncMeta || {}),
    baseDataTs: state.dataUpdatedAt || '',
    remoteModifiedTime: modifiedTime || ''
  };
  state.driveLastSync = `${fmtShortDate(todayISO())} ${nowHHMM()}`;
  driveSession.statusText = `${label} (${state.driveLastSync})`;
  saveState({ notify: false, keepDataTs: true });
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
  const meta = await writeDriveJson(token, file?.id || null, DRIVE_FILENAME, JSON.stringify(buildSyncPayload()));
  driveSession.fileId = meta.id || file?.id || null;
  markSynced(meta.modifiedTime, 'Sincronizado');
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
  if (!ids.length) return 0;
  const remote = await listDriveMedia(token, { refresh: true });
  let downloaded = 0;
  for (const id of ids) {
    if (await getDiaryMediaRecord(id)) continue;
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
        driveSession.statusText = 'Nuvem alterada em outro aparelho: use Sincronizar';
        if (!conflictToastShown) {
          conflictToastShown = true;
          toast('O Drive tem alterações de outro aparelho. Abra Configurações › Sync › Sincronizar.', 'amber');
        }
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

    await uploadLocalWithMedia(token, file, { backupRemote }, { silent });
    conflictToastShown = false;
    if (!silent) toast('Backup salvo no Google Drive!', 'emerald');
    return true;
  } catch (err) {
    if (!silent) toast(err.message || 'Falha ao enviar para o Drive.', 'rose');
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

    if (hasLocalChangesSinceSync()) {
      driveSession.syncing = false;
      updateTopSyncIndicator();
      const ok = await confirmAsync('Substituir dados deste aparelho?', 'Há alterações aqui que ainda não foram enviadas ao Drive. Baixar vai substituí-las (uma cópia local fica guardada em Sync › Cópias de segurança).');
      if (!ok) return false;
      driveSession.syncing = true;
      updateTopSyncIndicator();
    }

    await applyRemoteLocally(remoteData, file, render, 'Restaurado');
    toast('Dados restaurados do Google Drive!', 'emerald');
    return true;
  } catch (err) {
    toast(err.message || 'Falha ao baixar do Drive.', 'rose');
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

    const localChanged = hasLocalChangesSinceSync();
    if (!remoteChangedSinceSync(file)) {
      if (!localChanged) {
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

    if (!localChanged) {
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
    toast(err.message || 'Falha na sincronização.', 'rose');
    return false;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

function disconnectDrive() {
  if (driveSession.accessToken && window.google?.accounts?.oauth2) {
    try { window.google.accounts.oauth2.revoke(driveSession.accessToken, () => {}); } catch (err) {}
  }
  driveSession.accessToken = '';
  driveSession.expiresAt = 0;
  driveSession.fileId = null;
  driveSession.statusText = 'Desconectado';
  updateTopSyncIndicator();
  toast('Google Drive desconectado.', 'amber');
}

onStateSaved(() => {
  if (!state.driveAutoSync || !hasValidToken() || driveSession.syncing) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => { pushStateToDrive({ silent: true, interactive: false }); }, 2500);
});

/* -------------------- RENDER DAS ABAS DE CONFIGURAÇÕES -------------------- */
function renderSettingsPerfilTab() {
  const p = state.profile || {};
  const initials = (p.name || 'HO').slice(0, 2).toUpperCase();
  return `
    <div class="col">
      <div class="card col">
        <div class="row" style="gap:12px">
          ${p.avatarUrl
            ? `<img src="${esc(p.avatarUrl)}" alt="Foto de perfil" class="user-avatar-lg">`
            : `<span class="user-avatar-lg user-avatar-initials">${esc(initials)}</span>`
          }
          <div class="col flex-1" style="gap:6px">
            <div class="small bold">Avatar</div>
            <div class="row-wrap">
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                Escolher
                <input type="file" accept="image/*" class="hidden" data-action="prof-avatar-upload">
              </label>
              ${p.avatarUrl ? `<button type="button" class="btn btn-xs btn-ghost" data-action="prof-avatar-clear">Remover</button>` : ''}
            </div>
          </div>
        </div>

        <div class="grid-2 mt-2">
          <div class="field mb-0">
            <label class="label">Nome / Apelido</label>
            <input class="input" id="cfg-prof-name" value="${esc(p.name || '')}" placeholder="Como quer ser chamado(a)">
          </div>
          <div class="field mb-0">
            <label class="label">Sua Cidade</label>
            <div class="row" style="gap:5px">
              <input class="input flex-1" id="cfg-city" value="${esc(state.userCity || '')}" placeholder="Ex: São Paulo, SP">
              <button type="button" class="btn btn-icon" data-action="cfg-detect-city" aria-label="Detectar localização" title="Detectar pelo GPS">${icon('mapPin', 14)}</button>
            </div>
          </div>
        </div>
        <div class="field mb-0">
          <label class="label">Foco da semana (opcional)</label>
          <input class="input" id="cfg-prof-focus" value="${esc(p.focus || '')}" placeholder="Ex: Consistência nos treinos e estudos">
        </div>
        <div class="field mb-0">
          <label class="label">Ou cole URL de avatar (opcional)</label>
          <input class="input" id="cfg-prof-avatar" value="${esc(p.avatarUrl && !p.avatarUrl.startsWith('data:') ? p.avatarUrl : '')}" placeholder="https://... (deixe vazio se enviou do aparelho)">
        </div>
        <div class="row-wrap mt-1">
          <button type="button" class="btn btn-sm btn-primary" data-action="cfg-save-profile">Salvar</button>
        </div>
      </div>

      <div class="card col">
        <div class="between">
          <div class="small bold">Auto-timer nas sessões</div>
          <button type="button" class="btn btn-xs ${state.ui.autoTimer ? 'btn-cyan' : 'btn-ghost'}" data-action="cfg-toggle-autotimer">${state.ui.autoTimer ? 'ON' : 'OFF'}</button>
        </div>
        ${(Array.isArray(state.ui.navGroupOrder) && state.ui.navGroupOrder.length > 0) || (Array.isArray(state.ui.navOrder) && state.ui.navOrder.length > 0) ? `
          <div class="between">
            <div class="small bold">Ordem das abas</div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="cfg-reset-nav">Restaurar</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function renderSettingsSobreTab() {
  return `
    <div class="col">
      <div class="card col" style="border-color:var(--primary-line);background:var(--primary-soft)">
        <div class="between">
          <span class="badge badge-cyan">HOLLOWOS v${esc(APP_VERSION)}</span>
          <span class="tiny mono muted">Offline-first · Anti-TDAH</span>
        </div>
        <p class="small">
          Sistema pessoal gratuito, privado (seus dados ficam no seu aparelho ou no seu Google Drive) e desenhado para mentes que precisam de clareza visual. Encontrou um bug ou tem uma ideia? Fale comigo!
        </p>
      </div>

      <div class="card col">
        <div class="small bold">${icon('mail', 14)} Contato direto (Bugs & Sugestões)</div>
        <div class="between" style="flex-wrap:wrap;gap:8px">
          <code class="small primary">${CONTACT_EMAIL}</code>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs btn-ghost" data-action="contact-copy-email">Copiar email</button>
            <a class="btn btn-xs btn-primary" href="mailto:${CONTACT_EMAIL}?subject=HollowOS%20-%20Feedback%20ou%20Bug">Enviar Email ↗</a>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card col">
          <div class="small bold">${icon('globe', 14)} Conheça meu trabalho</div>
          <a class="btn btn-xs btn-cyan mt-1" href="${SITE_URL}" target="_blank" rel="noopener noreferrer">hollowns.com ↗</a>
        </div>

        <div class="card col">
          <div class="small bold">${icon('code', 14)} Código Aberto (GitHub)</div>
          <div class="row-wrap mt-1">
            <a class="btn btn-xs btn-primary" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">Repo ↗</a>
            <a class="btn btn-xs btn-ghost" href="${GITHUB_URL}/releases" target="_blank" rel="noopener noreferrer">APK ↗</a>
            <a class="btn btn-xs btn-ghost" href="${GITHUB_URL}/issues" target="_blank" rel="noopener noreferrer">Issues ↗</a>
          </div>
        </div>
      </div>

      <div class="card between" style="border-style:dashed;opacity:0.9">
        <div class="small bold">${icon('heart', 14)} Apoiar o Projeto</div>
        <span class="badge badge-amber">Em breve</span>
      </div>

      <details class="card">
        <summary class="tiny bold muted" style="cursor:pointer">APIs gratuitas & bibliotecas usadas</summary>
        <div class="col mt-2 tiny muted" style="gap:4px">
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="primary">• Google Gemini API (AI Studio) — IA opcional ↗</a>
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">• Open-Meteo — Clima ao vivo e previsão detalhada (sem chave) ↗</a>
          <a href="https://brasilapi.com.br/" target="_blank" rel="noopener noreferrer">• BrasilAPI & Wikipedia — Feriados e Hoje na História (sem chave) ↗</a>
          <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener noreferrer">• OpenStreetMap / Nominatim — Busca real de lugares ↗</a>
          <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer">• ExerciseDB & Free Exercise DB — GIFs de exercícios ↗</a>
          <a href="https://anilist.co/" target="_blank" rel="noopener noreferrer">• AniList / OpenLibrary / TVMaze / iTunes — Capas reais ↗</a>
          <a href="https://capacitorjs.com/" target="_blank" rel="noopener noreferrer">• Capacitor 8 — Empacotamento PWA + Android APK ↗</a>
        </div>
      </details>
    </div>
  `;
}

function renderSettingsAparenciaTab() {
  const themeMode = state.ui.themeMode || 'manual';
  const currentThemeId = state.ui.themeId || 'obsidian';
  const themeDarkId = state.ui.themeDarkId || 'obsidian';
  const themeLightId = state.ui.themeLightId || 'paper';
  const allThemes = getAllThemes();
  const darkThemes = allThemes.filter(t => t.mode !== 'light');
  const lightThemes = allThemes.filter(t => t.mode === 'light');
  const deviceNow = isDeviceDarkMode() ? 'Escuro' : 'Claro';

  const geometry = state.ui.geometry || 'sharp';
  const surface = state.ui.surface || 'solid';
  const glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
  const wp = state.ui.wallpaper || { mode: 'topo', preset: 'obsidian-mesh', seed: 42, levels: 12, opacity: 0.16, imageUrl: '', dim: 0.56 };
  const animationsOn = state.ui.animations !== false;

  const blurVal = Math.max(4, Math.min(28, Math.round(Number(glass.blur ?? 16))));
  const opacityPct = Math.max(25, Math.min(90, Math.round(Number(glass.opacity ?? 0.64) * 100)));
  const scrimPct = Math.max(10, Math.min(92, Math.round(Number(glass.scrim ?? wp.dim ?? 0.56) * 100)));
  const noiseOn = glass.noise !== false;
  const showScrimSlider = surface === 'glass' || wp.mode === 'image' || wp.mode === 'preset';

  const geomPreviewRadii = { sharp: '0px', balanced: '5px', rounded: '12px' };

  const renderThemeCard = (thm, selectedId, actionName) => {
    const active = selectedId === thm.id;
    const isCustom = !BUILTIN_THEMES.some(b => b.id === thm.id);
    return `
      <div class="theme-swatch-card ${active ? 'active' : ''}">
        <button type="button" class="row flex-1 theme-swatch-btn" data-action="${actionName}" data-tid="${esc(thm.id)}" aria-pressed="${active}">
          <span class="theme-swatch-dot" style="background:linear-gradient(135deg,${esc(thm.bg)} 50%,${esc(thm.primary)} 50%);border-color:${esc(thm.border || 'var(--border-default)')}"></span>
          <span class="theme-swatch-name">${esc(thm.name)}</span>
        </button>
        ${isCustom ? `
          <button type="button" class="btn btn-icon" style="width:24px;height:24px;min-width:24px;min-height:24px" data-action="theme-edit" data-tid="${esc(thm.id)}" aria-label="Editar tema">${icon('edit', 11)}</button>
          <button type="button" class="btn btn-icon danger" style="width:24px;height:24px;min-width:24px;min-height:24px" data-action="theme-del" data-tid="${esc(thm.id)}" aria-label="Excluir tema">✕</button>
        ` : ''}
      </div>
    `;
  };

  return `
    <div class="col" style="gap:10px">
      <!-- TEMA + MODO AUTOMÁTICO (GRID COMPACTO 3 COLUNAS) -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Tema</div>
          <button type="button" class="btn btn-xs btn-primary" data-action="theme-create">+ Criar</button>
        </div>

        <div class="seg-control" role="radiogroup" aria-label="Modo do tema">
          <button type="button" class="seg-option ${themeMode === 'manual' ? 'active' : ''}" data-action="theme-mode" data-mode="manual">Manual</button>
          <button type="button" class="seg-option ${themeMode === 'auto' ? 'active' : ''}" data-action="theme-mode" data-mode="auto">Auto (${deviceNow})</button>
        </div>

        ${themeMode === 'auto' ? `
          <div class="col" style="gap:8px">
            <div>
              <div class="label">Escuro</div>
              <div class="theme-compact-grid">${darkThemes.map(t => renderThemeCard(t, themeDarkId, 'theme-select-dark')).join('')}</div>
            </div>
            <div>
              <div class="label">Claro</div>
              <div class="theme-compact-grid">${lightThemes.map(t => renderThemeCard(t, themeLightId, 'theme-select-light')).join('')}</div>
            </div>
          </div>
        ` : `
          <div class="col" style="gap:6px">
            <div class="label mb-0">Escuros</div>
            <div class="theme-compact-grid">${darkThemes.map(t => renderThemeCard(t, currentThemeId, 'theme-select')).join('')}</div>
            <div class="label mb-0 mt-1">Claros</div>
            <div class="theme-compact-grid">${lightThemes.map(t => renderThemeCard(t, currentThemeId, 'theme-select')).join('')}</div>
          </div>
        `}
      </div>

      <!-- CANTOS / GEOMETRIA -->
      <div class="settings-section col">
        <div class="small bold">Cantos</div>
        <div class="geom-grid" role="radiogroup" aria-label="Estilo de cantos">
          ${GEOMETRY_MODES.map(g => {
            const active = geometry === g.id;
            return `
              <button type="button" class="geom-card ${active ? 'active' : ''}" data-action="ui-geometry" data-geom="${g.id}" aria-pressed="${active}">
                <span class="geom-preview" style="border-radius:${geomPreviewRadii[g.id]}" aria-hidden="true"></span>
                <span class="tiny bold">${g.label}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- SUPERFÍCIE -->
      <div class="settings-section col">
        <div class="small bold">Superfície</div>
        <div class="seg-control" role="radiogroup" aria-label="Modo de superfície">
          ${SURFACE_MODES.map(s => {
            const active = surface === s.id;
            return `
              <button type="button" class="seg-option ${active ? 'active' : ''}" data-action="ui-surface" data-surface="${s.id}" aria-pressed="${active}">
                <span class="bold">${s.label}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${surface === 'glass' ? `
          <div class="col glass-controls-box">
            <div class="slider-row">
              <div class="between">
                <label class="tiny muted" for="cfg-glass-blur">Desfoque</label>
                <span class="tiny mono primary" id="cfg-glass-blur-lbl">${blurVal}px</span>
              </div>
              <input id="cfg-glass-blur" class="range-input" type="range" min="4" max="28" step="1" value="${blurVal}" data-action="glass-blur">
            </div>

            <div class="slider-row">
              <div class="between">
                <label class="tiny muted" for="cfg-glass-op">Opacidade</label>
                <span class="tiny mono primary" id="cfg-glass-op-lbl">${opacityPct}%</span>
              </div>
              <input id="cfg-glass-op" class="range-input" type="range" min="25" max="90" step="1" value="${opacityPct}" data-action="glass-opacity">
            </div>

            <div class="between" style="padding-top:4px">
              <span class="tiny muted">Granulado</span>
              <button type="button" class="btn btn-xs ${noiseOn ? 'btn-cyan' : 'btn-ghost'}" data-action="glass-noise" aria-pressed="${noiseOn}">${noiseOn ? 'ON' : 'OFF'}</button>
            </div>
          </div>
        ` : ''}
      </div>

      <!-- FUNDO / WALLPAPER -->
      <div class="settings-section col">
        <div class="small bold">Fundo</div>

        <div class="seg-scroll" role="tablist" aria-label="Tipo de fundo">
          ${WALLPAPER_MODES.map(m => `
            <button type="button" class="seg-chip ${wp.mode === m.id ? 'active' : ''}" data-action="wp-mode" data-mode="${m.id}" aria-pressed="${wp.mode === m.id}">${m.label}</button>
          `).join('')}
        </div>

        ${wp.mode === 'preset' ? `
          <div class="wp-preset-grid mt-1">
            ${WALLPAPER_PRESETS.map(p => {
              const active = (wp.preset || 'obsidian-mesh') === p.id;
              return `
                <button type="button" class="wp-preset-card ${active ? 'active' : ''}" data-action="wp-preset" data-preset="${esc(p.id)}" aria-pressed="${active}">
                  <span class="wp-preset-thumb" style="background:${p.bg}${p.bgSize ? `;background-size:${p.bgSize}` : ''}" aria-hidden="true"></span>
                  <span class="tiny bold">${esc(p.name)}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}

        ${wp.mode === 'topo' ? `
          <div class="row-wrap mt-1">
            <button type="button" class="btn btn-xs btn-cyan" data-action="wp-new-seed">↻ Novo</button>
            <button type="button" class="btn btn-xs ${(wp.opacity ?? 0.16) <= 0.10 ? 'btn-cyan' : 'btn-ghost'}" data-action="wp-opacity" data-val="0.09">Sutil</button>
            <button type="button" class="btn btn-xs ${(wp.opacity ?? 0.16) > 0.10 && (wp.opacity ?? 0.16) <= 0.20 ? 'btn-cyan' : 'btn-ghost'}" data-action="wp-opacity" data-val="0.16">Médio</button>
            <button type="button" class="btn btn-xs ${(wp.opacity ?? 0.16) > 0.20 ? 'btn-cyan' : 'btn-ghost'}" data-action="wp-opacity" data-val="0.26">Forte</button>
          </div>
        ` : ''}

        ${wp.mode === 'image' ? `
          <div class="col mt-1">
            <div class="row">
              <input class="input flex-1" id="wp-url-inp" value="${esc(wp.imageUrl && !wp.imageUrl.startsWith('data:') ? wp.imageUrl : '')}" placeholder="URL da imagem (https://...)">
              <button type="button" class="btn btn-xs btn-cyan" data-action="wp-save-url">Aplicar</button>
            </div>
            <div class="between">
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                Escolher
                <input type="file" accept="image/*" class="hidden" data-action="wp-upload">
              </label>
              ${wp.imageUrl ? `<button type="button" class="btn btn-xs btn-ghost" data-action="wp-clear-img">Remover</button>` : `<span class="tiny dim">Salva no aparelho</span>`}
            </div>
          </div>
        ` : ''}

        ${showScrimSlider ? `
          <div class="slider-row mt-1">
            <div class="between">
              <label class="tiny muted" for="cfg-glass-scrim">Escurecer</label>
              <span class="tiny mono primary" id="cfg-glass-scrim-lbl">${scrimPct}%</span>
            </div>
            <input id="cfg-glass-scrim" class="range-input" type="range" min="10" max="92" step="1" value="${scrimPct}" data-action="glass-scrim">
          </div>
        ` : ''}

        <div class="between mt-1" style="padding-top:10px;border-top:1px solid var(--border-subtle)">
          <span class="tiny muted">Animações</span>
          <button type="button" class="btn btn-xs ${animationsOn ? 'btn-cyan' : 'btn-ghost'}" data-action="theme-animations" aria-pressed="${animationsOn}">${animationsOn ? 'ON' : 'OFF'}</button>
        </div>
      </div>

      <!-- SESSÃO -->
      <div class="settings-section col">
        <div class="small bold">Sessão</div>
        <div class="seg-scroll">
          ${[
            ['aurora', 'Aurora'],
            ['theme', 'Limpo'],
            ['topo', 'Relevo'],
            ['image', 'Foto']
          ].map(([id, lbl]) => `
            <button type="button" class="seg-chip ${(state.ui.sessionBg?.mode || 'aurora') === id ? 'active' : ''}" data-action="swp-mode" data-mode="${id}">${lbl}</button>
          `).join('')}
        </div>
        ${(state.ui.sessionBg?.mode || 'aurora') === 'image' ? `
          <div class="row-wrap mt-1">
            <label class="btn btn-xs btn-cyan" style="cursor:pointer">
              Escolher
              <input type="file" accept="image/*" class="hidden" data-action="session-wp-upload">
            </label>
            ${state.ui.sessionBg?.imageUrl ? `<span class="tiny primary">✓ Salva</span>` : `<span class="tiny dim">Sem foto</span>`}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function renderSettingsSomTab() {
  const sfxOn = audioManager.isSfxEnabled();
  const sfxVolPct = Math.round(audioManager.getSfxVolume() * 100);
  const musicOn = audioManager.isMusicEnabled();
  const musicVolPct = Math.round(audioManager.getMusicVolume() * 100);

  return `
    <div class="col" style="gap:12px">
      <!-- CONTROLE INDEPENDENTE: EFEITOS SONOROS (SFX) -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Efeitos Sonoros (SFX)</div>
          <button type="button" class="btn btn-xs ${sfxOn ? 'btn-cyan' : 'btn-ghost'}" data-action="sfx-toggle" aria-pressed="${sfxOn}">${sfxOn ? 'Ativo' : 'Mudo'}</button>
        </div>
        <div class="between">
          <span class="tiny muted">Volume SFX: <strong id="cfg-sfx-vol-lbl">${sfxVolPct}%</strong></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="sfx-test">▶ Testar</button>
        </div>
        <input type="range" class="range-input" min="5" max="100" value="${sfxVolPct}" data-action="sfx-volume" aria-label="Volume dos efeitos sonoros">
      </div>

      <!-- CONTROLE INDEPENDENTE: MÚSICA & AMBIENTE -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Música & Ambiente</div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs ${musicOn ? 'btn-cyan' : 'btn-ghost'}" data-action="music-cfg-toggle" aria-pressed="${musicOn}">${musicOn ? 'Ativo' : 'Mudo'}</button>
            <button type="button" class="btn btn-xs btn-primary" data-action="open-music-modal">Player ▶</button>
          </div>
        </div>
        <div class="between">
          <span class="tiny muted">Volume Música: <strong id="cfg-music-vol-lbl">${musicVolPct}%</strong></span>
        </div>
        <input type="range" class="range-input" min="2" max="100" value="${musicVolPct}" data-action="music-cfg-volume" aria-label="Volume da música e ambiente">
        ${offlineMusicSupported() ? `
          <div class="between" style="padding-top:8px;border-top:1px solid var(--border-subtle);gap:8px">
            <span class="tiny muted" id="music-offline-status">Músicas offline: verificando…</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="music-offline-download">↓ Baixar para offline</button>
          </div>` : ''}
      </div>

      <!-- PERSONALIZAR CADA EVENTO COM ARQUIVO PRÓPRIO -->
      <div class="settings-section col">
        <div class="small bold">Efeitos por Evento</div>
        <div class="list-stack">
          ${SFX_EVENTS.map(ev => {
            const customName = getCustomEventName(ev.id);
            return `
              <div class="card between" style="padding:8px 10px">
                <div style="min-width:0">
                  <div class="tiny bold">${esc(ev.label)}</div>
                  ${customName ? `<div class="tiny primary">♪ ${esc(customName)}</div>` : ''}
                </div>
                <div class="row" style="gap:4px;flex-shrink:0">
                  <button type="button" class="btn btn-icon" data-action="sfx-play-ev" data-ev="${ev.id}" aria-label="Testar ${esc(ev.label)}">${icon('play', 12)}</button>
                  <label class="btn btn-xs btn-ghost" style="cursor:pointer">
                    Áudio
                    <input type="file" accept="audio/*" class="hidden" data-action="sfx-upload-ev" data-ev="${ev.id}">
                  </label>
                  ${customName ? `<button type="button" class="btn btn-icon danger" data-action="sfx-reset-ev" data-ev="${ev.id}" aria-label="Restaurar padrão">↺</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderSettingsNotificacoesTab() {
  const perm = getNotificationPermission();
  const cfg = state.notifications || { enabled: false, medsEnabled: true, waterEveryHours: 2 };
  const wakeOn = state.ui.permissions?.keepScreenAwake !== false;
  const hapticsOn = state.ui.permissions?.haptics !== false;
  const permLabel = perm === 'granted' ? 'Ativo' : (perm === 'denied' ? 'Bloqueado' : (perm === 'unsupported' ? 'Indisponível' : 'Pendente'));

  return `
    <div class="col" style="gap:10px">
      <div class="settings-section col">
        <div class="between">
          <div>
            <div class="small bold">Permissões do Sistema</div>
            <div class="tiny muted">Notificações: <strong class="${perm === 'granted' ? 'primary' : (perm === 'denied' ? 'rose' : 'amber')}">${permLabel}</strong> · Tela Ativa: <strong>${wakeOn ? 'ON' : 'OFF'}</strong> · Vibração: <strong>${hapticsOn ? 'ON' : 'OFF'}</strong></div>
          </div>
          <button type="button" class="btn btn-xs btn-cyan" data-action="open-permissions-modal">Gerenciar</button>
        </div>
      </div>

      <div class="settings-section col">
        <div class="between">
          <div>
            <div class="small bold">Notificações</div>
            <div class="tiny muted">Status: <span class="mono ${perm === 'granted' ? 'primary' : 'amber'}">${esc(permLabel)}</span></div>
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs btn-primary" data-action="notif-enable">${cfg.enabled && perm === 'granted' ? 'Ativas ✓' : 'Ativar'}</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="notif-test">Testar</button>
          </div>
        </div>

        ${nativeRemindersActive() ? `
          <div class="tiny muted" style="padding-top:6px">
            Agendados no sistema: tocam mesmo com o app fechado (próximos 7 dias, renovados ao abrir o app).
            ${getExactAlarmStatus() === 'denied' ? `
              <div class="between mt-1" style="gap:8px">
                <span class="amber">Horário exato desligado: o Android pode atrasar alguns minutos.</span>
                <button type="button" class="btn btn-xs btn-cyan" data-action="notif-exact-alarm">Permitir</button>
              </div>` : ''}
          </div>` : ''}

        <div class="between" style="padding-top:8px;border-top:1px solid var(--border-subtle)">
          <span class="small">Medicação e suplementos</span>
          <button type="button" class="btn btn-xs ${cfg.medsEnabled ? 'btn-cyan' : 'btn-ghost'}" data-action="notif-toggle-meds">${cfg.medsEnabled ? 'ON' : 'OFF'}</button>
        </div>

        <div class="between">
          <span class="small">Água</span>
          <div class="row" style="gap:4px">
            ${[[0, 'OFF'], [1, '1h'], [2, '2h'], [3, '3h']].map(([hrs, lbl]) => `
              <button type="button" class="btn btn-xs ${Number(cfg.waterEveryHours) === hrs ? 'btn-cyan' : 'btn-ghost'}" data-action="notif-water-hrs" data-hrs="${hrs}">${lbl}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="settings-section col">
        <div class="small bold">Horários das Rotinas</div>
        ${state.routines.map(rt => `
          <div class="between" style="padding:4px 0;border-bottom:1px solid var(--border-subtle)">
            <span class="small">${esc(rt.name)}</span>
            <input type="time" class="input" style="width:120px;padding:4px 8px;min-height:36px" value="${esc(rt.reminderTime || '')}" data-action="notif-rt-time" data-rid="${esc(rt.id)}">
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderSettingsSyncTab() {
  const connected = hasValidToken();
  const originHint = window.location.origin && window.location.origin !== 'null'
    ? window.location.origin
    : 'https://seu-dominio.com';

  return `
    <div class="col">
      <div class="card col">
        <div class="between">
          <div class="small bold">Chave Gemini IA</div>
          <a class="btn btn-xs btn-cyan" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Pegar chave ↗</a>
        </div>
        <div class="row">
          <input class="input flex-1" type="password" id="f-gemini" value="${esc(state.geminiApiKey || '')}" placeholder="Cole sua chave AIza...">
          <button type="button" class="btn btn-xs btn-primary" data-action="drive-save-gemini">Salvar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-test-gemini">Testar</button>
        </div>
      </div>

      <div class="card col">
        <div class="small bold">Backup Rápido</div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-primary" data-action="drive-export">↓ Exportar</button>
          <label class="btn btn-xs btn-cyan" style="cursor:pointer">↑ Importar<input type="file" accept=".json" class="hidden" data-action="drive-import"></label>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-share-backup">↗ Enviar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-md">Resumo</button>
        </div>
      </div>

      <div class="card col">
        <div class="between">
          <div>
            <div class="small bold">Google Drive</div>
            <div class="tiny muted">
              <span class="${connected ? 'primary' : 'muted'} mono">${esc(connected ? driveSession.statusText : 'Desconectado')}</span>
              ${state.driveLastSync ? ` · ${esc(state.driveLastSync)}` : ''}
            </div>
          </div>
          ${connected
            ? `<button type="button" class="btn btn-xs btn-ghost" data-action="drive-disconnect">Sair</button>`
            : `<button type="button" class="btn btn-xs btn-primary" data-action="drive-connect">Conectar</button>`
          }
        </div>
        <div class="row">
          <input class="input flex-1" id="f-cid" value="${esc(state.driveClientId || '')}" placeholder="OAuth Client ID (.apps.googleusercontent.com)">
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-save-cid">Salvar</button>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-action="drive-sync-smart">⇄ Sincronizar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-push">↑ Enviar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-pull">↓ Baixar</button>
          <button type="button" class="btn btn-xs ${state.driveAutoSync ? 'btn-cyan' : 'btn-ghost'}" data-action="drive-toggle-autosync">Auto: ${state.driveAutoSync ? 'ON' : 'OFF'}</button>
        </div>
        <details class="tiny muted">
          <summary style="cursor:pointer">Links diretos para criar Client ID (2 min)</summary>
          <div class="col mt-1" style="gap:4px">
            <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noopener noreferrer" class="primary">1. Ativar Google Drive API ↗</a>
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" class="primary">2. Criar Credencial OAuth (Aplicativo Web) ↗</a>
            <div>3. Em Origem JavaScript autorizada, cole: <code>${esc(originHint)}</code></div>
          </div>
        </details>
      </div>

      <div class="card col">
        <div>
          <div class="small bold">Cópias de segurança deste aparelho</div>
          <div class="tiny muted">Criadas automaticamente antes de baixar do Drive, importar, resetar ou quando os dados aparecem corrompidos. Ficam só aqui (até 10).</div>
        </div>
        <div class="col" id="local-snapshots-list" style="gap:6px"><div class="tiny muted">Carregando…</div></div>
      </div>

      <div class="card late-card between">
        <div class="small bold rose">Restaurar dados iniciais</div>
        <button type="button" class="btn btn-xs btn-rose" data-action="drive-reset">Resetar</button>
      </div>
    </div>
  `;
}

export function openDriveModal(render = lastRenderFn, { resetScroll = false } = {}) {
  lastRenderFn = render;
  const tab = state.ui.settingsTab || 'perfil';

  let bodyHtml = '';
  if (tab === 'aparencia') bodyHtml = renderSettingsAparenciaTab();
  else if (tab === 'som') bodyHtml = renderSettingsSomTab();
  else if (tab === 'notificacoes') bodyHtml = renderSettingsNotificacoesTab();
  else if (tab === 'sync') bodyHtml = renderSettingsSyncTab();
  else if (tab === 'sobre') bodyHtml = renderSettingsSobreTab();
  else bodyHtml = renderSettingsPerfilTab();

  const tabNav = `
    <div class="sub-tabs mb-3" style="width:100%">
      ${[
        ['perfil', 'Perfil'],
        ['aparencia', 'Aparência'],
        ['som', 'Som'],
        ['notificacoes', 'Alertas'],
        ['sync', 'Sync'],
        ['sobre', 'Sobre']
      ].map(([id, lbl]) => `
        <button type="button" class="sub-tab flex-1 ${tab === id ? 'active' : ''}" data-action="cfg-tab" data-tab="${id}">${lbl}</button>
      `).join('')}
    </div>
  `;

  openModal(
    'Configurações',
    tabNav + bodyHtml,
    '',
    { noAutoFocus: true, preserveScroll: !resetScroll }
  );
  if (tab === 'sync') hydrateSnapshotsList();
  if (tab === 'som') hydrateOfflineMusicStatus();
}

/* -------------------- MÚSICAS OFFLINE (PWA) --------------------
 * No APK os arquivos já vêm dentro do app. Na Web elas não são baixadas na instalação
 * (~8 MB); entram no cache ao tocar ou por este botão.
 */
const MUSIC_CACHE = 'hollowos-media-v1';

function offlineMusicSupported() {
  return typeof caches !== 'undefined' && 'serviceWorker' in navigator && !isNativeAndroid();
}

function musicAbsUrl(track) {
  const u = new URL(track.url, window.location.href);
  return u.origin + u.pathname;
}

async function countOfflineMusic() {
  const cache = await caches.open(MUSIC_CACHE);
  let n = 0;
  for (const t of MUSIC_TRACKS) if (await cache.match(musicAbsUrl(t))) n++;
  return n;
}

async function hydrateOfflineMusicStatus() {
  const el = document.getElementById('music-offline-status');
  if (!el || !offlineMusicSupported()) return;
  try {
    const n = await countOfflineMusic();
    el.textContent = `Músicas offline: ${n} de ${MUSIC_TRACKS.length}`;
  } catch (err) {
    el.textContent = 'Músicas offline: indisponível';
  }
}

async function downloadAllMusicOffline() {
  const cache = await caches.open(MUSIC_CACHE);
  let fetched = 0;
  let failed = 0;
  for (const t of MUSIC_TRACKS) {
    const url = musicAbsUrl(t);
    if (await cache.match(url)) continue;
    try {
      const res = await fetch(url);
      if (!res.ok || res.status !== 200) throw new Error(String(res.status));
      // O service worker já guarda; garante caso ele ainda não controle a página.
      if (!(await cache.match(url))) await cache.put(url, res);
      fetched++;
    } catch (err) {
      failed++;
    }
    const el = document.getElementById('music-offline-status');
    if (el) el.textContent = `Baixando… ${fetched + failed} de ${MUSIC_TRACKS.length}`;
  }
  return { fetched, failed };
}

function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v >= 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(v / 1024))} KB`;
}

async function hydrateSnapshotsList() {
  const box = document.getElementById('local-snapshots-list');
  if (!box) return;
  try {
    const items = await listSnapshots();
    if (!document.body.contains(box)) return;
    if (!items.length) {
      box.innerHTML = '<div class="tiny muted">Nenhuma cópia ainda.</div>';
      return;
    }
    box.innerHTML = items.map(it => `
      <div class="between" style="gap:8px">
        <div class="col" style="gap:0;min-width:0">
          <div class="tiny bold">${esc(SNAPSHOT_REASON_LABELS[it.reason] || it.reason)}</div>
          <div class="tiny muted mono">${esc(fmtSyncTs(it.createdAt))} · ${esc(fmtBytes(it.size))}</div>
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-xs btn-cyan" data-action="snapshot-restore" data-id="${esc(it.id)}">Restaurar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="snapshot-download" data-id="${esc(it.id)}" aria-label="Baixar cópia">↓</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="snapshot-delete" data-id="${esc(it.id)}" aria-label="Apagar cópia">✕</button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    box.innerHTML = '<div class="tiny muted">Cópias locais indisponíveis neste navegador.</div>';
  }
}

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildMarkdownSummary() {
  const today = todayISO();
  const completedRoutines = state.routines
    .filter(routine => routine.completedDate === today)
    .map(routine => routine.name)
    .join(', ');

  return [
    `# HollowOS — Resumo (${fmtShortDate(today)})`,
    `- **Água:** ${(state.tracker.waterBlocks * 0.5).toFixed(1)}L`,
    `- **Rotinas:** ${completedRoutines || 'Nenhuma ainda'}`,
    `- **Treino:** ${state.tracker.workoutDoneDate === today ? 'Concluído' : 'Pendente'}`,
    '',
    '## Refeições',
    ...state.diet.meals.map(meal => `- [${meal.done ? 'x' : ' '}] ${meal.name} (${meal.time})`),
    '',
    '## Inbox',
    ...state.inbox.map(item => `- [${item.done ? 'x' : ' '}] [${item.tag}] ${item.text}`)
  ].join('\n');
}

async function exportBackupJson() {
  try {
    await whenMediaReady();
    const blob = new Blob([JSON.stringify(buildExportPayload(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hollowos_backup_${todayISO()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Backup .json gerado!', 'emerald');
  } catch (err) {
    toast('Falha ao exportar.', 'rose');
  }
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'open-drive-modal': (_, render) => { playSfx('click'); openDriveModal(render); },
  'open-sound-settings': (_, render) => { state.ui.settingsTab = 'som'; openDriveModal(render); },
  'cfg-tab': (el, render) => {
    state.ui.settingsTab = el.dataset.tab;
    playSfx('click');
    openDriveModal(render, { resetScroll: true });
  },
  'cfg-toggle-lite': (_, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    playSfx('click');
    saveState();
    render();
    openDriveModal(render);
  },
  'cfg-toggle-autotimer': (_, render) => {
    state.ui.autoTimer = !state.ui.autoTimer;
    playSfx('click');
    saveState();
    openDriveModal(render);
  },
  'cfg-reset-nav': (_, render) => {
    state.ui.navOrder = [];
    state.ui.navGroupOrder = [];
    playSfx('click');
    saveState();
    render();
    openDriveModal(render);
    toast('Ordem padrão restaurada!', 'emerald');
  },
  'sfx-toggle': (_, render) => {
    const next = !audioManager.isSfxEnabled();
    audioManager.setSfxEnabled(next);
    if (next) audioManager.playSfx('toggle_on', { ignoreCooldown: true });
    openDriveModal(render);
  },
  'sfx-test': () => audioManager.playSfx('task_complete', { ignoreCooldown: true }),
  'music-cfg-toggle': (_, render) => {
    const next = !audioManager.isMusicEnabled();
    audioManager.setMusicEnabled(next);
    if (!next) stopMusic(350);
    audioManager.playSfx(next ? 'toggle_on' : 'toggle_off');
    openDriveModal(render);
  },
  'music-offline-download': async (el) => {
    el.disabled = true;
    try {
      const { fetched, failed } = await downloadAllMusicOffline();
      if (failed) toast(`${failed} música(s) não baixaram. Verifique a conexão.`, 'amber');
      else toast(fetched ? 'Músicas prontas para uso offline!' : 'Todas as músicas já estavam offline.', 'emerald');
    } catch (err) {
      toast('Não foi possível baixar as músicas.', 'rose');
    } finally {
      el.disabled = false;
      hydrateOfflineMusicStatus();
    }
  },
  'sfx-play-ev': (el) => audioManager.playSfx(el.dataset.ev || 'task_complete', { ignoreCooldown: true }),
  'sfx-reset-ev': async (el, render) => {
    await deleteCustomSfxFile(el.dataset.ev);
    audioManager.playSfx(el.dataset.ev || 'tap_soft', { ignoreCooldown: true });
    toast('Som restaurado para o padrão.', '');
    openDriveModal(render);
  },
  'drive-test-gemini': async () => {
    const inp = document.getElementById('f-gemini');
    if (inp?.value.trim()) {
      state.geminiApiKey = inp.value.trim();
      saveState({ notify: false });
    }
    if (!hasGeminiKey()) return toast('Cole sua chave do Google AI Studio primeiro.', 'amber');
    toast('Testando conexão com Gemini...', '');
    try {
      const reply = await callGeminiAPI('Responda apenas: OK HollowOS conectado!');
      playSfx('complete');
      toast(reply.slice(0, 60) || 'Gemini funcionando!', 'emerald');
    } catch (err) {
      toast(err.message || 'Falha no teste do Gemini.', 'rose');
    }
  },
  'drive-share-backup': async () => {
    try {
      await whenMediaReady();
      const jsonStr = JSON.stringify(buildExportPayload(), null, 2);
      const file = new File([jsonStr], `hollowos_backup_${todayISO()}.json`, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'Backup HollowOS', files: [file] });
        toast('Backup compartilhado!', 'emerald');
      } else {
        exportBackupJson();
      }
    } catch (err) {
      if (err?.name !== 'AbortError') exportBackupJson();
    }
  },
  'cfg-detect-city': async (_, render) => {
    toast('Detectando localização...', '');
    try {
      const det = await detectCurrentCity();
      if (det?.displayName) {
        state.userCity = det.displayName;
        const inp = document.getElementById('cfg-city');
        if (inp) inp.value = det.displayName;
        saveState();
        render();
        toast(`Cidade: ${det.displayName}`, 'emerald');
      }
    } catch (err) {
      toast(err.message || 'Não foi possível detectar localização.', 'amber');
    }
  },
  'prof-avatar-clear': (_, render) => {
    state.profile = state.profile || {};
    state.profile.avatarUrl = '';
    saveState();
    render();
    openDriveModal(render);
    toast('Foto de perfil removida.', '');
  },
  'swp-mode': (el, render) => {
    state.ui.sessionBg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };
    state.ui.sessionBg.mode = el.dataset.mode || 'aurora';
    saveState();
    openDriveModal(render);
  },
  'cfg-save-profile': (_, render) => {
    const typedUrl = document.getElementById('cfg-prof-avatar')?.value.trim() || '';
    const existingDataUrl = state.profile?.avatarUrl?.startsWith('data:') ? state.profile.avatarUrl : '';
    state.profile = {
      name: document.getElementById('cfg-prof-name')?.value.trim() || '',
      focus: document.getElementById('cfg-prof-focus')?.value.trim() || '',
      avatarUrl: typedUrl || existingDataUrl
    };
    state.userCity = document.getElementById('cfg-city')?.value.trim() || '';
    saveState();
    render();
    toast('Perfil salvo!', 'emerald');
  },
  'theme-mode': (el, render) => {
    state.ui.themeMode = el.dataset.mode === 'auto' ? 'auto' : 'manual';
    if (!state.ui.themeDarkId) state.ui.themeDarkId = 'obsidian';
    if (!state.ui.themeLightId) state.ui.themeLightId = 'paper';
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-select': (el, render) => {
    state.ui.themeMode = 'manual';
    state.ui.themeId = el.dataset.tid;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-select-dark': (el, render) => {
    state.ui.themeDarkId = el.dataset.tid;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-select-light': (el, render) => {
    state.ui.themeLightId = el.dataset.tid;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-create': (_, render) => openCustomThemeCreatorModal(null, () => openDriveModal(render)),
  'theme-edit': (el, render) => {
    const thm = (state.ui.customThemes || []).find(t => t.id === el.dataset.tid);
    if (thm) openCustomThemeCreatorModal(thm, () => openDriveModal(render));
  },
  'theme-del': (el, render) => {
    state.ui.customThemes = (state.ui.customThemes || []).filter(t => t.id !== el.dataset.tid);
    if (state.ui.themeId === el.dataset.tid) state.ui.themeId = 'obsidian';
    if (state.ui.themeDarkId === el.dataset.tid) state.ui.themeDarkId = 'obsidian';
    if (state.ui.themeLightId === el.dataset.tid) state.ui.themeLightId = 'paper';
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-animations': (_, render) => {
    state.ui.animations = state.ui.animations === false;
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'ui-geometry': (el, render) => {
    const geom = el.dataset.geom;
    if (!['sharp', 'balanced', 'rounded'].includes(geom)) return;
    state.ui.geometry = geom;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'ui-surface': (el, render) => {
    const surf = el.dataset.surface;
    if (!['solid', 'glass'].includes(surf)) return;
    state.ui.surface = surf;
    state.ui.wallpaper = state.ui.wallpaper || { mode: 'topo', preset: 'obsidian-mesh', seed: 42, levels: 12, opacity: 0.16, imageUrl: '', dim: 0.56 };
    const isLight = getActiveTheme().mode === 'light';
    // Se ativar Glass com fundo sólido/topo, aplica um preset harmonioso com o tema atual (claro ou escuro)
    if (surf === 'glass' && (state.ui.wallpaper.mode === 'solid' || state.ui.wallpaper.mode === 'topo')) {
      state.ui.wallpaper.mode = 'preset';
      state.ui.wallpaper.preset = isLight ? 'sky-mist' : (state.ui.wallpaper.preset || 'obsidian-mesh');
    } else if (surf === 'glass' && isLight && state.ui.wallpaper.mode === 'preset') {
      const cur = WALLPAPER_PRESETS.find(p => p.id === state.ui.wallpaper.preset);
      if (!cur || cur.mode !== 'light') state.ui.wallpaper.preset = 'sky-mist';
    }
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'glass-noise': (_, render) => {
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.noise = state.ui.glass.noise === false;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'wp-preset': (el, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.mode = 'preset';
    state.ui.wallpaper.preset = el.dataset.preset || 'obsidian-mesh';
    playSfx('click');
    applyWallpaper();
    saveState();
    openDriveModal(render);
  },
  'wp-clear-img': (_, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.imageUrl = '';
    applyWallpaper();
    saveState();
    openDriveModal(render);
    toast('Imagem de fundo removida.', '');
  },
  'wp-mode': (el, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.mode = el.dataset.mode;
    applyWallpaper();
    saveState();
    openDriveModal(render);
  },
  'wp-new-seed': (_, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.seed = Math.floor(Math.random() * 9999) + 1;
    applyWallpaper();
    saveState();
    openDriveModal(render);
  },
  'wp-opacity': (el, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.opacity = Number(el.dataset.val) || 0.16;
    applyWallpaper();
    saveState();
    openDriveModal(render);
  },
  'wp-dim': (el, render) => {
    const val = Number(el.dataset.val) || 0.56;
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.dim = val;
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.scrim = val;
    applyWallpaper();
    saveState();
    openDriveModal(render);
  },
  'wp-save-url': (_, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.imageUrl = document.getElementById('wp-url-inp')?.value.trim() || '';
    state.ui.wallpaper.mode = 'image';
    applyWallpaper();
    saveState();
    openDriveModal(render);
    toast('Wallpaper aplicado!', 'emerald');
  },
  'notif-enable': async (_, render) => {
    await requestNotificationPermission(() => openDriveModal(render));
    scheduleNativeRemindersSoon(300, true);
  },
  'notif-exact-alarm': async (_, render) => {
    const ok = await openExactAlarmSettings();
    if (!ok) toast('Abra Ajustes do Android › Apps › HollowOS › Alarmes e lembretes.', 'amber');
    openDriveModal(render);
  },
  'notif-test': () => {
    fireSystemNotification('HollowOS', 'Notificação de teste funcionando!');
  },
  'notif-toggle-meds': (_, render) => {
    state.notifications.medsEnabled = !state.notifications.medsEnabled;
    saveState();
    openDriveModal(render);
  },
  'notif-water-hrs': (el, render) => {
    state.notifications.waterEveryHours = Number(el.dataset.hrs) || 0;
    saveState();
    openDriveModal(render);
  },
  'drive-export': () => exportBackupJson(),
  'drive-md': () => safeCopy(buildMarkdownSummary()),
  'drive-save-gemini': (_, render) => {
    state.geminiApiKey = document.getElementById('f-gemini')?.value.trim() || '';
    saveState();
    render();
    toast('Chave Gemini salva localmente!', 'emerald');
  },
  'drive-save-cid': () => {
    state.driveClientId = document.getElementById('f-cid')?.value.trim() || '';
    saveState();
    toast('Client ID salvo!', 'emerald');
  },
  'drive-connect': async (_, render) => {
    const cidInput = document.getElementById('f-cid');
    if (cidInput?.value.trim()) {
      state.driveClientId = cidInput.value.trim();
      saveState({ notify: false });
    }
    try {
      await requestDriveToken('consent');
      toast('Google Drive conectado!', 'emerald');
      openDriveModal(render);
    } catch (err) {
      toast(err.message || 'Falha ao conectar.', 'rose');
    }
  },
  'drive-disconnect': (_, render) => { disconnectDrive(); openDriveModal(render); },
  'drive-sync-smart': async (_, render) => { await smartSyncDrive(render); openDriveModal(render); },
  'drive-push': async (_, render) => { await pushStateToDrive({ silent: false, interactive: true }); openDriveModal(render); },
  'drive-pull': async (_, render) => { await pullStateFromDrive(render); openDriveModal(render); },
  'drive-toggle-autosync': (_, render) => {
    state.driveAutoSync = !state.driveAutoSync;
    saveState({ notify: false });
    openDriveModal(render);
  },
  'snapshot-download': async (el) => {
    try {
      const snap = await getSnapshot(el.dataset.id);
      if (!snap) return toast('Cópia não encontrada.', 'rose');
      downloadTextFile(snap.raw, `hollowos_copia_${String(snap.createdAt).slice(0, 10)}_${snap.id}.json`);
    } catch (err) {
      toast('Falha ao baixar a cópia.', 'rose');
    }
  },
  'snapshot-delete': (el, render) => {
    confirmModal('Apagar cópia', 'Apagar esta cópia de segurança?', async () => {
      await deleteSnapshot(el.dataset.id).catch(() => {});
      openDriveModal(render);
    });
  },
  'snapshot-restore': (el, render) => {
    confirmModal('Restaurar cópia', 'Substituir os dados atuais por esta cópia? Os dados atuais também ficam guardados como cópia.', async () => {
      try {
        const snap = await getSnapshot(el.dataset.id);
        if (!snap) throw new Error('Cópia não encontrada.');
        let parsed;
        try {
          parsed = stripProtoPollution(JSON.parse(snap.raw));
        } catch (err) {
          throw new Error('Esta cópia está corrompida e não pode ser restaurada automaticamente. Use ↓ para baixar o arquivo.');
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Cópia inválida.');
        await trySaveSnapshot('before-restore', serializeState());
        applyBackupData(parsed);
        checkRollover();
        applyThemePreferences();
        saveState({ immediate: true });
        render();
        toast('Cópia restaurada!', 'emerald');
      } catch (err) {
        toast(err.message || 'Falha ao restaurar.', 'rose');
      }
    });
  },
  'drive-reset': (_, render) => {
    confirmModal('Resetar HollowOS', 'Restaurar todos os dados iniciais? Uma cópia dos dados atuais fica guardada em Sync › Cópias de segurança.', async () => {
      const saved = await trySaveSnapshot('before-reset', serializeState());
      if (!saved && !window.confirm('Não foi possível guardar uma cópia antes de resetar. Resetar mesmo assim?')) return;
      resetState();
      applyThemePreferences();
      saveState({ notify: false });
      closeModal();
      render();
      toast('Dados restaurados!', 'amber');
    });
  }
};

export function handleDriveClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDriveInput(act, el) {
  if (act === 'sfx-volume') {
    const pct = Math.max(5, Math.min(100, Number(el.value) || 70));
    audioManager.setSfxVolume(pct / 100);
    const lbl = document.getElementById('cfg-sfx-vol-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    return true;
  }

  if (act === 'music-cfg-volume') {
    const pct = Math.max(2, Math.min(100, Number(el.value) || 45));
    audioManager.setMusicVolume(pct / 100);
    const lbl = document.getElementById('cfg-music-vol-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    return true;
  }

  if (act === 'glass-blur') {
    const px = Math.max(4, Math.min(28, Number(el.value) || 16));
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.blur = px;
    document.documentElement.style.setProperty('--glass-blur', `${px}px`);
    const lbl = document.getElementById('cfg-glass-blur-lbl');
    if (lbl) lbl.textContent = `${px}px`;
    saveState({ notify: false });
    return true;
  }

  if (act === 'glass-opacity') {
    const pct = Math.max(25, Math.min(90, Number(el.value) || 64));
    const alpha = Number((pct / 100).toFixed(2));
    const innerAlpha = Math.max(0.14, Math.min(0.65, Number((alpha * 0.54).toFixed(2))));
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.opacity = alpha;
    document.documentElement.style.setProperty('--glass-alpha', String(alpha));
    document.documentElement.style.setProperty('--glass-inner-alpha', String(innerAlpha));
    const lbl = document.getElementById('cfg-glass-op-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    saveState({ notify: false });
    return true;
  }

  if (act === 'glass-scrim') {
    const pct = Math.max(10, Math.min(92, Number(el.value) || 56));
    const scrim = Number((pct / 100).toFixed(2));
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.scrim = scrim;
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.dim = scrim;
    document.documentElement.style.setProperty('--scrim-opacity', String(scrim));
    const lbl = document.getElementById('cfg-glass-scrim-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    saveState({ notify: false });
    return true;
  }

  return false;
}

export function handleDriveChange(act, el, render) {
  if (act === 'sfx-upload-ev' && el.files?.[0]) {
    const evId = el.dataset.ev;
    saveCustomSfxFile(evId, el.files[0]).then(() => {
      playSfx(evId);
      toast('Efeito sonoro personalizado salvo!', 'emerald');
      openDriveModal(render);
    }).catch(() => toast('Não foi possível salvar este áudio.', 'rose'));
    return true;
  }

  if (act === 'notif-rt-time') {
    const rt = state.routines.find(r => r.id === el.dataset.rid);
    if (!rt) return false;
    rt.reminderTime = el.value;
    saveState();
    render();
    toast(`Lembrete de "${rt.name}" atualizado!`, 'emerald');
    return true;
  }

  if (act === 'prof-avatar-upload' && el.files?.[0]) {
    compressImageFileToDataUrl(el.files[0], 240, 0.85).then((dataUrl) => {
      state.profile = state.profile || {};
      state.profile.avatarUrl = dataUrl;
      saveState();
      render();
      openDriveModal(render);
      toast('Foto de perfil atualizada!', 'emerald');
    }).catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
    return true;
  }

  if (act === 'session-wp-upload' && el.files?.[0]) {
    compressImageFileToDataUrl(el.files[0], 1440, 0.8).then((dataUrl) => {
      state.ui.sessionBg = state.ui.sessionBg || { mode: 'image', imageUrl: '', dim: 0.72 };
      state.ui.sessionBg.imageUrl = dataUrl;
      state.ui.sessionBg.mode = 'image';
      saveState();
      openDriveModal(render);
      toast('Wallpaper da sessão salvo!', 'emerald');
    }).catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
    return true;
  }

  if (act === 'wp-upload' && el.files?.[0]) {
    compressImageFileToDataUrl(el.files[0], 1440, 0.8).then((dataUrl) => {
      state.ui.wallpaper = state.ui.wallpaper || {};
      state.ui.wallpaper.imageUrl = dataUrl;
      state.ui.wallpaper.mode = 'image';
      applyWallpaper();
      saveState();
      openDriveModal(render);
      toast('Wallpaper personalizado salvo!', 'emerald');
    }).catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
    return true;
  }

  if (act === 'drive-import' && el.files?.[0]) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = stripProtoPollution(JSON.parse(String(reader.result)));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('inválido');
        const saved = await trySaveSnapshot('before-import', serializeState());
        if (!saved && !window.confirm('Não foi possível guardar uma cópia dos dados atuais. Importar mesmo assim?')) return;
        applyBackupData(parsed);
        checkRollover();
        applyThemePreferences();
        saveState({ immediate: true });
        closeModal();
        render();
        toast('Backup importado!', 'emerald');
      } catch (err) {
        toast('Arquivo JSON inválido.', 'rose');
      }
    };
    reader.readAsText(el.files[0]);
    return true;
  }
  return false;
}
