import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_BG_PRESETS,
  IDB_REF_PREFIX,
  boardInk,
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
  renameBoard
} from '../../www/js/services/refBoard.js';
import { normalizeState } from '../../www/js/state.js';

test('refBoard: ensureRefBoardState, createBoard e deleteBoard nunca apagam o último quadro', () => {
  const s = ensureRefBoardState(null);
  assert.equal(s.boards.length, 1);
  assert.equal(s.activeBoardId, s.boards[0].id);
  assert.equal(deleteBoard(s, s.boards[0].id).deleted, false);

  const created = createBoard(s, 'Personagens');
  assert.equal(created.state.boards.length, 2);
  assert.equal(created.state.activeBoardId, created.board.id);

  const del = deleteBoard(created.state, created.board.id);
  assert.equal(del.deleted, true);
  assert.equal(del.state.boards.length, 1);
});

test('refBoard: itens, bringToFront, importação sem duplicar e auto-organizar', () => {
  const rb = ensureRefBoardState(null);
  const board = getActiveBoard(rb);
  const img1 = addImageItem(board, { src: 'https://example.com/1.jpg', title: 'Ref 1' });
  const note = addNoteItem(board, { text: 'Luz lateral' });
  const pal = addPaletteItem(board, { colors: ['#0f172a', '#38bdf8', 'invalido'], title: 'Noite' });
  assert.equal(board.items.length, 3);
  assert.deepEqual(pal.colors, ['#0f172a', '#38bdf8']);

  bringToFront(board, img1.id);
  assert.ok(img1.z > note.z);

  const imp = importCollectionToBoard(board, [
    { image: 'https://example.com/1.jpg', title: 'Dup' },
    { image: 'https://example.com/2.jpg', title: 'Nova' }
  ]);
  assert.equal(imp.added, 1);

  autoArrangeBoard(board, 2, 16);
  const view = fitViewToItems(board, 360, 520, 24);
  assert.ok(view.zoom >= 0.25 && view.zoom <= 4);
  assert.equal(clampZoom(10), 4);
  assert.equal(clampZoom(0.05), 0.25);

  assert.ok(removeItem(board, note.id));
  assert.equal(board.items.length, 3);
});

test('refBoard: normalizeState é idempotente', () => {
  const n1 = normalizeState({});
  assert.equal(n1.refBoard.boards.length, 1);
  const n2 = normalizeState(n1);
  assert.deepEqual(n2.refBoard, n1.refBoard);
});

test('refBoard: múltiplos quadros (renomear, duplicar) e chaves idb:rb_', () => {
  const s = ensureRefBoardState(null);
  const firstId = s.boards[0].id;
  addImageItem(s.boards[0], { src: `${IDB_REF_PREFIX}abc123`, title: 'Local' });
  addImageItem(s.boards[0], { src: 'https://example.com/ext.jpg', title: 'Externa' });
  assert.equal(isIdbRef(`${IDB_REF_PREFIX}abc123`), true);
  assert.equal(isIdbRef('https://example.com/ext.jpg'), false);
  assert.deepEqual(extractIdbRefs(s.boards[0]), ['rb_abc123']);

  const ren = renameBoard(s, firstId, 'Estudo de Luz');
  assert.equal(ren.renamed, true);
  assert.equal(ren.board.name, 'Estudo de Luz');

  const renEmpty = renameBoard(ren.state, firstId, '   ');
  assert.equal(renEmpty.renamed, false);

  const dup = duplicateBoard(ren.state, firstId);
  assert.equal(dup.state.boards.length, 2);
  assert.equal(dup.state.activeBoardId, dup.board.id);
  assert.equal(dup.board.items.length, 2);
  assert.notEqual(dup.board.items[0].id, ren.state.boards[0].items[0].id);

  const del = deleteBoard(dup.state, dup.board.id);
  assert.equal(del.deleted, true);
  assert.equal(del.state.boards.length, 1);
  assert.equal(del.state.activeBoardId, firstId);
});

test('refBoard: boardInk dá texto legível (AA) sobre todo fundo de quadro', () => {
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const { hex } of BOARD_BG_PRESETS) assert.ok(ratio(boardInk(hex), hex) >= 4.5, `${hex}: ${ratio(boardInk(hex), hex).toFixed(2)}`);
  assert.equal(boardInk('#ebe6dc'), '#14161b');
  assert.equal(boardInk('#050608'), '#f8fafc');
  assert.equal(boardInk('lixo'), '#f8fafc'); // valor inválido cai no grafite padrão
});

test('refBoard: getActiveBoard devolve o quadro vivo (zoom, fundo e grade não se perdem)', () => {
  const rb = ensureRefBoardState(null);
  const board = getActiveBoard(rb);
  board.view.zoom = 2;
  board.grid = true;
  board.bg = '#ebe6dc';
  assert.equal(getActiveBoard(rb), rb.boards[0]);
  assert.equal(rb.boards[0].view.zoom, 2);
  assert.equal(rb.boards[0].grid, true);
  assert.equal(rb.boards[0].bg, '#ebe6dc');
  // Estado cru (sem quadros) continua sendo normalizado.
  assert.equal(getActiveBoard({}).id, 'rb_default');
});
