import { state, saveState, checkRollover } from './state.js';
import { getOrderedNavGroups, getGroupForTab, NAV_GROUPS, DAYS_PT, todayISO, todayDayPT, fmtShortDate, uid, esc, plural, toast } from './utils.js';
import { icon } from './icons.js';
import { openModal, closeModal, isModalOpen, initThemedSelects } from './ui.js';
import { applyThemePreferences, handleDriveClick, handleDriveChange, handleDriveInput } from './services/drive.js';
import { handleSessionClick, session, restoreActiveSessionIfAny } from './services/session.js';
import { startNotificationScheduler } from './services/notifications.js';
import { handlePermissionsClick, haptic } from './services/permissions.js';
import { initSwipeEngine, closeAllSwipes } from './services/swipe.js';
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
import { renderMente, handleMenteClick } from './modules/mente.js';
import { renderDiario, handleDiarioClick, handleDiarioChange, handleDiarioInput } from './modules/diario.js';
import { renderProjetos, handleProjetosClick } from './modules/projetos.js';
import { renderVida, handleVidaClick, handleVidaChange } from './modules/vida.js';
import { openGuideModal, handleGuiaClick, handleGuiaChange, isGuideOpen, closeGuideOverlay } from './modules/guia.js';
import { handleContatoClick } from './modules/contato.js';
import { tabGearButton, handleTabConfigClick } from './services/tabConfig.js';

/* -------------------- MAPA DE ABAS -------------------- */
function renderRotinaTab() {
  const rawSub = state.subTabs.routine || 'hoje';
  const sub = ['hoje', 'noticias', 'stats'].includes(rawSub) ? rawSub : 'hoje';
  const subNav = `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões da aba Início">
        <button type="button" role="tab" aria-selected="${sub === 'hoje'}" class="sub-tab ${sub === 'hoje' ? 'active' : ''}" data-action="routine-sub" data-sub="hoje">Hoje</button>
        <button type="button" role="tab" aria-selected="${sub === 'noticias'}" class="sub-tab ${sub === 'noticias' ? 'active' : ''}" data-action="routine-sub" data-sub="noticias">Notícias</button>
        <button type="button" role="tab" aria-selected="${sub === 'stats'}" class="sub-tab ${sub === 'stats' ? 'active' : ''}" data-action="routine-sub" data-sub="stats">Dados</button>
      </div>
      ${tabGearButton('01')}
    </div>
  `;

  if (sub === 'noticias') return subNav + renderNoticiasSection(render);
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
  '07': () => renderVida(render),
  '08': renderMente
};

/* -------------------- TOPBAR & NAVEGAÇÃO -------------------- */
function renderTopActions() {
  const bar = document.getElementById('top-actions-bar');
  if (!bar) return;
  const playing = isMusicPlaying();
  bar.innerHTML = `
    <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="open-session-picker" aria-label="Iniciar sessão" title="Sessões guiadas">${icon('play', 14)} <span class="hide-md">Sessão</span></button>
    <button type="button" class="btn btn-ghost btn-sm top-act-btn music-pill-btn" data-action="open-music-modal" aria-label="Som e música" title="Som & Música">
      <span id="top-music-eq" class="eq-bars ${playing ? 'playing primary' : ''}" aria-hidden="true"><span></span><span></span><span></span></span>
      <span class="hide-md">Som</span>
    </button>
    <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="open-drive-modal" aria-label="Configurações" title="Configurações">${icon('settings', 15)}</button>
  `;
}

