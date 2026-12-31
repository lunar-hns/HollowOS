/**
 * Modelo puro do Quadro de Referências estilo PureRef Mobile.
 * Sem DOM nem state: testável diretamente em tests/unit.
 */
import { uid } from '../utils.js';

export const BOARD_BG_PRESETS = [
  { id: 'pureref', label: 'Grafite', hex: '#14161b' },
  { id: 'oled', label: 'Preto', hex: '#050608' },
  { id: 'midgray', label: 'Cinza 50%', hex: '#6e737c' },
  { id: 'paper', label: 'Papel', hex: '#ebe6dc' }
];

/** Cor de texto legível direto sobre o fundo do quadro (o fundo é escolha do usuário, não do tema). */
export function boardInk(bg) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(bg || '').trim());
  const n = m ? parseInt(m[1], 16) : 0x14161b;
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  // Escolhe o lado (claro/escuro) de maior contraste: (1.05 / (L + .05)) vs ((L + .05) / .05)
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.05 ? '#f8fafc' : '#14161b';
}

export const clampZoom = (z) => {
  const n = Number(z);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0.25, Math.min(4, Math.round(n * 100) / 100));
};

function defaultBoard(id = 'rb_default', name = 'Quadro Principal') {
  return {
    id,
    name,
    bg: '#14161b',
    grayscale: false,
    grid: false,
    view: { x: 0, y: 0, zoom: 1 },
    items: []
  };
}

export function ensureRefBoardState(raw) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const boards = Array.isArray(base.boards) && base.boards.length
    ? base.boards.map((b, idx) => ({
        ...defaultBoard(b?.id || `rb_${idx + 1}`, String(b?.name || 'Quadro').slice(0, 40)),
        ...(b || {}),
        view: {
          x: Number(b?.view?.x) || 0,
          y: Number(b?.view?.y) || 0,
          zoom: clampZoom(b?.view?.zoom ?? 1)
        },
        items: Array.isArray(b?.items) ? b.items : []
      }))
    : [defaultBoard()];
  const activeBoardId = boards.some((b) => b.id === base.activeBoardId) ? base.activeBoardId : boards[0].id;
  return { activeBoardId, boards };
}

/** Quadro ativo. Em estado já normalizado devolve o PRÓPRIO objeto (não uma cópia): a tela muda
 *  zoom, fundo, grade e cinza direto nele, e uma cópia fazia essas mudanças se perderem. */
export function getActiveBoard(rb) {
  const s = rb && Array.isArray(rb.boards) && rb.boards.length ? rb : ensureRefBoardState(rb);
  return s.boards.find((b) => b.id === s.activeBoardId) || s.boards[0];
}

export function createBoard(rb, name) {
  const s = ensureRefBoardState(rb);
  const clean = String(name || '').trim().slice(0, 40) || `Quadro ${s.boards.length + 1}`;
  const board = defaultBoard(uid('rb'), clean);
  s.boards.push(board);
  s.activeBoardId = board.id;
  return { state: s, board };
}

export const IDB_REF_PREFIX = 'idb:rb_';

export const isIdbRef = (src) => typeof src === 'string' && src.startsWith(IDB_REF_PREFIX);

export function extractIdbRefs(board) {
  const keys = [];
  for (const it of (board?.items || [])) {
    if (it?.kind === 'image' && isIdbRef(it.src)) {
      keys.push(it.src.slice('idb:'.length));
    }
  }
  return keys;
}

export function renameBoard(rb, boardId, name) {
  const s = ensureRefBoardState(rb);
  const board = s.boards.find((b) => b.id === boardId);
  if (!board) return { state: s, renamed: false };
  const clean = String(name || '').trim().slice(0, 40);
  if (!clean) return { state: s, renamed: false };
  board.name = clean;
  return { state: s, board, renamed: true };
}

export function duplicateBoard(rb, boardId) {
  const s = ensureRefBoardState(rb);
  const src = s.boards.find((b) => b.id === boardId);
  if (!src) return { state: s, board: null };
  const copy = {
    ...defaultBoard(uid('rb'), `${src.name} (cópia)`.slice(0, 40)),
    bg: src.bg,
    grayscale: !!src.grayscale,
    grid: !!src.grid,
    view: { ...src.view },
    items: (src.items || []).map((it) => ({ ...it, id: uid('rbi') }))
  };
  s.boards.push(copy);
  s.activeBoardId = copy.id;
  return { state: s, board: copy };
}

export function deleteBoard(rb, boardId) {
  const s = ensureRefBoardState(rb);
  if (s.boards.length <= 1) return { state: s, deleted: false };
  const idx = s.boards.findIndex((b) => b.id === boardId);
  if (idx < 0) return { state: s, deleted: false };
  s.boards.splice(idx, 1);
  if (!s.boards.some((b) => b.id === s.activeBoardId)) {
    s.activeBoardId = s.boards[0].id;
  }
  return { state: s, deleted: true };
}

