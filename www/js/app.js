import { quietSyncDrive, setDriveRenderFn } from './services/drive.js';
import { logError, installGlobalErrorHandlers } from './services/logger.js';
import { state, saveState, checkRollover, getStartupIssue, resolveStartupIssue, hydrateStateMedia, pruneUnusedMedia, setScoreProvider, onStateSaved, onStorageTrouble, restoreReserve } from './state.js';
import { saveSnapshot, listSnapshots, getSnapshot, saveFile } from './services/localBackup.js';
import { getOrderedNavGroups, getGroupForTab, NAV_GROUPS, todayISO, esc, toast, toastUndo, setImageCropper, setMultiImageCropper } from './utils.js';
import { icon } from './icons.js';
import { openModal, closeModal, dismissModal, isModalOpen, closePickerSheet, isPickerOpen, initThemedSelects, initKeyboardFit, formDraftTitle } from './ui.js';
import { applyThemePreferences, openSettingsModal, handleSettingsClick, handleSettingsChange, handleSettingsInput, exportBackupJson } from './services/settings.js';
import { handleSessionClick, session, restoreActiveSessionIfAny, applyPendingWidgetState } from './services/session.js';
import { scheduleStartupUpdateCheck, dismissUpdate } from './services/updater.js';
import { applyAppIconWeb, getAppIconById } from './services/appIcons.js';
import { openImageCropper, openMultiImageCropper } from './services/imageCropper.js';
import { refreshRoutineWidget } from './services/routineWidget.js';
import { startNotificationScheduler, scheduleNativeRemindersSoon, onNotificationOpen } from './services/notifications.js';
import { handlePermissionsClick, haptic, isNativeAndroid, requestInitialMobilePermissions, requestPhotosPermission } from './services/permissions.js';
import { initSwipeEngine, closeAllSwipes } from './services/swipe.js';
import { initRowSwipeNavigation } from './services/rowSwipeNav.js';
import { playSfx } from './services/sound.js';
import { audioManager } from './services/audioManager.js';
import {
  renderMusicMiniBar,
  handleMusicClick,
  handleMusicChange,
  handleMusicInput,
  isMusicPlaying
} from './services/musicPlayer.js';
import { kitchen, closeKitchenMode, handleKitchenClick, handleKitchenChange } from './services/kitchen.js';
import { renderTrackerAndRoutines, handleRotinaClick, handleRotinaChange, renderRoutineDock, bindRoutineTouchDrag, mountHomeCarousels } from './modules/rotina.js';
import { renderCorpoGeral, handleCorpoGeralClick } from './modules/corpoGeral.js';
import { renderNoticiasSection, handleNoticiasClick, startDailyNewsScheduler } from './modules/noticias.js';
import { handleAssistantClick } from './modules/assistantUi.js';
import { handleSaudeClick } from './modules/saude.js';
import { renderDieta, handleDietaClick, handleDietaChange, handleDietaInput } from './modules/dieta.js';
import { renderEstudos, hydrateStudyPomodoro, handleEstudosClick, handleEstudosChange } from './modules/estudos.js';
import { renderTreino, hydrateTreinoView, handleTreinoClick, handleTreinoChange, handleTreinoInput } from './modules/treino.js';
import { hydrateVisibleExerciseGifs } from './services/exerciseDemos.js';
import { renderMente, handleMenteClick } from './modules/mente.js';
import { renderDiario, hydrateDiaryView, handleDiarioClick, handleDiarioChange, handleDiarioInput } from './modules/diario.js';
import { renderProjetos, handleProjetosClick, handleProjetosChange, handleProjetosInput } from './modules/projetos.js';
import { renderVida, handleVidaClick, handleVidaChange } from './modules/vida.js';
import { mountRefBoardCanvas } from './modules/refBoardUi.js';
import { handleFundosChange, handleFundosInput } from './modules/fundos.js';
import { buildProfilePatternUri, resolveProfileTheme } from './services/models/profileKit.js';
import { LIFE_MODULES } from './modules/mod/index.js';
import { awardText, checkAwards } from './modules/mod/conquistas.js';
import { registerModules } from './services/registry.js';
import { dayItems, scoreOf, addWaterMl, waterProgress } from './services/dayPlan.js';
import { bindListEnter } from './modules/vidaGestao.js';
import { handleContatoClick } from './modules/contato.js';
import { handleRevisaoClick } from './modules/revisao.js';
import { morphInnerHTML } from './morph.js';
import { renderPageBar, takePageBar, setPageBar, HOME_BACK } from './modules/vidaShell.js';
import { playPageEnter, navDepth, directionFor } from './services/motion.js';
import { initTouchFx } from './services/touchFx.js';

/* -------------------- MAPA DE ABAS -------------------- */
function renderRotinaTab() {
  const rawSub = state.subTabs.routine || 'hoje';
  if (rawSub === 'noticias') {
    setPageBar({ title: 'Notícias', back: { attrs: 'data-action="routine-sub" data-sub="hoje"', label: 'Hoje', aria: 'Voltar para Hoje' } });
    return renderNoticiasSection(render, { action: '' });
  }
  return renderTrackerAndRoutines('hoje');
}

const TAB_RENDERERS = {
  '01': renderRotinaTab,
  '02': renderDieta,
  '03': renderEstudos,
  '04': renderTreino,
  '05': renderDiario,
  '06': renderProjetos,
  '07': () => renderVida(render),
  '08': renderMente,
  '09': renderCorpoGeral,
  '10': renderCorpoGeral
};

registerModules(LIFE_MODULES);
setScoreProvider((today) => scoreOf(dayItems(today)));
bindListEnter(() => render());
onStateSaved(() => { const text = awardText(checkAwards()); if (text) toast(text, 'emerald'); });

/* -------------------- TOPBAR & NAVEGAÇÃO -------------------- */
const IMMERSIVE_VIDA_SUBS = new Set(['eu', 'perfil', 'autoconhecimento', 'carreira', 'relacoes', 'pessoas', 'pet', 'pets']);

