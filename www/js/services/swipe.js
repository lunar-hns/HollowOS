import { esc } from '../utils.js';
import { icon } from '../icons.js';
import { openActionSheet } from '../ui.js';
import { haptic } from './permissions.js';
import { playSfx } from './sound.js';

/**
 * Motor leve de Swipe-to-Complete + Progressive Disclosure (⋮ Action Sheet).
 * - Trava direcional estrita: só ativa gesto horizontal quando |dx| >= 18px e |dx| > |dy| * 1.5.
 * - Animação 100% via GPU (transform: translate3d) com snap-back suave.
 * - Scroll vertical tem prioridade total (zero briga com listas roláveis no Android WebView).
 * - Ações secundárias (Editar / Excluir / Mover / etc.) ficam acessíveis no botão discreto ⋮ (bottom sheet)
 *   ou puxando para a esquerda.
 */

const HORIZONTAL_THRESHOLD_PX = 18;
const VERTICAL_BAIL_PX = 10;
const HORIZONTAL_RATIO = 1.5;
const SNAP_OPEN_PX = 52;
const INSTANT_TRIGGER_PX = 88;
const MAX_RIGHT_PULL = 112;
const MAX_LEFT_TRAY = 196;

let openRow = null;
let openSide = null; // 'left' | 'right'
let suppressClickUntil = 0;
let initialized = false;

function getSurface(row) {
  return row ? row.querySelector(':scope > .swipe-surface') : null;
}

function getTrayWidth(row, side) {
  if (!row) return 0;
  const sel = side === 'left' ? ':scope > .swipe-tray-left' : ':scope > .swipe-tray-right';
  const tray = row.querySelector(sel);
  if (!tray) return 0;
  const w = tray.scrollWidth || tray.offsetWidth || 68;
  return Math.min(side === 'left' ? 76 : MAX_LEFT_TRAY, Math.max(64, w));
}

function setRowTranslate(row, x, animate = false) {
  const surface = getSurface(row);
  if (!surface) return;
  surface.style.transition = animate
    ? 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)'
    : 'none';
  surface.style.transform = x === 0 ? '' : `translate3d(${x}px, 0, 0)`;
}

export function closeSwipeRow(row = openRow, animate = true) {
  if (!row) return;
  setRowTranslate(row, 0, animate);
  row.classList.remove('swipe-open-left', 'swipe-open-right', 'swipe-dragging', 'swipe-armed');
  if (row === openRow) {
    openRow = null;
    openSide = null;
  }
}

export function closeAllSwipes(animate = true) {
  if (openRow) closeSwipeRow(openRow, animate);
  document.querySelectorAll('.swipe-row.swipe-open-left, .swipe-row.swipe-open-right').forEach((r) => {
    closeSwipeRow(r, animate);
  });
}

function openSwipeTo(row, side) {
  if (openRow && openRow !== row) closeSwipeRow(openRow, true);
  const w = getTrayWidth(row, side);
  if (!w) {
    closeSwipeRow(row, true);
    return;
  }
  const x = side === 'left' ? w : -w;
  setRowTranslate(row, x, true);
  row.classList.remove('swipe-open-left', 'swipe-open-right', 'swipe-dragging', 'swipe-armed');
  row.classList.add(side === 'left' ? 'swipe-open-left' : 'swipe-open-right');
  openRow = row;
  openSide = side;
  playSfx('swipe');
  haptic('light');
}

function openRowActionSheet(row) {
  if (!row) return;
  const titleEl = row.querySelector('.list-row-title');
  const title = titleEl?.textContent?.trim() || 'Ações';
  const buttons = Array.from(row.querySelectorAll(':scope > .swipe-tray-right > .swipe-act'));
  if (!buttons.length) return;

  const actions = buttons.map((btn) => {
    const label = btn.getAttribute('aria-label') || btn.textContent?.trim() || 'Ação';
    const isDanger = btn.classList.contains('swipe-act-danger');
    const isAccent = btn.classList.contains('swipe-act-accent') || btn.classList.contains('swipe-act-emerald');
    const svg = btn.querySelector('svg');
    return {
      label,
      iconHtml: svg ? svg.outerHTML : '',
      tone: isDanger ? 'danger' : (isAccent ? 'accent' : 'default'),
      onClick: () => btn.click()
    };
  });

  openActionSheet({ title, actions });
}

