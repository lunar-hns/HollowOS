import { quietSyncDrive, setDriveRenderFn } from './services/drive.js';
import { logError, installGlobalErrorHandlers } from './services/logger.js';
import { state, saveState, checkRollover, getStartupIssue, resolveStartupIssue, hydrateStateMedia, pruneUnusedMedia, setScoreProvider, onStateSaved, onStorageTrouble, restoreReserve } from './state.js';
import { saveSnapshot, listSnapshots, getSnapshot, saveFile } from './services/localBackup.js';
import { getOrderedNavGroups, getGroupForTab, NAV_GROUPS, todayISO, uid, esc, plural, toast, toastUndo } from './utils.js';
import { icon } from './icons.js';
import { openModal, closeModal, dismissModal, isModalOpen, closePickerSheet, isPickerOpen, initThemedSelects, initKeyboardFit, formDraftTitle } from './ui.js';
import { applyThemePreferences, handleSettingsClick, handleSettingsChange, handleSettingsInput, exportBackupJson } from './services/settings.js';
import { handleSessionClick, session, restoreActiveSessionIfAny, startCustomSession, applyPendingWidgetState } from './services/session.js';
import { buildBodyMindSteps, buildStudySteps, getWorkoutModalityLabel } from './services/sessionBuilders.js';
import { refreshRoutineWidget } from './services/routineWidget.js';
import { startNotificationScheduler, scheduleNativeRemindersSoon, onNotificationOpen } from './services/notifications.js';
import { handlePermissionsClick, haptic, isNativeAndroid, requestInitialMobilePermissions, requestPhotosPermission } from './services/permissions.js';
import { initSwipeEngine, closeAllSwipes } from './services/swipe.js';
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
import { renderTrackerAndRoutines, renderTopGreeting, handleRotinaClick, handleRotinaChange, renderRoutineDock, bindRoutineTouchDrag } from './modules/rotina.js';
import { renderCorpoGeral, handleCorpoGeralClick } from './modules/corpoGeral.js';
import { renderNoticiasSection, handleNoticiasClick, startDailyNewsScheduler } from './modules/noticias.js';
import { handleSaudeClick } from './modules/saude.js';
import { renderDieta, handleDietaClick, handleDietaChange, handleDietaInput } from './modules/dieta.js';
import { renderEstudos, hydrateStudyPomodoro, handleEstudosClick, handleEstudosChange } from './modules/estudos.js';
import { renderTreino, hydrateTreinoView, handleTreinoClick, handleTreinoChange, handleTreinoInput } from './modules/treino.js';
import { hydrateVisibleExerciseGifs } from './services/exerciseDemos.js';
import { renderMente, handleMenteClick } from './modules/mente.js';
import { renderDiario, hydrateDiaryView, handleDiarioClick, handleDiarioChange, handleDiarioInput } from './modules/diario.js';
import { renderProjetos, handleProjetosClick, handleProjetosChange, handleProjetosInput } from './modules/projetos.js';
import { renderVida, handleVidaClick, handleVidaChange } from './modules/vida.js';
import { handleFundosChange, handleFundosInput } from './modules/fundos.js';
import { coverThemeOf } from './services/models/profileKit.js';
import { LIFE_MODULES } from './modules/mod/index.js';
import { homeQuickActions } from './modules/rotinaModais.js';
import { awardText, checkAwards } from './modules/mod/conquistas.js';
import { registerModules } from './services/registry.js';
import { dayItems, scoreOf, addWaterMl, waterProgress } from './services/dayPlan.js';
import { bindListEnter } from './modules/vidaGestao.js';
import { handleContatoClick } from './modules/contato.js';
import { handleRevisaoClick } from './modules/revisao.js';
import { morphInnerHTML } from './morph.js';
import { handleTabConfigClick } from './services/tabConfig.js';

