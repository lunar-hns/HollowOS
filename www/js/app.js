import { state, saveState, checkRollover } from './state.js';
import { NAV_ITEMS, uid, esc, toast } from './utils.js';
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
import { kitchen, closeKitchenMode, handleKitchenClick } from './services/kitchen.js';
import { renderTrackerAndRoutines, handleRotinaClick } from './modules/rotina.js';
import { renderNoticiasSection, handleNoticiasClick } from './modules/noticias.js';
import { handleSaudeClick } from './modules/saude.js';
import { renderDieta, handleDietaClick, handleDietaChange, handleDietaInput } from './modules/dieta.js';
import { renderEstudos, handleEstudosClick, handleEstudosChange } from './modules/estudos.js';
import { renderTreino, handleTreinoClick, handleTreinoChange, handleTreinoInput } from './modules/treino.js';
import { renderDiario, handleDiarioClick, handleDiarioChange, handleDiarioInput } from './modules/diario.js';
import { renderProjetos, handleProjetosClick } from './modules/projetos.js';
import { renderVida, handleVidaClick, handleVidaChange } from './modules/vida.js';
import { openGuideModal, handleGuiaClick } from './modules/guia.js';
import { handleContatoClick } from './modules/contato.js';
import { tabGearButton, handleTabConfigClick } from './services/tabConfig.js';

/* -------------------- MAPA DE ABAS -------------------- */
function renderRotinaTab() {
  const rawSub = state.subTabs.routine || 'hoje';
  const sub = rawSub === 'saude' ? 'hoje' : rawSub;
  const subNav = `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões da aba Início">
        <button type="button" role="tab" aria-selected="${sub === 'hoje'}" class="sub-tab ${sub === 'hoje' ? 'active' : ''}" data-action="routine-sub" data-sub="hoje">Hoje</button>
        <button type="button" role="tab" aria-selected="${sub === 'noticias'}" class="sub-tab ${sub === 'noticias' ? 'active' : ''}" data-action="routine-sub" data-sub="noticias">Notícias</button>
        <button type="button" role="tab" aria-selected="${sub === 'semana'}" class="sub-tab ${sub === 'semana' ? 'active' : ''}" data-action="routine-sub" data-sub="semana">Semana</button>
      </div>
      ${tabGearButton('01')}
    </div>
  `;

  if (sub === 'noticias') return subNav + renderNoticiasSection(render);
  if (sub === 'semana') return subNav + renderTrackerAndRoutines('semana');
  return subNav + renderTrackerAndRoutines('hoje');
}

const TAB_RENDERERS = {
  '01': renderRotinaTab,
  '02': renderDieta,
  '03': renderEstudos,
  '04': renderTreino,
  '05': renderDiario,
  '06': renderProjetos,
  '07': renderVida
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
    <button type="button" class="btn btn-ghost btn-sm hide-mob" data-action="open-contact-modal" aria-label="Sobre e Contato" title="Sobre & Contato">${icon('mail', 13)}</button>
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

function renderNav() {
  document.getElementById('desktop-nav').innerHTML = NAV_ITEMS.map(item => `
    <button
      type="button"
      class="nav-tab ${state.activeTab === item.id ? 'active' : ''}"
      data-action="switch-tab"
      data-tab="${item.id}"
      aria-current="${state.activeTab === item.id ? 'page' : 'false'}"
    >${icon(item.ico, 13)}<span>${item.label}</span></button>
  `).join('');

  document.getElementById('mobile-nav').innerHTML = NAV_ITEMS.map(item => `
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

let lastRenderedTabKey = '';

export function render() {
  renderNav();
  renderWaterWidget();

  const main = document.getElementById('app-main');
  const renderTab = TAB_RENDERERS[state.activeTab];
  if (renderTab && main) {
    const tabKey = `${state.activeTab}:${state.subTabs[state.activeTab === '01' ? 'routine' : (state.activeTab === '02' ? 'diet' : '')] || ''}`;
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
    state.activeTab = el.dataset.tab;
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
render();

if (!state.ui.onboardingSeen) {
  setTimeout(() => openGuideModal(render, true), 250);
}
