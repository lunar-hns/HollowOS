import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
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
