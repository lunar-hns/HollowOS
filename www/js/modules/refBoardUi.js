/**
 * Quadro de Referências estilo PureRef Mobile (canvas infinito com pan, pinch-to-zoom,
 * arrastar/redimensionar, P&B de valores, notas adesivas, paletas e integração com Inspiração).
 */
import { state, saveState } from '../state.js';
import { esc, safeCopy, safeImageUrl, toast, toastUndo, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { ensureInspirationState } from '../services/inspiration.js';
import { deleteMedia, getMedia, putMedia } from '../services/mediaStore.js';
import {
  BOARD_BG_PRESETS,
  boardInk,
  IDB_REF_PREFIX,
  addImageItem,
  addNoteItem,
  addPaletteItem,
  autoArrangeBoard,
  bringToFront,
  clampZoom,
  createBoard,
  deleteBoard,
  duplicateBoard,
  ensureRefBoardState,
  extractIdbRefs,
  fitViewToItems,
  getActiveBoard,
  importCollectionToBoard,
  isIdbRef,
  removeItem,
  renameBoard,
  updateItem
} from '../services/refBoard.js';
import { renderVidaHeader } from './vidaShell.js';

let selectedItemId = '';
let fullscreen = false;
let saveDebounceTimer = null;

/** Cache em memória de ObjectURL/dataURL para chaves `idb:rb_*`. */
const mediaUrlCache = new Map();
const mediaPending = new Set();

function scheduleSaveState() {
  if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    saveState({ notify: false });
  }, 300);
}

function flushSaveState(opts = { immediate: true }) {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  saveState(opts);
}

function dataUrlToObjectUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:') || typeof URL?.createObjectURL !== 'function') {
    return dataUrl;
  }
  try {
    const [head, b64] = dataUrl.split(',');
    const mime = head.match(/:(.*?);/)?.[1] || 'image/jpeg';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return dataUrl;
  }
}

function revokeCachedMedia(src) {
  const cached = mediaUrlCache.get(src);
  if (cached && cached.startsWith('blob:') && typeof URL?.revokeObjectURL === 'function') {
    try { URL.revokeObjectURL(cached); } catch { /* ignore */ }
  }
  mediaUrlCache.delete(src);
}

function isMediaKeyInUse(rb, key) {
  const ref = `idb:${key}`;
  return (rb?.boards || []).some((b) => (b.items || []).some((it) => it.kind === 'image' && it.src === ref));
}

function cleanupOrphanMedia(keys) {
  const rb = rbState();
  for (const key of keys) {
    if (!isMediaKeyInUse(rb, key)) {
      revokeCachedMedia(`idb:${key}`);
      deleteMedia(key).catch(() => {});
    }
  }
}

function hydrateBoardImages() {
  const imgs = document.querySelectorAll('#rb-stage img[data-rb-media]');
  imgs.forEach((img) => {
    const ref = img.dataset.rbMedia;
    if (!isIdbRef(ref)) return;
    if (mediaUrlCache.has(ref)) {
      const url = mediaUrlCache.get(ref);
      if (img.src !== url) img.src = url;
      return;
    }
    if (mediaPending.has(ref)) return;
    mediaPending.add(ref);
    const key = ref.slice('idb:'.length);
    getMedia(key)
      .then((dataUrl) => {
        if (!dataUrl) return;
        const url = dataUrlToObjectUrl(dataUrl);
        mediaUrlCache.set(ref, url);
        document.querySelectorAll(`#rb-stage img[data-rb-media="${CSS.escape(ref)}"]`).forEach((el) => {
          el.src = url;
        });
      })
      .catch(() => {})
      .finally(() => { mediaPending.delete(ref); });
  });
}

function rbState() {
  state.refBoard = ensureRefBoardState(state.refBoard);
  return state.refBoard;
}

function activeBoard() {
  return getActiveBoard(rbState());
}