function updateClock() {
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
        if (navigator.vibrate) navigator.vibrate(20);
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

function renderGroupSwitcher() {
  const grp = getGroupForTab(state.activeTab);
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

/* -------------------- BOTÃO FLUTUANTE CONTEXTUAL (FAB +) -------------------- */
function getFabConfig() {
  const tab = state.activeTab;
  if (tab === '01') {
    const sub = state.subTabs.routine || 'hoje';
    if (sub === 'stats') return null;
    if (sub === 'noticias') return { action: 'brief-add', label: 'Novo tópico' };
    if (state.ui.openRoutineDetailId) {
      return { action: 'task-add', label: 'Nova tarefa', dataset: { rid: state.ui.openRoutineDetailId } };
    }
    return { action: 'open-quick-dump', label: 'Capturar rápido' };
  }
  if (tab === '02') {
    const sub = state.subTabs.diet || 'today';
    if (sub === 'prep') return { action: 'shop-add', label: 'Adicionar item' };
    if (sub === 'cardapio') return { action: 'combo-add', label: 'Nova opção' };
    if (sub === 'recipes') return { action: 'combo-from-recipe', label: 'Montar opção' };
    return { action: 'meal-add', label: 'Nova refeição' };
  }
  if (tab === '03') {
    const sub = state.subTabs.studies || 'hoje';
    if (sub === 'hobbies') return { action: 'hobby-add', label: 'Novo hobby' };
    if (sub === 'extras') return { action: 'extra-add', label: 'Novo estudo extra' };
    if ((sub === 'cursos' || sub === 'acervo') && state.ui.activeCourseId) {
      return { action: 'subject-add', label: 'Nova matéria', dataset: { cid: state.ui.activeCourseId } };
    }
    return { action: 'course-add', label: 'Novo curso' };
  }
  if (tab === '04') {
    const mid = state.ui.activeWorkoutModalityId || '';
    if (!mid) return { action: 'modality-add', label: 'Nova modalidade' };
    const mod = (state.workout?.modalities || []).find(m => m.id === mid);
    if (mod?.kind === 'stretch') return { action: 'str-routine-add', label: 'Novo alongamento' };
    const splits = state.workout?.locations?.[mid]?.splits || [];
    return splits.length
      ? { action: 'ex-add', label: 'Novo exercício' }
      : { action: 'split-add', label: 'Nova divisão' };
  }
  if (tab === '05') {
    const sub = state.subTabs.diary || 'hoje';
    const book = (sub && sub !== 'hoje' && sub !== '__all__') ? sub : '';
    return { action: 'diary-add', label: 'Nova nota', dataset: book ? { book } : {} };
  }
  if (tab === '06') {
    const sub = state.subTabs.projects || 'hoje';
    if (sub === 'ativos') {
      if (state.ui.activeProjectId) {
        return { action: 'ms-add', label: 'Nova etapa', dataset: { pid: state.ui.activeProjectId } };
      }
      return { action: 'prj-add', label: 'Novo projeto' };
    }
    if (sub === 'ideias') return { action: 'idea-add', label: 'Nova ideia' };
    return { action: 'inbox-add', label: 'Nova tarefa' };
  }
  if (tab === '07') {
    const sub = state.subTabs.vida || 'hoje';
    if (sub === 'cuidados') return { action: 'hg-add', label: 'Novo cuidado' };
    if (sub === 'estantes') return { action: 'media-search-add', label: 'Adicionar à estante' };
    if (sub === 'financas') return { action: 'sub-add', label: 'Nova assinatura' };
    if (sub === 'autoconhecimento') return { action: 'sk-add', label: 'Novo bloco' };
    return { action: 'ev-add', label: 'Novo plano' };
  }
  if (tab === '08') {
    if (state.ui.mindView === 'videos') return { action: 'mind-video-add', label: 'Novo vídeo' };
    return { action: 'mind-breath-add', label: 'Nova respiração' };
  }
  return null;
}

function renderFab() {
  const fab = document.getElementById('app-fab');
  if (!fab) return;
  const cfg = getFabConfig();
  if (!cfg) {
    fab.classList.add('hidden');
    return;
  }
  // Limpa data-* antigos antes de aplicar o contexto atual
  Object.keys(fab.dataset).forEach((k) => { delete fab.dataset[k]; });
  fab.dataset.action = cfg.action;
  fab.dataset.fab = '1';
  if (cfg.dataset) {
    Object.entries(cfg.dataset).forEach(([k, v]) => {
      if (v) fab.dataset[k] = v;
    });
  }
  fab.setAttribute('aria-label', cfg.label);
  fab.setAttribute('title', cfg.label);
  fab.innerHTML = icon(cfg.ico || 'plus', 22);
  fab.classList.remove('hidden');
}

let lastRenderedTabKey = '';

export function render() {
  closeAllSwipes(false);
  renderNav();
  renderWaterWidget();

  const main = document.getElementById('app-main');
  const renderTab = TAB_RENDERERS[state.activeTab];
  if (renderTab && main) {
    const subKeyMap = { '01': 'routine', '02': 'diet', '03': 'studies', '04': 'workout', '05': 'diary', '06': 'projects', '07': 'vida' };
    const tabKey = `${state.activeTab}:${state.subTabs[subKeyMap[state.activeTab]] || ''}`;
    main.innerHTML = renderGroupSwitcher() + renderTab();
    if (tabKey !== lastRenderedTabKey) {
      lastRenderedTabKey = tabKey;
      main.classList.remove('view-enter');
      void main.offsetWidth;
      main.classList.add('view-enter');
    }
  }
  renderFab();
}

/* -------------------- MODAIS GLOBAIS DA TOPBAR -------------------- */
function openSessionPickerModal() {
  playSfx('click');
  const routineButtons = state.routines.map(routine => `
    <button
      type="button"
      class="btn btn-ghost"
      style="justify-content:space-between;padding:7px 10px;min-height:38px"
      data-action="session-start-routine"
      data-id="${esc(routine.id)}"
    >
      <span class="row" style="gap:7px;min-width:0">${icon('play', 12)} <strong class="trunc-1">${esc(routine.name)}</strong> <span class="tiny dim">${plural(routine.tasks.length, 'passo', 'passos')}</span></span>
      <span class="tiny primary" style="flex-shrink:0">Iniciar →</span>
    </button>
  `).join('');

  openModal(
    'Qual sessão iniciar agora?',
    `
      <div class="col" style="gap:8px">
        <div class="session-mode-grid">
          <button type="button" class="session-mode-card" data-action="workout-run-flow">
            <span class="sm-ico">${icon('dumbbell', 14)}</span>
            <div class="session-mode-body">
              <div class="session-mode-title">Corpo & Mente</div>
              <div class="session-mode-sub">Calma + treino</div>
            </div>
          </button>

          <button type="button" class="session-mode-card" data-action="study-open-session">
            <span class="sm-ico">${icon('book', 14)}</span>
            <div class="session-mode-body">
              <div class="session-mode-title">Foco & Estudos</div>
              <div class="session-mode-sub">Timer de estudo</div>
            </div>
          </button>

          <button type="button" class="session-mode-card" data-action="open-kitchen-mode">
            <span class="sm-ico">${icon('flame', 14)}</span>
            <div class="session-mode-body">
              <div class="session-mode-title">Modo Cozinha</div>
              <div class="session-mode-sub">Receitas + timers</div>
            </div>
          </button>

          <button type="button" class="session-mode-card" data-action="session-start-news">
            <span class="sm-ico">${icon('globe', 14)}</span>
            <div class="session-mode-body">
              <div class="session-mode-title">Briefing Diário</div>
              <div class="session-mode-sub">Manchetes em 5 min</div>
            </div>
          </button>

          <button type="button" class="session-mode-card" data-action="session-start-journal">
            <span class="sm-ico">${icon('notebook', 14)}</span>
            <div class="session-mode-body">
              <div class="session-mode-title">Cadernos</div>
              <div class="session-mode-sub">10 min de escrita livre</div>
            </div>
          </button>

          <button type="button" class="session-mode-card" data-action="session-start-workout">
            <span class="sm-ico">${icon('settings', 14)}</span>
            <div class="session-mode-body">
              <div class="session-mode-title">Personalizar</div>
              <div class="session-mode-sub">Ordem da rotina</div>
            </div>
          </button>
        </div>

        <div class="label mb-0">Rotinas Guiadas</div>
        <div class="col" style="gap:5px">
          ${routineButtons}
        </div>
      </div>
    `,
    '',
    { noAutoFocus: true }
  );
}

function openQuickDumpModal() {
  playSfx('click');
  const todayDay = todayDayPT();
  openModal(
    'Nova Tarefa / Captura',
    `
      <div class="field">
        <label class="label">O que precisa fazer ou anotar?</label>
        <input class="input" id="qd-txt" placeholder="Tarefa, lembrete, compra ou ideia...">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Destino</label>
          <select class="select" id="qd-dest">
            <option value="tasks">Tarefas (Hoje)</option>
            <option value="inbox">Inbox (Projetos)</option>
          </select>
        </div>
        <div class="field">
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
      </div>
      <div id="qd-rec-wrap" class="col" style="gap:8px">
        <div class="field mb-0">
          <label class="label">Recorrência</label>
          <select class="select" id="qd-rec">
            <option value="once">Até concluir (avulsa)</option>
            <option value="today">Só hoje (${fmtShortDate(todayISO())})</option>
            <option value="daily">Todos os dias</option>
            <option value="weekdays">Dias da semana</option>
          </select>
        </div>
        <div id="qd-days-box" class="col hidden" style="gap:6px">
          <label class="label mb-0">Repetir nestes dias</label>
          <div class="row-wrap">
            ${DAYS_PT.map(d => `
              <label class="btn btn-xs btn-ghost" style="cursor:pointer;gap:5px">
                <input type="checkbox" class="qd-day-chk" value="${d}" ${d === todayDay ? 'checked' : ''}>
                ${d}
              </label>
            `).join('')}
          </div>
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="qd-save">Salvar</button>
    `
  );

  const destSel = document.getElementById('qd-dest');
  const recWrap = document.getElementById('qd-rec-wrap');
  const recSel = document.getElementById('qd-rec');
  const daysBox = document.getElementById('qd-days-box');
  if (destSel && recWrap) {
    destSel.onchange = () => recWrap.classList.toggle('hidden', destSel.value !== 'tasks');
  }
  if (recSel && daysBox) {
    recSel.onchange = () => daysBox.classList.toggle('hidden', recSel.value !== 'weekdays');
  }

  const save = () => {
    const text = document.getElementById('qd-txt').value.trim();
    if (!text) return;
    const dest = document.getElementById('qd-dest').value;
    const tag = document.getElementById('qd-tag').value;

    if (dest === 'tasks') {
      const recurrence = document.getElementById('qd-rec').value;
      const days = recurrence === 'weekdays'
        ? Array.from(document.querySelectorAll('.qd-day-chk:checked')).map(c => c.value)
        : [];
      if (recurrence === 'weekdays' && !days.length) {
        return toast('Selecione pelo menos um dia da semana.', 'amber');
      }
      state.standaloneTasks = state.standaloneTasks || [];
      state.standaloneTasks.unshift({
        id: uid('st'),
        title: text,
        tag,
        recurrence,
        days,
        onlyDate: recurrence === 'today' ? todayISO() : '',
        done: false,
        completedDate: ''
      });
      haptic('light');
      saveState();
      playSfx('pop');
      closeModal();
      render();
      toast('Adicionada em Hoje → Tarefas!', 'emerald');
      return;
    }

    state.inbox.unshift({
      id: uid('in'),
      text,
      tag,
      priority: 'Média',
      done: false
    });
    haptic('light');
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
  'switch-group': (el) => {
    if (Date.now() < suppressNavClickUntil) return;
    const grp = NAV_GROUPS.find(g => g.id === el.dataset.group);
    if (!grp) return;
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
    if (el.dataset.tab) {
      state.activeTab = el.dataset.tab;
      const grp = getGroupForTab(el.dataset.tab);
      if (grp) {
        state.ui.groupLastTab = state.ui.groupLastTab || {};
        state.ui.groupLastTab[grp.id] = el.dataset.tab;
      }
    }
    if (el.dataset.mod && el.dataset.sub) state.subTabs[el.dataset.mod] = el.dataset.sub;
    playSfx('click');
    saveState();
    render();
  },
  'routine-sub': (el) => {
    state.subTabs.routine = el.dataset.sub;
    state.ui.openRoutineDetailId = '';
    playSfx('click');
    saveState();
    render();
  },
  'water-quick-inc': (el) => {
    const cur = Number(state.tracker.waterBlocks) || 0;
    const next = cur >= 6 ? 0 : cur + 1;
    state.tracker.waterBlocks = next;
    haptic('light');
    playSfx('water');
    saveState();
    const card = el?.closest?.('.kpi-card');
    if (card) {
      const full = next >= 6;
      card.classList.toggle('kpi-done', full);
      const pill = card.querySelector('.kpi-pill');
      if (pill) pill.textContent = full ? 'Meta ✓' : '+500ml';
      const val = card.querySelector('.kpi-val');
      if (val) {
        val.classList.toggle('primary', full);
        val.innerHTML = `${(next * 0.5).toFixed(1)}L <span class="kpi-sub">/ 3L</span>`;
      }
      const bar = card.querySelector('.prog > i');
      if (bar) bar.style.width = `${Math.round((next / 6) * 100)}%`;
    } else {
      render();
    }
    toast(`Hidratação: ${(next * 0.5).toFixed(1)}L`, next >= 6 ? 'emerald' : '');
  },
  'open-session-picker': () => openSessionPickerModal(),
  'open-quick-dump': () => openQuickDumpModal()
};

const CLICK_HANDLERS = [
  handlePermissionsClick,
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
  handleMenteClick,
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

  if (el.dataset.fab === '1') haptic('medium');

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
  if (event.key === 'Enter' && event.target?.dataset?.enterAction) {
    const act = event.target.dataset.enterAction;
    event.preventDefault();
    for (const handler of CLICK_HANDLERS) {
      if (handler(act, event.target, render)) return;
    }
    return;
  }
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
initSwipeEngine();
initThemedSelects();
renderTopActions();
renderMusicMiniBar();
updateClock();
setInterval(updateClock, 15000);
startNotificationScheduler();
startDailyNewsScheduler(render);
render();
restoreActiveSessionIfAny();

if (!state.ui.onboardingSeen) {
  setTimeout(() => openGuideModal(render, true), 250);
}