function syncActiveProfileTheme() {
  const root = document.documentElement;
  let profileObj = null;
  let fallbackBg = 'azuma';
  if (state.activeTab === '07') {
    const rawSub = state.subTabs?.vida || '';
    if (['eu', 'perfil', 'autoconhecimento'].includes(rawSub)) {
      profileObj = state.mods?.eu?.profile || {};
      fallbackBg = 'azuma';
    } else if (['relacoes', 'pessoas'].includes(rawSub) && state.ui.openPersonId) {
      const person = (state.vida?.people || []).find((p) => p.id === state.ui.openPersonId);
      if (person) { profileObj = person.profile || {}; fallbackBg = 'azuma'; }
    } else if (['pet', 'pets'].includes(rawSub) && state.ui.openPetId) {
      const pet = (state.mods?.pet?.pets || []).find((p) => p.id === state.ui.openPetId);
      if (pet) { profileObj = pet.profile || {}; fallbackBg = 'amber'; }
    }
  }
  if (profileObj) {
    const theme = resolveProfileTheme(profileObj, fallbackBg);
    const pattern = buildProfilePatternUri(profileObj.coverPattern || 'none', theme.accent);
    root.setAttribute('data-profile-theme', 'on');
    root.style.setProperty('--profile-accent', theme.accent);
    root.style.setProperty('--profile-bg', theme.bg);
    root.style.setProperty('--profile-pattern', pattern);
  } else {
    root.removeAttribute('data-profile-theme');
    root.style.removeProperty('--profile-accent');
    root.style.removeProperty('--profile-bg');
    root.style.removeProperty('--profile-pattern');
  }
  syncActiveTabTone(Boolean(profileObj));
}

function syncActiveTabTone(isProfileThemed = false) {
  const main = document.getElementById('app-main');
  if (!main) return;
  if (isProfileThemed) {
    main.removeAttribute('data-page-tone');
    main.removeAttribute('data-tone');
    return;
  }
  const tab = state.activeTab;
  const sub = state.subTabs?.vida || '';
  const rsub = state.subTabs?.routine || '';
  let tone = '';
  if (tab === '02') tone = 'lime';
  else if (tab === '03') tone = 'sky';
  else if (tab === '04') tone = 'orange';
  else if (tab === '05') tone = 'amber';
  else if (tab === '06') tone = 'indigo';
  else if (tab === '08') tone = 'teal';
  else if (tab === '09' || tab === '10') tone = 'rose';
  else if (tab === '01' && rsub === 'noticias') tone = 'cyan';
  else if (tab === '07') {
    if (sub === 'biblioteca') tone = 'violet';
    else if (sub === 'organizacao') tone = 'gold';
    else if (sub === 'inspiracao') tone = 'pink';
    else if (sub === 'referencias') tone = 'indigo';
    else if (sub === 'extras' || sub === 'noticias') tone = 'cyan';
  }
  if (tone) {
    main.setAttribute('data-page-tone', tone);
    main.setAttribute('data-tone', tone);
  } else {
    main.removeAttribute('data-page-tone');
    main.removeAttribute('data-tone');
  }
}

function renderTopbarBrand() {
  const topbar = document.getElementById('app-topbar');
  const isClassic = state.ui.navMode === 'tabs';
  const isImmersiveProfile = state.activeTab === '07' && IMMERSIVE_VIDA_SUBS.has(state.subTabs?.vida || '');
  const hideTopbar = !isClassic || isImmersiveProfile;
  topbar?.classList.toggle('is-hidden', hideTopbar);
  topbar?.classList.remove('is-minimal');
  document.body.classList.toggle('no-topbar', hideTopbar);
  const actBar = document.getElementById('top-actions-bar');
  if (hideTopbar) {
    if (actBar) actBar.innerHTML = '';
    return;
  }
  if (actBar && !actBar.children.length) renderTopActions();
  const slot = document.getElementById('top-brand-slot');
  if (!slot) return;
  topbar?.classList.remove('is-home');
  const hour = new Date().getHours();
  const shift = hour >= 5 && hour < 12 ? 'Manhã' : (hour >= 12 && hour < 18 ? 'Tarde' : 'Noite');
  const appIc = state.ui.appIcon && state.ui.appIcon !== 'default' ? getAppIconById(state.ui.appIcon) : null;
  const markStyle = appIc ? ` style="color:${esc(appIc.fg)}"` : '';
  slot.innerHTML = `
    <div class="brand-mark" aria-hidden="true"${markStyle}>
      <svg width="22" height="22" viewBox="106 106 300 300" fill="currentColor">
        <path fill-rule="evenodd" d="M106 256a150 150 0 1 0 300 0a150 150 0 1 0-300 0Z M188 244a92 92 0 1 0 184 0a92 92 0 1 0-184 0Z M256 244a24 24 0 1 0 48 0a24 24 0 1 0-48 0Z"/>
      </svg>
    </div>
    <div class="brand-stack">
      <div class="brand-title">HOLLOW<span class="brand-outline">OS</span></div>
      <div class="brand-meta">
        <span class="status-dot" aria-hidden="true"></span>
        <span id="top-shift">${shift}</span>
        <span id="drive-sync-badge" class="tiny mono hide-mob"></span>
      </div>
    </div>`;
}

function renderTopActions() {
  const bar = document.getElementById('top-actions-bar');
  if (!bar) return;
  const playing = isMusicPlaying();
  bar.innerHTML = `
    <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="open-ai-assistant" aria-label="Assistente IA" title="Assistente IA">${icon('sparkles', 15)}</button>
    <button type="button" id="top-music-btn" class="btn btn-ghost btn-sm top-act-btn music-pill-btn ${playing ? 'is-playing' : ''}" data-action="open-music-modal" aria-label="Som e música" title="Som & Música">
      <span class="music-ico-idle" aria-hidden="true">${icon('music', 15)}</span>
      <span id="top-music-eq" class="eq-bars ${playing ? 'playing primary' : ''}" aria-hidden="true"><span></span><span></span><span></span></span>
      <span class="hide-md">Som</span>
    </button>
    <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="open-drive-modal" aria-label="Configurações" title="Configurações">${icon('settings', 15)}</button>
  `;
}

/** Vira o dia se a data mudou com o app aberto/em segundo plano e redesenha a tela. */
function rolloverIfNeeded() {
  if (checkRollover()) {
    scheduleNativeRemindersSoon(500, true);
    render();
    toast('Novo dia! As marcações recomeçam.', '');
  }
}

function updateClock() {
  rolloverIfNeeded();
  const hour = new Date().getHours();
  const shift = hour >= 5 && hour < 12 ? 'Manhã' : (hour >= 12 && hour < 18 ? 'Tarde' : 'Noite');
  const shiftEl = document.getElementById('top-shift');
  if (shiftEl) shiftEl.textContent = shift;
}

