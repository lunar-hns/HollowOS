/**
 * Tela de Configurações (Perfil, Aparência, Som, Alertas, Sync, Sobre) e suas ações.
 * A lógica de sincronização com o Google Drive fica em drive.js.
 */
import { getErrorLog, clearErrorLog, formatErrorLog, logError } from './logger.js';
import {
  state,
  saveState,
  resetState,
  checkRollover,
  applyBackupData,
  buildExportPayload,
  serializeState,
  whenMediaReady
} from '../state.js';
import { APP_VERSION } from '../version.js';
import { ICON_PACKS, HOME_ICON_SLOTS, ICON_COLOR_SWATCHES, normalizeTonePack, resolveTonePalette, resolveHomeIconColor } from './iconThemes.js';
import { widgetSupported, widgetEnabled, widgetCount, canPinWidget, requestPinWidget, refreshRoutineWidget } from './routineWidget.js';
import { validateBackup, compareWithCurrent, backupDate } from './backupPreview.js';
import {
  trySaveSnapshot,
  listSnapshots,
  getSnapshot,
  deleteSnapshot,
  buildBackupFile,
  takeAttachments,
  restoreAttachments,
  saveFile,
  SNAPSHOT_REASON_LABELS
} from './localBackup.js';
import {
  esc,
  safeHref,
  todayISO,
  fmtShortDate,
  toast,
  toastUndo,
  safeCopy,
  NAV_GROUPS,
  getOrderedNavGroups,
  dispatchAction,
  compressImageFileToDataUrl,
  stripProtoPollution
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { VIDA_GROUPS } from '../modules/vidaShell.js';
import {
  WALLPAPER_MODES,
  GEOMETRY_MODES,
  SURFACE_MODES,
  getAllThemes,
  getActiveTheme,
  isDeviceDarkMode,
  applyThemePreferences,
  resolveThemeId,
  openCustomThemeCreatorModal
} from './themes.js';
import { applyWallpaper, WALLPAPER_PRESETS, wallpaperPreviewCss } from './wallpaper.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  fireSystemNotification,
  nativeRemindersActive,
  getExactAlarmStatus,
  reminderConfig,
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
import { audioManager, MUSIC_TRACKS, SFX_PROFILES } from './audioManager.js';
import { haptic, isNativeAndroid } from './permissions.js';
import { stopMusic } from './musicPlayer.js';
import { detectCurrentCity } from './weather.js';
import { icon } from '../icons.js';
import { isHidden } from './registry.js';
import {
  pushStateToDrive,
  pullStateFromDrive,
  smartSyncDrive,
  disconnectDrive,
  fmtSyncTs,
  isDriveConnected,
  getDriveStatusText,
  connectDrive,
  isDriveSyncing,
  deleteAllDriveData,
  setDriveRenderFn
} from './drive.js';
import { isGoogleLoginConfigured } from './googleAuth.js';
import { renderDonateCard, donateActions } from './donate.js';
import {
  APP_ICONS,
  getAppIconById,
  renderAppIconPreview,
  applyAppIcon,
  isNativeAppIconSupported
} from './appIcons.js';
import {
  getUpdaterState,
  onUpdaterChange,
  checkForUpdate,
  startUpdate,
  cancelUpdate
} from './updater.js';
import {
  AI_PROVIDERS,
  getActiveAiConfig,
  hasAiConfigured,
  testAiConnection
} from './aiClient.js';

let showAiKey = false;
let aiTestStatus = '';

export { applyThemePreferences };

const CONTACT_EMAIL = 'Luans.almeida@outlook.com';
const SITE_URL = 'https://hollowns.com';
const GITHUB_URL = 'https://github.com/lunar-hns/HollowOS';

let lastRenderFn = () => {};
let remRoutinesOpen = false; // a tela é redesenhada a cada toque: guarda se os horários estavam abertos
const cfgOpen = new Set(); // blocos abertos (data-cfg-open)

/** A pessoa mudou a ordem das abas de baixo? */
const navReordered = () => getOrderedNavGroups(state.ui.navGroupOrder).some((g, i) => g.id !== NAV_GROUPS[i].id);

const switchBtn = (action, on, extra = '') => `<button type="button" class="btn btn-xs ${on ? 'btn-cyan' : 'btn-ghost'}" data-action="${action}" aria-pressed="${on}" ${extra}>${on ? 'Ligado' : 'Desligado'}</button>`;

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
            <div class="small bold">Foto</div>
            <div class="row-wrap">
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                Escolher
                <input type="file" accept="image/*" class="hidden" data-action="prof-avatar-upload">
              </label>
              ${p.avatarUrl ? `<button type="button" class="btn btn-xs btn-ghost" data-action="prof-avatar-clear">Remover</button>` : ''}
            </div>
          </div>
        </div>

        <div class="field mb-0 mt-2">
          <label class="label" for="cfg-prof-name">Nome ou apelido</label>
          <input class="input" id="cfg-prof-name" value="${esc(p.name || '')}" placeholder="Como quer ser chamado" maxlength="40" data-action="cfg-profile">
        </div>
        <div class="field mb-0">
          <label class="label" for="cfg-city">Cidade (clima e feriados)</label>
          <div class="row" style="gap:5px">
            <input class="input flex-1" id="cfg-city" value="${esc(state.userCity || '')}" placeholder="Ex: São Paulo, SP" data-action="cfg-profile">
            <button type="button" class="btn btn-icon" data-action="cfg-detect-city" aria-label="Detectar pelo GPS">${icon('mapPin', 14)}</button>
          </div>
        </div>
      </div>

      <div class="card col">
        <div class="between">
          <div>
            <div class="small bold">Cronômetro automático</div>
            <div class="tiny muted">O tempo já começa a contar em cada passo</div>
          </div>
          ${switchBtn('cfg-toggle-autotimer', !!state.ui.autoTimer, 'aria-label="Cronômetro automático"')}
        </div>
        ${navReordered() ? `
          <div class="between">
            <div class="small bold">Ordem das abas</div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="cfg-reset-nav">Restaurar</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function fmtUpdateMb(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '';
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function renderUpdaterCardInner(u) {
  const versionLabel = `v${esc(u.currentVersion || APP_VERSION)}`;
  let badgeHtml = `<span class="tiny mono muted">${versionLabel}</span>`;
  let statusHtml = '<div class="tiny muted">Verifique se há uma nova versão no GitHub Releases.</div>';

  if (u.status === 'checking') {
    badgeHtml = '<span class="badge">Verificando…</span>';
    statusHtml = '<div class="tiny muted">Consultando GitHub Releases…</div>';
  } else if (u.status === 'downloading') {
    const pct = Math.max(0, Math.min(100, Math.round(Number(u.progress?.percent) || 0)));
    const rec = fmtUpdateMb(u.progress?.received);
    const tot = fmtUpdateMb(u.progress?.total);
    const sizeText = rec && tot ? ` · ${rec} / ${tot}` : (rec ? ` · ${rec}` : '');
    badgeHtml = `<span class="badge badge-cyan">${pct}%</span>`;
    statusHtml = `
      <div class="col" style="gap:6px">
        <div class="tiny muted">Baixando v${esc(u.latestVersion || '')}${esc(sizeText)}</div>
        <div style="height:6px;border-radius:999px;background:var(--border-subtle);overflow:hidden" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div style="height:100%;width:${pct}%;background:var(--primary);transition:width 150ms linear"></div>
        </div>
      </div>
    `;
  } else if (u.status === 'permission-required') {
    badgeHtml = '<span class="badge badge-amber">Permissão</span>';
    statusHtml = `<div class="tiny amber">${esc(u.error || 'Download pronto. Libere "Instalar apps desconhecidos" para concluir a atualização.')}</div>`;
  } else if (u.status === 'installing') {
    badgeHtml = '<span class="badge badge-emerald">Instalando</span>';
    statusHtml = '<div class="tiny muted">Abrindo o instalador do Android…</div>';
  } else if (u.status === 'available') {
    badgeHtml = `<span class="badge badge-emerald">v${esc(u.latestVersion || '')}</span>`;
    statusHtml = `
      <div class="col" style="gap:4px">
        <div class="tiny">Nova versão <strong>v${esc(u.latestVersion || '')}</strong> disponível (atual: ${versionLabel}).</div>
        ${u.releaseNotes ? `<div class="tiny muted" style="white-space:pre-line">${esc(u.releaseNotes)}</div>` : ''}
      </div>
    `;
  } else if (u.status === 'up-to-date') {
    badgeHtml = '<span class="badge badge-emerald">Atualizado</span>';
    statusHtml = `<div class="tiny muted">Você já está na versão mais recente (${versionLabel}).</div>`;
  } else if (u.status === 'offline') {
    badgeHtml = '<span class="badge badge-amber">Offline</span>';
    statusHtml = `<div class="tiny amber">${esc(u.error || 'Sem conexão com a internet.')}</div>`;
  } else if (u.status === 'rate-limited') {
    badgeHtml = '<span class="badge badge-amber">Aguarde</span>';
    statusHtml = `<div class="tiny amber">${esc(u.error || 'Limite temporário do GitHub atingido. Tente mais tarde.')}</div>`;
  } else if (u.status === 'error') {
    badgeHtml = '<span class="badge badge-amber">Erro</span>';
    statusHtml = `<div class="tiny amber">${esc(u.error || 'Não foi possível verificar atualizações.')}</div>`;
  }

  const releaseHref = safeHref(u.releaseUrl) || `${GITHUB_URL}/releases`;
  let actionsHtml;
  if (u.status === 'downloading') {
    actionsHtml = `
      <button type="button" class="btn btn-xs btn-ghost" data-action="updater-cancel">Cancelar</button>
    `;
  } else if (u.status === 'permission-required') {
    actionsHtml = `
      <button type="button" class="btn btn-xs btn-primary" data-action="updater-install">${icon('download', 13)} Permitir e instalar</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="updater-check">Verificar</button>
    `;
  } else if (u.status === 'available' || (u.status === 'error' && u.hasUpdate)) {
    const canAutoInstall = u.platform === 'android' && u.canSelfUpdate && !u.isPlayStore && Boolean(u.apkAsset?.url);
    const installLbl = canAutoInstall ? `Atualizar para v${esc(u.latestVersion || '')}` : `Baixar v${esc(u.latestVersion || '')}`;
    actionsHtml = `
      <button type="button" class="btn btn-xs btn-primary" data-action="updater-install">${icon('download', 13)} ${installLbl}</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="updater-check">Verificar</button>
      <a class="btn btn-xs btn-ghost" href="${esc(releaseHref)}" target="_blank" rel="noopener noreferrer">${icon('external', 12)} Release</a>
    `;
  } else {
    actionsHtml = `
      <button type="button" class="btn btn-xs btn-cyan" data-action="updater-check" ${u.status === 'checking' ? 'disabled' : ''}>${icon('refresh', 13)} ${u.status === 'checking' ? 'Verificando…' : 'Verificar agora'}</button>
    `;
  }

  return `
    <div class="between" style="gap:8px">
      <div class="small bold">Atualizações</div>
      ${badgeHtml}
    </div>
    ${statusHtml}
    <div class="row-wrap" style="gap:6px">${actionsHtml}</div>
  `;
}

function renderUpdaterCard() {
  return `<div class="card col" id="updater-card" style="gap:8px">${renderUpdaterCardInner(getUpdaterState())}</div>`;
}

onUpdaterChange((u) => {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const card = document.getElementById('updater-card');
  if (card) card.innerHTML = renderUpdaterCardInner(u);
});

function renderSettingsSobreTab() {
  return `
    <div class="col">
      <div class="card col" style="border-color:var(--primary-line);background:var(--primary-soft)">
        <div class="between">
          <span class="badge badge-cyan">HOLLOWOS v${esc(APP_VERSION)}</span>
          <span class="tiny mono muted">Funciona sem internet</span>
        </div>
        <p class="small">Gratuito, sem conta, sem anúncios e sem rastreamento. Seus dados ficam no aparelho ou no seu Google Drive.</p>
      </div>

      ${renderUpdaterCard()}

      <div class="card col">
        <div class="small bold">Achou um erro ou tem uma ideia?</div>
        <div class="row-wrap" style="gap:6px">
          <a class="btn btn-sm btn-cyan" href="mailto:${CONTACT_EMAIL}?subject=HollowOS%20-%20Feedback%20ou%20Bug">${icon('mail', 14)} Enviar e-mail</a>
          <button type="button" class="btn btn-sm btn-ghost" data-action="contact-copy-email">Copiar endereço</button>
        </div>
      </div>

      <div class="card col">
        <div class="row-wrap" style="gap:6px">
          <a class="btn btn-sm btn-ghost" href="${SITE_URL}" target="_blank" rel="noopener noreferrer">${icon('globe', 14)} hollowns.com</a>
          <a class="btn btn-sm btn-ghost" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">${icon('code', 14)} Código aberto</a>
          <a class="btn btn-sm btn-ghost" href="${GITHUB_URL}/releases" target="_blank" rel="noopener noreferrer">Versões</a>
          <button type="button" class="btn btn-sm btn-ghost" data-action="open-privacy">${icon('shield', 14)} Privacidade</button>
        </div>
      </div>

      ${renderDonateCard()}

      <details class="card">
        <summary class="tiny bold muted" style="cursor:pointer">Serviços gratuitos usados</summary>
        <div class="col mt-2 tiny muted" style="gap:4px">
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo: Clima ao vivo e previsão detalhada</a>
          <a href="https://brasilapi.com.br/" target="_blank" rel="noopener noreferrer">BrasilAPI & Wikipedia: Feriados e Hoje na História</a>
          <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener noreferrer">OpenStreetMap / Nominatim: Busca real de lugares</a>
          <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer">ExerciseDB & Free Exercise DB: GIFs de exercícios</a>
          <a href="https://anilist.co/" target="_blank" rel="noopener noreferrer">AniList / OpenLibrary / TVMaze / iTunes: Capas reais</a>
          <a href="https://capacitorjs.com/" target="_blank" rel="noopener noreferrer">Capacitor 8: Empacotamento PWA + Android APK</a>
        </div>
      </details>

      ${renderErrorLogCard()}
    </div>
  `;
}

function renderErrorLogCard() {
  const log = getErrorLog();
  return `
    <details class="card">
      <summary class="tiny bold muted" style="cursor:pointer">Registro de erros (${log.length})</summary>
      <div class="col mt-2" style="gap:6px">
        <div class="tiny muted">Erros tratados pelo app, guardados só neste aparelho. Útil para relatar um problema.</div>
        ${log.length ? `
          <div class="col" style="gap:4px;max-height:240px;overflow:auto">
            ${log.slice(0, 30).map(e => `
              <div class="tiny mono" style="border-bottom:1px solid var(--border-subtle);padding-bottom:4px">
                <span class="muted">${esc(new Date(e.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</span>
                <span class="primary">${esc(e.ctx)}</span>${e.count > 1 ? ` <span class="amber">×${esc(e.count)}</span>` : ''}
                <div style="word-break:break-word">${esc(e.msg)}</div>
              </div>
            `).join('')}
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs btn-ghost" data-action="errlog-copy">Copiar</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="errlog-clear">Limpar</button>
          </div>
        ` : '<div class="tiny muted">Nenhum erro registrado.</div>'}
      </div>
    </details>
  `;
}

function renderSettingsAparenciaTab() {
  const themeMode = state.ui.themeMode || 'manual';
  const currentThemeId = getActiveTheme().id;
  const themeDarkId = resolveThemeId(state.ui.themeDarkId, 'dark-default');
  const themeLightId = resolveThemeId(state.ui.themeLightId, 'light-default');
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
  const noiseOn = glass.noise !== false;

  const geomPreviewRadii = { sharp: '0px', balanced: '5px', rounded: '12px' };

  /** Amostra: fundo do tema, um cartão e a cor de destaque. Um toque aplica. */
  const segRow = (label, action, key, options, current, extra = '') => `
    <div class="cfg-seg">
      <div class="between"><span class="small bold">${label}</span>${extra}</div>
      <div class="seg-control" style="grid-template-columns:repeat(${options.length},minmax(0,1fr))" role="group" aria-label="${label}">
        ${options.map(([id, html]) => `<button type="button" class="seg-option ${current === id ? 'active' : ''}" data-action="${action}" data-${key}="${id}" aria-pressed="${current === id}">${html}</button>`).join('')}
      </div>
    </div>`;

  const renderThemeCard = (thm, selectedId, actionName) => {
    const active = selectedId === thm.id;
    return `
      <button type="button" class="theme-tile ${active ? 'active' : ''}" data-action="${actionName}" data-tid="${esc(thm.id)}" aria-pressed="${active}">
        <span class="theme-tile-art" style="background:${esc(thm.bg)}" aria-hidden="true">
          <i style="background:${esc(thm.cardHi || thm.card)}"></i><i style="background:${esc(thm.primary)}"></i>
        </span>
        <span class="theme-tile-name">${esc(thm.name)}</span>
      </button>`;
  };

  /** Editar e apagar só aparecem para o tema criado pela pessoa, quando ele está escolhido. */
  const renderCustomTools = (id) => {
    const thm = (state.ui.customThemes || []).find(t => t.id === id);
    if (!thm) return '';
    return `
      <div class="between mt-2" style="gap:8px">
        <span class="small trunc-1">${esc(thm.name)}</span>
        <span class="row" style="gap:6px;flex-shrink:0">
          <button type="button" class="btn btn-sm btn-ghost" data-action="theme-del" data-tid="${esc(id)}">Apagar</button>
          <button type="button" class="btn btn-sm" data-action="theme-edit" data-tid="${esc(id)}">Editar</button>
        </span>
      </div>`;
  };

  const themeGrid = (label, list, selectedId, actionName) => `
    <div>
      <div class="label">${label}</div>
      <div class="theme-tiles">${list.map(t => renderThemeCard(t, selectedId, actionName)).join('')}</div>
      ${list.some(t => t.id === selectedId) ? renderCustomTools(selectedId) : ''}
    </div>`;

  return `
    <div class="col" style="gap:10px">
      <!-- TEMA + MODO AUTOMÁTICO (GRID COMPACTO 3 COLUNAS) -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Tema</div>
          <button type="button" class="btn btn-xs btn-primary" data-action="theme-create">+ Criar</button>
        </div>

        <div class="seg-control" role="radiogroup" aria-label="Modo do tema">
          <button type="button" class="seg-option ${themeMode === 'manual' ? 'active' : ''}" data-action="theme-mode" data-mode="manual">Fixo</button>
          <button type="button" class="seg-option ${themeMode === 'auto' ? 'active' : ''}" data-action="theme-mode" data-mode="auto">Auto (${deviceNow})</button>
        </div>

        <div class="col" style="gap:12px">
          ${themeGrid('Escuros', darkThemes, themeMode === 'auto' ? themeDarkId : currentThemeId, themeMode === 'auto' ? 'theme-select-dark' : 'theme-select')}
          ${themeGrid('Claros', lightThemes, themeMode === 'auto' ? themeLightId : currentThemeId, themeMode === 'auto' ? 'theme-select-light' : 'theme-select')}
        </div>
      </div>

      <!-- CORES, CANTOS E SUPERFÍCIE -->
      <div class="settings-section col">
        ${segRow('Navegação', 'ui-nav-mode', 'mode', [['hub', 'Minimalista'], ['tabs', 'Clássico']], state.ui.navMode === 'tabs' ? 'tabs' : 'hub')}
        <div class="col" style="gap:8px">
          <div class="between" style="gap:8px;flex-wrap:wrap">
            <span class="tiny muted bold" style="text-transform:uppercase;letter-spacing:.06em">Cores dos ícones</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="open-icon-colors">${Object.keys(state.ui.iconColors || {}).length ? `${Object.keys(state.ui.iconColors).length} personalizado(s)` : 'Personalizar cada ícone'}</button>
          </div>
          <div class="tone-pack-grid" role="radiogroup" aria-label="Pack de cores dos ícones">
            ${ICON_PACKS.map((p) => {
              const activePack = normalizeTonePack(state.ui.tones);
              const t = getActiveTheme();
              const pal = resolveTonePalette(p.id, t.primary, t.mode === 'light', t.card || t.panel);
              const dots = ['teal', 'emerald', 'rose', 'pink'].map((k) => `<i style="background:${pal[k]}"></i>`).join('');
              return `
                <button type="button" class="tone-pack-card ${activePack === p.id ? 'active' : ''}" data-action="ui-tones" data-id="${p.id}" role="radio" aria-checked="${activePack === p.id}">
                  <span class="tone-pack-dots" aria-hidden="true">${dots}</span>
                  <span class="small bold">${p.label}</span>
                  <span class="tiny muted trunc-1">${p.desc}</span>
                </button>`;
            }).join('')}
          </div>
        </div>
        ${segRow('Cantos', 'ui-geometry', 'geom', GEOMETRY_MODES.map(g => [g.id, `<span class="geom-preview" style="border-radius:${geomPreviewRadii[g.id]}" aria-hidden="true"></span>${g.label}`]), geometry)}
        ${segRow('Superfície', 'ui-surface', 'surface', SURFACE_MODES.map(m => [m.id, m.label]), surface)}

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
              <button type="button" class="btn btn-xs ${noiseOn ? 'btn-cyan' : 'btn-ghost'}" data-action="glass-noise" aria-pressed="${noiseOn}">${noiseOn ? 'Ligado' : 'Desligado'}</button>
            </div>
          </div>
        ` : ''}
      </div>

      <!-- FUNDO / WALLPAPER: ABRE EM PÁGINA SEPARADA COM CRIADOR PERSONALIZÁVEL -->
      <div class="settings-section">
        <button type="button" class="wp-entry-card" data-action="open-wallpaper-studio">
          <span class="wp-entry-thumb" style="background:${wallpaperPreviewCss(wp)}" aria-hidden="true"></span>
          <span class="col flex-1" style="gap:2px;min-width:0;text-align:left">
            <span class="small bold">Fundo do app</span>
            <span class="tiny muted trunc-1">${esc(WALLPAPER_MODES.find(m => m.id === wp.mode)?.label || 'Personalizado')} · Abrir criador de fundo</span>
          </span>
          <span class="btn btn-xs btn-primary">Abrir</span>
        </button>
      </div>

      <!-- PERSONALIZADOR DE ÍCONE DO APP -->
      <div class="settings-section">
        ${(() => {
          const curIc = getAppIconById(state.ui.appIcon);
          return `
            <button type="button" class="wp-entry-card" data-action="open-app-icon-modal">
              ${renderAppIconPreview(curIc.id, 44)}
              <span class="col flex-1" style="gap:2px;min-width:0;text-align:left">
                <span class="small bold">Ícone do app</span>
                <span class="tiny muted trunc-1">${esc(curIc.label)} · ${esc(curIc.sub)}</span>
              </span>
              <span class="btn btn-xs btn-primary">Trocar</span>
            </button>`;
        })()}
      </div>

      <div class="settings-section between">
        <div>
          <div class="small bold">Seções visíveis</div>
          <div class="tiny muted">${(state.ui.hiddenMods || []).length ? `${state.ui.hiddenMods.length} escondida${state.ui.hiddenMods.length > 1 ? 's' : ''}` : 'Todas ativas na tela Hoje'}</div>
        </div>
        <button type="button" class="btn btn-xs" data-action="cfg-sections-modal">Escolher</button>
      </div>

      <div class="settings-section between">
        <div>
          <div class="small bold">Check-ins na tela inicial</div>
          <div class="tiny muted">Energia, humor, peso e revisão semanal</div>
        </div>
        ${switchBtn('ui-checkins-toggle', !state.ui.hideCheckins, 'aria-label="Check-ins na tela inicial"')}
      </div>

      <div class="settings-section between">
        <span class="small bold">Animações</span>
        ${switchBtn('theme-animations', animationsOn, 'aria-label="Animações"')}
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
          <div class="small bold">Efeitos sonoros</div>
          <button type="button" class="btn btn-xs ${sfxOn ? 'btn-cyan' : 'btn-ghost'}" data-action="sfx-toggle" aria-pressed="${sfxOn}">${sfxOn ? 'Ativo' : 'Mudo'}</button>
        </div>
        <div class="between">
          <span class="tiny muted">Volume dos efeitos: <strong id="cfg-sfx-vol-lbl">${sfxVolPct}%</strong></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="sfx-test">▶ Testar</button>
        </div>
        <input type="range" class="range-input" min="5" max="100" value="${sfxVolPct}" data-action="sfx-volume" aria-label="Volume dos efeitos sonoros">
        <div class="col" style="gap:6px;padding-top:4px">
          <span class="tiny muted">Timbre dos sons</span>
          <div class="seg-control" role="radiogroup" aria-label="Timbre dos sons">
            ${SFX_PROFILES.map((p) => `<button type="button" class="seg-option ${audioManager.getSfxProfile() === p.id ? 'active' : ''}" data-action="sfx-profile-set" data-id="${p.id}" aria-pressed="${audioManager.getSfxProfile() === p.id}">${esc(p.label)}</button>`).join('')}
          </div>
        </div>
        <div class="between" style="padding-top:8px;border-top:1px solid var(--border-subtle)">
          <span class="small bold">Vibração</span>
          ${switchBtn('cfg-haptics', state.ui.permissions?.haptics !== false, 'aria-label="Vibração"')}
        </div>
      </div>

      <!-- CONTROLE INDEPENDENTE: MÚSICA & AMBIENTE -->
      <div class="settings-section col">
        <div class="between">
          <div class="small bold">Música e ambiente</div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs ${musicOn ? 'btn-cyan' : 'btn-ghost'}" data-action="music-cfg-toggle" aria-pressed="${musicOn}">${musicOn ? 'Ativo' : 'Mudo'}</button>
            <button type="button" class="btn btn-xs btn-primary" data-action="open-music-modal">Tocar ▶</button>
          </div>
        </div>
        <div class="between">
          <span class="tiny muted">Volume da música: <strong id="cfg-music-vol-lbl">${musicVolPct}%</strong></span>
        </div>
        <input type="range" class="range-input" min="2" max="100" value="${musicVolPct}" data-action="music-cfg-volume" aria-label="Volume da música e ambiente">
        ${offlineMusicSupported() ? `
          <div class="between" style="padding-top:8px;border-top:1px solid var(--border-subtle);gap:8px">
            <span class="tiny muted" id="music-offline-status">Músicas no aparelho: verificando…</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="music-offline-download">↓ Baixar todas</button>
          </div>` : ''}
      </div>

      <!-- PERSONALIZAR CADA EVENTO COM ARQUIVO PRÓPRIO -->
      <details class="settings-section vida-details" data-cfg-open="sons" ${cfgOpen.has('sons') ? 'open' : ''}>
        <summary><span class="bold">Trocar o som de cada ação</span></summary>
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
      </details>
    </div>
  `;
}

function renderRoutineWidgetSection() {
  const on = widgetEnabled();
  const native = widgetSupported();
  const count = native ? widgetCount() : 0;
  let status = 'Disponível no app Android.';
  if (native) {
    status = count > 0
      ? `${count === 1 ? '1 widget' : `${count} widgets`} na tela inicial.`
      : 'Nenhum widget na tela inicial ainda.';
  }
  return `
      <div class="settings-section col">
        <div class="between">
          <div>
            <div class="small bold">Widget do cronômetro</div>
            <div class="tiny muted">Mostra o passo e o tempo da rotina na tela inicial enquanto ela está rolando, mesmo com o app fechado.</div>
          </div>
          <button type="button" class="btn btn-xs ${on ? 'btn-cyan' : 'btn-ghost'}" data-action="widget-toggle" aria-pressed="${on}">${on ? 'Ligado' : 'Desligado'}</button>
        </div>
        <div class="between" style="padding-top:6px;gap:8px">
          <span class="tiny muted">${esc(status)}</span>
          ${native && canPinWidget() ? `<button type="button" class="btn btn-xs btn-ghost" data-action="widget-pin">Adicionar à tela inicial</button>` : ''}
        </div>
        ${native && !canPinWidget() && count === 0 ? `<div class="tiny dim">Segure num espaço vazio da tela inicial › Widgets › HollowOS.</div>` : ''}
      </div>
  `;
}

/** Interruptores de lembrete com liga/desliga em state.notifications: campo → campo do horário. */
const REMINDER_TOGGLES = { routinesEnabled: '', medsEnabled: '', habitsEnabled: 'habitsTime', billsEnabled: 'billsTime', datesEnabled: 'datesTime', closeEnabled: 'closeTime' };

function renderReminderRow(cfg, key, label, sub, section = '') {
  const on = !!cfg[key];
  const timeKey = REMINDER_TOGGLES[key];
  const hint = section && isHidden(section) ? 'Seção escondida na Vida: sem aviso' : sub;
  return `
    <div class="rem-row">
      <span class="rem-text"><span class="small">${label}</span>${hint ? `<span class="tiny muted">${hint}</span>` : ''}</span>
      ${on && timeKey ? `<input type="time" class="input rem-time" value="${esc(cfg[timeKey])}" data-action="notif-time" data-key="${timeKey}" aria-label="Horário: ${label}">` : ''}
      <button type="button" class="btn btn-sm rem-switch ${on ? 'btn-cyan' : 'btn-ghost'}" data-action="notif-toggle" data-key="${key}" aria-pressed="${on}" aria-label="${label}">${on ? 'Ligado' : 'Desligado'}</button>
    </div>`;
}

function renderSettingsNotificacoesTab() {
  const perm = getNotificationPermission();
  const cfg = reminderConfig();
  const permLabel = perm === 'granted' ? 'Ativo' : (perm === 'denied' ? 'Bloqueado' : (perm === 'unsupported' ? 'Indisponível' : 'Pendente'));
  const active = cfg.enabled && perm === 'granted';
  const routines = state.routines || [];
  const timed = routines.filter(rt => rt.reminderTime).length;

  return `
    <div class="col" style="gap:10px">
      <div class="settings-section col">
        <div class="between" style="gap:8px">
          <div>
            <div class="small bold">Lembretes</div>
            <div class="tiny muted">Permissão: <span class="mono ${perm === 'granted' ? 'primary' : 'amber'}">${esc(permLabel)}</span></div>
          </div>
          <div class="row" style="gap:4px;flex-shrink:0">
            <button type="button" class="btn btn-sm btn-ghost" data-action="notif-test">Testar</button>
            <button type="button" class="btn btn-sm btn-primary" data-action="notif-enable">${active ? 'Ativas ✓' : 'Ativar'}</button>
          </div>
        </div>

        ${nativeRemindersActive() ? `
          <div class="tiny muted">
            Tocam mesmo com o app fechado, por até 7 dias sem abrir.
            ${getExactAlarmStatus() === 'denied' ? `
              <div class="between mt-1" style="gap:8px">
                <span class="amber">Horário exato desligado: o Android pode atrasar alguns minutos.</span>
                <button type="button" class="btn btn-xs btn-cyan" data-action="notif-exact-alarm">Permitir</button>
              </div>` : ''}
          </div>` : ''}

        <div class="rem-list">
          ${renderReminderRow(cfg, 'routinesEnabled', 'Rotinas', timed ? `${timed} com horário` : 'Nenhuma com horário')}
          ${cfg.routinesEnabled && routines.length ? `
            <details class="vida-details rem-routines" data-rem-routines ${remRoutinesOpen ? 'open' : ''}>
              <summary>Horários das rotinas</summary>
              ${routines.map(rt => `
                <div class="rem-row">
                  <span class="rem-text small trunc-1">${esc(rt.name)}</span>
                  <input type="time" class="input rem-time" value="${esc(rt.reminderTime || '')}" data-action="notif-rt-time" data-rid="${esc(rt.id)}" aria-label="Horário: ${esc(rt.name)}">
                </div>`).join('')}
            </details>` : ''}
          ${renderReminderRow(cfg, 'medsEnabled', 'Remédios', 'No horário de cada um', 'saude')}
          ${renderReminderRow(cfg, 'habitsEnabled', 'Hábitos', 'Só se faltar algum', 'bemestar')}
          ${renderReminderRow(cfg, 'billsEnabled', 'Contas a vencer', 'Véspera, 19:00, e no dia', 'dinheiro')}
          ${renderReminderRow(cfg, 'datesEnabled', 'Compromissos e datas', 'Véspera, 19:00, e no dia')}
          <div class="rem-row">
            <span class="rem-text small">Água</span>
            <div class="row" style="gap:4px" role="group" aria-label="Lembrete de água">
              ${[[0, 'Não'], [1, '1h'], [2, '2h'], [3, '3h']].map(([hrs, lbl]) => `
                <button type="button" class="btn btn-sm ${Number(cfg.waterEveryHours) === hrs ? 'btn-cyan' : 'btn-ghost'}" data-action="notif-water-hrs" data-hrs="${hrs}" aria-pressed="${Number(cfg.waterEveryHours) === hrs}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          ${renderReminderRow(cfg, 'closeEnabled', 'Fechamento do dia', 'Só se faltar algo')}
        </div>
      </div>

      ${widgetSupported() ? renderRoutineWidgetSection() : ''}

      <div class="settings-section between">
        <span class="small">Permissões do aparelho</span>
        <button type="button" class="btn btn-sm btn-ghost" data-action="open-permissions-modal">Gerenciar</button>
      </div>
    </div>
  `;
}

function syncAgoText(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return state.driveLastSync ? `Última sincronização: ${state.driveLastSync}` : 'Ainda não sincronizado';
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return 'Sincronizado agora';
  if (min < 60) return `Sincronizado há ${min} min`;
  const d = new Date(t);
  const hhmm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `Sincronizado hoje às ${hhmm}`;
  return `Sincronizado em ${fmtSyncTs(iso)}`;
}

function renderDriveCard() {
  if (!isDriveConnected()) {
    const ready = isGoogleLoginConfigured();
    return `
      <div class="card col sync-card" style="gap:12px">
        <div class="row" style="gap:10px;align-items:flex-start">
          <span class="sync-ico">${icon('refresh', 18)}</span>
          <div class="col" style="gap:3px">
            <div class="small bold">Sincronizar com o Google Drive</div>
            <div class="tiny muted">Os mesmos dados em todos os seus aparelhos, numa pasta privada. O app não vê seus outros arquivos.</div>
          </div>
        </div>
        <button type="button" class="btn btn-google" data-action="drive-connect" ${ready ? '' : 'disabled'}>
          <span class="google-g" aria-hidden="true">G</span> Entrar com Google
        </button>
        ${ready ? '' : '<div class="tiny muted">O login com Google ainda não está disponível nesta versão. Use o backup em arquivo abaixo.</div>'}
      </div>`;
  }
  const acc = state.driveAccount || {};
  const who = acc.name || acc.email || 'Conta Google';
  const initial = esc((who.trim()[0] || 'G').toUpperCase());
  const status = isDriveSyncing() ? 'Sincronizando…' : syncAgoText(state.driveLastSyncAt);
  const note = getDriveStatusText();
  const showNote = /outro aparelho|Não foi possível|Falha/.test(note);
  return `
    <div class="card col sync-card" style="gap:12px">
      <div class="row" style="gap:10px">
        ${acc.picture && /^https:\/\//.test(acc.picture)
          ? `<img class="sync-avatar" src="${esc(acc.picture)}" alt="" referrerpolicy="no-referrer">`
          : `<span class="sync-avatar" aria-hidden="true">${initial}</span>`}
        <div class="col flex-1" style="gap:2px;min-width:0">
          <div class="small bold" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(who)}</div>
          ${acc.email && acc.name ? `<div class="tiny muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(acc.email)}</div>` : ''}
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="drive-sync-smart" ${isDriveSyncing() ? 'disabled' : ''}>${icon('refresh', 13)} Sincronizar</button>
      </div>
      <div class="tiny ${showNote ? 'amber' : 'muted'}" id="drive-sync-status" role="status">${esc(showNote ? note : status)}</div>
      <button type="button" class="sync-toggle" role="switch" aria-checked="${state.driveAutoSync ? 'true' : 'false'}" data-action="drive-toggle-autosync">
        <span class="col" style="gap:2px;text-align:left">
          <span class="small">Sincronizar automaticamente</span>
          <span class="tiny muted">Ao abrir o app e sempre que algo mudar</span>
        </span>
        <span class="sync-toggle-knob" aria-hidden="true"></span>
      </button>
      <details class="vida-details">
        <summary><span class="small">Mais opções</span></summary>
        <div class="col mt-2" style="gap:8px">
          <div class="tiny muted">Use só se quiser forçar um lado. "Sincronizar" já decide sozinho e pergunta quando os dois aparelhos mudaram.</div>
          <div class="row-wrap" style="gap:6px">
            <button type="button" class="btn btn-xs btn-ghost" data-action="drive-push">Enviar deste aparelho</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="drive-pull">Baixar da nuvem</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="drive-disconnect">Desconectar conta</button>
            <button type="button" class="btn btn-xs btn-ghost danger" data-action="drive-delete-data">Apagar dados do Drive</button>
          </div>
        </div>
      </details>
    </div>`;
}

function renderSettingsSyncTab() {
  return `
    <div class="col">
      ${renderDriveCard()}

      <div class="card col" style="gap:10px">
        <div class="col" style="gap:2px">
          <div class="small bold">Backup em arquivo</div>
          <div class="tiny muted">Tudo num arquivo, para guardar ou levar para outro aparelho.</div>
        </div>
        <div class="row-wrap" style="gap:6px">
          <button type="button" class="btn btn-xs btn-primary" data-action="drive-export">Salvar backup</button>
          <label class="btn btn-xs btn-ghost" style="cursor:pointer">Restaurar backup<input type="file" accept=".json,application/json" class="hidden" data-action="drive-import"></label>
          ${typeof navigator.canShare === 'function' ? '<button type="button" class="btn btn-xs btn-ghost" data-action="drive-share-backup">Compartilhar</button>' : ''}
        </div>
      </div>

      <div class="card col">
        <div>
          <div class="small bold">Cópias automáticas deste aparelho</div>
          <div class="tiny muted">Feitas antes de cada troca grande. Ficam as 10 mais recentes.</div>
        </div>
        <div class="col" id="local-snapshots-list" style="gap:6px"><div class="tiny muted">Carregando…</div></div>
      </div>

      <details class="card vida-details" data-cfg-open="mais" ${cfgOpen.has('mais') ? 'open' : ''}>
        <summary><span class="small bold">Mais</span></summary>
        <div class="between"><span class="small">Resumo do dia em texto</span><button type="button" class="btn btn-xs btn-ghost" data-action="drive-md">Copiar</button></div>
        <div class="between mt-2"><span class="small">Apagar tudo e recomeçar</span><button type="button" class="btn btn-xs btn-rose" data-action="drive-reset">Apagar tudo</button></div>
      </details>
    </div>
  `;
}

function renderSettingsIaTab() {
  state.ai = state.ai || { provider: 'gemini', model: '', newsCurationEnabled: true, assistantAutoApply: false, voiceRate: 1.0 };
  state.aiSecrets = state.aiSecrets || { geminiKey: '', groqKey: '', openrouterKey: '', customBaseUrl: '' };
  const cfg = getActiveAiConfig();
  const configured = hasAiConfigured();
  const curRate = Number(state.ai.voiceRate) || 1.0;
  const rates = [0.9, 1.0, 1.15, 1.3];
  return `
    <div class="col">
      <div class="card col" style="gap:10px">
        <div class="between">
          <div>
            <div class="small bold">Provedor e chave</div>
            <div class="tiny muted">Salva só neste aparelho (nunca vai pro Drive nem backup)</div>
          </div>
          <span class="badge ${configured ? 'badge-emerald' : ''}">${configured ? 'Ativa' : 'Sem chave'}</span>
        </div>

        <div class="seg-control" role="tablist" aria-label="Provedor de IA">
          ${Object.values(AI_PROVIDERS).map((p) => `
            <button type="button" role="tab" aria-selected="${cfg.provider === p.id}" class="seg-option ${cfg.provider === p.id ? 'active' : ''}" data-action="ai-provider" data-id="${p.id}">${esc(p.id === 'gemini' ? 'Gemini' : (p.id === 'groq' ? 'Groq' : 'OpenRouter'))}</button>
          `).join('')}
        </div>

        <div class="field mb-0">
          <label class="label" for="cfg-ai-key">Chave de API (${esc(cfg.meta.label)})</label>
          <div class="row" style="gap:6px">
            <input class="input flex-1" id="cfg-ai-key" type="${showAiKey ? 'text' : 'password'}" value="${esc(cfg.apiKey)}" placeholder="Cole sua chave aqui" autocomplete="off" spellcheck="false" data-action="ai-secret-input">
            <button type="button" class="btn btn-icon" data-action="ai-key-reveal" aria-label="${showAiKey ? 'Ocultar chave' : 'Mostrar chave'}">${icon(showAiKey ? 'eyeOff' : 'eye', 14)}</button>
          </div>
          <div class="tiny muted mt-1">
            <a class="primary" href="${esc(safeHref(cfg.meta.helpUrl))}" target="_blank" rel="noopener noreferrer">${esc(cfg.meta.helpLabel)} ↗</a>
          </div>
        </div>

        <div class="field mb-0">
          <label class="label" for="cfg-ai-model">Modelo (opcional)</label>
          <input class="input" id="cfg-ai-model" value="${esc(state.ai.model || '')}" placeholder="${esc(cfg.meta.defaultModel)}" autocomplete="off" spellcheck="false" data-action="ai-model-input">
        </div>

        ${cfg.provider === 'openrouter' ? `
          <div class="field mb-0">
            <label class="label" for="cfg-ai-baseurl">URL compatível com OpenAI (opcional)</label>
            <input class="input" id="cfg-ai-baseurl" value="${esc(state.aiSecrets.customBaseUrl || '')}" placeholder="Ex: http://192.168.0.10:11434/v1/chat/completions" autocomplete="off" spellcheck="false" data-action="ai-baseurl-input">
          </div>
        ` : ''}

        <div class="row-wrap" style="gap:6px">
          <button type="button" class="btn btn-xs btn-primary" data-action="ai-save-key">${icon('check', 12)} Salvar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="ai-test-conn">${icon('sparkles', 12)} Testar conexão</button>
          ${cfg.apiKey ? `<button type="button" class="btn btn-xs btn-ghost" data-action="ai-key-clear">Limpar chave</button>` : ''}
        </div>
        ${aiTestStatus ? `<div class="tiny muted">${esc(aiTestStatus)}</div>` : ''}
      </div>

      <div class="card col" style="gap:10px">
        <div class="between">
          <div>
            <div class="small bold">Curadoria nas Notícias</div>
            <div class="tiny muted">Seleciona os melhores destaques e monta o roteiro falado</div>
          </div>
          ${switchBtn('ai-toggle-news', state.ai.newsCurationEnabled !== false, 'aria-label="Curadoria nas Notícias"')}
        </div>
        <div class="field mb-0">
          <span class="label">Velocidade da voz</span>
          <div class="seg-control">
            ${rates.map((r) => `
              <button type="button" class="seg-option ${Math.abs(curRate - r) < 0.05 ? 'active' : ''}" data-action="ai-voice-rate" data-rate="${r}">${r.toFixed(r % 1 === 0 ? 1 : 2)}×</button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="card col" style="gap:8px">
        <div class="between">
          <div>
            <div class="small bold">Assistente: aplicar direto</div>
            <div class="tiny muted">Desligado = mostra prévia com botão Aplicar (padrão)</div>
          </div>
          ${switchBtn('ai-toggle-autoapply', !!state.ai.assistantAutoApply, 'aria-label="Aplicar alterações direto"')}
        </div>
      </div>
    </div>
  `;
}

export function openSettingsModal(render = lastRenderFn, { resetScroll = false } = {}) {
  lastRenderFn = render;
  setDriveRenderFn(render);
  const tab = state.ui.settingsTab || 'perfil';

  let bodyHtml;
  if (tab === 'aparencia') bodyHtml = renderSettingsAparenciaTab();
  else if (tab === 'som') bodyHtml = renderSettingsSomTab();
  else if (tab === 'ia') bodyHtml = renderSettingsIaTab();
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
        ['ia', 'IA'],
        ['notificacoes', 'Alertas'],
        ['sync', 'Backup'],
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
  const remDetails = document.querySelector('[data-rem-routines]');
  if (remDetails) remDetails.ontoggle = () => { remRoutinesOpen = remDetails.open; };
  document.querySelectorAll('[data-cfg-open]').forEach((d) => {
    d.ontoggle = () => { cfgOpen[d.open ? 'add' : 'delete'](d.dataset.cfgOpen); };
  });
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
    el.textContent = `Músicas no aparelho: ${n} de ${MUSIC_TRACKS.length}`;
  } catch (err) {
    el.textContent = 'Músicas no aparelho: indisponível';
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

/* -------------------- PRÉVIA ANTES DE IMPORTAR -------------------- */
function openImportPreview(parsed, fileName, render) {
  const attachments = takeAttachments(parsed);
  const { rows, losing } = compareWithCurrent(parsed, state);
  const date = backupDate(parsed);
  const newerHere = date && state.dataUpdatedAt && Date.parse(state.dataUpdatedAt) > Date.parse(date);
  openModal(
    'Importar backup?',
    `
      <div class="col" style="gap:10px">
        <div class="tiny muted">
          <div><b>${esc(fileName)}</b></div>
          <div>Última alteração no arquivo: <span class="mono">${esc(date ? fmtSyncTs(date) : 'desconhecida')}</span></div>
          <div>Neste aparelho: <span class="mono">${esc(state.dataUpdatedAt ? fmtSyncTs(state.dataUpdatedAt) : 'sem alterações')}</span></div>
        </div>
        <table class="import-preview-table">
          <thead><tr><th scope="col"></th><th scope="col">Arquivo</th><th scope="col">Atual</th></tr></thead>
          <tbody>
            ${rows.map(r => `
              <tr class="${r.current > r.backup ? 'is-losing' : ''}">
                <th scope="row">${esc(r.label)}</th><td>${esc(r.backup)}</td><td>${esc(r.current)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
        ${newerHere ? '<div class="tiny amber">⚠ Os dados deste aparelho são mais recentes que o arquivo.</div>' : ''}
        ${losing.length ? `<div class="tiny amber">⚠ Você tem mais ${esc(losing.map(r => r.label.toLowerCase()).join(', '))} aqui do que no arquivo.</div>` : ''}
        <div class="tiny muted">Importar substitui os dados deste aparelho. Uma cópia dos dados atuais fica em Backup › Cópias automáticas. A conta Google continua conectada.</div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="import-confirm">Substituir dados</button>
    `,
    { noAutoFocus: true }
  );
  document.getElementById('import-confirm')?.addEventListener('click', async () => {
    const saved = await trySaveSnapshot('before-import', serializeState());
    if (!saved && !window.confirm('Não foi possível guardar uma cópia dos dados atuais. Importar mesmo assim?')) return;
    applyBackupData(parsed);
    checkRollover();
    applyThemePreferences();
    saveState({ immediate: true });
    closeModal();
    render();
    const failed = await restoreAttachments(attachments);
    render();
    if (failed) toast(`Backup restaurado, mas ${failed} foto(s) ou áudio(s) dos Cadernos não couberam no aparelho.`, 'amber');
    else toast('Backup restaurado!', 'emerald');
  }, { once: true });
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

export function buildMarkdownSummary() {
  const today = todayISO();
  const completedRoutines = state.routines
    .filter(routine => routine.completedDate === today)
    .map(routine => routine.name)
    .join(', ');

  const waterMl = state.tracker.waterMl != null ? Number(state.tracker.waterMl) || 0 : (Number(state.tracker.waterBlocks) || 0) * 500;
  const waterGoalMl = Math.max(500, Number(state.tracker.waterGoalMl) || 3000);
  return [
    `# HollowOS — Resumo (${fmtShortDate(today)})`,
    `- **Água:** ${(waterMl / 1000).toFixed(2).replace(/0$/, '')}L / ${(waterGoalMl / 1000).toFixed(1)}L`,
    `- **Rotinas:** ${completedRoutines || 'Nenhuma ainda'}`,
    `- **Treino:** ${state.tracker.workoutDoneDate === today ? 'Concluído' : 'Pendente'}`,
    '',
    '## Refeições',
    ...state.diet.meals.map(meal => `- [${meal.done ? 'x' : ' '}] ${meal.name} (${meal.time})`),
    '',
    '## Caixa',
    ...state.inbox.map(item => `- [${item.done ? 'x' : ' '}] [${item.tag}] ${item.text}`)
  ].join('\n');
}

const makeBackup = async () => {
  await whenMediaReady();
  return { ...await buildBackupFile(buildExportPayload()), name: `hollowos_backup_${todayISO()}.json` };
};

export async function exportBackupJson() {
  try {
    const { blob, name, missing } = await makeBackup();
    const result = await saveFile(blob, name);
    if (result === 'cancel') toast('Backup não salvo.', '');
    else if (result !== 'ok') toast('Não foi possível salvar o backup.', 'rose');
    else toast(missing ? `Backup salvo. ${missing} anexo(s) dos Cadernos não estão neste aparelho.` : 'Backup salvo, com fotos e áudios.', missing ? 'amber' : 'emerald');
  } catch (err) {
    logError('settings.js:export', err);
    toast('Não foi possível gerar o backup.', 'rose');
  }
}

/* -------------------- CORES INDIVIDUAIS POR ÍCONE -------------------- */
function openIconColorsModal(render, selectedId = HOME_ICON_SLOTS[0].id) {
  const slot = HOME_ICON_SLOTS.find((s) => s.id === selectedId) || HOME_ICON_SLOTS[0];
  const theme = getActiveTheme();
  const isLight = theme.mode === 'light';
  const cardHex = theme.card || theme.panel;
  const customHex = state.ui.iconColors?.[slot.id] || '';
  const grid = HOME_ICON_SLOTS.map((s) => {
    const c = resolveHomeIconColor(s.id, state.ui.iconColors, isLight, cardHex);
    const st = c ? `style="--tone:${c.tone};--tone-ink:${c.ink}"` : '';
    return `
      <button type="button" class="icon-color-slot ${s.id === slot.id ? 'active' : ''}" data-tone="${s.defaultTone}" ${st} data-action="icon-slot-select" data-slot="${s.id}" aria-pressed="${s.id === slot.id}">
        <span class="hub-tile-ico">${icon(s.ico, 16)}</span>
        <span class="tiny trunc-1" style="max-width:100%">${s.label}</span>
      </button>`;
  }).join('');
  const swatches = ICON_COLOR_SWATCHES.map((hex) => `
    <button type="button" class="icon-swatch ${customHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''}" style="background:${hex}" data-action="icon-color-pick" data-slot="${slot.id}" data-hex="${hex}" aria-label="Cor ${hex}"></button>
  `).join('');
  openModal('Cor de cada ícone', `
    <div class="col" style="gap:14px">
      <div class="icon-color-grid">${grid}</div>
      <div class="col" style="gap:8px;padding-top:8px;border-top:1px solid var(--border-subtle)">
        <div class="between" style="gap:8px">
          <strong class="small">${slot.label}</strong>
          ${customHex ? `<button type="button" class="btn btn-xs btn-ghost" data-action="icon-color-reset" data-slot="${slot.id}">Usar cor do pack</button>` : '<span class="tiny muted">Usando cor do pack</span>'}
        </div>
        <div class="icon-swatch-grid">${swatches}</div>
        <label class="row" style="gap:8px;align-items:center;margin-top:4px">
          <span class="tiny muted">Cor livre</span>
          <input id="icon-color-free-input" type="color" value="${customHex || '#3ee8c0'}" data-action="icon-color-free" data-slot="${slot.id}" aria-label="Escolher cor livre">
          <span id="icon-color-free-hex" class="tiny mono muted">${esc((customHex || '#3ee8c0').toUpperCase())}</span>
          <button type="button" class="btn btn-xs btn-primary" data-action="icon-color-apply" data-slot="${slot.id}">Aplicar cor</button>
        </label>
      </div>
    </div>`,
  `<div class="between w-full" style="gap:8px">
    <button type="button" class="btn btn-ghost" data-action="icon-colors-reset">Restaurar todos</button>
    <button type="button" class="btn btn-primary" data-action="open-drive-modal">Concluir</button>
  </div>`, { noAutoFocus: true });
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'open-drive-modal': (_, render) => { playSfx('click'); openSettingsModal(render); },
  'open-sound-settings': (_, render) => { state.ui.settingsTab = 'som'; openSettingsModal(render); },
  'open-ia-settings': (_, render) => { state.ui.settingsTab = 'ia'; openSettingsModal(render, { resetScroll: true }); },
  'ai-provider': (el, render) => {
    state.ai = state.ai || {};
    state.ai.provider = AI_PROVIDERS[el.dataset.id] ? el.dataset.id : 'gemini';
    state.ai.model = '';
    aiTestStatus = '';
    playSfx('click');
    saveState({ notify: false });
    openSettingsModal(render);
  },
  'ai-key-reveal': (_, render) => {
    syncAiFieldsFromDom();
    showAiKey = !showAiKey;
    openSettingsModal(render);
  },
  'ai-save-key': (_, render) => {
    syncAiFieldsFromDom();
    playSfx('complete');
    openSettingsModal(render);
    toast('Configuração de IA salva neste aparelho!', 'emerald');
  },
  'ai-key-clear': (_, render) => {
    const cfg = getActiveAiConfig();
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets[cfg.meta.keyField] = '';
    if (cfg.provider === 'gemini') state.geminiApiKey = '';
    aiTestStatus = '';
    saveState({ notify: false });
    openSettingsModal(render);
    toast('Chave removida deste aparelho.', '');
  },
  'ai-test-conn': async (el, render) => {
    syncAiFieldsFromDom();
    el.disabled = true;
    aiTestStatus = 'Testando conexão…';
    openSettingsModal(render);
    try {
      const res = await testAiConnection();
      aiTestStatus = `Conectado (${res.model} · ${res.latencyMs}ms).`;
      toast('Conexão com a IA funcionando!', 'emerald');
    } catch (err) {
      aiTestStatus = err?.message || 'Falha ao testar conexão.';
      toast(aiTestStatus, 'amber');
    } finally {
      openSettingsModal(render);
    }
  },
  'ai-toggle-news': (_, render) => {
    syncAiFieldsFromDom();
    state.ai = state.ai || {};
    state.ai.newsCurationEnabled = state.ai.newsCurationEnabled === false;
    playSfx(state.ai.newsCurationEnabled ? 'toggle_on' : 'toggle_off');
    saveState({ notify: false });
    openSettingsModal(render);
  },
  'ai-voice-rate': (el, render) => {
    syncAiFieldsFromDom();
    state.ai = state.ai || {};
    state.ai.voiceRate = Math.max(0.75, Math.min(1.5, Number(el.dataset.rate) || 1.0));
    playSfx('click');
    saveState({ notify: false });
    openSettingsModal(render);
  },
  'ai-toggle-autoapply': (_, render) => {
    syncAiFieldsFromDom();
    state.ai = state.ai || {};
    state.ai.assistantAutoApply = !state.ai.assistantAutoApply;
    playSfx(state.ai.assistantAutoApply ? 'toggle_on' : 'toggle_off');
    saveState({ notify: false });
    openSettingsModal(render);
  },
  'cfg-tab': (el, render) => {
    state.ui.settingsTab = el.dataset.tab;
    playSfx('click');
    openSettingsModal(render, { resetScroll: true });
  },
  'cfg-toggle-lite': (_, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    playSfx('click');
    saveState();
    render();
    openSettingsModal(render);
  },
  'cfg-toggle-autotimer': (_, render) => {
    state.ui.autoTimer = !state.ui.autoTimer;
    playSfx(state.ui.autoTimer ? 'toggle_on' : 'toggle_off');
    saveState();
    openSettingsModal(render);
  },
  'widget-toggle': (_, render) => {
    state.ui.routineWidget = !widgetEnabled();
    playSfx(state.ui.routineWidget ? 'toggle_on' : 'toggle_off');
    saveState();
    refreshRoutineWidget();
    openSettingsModal(render);
  },
  'widget-pin': () => {
    if (requestPinWidget()) {
      toast('Confirme no aviso do Android para colocar o widget.', 'emerald');
    } else {
      toast('Seu launcher não aceita isso: segure a tela inicial › Widgets › HollowOS.', 'amber');
    }
  },
  'cfg-reset-nav': (_, render) => {
    state.ui.navOrder = [];
    state.ui.navGroupOrder = [];
    playSfx('click');
    saveState();
    render();
    openSettingsModal(render);
    toast('Ordem padrão restaurada!', 'emerald');
  },
  'sfx-profile-set': (el, render) => {
    audioManager.setSfxProfile(el.dataset.id || 'soft');
    audioManager.playSfx('task_complete', { ignoreCooldown: true, force: true });
    openSettingsModal(render);
  },
  'sfx-toggle': (_, render) => {
    const next = !audioManager.isSfxEnabled();
    audioManager.setSfxEnabled(next);
    if (next) audioManager.playSfx('toggle_on', { ignoreCooldown: true });
    openSettingsModal(render);
  },
  'cfg-haptics': (_, render) => {
    state.ui.permissions = { ...state.ui.permissions, haptics: state.ui.permissions?.haptics === false };
    haptic('success'); // ligou: já dá para sentir
    playSfx(state.ui.permissions.haptics ? 'toggle_on' : 'toggle_off');
    saveState();
    openSettingsModal(render);
  },
  'sfx-test': () => audioManager.playSfx('task_complete', { ignoreCooldown: true }),
  'music-cfg-toggle': (_, render) => {
    const next = !audioManager.isMusicEnabled();
    audioManager.setMusicEnabled(next);
    if (!next) stopMusic(350);
    audioManager.playSfx(next ? 'toggle_on' : 'toggle_off');
    openSettingsModal(render);
  },
  'errlog-copy': () => safeCopy(formatErrorLog() || 'Sem erros registrados.'),
  'errlog-clear': (_, render) => { clearErrorLog(); openSettingsModal(render); toast('Registro de erros limpo.', ''); },
  'music-offline-download': async (el) => {
    el.disabled = true;
    try {
      const { fetched, failed } = await downloadAllMusicOffline();
      if (failed) toast(`${failed} música(s) não baixaram. Verifique a conexão.`, 'amber');
      else toast(fetched ? 'Músicas guardadas no aparelho.' : 'Todas já estavam no aparelho.', 'emerald');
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
    openSettingsModal(render);
  },
  'drive-share-backup': async () => {
    try {
      const { blob, name } = await makeBackup();
      const file = new File([blob], name, { type: 'application/json' });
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
    openSettingsModal(render);
    toast('Foto de perfil removida.', '');
  },
  'swp-mode': (el, render) => {
    state.ui.sessionBg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };
    state.ui.sessionBg.mode = el.dataset.mode || 'aurora';
    saveState();
    openSettingsModal(render);
  },
  'ui-nav-mode': (el, render) => {
    state.ui.navMode = el.dataset.mode === 'tabs' ? 'tabs' : 'hub';
    playSfx('click');
    applyThemePreferences();
    saveState();
    render();
    openSettingsModal(render);
  },
  'ui-checkins-toggle': (_, render) => {
    state.ui.hideCheckins = !state.ui.hideCheckins;
    playSfx('click');
    saveState();
    render();
    openSettingsModal(render);
  },
  'open-app-icon-modal': (_, render) => {
    const curIc = getAppIconById(state.ui.appIcon);
    const shape = state.ui.appIconPreviewShape || 'squircle';
    const nativeNote = isNativeAppIconSupported()
      ? 'Altera o ícone real na tela inicial do Android e a marca no app.'
      : 'Atualiza o ícone do app na Web/atalho e a marca interna (no APK Android troca também o ícone da tela inicial).';
    const shapes = [
      ['squircle', 'Squircle'],
      ['circle', 'Redondo'],
      ['square', 'Quadrado']
    ];
    openModal(
      'Estúdio de Ícone',
      `
        <div class="col" style="gap:14px">
          <div class="app-icon-phone ${curIc.light ? 'is-light' : ''}" style="--ic-bg:${esc(curIc.bg)};--ic-bg2:${esc(curIc.bg2)};--ic-glow:${esc(curIc.glow)}">
            <div class="app-icon-phone-top">
              <span class="tiny mono">09:41</span>
              <span class="app-icon-phone-pill" aria-hidden="true"></span>
              <span class="tiny mono">5G</span>
            </div>
            <div class="app-icon-phone-row">
              <span class="app-icon-ghost-slot" aria-hidden="true"></span>
              <div class="app-icon-dock-mock">
                ${renderAppIconPreview(curIc.id, 74, shape)}
                <span class="app-icon-dock-name">HollowOS</span>
              </div>
              <span class="app-icon-ghost-slot" aria-hidden="true"></span>
            </div>
            <div class="app-icon-phone-meta">
              <strong class="small">${esc(curIc.label)}</strong>
              <span class="tiny muted">${esc(curIc.sub)}</span>
            </div>
          </div>

          <div class="seg-control" role="radiogroup" aria-label="Prévia do formato do ícone">
            ${shapes.map(([sid, lbl]) => `
              <button type="button" class="seg-option ${shape === sid ? 'active' : ''}" data-action="ui-app-icon-shape" data-shape="${sid}">${lbl}</button>
            `).join('')}
          </div>

          <div class="app-icon-studio-grid" role="radiogroup" aria-label="Estilos de ícone do app">
            ${APP_ICONS.map((ic) => {
              const active = ic.id === curIc.id;
              return `
                <button
                  type="button"
                  role="radio"
                  aria-checked="${active}"
                  class="app-icon-studio-card ${active ? 'active' : ''}"
                  style="--ic-glow:${esc(ic.glow)}"
                  data-action="ui-app-icon-pick"
                  data-id="${esc(ic.id)}"
                >
                  ${renderAppIconPreview(ic.id, 48, shape)}
                  <span class="col flex-1" style="gap:2px;min-width:0;text-align:left">
                    <span class="small bold trunc-1">${esc(ic.label)}</span>
                    <span class="tiny muted trunc-1">${esc(ic.sub)}</span>
                  </span>
                  ${active ? `<span class="app-icon-check" aria-hidden="true">${icon('check', 12)}</span>` : ''}
                </button>`;
            }).join('')}
          </div>

          <p class="tiny muted">${esc(nativeNote)}</p>
        </div>
      `,
      '<button type="button" class="btn btn-primary w-full" data-action="open-drive-modal">Voltar</button>',
      { noAutoFocus: true, preserveScroll: true }
    );
    render();
  },
  'ui-app-icon-shape': (el, render) => {
    state.ui.appIconPreviewShape = el.dataset.shape || 'squircle';
    playSfx('tap_soft');
    CLICK_ACTIONS['open-app-icon-modal'](el, render);
  },
  'ui-app-icon-pick': async (el, render) => {
    const nextId = el.dataset.id || 'default';
    state.ui.appIcon = nextId;
    playSfx('click');
    saveState();
    const res = await applyAppIcon(nextId);
    render();
    CLICK_ACTIONS['open-app-icon-modal'](el, render);
    toast(
      res.native
        ? `Ícone alterado para ${res.label}! O Android atualiza na tela inicial em instantes.`
        : `Ícone ${res.label} aplicado!`,
      'emerald'
    );
  },
  'cfg-sections-modal': (_, render) => {
    const draw = () => {
      openModal(
        'Seções visíveis',
        `<p class="small muted mb-3">Desligue o que você não usa para deixar a tela Hoje mais limpa. Nada é apagado.</p>
         <div class="col" style="gap:10px">
           ${VIDA_GROUPS.map((g) => `
             <div>
               <div class="label mb-1">${esc(g.label)}</div>
               <div class="fill-chips">
                 ${g.tabs.map((t) => {
                   const on = !isHidden(t.id);
                   return `<button type="button" class="fill-chip ${on ? 'on' : ''}" data-action="cfg-toggle-mod" data-id="${esc(t.id)}" aria-pressed="${on}">${icon(t.ico, 14)}${esc(t.label)}</button>`;
                 }).join('')}
               </div>
             </div>`).join('')}
         </div>`,
        '<button type="button" class="btn btn-primary w-full" data-action="open-drive-modal">Voltar</button>',
        { noAutoFocus: true, preserveScroll: true }
      );
    };
    draw();
    render();
  },
  'cfg-toggle-mod': (el, render) => {
    const id = el.dataset.id;
    const list = state.ui.hiddenMods || [];
    state.ui.hiddenMods = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    playSfx('click');
    saveState();
    render();
    CLICK_ACTIONS['cfg-sections-modal'](el, render);
  },
  'ui-tones': (el, render) => {
    state.ui.tones = el.dataset.id;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'open-icon-colors': (_el, render) => {
    openIconColorsModal(render, HOME_ICON_SLOTS[0].id);
  },
  'icon-slot-select': (el, render) => {
    openIconColorsModal(render, el.dataset.slot);
  },
  'icon-color-pick': (el, render) => {
    const slot = el.dataset.slot;
    const hex = el.dataset.hex;
    if (!slot || !/^#[0-9a-f]{6}$/i.test(hex || '')) return;
    if (!state.ui.iconColors || typeof state.ui.iconColors !== 'object') state.ui.iconColors = {};
    state.ui.iconColors[slot] = hex;
    playSfx('click');
    saveState();
    render();
    openIconColorsModal(render, slot);
  },
  'icon-color-apply': (el, render) => {
    const slot = el.dataset.slot;
    const input = document.getElementById('icon-color-free-input');
    const hex = String(input?.value || '').trim();
    if (!slot || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    if (!state.ui.iconColors || typeof state.ui.iconColors !== 'object') state.ui.iconColors = {};
    state.ui.iconColors[slot] = hex;
    playSfx('click');
    saveState({ immediate: true });
    render();
    openIconColorsModal(render, slot);
  },
  'icon-color-reset': (el, render) => {
    const slot = el.dataset.slot;
    if (slot && state.ui.iconColors?.[slot]) {
      delete state.ui.iconColors[slot];
      playSfx('click');
      saveState();
      render();
      openIconColorsModal(render, slot);
    }
  },
  'icon-colors-reset': (_el, render) => {
    state.ui.iconColors = {};
    playSfx('click');
    saveState();
    render();
    openIconColorsModal(render, HOME_ICON_SLOTS[0].id);
  },
  'theme-mode': (el, render) => {
    state.ui.themeMode = el.dataset.mode === 'auto' ? 'auto' : 'manual';
    if (!state.ui.themeDarkId) state.ui.themeDarkId = 'obsidian';
    if (!state.ui.themeLightId) state.ui.themeLightId = 'paper';
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'theme-select': (el, render) => {
    state.ui.themeMode = 'manual';
    state.ui.themeId = el.dataset.tid;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'theme-select-dark': (el, render) => {
    state.ui.themeDarkId = el.dataset.tid;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'theme-select-light': (el, render) => {
    state.ui.themeLightId = el.dataset.tid;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'theme-create': (_, render) => openCustomThemeCreatorModal(null, () => openSettingsModal(render)),
  'theme-edit': (el, render) => {
    const thm = (state.ui.customThemes || []).find(t => t.id === el.dataset.tid);
    if (thm) openCustomThemeCreatorModal(thm, () => openSettingsModal(render));
  },
  'theme-del': (el, render) => {
    const before = { customThemes: state.ui.customThemes || [], themeId: state.ui.themeId, themeDarkId: state.ui.themeDarkId, themeLightId: state.ui.themeLightId };
    const removed = before.customThemes.find(t => t.id === el.dataset.tid);
    if (!removed) return;
    const apply = () => { applyThemePreferences(); saveState(); openSettingsModal(render); };
    state.ui.customThemes = before.customThemes.filter(t => t !== removed);
    if (state.ui.themeId === removed.id) state.ui.themeId = 'dark-default';
    if (state.ui.themeDarkId === removed.id) state.ui.themeDarkId = 'dark-default';
    if (state.ui.themeLightId === removed.id) state.ui.themeLightId = 'light-default';
    apply();
    toastUndo(`Tema "${removed.name}" apagado`, () => { Object.assign(state.ui, before); apply(); });
  },
  'theme-animations': (_, render) => {
    state.ui.animations = state.ui.animations === false;
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'ui-geometry': (el, render) => {
    const geom = el.dataset.geom;
    if (!['sharp', 'balanced', 'rounded'].includes(geom)) return;
    state.ui.geometry = geom;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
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
    openSettingsModal(render);
  },
  'glass-noise': (_, render) => {
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.noise = state.ui.glass.noise === false;
    playSfx('click');
    applyThemePreferences();
    saveState();
    openSettingsModal(render);
  },
  'open-wallpaper-studio': (_, render) => {
    state.ui.fundosReturn = { tab: state.activeTab || '01', vida: state.subTabs?.vida || 'hoje' };
    state.activeTab = '07';
    state.subTabs.vida = 'fundos';
    playSfx('panel_open');
    closeModal();
    saveState({ notify: false });
    render();
    window.scrollTo({ top: 0 });
  },
  'wp-preset': (el, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.mode = 'preset';
    state.ui.wallpaper.preset = el.dataset.preset || 'obsidian-mesh';
    playSfx('click');
    applyWallpaper();
    saveState();
    openSettingsModal(render);
  },
  'wp-clear-img': (_, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.imageUrl = '';
    applyWallpaper();
    saveState();
    openSettingsModal(render);
    toast('Imagem de fundo removida.', '');
  },
  'wp-mode': (el, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.mode = el.dataset.mode;
    applyWallpaper();
    saveState();
    openSettingsModal(render);
  },
  'wp-new-seed': (_, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.seed = Math.floor(Math.random() * 9999) + 1;
    applyWallpaper();
    saveState();
    openSettingsModal(render);
  },
  'wp-opacity': (el, render) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.opacity = Number(el.dataset.val) || 0.16;
    applyWallpaper();
    saveState();
    openSettingsModal(render);
  },
  'wp-dim': (el, render) => {
    const val = Number(el.dataset.val) || 0.56;
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.dim = val;
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.56, noise: true };
    state.ui.glass.scrim = val;
    applyWallpaper();
    saveState();
    openSettingsModal(render);
  },
  'notif-enable': async (_, render) => {
    await requestNotificationPermission(() => openSettingsModal(render));
    scheduleNativeRemindersSoon(300, true);
  },
  'notif-exact-alarm': async (_, render) => {
    const ok = await openExactAlarmSettings();
    if (!ok) toast('Abra Ajustes do Android › Apps › HollowOS › Alarmes e lembretes.', 'amber');
    openSettingsModal(render);
  },
  'notif-test': () => {
    fireSystemNotification('HollowOS', 'Notificação de teste funcionando!', { system: true });
  },
  'notif-toggle': (el, render) => {
    const { key } = el.dataset;
    if (!(key in REMINDER_TOGGLES)) return;
    state.notifications = { ...state.notifications, [key]: !reminderConfig()[key] };
    playSfx(state.notifications[key] ? 'toggle_on' : 'toggle_off');
    saveState();
    openSettingsModal(render);
  },
  'notif-water-hrs': (el, render) => {
    state.notifications.waterEveryHours = Number(el.dataset.hrs) || 0;
    saveState();
    openSettingsModal(render);
  },
  'drive-export': () => exportBackupJson(),
  'drive-md': () => safeCopy(buildMarkdownSummary()),
  'drive-connect': async (_, render) => {
    try {
      const pending = connectDrive(render);
      openSettingsModal(render);
      await pending;
      toast('Conta Google conectada. A sincronização automática está ligada.', 'emerald');
    } catch (err) {
      if (!err?.cancelled) toast(err.message || 'Não foi possível entrar com o Google.', 'rose');
    }
    openSettingsModal(render);
  },
  ...donateActions,
  'updater-check': async () => {
    playSfx('click');
    const st = await checkForUpdate({ force: true });
    if (st.status === 'up-to-date') toast('Você já está na versão mais recente.', 'emerald');
    else if (st.status === 'available') toast(`Nova versão v${st.latestVersion} disponível!`, 'emerald');
    else if (st.status === 'offline') toast('Sem conexão com a internet.', 'amber');
    else if (st.status === 'rate-limited') toast('Limite temporário do GitHub. Tente mais tarde.', 'amber');
    else if (st.status === 'error') toast(st.error || 'Falha ao verificar atualizações.', 'rose');
  },
  'updater-install': async () => {
    playSfx('click');
    const res = await startUpdate();
    if (res?.status === 'error') toast('Não foi possível iniciar a atualização.', 'rose');
  },
  'updater-cancel': async () => {
    playSfx('click');
    await cancelUpdate();
    toast('Download cancelado.', '');
  },
  'open-privacy': async () => {
    try {
      const html = await (await fetch('./privacidade.html')).text();
      const main = new DOMParser().parseFromString(html, 'text/html').querySelector('main');
      main.querySelector('h1')?.remove();
      openModal('Política de Privacidade', `<div class="privacy-doc">${main.innerHTML}</div>`);
    } catch (err) {
      toast('Não foi possível abrir a política agora.', 'rose');
    }
  },
  'drive-delete-data': (_, render) => {
    confirmModal('Apagar dados do Drive', 'Apaga do seu Google Drive tudo o que o HollowOS guardou lá (dados, anexos e cópias) e desconecta a conta. Os dados deste aparelho continuam aqui.', async () => {
      try {
        const n = await deleteAllDriveData();
        await disconnectDrive({ quiet: true });
        toast(n ? 'Dados do HollowOS apagados do seu Drive.' : 'Não havia dados do HollowOS no seu Drive.', 'emerald');
      } catch (err) {
        toast(err.message || 'Não foi possível apagar os dados do Drive.', 'rose');
      }
      openSettingsModal(render);
    });
  },
  'drive-disconnect': (_, render) => {
    confirmModal('Desconectar conta Google', 'A sincronização para neste aparelho. Seus dados continuam aqui e no Drive.', async () => {
      await disconnectDrive();
      openSettingsModal(render);
    });
  },
  'drive-sync-smart': async (_, render) => {
    const pending = smartSyncDrive(render);
    openSettingsModal(render);
    await pending;
    openSettingsModal(render);
  },
  'drive-push': async (_, render) => { await pushStateToDrive({ silent: false, interactive: true, force: true }); openSettingsModal(render); },
  'drive-pull': async (_, render) => { await pullStateFromDrive(render); openSettingsModal(render); },
  'drive-toggle-autosync': (_, render) => {
    state.driveAutoSync = !state.driveAutoSync;
    saveState({ notify: false });
    openSettingsModal(render);
  },
  'snapshot-download': async (el) => {
    try {
      const snap = await getSnapshot(el.dataset.id);
      if (!snap) return toast('Cópia não encontrada.', 'rose');
      const result = await saveFile(new Blob([snap.raw], { type: 'application/json' }), `hollowos_copia_${String(snap.createdAt).slice(0, 10)}_${snap.id}.json`);
      if (result === 'error') throw new Error('Arquivo não gravado.');
    } catch (err) {
      toast('Falha ao baixar a cópia.', 'rose');
    }
  },
  'snapshot-delete': (el, render) => {
    confirmModal('Apagar cópia', 'Apagar esta cópia de segurança?', async () => {
      await deleteSnapshot(el.dataset.id).catch(() => {});
      openSettingsModal(render);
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
          throw new Error('Esta cópia está corrompida e não pode ser restaurada automaticamente. Use ↓ para baixar o arquivo.', { cause: err });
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
    confirmModal('Apagar tudo e recomeçar', 'O app volta limpo, como recém-instalado. Uma cópia do que existe agora fica em Backup › Cópias automáticas.' + (isDriveConnected() ? ' O Drive não muda: na próxima sincronização você escolhe qual versão fica.' : ''), async () => {
      const raw = serializeState();
      const saved = await trySaveSnapshot('before-reset', raw);
      if (!saved && !window.confirm('Não foi possível guardar uma cópia antes. Apagar mesmo assim?')) return;
      const done = () => { applyThemePreferences(); saveState({ notify: false }); render(); };
      resetState();
      done();
      toastUndo('Tudo apagado. O app está limpo.', () => { applyBackupData(JSON.parse(raw)); done(); });
    });
  }
};

export function handleSettingsClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleSettingsInput(act, el) {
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

  if (act === 'ai-secret-input') {
    const cfg = getActiveAiConfig();
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets[cfg.meta.keyField] = String(el.value || '').trim();
    saveState({ notify: false });
    return true;
  }

  if (act === 'ai-model-input') {
    state.ai = state.ai || {};
    state.ai.model = String(el.value || '').trim();
    saveState({ notify: false });
    return true;
  }

  if (act === 'ai-baseurl-input') {
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets.customBaseUrl = String(el.value || '').trim();
    saveState({ notify: false });
    return true;
  }

  if (act === 'icon-color-free') {
    const slot = el.dataset.slot;
    const hex = String(el.value || '').trim();
    if (!slot || !/^#[0-9a-f]{6}$/i.test(hex)) return false;
    const theme = getActiveTheme();
    const isLight = theme.mode === 'light';
    const cardHex = theme.card || theme.panel;
    const c = resolveHomeIconColor(slot, { [slot]: hex }, isLight, cardHex);
    const slotBtn = document.querySelector(`.icon-color-slot[data-slot="${slot}"]`);
    if (slotBtn && c) {
      slotBtn.style.setProperty('--tone', c.tone);
      slotBtn.style.setProperty('--tone-ink', c.ink);
    }
    const hexLbl = document.getElementById('icon-color-free-hex');
    if (hexLbl) hexLbl.textContent = hex.toUpperCase();
    return true;
  }

  return false;
}

function syncAiFieldsFromDom() {
  const cfg = getActiveAiConfig();
  const keyEl = document.getElementById('cfg-ai-key');
  const modelEl = document.getElementById('cfg-ai-model');
  const baseEl = document.getElementById('cfg-ai-baseurl');
  let changed = false;
  if (keyEl) {
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets[cfg.meta.keyField] = String(keyEl.value || '').trim();
    changed = true;
  }
  if (modelEl) {
    state.ai = state.ai || {};
    state.ai.model = String(modelEl.value || '').trim();
    changed = true;
  }
  if (baseEl) {
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets.customBaseUrl = String(baseEl.value || '').trim();
    changed = true;
  }
  if (changed) saveState({ notify: false });
}

export function handleSettingsChange(act, el, render) {
  if (act === 'ai-secret-input' || act === 'ai-model-input' || act === 'ai-baseurl-input') {
    return handleSettingsInput(act, el);
  }

  if (act === 'icon-color-free') {
    return handleSettingsInput(act, el);
  }

  if (act === 'sfx-upload-ev' && el.files?.[0]) {
    const evId = el.dataset.ev;
    saveCustomSfxFile(evId, el.files[0]).then(() => {
      playSfx(evId);
      toast('Efeito sonoro personalizado salvo!', 'emerald');
      openSettingsModal(render);
    }).catch(() => toast('Não foi possível salvar este áudio.', 'rose'));
    return true;
  }

  if (act === 'cfg-profile') {
    if (el.id === 'cfg-city') state.userCity = el.value.trim();
    else state.profile = { ...state.profile, name: el.value.trim() };
    saveState();
    render();
    toast('Salvo.', 'emerald');
    return true;
  }

  if (act === 'notif-time') {
    if (!Object.values(REMINDER_TOGGLES).includes(el.dataset.key) || !el.value) return false;
    state.notifications = { ...state.notifications, [el.dataset.key]: el.value };
    saveState();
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
    const file = el.files[0];
    el.value = '';
    compressImageFileToDataUrl(file, 240, 0.85, { aspect: '1:1', round: true, previewMode: 'avatar', title: 'Foto de perfil' }).then((dataUrl) => {
      state.profile = state.profile || {};
      state.profile.avatarUrl = dataUrl;
      saveState();
      render();
      openSettingsModal(render);
      toast('Foto de perfil atualizada!', 'emerald');
    }).catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
    return true;
  }

  if (act === 'session-wp-upload' && el.files?.[0]) {
    const file = el.files[0];
    el.value = '';
    compressImageFileToDataUrl(file, 1440, 0.8, { aspect: '9:16', title: 'Fundo da sessão' }).then((dataUrl) => {
      state.ui.sessionBg = state.ui.sessionBg || { mode: 'image', imageUrl: '', dim: 0.72 };
      state.ui.sessionBg.imageUrl = dataUrl;
      state.ui.sessionBg.mode = 'image';
      saveState();
      openSettingsModal(render);
      toast('Wallpaper da sessão salvo!', 'emerald');
    }).catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
    return true;
  }

  if (act === 'wp-upload' && el.files?.[0]) {
    const file = el.files[0];
    el.value = '';
    compressImageFileToDataUrl(file, 1440, 0.8, { aspect: '9:16', title: 'Fundo do app' }).then((dataUrl) => {
      state.ui.wallpaper = state.ui.wallpaper || {};
      state.ui.wallpaper.imageUrl = dataUrl;
      state.ui.wallpaper.mode = 'image';
      applyWallpaper();
      saveState();
      openSettingsModal(render);
      toast('Wallpaper personalizado salvo!', 'emerald');
    }).catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
    return true;
  }

  if (act === 'drive-import' && el.files?.[0]) {
    const reader = new FileReader();
    const fileName = el.files[0].name || 'backup.json';
    reader.onload = () => {
      let parsed;
      try {
        parsed = stripProtoPollution(JSON.parse(String(reader.result)));
      } catch (err) {
        toast('Arquivo JSON inválido (não foi possível ler).', 'rose');
        return;
      }
      const check = validateBackup(parsed);
      if (!check.ok) {
        toast(check.reason, 'rose');
        return;
      }
      openImportPreview(parsed, fileName, render);
    };
    reader.onerror = () => toast('Não foi possível ler o arquivo.', 'rose');
    reader.readAsText(el.files[0]);
    el.value = '';
    return true;
  }
  if (act === 'ai-secret-input') {
    const cfg = getActiveAiConfig();
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets[cfg.meta.keyField] = String(el.value || '').trim();
    saveState({ notify: false });
    return true;
  }

  if (act === 'ai-model-input') {
    state.ai = state.ai || {};
    state.ai.model = String(el.value || '').trim();
    saveState({ notify: false });
    return true;
  }

  if (act === 'ai-baseurl-input') {
    state.aiSecrets = state.aiSecrets || {};
    state.aiSecrets.customBaseUrl = String(el.value || '').trim();
    saveState({ notify: false });
    return true;
  }

  if (act === 'icon-color-free') {
    const slot = el.dataset.slot;
    const hex = String(el.value || '').trim();
    if (!slot || !/^#[0-9a-f]{6}$/i.test(hex)) return false;
    const theme = getActiveTheme();
    const isLight = theme.mode === 'light';
    const cardHex = theme.card || theme.panel;
    const c = resolveHomeIconColor(slot, { [slot]: hex }, isLight, cardHex);
    const slotBtn = document.querySelector(`.icon-color-slot[data-slot="${slot}"]`);
    if (slotBtn && c) {
      slotBtn.style.setProperty('--tone', c.tone);
      slotBtn.style.setProperty('--tone-ink', c.ink);
    }
    const hexLbl = document.getElementById('icon-color-free-hex');
    if (hexLbl) hexLbl.textContent = hex.toUpperCase();
    return true;
  }

  return false;
}