export function initSwipeEngine() {
  if (initialized) return;
  initialized = true;

  let activeRow = null;
  let startX = 0;
  let startY = 0;
  let baseOffset = 0;
  let currentX = 0;
  let locked = null; // null | 'h' | 'v'
  let hasLeftTray = false;
  let hasRightTray = false;
  let leftW = 0;
  let rightW = 0;
  let armed = false;

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const row = e.target.closest('.swipe-row');

    if (openRow && openRow !== row) {
      closeSwipeRow(openRow, true);
    }

    if (!row) {
      activeRow = null;
      return;
    }

    if (e.target.closest('.swipe-tray-left, .swipe-tray-right, .swipe-more-btn, input, select, textarea')) {
      activeRow = null;
      return;
    }

    hasLeftTray = !!row.querySelector(':scope > .swipe-tray-left');
    hasRightTray = !!row.querySelector(':scope > .swipe-tray-right');
    if (!hasLeftTray && !hasRightTray) {
      activeRow = null;
      return;
    }

    const t = e.touches[0];
    activeRow = row;
    startX = t.clientX;
    startY = t.clientY;
    locked = null;
    armed = false;
    leftW = hasLeftTray ? getTrayWidth(row, 'left') : 0;
    rightW = hasRightTray ? getTrayWidth(row, 'right') : 0;
    baseOffset = openRow === row ? (openSide === 'left' ? leftW : -rightW) : 0;
    currentX = baseOffset;
  }, { passive: true });

  // Listener passivo: só move horizontalmente quando passar da trava direcional estrita;
  // touch-action: pan-y no CSS garante rolagem vertical nativa 60fps sem bloquear o compositor!
  document.addEventListener('touchmove', (e) => {
    if (!activeRow || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (!locked) {
      // Se houve movimento vertical antes de atingir o threshold horizontal, libera imediatamente para scroll
      if (absY >= VERTICAL_BAIL_PX && absX <= absY * HORIZONTAL_RATIO) {
        locked = 'v';
        activeRow = null;
        return;
      }
      // Trava direcional estrita: exige >= 18px horizontal E |dx| > |dy| * 1.5
      if (absX < HORIZONTAL_THRESHOLD_PX || absX <= absY * HORIZONTAL_RATIO) {
        return;
      }
      locked = 'h';
      activeRow.classList.add('swipe-dragging');
    }

    if (locked !== 'h') return;

    // Compensa o threshold inicial para o card deslizar sem salto brusco
    const adjDx = dx > 0 ? dx - HORIZONTAL_THRESHOLD_PX : dx + HORIZONTAL_THRESHOLD_PX;
    let next = baseOffset + adjDx;

    if (next > 0) {
      if (!hasLeftTray) {
        next = 0;
      } else if (next > MAX_RIGHT_PULL) {
        next = MAX_RIGHT_PULL + (next - MAX_RIGHT_PULL) * 0.18;
      }
    } else if (next < 0) {
      if (!hasRightTray) {
        next = 0;
      } else if (next < -rightW) {
        next = -rightW + (next + rightW) * 0.18;
      }
    }

    currentX = next;
    setRowTranslate(activeRow, next, false);

    const instantBtn = activeRow.querySelector(':scope > .swipe-tray-left [data-swipe-instant="1"]');
    const nowArmed = !!(instantBtn && next >= INSTANT_TRIGGER_PX);
    if (nowArmed !== armed) {
      armed = nowArmed;
      activeRow.classList.toggle('swipe-armed', armed);
      if (armed) haptic('medium');
    }
  }, { passive: true });

  const finishTouch = () => {
    if (!activeRow) return;
    const row = activeRow;
    const wasHorizontal = locked === 'h';
    activeRow = null;
    locked = null;

    if (!wasHorizontal) return;

    suppressClickUntil = Date.now() + 260;
    row.classList.remove('swipe-dragging');

    const instantBtn = row.querySelector(':scope > .swipe-tray-left [data-swipe-instant="1"]');
    if (hasLeftTray && instantBtn && currentX >= INSTANT_TRIGGER_PX) {
      playSfx('swipe');
      closeSwipeRow(row, true);
      setTimeout(() => instantBtn.click(), 60);
      return;
    }

    if (hasLeftTray && currentX >= SNAP_OPEN_PX) {
      if (instantBtn) {
        closeSwipeRow(row, true);
        setTimeout(() => instantBtn.click(), 60);
      } else {
        openSwipeTo(row, 'left');
      }
      return;
    }

    if (hasRightTray && currentX <= -SNAP_OPEN_PX) {
      openSwipeTo(row, 'right');
      return;
    }

    closeSwipeRow(row, true);
  };

  document.addEventListener('touchend', finishTouch, { passive: true });
  document.addEventListener('touchcancel', finishTouch, { passive: true });

  document.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil && !e.target.closest('.swipe-tray-left, .swipe-tray-right')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const moreBtn = e.target.closest('[data-swipe-toggle="1"]');
    if (moreBtn) {
      e.preventDefault();
      e.stopPropagation();
      const row = moreBtn.closest('.swipe-row');
      closeSwipeRow(row, true);
      openRowActionSheet(row);
      return;
    }

    if (e.target.closest('.swipe-tray-left, .swipe-tray-right')) {
      const row = e.target.closest('.swipe-row');
      setTimeout(() => closeSwipeRow(row, true), 40);
      return;
    }

    if (openRow) {
      const clickedOpenSurface = openRow.contains(e.target);
      closeSwipeRow(openRow, true);
      if (clickedOpenSurface) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  }, true);
}