/* -------------------- MAPA DE ABAS -------------------- */
function renderRotinaTab() {
  const rawSub = state.subTabs.routine || 'hoje';
  if (rawSub === 'noticias') return renderNoticiasSection(render);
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
  let themeId = '';
  if (state.activeTab === '07') {
    const rawSub = state.subTabs?.vida || '';
    if (['eu', 'perfil', 'autoconhecimento'].includes(rawSub)) {
      themeId = state.mods?.eu?.profile?.coverBg || 'azuma';
    } else if (['relacoes', 'pessoas'].includes(rawSub) && state.ui.openPersonId) {
      const person = (state.vida?.people || []).find((p) => p.id === state.ui.openPersonId);
      if (person) themeId = person.profile?.coverBg || 'azuma';
    } else if (['pet', 'pets'].includes(rawSub) && state.ui.openPetId) {
      const pet = (state.mods?.pet?.pets || []).find((p) => p.id === state.ui.openPetId);
      if (pet) themeId = pet.profile?.coverBg || 'amber';
    }
  }
  if (themeId) {
    const theme = coverThemeOf(themeId);
    root.setAttribute('data-profile-theme', 'on');
    root.style.setProperty('--profile-accent', theme.accent);
    root.style.setProperty('--profile-bg', theme.bg);
  } else {
    root.removeAttribute('data-profile-theme');
    root.style.removeProperty('--profile-accent');
    root.style.removeProperty('--profile-bg');
  }
}