let suppressNavClickUntil = 0;

function reorderNavGroups(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return;
  const order = getOrderedNavGroups(state.ui.navGroupOrder).map(g => g.id);
  const fromIdx = order.indexOf(fromId);
  const toIdx = order.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = order.splice(fromIdx, 1);
  order.splice(toIdx, 0, moved);
  state.ui.navGroupOrder = order;
  saveState();
  playSfx('pop');
  renderNav();
  toast('Ordem das abas atualizada!', 'emerald');
}

function setupNavDragAndDrop() {
  const desk = document.getElementById('desktop-nav');
  if (desk && !desk.dataset.dndReady) {
    desk.dataset.dndReady = '1';
    let dragId = null;

    desk.addEventListener('dragstart', (e) => {
      const btn = e.target.closest('.nav-tab[data-group]');
      if (!btn) return;
      dragId = btn.dataset.group;
      btn.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragId);
      }
    });

    desk.addEventListener('dragover', (e) => {
      const btn = e.target.closest('.nav-tab[data-group]');
      if (!btn || !dragId || btn.dataset.group === dragId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      desk.querySelectorAll('.nav-tab.drag-over').forEach(el => el.classList.remove('drag-over'));
      btn.classList.add('drag-over');
    });

    desk.addEventListener('dragleave', (e) => {
      const btn = e.target.closest('.nav-tab[data-group]');
      if (btn) btn.classList.remove('drag-over');
    });

    desk.addEventListener('drop', (e) => {
      const btn = e.target.closest('.nav-tab[data-group]');
      if (!btn || !dragId) return;
      e.preventDefault();
      const targetId = btn.dataset.group;
      desk.querySelectorAll('.nav-tab.drag-over, .nav-tab.dragging').forEach(el => {
        el.classList.remove('drag-over');
        el.classList.remove('dragging');
      });
      if (dragId !== targetId) {
        suppressNavClickUntil = Date.now() + 250;
        reorderNavGroups(dragId, targetId);
      }
      dragId = null;
    });

    desk.addEventListener('dragend', () => {
      dragId = null;
      desk.querySelectorAll('.nav-tab.drag-over, .nav-tab.dragging').forEach(el => {
        el.classList.remove('drag-over');
        el.classList.remove('dragging');
      });
    });
  }

  // Mobile: reordenação apenas em long-press intencional (480ms parado) sem listener non-passive
  const mob = document.getElementById('mobile-nav');
  if (mob && !mob.dataset.dndReady) {
    mob.dataset.dndReady = '1';
    let holdTimer = null;
    let dragId = null;
    let hoverId = null;
    let startX = 0;
    let startY = 0;

    const clearMobDrag = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      dragId = null;
      hoverId = null;
      mob.querySelectorAll('.mob-tab.dragging, .mob-tab.drag-over').forEach(el => {
        el.classList.remove('dragging');
        el.classList.remove('drag-over');
      });
    };

    mob.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const btn = e.target.closest('.mob-tab[data-group]');
      if (!btn) return;
      const startId = btn.dataset.group;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      holdTimer = setTimeout(() => {
        dragId = startId;
        btn.classList.add('dragging');
        playSfx('click');
        haptic('medium');
      }, 480);
    }, { passive: true });

    mob.addEventListener('touchmove', (e) => {
      const touch = e.touches?.[0];
      if (!touch) return;
      if (!dragId) {
        if (holdTimer && (Math.abs(touch.clientX - startX) > 6 || Math.abs(touch.clientY - startY) > 6)) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        return;
      }
      const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest?.('.mob-tab[data-group]');
      mob.querySelectorAll('.mob-tab.drag-over').forEach(el => el.classList.remove('drag-over'));
      if (target && target.dataset.group !== dragId) {
        hoverId = target.dataset.group;
        target.classList.add('drag-over');
      } else {
        hoverId = null;
      }
    }, { passive: true });

    mob.addEventListener('touchend', () => {
      if (dragId && hoverId && dragId !== hoverId) {
        suppressNavClickUntil = Date.now() + 300;
        reorderNavGroups(dragId, hoverId);
      } else if (dragId) {
        suppressNavClickUntil = Date.now() + 250;
      }
      clearMobDrag();
    }, { passive: true });

    mob.addEventListener('touchcancel', clearMobDrag, { passive: true });
  }
}

let lastNavOrderKey = '';

function renderNav() {
  const ordered = getOrderedNavGroups(state.ui.navGroupOrder);
  const orderKey = ordered.map(g => g.id).join(',');
  const activeGroup = getGroupForTab(state.activeTab);
  const desk = document.getElementById('desktop-nav');
  const mob = document.getElementById('mobile-nav');

  // Evita destruir e recriar toda a barra de navegação via innerHTML a cada render
  if (orderKey === lastNavOrderKey && mob?.children.length && desk?.children.length) {
    desk.querySelectorAll('.nav-tab[data-group]').forEach(btn => {
      const active = btn.dataset.group === activeGroup.id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });
    mob.querySelectorAll('.mob-tab[data-group]').forEach(btn => {
      const active = btn.dataset.group === activeGroup.id;
      btn.classList.toggle('active', active);
      btn.classList.remove('dragging', 'drag-over');
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });
    return;
  }

  lastNavOrderKey = orderKey;

  if (desk) {
    desk.innerHTML = ordered.map(grp => {
      const active = activeGroup.id === grp.id;
      return `
        <button
          type="button"
          class="nav-tab ${active ? 'active' : ''}"
          draggable="true"
          data-action="switch-group"
          data-group="${grp.id}"
          title="${grp.label} · Arraste para mudar a ordem"
          aria-current="${active ? 'page' : 'false'}"
        >${icon(grp.ico, 14)}<span>${grp.label}</span></button>
      `;
    }).join('');
  }

  if (mob) {
    mob.innerHTML = ordered.map(grp => {
      const active = activeGroup.id === grp.id;
      return `
        <button
          type="button"
          class="mob-tab ${active ? 'active' : ''}"
          data-action="switch-group"
          data-group="${grp.id}"
          aria-current="${active ? 'page' : 'false'}"
        >
          <span class="mob-tab-ico" aria-hidden="true">${icon(grp.ico, 18)}</span>
          <span class="mob-tab-lbl">${grp.short}</span>
        </button>
      `;
    }).join('');
  }

  setupNavDragAndDrop();
}