export function nextZ(board) {
  const items = board?.items || [];
  return items.reduce((max, it) => Math.max(max, Number(it.z) || 0), 0) + 1;
}

export function addImageItem(board, { src, title = '', x = 20, y = 20, w = 180, h = 220 }) {
  if (!board || !src) return null;
  const item = {
    id: uid('rbi'),
    kind: 'image',
    src: String(src),
    title: String(title || '').slice(0, 120),
    x: Number(x) || 0,
    y: Number(y) || 0,
    w: Math.max(72, Number(w) || 180),
    h: Math.max(72, Number(h) || 220),
    z: nextZ(board),
    rot: 0,
    flipX: false,
    opacity: 1,
    locked: false
  };
  board.items.push(item);
  return item;
}

export function addNoteItem(board, { text = '', x = 24, y = 24 }) {
  if (!board) return null;
  const item = {
    id: uid('rbi'),
    kind: 'note',
    text: String(text || '').slice(0, 400),
    x: Number(x) || 0,
    y: Number(y) || 0,
    w: 180,
    h: 120,
    z: nextZ(board),
    rot: 0,
    flipX: false,
    opacity: 1,
    locked: false
  };
  board.items.push(item);
  return item;
}

export function addPaletteItem(board, { colors = [], title = 'Paleta', x = 24, y = 24 }) {
  if (!board) return null;
  const cleanColors = (Array.isArray(colors) ? colors : [])
    .map((c) => String(c || '').trim())
    .filter((c) => /^#[0-9a-f]{6}$/i.test(c))
    .slice(0, 8);
  if (!cleanColors.length) return null;
  const item = {
    id: uid('rbi'),
    kind: 'palette',
    colors: cleanColors,
    title: String(title || 'Paleta').slice(0, 40),
    x: Number(x) || 0,
    y: Number(y) || 0,
    w: 200,
    h: 72,
    z: nextZ(board),
    rot: 0,
    flipX: false,
    opacity: 1,
    locked: false
  };
  board.items.push(item);
  return item;
}

export function importCollectionToBoard(board, pins = [], { cols = 3, w = 170, h = 210, gap = 16 } = {}) {
  if (!board || !Array.isArray(pins)) return { added: 0 };
  const existing = new Set((board.items || []).filter((i) => i.kind === 'image').map((i) => i.src));
  let added = 0;
  let idx = board.items.length;
  for (const pin of pins) {
    const src = String(pin?.image || pin?.src || '').trim();
    if (!src || existing.has(src)) continue;
    existing.add(src);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    addImageItem(board, {
      src,
      title: pin?.title || '',
      x: 20 + col * (w + gap),
      y: 20 + row * (h + gap),
      w,
      h
    });
    added += 1;
    idx += 1;
  }
  return { added };
}

export function autoArrangeBoard(board, cols = 3, gap = 16) {
  const items = board?.items || [];
  if (!items.length) return;
  let col = 0;
  let x = 20;
  let y = 20;
  let rowH = 0;
  for (const it of items) {
    const w = Math.max(72, Number(it.w) || 180);
    const h = Math.max(56, Number(it.h) || 140);
    if (col >= cols) {
      col = 0;
      x = 20;
      y += rowH + gap;
      rowH = 0;
    }
    it.x = x;
    it.y = y;
    x += w + gap;
    rowH = Math.max(rowH, h);
    col += 1;
  }
}

export function bringToFront(board, itemId) {
  const it = (board?.items || []).find((x) => x.id === itemId);
  if (!it) return null;
  it.z = nextZ(board);
  return it;
}

export function updateItem(board, itemId, patch) {
  const it = (board?.items || []).find((x) => x.id === itemId);
  if (!it || !patch || typeof patch !== 'object') return null;
  Object.assign(it, patch);
  return it;
}

export function removeItem(board, itemId) {
  const items = board?.items || [];
  const idx = items.findIndex((x) => x.id === itemId);
  if (idx < 0) return null;
  const [removed] = items.splice(idx, 1);
  return removed;
}

export function fitViewToItems(board, viewW = 360, viewH = 520, pad = 24) {
  const items = board?.items || [];
  if (!items.length) return { x: 0, y: 0, zoom: 1 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    const ix = Number(it.x) || 0;
    const iy = Number(it.y) || 0;
    const iw = Number(it.w) || 180;
    const ih = Number(it.h) || 140;
    minX = Math.min(minX, ix);
    minY = Math.min(minY, iy);
    maxX = Math.max(maxX, ix + iw);
    maxY = Math.max(maxY, iy + ih);
  }
  const contentW = Math.max(1, maxX - minX);
  const contentH = Math.max(1, maxY - minY);
  const zoom = clampZoom(Math.min((viewW - pad * 2) / contentW, (viewH - pad * 2) / contentH));
  const x = Math.round((viewW - contentW * zoom) / 2 - minX * zoom);
  const y = Math.round((viewH - contentH * zoom) / 2 - minY * zoom);
  return { x, y, zoom };
}
