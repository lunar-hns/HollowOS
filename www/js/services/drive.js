import { state, saveState, replaceState, resetState, onStateSaved } from '../state.js';
import { esc, todayISO, fmtShortDate, nowHHMM, toast, safeCopy, dispatchAction, compressImageFileToDataUrl } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import {
  BUILTIN_THEMES,
  WALLPAPER_MODES,
  GEOMETRY_MODES,
  SURFACE_MODES,
  getAllThemes,
  isDeviceDarkMode,
  applyThemePreferences,
  openCustomThemeCreatorModal
} from './themes.js';
import {
  TOUCH_FX_MODES,
  TOUCH_FX_COLORS,
  TOUCH_FX_INTENSITIES,
  applyTouchFxPreferences,
  burstTouchFxDemo
} from './touchFx.js';
import { applyWallpaper, WALLPAPER_PRESETS } from './wallpaper.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  fireSystemNotification
} from './notifications.js';
import {
  BUILTIN_SOUND_THEMES,
  SFX_EVENTS,
  getAllSoundThemes,
  getCustomEventName,
  saveCustomSfxFile,
  deleteCustomSfxFile,
  playSfx,
  openCustomSoundThemeModal
} from './sound.js';
import { openMusicModal } from './musicPlayer.js';
import { callGeminiAPI, hasGeminiKey } from './ai.js';
import { openGuideModal } from '../modules/guia.js';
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