const SINGLE_TAB_LABELS = {
  '02': 'Dieta', '03': 'Estudos', '04': 'Treino', '05': 'Cadernos',
  '06': 'Projetos', '08': 'Mente', '09': 'Corpo', '10': 'Corpo'
};

/**
 * Barra de topo comum (‹ Voltar · TÍTULO). `pageBar` é a que a tela registrou ao ser montada
 * (Vida, Organização, Ferramentas, Notícias); as outras abas usam ‹ Hoje · NOME no modo Hub.
 */
function renderGroupSwitcher(pageBar = null) {
  const grp = getGroupForTab(state.activeTab);
  const isHub = state.ui.navMode !== 'tabs';
  if (pageBar) return renderPageBar(pageBar);
  if (isHub) {
    if (state.activeTab === '01' || state.activeTab === '07') return '';
    return renderPageBar({ title: SINGLE_TAB_LABELS[state.activeTab] || grp?.label || '', back: HOME_BACK });
  }
  // A Vida (07) não pertence a nenhum grupo: sem isso ela mostrava as pílulas de Corpo no modo Clássico.
  if (!grp || grp.tabs.length <= 1 || !grp.tabs.some((t) => t.id === state.activeTab)) return '';
  return `
    <div class="group-switcher" role="tablist" aria-label="Módulos de ${esc(grp.label)}">
      ${grp.tabs.map(t => {
        const active = state.activeTab === t.id;
        return `
          <button
            type="button"
            role="tab"
            aria-selected="${active}"
            class="group-pill ${active ? 'active' : ''}"
            data-action="switch-tab"
            data-tab="${t.id}"
          >${esc(t.label)}</button>
        `;
      }).join('')}
    </div>
  `;
}

let lastRenderedTabKey = '';
let lastNavDepth = null;
/** Direção pedida pela próxima troca de tela (arrastar entre telas da mesma fileira). */
let pendingNavDir = '';

/* Redesenhar via innerHTML destrói o campo em foco: guarda qual era (e o cursor) para devolver. */
const FOCUS_KEY_ATTRS = ['id', 'data-action', 'data-id', 'data-tid', 'data-rid', 'data-mid', 'data-sid', 'data-field', 'name'];

function captureFocus(container) {
  const el = document.activeElement;
  if (!el || el === document.body || !container.contains(el)) return null;
  if (!el.matches('input, textarea, select, [contenteditable="true"]')) return null;
  const attrs = FOCUS_KEY_ATTRS.filter(a => el.hasAttribute(a)).map(a => [a, el.getAttribute(a)]);
  if (!attrs.length) return null;
  let selStart = null;
  let selEnd = null;
  try {
    if (typeof el.selectionStart === 'number') {
      selStart = el.selectionStart;
      selEnd = el.selectionEnd;
    }
  } catch (err) { logError('app.js:535', err); }
  return { tag: el.tagName, attrs, selStart, selEnd, scrollTop: el.scrollTop };
}

/*
 * Texto digitado e ainda não salvo sobrevive a um render (ex.: notícias terminando de carregar
 * em segundo plano). Regra: se o valor original do campo no template não mudou, o dado por trás
 * também não mudou — então o que o usuário digitou continua valendo.
 */
const EDITABLE_SELECTOR = 'input[id]:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]):not([type="button"]), textarea[id]';

function captureDirtyFields(container) {
  const dirty = [];
  container.querySelectorAll(EDITABLE_SELECTOR).forEach((el) => {
    if (el.value !== el.defaultValue) dirty.push({ id: el.id, value: el.value, original: el.defaultValue });
  });
  return dirty;
}

function restoreDirtyFields(container, dirty) {
  dirty.forEach(({ id, value, original }) => {
    const el = container.querySelector(`#${CSS.escape(id)}`);
    if (el && el.matches(EDITABLE_SELECTOR) && el.defaultValue === original) el.value = value;
  });
}

function restoreFocus(container, snap) {
  if (!snap) return;
  const selector = snap.tag.toLowerCase() + snap.attrs
    .map(([a, v]) => `[${a}="${CSS.escape(v)}"]`)
    .join('');
  let target;
  try { target = container.querySelector(selector); } catch (err) { return; }
  if (!target || target.disabled) return;
  try {
    target.focus({ preventScroll: true });
    if (snap.selStart !== null && typeof target.setSelectionRange === 'function') {
      const len = String(target.value || '').length;
      target.setSelectionRange(Math.min(snap.selStart, len), Math.min(snap.selEnd, len));
    }
    target.scrollTop = snap.scrollTop || 0;
  } catch (err) { logError('app.js:554', err); }
}

const MORPH_TABS = new Set(['01', '02', '03', '06', '07', '08', '09', '10']);

/** Uma tela com dado torto mostra um aviso no lugar dela; a navegação continua de pé. */
function tabHtml(renderTab) {
  try { return renderTab(); } catch (err) {
    logError('app.js:tab', err);
    return '<section class="panel"><p class="small muted mb-3">Esta tela tem um dado que não deu para ler. O resto do app continua funcionando.</p><button type="button" class="btn btn-sm btn-primary" data-action="switch-tab" data-tab="01">Ir para Hoje</button></section>';
  }
}

