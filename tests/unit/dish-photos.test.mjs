import test from 'node:test';
import assert from 'node:assert/strict';
import { DISH_CATALOG } from '../../www/js/services/dishCatalog.js';
import { DISH_PHOTO_BY_ID, resolveCatalogDishPhoto } from '../../www/js/services/dishPhotos.js';

const BAD_RE = /\.svg($|\?)|logo|flag|map|icon|diagram|coat_of_arms|portrait|person|truck|restaurant|building|sign|menu|drawing|sketch|painting|poster|book|bottle|can|stamp|emblem|seal|bandeira|mapa|romeo_and_juliet|grains_mais|placeholder/i;

test('dishPhotos: sem fallback por categoria (prato desconhecido retorna vazio)', () => {
  assert.equal(resolveCatalogDishPhoto({ id: 'custom_x', name: 'Prato inventado', category: 'prato' }), '');
  assert.equal(resolveCatalogDishPhoto({ id: 'custom_y', name: 'Doce da vovó', category: 'doce' }), '');
  assert.equal(resolveCatalogDishPhoto(null), '');
});

test('dishPhotos: toda URL verificada é HTTPS, sem SVG nem padrões proibidos e com ID válido', () => {
  const validIds = new Set(DISH_CATALOG.map((d) => d.id));
  for (const [id, url] of Object.entries(DISH_PHOTO_BY_ID)) {
    assert.ok(validIds.has(id), `ID ${id} não existe em DISH_CATALOG`);
    assert.ok(url.startsWith('https://'), `URL não HTTPS para ${id}: ${url}`);
    assert.ok(!BAD_RE.test(url), `URL proibida para ${id}: ${url}`);
  }
  assert.ok(resolveCatalogDishPhoto({ id: 'br_feijoada', name: 'Feijoada' }).startsWith('https://'));
});

test('dishPhotos: zero URLs duplicadas em DISH_PHOTO_BY_ID', () => {
  const seen = new Map();
  for (const [id, url] of Object.entries(DISH_PHOTO_BY_ID)) {
    assert.ok(!seen.has(url), `URL duplicada entre ${seen.get(url)} e ${id}: ${url}`);
    seen.set(url, id);
  }
});

test('dishCatalog: todo prato com timeMin >= 5 tem steps.length >= 3 e todo prato tem steps.length >= 2', () => {
  for (const d of DISH_CATALOG) {
    assert.ok(d.steps.length >= 2, `${d.id} tem menos de 2 passos (${d.steps.length})`);
    if (d.timeMin >= 5) {
      assert.ok(d.steps.length >= 3, `${d.id} (${d.timeMin} min) tem menos de 3 passos (${d.steps.length})`);
    }
  }
});
