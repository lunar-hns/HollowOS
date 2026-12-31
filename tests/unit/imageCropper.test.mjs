import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CROP_ASPECTS,
  computeCoverMetrics,
  clampPan,
  computeCropRect,
  createBatchCropState
} from '../../www/js/services/imageCropper.js';

test('imageCropper: proporções válidas e limites de cover/pan impedem bordas vazias', () => {
  assert.ok(CROP_ASPECTS.some((a) => a.id === '1:1' && a.ratio === 1));
  assert.ok(CROP_ASPECTS.some((a) => a.id === '16:9'));
  assert.ok(CROP_ASPECTS.some((a) => a.id === '9:16'));
  assert.ok(CROP_ASPECTS.some((a) => a.id === 'free' && a.ratio === 0));

  // Imagem 2000x1000 em moldura 300x300 (zoom 1x): altura encaixa em 300px, largura vira 600px -> maxTx = 150, maxTy = 0
  const m1 = computeCoverMetrics(2000, 1000, 300, 300, 1);
  assert.equal(Math.round(m1.drawW), 600);
  assert.equal(Math.round(m1.drawH), 300);
  assert.equal(Math.round(m1.maxTx), 150);
  assert.equal(Math.round(m1.maxTy), 0);

  const clamped = clampPan(999, -50, m1.maxTx, m1.maxTy);
  assert.equal(Math.round(clamped.tx), 150);
  assert.equal(Math.round(clamped.ty), 0);
});

test('imageCropper: computeCropRect calcula recorte centralizado e deslocado com zoom', () => {
  // 2000x1000 em 300x300 sem zoom e sem deslocamento -> recorte central 1000x1000 começando em x=500, y=0
  const center = computeCropRect(2000, 1000, 300, 300, 1, 0, 0);
  assert.equal(Math.round(center.sx), 500);
  assert.equal(Math.round(center.sy), 0);
  assert.equal(Math.round(center.sw), 1000);
  assert.equal(Math.round(center.sh), 1000);

  // Deslocado totalmente para a direita (+150px) -> mostra a borda esquerda da imagem (sx=0)
  const leftEdge = computeCropRect(2000, 1000, 300, 300, 1, 150, 0);
  assert.equal(Math.round(leftEdge.sx), 0);
  assert.equal(Math.round(leftEdge.sw), 1000);

  // Zoom 2x centralizado -> recorte de 500x500 no centro (sx=750, sy=250)
  const zoomed = computeCropRect(2000, 1000, 300, 300, 2, 0, 0);
  assert.equal(Math.round(zoomed.sx), 750);
  assert.equal(Math.round(zoomed.sy), 250);
  assert.equal(Math.round(zoomed.sw), 500);
  assert.equal(Math.round(zoomed.sh), 500);
});

test('imageCropper: createBatchCropState cria estado independente por foto', () => {
  const batch = createBatchCropState(3, '1:1');
  assert.equal(batch.length, 3);
  assert.equal(batch[0].aspect, '1:1');
  batch[0].zoom = 2;
  assert.equal(batch[1].zoom, 1);
  assert.equal(createBatchCropState(1, 'invalido')[0].aspect, 'free');
});