/** Compressão direta sem abrir cropper (ideal para subir várias referências de uma vez). */
function compressBoardImage(file, maxSide = 960, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const targetW = 180;
        const targetH = Math.max(90, Math.round((h / w) * targetW));
        resolve({ src: canvas.toDataURL('image/jpeg', quality), w: targetW, h: targetH });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function renderItem(it) {
  const isSel = it.id === selectedItemId;
  const cls = `rb-item rb-item-${it.kind} ${isSel ? 'is-selected' : ''} ${it.locked ? 'is-locked' : ''}`;
  const transform = `translate(${it.x}px, ${it.y}px) rotate(${it.rot || 0}deg)${it.flipX ? ' scaleX(-1)' : ''}`;
  const style = `width:${it.w}px;height:${it.h}px;z-index:${it.z || 1};opacity:${it.opacity ?? 1};transform:${transform}`;
  let inner = '';
  if (it.kind === 'image') {
    if (isIdbRef(it.src)) {
      const cached = mediaUrlCache.get(it.src) || '';
      inner = `<img src="${esc(cached)}" data-rb-media="${esc(it.src)}" alt="${esc(it.title || '')}" draggable="false" loading="lazy">`;
    } else {
      const src = safeImageUrl(it.src);
      inner = `<img src="${esc(src)}" alt="${esc(it.title || '')}" draggable="false" loading="lazy">`;
    }
  } else if (it.kind === 'note') {
    inner = `<div class="rb-note-text">${esc(it.text || 'Nota vazia')}</div>`;
  } else if (it.kind === 'palette') {
    inner = `
      <div class="rb-palette-title">${esc(it.title || 'Paleta')}</div>
      <div class="rb-palette-row">
        ${(it.colors || []).map((hex) => `<button type="button" class="rb-palette-swatch" style="background:${esc(hex)}" data-action="rb-copy-hex" data-hex="${esc(hex)}" aria-label="Copiar ${esc(hex)}" title="${esc(hex)}"></button>`).join('')}
      </div>`;
  }
  const handle = isSel && !it.locked ? '<span class="rb-resize" data-rb-resize="1" aria-hidden="true"></span>' : '';
  return `<div class="${cls}" data-rb-item="${esc(it.id)}" style="${style}">${inner}${handle}</div>`;
}

export function renderRefBoardPage() {
  const rb = rbState();
  const board = activeBoard();
  const selItem = board.items.find((i) => i.id === selectedItemId) || null;
  if (!selItem) selectedItemId = '';
  const zoomPct = Math.round((board.view.zoom || 1) * 100);

  const headActions = `
    <button type="button" class="btn btn-xs btn-ghost" data-action="rb-board-new">+ Quadro</button>
    <button type="button" class="btn btn-icon" data-action="rb-fullscreen" aria-label="Tela cheia" title="Tela cheia">${icon('maximize', 15)}</button>`;

  const boardTabs = `
    <div class="row mb-2" style="gap:6px;align-items:center">
      <div class="seg-scroll flex-1" role="tablist" aria-label="Quadros">
        ${rb.boards.map((b) => `<button type="button" role="tab" aria-selected="${b.id === board.id}" class="seg-chip ${b.id === board.id ? 'active' : ''}" data-action="rb-board-pick" data-id="${esc(b.id)}">${esc(b.name)}</button>`).join('')}
      </div>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-board-manage" aria-label="Gerenciar quadros" title="Gerenciar quadros">${icon('settings', 13)} Quadros</button>
    </div>`;

  const toolbar = `
    <div class="rb-toolbar" role="toolbar" aria-label="Ferramentas do quadro">
      ${fullscreen ? '<button type="button" class="btn btn-xs btn-primary" data-action="rb-fullscreen">Sair</button>' : ''}
      <label class="btn btn-xs btn-ghost" style="cursor:pointer">
        ${icon('image', 12)} Foto
        <input type="file" accept="image/*" multiple class="hidden" data-action="rb-upload">
      </label>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-import-col">${icon('star', 12)} Coleção</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-note-add">${icon('edit', 12)} Nota</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-palette-add">${icon('sparkles', 12)} Paleta</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-arrange">Organizar</button>
      <button type="button" class="btn btn-xs ${board.grayscale ? 'btn-cyan' : 'btn-ghost'}" data-action="rb-gray" aria-pressed="${!!board.grayscale}">P&amp;B</button>
      <button type="button" class="btn btn-xs ${board.grid ? 'btn-cyan' : 'btn-ghost'}" data-action="rb-grid" aria-pressed="${!!board.grid}">Grade</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-bg">Fundo</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-fit">Enquadrar</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-zoom-out" aria-label="Diminuir zoom">−</button>
      <span class="tiny mono muted rb-zoom-lbl">${zoomPct}%</span>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-zoom-in" aria-label="Aumentar zoom">+</button>
    </div>`;

  const selBar = selItem ? `
    <div class="rb-sel-bar" role="toolbar" aria-label="Item selecionado">
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-item-flip">Espelhar</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-item-rot">Girar 90°</button>
      <button type="button" class="btn btn-xs btn-ghost" data-action="rb-item-opacity">Opac. ${Math.round((selItem.opacity ?? 1) * 100)}%</button>
      <button type="button" class="btn btn-xs ${selItem.locked ? 'btn-cyan' : 'btn-ghost'}" data-action="rb-item-lock">${selItem.locked ? 'Travado' : 'Travar'}</button>
      ${selItem.kind === 'note' ? '<button type="button" class="btn btn-xs btn-ghost" data-action="rb-note-edit">Editar</button>' : ''}
      <button type="button" class="btn btn-xs btn-ghost danger" data-action="rb-item-del">${icon('trash', 12)}</button>
    </div>` : '';

  return `
    <section class="panel panel-hero rb-page ${fullscreen ? 'is-fullscreen' : ''}">
      ${fullscreen ? '' : renderVidaHeader('referencias', { pencil: false, actions: headActions, title: 'Ateliê' })}
      ${fullscreen ? '' : boardTabs}
      ${toolbar}
      <div id="rb-canvas" class="rb-canvas ${board.grid ? 'has-grid' : ''} ${board.grayscale ? 'is-gray' : ''}" style="--rb-bg:${esc(board.bg)};--rb-ink:${boardInk(board.bg)}">
        <div id="rb-stage" class="rb-stage" style="transform:translate(${board.view.x}px,${board.view.y}px) scale(${board.view.zoom})">
          ${board.items.map(renderItem).join('')}
        </div>
        ${board.items.length ? '' : '<div class="rb-empty"><span class="small bold">Quadro vazio</span><span class="tiny muted">Adicione fotos, notas, paletas ou importe uma coleção de Inspiração.</span></div>'}
        ${selBar}
      </div>
    </section>`;
}

/* Canvas que já tem os gestos. WeakSet em vez de data-atributo: o morph.js remove atributos que
   não estão no template, e o canvas sobrevive aos renders — com atributo, cada render somava
   mais uma cópia dos listeners (e a roda do mouse dava zoom N vezes). */
const boundCanvases = new WeakSet();

/** Anexa gestos touch/mouse de pan, pinch-to-zoom, arraste e redimensionamento ao canvas. */
export function mountRefBoardCanvas(render) {
  hydrateBoardImages();
  const canvas = document.getElementById('rb-canvas');
  if (!canvas || boundCanvases.has(canvas)) return;
  boundCanvases.add(canvas);

  const pointers = new Map();
  let mode = ''; // 'pan' | 'pinch' | 'drag' | 'resize'
  let startDist = 0;
  let startZoom = 1;
  let activeId = '';
  let startPos = { x: 0, y: 0, ix: 0, iy: 0, iw: 0, ih: 0, ratio: 1 };
  let moved = false;

  const getStage = () => document.getElementById('rb-stage');

  const applyStage = (b) => {
    const stage = getStage();
    if (stage) stage.style.transform = `translate(${b.view.x}px,${b.view.y}px) scale(${b.view.zoom})`;
    const lbl = document.querySelector('.rb-zoom-lbl');
    if (lbl) lbl.textContent = `${Math.round(b.view.zoom * 100)}%`;
  };

  // Bloqueia pull-to-refresh e rolagem da página enquanto interage no canvas.
  canvas.addEventListener('touchmove', (e) => {
    if (e.target.closest('.rb-sel-bar')) return;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.rb-sel-bar') || e.target.closest('.rb-palette-swatch')) return;
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;

    const board = activeBoard();
    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      mode = 'pinch';
      startDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      startZoom = board.view.zoom || 1;
      return;
    }

    const resizeEl = e.target.closest('[data-rb-resize]');
    const itemEl = e.target.closest('[data-rb-item]');
    if (resizeEl && itemEl) {
      const it = board.items.find((x) => x.id === itemEl.dataset.rbItem);
      if (!it || it.locked) return;
      mode = 'resize';
      activeId = it.id;
      startPos = { x: e.clientX, y: e.clientY, ix: it.x, iy: it.y, iw: it.w, ih: it.h, ratio: it.h / Math.max(1, it.w) };
      return;
    }

    if (itemEl) {
      const it = board.items.find((x) => x.id === itemEl.dataset.rbItem);
      if (!it) return;
      activeId = it.id;
      mode = it.locked ? 'pan' : 'drag';
      startPos = { x: e.clientX, y: e.clientY, ix: it.x, iy: it.y, iw: it.w, ih: it.h, ratio: 1 };
      return;
    }

    mode = 'pan';
    activeId = '';
    startPos = { x: e.clientX, y: e.clientY, ix: board.view.x, iy: board.view.y, iw: 0, ih: 0, ratio: 1 };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const board = activeBoard();

    if (mode === 'pinch' && pointers.size >= 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      board.view.zoom = clampZoom(startZoom * (dist / startDist));
      applyStage(board);
      moved = true;
      return;
    }

    const dx = e.clientX - startPos.x;
    const dy = e.clientY - startPos.y;
    if (Math.hypot(dx, dy) > 4) moved = true;

    if (mode === 'pan') {
      board.view.x = Math.round(startPos.ix + dx);
      board.view.y = Math.round(startPos.iy + dy);
      applyStage(board);
      scheduleSaveState();
    } else if (mode === 'drag' && activeId) {
      const it = board.items.find((x) => x.id === activeId);
      if (!it) return;
      const z = board.view.zoom || 1;
      it.x = Math.round(startPos.ix + dx / z);
      it.y = Math.round(startPos.iy + dy / z);
      const el = getStage()?.querySelector(`[data-rb-item="${activeId}"]`);
      if (el) el.style.transform = `translate(${it.x}px, ${it.y}px) rotate(${it.rot || 0}deg)${it.flipX ? ' scaleX(-1)' : ''}`;
    } else if (mode === 'resize' && activeId) {
      const it = board.items.find((x) => x.id === activeId);
      if (!it) return;
      const z = board.view.zoom || 1;
      const nextW = Math.max(72, Math.round(startPos.iw + dx / z));
      const nextH = it.kind === 'image' ? Math.max(72, Math.round(nextW * startPos.ratio)) : Math.max(56, Math.round(startPos.ih + dy / z));
      it.w = nextW;
      it.h = nextH;
      const el = getStage()?.querySelector(`[data-rb-item="${activeId}"]`);
      if (el) {
        el.style.width = `${nextW}px`;
        el.style.height = `${nextH}px`;
      }
    }
  });

  const endPointer = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    const board = activeBoard();
    if (!moved) {
      if (activeId) {
        selectedItemId = activeId;
        bringToFront(board, activeId);
      } else if (mode === 'pan') {
        selectedItemId = '';
      }
      scheduleSaveState();
      render();
    } else if (mode) {
      scheduleSaveState();
    }
    if (pointers.size === 0) mode = '';
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const board = activeBoard();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    board.view.zoom = clampZoom((board.view.zoom || 1) * factor);
    applyStage(board);
    scheduleSaveState();
  }, { passive: false });
}

