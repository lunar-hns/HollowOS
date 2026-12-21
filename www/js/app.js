import { state, saveState, checkRollover } from './state.js';
import { NAV_ITEMS, uid, esc, toast } from './utils.js';
import { icon } from './icons.js';
import { openModal, closeModal, isModalOpen } from './ui.js';
import { applyThemePreferences, handleDriveClick, handleDriveChange } from './services/drive.js';
import { handleSessionClick, session } from './services/session.js';
import { startNotificationScheduler } from './services/notifications.js';
import { renderTrackerAndRoutines, handleRotinaClick } from './modules/rotina.js';
import { renderNoticiasSection, handleNoticiasClick } from './modules/noticias.js';
import { renderSaudeSection, renderRadarSection, handleSaudeClick } from './modules/saude.js';
import { renderDieta, handleDietaClick, handleDietaChange } from './modules/dieta.js';
import { renderEstudos, handleEstudosClick } from './modules/estudos.js';
import { renderTreino, handleTreinoClick, handleTreinoInput } from './modules/treino.js';
import { renderDiario, handleDiarioClick, handleDiarioChange, handleDiarioInput } from './modules/diario.js';
import { renderProjetos, handleProjetosClick } from './modules/projetos.js';
import { renderVida, handleVidaClick, handleVidaChange } from './modules/vida.js';
import { openGuideModal, handleGuiaClick } from './modules/guia.js';

/* -------------------- MAPA DE ABAS -------------------- */
function renderRotinaTab() {
  const sub = state.subTabs.routine || 'hoje';
  const subNav = `
    <div class="sub-tabs" role="tablist" aria-label="Visões da aba Hoje">
      <button type="button" role="tab" aria-selected="${sub === 'hoje'}" class="sub-tab ${sub === 'hoje' ? 'active' : ''}" data-action="routine-sub" data-sub="hoje">Hoje</button>
      <button type="button" role="tab" aria-selected="${sub === 'saude'}" class="sub-tab ${sub === 'saude' ? 'active' : ''}" data-action="routine-sub" data-sub="saude">Saúde & Radar</button>
      <button type="button" role="tab" aria-selected="${sub === 'noticias'}" class="sub-tab ${sub === 'noticias' ? 'active' : ''}" data-action="routine-sub" data-sub="noticias">Notícias</button>
      <button type="button" role="tab" aria-selected="${sub === 'semana'}" class="sub-tab ${sub === 'semana' ? 'active' : ''}" data-action="routine-sub" data-sub="semana">Semana</button>
    </div>
  `;

  if (sub === 'saude') return subNav + renderSaudeSection() + renderRadarSection();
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
  bar.innerHTML = `
    <button type="button" class="btn btn-primary btn-sm" data-action="open-session-picker" aria-label="Iniciar sessão guiada">${icon('play', 12)} <span class="hide-mob">Sessão</span></button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="open-quick-dump" aria-label="Quick Dump para Inbox" title="Quick Dump">${icon('plus', 13)} <span class="hide-mob">Dump</span></button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="open-impulse-modal" aria-label="Freio de impulso" title="Freio de Impulso">${icon('shield', 13)} <span class="hide-mob">Freio</span></button>
    <button type="button" class="btn btn-ghost btn-sm" data-action="open-guide" aria-label="Guia prático" title="Guia Prático">${icon('help', 13)}</button>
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
  const label = document.getElementById('top-water-label');
  const wrap = document.getElementById('top-water-blocks');

  if (label) {
    label.textContent = `${(blocks * 0.5).toFixed(1)}L`;
    label.classList.toggle('full', blocks >= 6);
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

export function render() {
  renderNav();
  renderWaterWidget();

  const main = document.getElementById('app-main');
  const renderTab = TAB_RENDERERS[state.activeTab];
  if (renderTab) {
    main.innerHTML = renderTab();
  }
}

/* -------------------- MODAIS GLOBAIS DA TOPBAR -------------------- */
function openSessionPickerModal() {
  const routineButtons = state.routines.map(routine => `
    <button
      type="button"
      class="btn btn-cyan"
      style="justify-content:space-between;padding:10px 12px"
      data-action="session-start-routine"
      data-id="${esc(routine.id)}"
    >
      <span>${esc(routine.name)}</span>
      <span class="tiny muted">Iniciar →</span>
    </button>
  `).join('');

  openModal(
    'Iniciar Sessão Guiada',
    `
      <div class="col">
        ${routineButtons}
        <button type="button" class="btn btn-ghost" style="justify-content:space-between;padding:10px 12px" data-action="session-start-prep">
          <span>Preparo da Dieta</span>
          <span class="tiny muted">Iniciar →</span>
        </button>
        <button type="button" class="btn btn-primary" style="justify-content:space-between;padding:10px 12px" data-action="session-start-workout">
          <span>Treino (Mente + Alongamento + Local)</span>
          <span class="tiny">Configurar →</span>
        </button>
      </div>
    `
  );
}

function openQuickDumpModal() {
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
    saveState();
    render();
  },
  'routine-sub': (el) => {
    state.subTabs.routine = el.dataset.sub;
    saveState();
    render();
  },
  'open-session-picker': () => openSessionPickerModal(),
  'open-quick-dump': () => openQuickDumpModal()
};

const CLICK_HANDLERS = [
  handleSessionClick,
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
  handleDiarioChange,
  handleVidaChange,
  handleDriveChange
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

  if (handleDiarioInput(el.dataset.action, el, render)) return;
  handleTreinoInput(el.dataset.action, el, render);
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (isModalOpen()) {
    closeModal();
  } else if (session.active) {
    handleSessionClick('session-close', null, render);
  }
});

/* -------------------- SERVICE WORKER (PWA / OFFLINE) -------------------- */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('HollowOS SW:', err);
    });
  });
}

/* -------------------- INICIALIZAÇÃO -------------------- */
checkRollover();
renderTopActions();
applyThemePreferences();
updateClock();
setInterval(updateClock, 15000);
startNotificationScheduler();
render();

if (!state.ui.onboardingSeen) {
  setTimeout(() => openGuideModal(render, true), 250);
}