export function render() {
  closeAllSwipes(false);
  syncActiveProfileTheme();
  renderTopbarBrand();
  renderNav();
  refreshRoutineWidget(); // só envia ao Android se algo mudou

  const main = document.getElementById('app-main');
  const renderTab = TAB_RENDERERS[state.activeTab];
  if (renderTab && main) {
    const subKeyMap = { '01': 'routine', '02': 'diet', '03': 'studies', '04': 'workout', '05': 'diary', '06': 'projects', '07': 'vida' };
    const extraKey = state.activeTab === '01'
      ? `${state.ui.routineScreenOpen ? 'rt' : ''}:${state.ui.routineEditMode ? 'ed' : ''}:${state.ui.openRoutineDetailId || ''}:${state.ui.routineItemEditor?.tid || state.ui.routineItemEditor?.rid || ''}`
      : state.activeTab === '03'
        ? `${state.ui.activeCourseId || ''}`
        : state.activeTab === '04'
          ? `${state.ui.workoutView || ''}:${state.ui.openWorkoutGroupId || ''}:${state.ui.openWorkoutLoc || ''}:${state.ui.openWorkoutSplitId || ''}`
          : state.activeTab === '05'
            ? `${state.ui.diaryView || 'shelf'}:${state.ui.openDiaryBookId || ''}:${state.ui.openDiaryEntryId || ''}`
            : state.activeTab === '06'
              ? `${state.ui.projectConfigOpen ? 'cfg' : ''}:${state.ui.activeProjectId || ''}`
              : state.activeTab === '08'
                ? `${state.ui.mindView || 'home'}`
                : state.activeTab === '10'
                  ? `${state.ui.corpoCuidadosSub || 'autocuidado'}`
                  : '';
    const tabKey = `${state.activeTab}:${state.subTabs[subKeyMap[state.activeTab]] || ''}:${extraKey}`;
    const isSameTab = tabKey === lastRenderedTabKey;
    const prevScrollY = isSameTab ? window.scrollY : 0;

    const focusSnap = isSameTab ? captureFocus(main) : null;
    const dirtyFields = isSameTab ? captureDirtyFields(main) : [];
    takePageBar(); // descarta barra de uma montagem anterior que não chegou a ser usada
    const body = tabHtml(renderTab);
    const html = renderGroupSwitcher(takePageBar()) + body;
    // Mesma tela: reconcilia (só o que mudou). Treino e Cadernos anexam eventos direto nos
    // elementos (editor, arrastar exercícios), então continuam sendo recriados por inteiro.
    if (isSameTab && MORPH_TABS.has(state.activeTab)) morphInnerHTML(main, html);
    else main.innerHTML = html;
    mountRefBoardCanvas(render);
    mountHomeCarousels();
    restoreDirtyFields(main, dirtyFields);
    restoreFocus(main, focusSnap);
    hydrateVisibleExerciseGifs(main);
    hydrateDiaryView(main, render);
    if (state.activeTab === '03' || (state.activeTab === '07' && state.subTabs?.vida === 'pomodoro')) hydrateStudyPomodoro(render);
    if (state.activeTab === '04') hydrateTreinoView(main, render);
    if (state.activeTab === '01' && state.ui.routineScreenOpen && state.ui.routineEditMode) bindRoutineTouchDrag(main, render);

    if (!isSameTab) {
      // Troca de tela: entra da direita ao aprofundar, da esquerda ao voltar (css/motion.css).
      const ret = state.ui.vidaReturnTo;
      const depth = navDepth(tabKey, state.activeTab === '07' && (ret === 'organizacao' || ret === 'extras') && state.subTabs.vida !== ret ? 1 : 0);
      playPageEnter(main, pendingNavDir || directionFor(lastNavDepth, depth));
      pendingNavDir = '';
      lastNavDepth = depth;
      lastRenderedTabKey = tabKey;
      window.scrollTo(0, 0);
    } else if (prevScrollY > 0) {
      window.scrollTo(0, prevScrollY);
    }
  }
  renderRoutineDock(session);
}

/* -------------------- NAVEGAÇÃO: RESET DE SUB-PÁGINAS & BOTÃO VOLTAR MOBILE -------------------- */
function resetAllSubViews() {
  state.subTabs.routine = 'hoje';
  state.subTabs.diet = 'today';
  state.subTabs.studies = 'cursos';
  state.subTabs.workout = 'hoje';
  state.subTabs.projects = 'ativos';
  state.subTabs.vida = 'hoje';

  state.ui.openListId = '';
  state.ui.openTripId = '';
  state.ui.openPersonId = '';
  state.ui.openRoutineDetailId = '';
  state.ui.routineScreenOpen = false;
  state.ui.routineEditMode = false;
  state.ui.routineItemEditor = null;
  state.ui.activeCourseId = '';
  state.ui.openWorkoutGroupId = '';
  state.ui.openWorkoutLoc = '';
  state.ui.openWorkoutSplitId = '';
  state.ui.workoutView = '';
  state.ui.workoutEditMode = false;
  state.ui.dietEditMode = false;
  state.ui.diaryView = 'shelf';
  state.ui.openDiaryBookId = '';
  state.ui.openDiaryEntryId = '';
  state.ui.editingBookId = '';
  state.ui.activeProjectId = '';
  state.ui.projectConfigOpen = false;
  state.ui.projectConfigId = '';
  state.ui.projectEditMode = false;
  state.ui.mindView = 'home';
  state.ui.mindEditMode = false;
}

