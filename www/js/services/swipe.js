import { esc } from '../utils.js';
import { icon } from '../icons.js';
import { haptic } from './permissions.js';

/**
 * Motor universal de Swipe-to-Reveal (Things 3 / Apple Mail style).
 * - Puxar para a DIREITA: revela ação positiva (Concluir / Fixar / Favoritar).
 *   Puxar até o fim dispara automaticamente com feedback tátil.
 * - Puxar para a ESQUERDA: revela ações administrativas (Editar / Excluir / etc.).
 * - Desktop: botão discreto "⋯" aparece ao passar o mouse e abre/fecha a bandeja.
 * - Delegação única no document: zero vazamento de listeners em re-renders.
 */

const DIRECTION_LOCK_PX = 8;
const SNAP_OPEN_PX = 44;
const INSTANT_TRIGGER_PX = 104;
const MAX_RIGHT_PULL = 132;
const MAX_LEFT_TRAY = 220;

let openRow = null;
let openSide = null; // 'left' (revealed right-swipe tray) | 'right' (revealed left-swipe tray)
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
  const w = tray.scrollWidth || tray.offsetWidth || 76;
  return Math.min(side === 'left' ? 92 : MAX_LEFT_TRAY, Math.max(68, w));
}

function setRowTranslate(row, x, animate = false) {
  const surface = getSurface(row);
  if (!surface) return;
  surface.style.transition = animate
    ? 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)'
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
  haptic('light');
}

function toggleDesktopMenu(row) {
  if (!row) return;
  if (openRow === row && openSide === 'right') {
    closeSwipeRow(row, true);
    return;
  }
  const hasRightTray = !!row.querySelector(':scope > .swipe-tray-right');
  const hasLeftTray = !!row.querySelector(':scope > .swipe-tray-left');
  if (hasRightTray) {
    openSwipeTo(row, 'right');
  } else if (hasLeftTray) {
    openSwipeTo(row, 'left');
  }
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

  // Touch swipe handling (mobile / Android WebView)
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const row = e.target.closest('.swipe-row');

    // Toque fora da linha aberta -> fecha suavemente
    if (openRow && openRow !== row) {
      closeSwipeRow(openRow, true);
    }

    if (!row) {
      activeRow = null;
      return;
    }

    // Não interceptar gestos iniciados em botões de bandeja já expostos ou inputs
    if (e.target.closest('.swipe-tray-left, .swipe-tray-right, input, select, textarea')) {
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

    if (openRow === row) {
      baseOffset = openSide === 'left' ? leftW : -rightW;
    } else {
      baseOffset = 0;
    }
    currentX = baseOffset;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!activeRow || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;

    if (!locked) {
      if (Math.abs(dx) < DIRECTION_LOCK_PX && Math.abs(dy) < DIRECTION_LOCK_PX) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.05) {
        locked = 'v';
        activeRow = null;
        return;
      }
      locked = 'h';
      activeRow.classList.add('swipe-dragging');
    }

    if (locked !== 'h') return;
    e.preventDefault();

    let next = baseOffset + dx;

    // Limites com resistência elástica suave
    if (next > 0) {
      if (!hasLeftTray) {
        next = Math.min(18, next * 0.15);
      } else if (next > MAX_RIGHT_PULL) {
        next = MAX_RIGHT_PULL + (next - MAX_RIGHT_PULL) * 0.2;
      }
    } else if (next < 0) {
      if (!hasRightTray) {
        next = Math.max(-18, next * 0.15);
      } else if (next < -rightW) {
        next = -rightW + (next + rightW) * 0.22;
      }
    }

    currentX = next;
    setRowTranslate(activeRow, next, false);

    // Feedback tátil ao cruzar o ponto de disparo automático na direita
    const instantBtn = activeRow.querySelector(':scope > .swipe-tray-left [data-swipe-instant="1"]');
    const nowArmed = !!(instantBtn && next >= INSTANT_TRIGGER_PX);
    if (nowArmed !== armed) {
      armed = nowArmed;
      activeRow.classList.toggle('swipe-armed', armed);
      if (armed) haptic('medium');
    }
  }, { passive: false });

  const finishTouch = () => {
    if (!activeRow) return;
    const row = activeRow;
    const wasHorizontal = locked === 'h';
    activeRow = null;
    locked = null;

    if (!wasHorizontal) return;

    suppressClickUntil = Date.now() + 260;
    row.classList.remove('swipe-dragging');

    // Disparo imediato ao puxar completamente para a direita (ex: concluir/favoritar)
    const instantBtn = row.querySelector(':scope > .swipe-tray-left [data-swipe-instant="1"]');
    if (hasLeftTray && instantBtn && currentX >= INSTANT_TRIGGER_PX) {
      closeSwipeRow(row, true);
      setTimeout(() => instantBtn.click(), 60);
      return;
    }

    // Snap aberto para a direita (bandeja esquerda)
    if (hasLeftTray && currentX >= SNAP_OPEN_PX) {
      openSwipeTo(row, 'left');
      return;
    }

    // Snap aberto para a esquerda (bandeja direita)
    if (hasRightTray && currentX <= -SNAP_OPEN_PX) {
      openSwipeTo(row, 'right');
      return;
    }

    // Caso contrário, volta suavemente ao repouso
    closeSwipeRow(row, true);
  };

  document.addEventListener('touchend', finishTouch, { passive: true });
  document.addEventListener('touchcancel', finishTouch, { passive: true });

  // Captura de clique: suprime clique fantasma pós-swipe, trata botão ⋯ e fecha linha aberta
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
      toggleDesktopMenu(row);
      return;
    }

    // Clicou em uma ação dentro da bandeja -> fecha após disparar
    if (e.target.closest('.swipe-tray-left, .swipe-tray-right')) {
      const row = e.target.closest('.swipe-row');
      setTimeout(() => closeSwipeRow(row, true), 40);
      return;
    }

    // Se havia uma linha aberta e clicou na própria superfície ou fora -> fecha primeiro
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
 * Helper declarativo para renderizar uma linha limpa de 2 linhas com ações ocultas no swipe.
 * Mantém a tela limpa e revela ações administrativas somente ao puxar para o lado (ou no ⋯ desktop).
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
  showDesktopMore = true
} = {}) {
  const leftTrayHtml = rightSwipe ? `
    <div class="swipe-tray swipe-tray-left">
      <button
        type="button"
        class="swipe-act swipe-act-${esc(rightSwipe.tone || 'accent')}"
        data-action="${esc(rightSwipe.action)}"
        ${rightSwipe.instant !== false ? 'data-swipe-instant="1"' : ''}
        ${buildDataAttrs(rightSwipe.attrs)}
        aria-label="${esc(rightSwipe.label)}"
      >
        ${rightSwipe.ico ? icon(rightSwipe.ico, 15) : ''}
        <span>${esc(rightSwipe.label)}</span>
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

  const hasAnyTray = !!(rightSwipe || leftActions.length);
  const moreBtnHtml = (hasAnyTray && showDesktopMore)
    ? `<button type="button" class="swipe-more-btn" data-swipe-toggle="1" aria-label="Mais ações" title="Ações">${icon('more', 15)}</button>`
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
