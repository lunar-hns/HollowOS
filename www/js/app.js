import { state, saveState, checkRollover } from './state.js';
import { getOrderedNavItems, uid, esc, toast } from './utils.js';
import { icon } from './icons.js';
import { openModal, closeModal, isModalOpen } from './ui.js';
import { applyThemePreferences, handleDriveClick, handleDriveChange, handleDriveInput } from './services/drive.js';
import { handleSessionClick, session } from './services/session.js';
import { startNotificationScheduler } from './services/notifications.js';
import { playSfx } from './services/sound.js';
import {
  renderMusicMiniBar,
  handleMusicClick,
  handleMusicChange,
  handleMusicInput,
  isMusicPlaying
} from './services/musicPlayer.js';
import { kitchen, closeKitchenMode, handleKitchenClick, handleKitchenChange } from './services/kitchen.js';
import { renderTrackerAndRoutines, handleRotinaClick } from './modules/rotina.js';
import { renderNoticiasSection, handleNoticiasClick, startDailyNewsScheduler } from './modules/noticias.js';
import { handleSaudeClick } from './modules/saude.js';
import { renderDieta, handleDietaClick, handleDietaChange, handleDietaInput } from './modules/dieta.js';
import { renderEstudos, handleEstudosClick, handleEstudosChange } from './modules/estudos.js';
import { renderTreino, handleTreinoClick, handleTreinoChange, handleTreinoInput } from './modules/treino.js';
import { renderDiario, handleDiarioClick, handleDiarioChange, handleDiarioInput } from './modules/diario.js';
import { renderProjetos, handleProjetosClick } from './modules/projetos.js';
import { renderVida, handleVidaClick, handleVidaChange } from './modules/vida.js';
import { openGuideModal, handleGuiaClick, handleGuiaChange, isGuideOpen, closeGuideOverlay } from './modules/guia.js';
import { handleContatoClick } from './modules/contato.js';
import { tabGearButton, handleTabConfigClick } from './services/tabConfig.js';

/* -------------------- MAPA DE ABAS -------------------- */
function renderRotinaTab() {
  const rawSub = state.subTabs.routine || 'hoje';
  const sub = ['hoje', 'semana', 'noticias', 'stats'].includes(rawSub) ? rawSub : 'hoje';
  const subNav = `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões da aba Início">
        <button type="button" role="tab" aria-selected="${sub === 'hoje'}" class="sub-tab ${sub === 'hoje' ? 'active' : ''}" data-action="routine-sub" data-sub="hoje">Hoje</button>
        <button type="button" role="tab" aria-selected="${sub === 'semana'}" class="sub-tab ${sub === 'semana' ? 'active' : ''}" data-action="routine-sub" data-sub="semana">Semana</button>
        <button type="button" role="tab" aria-selected="${sub === 'noticias'}" class="sub-tab ${sub === 'noticias' ? 'active' : ''}" data-action="routine-sub" data-sub="noticias">Notícias</button>
        <button type="button" role="tab" aria-selected="${sub === 'stats'}" class="sub-tab ${sub === 'stats' ? 'active' : ''}" data-action="routine-sub" data-sub="stats">Estatísticas</button>
      </div>
      ${tabGearButton('01')}
    </div>
  `;

  if (sub === 'noticias') return subNav + renderNoticiasSection(render);
  if (sub === 'semana') return subNav + renderTrackerAndRoutines('semana');
  if (sub === 'stats') return subNav + renderTrackerAndRoutines('stats');
  return subNav + renderTrackerAndRoutines('hoje');
}

const TAB_RENDERERS = {
  '01': renderRotinaTab,
  '02': renderDieta,
  '03': renderEstudos,
  '04': renderTreino,
  '05': renderDiario,
  '06': renderProjetos,
  '07': () => renderVida(render)
};

/* -------------------- TOPBAR & NAVEGAÇÃO -------------------- */
function renderTopActions() {
  const bar = document.getElementById('top-actions-bar');
  if (!bar) return;
  const playing = isMusicPlaying();
  bar.innerHTML = `
    <button type="button" class="btn btn-primary btn-sm" data-action="open-session-picker" aria-label="Iniciar sessão">${icon('play', 12)} <span class="hide-md">Sessão</span></button>
    <button type="button" class="btn btn-ghost btn-sm music-pill-btn" data-action="open-music-modal" aria-label="Música Lo-fi e Som" title="Música Lo-fi & Som">
      <span id="top-music-eq" class="eq-bars ${playing ? 'playing primary' : ''}" aria-hidden="true"><span></span><span></span><span></span></span>
      <span class="hide-md">Som</span>
    </button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="open-quick-dump" aria-label="Quick Dump para Inbox" title="Quick Dump">${icon('plus', 13)} <span class="hide-md">Dump</span></button>
    <button type="button" class="btn btn-ghost btn-sm hide-mob" data-action="open-impulse-modal" aria-label="Freio de impulso" title="Freio de Impulso">${icon('shield', 13)}</button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="open-drive-modal" aria-label="Configurações" title="Configurações">${icon('settings', 13)}</button>
  `;
}

