import { state, saveState, replaceState, resetState, onStateSaved } from '../state.js';
import { esc, todayISO, fmtShortDate, nowHHMM, toast, safeCopy, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import {
  BUILTIN_THEMES,
  TEXTURE_MODES,
  applyThemePreferences,
  openCustomThemeCreatorModal
} from './themes.js';

export { applyThemePreferences };

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const DRIVE_FILENAME = 'hollowos_v3_sync.json';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

/* -------------------- ESTADO DA SESSÃO GOOGLE DRIVE -------------------- */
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
  if (!clientId) {
    throw new Error('Configure seu Google OAuth Client ID antes de conectar.');
  }

  await loadGisScript();
  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google Identity Services indisponível neste navegador.');
  }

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
      error_callback: (err) => {
        reject(new Error(err?.message || 'Popup bloqueado ou cancelado.'));
      }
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
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Drive API (${res.status}): ${txt.slice(0, 120) || res.statusText}`);
  }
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
      const metadata = { name: DRIVE_FILENAME, parents: ['appDataFolder'] };
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      form.append('file', new Blob([payload], { type: 'application/json' }));

      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form
      });
      if (!res.ok) throw new Error(`Erro ao criar arquivo no Drive (${res.status}).`);
      const created = await res.json();
      driveSession.fileId = created.id;
    } else {
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: payload
      });
      if (!res.ok) throw new Error(`Erro ao atualizar arquivo no Drive (${res.status}).`);
    }

    state.driveLastSync = `${fmtShortDate(todayISO())} ${nowHHMM()}`;
    driveSession.statusText = `Sincronizado (${state.driveLastSync})`;
    saveState({ notify: false });
    if (!silent) toast('Backup enviado para o Google Drive!', 'emerald');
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
      toast('Nenhum backup encontrado no Google Drive ainda.', 'amber');
      return false;
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`Erro ao baixar do Drive (${res.status}).`);

    const remoteData = await res.json();
    if (!remoteData || typeof remoteData !== 'object') {
      throw new Error('Arquivo remoto inválido.');
    }

    // Preserva Client ID / API key local caso o remoto esteja vazio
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
    toast(err.message || 'Falha na sincronização com Drive.', 'rose');
    return false;
  } finally {
    driveSession.syncing = false;
    updateTopSyncIndicator();
  }
}

function disconnectDrive() {
  if (driveSession.accessToken && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(driveSession.accessToken, () => {});
    } catch (err) {}
  }
  driveSession.accessToken = '';
  driveSession.expiresAt = 0;
  driveSession.fileId = null;
  driveSession.statusText = 'Desconectado';
  updateTopSyncIndicator();
  toast('Google Drive desconectado.', 'amber');
}

/* Auto-sync com debounce quando conectado */
onStateSaved(() => {
  if (!state.driveAutoSync || !hasValidToken() || driveSession.syncing) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    pushStateToDrive({ silent: true, interactive: false });
  }, 2500);
});

/* -------------------- MODAL & CONFIGURAÇÕES -------------------- */
export function openDriveModal(render = lastRenderFn) {
  lastRenderFn = render;
  const currentThemeId = state.ui.themeId || 'topo-aqua';
  const currentTexture = state.ui.texture || 'topo-grain';
  const customThemes = state.ui.customThemes || [];
  const animationsOn = state.ui.animations !== false;
  const connected = hasValidToken();
  const originHint = window.location.origin && window.location.origin !== 'null'
    ? window.location.origin
    : 'https://seu-dominio.com';

  openModal(
    'Configurações & Sincronização',
    `
      <div class="col">
        <!-- GOOGLE DRIVE REAL -->
        <div class="card col">
          <div class="between">
            <div>
              <div class="small bold">Google Drive (Sync Real)</div>
              <div class="tiny muted">
                Status: <span class="${connected ? 'primary' : 'muted'} mono">${esc(connected ? driveSession.statusText : 'Desconectado')}</span>
                ${state.driveLastSync ? ` · Último sync: <span class="mono">${esc(state.driveLastSync)}</span>` : ''}
              </div>
            </div>
            ${connected
              ? `<button type="button" class="btn btn-xs btn-ghost" data-action="drive-disconnect">Sair</button>`
              : `<button type="button" class="btn btn-sm btn-primary" data-action="drive-connect">Conectar Google</button>`
            }
          </div>

          <div class="field mb-0">
            <label class="label">Google OAuth Client ID (Web)</label>
            <div class="row">
              <input class="input flex-1" id="f-cid" value="${esc(state.driveClientId || '')}" placeholder="xxxxxxxx.apps.googleusercontent.com">
              <button type="button" class="btn btn-sm btn-ghost" data-action="drive-save-cid">Salvar</button>
            </div>
          </div>

          <div class="row-wrap">
            <button type="button" class="btn btn-xs btn-cyan" data-action="drive-sync-smart">⇄ Sincronizar agora</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="drive-push">↑ Enviar p/ Drive</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="drive-pull">↓ Baixar do Drive</button>
            <button type="button" class="btn btn-xs ${state.driveAutoSync ? 'btn-cyan' : 'btn-ghost'}" data-action="drive-toggle-autosync">
              Auto-sync: ${state.driveAutoSync ? 'ON' : 'OFF'}
            </button>
          </div>

          <details class="tiny muted">
            <summary style="cursor:pointer">Como configurar o Client ID (1 minuto)</summary>
            <ol style="padding-left:16px;margin-top:6px;line-height:1.6">
              <li>Acesse <strong>console.cloud.google.com</strong> e ative a <strong>Google Drive API</strong>.</li>
              <li>Em <em>Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web</em>.</li>
              <li>Adicione <code>${esc(originHint)}</code> em <strong>Origens JavaScript autorizadas</strong>.</li>
              <li>Cole o Client ID acima e clique em <strong>Conectar Google</strong>. O arquivo fica privado na pasta <code>appDataFolder</code>.</li>
            </ol>
          </details>
        </div>

        <!-- PERFIL & IA -->
        <div class="card col">
          <div class="small bold">Inteligência Artificial & Perfil</div>
          <div class="field mb-0">
            <label class="label">Sua cidade (clima, notícias locais e recomendação de lugares)</label>
            <div class="row">
              <input class="input flex-1" id="f-city" value="${esc(state.userCity || '')}" placeholder="Ex: São Paulo, SP">
              <button type="button" class="btn btn-sm btn-ghost" data-action="drive-save-city">Salvar</button>
            </div>
          </div>
          <div class="field mb-0">
            <label class="label">Chave API Gemini (opcional — OCR, Notícias, Lugares e Quebra de Tarefas)</label>
            <div class="row">
              <input class="input flex-1" type="password" id="f-gemini" value="${esc(state.geminiApiKey || '')}" placeholder="AIza...">
              <button type="button" class="btn btn-sm btn-ghost" data-action="drive-save-gemini">Salvar</button>
            </div>
            <div class="tiny dim mt-1">Salva apenas localmente neste aparelho. Sem chave, os botões de IA abrem o Gemini Web com o prompt pronto.</div>
          </div>
        </div>

        <!-- APARÊNCIA & TEMAS EDITORIAL / CRIADOR -->
        <div class="card col">
          <div class="between">
            <div>
              <div class="small bold">Temas & Identidade Visual</div>
              <div class="tiny muted">Editorial indie, topografia, grunge ou crie seu próprio tema.</div>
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
                    <span style="width:18px;height:18px;border:1px solid ${esc(thm.border)};background:linear-gradient(135deg,${esc(thm.bg)} 55%,${esc(thm.primary)} 55%);display:inline-block;flex-shrink:0"></span>
                    <div>
                      <div class="tiny bold">${esc(thm.name)}</div>
                      <div class="tiny dim">${esc(thm.tagline || '')}</div>
                    </div>
                  </button>
                  ${isCustom ? `<button type="button" class="btn btn-icon danger" style="width:20px;height:20px" data-action="theme-del" data-tid="${esc(thm.id)}" aria-label="Excluir tema">✕</button>` : ''}
                </div>
              `;
            }).join('')}
          </div>

          <div class="label mb-0 mt-1">Textura de Fundo</div>
          <div class="row-wrap">
            ${TEXTURE_MODES.map(tx => `
              <button type="button" class="btn btn-xs ${currentTexture === tx.id ? 'btn-cyan' : 'btn-ghost'}" data-action="theme-texture" data-tx="${tx.id}">${tx.label}</button>
            `).join('')}
          </div>

          <div class="between mt-1">
            <span class="small muted">Animações suaves</span>
            <button
              type="button"
              class="btn btn-xs ${animationsOn ? 'btn-cyan' : 'btn-ghost'}"
              data-action="theme-animations"
            >${animationsOn ? 'Ativas' : 'Desativadas'}</button>
          </div>
        </div>

        <!-- BACKUP LOCAL -->
        <div class="grid-2">
          <div class="card between">
            <div>
              <div class="small bold">Exportar .json</div>
              <div class="tiny muted">Backup offline</div>
            </div>
            <button type="button" class="btn btn-sm btn-cyan" data-action="drive-export">Baixar</button>
          </div>

          <div class="card between">
            <div>
              <div class="small bold">Importar .json</div>
              <div class="tiny muted">Restaurar arquivo</div>
            </div>
            <label class="btn btn-sm btn-ghost" style="cursor:pointer">
              Importar
              <input type="file" accept=".json" class="hidden" data-action="drive-import">
            </label>
          </div>
        </div>

        <div class="card between">
          <div>
            <div class="small bold">Resumo do dia (Markdown)</div>
            <div class="tiny muted">Copia texto limpo para Docs, Obsidian ou Notion.</div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-action="drive-md">Copiar</button>
        </div>

        <div class="card late-card between">
          <div class="small bold rose">Restaurar dados iniciais</div>
          <button type="button" class="btn btn-xs btn-rose" data-action="drive-reset">Resetar</button>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );
}

export function buildMarkdownSummary() {
  const today = todayISO();
  const completedRoutines = state.routines
    .filter(routine => routine.completedDate === today)
    .map(routine => routine.name)
    .join(', ');

  const lines = [
    `# HollowOS — Resumo (${fmtShortDate(today)})`,
    `- **Água:** ${(state.tracker.waterBlocks * 0.5).toFixed(1)}L`,
    `- **Rotinas concluídas:** ${completedRoutines || 'Nenhuma ainda'}`,
    `- **Treino hoje:** ${state.tracker.workoutDoneDate === today ? 'Concluído' : 'Pendente'}`,
    '',
    '## Refeições de hoje',
    ...state.diet.meals.map(meal => `- [${meal.done ? 'x' : ' '}] ${meal.name} (${meal.time})`),
    '',
    '## Inbox',
    ...state.inbox.map(item => `- [${item.done ? 'x' : ' '}] [${item.tag}] ${item.text}`)
  ];

  return lines.join('\n');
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
  'open-drive-modal': (_, render) => openDriveModal(render),
  'theme-select': (el, render) => {
    state.ui.themeId = el.dataset.tid;
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-texture': (el, render) => {
    state.ui.texture = el.dataset.tx;
    applyThemePreferences();
    saveState();
    openDriveModal(render);
  },
  'theme-create': (_, render) => {
    openCustomThemeCreatorModal(null, () => openDriveModal(render));
  },
  'theme-del': (el, render) => {
    state.ui.customThemes = (state.ui.customThemes || []).filter(t => t.id !== el.dataset.tid);
    if (state.ui.themeId === el.dataset.tid) state.ui.themeId = 'topo-aqua';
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
  'drive-export': () => exportBackupJson(),
  'drive-md': () => safeCopy(buildMarkdownSummary()),
  'drive-save-gemini': () => {
    state.geminiApiKey = document.getElementById('f-gemini').value.trim();
    saveState();
    toast('Chave Gemini salva localmente!', 'emerald');
  },
  'drive-save-city': (_, render) => {
    state.userCity = document.getElementById('f-city').value.trim();
    saveState();
    render();
    toast('Cidade salva!', 'emerald');
  },
  'drive-save-cid': () => {
    state.driveClientId = document.getElementById('f-cid').value.trim();
    saveState();
    toast('Client ID salvo!', 'emerald');
  },
  'drive-connect': async (_, render) => {
    const cidInput = document.getElementById('f-cid');
    if (cidInput && cidInput.value.trim()) {
      state.driveClientId = cidInput.value.trim();
      saveState({ notify: false });
    }
    try {
      await requestDriveToken('consent');
      toast('Google Drive conectado!', 'emerald');
      openDriveModal(render);
    } catch (err) {
      toast(err.message || 'Não foi possível conectar.', 'rose');
    }
  },
  'drive-disconnect': (_, render) => {
    disconnectDrive();
    openDriveModal(render);
  },
  'drive-sync-smart': async (_, render) => {
    await smartSyncDrive(render);
    openDriveModal(render);
  },
  'drive-push': async (_, render) => {
    await pushStateToDrive({ silent: false, interactive: true });
    openDriveModal(render);
  },
  'drive-pull': async (_, render) => {
    await pullStateFromDrive(render);
    openDriveModal(render);
  },
  'drive-toggle-autosync': (_, render) => {
    state.driveAutoSync = !state.driveAutoSync;
    saveState({ notify: false });
    openDriveModal(render);
    toast(state.driveAutoSync ? 'Auto-sync ativado!' : 'Auto-sync desativado.', 'emerald');
  },
  'drive-reset': (_, render) => {
    confirmModal('Resetar HollowOS', 'Restaurar todos os dados iniciais de exemplo?', () => {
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

export function handleDriveChange(act, el, render) {
  if (act !== 'drive-import' || !el.files?.[0]) return false;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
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
