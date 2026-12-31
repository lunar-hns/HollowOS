import { haptic } from './permissions.js';
import { playSfx } from './sound.js';

export const ROW_NAV_GROUPS = [
  {
    id: 'corpo',
    label: 'Corpo',
    items: [
      { key: '09', tab: '09', label: 'Corpo', hiddenIds: ['09', 'corpo'] },
      { key: '04', tab: '04', label: 'Treino', hiddenIds: ['04', 'treino'] },
      { key: '02', tab: '02', label: 'Dieta', hiddenIds: ['02', 'dieta'] },
      { key: '08', tab: '08', label: 'Mente', hiddenIds: ['08', 'mente'] }
    ]
  },
  {
    id: 'foco',
    label: 'Foco',
    items: [
      { key: '03', tab: '03', label: 'Estudos', hiddenIds: ['03', 'estudos'] },
      { key: '06', tab: '06', label: 'Projetos', hiddenIds: ['06', 'projetos'] },
      { key: '05', tab: '05', label: 'Cadernos', hiddenIds: ['05', 'diario', 'cadernos'] },
      { key: '07:biblioteca', tab: '07', sub: 'biblioteca', label: 'Biblioteca', hiddenIds: ['biblioteca', '07:biblioteca'] }
    ]
  },
  {
    id: 'hub-eu',
    label: 'Hub Eu',
    items: [
      { key: '07:eu', tab: '07', sub: 'eu', label: 'Eu', hiddenIds: ['eu', 'perfil', '07:eu'] },
      { key: '07:relacoes', tab: '07', sub: 'relacoes', label: 'Relações', hiddenIds: ['relacoes', 'pessoas', '07:relacoes'] },
      { key: '07:pet', tab: '07', sub: 'pet', label: 'Pets', hiddenIds: ['pet', 'pets', '07:pet'] }
    ]
  },
  {
    id: 'hubs-vida',
    label: 'Hubs da Vida',
    items: [
      { key: '07:organizacao', tab: '07', sub: 'organizacao', label: 'Organização', hiddenIds: ['organizacao', '07:organizacao'] },
      { key: '07:extras', tab: '07', sub: 'extras', label: 'Ferramentas', hiddenIds: ['extras', '07:extras'] }
    ]
  }
];

const IGNORE_SELECTOR = [
  '.swipe-row',
  '.now-deck',
  '#orb-hero-card',
  '#rb-canvas',
  'input',
  'textarea',
  'select',
  '[contenteditable]',
  '[contenteditable="true"]'
].join(', ');

const ENGAGE_DX = 14;
const ENGAGE_RATIO = 1.4;
const COMMIT_DX = 64;
const MAX_DRAG_PX = 140;
const EDGE_DAMPING = 0.22;
const SLIDE_ANIM_MS = 260;

function normalizeVidaSub(sub) {
  if (sub === 'perfil' || sub === 'autoconhecimento') return 'eu';
  if (sub === 'pessoas') return 'relacoes';
  if (sub === 'pets') return 'pet';
  return sub || '';
}

function isBlockedBySubpage(st) {
  const tab = st?.activeTab || '';
  const ui = st?.ui || {};
  const vidaSub = normalizeVidaSub(st?.subTabs?.vida || '');

  if (ui.routineScreenOpen || ui.openRoutineDetailId || ui.routineItemEditor) return true;

  if (tab === '05') {
    const dv = ui.diaryView || 'shelf';
    if (dv === 'editor' || dv === 'book-editor' || dv === 'book') return true;
  }

  if (tab === '03' && ui.activeCourseId) return true;
  if (tab === '04' && (ui.workoutView || ui.openWorkoutSplitId || ui.openWorkoutGroupId)) return true;
  if (tab === '06' && (ui.projectConfigOpen || ui.activeProjectId)) return true;
  if (tab === '08' && ui.mindView && ui.mindView !== 'home') return true;

  if (tab === '07') {
    if (vidaSub === 'referencias') return true; // Ateliê
    if (vidaSub === 'relacoes' && ui.openPersonId) return true;
    if (vidaSub === 'pet' && ui.openPetId) return true;
  }

  return false;
}

