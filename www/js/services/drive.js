import { state, saveState, replaceState, resetState, onStateSaved } from '../state.js';
import { esc, todayISO, fmtShortDate, nowHHMM, toast, safeCopy, dispatchAction, compressImageFileToDataUrl } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import {
  BUILTIN_THEMES,
  WALLPAPER_MODES,
  applyThemePreferences,
  openCustomThemeCreatorModal
} from './themes.js';
import { applyWallpaper } from './wallpaper.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  fireSystemNotification
} from './notifications.js';
import {
  BUILTIN_SOUND_THEMES,
  getAllSoundThemes,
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
            <div class="small bold">Foto de Perfil</div>
            <div class="row-wrap">
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                📷 Enviar do aparelho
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
          <button type="button" class="btn btn-sm btn-primary" data-action="cfg-save-profile">Salvar Perfil</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="cfg-redo-onboarding">Refazer Setup Inicial</button>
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
  const currentThemeId = state.ui.themeId || 'hollowns-aqua';
  const customThemes = state.ui.customThemes || [];
  const wp = state.ui.wallpaper || { mode: 'topo', seed: 42, levels: 12, opacity: 0.16, imageUrl: '', dim: 0.72 };
  const animationsOn = state.ui.animations !== false;

  return `
    <div class="col">
      <div class="card col">
        <div class="between">
          <div>
            <div class="small bold">Paleta & Tema</div>
            <div class="tiny muted">Paleta Hollowns.com, identidade oficial ou tema próprio.</div>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-action="theme-create">+ Criar Tema</button>
        </div>

        <div class="grid-2">
          ${[...BUILTIN_THEMES, ...customThemes].map(thm => {
            const active = currentThemeId === thm.id;
            const isCustom = !BUILTIN_THEMES.some(b => b.id === thm.id);
            return `
              <div class="card between" style="padding:8px 10px;border-color:${active ? 'var(--primary)' : 'var(--border)'}">
                <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:8px" data-action="theme-select" data-tid="${esc(thm.id)}">
                  <span style="width:16px;height:16px;border:1px solid ${esc(thm.border)};background:linear-gradient(135deg,${esc(thm.bg)} 55%,${esc(thm.primary)} 55%);display:inline-block;flex-shrink:0"></span>
                  <div>
                    <div class="tiny bold">${esc(thm.name)}</div>
                    <div class="tiny dim">${esc(thm.tagline || '')}</div>
                  </div>
                </button>
                ${isCustom ? `<button type="button" class="btn btn-icon danger" style="width:20px;height:20px" data-action="theme-del" data-tid="${esc(thm.id)}">✕</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card col">
        <div class="small bold">Fundo / Wallpaper</div>
        <div class="row-wrap">
          ${WALLPAPER_MODES.map(m => `
            <button type="button" class="btn btn-xs ${wp.mode === m.id ? 'btn-primary' : 'btn-ghost'}" data-action="wp-mode" data-mode="${m.id}">${m.label}</button>
          `).join('')}
        </div>

        ${wp.mode === 'topo' ? `
          <div class="row-wrap mt-1">
            <button type="button" class="btn btn-xs btn-cyan" data-action="wp-new-seed">↻ Gerar novo relevo</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="wp-opacity" data-val="0.09">Sutil</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="wp-opacity" data-val="0.16">Médio</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="wp-opacity" data-val="0.26">Marcante</button>
          </div>
        ` : ''}

        ${wp.mode === 'image' ? `
          <div class="col mt-1">
            <div class="row">
              <input class="input flex-1" id="wp-url-inp" value="${esc(wp.imageUrl || '')}" placeholder="Cole uma URL de imagem (https://...)">
              <button type="button" class="btn btn-xs btn-primary" data-action="wp-save-url">Aplicar</button>
            </div>
            <div class="between">
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                Enviar foto do aparelho
                <input type="file" accept="image/*" class="hidden" data-action="wp-upload">
              </label>
              <div class="row" style="gap:4px">
                <span class="tiny dim">Escurecer:</span>
                <button type="button" class="btn btn-xs btn-ghost" data-action="wp-dim" data-val="0.5">50%</button>
                <button type="button" class="btn btn-xs btn-ghost" data-action="wp-dim" data-val="0.72">72%</button>
                <button type="button" class="btn btn-xs btn-ghost" data-action="wp-dim" data-val="0.86">86%</button>
              </div>
            </div>
          </div>
        ` : ''}

        <div class="between mt-1" style="padding-top:8px;border-top:1px solid var(--border-soft)">
          <span class="small muted">Animações da interface</span>
          <button type="button" class="btn btn-xs ${animationsOn ? 'btn-cyan' : 'btn-ghost'}" data-action="theme-animations">${animationsOn ? 'Ativas' : 'Desativadas'}</button>
        </div>
      </div>

      <div class="card col">
        <div class="small bold">Fundo da Tela de Sessão (Modo Foco / Treino)</div>
        <div class="tiny muted">Escolha um visual imersivo sem distrações ou envie sua própria foto do aparelho.</div>
        <div class="row-wrap mt-1">
          ${[
            ['aurora', 'Aurora Escura'],
            ['theme', 'Tema Limpo'],
            ['topo', 'Relevo Sutil'],
            ['image', 'Foto Própria']
          ].map(([id, lbl]) => `
            <button type="button" class="btn btn-xs ${(state.ui.sessionBg?.mode || 'aurora') === id ? 'btn-primary' : 'btn-ghost'}" data-action="swp-mode" data-mode="${id}">${lbl}</button>
          `).join('')}
        </div>
        ${(state.ui.sessionBg?.mode || 'aurora') === 'image' ? `
          <div class="row-wrap mt-1">
            <label class="btn btn-xs btn-cyan" style="cursor:pointer">
              📷 Enviar foto do aparelho
              <input type="file" accept="image/*" class="hidden" data-action="session-wp-upload">
            </label>
            ${state.ui.sessionBg?.imageUrl ? `<span class="tiny primary">✓ Foto salva</span>` : `<span class="tiny dim">Nenhuma foto selecionada</span>`}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function renderSettingsSomTab() {
  const audio = state.audio || { sfxEnabled: true, sfxVolume: 0.65, soundThemeId: 'hollow-synth', customSoundThemes: [] };
  const allThemes = getAllSoundThemes();
  const sfxVolPct = Math.round((audio.sfxVolume ?? 0.65) * 100);

  return `
    <div class="col">
      <div class="card col">
        <div class="between">
          <div>
            <div class="small bold">Sons de Interface (Feedback Tátil)</div>
            <div class="tiny muted">Sons prazerosos ao marcar tarefas, beber água e concluir sessões.</div>
          </div>
          <button type="button" class="btn btn-xs ${audio.sfxEnabled !== false ? 'btn-cyan' : 'btn-ghost'}" data-action="sfx-toggle">${audio.sfxEnabled !== false ? 'Ativo' : 'Mudo'}</button>
        </div>
        <div class="between">
          <span class="tiny muted">Volume dos efeitos: <strong id="cfg-sfx-vol-lbl">${sfxVolPct}%</strong></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="sfx-test">Testar som</button>
        </div>
        <input type="range" min="10" max="100" value="${sfxVolPct}" data-action="sfx-volume" aria-label="Volume dos efeitos sonoros" style="width:100%;accent-color:var(--primary)">
      </div>

      <div class="card col">
        <div class="between">
          <div>
            <div class="small bold">Temas de Som</div>
            <div class="tiny muted">Escolha um pacote de timbres ou crie o seu personalizado.</div>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-action="sfx-create">+ Criar Tema de Som</button>
        </div>
        <div class="grid-2">
          ${allThemes.map(thm => {
            const active = (audio.soundThemeId || 'hollow-synth') === thm.id;
            const isCustom = !BUILTIN_SOUND_THEMES.some(b => b.id === thm.id);
            return `
              <div class="card between" style="padding:8px 10px;border-color:${active ? 'var(--primary)' : 'var(--border)'}">
                <button type="button" class="col flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:2px" data-action="sfx-select" data-sid="${esc(thm.id)}">
                  <div class="tiny bold ${active ? 'primary' : ''}">${esc(thm.name)}</div>
                  <div class="tiny dim">${esc(thm.desc || '')}</div>
                </button>
                ${isCustom ? `<button type="button" class="btn btn-icon danger" style="width:20px;height:20px" data-action="sfx-del" data-sid="${esc(thm.id)}">✕</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card between">
        <div>
          <div class="small bold">Música de Fundo, Lo-fi & Upload MP3</div>
          <div class="tiny muted">Ouça rádio Lo-fi/chuva offline, playlists ou suas próprias faixas.</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="open-music-modal">Abrir Player ▶</button>
      </div>
    </div>
  `;
}

function renderSettingsNotificacoesTab() {
  const perm = getNotificationPermission();
  const cfg = state.notifications || { enabled: false, medsEnabled: true, waterEveryHours: 2 };

  return `
    <div class="col">
      <div class="card col">
        <div class="between">
          <div>
            <div class="small bold">Notificações do Sistema</div>
            <div class="tiny muted">Permissão: <span class="mono ${perm === 'granted' ? 'primary' : 'amber'}">${esc(perm)}</span></div>
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs btn-primary" data-action="notif-enable">${cfg.enabled && perm === 'granted' ? 'Ativadas ✓' : 'Ativar'}</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="notif-test">Testar</button>
          </div>
        </div>

        <div class="between" style="padding-top:8px;border-top:1px solid var(--border-soft)">
          <span class="small">Lembrar medicação / suplementos (horário)</span>
          <button type="button" class="btn btn-xs ${cfg.medsEnabled ? 'btn-cyan' : 'btn-ghost'}" data-action="notif-toggle-meds">${cfg.medsEnabled ? 'ON' : 'OFF'}</button>
        </div>

        <div class="between">
          <span class="small">Lembrete de água</span>
          <div class="row" style="gap:4px">
            ${[[0, 'OFF'], [1, '1h'], [2, '2h'], [3, '3h']].map(([hrs, lbl]) => `
              <button type="button" class="btn btn-xs ${Number(cfg.waterEveryHours) === hrs ? 'btn-cyan' : 'btn-ghost'}" data-action="notif-water-hrs" data-hrs="${hrs}">${lbl}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="card col">
        <div class="small bold">Horários das Rotinas</div>
        <div class="tiny muted">Defina o horário para receber aviso de cada rotina.</div>
        ${state.routines.map(rt => `
          <div class="between" style="padding:4px 0;border-bottom:1px solid var(--border-soft)">
            <span class="small">${esc(rt.name)}</span>
            <input type="time" class="input" style="width:120px;padding:4px 8px" value="${esc(rt.reminderTime || '')}" data-action="notif-rt-time" data-rid="${esc(rt.id)}">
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
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-test-gemini">Testar IA</button>
        </div>
      </div>

      <div class="card col">
        <div class="small bold">Backup Rápido (1 Clique — Sem Configurar Nada)</div>
        <div class="tiny muted">Salve ou leve seus dados para outro celular/PC instantaneamente.</div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-primary" data-action="drive-export">↓ Baixar .json</button>
          <label class="btn btn-xs btn-cyan" style="cursor:pointer">↑ Restaurar .json<input type="file" accept=".json" class="hidden" data-action="drive-import"></label>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-share-backup">↗ Enviar / Salvar no Drive</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="drive-md">Copiar Resumo</button>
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
            : `<button type="button" class="btn btn-xs btn-primary" data-action="drive-connect">Entrar com Google</button>`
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
        ['sync', 'Sync & IA'],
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
  'theme-select': (el, render) => {
    state.ui.themeId = el.dataset.tid;
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-create': (_, render) => openCustomThemeCreatorModal(null, () => openDriveModal(render)),
  'theme-del': (el, render) => {
    state.ui.customThemes = (state.ui.customThemes || []).filter(t => t.id !== el.dataset.tid);
    if (state.ui.themeId === el.dataset.tid) state.ui.themeId = 'hollowns-aqua';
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
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.dim = Number(el.dataset.val) || 0.72;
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
    await requestNotificationPermission();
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
  return false;
}

export function handleDriveChange(act, el, render) {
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