async function findDriveFile(token) {
  const q = encodeURIComponent(`name='${DRIVE_FILENAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(`Drive API (${res.status})`);
  const data = await res.json();
  const file = data.files?.[0] || null;
  driveSession.fileId = file?.id || null;
  return file;
}

export async function pushStateToDrive({ silent = false, interactive = true } = {}) {
  try {
    const token = await ensureToken(interactive);
    if (!token) return false;
    driveSession.syncing = true;
    updateTopSyncIndicator();

    let fileId = driveSession.fileId;
    if (!fileId) {
      const found = await findDriveFile(token);
      fileId = found?.id || null;
    }

    const payload = JSON.stringify({ ...state, updatedAt: state.updatedAt || new Date().toISOString() }, null, 2);

    if (!fileId) {
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({ name: DRIVE_FILENAME, parents: ['appDataFolder'] })], { type: 'application/json' }));
      form.append('file', new Blob([payload], { type: 'application/json' }));
      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form
      });
      if (!res.ok) throw new Error(`Erro ao criar backup no Drive (${res.status}).`);
      driveSession.fileId = (await res.json()).id;
    } else {
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: payload
      });
      if (!res.ok) throw new Error(`Erro ao atualizar backup (${res.status}).`);
    }

    state.driveLastSync = `${fmtShortDate(todayISO())} ${nowHHMM()}`;
    driveSession.statusText = `Sincronizado (${state.driveLastSync})`;
    saveState({ notify: false });
    if (!silent) toast('Backup salvo no Google Drive!', 'emerald');
    return true;
  } catch (err) {
    if (!silent) toast(err.message || 'Falha ao enviar para o Drive.', 'rose');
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
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`Erro ao baixar (${res.status}).`);
    const remoteData = await res.json();
    if (!remoteData || typeof remoteData !== 'object') throw new Error('Arquivo remoto inválido.');

    if (!remoteData.driveClientId && state.driveClientId) remoteData.driveClientId = state.driveClientId;
    if (!remoteData.geminiApiKey && state.geminiApiKey) remoteData.geminiApiKey = state.geminiApiKey;

    replaceState(remoteData);
    state.driveLastSync = `${fmtShortDate(todayISO())} ${nowHHMM()}`;
    driveSession.statusText = `Restaurado (${state.driveLastSync})`;
    applyThemePreferences();
    saveState({ notify: false });
    render();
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

export async function smartSyncDrive(render = lastRenderFn) {
  try {
    const token = await ensureToken(true);
    driveSession.syncing = true;
    updateTopSyncIndicator();

    const file = await findDriveFile(token);
    if (!file) {
      driveSession.syncing = false;
      return pushStateToDrive({ silent: false, interactive: false });
    }
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`Erro ao ler nuvem (${res.status}).`);
    const remoteData = await res.json();

    const localTs = Date.parse(state.updatedAt || '') || 0;
    const remoteTs = Date.parse(remoteData?.updatedAt || file.modifiedTime || '') || 0;

    if (remoteTs > localTs + 2000) {
      if (!remoteData.driveClientId && state.driveClientId) remoteData.driveClientId = state.driveClientId;
      if (!remoteData.geminiApiKey && state.geminiApiKey) remoteData.geminiApiKey = state.geminiApiKey;
      replaceState(remoteData);
      state.driveLastSync = `${fmtShortDate(todayISO())} ${nowHHMM()}`;
      driveSession.statusText = `Nuvem aplicada (${state.driveLastSync})`;
      applyThemePreferences();
      saveState({ notify: false });
      render();
      toast('Versão mais recente do Drive aplicada!', 'emerald');
    } else {
      driveSession.syncing = false;
      await pushStateToDrive({ silent: false, interactive: false });
    }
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
            <input class="input" id="cfg-city" value="${esc(state.userCity || '')}" placeholder="Ex: São Paulo, SP">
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
          <button type="button" class="btn btn-sm btn-ghost" data-action="cfg-redo-onboarding">Setup</button>
        </div>
      </div>
    </div>
  `;
}

function renderSettingsSobreTab() {
  return `
    <div class="col">
      <div class="card col" style="border-color:var(--primary-line);background:var(--primary-soft)">
        <div class="between">
          <span class="badge badge-cyan">HOLLOWOS v6.0</span>
          <span class="tiny mono muted">Offline-first · Anti-TDAH</span>
        </div>
        <p class="small">
          Sistema pessoal gratuito, privado (seus dados ficam no seu aparelho ou no seu Google Drive) e desenhado para mentes que precisam de clareza visual. Encontrou um bug ou tem uma ideia? Fale comigo!
        </p>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-primary" data-action="cfg-open-guide">📖 Manual Completo (Tela Cheia)</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="cfg-redo-onboarding">✨ Assistente Inicial</button>
        </div>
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
          <p class="tiny muted">Outros projetos, artes e estantes pessoais.</p>
          <a class="btn btn-xs btn-cyan mt-1" href="${SITE_URL}" target="_blank" rel="noopener noreferrer">Visitar hollowns.com ↗</a>
        </div>

        <div class="card col">
          <div class="small bold">${icon('code', 14)} Código Aberto (GitHub)</div>
          <p class="tiny muted">Atualizações, APK Android nas Releases e Issues.</p>
          <div class="row-wrap mt-1">
            <a class="btn btn-xs btn-primary" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">Repo ↗</a>
            <a class="btn btn-xs btn-ghost" href="${GITHUB_URL}/releases" target="_blank" rel="noopener noreferrer">APK ↗</a>
            <a class="btn btn-xs btn-ghost" href="${GITHUB_URL}/issues" target="_blank" rel="noopener noreferrer">Issues ↗</a>
          </div>
        </div>
      </div>

      <div class="card between" style="border-style:dashed;opacity:0.9">
        <div>
          <div class="small bold">${icon('heart', 14)} Apoiar o Projeto (Doação)</div>
          <div class="tiny muted">Em breve link para quem quiser apoiar o desenvolvimento.</div>
        </div>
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
  const tfx = state.ui.touchFx || { mode: 'stars', color: 'accent', intensity: 'normal' };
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
          <span class="col" style="gap:1px;min-width:0">
            <span class="tiny bold">${esc(thm.name)}</span>
            <span class="tiny dim">${esc(thm.tagline || '')}</span>
          </span>
        </button>
        ${isCustom ? `
          <button type="button" class="btn btn-icon" data-action="theme-edit" data-tid="${esc(thm.id)}" aria-label="Editar tema">${icon('edit', 12)}</button>
          <button type="button" class="btn btn-icon danger" data-action="theme-del" data-tid="${esc(thm.id)}" aria-label="Excluir tema">✕</button>
        ` : ''}
      </div>
    `;
  };

  return `
    <div class="col" style="gap:12px">
      <!-- TEMA + MODO AUTOMÁTICO (DISPOSITIVO) -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Tema</div>
          <button type="button" class="btn btn-xs btn-primary" data-action="theme-create">+ Criar Tema</button>
        </div>

        <div class="seg-control" role="radiogroup" aria-label="Modo do tema">
          <button type="button" class="seg-option ${themeMode === 'manual' ? 'active' : ''}" data-action="theme-mode" data-mode="manual">Manual</button>
          <button type="button" class="seg-option ${themeMode === 'auto' ? 'active' : ''}" data-action="theme-mode" data-mode="auto">Auto (${deviceNow})</button>
        </div>

        ${themeMode === 'auto' ? `
          <div class="col" style="gap:10px">
            <div class="tiny muted">Troca sozinho quando o seu aparelho alternar entre Claro e Escuro.</div>
            <div>
              <div class="label">No Modo Escuro</div>
              <div class="grid-2">${darkThemes.map(t => renderThemeCard(t, themeDarkId, 'theme-select-dark')).join('')}</div>
            </div>
            <div>
              <div class="label">No Modo Claro</div>
              <div class="grid-2">${lightThemes.map(t => renderThemeCard(t, themeLightId, 'theme-select-light')).join('')}</div>
            </div>
          </div>
        ` : `
          <div class="col" style="gap:8px">
            <div class="label mb-0">Escuros</div>
            <div class="grid-2">${darkThemes.map(t => renderThemeCard(t, currentThemeId, 'theme-select')).join('')}</div>
            <div class="label mb-0 mt-1">Claros</div>
            <div class="grid-2">${lightThemes.map(t => renderThemeCard(t, currentThemeId, 'theme-select')).join('')}</div>
          </div>
        `}
      </div>

      <!-- EFEITO AO PASSAR O DEDO NA TELA -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Efeito ao Tocar</div>
          <span class="tiny dim mono">Arraste na tela</span>
        </div>
        <div class="seg-scroll" role="radiogroup" aria-label="Efeito de toque">
          ${TOUCH_FX_MODES.map(m => `
            <button type="button" class="seg-chip ${tfx.mode === m.id ? 'active' : ''}" data-action="touchfx-mode" data-mode="${m.id}">${m.label}</button>
          `).join('')}
        </div>
        ${tfx.mode !== 'off' ? `
          <div class="col" style="gap:6px;margin-top:4px">
            <div class="between" style="gap:6px">
              <span class="tiny muted">Cor</span>
              <div class="row" style="gap:4px">
                ${TOUCH_FX_COLORS.map(c => `
                  <button type="button" class="btn btn-xs ${tfx.color === c.id ? 'btn-cyan' : 'btn-ghost'}" data-action="touchfx-color" data-color="${c.id}">${c.label}</button>
                `).join('')}
              </div>
            </div>
            <div class="between" style="gap:6px">
              <span class="tiny muted">Intensidade</span>
              <div class="row" style="gap:4px">
                ${TOUCH_FX_INTENSITIES.map(i => `
                  <button type="button" class="btn btn-xs ${tfx.intensity === i.id ? 'btn-cyan' : 'btn-ghost'}" data-action="touchfx-intensity" data-val="${i.id}">${i.label}</button>
                `).join('')}
              </div>
            </div>
          </div>
        ` : ''}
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
                <span class="tiny dim" style="font-size:10px">${g.desc}</span>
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
  const audio = state.audio || { sfxEnabled: true, sfxVolume: 0.65, soundThemeId: 'organic-cc0', customSoundThemes: [] };
  const allThemes = getAllSoundThemes();
  const sfxVolPct = Math.round((audio.sfxVolume ?? 0.65) * 100);

  return `
    <div class="col" style="gap:12px">
      <div class="settings-section col">
        <div class="between">
          <div>
            <div class="small bold">Efeitos Sonoros</div>
            <div class="tiny muted">Amostras gratuitas (CC0) + efeitos próprios.</div>
          </div>
          <button type="button" class="btn btn-xs ${audio.sfxEnabled !== false ? 'btn-cyan' : 'btn-ghost'}" data-action="sfx-toggle">${audio.sfxEnabled !== false ? 'Ativo' : 'Mudo'}</button>
        </div>
        <div class="between">
          <span class="tiny muted">Volume: <strong id="cfg-sfx-vol-lbl">${sfxVolPct}%</strong></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="sfx-test">▶ Testar</button>
        </div>
        <input type="range" class="range-input" min="10" max="100" value="${sfxVolPct}" data-action="sfx-volume" aria-label="Volume dos efeitos sonoros">
      </div>

      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Pacotes de Som</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="sfx-create">+ Sintetizar</button>
        </div>
        <div class="grid-2">
          ${allThemes.map(thm => {
            const active = (audio.soundThemeId || 'organic-cc0') === thm.id;
            const isCustom = !BUILTIN_SOUND_THEMES.some(b => b.id === thm.id);
            return `
              <div class="theme-swatch-card ${active ? 'active' : ''}">
                <button type="button" class="col flex-1 theme-swatch-btn" style="align-items:flex-start;gap:2px" data-action="sfx-select" data-sid="${esc(thm.id)}">
                  <span class="tiny bold ${active ? 'primary' : ''}">${esc(thm.name)}</span>
                  <span class="tiny dim">${esc(thm.desc || '')}</span>
                </button>
                ${isCustom ? `<button type="button" class="btn btn-icon danger" data-action="sfx-del" data-sid="${esc(thm.id)}">✕</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- PERSONALIZAR CADA EVENTO COM ARQUIVO PRÓPRIO -->
      <div class="settings-section col">
        <div>
          <div class="small bold">Seus Próprios Efeitos (por Evento)</div>
          <div class="tiny muted">Envie qualquer MP3, WAV ou OGG curto para substituir o som de cada ação.</div>
        </div>
        <div class="list-stack">
          ${SFX_EVENTS.map(ev => {
            const customName = getCustomEventName(ev.id);
            return `
              <div class="card between" style="padding:8px 10px">
                <div style="min-width:0">
                  <div class="tiny bold">${esc(ev.label)}</div>
                  <div class="tiny ${customName ? 'primary' : 'dim'}">${customName ? `♪ ${esc(customName)}` : esc(ev.desc)}</div>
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

      <div class="settings-section between">
        <div>
          <div class="small bold">Músicas, Rádios Gratuitas & MP3</div>
          <div class="tiny muted">Rádios sem anúncios, ambientes offline ou suas faixas.</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="open-music-modal">Player ▶</button>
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
          <div>
            <div class="small bold">Chave Gemini IA (Gratuita)</div>
            <div class="tiny muted">Ativa resumo de notícias com IA, gerador de dieta, roteiros e quebra de tarefas.</div>
          </div>
          <a class="btn btn-xs btn-cyan" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Pegar chave grátis ↗</a>
        </div>
        <div class="row">
          <input class="input flex-1" type="password" id="f-gemini" value="${esc(state.geminiApiKey || '')}" placeholder="Cole sua chave AIza...">
          <button type="button" class="btn btn-xs btn-primary" data-action="drive-save-gemini">Salvar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-test-gemini">Testar</button>
        </div>
      </div>

      <div class="card col">
        <div class="small bold">Backup Rápido (1 Clique — Sem Configurar Nada)</div>
        <div class="tiny muted">Salve ou leve seus dados para outro celular/PC instantaneamente.</div>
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
            <div class="small bold">Google Drive Automático (Opcional)</div>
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
        <div class="tiny muted">Por segurança do Google, apps abertos/self-hosted exigem um OAuth Client ID próprio uma única vez (ou use o Backup Rápido acima!).</div>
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

      <div class="card late-card between">
        <div class="small bold rose">Restaurar dados iniciais</div>
        <button type="button" class="btn btn-xs btn-rose" data-action="drive-reset">Resetar</button>
      </div>
    </div>
  `;
}

export function openDriveModal(render = lastRenderFn) {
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
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );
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

function exportBackupJson() {
  try {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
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
    openDriveModal(render);
  },
  'sfx-toggle': (_, render) => {
    state.audio = state.audio || {};
    state.audio.sfxEnabled = state.audio.sfxEnabled === false;
    saveState();
    if (state.audio.sfxEnabled) playSfx('check');
    openDriveModal(render);
  },
  'sfx-test': () => playSfx('complete'),
  'sfx-select': (el, render) => {
    state.audio = state.audio || {};
    state.audio.soundThemeId = el.dataset.sid;
    state.audio.sfxEnabled = el.dataset.sid !== 'mute';
    saveState();
    playSfx('check');
    openDriveModal(render);
  },
  'sfx-create': (_, render) => openCustomSoundThemeModal(() => openDriveModal(render)),
  'sfx-play-ev': (el) => playSfx(el.dataset.ev || 'check'),
  'sfx-reset-ev': async (el, render) => {
    await deleteCustomSfxFile(el.dataset.ev);
    playSfx(el.dataset.ev || 'click');
    toast('Som restaurado para o padrão.', '');
    openDriveModal(render);
  },
  'sfx-del': (el, render) => {
    state.audio.customSoundThemes = (state.audio.customSoundThemes || []).filter(t => t.id !== el.dataset.sid);
    if (state.audio.soundThemeId === el.dataset.sid) state.audio.soundThemeId = 'hollow-synth';
    saveState();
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
      const jsonStr = JSON.stringify(state, null, 2);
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
  'cfg-open-guide': (_, render) => { closeModal(); openGuideModal(render, false); },
  'cfg-redo-onboarding': (_, render) => { closeModal(); openGuideModal(render, true); },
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
  'touchfx-mode': (el, render) => {
    state.ui.touchFx = state.ui.touchFx || { mode: 'stars', color: 'accent', intensity: 'normal' };
    state.ui.touchFx.mode = el.dataset.mode || 'off';
    playSfx('click');
    applyTouchFxPreferences();
    burstTouchFxDemo();
    saveState();
    openDriveModal(render);
  },
  'touchfx-color': (el, render) => {
    state.ui.touchFx = state.ui.touchFx || { mode: 'stars', color: 'accent', intensity: 'normal' };
    state.ui.touchFx.color = el.dataset.color || 'accent';
    playSfx('click');
    applyTouchFxPreferences();
    burstTouchFxDemo();
    saveState();
    openDriveModal(render);
  },
  'touchfx-intensity': (el, render) => {
    state.ui.touchFx = state.ui.touchFx || { mode: 'stars', color: 'accent', intensity: 'normal' };
    state.ui.touchFx.intensity = el.dataset.val || 'normal';
    playSfx('click');
    applyTouchFxPreferences();
    burstTouchFxDemo();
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
    // Se ativar Glass com fundo sólido puro, aplica um preset para o efeito aparecer imediatamente
    if (surf === 'glass' && state.ui.wallpaper?.mode === 'solid') {
      state.ui.wallpaper.mode = 'preset';
      state.ui.wallpaper.preset = state.ui.wallpaper.preset || 'obsidian-mesh';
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
  'drive-reset': (_, render) => {
    confirmModal('Resetar HollowOS', 'Restaurar todos os dados iniciais?', () => {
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
    const pct = Number(el.value) || 65;
    state.audio = state.audio || {};
    state.audio.sfxVolume = Math.max(0.05, Math.min(1, pct / 100));
    saveState({ notify: false });
    const lbl = document.getElementById('cfg-sfx-vol-lbl');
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
    reader.onload = () => {
      try {
        const parsed = stripProtoPollution(JSON.parse(String(reader.result)));
        if (!parsed || typeof parsed !== 'object') throw new Error('inválido');
        replaceState(parsed);
        applyThemePreferences();
        saveState();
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