function getCurrentKey(st) {
  const tab = st?.activeTab || '';
  if (tab === '07') {
    const vidaSub = normalizeVidaSub(st?.subTabs?.vida || '');
    return vidaSub ? `07:${vidaSub}` : '';
  }
  return tab;
}

function isItemHidden(st, item) {
  const hidden = Array.isArray(st?.ui?.hiddenMods) ? st.ui.hiddenMods : [];
  if (!hidden.length) return false;
  if (item.hiddenIds?.some((id) => hidden.includes(id))) return true;
  return hidden.includes(item.key);
}

/**
 * Resolve o vizinho lateral ('prev' ou 'next') na fileira atual.
 * Retorna `null` se a tela estiver fora das fileiras, em subpágina individual ou na extremidade.
 */
export function resolveRowNeighbor(st, direction) {
  if (!st || (direction !== 'prev' && direction !== 'next')) return null;
  if (isBlockedBySubpage(st)) return null;

  const currentKey = getCurrentKey(st);
  if (!currentKey) return null;

  for (const group of ROW_NAV_GROUPS) {
    const visibleItems = group.items.filter((it) => it.key === currentKey || !isItemHidden(st, it));
    const idx = visibleItems.findIndex((it) => it.key === currentKey);
    if (idx === -1) continue;

    const targetIdx = direction === 'prev' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= visibleItems.length) return null;

    const target = visibleItems[targetIdx];
    return {
      groupId: group.id,
      groupLabel: group.label,
      direction,
      key: target.key,
      tab: target.tab,
      sub: target.sub || '',
      label: target.label
    };
  }

  return null;
}