function updateClock() {
  const now = new Date();
  const hour = now.getHours();
  const shift = hour >= 5 && hour < 12 ? 'Manhã' : (hour >= 12 && hour < 18 ? 'Tarde' : 'Noite');

  const clockEl = document.getElementById('top-clock');
  const shiftEl = document.getElementById('top-shift');

  if (clockEl) {
    clockEl.textContent = `${String(hour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
  if (shiftEl) shiftEl.textContent = shift;
}

function renderWaterWidget() {
  const blocks = Math.max(0, Math.min(6, Number(state.tracker.waterBlocks) || 0));
  const litersText = `${(blocks * 0.5).toFixed(1)}L`;
  const label = document.getElementById('top-water-label');
  const wrap = document.getElementById('top-water-blocks');
  const quickLbl = document.getElementById('top-water-quick-lbl');

  if (label) {
    label.textContent = litersText;
    label.classList.toggle('full', blocks >= 6);
  }
  if (quickLbl) {
    quickLbl.textContent = `💧 ${litersText}`;
  }
  if (wrap) {
    wrap.innerHTML = Array.from({ length: 6 }, (_, i) => `
      <button
        type="button"
        class="w-block ${i < blocks ? 'on' : ''}"
        data-action="set-water"
        data-idx="${i + 1}"
        aria-label="Definir água para ${(i + 1) * 0.5}L"
        aria-pressed="${i < blocks}"
        title="${(i + 1) * 0.5}L"
      ></button>
    `).join('');
  }
}

let suppressNavClickUntil = 0;

function reorderNavTabs(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return;
  const order = getOrderedNavItems(state.ui.navOrder).map(i => i.id);
  const fromIdx = order.indexOf(fromId);
  const toIdx = order.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = order.splice(fromIdx, 1);
  order.splice(toIdx, 0, moved);
  state.ui.navOrder = order;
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
      const btn = e.target.closest('.nav-tab[data-tab]');
      if (!btn) return;
      dragId = btn.dataset.tab;
      btn.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragId);
      }
    });

    desk.addEventListener('dragover', (e) => {
      const btn = e.target.closest('.nav-tab[data-tab]');
      if (!btn || !dragId || btn.dataset.tab === dragId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      desk.querySelectorAll('.nav-tab.drag-over').forEach(el => el.classList.remove('drag-over'));
      btn.classList.add('drag-over');
    });

    desk.addEventListener('dragleave', (e) => {
      const btn = e.target.closest('.nav-tab[data-tab]');
      if (btn) btn.classList.remove('drag-over');
    });

    desk.addEventListener('drop', (e) => {
      const btn = e.target.closest('.nav-tab[data-tab]');
      if (!btn || !dragId) return;
      e.preventDefault();
      const targetId = btn.dataset.tab;
      desk.querySelectorAll('.nav-tab.drag-over, .nav-tab.dragging').forEach(el => {
        el.classList.remove('drag-over');
        el.classList.remove('dragging');
      });
      if (dragId !== targetId) {
        suppressNavClickUntil = Date.now() + 250;
        reorderNavTabs(dragId, targetId);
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

  // Mobile: segure por 320ms e arraste para reordenar
  const mob = document.getElementById('mobile-nav');
  if (mob && !mob.dataset.dndReady) {
    mob.dataset.dndReady = '1';
    let holdTimer = null;
    let dragId = null;
    let hoverId = null;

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
      const btn = e.target.closest('.mob-tab[data-tab]');
      if (!btn) return;
      const startId = btn.dataset.tab;
      holdTimer = setTimeout(() => {
        dragId = startId;
        btn.classList.add('dragging');
        playSfx('click');
        if (navigator.vibrate) navigator.vibrate(25);
      }, 320);
    }, { passive: true });

    mob.addEventListener('touchmove', (e) => {
      if (!dragId) {
        if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        return;
      }
      e.preventDefault();
      const touch = e.touches?.[0];
      if (!touch) return;
      const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest?.('.mob-tab[data-tab]');
      mob.querySelectorAll('.mob-tab.drag-over').forEach(el => el.classList.remove('drag-over'));
      if (target && target.dataset.tab !== dragId) {
        hoverId = target.dataset.tab;
        target.classList.add('drag-over');
      } else {
        hoverId = null;
      }
    }, { passive: false });

    mob.addEventListener('touchend', () => {
      if (dragId && hoverId && dragId !== hoverId) {
        suppressNavClickUntil = Date.now() + 300;
        reorderNavTabs(dragId, hoverId);
      } else if (dragId) {
        suppressNavClickUntil = Date.now() + 250;
      }
      clearMobDrag();
    });

    mob.addEventListener('touchcancel', clearMobDrag);
  }
}

function renderNav() {
  const ordered = getOrderedNavItems(state.ui.navOrder);
  const desk = document.getElementById('desktop-nav');
  const mob = document.getElementById('mobile-nav');

  if (desk) {
    desk.innerHTML = ordered.map(item => `
      <button
        type="button"
        class="nav-tab ${state.activeTab === item.id ? 'active' : ''}"
        draggable="true"
        data-action="switch-tab"
        data-tab="${item.id}"
        title="${item.label} · Arraste para mudar a ordem"
        aria-current="${state.activeTab === item.id ? 'page' : 'false'}"
      >${icon(item.ico, 13)}<span>${item.label}</span></button>
    `).join('');
  }

  if (mob) {
    mob.innerHTML = ordered.map(item => `
      <button
        type="button"
        class="mob-tab ${state.activeTab === item.id ? 'active' : ''}"
        data-action="switch-tab"
        data-tab="${item.id}"
        aria-current="${state.activeTab === item.id ? 'page' : 'false'}"
      >
        <span class="ico" aria-hidden="true">${icon(item.ico, 15)}</span><span>${item.short}</span>
      </button>
    `).join('');
  }

  setupNavDragAndDrop();
}

let lastRenderedTabKey = '';

export function render() {
  renderNav();
  renderWaterWidget();

  const main = document.getElementById('app-main');
  const renderTab = TAB_RENDERERS[state.activeTab];
  if (renderTab && main) {
    const subKeyMap = { '01': 'routine', '02': 'diet', '03': 'studies', '04': 'workout', '05': 'diary', '06': 'projects', '07': 'vida' };
    const tabKey = `${state.activeTab}:${state.subTabs[subKeyMap[state.activeTab]] || ''}`;
    main.innerHTML = renderTab();
    if (tabKey !== lastRenderedTabKey) {
      lastRenderedTabKey = tabKey;
      main.classList.remove('view-enter');
      void main.offsetWidth;
      main.classList.add('view-enter');
    }
  }
}

/* -------------------- MODAIS GLOBAIS DA TOPBAR -------------------- */
function openSessionPickerModal() {
  playSfx('click');
  const routineButtons = state.routines.map(routine => `
    <button
      type="button"
      class="btn btn-ghost"
      style="justify-content:space-between;padding:9px 12px"
      data-action="session-start-routine"
      data-id="${esc(routine.id)}"
    >
      <span class="row" style="gap:8px">${icon('play', 12)} <strong>${esc(routine.name)}</strong> <span class="tiny dim">(${routine.tasks.length} passos)</span></span>
      <span class="tiny primary">Iniciar →</span>
    </button>
  `).join('');

  openModal(
    'Qual sessão iniciar agora?',
    `
      <div class="col">
        <div class="session-mode-grid">
          <button type="button" class="session-mode-card" data-action="workout-run-flow">
            <span class="sm-ico">${icon('dumbbell', 16)}</span>
            <div class="small bold">Corpo & Mente</div>
            <div class="tiny muted">Sua ordem pessoal de calma, alongamento e o treino agendado de hoje.</div>
          </button>

          <button type="button" class="session-mode-card" data-action="study-open-session">
            <span class="sm-ico">${icon('book', 16)}</span>
            <div class="small bold">Foco & Estudos</div>
            <div class="tiny muted">Pomodoro, Sprint TDAH ou Deep Work no curso/matéria agendado de hoje.</div>
          </button>

          <button type="button" class="session-mode-card" data-action="open-kitchen-mode">
            <span class="sm-ico">${icon('flame', 16)}</span>
            <div class="small bold">Modo Cozinha</div>
            <div class="tiny muted">Receitas na tela, ingredientes e vários timers simultâneos.</div>
          </button>

          <button type="button" class="session-mode-card" data-action="session-start-workout">
            <span class="sm-ico">${icon('settings', 16)}</span>
            <div class="small bold">Personalizar Corpo & Mente</div>
            <div class="tiny muted">Escolha a ordem exata de respiração, meditação, alongamento e treino.</div>
          </button>
        </div>

        <div class="label mb-0">Rotinas Guiadas (executam sessões e sub-rotinas incluídas)</div>
        <div class="col" style="gap:6px">
          ${routineButtons}
        </div>
      </div>
    `
  );
}

function openQuickDumpModal() {
  playSfx('click');
  openModal(
    'Quick Dump',
    `
      <div class="field">
        <label class="label">Tire da cabeça agora</label>
        <input class="input" id="qd-txt" placeholder="Tarefa, ideia ou compra...">
      </div>
      <div class="field mb-0">
        <label class="label">Tag</label>
        <select class="select" id="qd-tag">
          <option>Pessoal</option>
          <option>Trabalho</option>
          <option>Saúde</option>
          <option>Casa</option>
          <option>Pets</option>
          <option>Geral</option>
        </select>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="qd-save">Salvar no Inbox</button>
    `
  );

  const save = () => {
    const text = document.getElementById('qd-txt').value.trim();
    if (!text) return;

    state.inbox.unshift({
      id: uid('in'),
      text,
      tag: document.getElementById('qd-tag').value,
      priority: 'Média',
      done: false
    });
    saveState();
    playSfx('pop');
    closeModal();
    render();
    toast('Capturado no Inbox!', 'emerald');
  };

  document.getElementById('qd-save').onclick = save;
  document.getElementById('qd-txt').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') save();
  });
}

/* -------------------- DELEGAÇÃO GLOBAL DE EVENTOS -------------------- */
const GLOBAL_CLICK_ACTIONS = {
  'close-modal': () => closeModal(),
  'switch-tab': (el) => {
    if (Date.now() < suppressNavClickUntil) return;
    state.activeTab = el.dataset.tab;
    playSfx('click');
    saveState();
    render();
  },
  'goto-tab-sub': (el) => {
    if (el.dataset.tab) state.activeTab = el.dataset.tab;
    if (el.dataset.mod && el.dataset.sub) state.subTabs[el.dataset.mod] = el.dataset.sub;
    playSfx('click');
    saveState();
    render();
  },
  'routine-sub': (el) => {
    state.subTabs.routine = el.dataset.sub;
    playSfx('click');
    saveState();
    render();
  },
  'water-quick-inc': () => {
    const cur = Number(state.tracker.waterBlocks) || 0;
    state.tracker.waterBlocks = cur >= 6 ? 0 : cur + 1;
    playSfx('water');
    saveState();
    renderWaterWidget();
    toast(`Hidratação: ${(state.tracker.waterBlocks * 0.5).toFixed(1)}L`, state.tracker.waterBlocks >= 6 ? 'emerald' : '');
  },
  'open-session-picker': () => openSessionPickerModal(),
  'open-quick-dump': () => openQuickDumpModal()
};

const CLICK_HANDLERS = [
  handleTabConfigClick,
  handleSessionClick,
  handleKitchenClick,
  handleMusicClick,
  handleContatoClick,
  handleGuiaClick,
  handleRotinaClick,
  handleNoticiasClick,
  handleSaudeClick,
  handleDietaClick,
  handleEstudosClick,
  handleTreinoClick,
  handleDiarioClick,
  handleProjetosClick,
  handleVidaClick,
  handleDriveClick
];

const CHANGE_HANDLERS = [
  handleGuiaChange,
  handleKitchenChange,
  handleDietaChange,
  handleTreinoChange,
  handleEstudosChange,
  handleDiarioChange,
  handleVidaChange,
  handleMusicChange,
  handleDriveChange
];

const INPUT_HANDLERS = [
  handleDiarioInput,
  handleTreinoInput,
  handleDietaInput,
  handleMusicInput,
  handleDriveInput
];

document.addEventListener('click', (event) => {
  if (event.target?.id === 'modal-backdrop') {
    closeModal();
    return;
  }

  const el = event.target.closest('[data-action]');
  if (!el) return;

  const act = el.dataset.action;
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
  if (isGuideOpen()) {
    if (event.key === 'Escape') { closeGuideOverlay(render); return; }
    if (event.key === 'ArrowRight') { handleGuiaClick('guide-next', null, render); return; }
    if (event.key === 'ArrowLeft') { handleGuiaClick('guide-prev', null, render); return; }
  }
  if (event.key !== 'Escape') return;
  if (isModalOpen()) {
    closeModal();
  } else if (kitchen.active) {
    closeKitchenMode();
  } else if (session.active) {
    handleSessionClick('session-close', null, render);
  }
});

/* -------------------- BOOTSTRAP -------------------- */
if ('serviceWorker' in navigator) {
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  });
}

checkRollover();
applyThemePreferences();
renderTopActions();
renderMusicMiniBar();
updateClock();
setInterval(updateClock, 15000);
startNotificationScheduler();
startDailyNewsScheduler(render);
render();

if (!state.ui.onboardingSeen) {
  setTimeout(() => openGuideModal(render, true), 250);
}
