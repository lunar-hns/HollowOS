import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainContourSegments, normalizeCustomWallpaper } from '../../www/js/services/wallpaper.js';

test('wallpaper: chainContourSegments encadeia segmentos adjacentes em polilinhas contínuas', () => {
  const segs = [
    [[0, 0], [10, 0]],
    [[20, 0], [30, 0]],
    [[10, 0], [20, 0]]
  ];
  const chains = chainContourSegments(segs);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].length, 4);
  assert.deepEqual(chains[0][0], [0, 0]);
  assert.deepEqual(chains[0][3], [30, 0]);
});

test('wallpaper: normalizeCustomWallpaper valida cores e padrões seguros', () => {
  const norm = normalizeCustomWallpaper({ style: 'invalido', c1: 'bad', pattern: 'topo', patternOpacity: 2 });
  assert.equal(norm.style, 'mesh');
  assert.equal(norm.c1, '#0c2832');
  assert.equal(norm.pattern, 'topo');
  assert.equal(norm.patternOpacity, 0.4);
});