function handleHardwareBack() {
  if (isPickerOpen()) {
    closePickerSheet();
    return true;
  }
  if (isModalOpen()) {
    dismissModal();
    return true;
  }
  if (kitchen.active) {
    closeKitchenMode();
    return true;
  }
  if (session.active && !session.minimized) {
    handleSessionClick('session-close', null, render);
    return true;
  }

  const tab = state.activeTab;

  // 01: Hoje (item editor -> config rotina -> hoje; notícias -> hoje)
  if (tab === '01') {
    if (state.ui.routineItemEditor) {
      state.ui.routineItemEditor = null;
      playSfx('tap_soft');
      render();
      return true;
    }
    if (state.ui.openRoutineDetailId) {
      state.ui.openRoutineDetailId = '';
      playSfx('tap_soft');
      render();
      return true;
    }
    if (state.ui.routineScreenOpen) {
      state.ui.routineScreenOpen = false;
      state.ui.routineEditMode = false;
      playSfx('tap_soft');
      render();
      return true;
    }
    if (state.subTabs.routine && state.subTabs.routine !== 'hoje') {
      state.subTabs.routine = 'hoje';
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
  }

  // 02: Dieta
  if (tab === '02' && state.subTabs.diet && state.subTabs.diet !== 'today') {
    state.subTabs.diet = 'today';
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
    return true;
  }

  // 03: Estudos
  if (tab === '03') {
    if (state.ui.activeCourseId) {
      state.ui.activeCourseId = '';
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
    if (state.subTabs.studies && state.subTabs.studies !== 'cursos' && state.subTabs.studies !== 'acervo') {
      state.subTabs.studies = 'cursos';
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
  }

  // 04: Treino
  if (tab === '04') {
    if (state.ui.workoutView) {
      state.ui.workoutView = '';
      playSfx('tap_soft');
      render();
      return true;
    }
    if (state.ui.openWorkoutSplitId) {
      state.ui.openWorkoutSplitId = '';
      state.ui.openWorkoutLoc = '';
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
    if (state.ui.openWorkoutGroupId) {
      state.ui.openWorkoutGroupId = '';
      state.ui.openWorkoutLoc = '';
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
  }

  // 05: Cadernos
  if (tab === '05') {
    const dv = state.ui.diaryView || 'shelf';
    if (dv === 'editor') {
      handleDiarioClick('doc-back', { dataset: {} }, render);
      return true;
    }
    if (dv === 'book-editor') {
      handleDiarioClick('diary-book-editor-cancel', { dataset: {} }, render);
      return true;
    }
    if (dv === 'book') {
      state.ui.diaryView = 'shelf';
      state.ui.openDiaryBookId = '';
      playSfx('tap_soft');
      render();
      return true;
    }
  }

  // 06: Projetos
  if (tab === '06') {
    if (state.ui.projectConfigOpen) {
      state.ui.projectConfigOpen = false;
      state.ui.projectConfigId = '';
      playSfx('tap_soft');
      render();
      return true;
    }
    if (state.ui.activeProjectId) {
      state.ui.activeProjectId = '';
      state.ui.projectEditMode = false;
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
    if (state.subTabs.projects && state.subTabs.projects !== 'ativos') {
      state.subTabs.projects = 'ativos';
      playSfx('tap_soft');
      saveState({ notify: false });
      render();
      return true;
    }
  }

  // 07: Vida
  if (tab === '07' && state.subTabs.vida === 'listas' && state.ui.openListId) {
    state.ui.openListId = '';
    playSfx('tap_soft');
    render();
    return true;
  }
  const openKey = { viagens: 'openTripId', relacoes: 'openPersonId', pessoas: 'openPersonId' }[state.subTabs.vida];
  if (tab === '07' && openKey && state.ui[openKey]) {
    state.ui[openKey] = '';
    playSfx('tap_soft');
    render();
    return true;
  }
  if (tab === '07' && state.subTabs.vida && state.subTabs.vida !== 'hoje') {
    const curSub = state.subTabs.vida;
    const ret = state.ui.vidaReturnTo;
    if ((ret === 'organizacao' || ret === 'extras') && curSub !== ret && curSub !== 'noticias') {
      state.subTabs.vida = ret;
      state.ui.vidaReturnTo = 'home';
    } else {
      state.subTabs.vida = 'hoje';
      if ((curSub === 'noticias' && ret !== 'vida') || curSub === 'organizacao' || curSub === 'extras' || (state.ui.navMode !== 'tabs' && ret !== 'vida')) {
        resetAllSubViews();
        state.activeTab = '01';
      }
    }
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
    return true;
  }

  // 08: Mente
  if (tab === '08' && state.ui.mindView && state.ui.mindView !== 'home') {
    state.ui.mindView = 'home';
    playSfx('tap_soft');
    render();
    return true;
  }

  // Fora de Hoje -> volta para o Hub de Hoje
  if (tab !== '01') {
    resetAllSubViews();
    state.activeTab = '01';
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
    return true;
  }

  return false;
}

function initHardwareBackNavigation() {
  // 1. Navegador e PWA: uma entrada a mais no histórico segura o Voltar dentro do app.
  // No aviso de saída ela não é reposta na hora: o segundo toque já sai.
  if (typeof window !== 'undefined' && window.history?.pushState) {
    const guard = () => { if (!window.history.state?.hollowBackGuard) window.history.pushState({ hollowBackGuard: true }, ''); };
    try {
      guard();
      window.addEventListener('popstate', () => {
        if (handleHardwareBack()) { guard(); return; }
        toast('Toque em Voltar de novo para sair.', '');
        setTimeout(guard, 2200);
      });
      window.addEventListener('pointerdown', guard, { passive: true });
    } catch (err) { logError('app.js:1319', err); }
  }

  // 2. App Android: a MainActivity chama isto no Voltar; `false` = pode ir para segundo plano.
  let askedAt = 0;
  window.hollowBack = () => {
    if (handleHardwareBack()) return true;
    if (Date.now() - askedAt < 2200) return false;
    askedAt = Date.now();
    toast('Toque em Voltar de novo para sair.', '');
    return true;
  };
}

/* -------------------- DELEGAÇÃO GLOBAL DE EVENTOS -------------------- */
const GLOBAL_CLICK_ACTIONS = {
  'close-modal': () => closeModal(),
  'go-home': () => {
    resetAllSubViews();
    state.subTabs.vida = 'hoje';
    state.activeTab = '01';
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'switch-group': (el) => {
    if (Date.now() < suppressNavClickUntil) return;
    const grp = NAV_GROUPS.find(g => g.id === el.dataset.group);
    if (!grp) return;
    resetAllSubViews();
    state.ui.groupLastTab = state.ui.groupLastTab || {};
    const savedTab = state.ui.groupLastTab[grp.id];
    const targetTab = grp.tabs.some(t => t.id === savedTab) ? savedTab : grp.defaultTab;
    state.activeTab = targetTab;
    playSfx('click');
    saveState();
    render();
  },
  'switch-tab': (el) => {
    if (Date.now() < suppressNavClickUntil) return;
    const nextTab = el.dataset.tab;
    if (!nextTab) return;
    resetAllSubViews();
    state.activeTab = nextTab;
    const grp = getGroupForTab(nextTab);
    if (grp) {
      state.ui.groupLastTab = state.ui.groupLastTab || {};
      state.ui.groupLastTab[grp.id] = nextTab;
    }
    playSfx('click');
    saveState();
    render();
  },
  'goto-tab-sub': (el) => {
    resetAllSubViews();
    if (el.dataset.tab) {
      state.activeTab = el.dataset.tab;
      const grp = getGroupForTab(el.dataset.tab);
      if (grp) {
        state.ui.groupLastTab = state.ui.groupLastTab || {};
        state.ui.groupLastTab[grp.id] = el.dataset.tab;
      }
    }
    if (el.dataset.mod === 'vida') state.ui.vidaReturnTo = 'home';
    if (el.dataset.mod && el.dataset.sub) state.subTabs[el.dataset.mod] = el.dataset.sub;
    playSfx('click');
    saveState();
    render();
  },
  'routine-sub': (el) => {
    state.subTabs.routine = el.dataset.sub;
    state.ui.openRoutineDetailId = '';
    state.ui.routineItemEditor = null;
    playSfx('click');
    saveState();
    render();
  },
  'water-quick-inc': () => {
    const cur = waterProgress(state.tracker);
    if (cur.done) { toast(`Água do dia completa: ${(cur.goalMl / 1000).toFixed(1).replace('.', ',')} L`, 'emerald'); return; }
    const next = addWaterMl(500, state.tracker);
    haptic(next.done ? 'success' : 'light');
    playSfx(next.done ? 'task_complete' : 'water_drop');
    saveState();
    render();
    toast(next.done ? `Água do dia completa: ${(next.goalMl / 1000).toFixed(1).replace('.', ',')} L` : `Água: ${next.label}`, next.done ? 'emerald' : '');
  }
};

const CLICK_HANDLERS = [
  handlePermissionsClick,
  handleSessionClick,
  handleKitchenClick,
  handleMusicClick,
  handleContatoClick,
  handleRevisaoClick,
  handleRotinaClick,
  handleCorpoGeralClick,
  handleNoticiasClick,
  handleAssistantClick,
  handleSaudeClick,
  handleDietaClick,
  handleEstudosClick,
  handleTreinoClick,
  handleMenteClick,
  handleDiarioClick,
  handleProjetosClick,
  handleVidaClick,
  handleSettingsClick
];

const CHANGE_HANDLERS = [
  handleRotinaChange,
  handleKitchenChange,
  handleDietaChange,
  handleTreinoChange,
  handleEstudosChange,
  handleDiarioChange,
  handleProjetosChange,
  handleVidaChange,
  handleFundosChange,
  handleMusicChange,
  handleSettingsChange
];

const INPUT_HANDLERS = [
  handleDiarioInput,
  handleProjetosInput,
  handleTreinoInput,
  handleDietaInput,
  handleMusicInput,
  handleFundosInput,
  handleSettingsInput
];

document.addEventListener('click', (event) => {
  if (event.target?.id === 'modal-backdrop') {
    dismissModal();
    return;
  }

  // No Android nativo, antes de abrir a câmera (inputs com capture), pede a permissão dela.
  // Escolher da galeria não precisa de permissão: o seletor do sistema dá acesso só ao arquivo.
  if (isNativeAndroid()) {
    const imgInput = event.target?.matches?.('input[type="file"][capture]')
      ? event.target
      : event.target?.closest?.('label')?.querySelector?.('input[type="file"][capture]');
    if (imgInput) {
      requestPhotosPermission({ silent: true }).catch(() => {});
    }
  }

  const el = event.target.closest('[data-action]');
  if (!el) return;

  const act = el.dataset.action;
  // Abrir as notícias de hoje já conta como lidas (senão o dia nunca fecharia em 100%).
  if (el.dataset.sub === 'noticias') state.news.lastReadDate = todayISO();
  if (GLOBAL_CLICK_ACTIONS[act]) {
    GLOBAL_CLICK_ACTIONS[act](el);
    return;
  }

  // Animação tátil na checkbox de avisos fora da rotina antes de re-renderizar (nunca some seco!)
  if (el.dataset.animateCheck === '1') {
    const chk = el.querySelector('.chk');
    const wrap = el.closest('.focus-chip-wrap');
    if (chk) {
      chk.classList.add('on', 'chk-anim');
      chk.textContent = '✓';
    }
    if (wrap) wrap.classList.add('chip-settling');
    setTimeout(() => {
      for (const handler of CLICK_HANDLERS) {
        if (handler(act, el, render)) return;
      }
    }, 240);
    return;
  }

  for (const handler of CLICK_HANDLERS) {
    if (handler(act, el, render)) return;
  }
});

document.addEventListener('change', (event) => {
  const el = event.target;
  if (!el?.dataset?.action) return;

  const act = el.dataset.action;
  for (const handler of CHANGE_HANDLERS) {
    if (handler(act, el, render)) return;
  }
});

document.addEventListener('input', (event) => {
  const el = event.target;
  if (!el?.dataset?.action) return;

  const act = el.dataset.action;
  for (const handler of INPUT_HANDLERS) {
    if (handler(act, el, render)) return;
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target?.dataset?.enterAction) {
    const act = event.target.dataset.enterAction;
    event.preventDefault();
    for (const handler of CLICK_HANDLERS) {
      if (handler(act, event.target, render)) return;
    }
    return;
  }
  if (event.key !== 'Escape') return;
  if (isModalOpen()) {
    dismissModal();
  } else if (kitchen.active) {
    closeKitchenMode();
  } else if (session.active) {
    handleSessionClick('session-close', null, render);
  }
});

/* -------------------- BOOTSTRAP -------------------- */
installGlobalErrorHandlers();
if ('serviceWorker' in navigator) {
  let reloading = false;
  // Só recarrega quando uma versão NOVA assume. Na primeira visita não havia controlador:
  // o SW assumir a página (clients.claim) não pode recarregar o app no meio do uso.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  });
}

/* -------------------- DADOS CORROMPIDOS / ARMAZENAMENTO INDISPONÍVEL -------------------- */
let spaceWarnedAt = 0;
let reserveWarned = false;
onStorageTrouble(({ reserved }) => {
  if (reserved) {
    if (!reserveWarned) toast('A memória do aparelho está quase cheia. Seus dados estão salvos, mas libere espaço.', 'amber');
    reserveWarned = true;
    return;
  }
  if (Date.now() - spaceWarnedAt < 30000) return;
  spaceWarnedAt = Date.now();
  toastUndo('Sem espaço: o que você muda agora não está sendo guardado.', () => exportBackupJson(), 'rose', 'Salvar backup');
});

async function handleStartupIssue() {
  const issue = getStartupIssue();
  if (!issue) return;

  if (issue.type === 'storage-unavailable') {
    toast('Armazenamento do navegador indisponível: nada será salvo nesta sessão.', 'rose');
    return;
  }

  if (issue.type === 'corrupt') {
    let savedCopy = false;
    try {
      await saveSnapshot('corrupt-startup', issue.raw);
      savedCopy = true;
    } catch (err) {
      console.error('HollowOS: não foi possível guardar a cópia dos dados corrompidos', err);
    }

    if (savedCopy) {
      resolveStartupIssue();
      openModal(
        'Dados salvos estavam corrompidos',
        `<div class="col" style="gap:8px">
          <p class="small">Não foi possível ler os dados salvos neste aparelho, então o HollowOS abriu com os dados iniciais.</p>
          <p class="small">Nada foi perdido: o conteúdo original foi guardado em <b>Configurações › Backup › Cópias automáticas</b> (pode ser baixado para recuperação manual).</p>
          <p class="small muted">Se você usa o Google Drive, use <b>Sincronizar</b> ou <b>Baixar</b> para recuperar a última versão da nuvem.</p>
        </div>`,
        `<button type="button" class="btn btn-primary" data-action="close-modal">Entendi</button>`,
        { noAutoFocus: true }
      );
      return;
    }

    // Sem como guardar a cópia: o original continua intacto no localStorage e a gravação segue bloqueada.
    openModal(
      'Dados salvos estavam corrompidos',
      `<div class="col" style="gap:8px">
        <p class="small">Não foi possível ler os dados salvos neste aparelho. Para não perdê-los, o HollowOS <b>não está salvando nada</b> por enquanto.</p>
        <p class="small">Baixe o arquivo original antes de continuar. Ao escolher "Começar do zero", os dados iniciais passam a ser salvos por cima.</p>
      </div>`,
      `<button type="button" class="btn btn-cyan" id="corrupt-download">↓ Baixar arquivo original</button>
       <button type="button" class="btn btn-rose" id="corrupt-start-fresh">Começar do zero</button>`,
      { noAutoFocus: true }
    );
    document.getElementById('corrupt-download')?.addEventListener('click', () => {
      saveFile(new Blob([issue.raw], { type: 'application/json' }), `hollowos_dados_corrompidos_${todayISO()}.json`).catch((err) => logError('app.js:corrupt', err));
    });
    document.getElementById('corrupt-start-fresh')?.addEventListener('click', () => {
      resolveStartupIssue();
      saveState({ immediate: true });
      closeModal();
      toast('Começando com os dados iniciais.', 'amber');
    });
  }
}

/** Aviso tocado: vai à tela do assunto, sem tirar a pessoa de uma sessão nem de um formulário aberto. */
function openNotificationTarget({ tab, sub, routine }) {
  if (!TAB_RENDERERS[tab] || session.active || kitchen.active || isModalOpen()) return;
  resetAllSubViews();
  state.activeTab = tab;
  if (tab === '07' && sub) state.subTabs.vida = sub;
  if (routine && state.routines.some((r) => r.id === routine)) Object.assign(state.ui, { activeRoutineId: routine, hojeRoutineExpanded: true, routineManualPickDate: todayISO() });
  saveState({ notify: false });
  render();
}
onNotificationOpen(openNotificationTarget);
navigator.serviceWorker?.addEventListener?.('message', (ev) => {
  if (ev.data?.type === 'open-from-notification') openNotificationTarget(ev.data.go);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    rolloverIfNeeded();
    quietSyncDrive(render);
  }
});
window.addEventListener('pageshow', rolloverIfNeeded);
window.addEventListener('online', () => quietSyncDrive(render));

checkRollover();
setImageCropper(openImageCropper);
setMultiImageCropper(openMultiImageCropper);
// Fotos reais dos pratos: fade-in suave ao carregar e fallback silencioso para o SVG se offline.
document.addEventListener('load', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && t.classList.contains('dish-real-photo')) {
    t.classList.add('is-loaded');
  }
}, true);
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && t.classList.contains('dish-real-photo')) {
    t.remove();
  }
}, true);
audioManager.init();
applyThemePreferences();
applyAppIconWeb(state.ui.appIcon);
initSwipeEngine();
initRowSwipeNavigation({
  state,
  navigate: (neighbor) => {
    pendingNavDir = neighbor.direction === 'next' ? 'forward' : 'back';
    resetAllSubViews();
    state.activeTab = neighbor.tab;
    if (neighbor.tab === '07' && neighbor.sub) {
      state.subTabs.vida = neighbor.sub;
      if (neighbor.groupId === 'hubs-vida') state.ui.vidaReturnTo = 'home';
    }
    const grp = getGroupForTab(neighbor.tab);
    if (grp) {
      state.ui.groupLastTab = state.ui.groupLastTab || {};
      state.ui.groupLastTab[grp.id] = neighbor.tab;
    }
    saveState({ notify: false });
    render();
  }
});
initThemedSelects();
initKeyboardFit();
initTouchFx();
initHardwareBackNavigation();
renderTopActions();
renderMusicMiniBar();
updateClock();
setInterval(updateClock, 15000);
startNotificationScheduler();
startDailyNewsScheduler(render);
render();
restoreActiveSessionIfAny();
applyPendingWidgetState(); // o widget pode ter pausado/pulado com o app fechado
refreshRoutineWidget(true); // widget da tela inicial volta ao estado real ao abrir o app
handleStartupIssue();
setDriveRenderFn(render);
// Depois da primeira tela: a sincronização não atrasa a abertura do app.
setTimeout(() => quietSyncDrive(render), 1500);
scheduleStartupUpdateCheck((info) => {
  dismissUpdate(info.latestVersion);
  toastUndo(`Nova versão v${info.latestVersion} disponível.`, () => {
    state.ui.settingsTab = 'sobre';
    openSettingsModal(render);
  }, 'cyan', 'Atualizar');
});

/* Imagens grandes (wallpaper, avatar, capas) ficam no IndexedDB: devolve ao estado e redesenha. */
async function pruneMediaSafely() {
  try {
    const raws = [];
    for (const it of await listSnapshots()) {
      const snap = await getSnapshot(it.id);
      if (snap?.raw) raws.push(snap.raw);
    }
    const removed = await pruneUnusedMedia(raws);
    if (removed) console.info(`HollowOS: ${removed} imagem(ns) sem uso removida(s) do IndexedDB`);
  } catch (err) {
    // Sem acesso às cópias de segurança: não arrisca apagar nada.
  }
}

restoreReserve()
  .then((used) => {
    if (used) {
      checkRollover();
      applyThemePreferences();
      render();
    }
    return hydrateStateMedia();
  })
  .then((restored) => {
    if (restored) {
      applyThemePreferences();
      render();
    }
  })
  .catch((err) => console.warn('HollowOS: falha ao restaurar imagens', err))
  .finally(() => setTimeout(pruneMediaSafely, 15000));

const draftTitle = formDraftTitle();
if (draftTitle) setTimeout(() => toast(`O que você escrevia em "${draftTitle}" está guardado: abra de novo para continuar.`, ''), 1200);

// No Android nativo, solicita permissões essenciais (notificações, imagens e localização) na primeira abertura
if (isNativeAndroid()) {
  setTimeout(() => { requestInitialMobilePermissions().catch(() => {}); }, 700);
}