function openNoteModal(render, editing = null) {
  openModal(
    editing ? 'Editar nota' : 'Nova nota',
    `<div class="field mb-0"><label class="label" for="rb-note-inp">Texto</label><textarea class="textarea" id="rb-note-inp" rows="4" placeholder="Anotação de luz, anatomia, ideia...">${esc(editing?.text || '')}</textarea></div>`,
    '<button type="button" class="btn btn-primary" id="rb-note-ok">Salvar</button>'
  );
  document.getElementById('rb-note-ok').onclick = () => {
    const text = document.getElementById('rb-note-inp')?.value.trim();
    if (!text) return toast('Escreva algo na nota.', 'amber');
    const board = activeBoard();
    if (editing) updateItem(board, editing.id, { text });
    else addNoteItem(board, { text, x: 24, y: 24 });
    saveState();
    closeModal();
    render();
  };
}

function openPaletteModal(render) {
  const presets = [
    ['Noite Neon', ['#0f172a', '#38bdf8', '#f472b6', '#fef08a']],
    ['Quente Retrô', ['#281c18', '#c86d51', '#e8a87c', '#faf3e0']],
    ['Floresta', ['#0b3d2e', '#1e7f5c', '#a8e6cf', '#ffd3b6']]
  ];
  openModal('Nova paleta', `
    <div class="col" style="gap:10px">
      <div class="list-stack">
        ${presets.map(([name, cols], i) => `
          <button type="button" class="diet-pick-row" data-rb-pal="${i}">
            <span class="flex-1 small bold" style="text-align:left">${name}</span>
            <span class="row" style="gap:3px">${cols.map((c) => `<i style="width:14px;height:14px;border-radius:4px;background:${c};display:inline-block"></i>`).join('')}</span>
          </button>`).join('')}
      </div>
      <div class="field mb-0">
        <label class="label" for="rb-pal-hex">Ou cole hexes (separados por vírgula)</label>
        <input class="input" id="rb-pal-hex" placeholder="#0f172a, #38bdf8, #f472b6">
      </div>
    </div>`,
  '<button type="button" class="btn btn-primary" id="rb-pal-ok">Adicionar</button>',
  { noAutoFocus: true });

  document.querySelectorAll('[data-rb-pal]').forEach((btn) => {
    btn.onclick = () => {
      const [title, colors] = presets[Number(btn.dataset.rbPal)];
      addPaletteItem(activeBoard(), { title, colors });
      saveState();
      closeModal();
      render();
    };
  });
  document.getElementById('rb-pal-ok').onclick = () => {
    const raw = document.getElementById('rb-pal-hex')?.value || '';
    const colors = raw.split(/[,\s]+/).map((s) => s.trim()).filter((s) => /^#[0-9a-f]{6}$/i.test(s));
    if (!colors.length) return toast('Informe pelo menos uma cor #RRGGBB.', 'amber');
    addPaletteItem(activeBoard(), { title: 'Paleta', colors });
    saveState();
    closeModal();
    render();
  };
}

function openImportCollectionModal(render) {
  state.inspiration = ensureInspirationState(state.inspiration);
  const cols = state.inspiration.collections;
  openModal('Importar coleção de Inspiração', `
    <div class="list-stack">
      ${cols.map((c) => {
        const pins = state.inspiration.saved.filter((s) => s.collectionId === c.id && s.image);
        return `
          <button type="button" class="diet-pick-row" data-rb-col="${esc(c.id)}">
            <span class="hub-tile-ico">${icon('star', 14)}</span>
            <span class="flex-1" style="text-align:left"><strong class="small">${esc(c.name)}</strong></span>
            <span class="tiny muted">${pins.length} img</span>
          </button>`;
      }).join('')}
    </div>`, '', { noAutoFocus: true });

  document.querySelectorAll('[data-rb-col]').forEach((btn) => {
    btn.onclick = () => {
      const colId = btn.dataset.rbCol;
      const pins = state.inspiration.saved.filter((s) => s.collectionId === colId && s.image);
      const board = activeBoard();
      const res = importCollectionToBoard(board, pins);
      if (res.added > 0) {
        board.view = fitViewToItems(board);
        saveState();
        toast(`${res.added} referência(s) adicionada(s)!`, 'emerald');
      } else {
        toast('Nenhuma imagem nova nessa coleção.', '');
      }
      closeModal();
      render();
    };
  });
}

function openManageBoardsModal(render) {
  const rb = rbState();
  const board = activeBoard();
  openModal('Gerenciar quadros', `
    <div class="col" style="gap:10px">
      <div class="field mb-0">
        <label class="label" for="rb-rename-inp">Renomear quadro atual</label>
        <div class="row" style="gap:6px">
          <input class="input flex-1" id="rb-rename-inp" value="${esc(board.name)}" maxlength="40">
          <button type="button" class="btn btn-primary" id="rb-rename-ok">Salvar</button>
        </div>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-ghost flex-1" id="rb-dup-ok">Duplicar</button>
        <button type="button" class="btn btn-sm btn-ghost danger flex-1" id="rb-del-ok" ${rb.boards.length <= 1 ? 'disabled' : ''}>Apagar quadro</button>
      </div>
    </div>`, '', { noAutoFocus: true });

  document.getElementById('rb-rename-ok').onclick = () => {
    const name = document.getElementById('rb-rename-inp')?.value.trim();
    if (!name) return toast('Informe um nome válido.', 'amber');
    const res = renameBoard(rbState(), board.id, name);
    if (res.renamed) {
      state.refBoard = res.state;
      flushSaveState({ immediate: true });
      toast('Quadro renomeado!', 'emerald');
    }
    closeModal();
    render();
  };
  document.getElementById('rb-dup-ok').onclick = () => {
    const res = duplicateBoard(rbState(), board.id);
    if (res.board) {
      state.refBoard = res.state;
      selectedItemId = '';
      flushSaveState({ immediate: true });
      toast('Quadro duplicado!', 'emerald');
    }
    closeModal();
    render();
  };
  document.getElementById('rb-del-ok').onclick = () => {
    const orphanKeys = extractIdbRefs(board);
    const res = deleteBoard(rbState(), board.id);
    if (!res.deleted) return toast('Mantenha pelo menos um quadro.', 'amber');
    state.refBoard = res.state;
    selectedItemId = '';
    cleanupOrphanMedia(orphanKeys);
    flushSaveState({ immediate: true });
    closeModal();
    render();
  };
}

export const REFBOARD_ACTIONS = {
  'rb-fullscreen': (_, render) => { fullscreen = !fullscreen; render(); },
  'rb-board-pick': (el, render) => {
    rbState().activeBoardId = el.dataset.id;
    selectedItemId = '';
    flushSaveState({ notify: false, immediate: true });
    render();
  },
  'rb-board-manage': (_, render) => openManageBoardsModal(render),
  'rb-board-new': (_, render) => {
    openModal('Novo quadro', '<div class="field mb-0"><label class="label" for="rb-bn">Nome</label><input class="input" id="rb-bn" placeholder="Ex: Personagem, Cenário, UI"></div>', '<button type="button" class="btn btn-primary" id="rb-bn-ok">Criar</button>');
    document.getElementById('rb-bn-ok').onclick = () => {
      const name = document.getElementById('rb-bn')?.value.trim();
      state.refBoard = createBoard(rbState(), name).state;
      selectedItemId = '';
      flushSaveState({ immediate: true });
      closeModal();
      render();
    };
  },
  'rb-board-del': (_, render) => {
    const orphanKeys = extractIdbRefs(activeBoard());
    const res = deleteBoard(rbState(), activeBoard().id);
    if (!res.deleted) return toast('Mantenha pelo menos um quadro.', 'amber');
    state.refBoard = res.state;
    selectedItemId = '';
    cleanupOrphanMedia(orphanKeys);
    flushSaveState({ immediate: true });
    render();
  },
  'rb-import-col': (_, render) => openImportCollectionModal(render),
  'rb-note-add': (_, render) => openNoteModal(render),
  'rb-note-edit': (_, render) => {
    const it = activeBoard().items.find((x) => x.id === selectedItemId);
    if (it) openNoteModal(render, it);
  },
  'rb-palette-add': (_, render) => openPaletteModal(render),
  'rb-copy-hex': (el) => { safeCopy(el.dataset.hex); toast(`Copiado: ${el.dataset.hex}`, 'emerald'); },
  'rb-arrange': (_, render) => {
    const board = activeBoard();
    autoArrangeBoard(board, 3, 16);
    board.view = fitViewToItems(board);
    saveState();
    playSfx('pop');
    render();
  },
  'rb-gray': (_, render) => {
    const board = activeBoard();
    board.grayscale = !board.grayscale;
    saveState({ notify: false });
    render();
  },
  'rb-grid': (_, render) => {
    const board = activeBoard();
    board.grid = !board.grid;
    saveState({ notify: false });
    render();
  },
  'rb-bg': (_, render) => {
    const board = activeBoard();
    const idx = BOARD_BG_PRESETS.findIndex((p) => p.hex.toLowerCase() === String(board.bg || '').toLowerCase());
    board.bg = BOARD_BG_PRESETS[(idx + 1) % BOARD_BG_PRESETS.length].hex;
    saveState({ notify: false });
    render();
  },
  'rb-fit': (_, render) => {
    const board = activeBoard();
    board.view = fitViewToItems(board);
    saveState({ notify: false });
    render();
  },
  'rb-zoom-in': (_, render) => {
    const board = activeBoard();
    board.view.zoom = clampZoom((board.view.zoom || 1) * 1.2);
    saveState({ notify: false });
    render();
  },
  'rb-zoom-out': (_, render) => {
    const board = activeBoard();
    board.view.zoom = clampZoom((board.view.zoom || 1) / 1.2);
    saveState({ notify: false });
    render();
  },
  'rb-item-flip': (_, render) => {
    const board = activeBoard();
    const it = board.items.find((x) => x.id === selectedItemId);
    if (!it) return;
    it.flipX = !it.flipX;
    saveState();
    render();
  },
  'rb-item-rot': (_, render) => {
    const board = activeBoard();
    const it = board.items.find((x) => x.id === selectedItemId);
    if (!it) return;
    it.rot = ((Number(it.rot) || 0) + 90) % 360;
    saveState();
    render();
  },
  'rb-item-opacity': (_, render) => {
    const board = activeBoard();
    const it = board.items.find((x) => x.id === selectedItemId);
    if (!it) return;
    const cur = Number(it.opacity ?? 1);
    it.opacity = cur > 0.85 ? 0.7 : (cur > 0.55 ? 0.4 : 1);
    saveState();
    render();
  },
  'rb-item-lock': (_, render) => {
    const board = activeBoard();
    const it = board.items.find((x) => x.id === selectedItemId);
    if (!it) return;
    it.locked = !it.locked;
    saveState();
    render();
  },
  'rb-item-del': (_, render) => {
    const board = activeBoard();
    const removed = removeItem(board, selectedItemId);
    if (!removed) return;
    selectedItemId = '';
    if (removed.kind === 'image' && isIdbRef(removed.src)) {
      cleanupOrphanMedia([removed.src.slice('idb:'.length)]);
    }
    flushSaveState({ immediate: true });
    render();
    toastUndo('Referência removida', () => {
      board.items.push(removed);
      flushSaveState({ immediate: true });
      render();
    });
  }
};

export function handleRefBoardChange(act, el, render) {
  if (act !== 'rb-upload' || !el.files?.length) return false;
  const files = [...el.files];
  const board = activeBoard();
  Promise.all(files.map(async (f) => {
    const im = await compressBoardImage(f);
    const key = `rb_${uid('img')}`;
    const ref = `${IDB_REF_PREFIX}${key.slice('rb_'.length)}`;
    await putMedia(key, im.src);
    mediaUrlCache.set(ref, dataUrlToObjectUrl(im.src));
    return { src: ref, w: im.w, h: im.h };
  }))
    .then((imgs) => {
      imgs.forEach((im, idx) => {
        const col = (board.items.length + idx) % 3;
        const row = Math.floor((board.items.length + idx) / 3);
        addImageItem(board, { src: im.src, x: 20 + col * 186, y: 20 + row * 226, w: im.w, h: im.h });
      });
      board.view = fitViewToItems(board);
      flushSaveState({ immediate: true });
      toast(`${imgs.length} foto(s) adicionada(s)!`, 'emerald');
      render();
    })
    .catch(() => toast('Não foi possível salvar uma das imagens.', 'rose'));
  return true;
}