function renderTopbarBrand() {
  const topbar = document.getElementById('app-topbar');
  const isClassic = state.ui.navMode === 'tabs';
  const isImmersiveProfile = state.activeTab === '07' && IMMERSIVE_VIDA_SUBS.has(state.subTabs?.vida || '');
  const hideTopbar = isImmersiveProfile;
  topbar?.classList.toggle('is-hidden', hideTopbar);
  topbar?.classList.toggle('is-minimal', !isClassic && !hideTopbar);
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
  if (!isClassic) {
    slot.innerHTML = `${renderTopGreeting()}<span id="drive-sync-badge" class="tiny mono hide-mob"></span>`;
    return;
  }
  const hour = new Date().getHours();
  const shift = hour >= 5 && hour < 12 ? 'Manhã' : (hour >= 12 && hour < 18 ? 'Tarde' : 'Noite');
  slot.innerHTML = `
    <div class="brand-mark" aria-hidden="true">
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
    <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="vida-search" aria-label="Buscar no app" title="Buscar">${icon('search', 15)}</button>
    <button type="button" class="btn btn-ghost btn-sm top-act-btn music-pill-btn" data-action="open-music-modal" aria-label="Som e música" title="Som & Música">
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

function renderWaterWidget() {
  // Hidratação agora vive no card interativo +500ml da tela Hoje (evita duplicação no cabeçalho)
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

function renderGroupSwitcher() {
  const grp = getGroupForTab(state.activeTab);
  const isHub = state.ui.navMode !== 'tabs';
  if (isHub) {
    if (state.activeTab === '01' || state.activeTab === '07') return '';
    const title = SINGLE_TAB_LABELS[state.activeTab] || grp?.label || '';
    return `
      <div class="hub-nav-bar is-single" role="navigation" aria-label="Voltar para Hoje">
        <button type="button" class="hub-back-btn" data-action="go-home" aria-label="Voltar para Hoje">${icon('chevronLeft', 16)}<span>Hoje</span></button>
        <span class="hub-nav-title">${esc(title)}</span>
      </div>
    `;
  }
  if (!grp || grp.tabs.length <= 1) return '';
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

/* -------------------- BOTÃO FLUTUANTE EXPANSÍVEL ESTILO WHATSAPP (FAB +) -------------------- */
let fabMenuOpen = false;

function getFabActions() {
  const tab = state.activeTab;

  if (tab === '01') {
    if (state.ui.routineItemEditor || state.ui.openRoutineDetailId) return [];
    return homeQuickActions();
  }

  if (tab === '02') {
    return [
      { action: 'meal-add', label: 'Nova refeição', ico: 'plus', tone: 'cyan' },
      { action: 'diet-dish-new', label: 'Criar prato', ico: 'utensils', tone: 'amber' },
      { action: 'shop-add', label: 'Item de compra', ico: 'check', tone: 'violet' }
    ];
  }

  if (tab === '03') {
    const items = [
      { action: 'study-open-session', label: 'Iniciar foco', ico: 'play', tone: 'accent' },
      { action: 'course-add', label: 'Novo curso', ico: 'book', tone: 'cyan' },
      { action: 'extra-add', label: 'Estudo extra', ico: 'sparkles', tone: 'amber' },
      { action: 'hobby-add', label: 'Novo hobby', ico: 'star', tone: 'violet' }
    ];
    if (state.ui.activeCourseId) {
      items.unshift({ action: 'subject-add', label: 'Nova matéria', ico: 'layers', tone: 'accent', dataset: { cid: state.ui.activeCourseId } });
    }
    return items.slice(0, 5);
  }

  if (tab === '04') {
    if (state.ui.workoutEditMode || state.ui.workoutView === 'exercises') return [];
    if (state.ui.workoutView === 'contents') {
      return [{ action: 'workout-link-add', label: 'Novo conteúdo', ico: 'link', tone: 'accent' }];
    }
    const openGroup = state.ui.openWorkoutGroupId || '';
    const openLoc = state.ui.openWorkoutLoc || '';
    const openSid = state.ui.openWorkoutSplitId || '';
    if (openLoc && openSid) {
      return [
        { action: 'workout-start-open', label: 'Começar treino', ico: 'play', tone: 'accent' },
        { action: 'open-music-modal', label: 'Som & Música', ico: 'music', tone: 'violet' }
      ];
    }
    if (openGroup) {
      return [
        { action: 'workout-start-today', label: 'Treino de hoje', ico: 'play', tone: 'accent' },
        { action: 'open-music-modal', label: 'Som & Música', ico: 'music', tone: 'violet' }
      ];
    }
    return [
      { action: 'workout-start-today', label: 'Começar treino de hoje', ico: 'play', tone: 'accent' },
      { action: 'workout-open-exercises', label: 'Exercícios', ico: 'dumbbell', tone: 'cyan' },
      { action: 'open-music-modal', label: 'Som & Música', ico: 'music', tone: 'violet' }
    ];
  }

  if (tab === '05') {
    const dv = state.ui.diaryView || 'shelf';
    if (dv === 'editor' || dv === 'book-editor') return [];
    if (dv === 'book') {
      return [
        { action: 'diary-new-page', label: 'Nova página', ico: 'notebook', tone: 'accent', dataset: state.ui.openDiaryBookId ? { book: state.ui.openDiaryBookId } : {} },
        { action: 'diary-book-edit-page', label: 'Personalizar capa', ico: 'edit', tone: 'violet' },
        { action: 'open-music-modal', label: 'Som & Música', ico: 'music', tone: 'amber' }
      ];
    }
    return [
      { action: 'diary-book-create-page', label: 'Novo caderno', ico: 'plus', tone: 'accent' },
      { action: 'diary-new-page', label: 'Nova página', ico: 'notebook', tone: 'cyan' },
      { action: 'open-music-modal', label: 'Som & Música', ico: 'music', tone: 'amber' }
    ];
  }

  if (tab === '06') {
    if (state.ui.projectConfigOpen) return [];
    const items = [
      { action: 'inbox-add', label: 'Tarefa na Caixa', ico: 'check', tone: 'accent' },
      { action: 'prj-config-new', label: 'Novo projeto', ico: 'folder', tone: 'cyan' },
      { action: 'idea-add', label: 'Nova ideia', ico: 'sparkles', tone: 'amber' }
    ];
    return items;
  }

  if (tab === '07') {
    return [
      { action: 'ev-add', label: 'Novo evento', ico: 'calendar', tone: 'accent' },
      { action: 'dinheiro-novo', label: 'Anotar gasto', ico: 'wallet', tone: 'amber', dataset: { type: 'saida' } },
      { action: 'vg-goal-add', label: 'Nova meta', ico: 'target', tone: 'cyan' },
      { action: 'media-search-add', label: 'Livro, filme, série…', ico: 'book', tone: 'cyan' },
      { action: 'med-add', label: 'Novo remédio', ico: 'heart', tone: 'rose' },
      { action: 'sleep-log-open', label: 'Registrar sono', ico: 'moon', tone: 'violet' }
    ];
  }

  if (tab === '08') {
    return [
      { action: 'mind-breath-add', label: 'Nova respiração', ico: 'activity', tone: 'accent' },
      { action: 'mind-video-add', label: 'Novo vídeo', ico: 'play', tone: 'cyan' },
      { action: 'open-music-modal', label: 'Som & Música', ico: 'music', tone: 'violet' },
      { action: 'sleep-log-open', label: 'Registrar sono', ico: 'moon', tone: 'amber' }
    ];
  }

  return [];
}

function closeFabMenu() {
  if (!fabMenuOpen) return;
  fabMenuOpen = false;
  const fab = document.getElementById('app-fab');
  const menu = document.getElementById('fab-menu');
  const backdrop = document.getElementById('fab-backdrop');
  if (fab) {
    fab.classList.remove('is-open');
    fab.setAttribute('aria-expanded', 'false');
  }
  if (menu) menu.classList.add('hidden');
  if (backdrop) backdrop.classList.add('hidden');
}

function openFabMenu() {
  const actions = getFabActions();
  if (!actions.length) return;
  const fab = document.getElementById('app-fab');
  const menu = document.getElementById('fab-menu');
  const backdrop = document.getElementById('fab-backdrop');
  if (!fab || !menu || !backdrop) return;

  fabMenuOpen = true;
  menu.innerHTML = actions.map((item, idx) => {
    const attrs = item.dataset
      ? Object.entries(item.dataset).filter(([, v]) => v).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')
      : '';
    return `
      <button
        type="button"
        role="menuitem"
        class="fab-item fab-tone-${esc(item.tone || 'accent')}"
        style="--fab-i:${actions.length - 1 - idx}"
        data-action="${esc(item.action)}"
        data-fab-item="1"
        ${attrs}
      >
        <span class="fab-item-lbl">${esc(item.label)}</span>
        <span class="fab-item-ico" aria-hidden="true">${icon(item.ico || 'plus', 17)}</span>
      </button>
    `;
  }).join('');

  fab.classList.add('is-open');
  fab.setAttribute('aria-expanded', 'true');
  backdrop.classList.remove('hidden');
  menu.classList.remove('hidden');
}

function toggleFabMenu() {
  if (fabMenuOpen) {
    playSfx('panel_close');
    closeFabMenu();
  } else {
    playSfx('panel_open');
    openFabMenu();
  }
}

function renderFab() {
  const fab = document.getElementById('app-fab');
  if (!fab) return;
  const actions = getFabActions();
  if (fabMenuOpen && actions.length) return; // redesenho em segundo plano (notícias, sincronização) não fecha o menu na cara
  closeFabMenu();
  if (!actions.length) {
    fab.classList.add('hidden');
    return;
  }
  Object.keys(fab.dataset).forEach((k) => { delete fab.dataset[k]; });
  // O botão flutuante (+) foi removido da tela para nunca cobrir listas ou cards.
  fab.classList.add('hidden');
}

let lastRenderedTabKey = '';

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
  renderWaterWidget();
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
    // Mesma tela: reconcilia (só o que mudou). Treino e Cadernos anexam eventos direto nos
    // elementos (editor, arrastar exercícios), então continuam sendo recriados por inteiro.
    if (isSameTab && MORPH_TABS.has(state.activeTab)) morphInnerHTML(main, renderGroupSwitcher() + tabHtml(renderTab));
    else main.innerHTML = renderGroupSwitcher() + tabHtml(renderTab);
    restoreDirtyFields(main, dirtyFields);
    restoreFocus(main, focusSnap);
    hydrateVisibleExerciseGifs(main);
    hydrateDiaryView(main, render);
    if (state.activeTab === '03' || (state.activeTab === '07' && state.subTabs?.vida === 'pomodoro')) hydrateStudyPomodoro(render);
    if (state.activeTab === '04') hydrateTreinoView(main, render);
    if (state.activeTab === '01' && state.ui.routineScreenOpen && state.ui.routineEditMode) bindRoutineTouchDrag(main, render);

    if (!isSameTab) {
      lastRenderedTabKey = tabKey;
      window.scrollTo(0, 0);
      main.classList.remove('view-enter');
      void main.offsetWidth;
      main.classList.add('view-enter');
    } else if (prevScrollY > 0) {
      window.scrollTo(0, prevScrollY);
    }
  }
  renderFab();
  renderRoutineDock(session);
}

/* -------------------- MODAIS GLOBAIS DA TOPBAR: SELETOR DE TIMERS -------------------- */
function openSessionPickerModal(step = 'root', ctx = {}) {
  const renderModalContent = () => {
    // PASSO 1: RAIZ (ROTINAS EM DESTAQUE NO TOPO + CATEGORIAS CLARAS SEM ALONGAMENTO)
    if (step === 'root') {
      const routineButtons = (state.routines || []).map(routine => {
        const icoName = routine.icon || (/manh/i.test(routine.name) ? 'sun' : (/noit/i.test(routine.name) ? 'moon' : (/foco/i.test(routine.name) ? 'target' : 'layers')));
        const breakTag = Number(routine.breakSec) > 0 ? ` · pausa ${routine.breakSec >= 60 ? `${Math.round(routine.breakSec / 60)}m` : `${routine.breakSec}s`}` : '';
        return `
          <button
            type="button"
            class="session-routine-hero-btn"
            data-action="session-start-routine"
            data-id="${esc(routine.id)}"
          >
            <span class="session-rt-ico">${icon(icoName, 18)}</span>
            <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
              <strong class="small trunc-1">${esc(routine.name)}</strong>
              <span class="tiny dim">${plural(routine.tasks.length, 'item', 'itens')}${esc(breakTag)}</span>
            </span>
            <span class="tiny mono primary bold">${icon('play', 12)}</span>
          </button>
        `;
      }).join('');

      openModal(
        'Iniciar Timer',
        `
          <div class="col" style="gap:14px">
            <button type="button" class="rt-day-hero" data-action="session-start-dayrun">
              <span class="rt-day-hero-ico">${icon('sparkles', 16)}</span>
              <span class="col flex-1" style="gap:1px;min-width:0">
                <strong class="small trunc-1">Resolver o dia</strong>
                <span class="tiny muted trunc-1">Puxa tudo que falta hoje passo a passo</span>
              </span>
              <span class="tiny mono primary bold">${icon('play', 12)}</span>
            </button>

            <div class="col" style="gap:7px">
              <div class="label mb-0">Rotinas</div>
              <div class="col" style="gap:6px">
                ${routineButtons || `<p class="tiny muted">Nenhuma rotina criada ainda.</p>`}
              </div>
            </div>

            <div class="col" style="gap:7px">
              <div class="label mb-0">Atividades</div>
              <div class="session-mode-grid">
                <button type="button" class="session-mode-card" id="sp-go-workout">
                  <span class="sm-ico">${icon('dumbbell', 16)}</span>
                  <div class="session-mode-body">
                    <div class="session-mode-title">Treino</div>
                  </div>
                </button>

                <button type="button" class="session-mode-card" id="sp-go-study">
                  <span class="sm-ico">${icon('book', 16)}</span>
                  <div class="session-mode-body">
                    <div class="session-mode-title">Estudos</div>
                  </div>
                </button>

                <button type="button" class="session-mode-card" id="sp-go-mind">
                  <span class="sm-ico">${icon('sparkles', 16)}</span>
                  <div class="session-mode-body">
                    <div class="session-mode-title">Respiração & Mente</div>
                  </div>
                </button>

                <button type="button" class="session-mode-card" id="sp-go-focus">
                  <span class="sm-ico">${icon('clock', 16)}</span>
                  <div class="session-mode-body">
                    <div class="session-mode-title">Timer Livre</div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        `,
        '',
        { noAutoFocus: true }
      );

      document.getElementById('sp-go-workout')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('workout-group'); });
      document.getElementById('sp-go-study')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('study-course'); });
      document.getElementById('sp-go-mind')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('mind-pick'); });
      document.getElementById('sp-go-focus')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('focus-pick'); });
      return;
    }

    // TREINO -> PASSO 1: ESCOLHER GRUPO
    if (step === 'workout-group') {
      const locs = state.workout?.locations || {};
      const keys = Object.keys(locs);
      openModal(
        'Treino · Escolha o grupo',
        `
          <div class="col" style="gap:8px">
            <button type="button" class="btn btn-xs btn-ghost" style="align-self:flex-start" id="sp-back">${icon('chevronLeft', 14)} Voltar</button>
            ${keys.map(k => {
              const loc = locs[k];
              const lbl = loc?.label || getWorkoutModalityLabel(k);
              const count = (loc?.splits || []).length;
              return `
                <button type="button" class="session-routine-hero-btn" data-sp-loc="${esc(k)}">
                  <span class="session-rt-ico">${icon(loc?.icon || 'dumbbell', 18)}</span>
                  <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                    <strong class="small trunc-1">${esc(lbl)}</strong>
                    <span class="tiny dim">${plural(count, 'treino', 'treinos')}</span>
                  </span>
                  <span class="dim">${icon('chevronRight', 15)}</span>
                </button>
              `;
            }).join('')}
          </div>
        `,
        '',
        { noAutoFocus: true }
      );
      document.getElementById('sp-back')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('root'); });
      document.querySelectorAll('[data-sp-loc]').forEach(btn => {
        btn.addEventListener('click', () => {
          playSfx('tap_soft');
          openSessionPickerModal('workout-split', { loc: btn.dataset.spLoc });
        });
      });
      return;
    }

    // TREINO -> PASSO 2: ESCOLHER TREINO DO GRUPO
    if (step === 'workout-split') {
      const loc = ctx.loc || 'academia';
      const locObj = state.workout?.locations?.[loc];
      const splits = locObj?.splits || [];
      openModal(
        `${locObj?.label || getWorkoutModalityLabel(loc)} · Treino`,
        `
          <div class="col" style="gap:8px">
            <button type="button" class="btn btn-xs btn-ghost" style="align-self:flex-start" id="sp-back">${icon('chevronLeft', 14)} Grupos</button>
            ${splits.map(sp => `
              <button type="button" class="session-routine-hero-btn" data-sp-split="${esc(sp.id)}">
                <span class="session-rt-ico">${icon('play', 15)}</span>
                <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                  <strong class="small trunc-1">${esc(sp.name)}</strong>
                  <span class="tiny dim">${plural((sp.exercises || []).length, 'exercício', 'exercícios')}</span>
                </span>
                <span class="tiny mono primary bold">Iniciar</span>
              </button>
            `).join('') || `<p class="tiny muted">Nenhum treino neste grupo.</p>`}
          </div>
        `,
        '',
        { noAutoFocus: true }
      );
      document.getElementById('sp-back')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('workout-group'); });
      document.querySelectorAll('[data-sp-split]').forEach(btn => {
        btn.addEventListener('click', () => {
          const splitId = btn.dataset.spSplit;
          const steps = buildBodyMindSteps([{ type: 'workout_auto', loc, splitId }]);
          closeModal();
          if (!steps.length) return toast('Este treino não tem exercícios ainda.', 'amber');
          const sp = splits.find(s => s.id === splitId);
          startCustomSession({
            mode: 'workout',
            refId: splitId,
            title: sp ? sp.name : 'Treino',
            steps
          });
        });
      });
      return;
    }

    // ESTUDOS -> PASSO 1: ESCOLHER CURSO OU FOCO LIVRE
    if (step === 'study-course') {
      const courses = state.courses || [];
      openModal(
        'Estudos · Escolha o assunto',
        `
          <div class="col" style="gap:8px">
            <button type="button" class="btn btn-xs btn-ghost" style="align-self:flex-start" id="sp-back">${icon('chevronLeft', 14)} Voltar</button>
            <button type="button" class="session-routine-hero-btn" data-sp-cid="">
              <span class="session-rt-ico">${icon('sparkles', 16)}</span>
              <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                <strong class="small">Estudo Livre</strong>
                <span class="tiny dim">Sem curso vinculado</span>
              </span>
              <span class="dim">${icon('chevronRight', 15)}</span>
            </button>
            ${courses.map(c => `
              <button type="button" class="session-routine-hero-btn" data-sp-cid="${esc(c.id)}">
                <span class="session-rt-ico">${icon('book', 16)}</span>
                <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                  <strong class="small trunc-1">${esc(c.name)}</strong>
                  <span class="tiny dim">${plural((c.subjects || []).length, 'matéria', 'matérias')}</span>
                </span>
                <span class="dim">${icon('chevronRight', 15)}</span>
              </button>
            `).join('')}
          </div>
        `,
        '',
        { noAutoFocus: true }
      );
      document.getElementById('sp-back')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('root'); });
      document.querySelectorAll('[data-sp-cid]').forEach(btn => {
        btn.addEventListener('click', () => {
          playSfx('tap_soft');
          openSessionPickerModal('study-mode', { courseId: btn.dataset.spCid || '' });
        });
      });
      return;
    }

    // ESTUDOS -> PASSO 2: ESCOLHER TEMPO / RITMO
    if (step === 'study-mode') {
      const course = (state.courses || []).find(c => c.id === ctx.courseId) || null;
      const modes = [
        { id: 'sprint', label: 'Sprint 15 min', sub: '15m foco + 3m pausa' },
        { id: 'pomodoro', label: 'Pomodoro 25 min', sub: '25m foco + 5m pausa' },
        { id: 'deep', label: 'Deep 50 min', sub: '50m foco + 10m pausa' },
        { id: 'free', label: 'Cronômetro Livre', sub: 'Sem limite de tempo' }
      ];
      openModal(
        `${course ? course.name : 'Estudo Livre'} · Ritmo`,
        `
          <div class="col" style="gap:8px">
            <button type="button" class="btn btn-xs btn-ghost" style="align-self:flex-start" id="sp-back">${icon('chevronLeft', 14)} Assuntos</button>
            ${modes.map(m => `
              <button type="button" class="session-routine-hero-btn" data-sp-smode="${m.id}">
                <span class="session-rt-ico">${icon('play', 15)}</span>
                <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                  <strong class="small">${m.label}</strong>
                  <span class="tiny dim">${m.sub}</span>
                </span>
                <span class="tiny mono primary bold">Iniciar</span>
              </button>
            `).join('')}
          </div>
        `,
        '',
        { noAutoFocus: true }
      );
      document.getElementById('sp-back')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('study-course'); });
      document.querySelectorAll('[data-sp-smode]').forEach(btn => {
        btn.addEventListener('click', () => {
          const steps = buildStudySteps({
            courseId: ctx.courseId || '',
            subjectId: '',
            mode: btn.dataset.spSmode || 'pomodoro'
          });
          closeModal();
          startCustomSession({
            mode: 'study',
            refId: ctx.courseId || 'free',
            title: course ? course.name : 'Estudos',
            steps
          });
        });
      });
      return;
    }

    // MENTE -> ESCOLHER PRÁTICA
    if (step === 'mind-pick') {
      const patterns = state.workout?.mind?.breathingPatterns || [];
      openModal(
        'Respiração & Mente',
        `
          <div class="col" style="gap:8px">
            <button type="button" class="btn btn-xs btn-ghost" style="align-self:flex-start" id="sp-back">${icon('chevronLeft', 14)} Voltar</button>
            <button type="button" class="session-routine-hero-btn" id="sp-mind-free">
              <span class="session-rt-ico">${icon('sparkles', 16)}</span>
              <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                <strong class="small">Meditação Livre</strong>
                <span class="tiny dim">Cronômetro aberto</span>
              </span>
              <span class="tiny mono primary bold">Iniciar</span>
            </button>
            ${patterns.map(pat => `
              <button type="button" class="session-routine-hero-btn" data-sp-pat="${esc(pat.id)}">
                <span class="session-rt-ico">${icon('activity', 16)}</span>
                <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
                  <strong class="small trunc-1">${esc(pat.name)}</strong>
                  <span class="tiny dim">${pat.inhale}·${pat.hold1}·${pat.exhale}${pat.hold2 ? `·${pat.hold2}` : ''} · ${pat.cycles} ciclos</span>
                </span>
                <span class="tiny mono primary bold">Iniciar</span>
              </button>
            `).join('')}
          </div>
        `,
        '',
        { noAutoFocus: true }
      );
      document.getElementById('sp-back')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('root'); });
      document.getElementById('sp-mind-free')?.addEventListener('click', () => {
        closeModal();
        startCustomSession({
          mode: 'mind',
          refId: 'free',
          title: 'Meditação Livre',
          steps: [{ id: 'mind_free', kind: 'mind-free', badge: 'Meditação', title: 'Meditação Livre', stopwatch: true }]
        });
      });
      document.querySelectorAll('[data-sp-pat]').forEach(btn => {
        btn.addEventListener('click', () => {
          const pat = patterns.find(p => p.id === btn.dataset.spPat);
          if (!pat) return;
          closeModal();
          startCustomSession({
            mode: 'mind',
            refId: pat.id,
            title: pat.name,
            steps: [{ id: pat.id, kind: 'breathing', badge: 'Respiração', title: pat.name, pattern: pat }]
          });
        });
      });
      return;
    }

    // TIMER LIVRE -> ESCOLHER DURAÇÃO
    if (step === 'focus-pick') {
      const presets = [
        { min: 10, label: '10 minutos' },
        { min: 15, label: '15 minutos' },
        { min: 25, label: '25 minutos' },
        { min: 45, label: '45 minutos' },
        { min: 0, label: 'Cronômetro livre' }
      ];
      openModal(
        'Timer Livre',
        `
          <div class="col" style="gap:8px">
            <button type="button" class="btn btn-xs btn-ghost" style="align-self:flex-start" id="sp-back">${icon('chevronLeft', 14)} Voltar</button>
            ${presets.map(p => `
              <button type="button" class="session-routine-hero-btn" data-sp-min="${p.min}">
                <span class="session-rt-ico">${icon('clock', 16)}</span>
                <strong class="small flex-1" style="text-align:left">${p.label}</strong>
                <span class="tiny mono primary bold">Iniciar</span>
              </button>
            `).join('')}
          </div>
        `,
        '',
        { noAutoFocus: true }
      );
      document.getElementById('sp-back')?.addEventListener('click', () => { playSfx('tap_soft'); openSessionPickerModal('root'); });
      document.querySelectorAll('[data-sp-min]').forEach(btn => {
        btn.addEventListener('click', () => {
          const mins = Number(btn.dataset.spMin) || 0;
          closeModal();
          startCustomSession({
            mode: 'focus',
            refId: 'timer_free',
            title: mins > 0 ? `Foco ${mins}m` : 'Timer Livre',
            steps: [{
              id: uid('ft'),
              kind: 'routine',
              title: mins > 0 ? `Foco · ${mins} min` : 'Foco Livre',
              durationSec: mins * 60,
              stopwatch: mins === 0
            }]
          });
        });
      });
    }
  };

  renderModalContent();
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
  if (fabMenuOpen) {
    closeFabMenu();
    return true;
  }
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
  },
  'open-session-picker': () => openSessionPickerModal(),
  'fab-toggle': () => toggleFabMenu()
};

const CLICK_HANDLERS = [
  handlePermissionsClick,
  handleTabConfigClick,
  handleSessionClick,
  handleKitchenClick,
  handleMusicClick,
  handleContatoClick,
  handleRevisaoClick,
  handleRotinaClick,
  handleCorpoGeralClick,
  handleNoticiasClick,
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
  if (event.target?.id === 'fab-backdrop') {
    closeFabMenu();
    return;
  }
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

  if (el.dataset.fabItem === '1') {
    closeFabMenu();
    haptic('light');
  } else if (el.dataset.fab === '1') {
    haptic('medium');
  } else if (fabMenuOpen) {
    closeFabMenu();
  }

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
  if (fabMenuOpen) {
    closeFabMenu();
  } else if (isModalOpen()) {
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
audioManager.init();
applyThemePreferences();
initSwipeEngine();
initThemedSelects();
initKeyboardFit();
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