function buildDataAttrs(attrs = {}) {
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
    .join(' ');
}

/**
 * Helper declarativo para renderizar linha limpa de 2 linhas (Título + 1 meta)
 * com swipe-to-complete limpo e botão discreto ⋮ (abre bottom sheet com ações secundárias).
 */
export function renderSwipeRow({
  id = '',
  cls = '',
  surfaceAttrs = '',
  leadingHtml = '',
  titleHtml = '',
  metaHtml = '',
  trailingHtml = '',
  rightSwipe = null,
  leftActions = [],
  showDesktopMore = true,
  showMoreAlways = false
} = {}) {
  const leftTrayHtml = rightSwipe ? `
    <div class="swipe-tray swipe-tray-left">
      <button
        type="button"
        class="swipe-act swipe-act-clean swipe-act-${esc(rightSwipe.tone || 'accent')}"
        data-action="${esc(rightSwipe.action)}"
        ${rightSwipe.instant !== false ? 'data-swipe-instant="1"' : ''}
        ${buildDataAttrs(rightSwipe.attrs)}
        aria-label="${esc(rightSwipe.label)}"
      >
        ${rightSwipe.ico ? icon(rightSwipe.ico, 17) : icon('check', 17)}
      </button>
    </div>
  ` : '';

  const rightTrayHtml = leftActions.length ? `
    <div class="swipe-tray swipe-tray-right">
      ${leftActions.map(a => `
        <button
          type="button"
          class="swipe-act swipe-act-${esc(a.tone || 'neutral')}"
          data-action="${esc(a.action)}"
          ${buildDataAttrs(a.attrs)}
          aria-label="${esc(a.label)}"
        >
          ${a.ico ? icon(a.ico, 15) : ''}
          <span>${esc(a.label)}</span>
        </button>
      `).join('')}
    </div>
  ` : '';

  const hasMenu = leftActions.length > 0 && showDesktopMore;
  const moreBtnHtml = hasMenu
    ? `<button type="button" class="swipe-more-btn ${showMoreAlways ? 'always-visible' : ''}" data-swipe-toggle="1" aria-label="Mais ações" title="Ações">${icon('moreVert', 15)}</button>`
    : '';

  return `
    <div class="swipe-row ${cls}" ${id ? `data-swipe-id="${esc(id)}"` : ''}>
      ${leftTrayHtml}
      ${rightTrayHtml}
      <div class="swipe-surface list-row-2line" ${surfaceAttrs}>
        ${leadingHtml ? `<div class="list-row-lead">${leadingHtml}</div>` : ''}
        <div class="list-row-body">
          <div class="list-row-title">${titleHtml}</div>
          ${metaHtml ? `<div class="list-row-meta">${metaHtml}</div>` : ''}
        </div>
        ${trailingHtml ? `<div class="list-row-trail">${trailingHtml}</div>` : ''}
        ${moreBtnHtml}
      </div>
    </div>
  `;
}