function hasHorizontalScrollAncestor(el, boundary) {
  let node = el;
  while (node && node !== boundary && node !== document.body) {
    if (node.nodeType === 1) {
      const style = window.getComputedStyle(node);
      const ovX = style.overflowX;
      if ((ovX === 'auto' || ovX === 'scroll') && node.scrollWidth > node.clientWidth + 4) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function isOverlayBlocking() {
  if (document.body.classList.contains('modal-open')) return true;
  if (document.body.classList.contains('session-open')) return true;
  if (document.querySelector('.modal-backdrop:not(.hidden), .picker-backdrop:not(.hidden), .kitchen-overlay:not(.hidden)')) {
    return true;
  }
  return false;
}

function getOrCreatePeek() {
  let el = document.getElementById('row-swipe-peek');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'row-swipe-peek';
  el.className = 'row-swipe-peek';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  return el;
}

function hidePeek(el) {
  if (!el) return;
  el.classList.remove('is-visible', 'is-left', 'is-right', 'is-armed');
  el.textContent = '';
}

function showPeek(el, direction, label, armed) {
  if (!el) return;
  el.classList.add('is-visible');
  el.classList.toggle('is-left', direction === 'prev');
  el.classList.toggle('is-right', direction === 'next');
  el.classList.toggle('is-armed', Boolean(armed));
  el.textContent = direction === 'prev' ? `‹ ${label}` : `${label} ›`;
}

function animationsDisabled() {
  if (document.documentElement.getAttribute('data-animations') === 'off') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function playEntrySlide(main, direction) {
  if (!main || animationsDisabled()) return;
  const cls = direction === 'next' ? 'page-slide-from-right' : 'page-slide-from-left';
  main.classList.remove('page-slide-from-right', 'page-slide-from-left', 'view-enter');
  void main.offsetWidth;
  main.classList.add(cls);
  window.setTimeout(() => main.classList.remove(cls), SLIDE_ANIM_MS + 40);
}

/**
 * Inicializa a navegação lateral por gesto de swipe entre telas da mesma fileira em `#app-main`.
 */
export function initRowSwipeNavigation({ state, navigate }) {
  const main = document.getElementById('app-main');
  if (!main || main.dataset.rowSwipeReady === '1') return;
  main.dataset.rowSwipeReady = '1';

  const peek = getOrCreatePeek();

  let startX = 0;
  let startY = 0;
  let lastDx = 0;
  let tracking = false;
  let engaged = false;
  let cancelled = false;
  let prevNeighbor = null;
  let nextNeighbor = null;

  const resetTransform = (animate = false) => {
    if (animate && !animationsDisabled()) {
      main.style.transition = `transform 200ms cubic-bezier(0.22, 1, 0.36, 1)`;
      window.setTimeout(() => {
        if (!engaged) main.style.transition = '';
      }, 220);
    } else {
      main.style.transition = '';
    }
    main.style.transform = '';
    main.classList.remove('row-swiping');
    hidePeek(peek);
  };

  const resetGesture = () => {
    tracking = false;
    engaged = false;
    cancelled = false;
    lastDx = 0;
    prevNeighbor = null;
    nextNeighbor = null;
  };

  main.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    if (isOverlayBlocking()) return;
    const target = e.target;
    if (!target || target.closest?.(IGNORE_SELECTOR)) return;
    if (hasHorizontalScrollAncestor(target, main)) return;

    const prev = resolveRowNeighbor(state, 'prev');
    const next = resolveRowNeighbor(state, 'next');
    if (!prev && !next) return;

    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    lastDx = 0;
    tracking = true;
    engaged = false;
    cancelled = false;
    prevNeighbor = prev;
    nextNeighbor = next;
  }, { passive: true });

  main.addEventListener('touchmove', (e) => {
    if (!tracking || cancelled || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;

    if (!engaged) {
      if (Math.abs(dy) > 16 && Math.abs(dy) >= Math.abs(dx)) {
        cancelled = true;
        return;
      }
      if (Math.abs(dx) > ENGAGE_DX && Math.abs(dx) > Math.abs(dy) * ENGAGE_RATIO) {
        engaged = true;
        main.classList.add('row-swiping');
        main.style.transition = 'none';
      } else {
        return;
      }
    }

    lastDx = dx;
    const dir = dx > 0 ? 'prev' : 'next';
    const neighbor = dir === 'prev' ? prevNeighbor : nextNeighbor;

    let displayDx = dx;
    if (!neighbor) {
      displayDx = dx * EDGE_DAMPING;
      hidePeek(peek);
    } else {
      const armed = Math.abs(dx) >= COMMIT_DX;
      showPeek(peek, dir, neighbor.label, armed);
    }

    const clampedDx = Math.max(-MAX_DRAG_PX, Math.min(MAX_DRAG_PX, displayDx));
    main.style.transform = `translate3d(${clampedDx.toFixed(1)}px, 0, 0)`;
  }, { passive: true });

  const handleEnd = () => {
    if (!tracking) return;
    const shouldCommit = engaged && Math.abs(lastDx) >= COMMIT_DX;
    const dir = lastDx > 0 ? 'prev' : 'next';
    const neighbor = dir === 'prev' ? prevNeighbor : nextNeighbor;

    if (shouldCommit && neighbor && typeof navigate === 'function') {
      hidePeek(peek);
      main.style.transition = '';
      main.style.transform = '';
      main.classList.remove('row-swiping');
      resetGesture();
      haptic('light');
      playSfx('tap_soft');
      navigate(neighbor);
      playEntrySlide(main, dir);
      return;
    }

    if (engaged) resetTransform(true);
    resetGesture();
  };

  main.addEventListener('touchend', handleEnd, { passive: true });
  main.addEventListener('touchcancel', () => {
    if (engaged) resetTransform(true);
    resetGesture();
  }, { passive: true });
}
