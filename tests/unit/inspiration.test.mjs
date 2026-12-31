import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INSPIRATION_FEEDS,
  generateCreativeChallenge,
  ensureInspirationState,
  createCollection,
  saveToCollection,
  removeFromCollection
} from '../../www/js/services/inspiration.js';

test('inspiration: possui 16 portais HTTPS válidos distribuídos nos temas', () => {
  const all = Object.values(INSPIRATION_FEEDS).flat();
  assert.equal(all.length, 16);
  for (const f of all) {
    assert.ok(f.name && f.name.length > 1);
    assert.ok(f.url.startsWith('https://'), f.url);
  }
});

test('inspiration: generateCreativeChallenge cria desafio completo com paleta de 4 cores hex', () => {
  const ch = generateCreativeChallenge(12345);
  assert.ok(ch.title && ch.style && ch.constraint && ch.prompt);
  assert.equal(ch.palette.length, 4);
  for (const hex of ch.palette) {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
  }
});

test('inspiration: coleções criam, salvam sem duplicar e removem corretamente', () => {
  const insp = ensureInspirationState({});
  assert.equal(insp.collections[0].name, 'Favoritas');
  const col = createCollection(insp, 'Personagens');
  assert.ok(col && col.id);
  assert.equal(createCollection(insp, 'personagens').id, col.id);

  const item = { title: 'Guerreiro Cyber', source: 'ArtStation', url: 'https://artstation.com/a', image: 'https://artstation.com/a.jpg', topic: 'artes' };
  const s1 = saveToCollection(insp, item, col.id);
  const s2 = saveToCollection(insp, item, col.id);
  assert.equal(s1.added, true);
  assert.equal(s2.added, false);
  assert.equal(insp.saved.length, 1);

  const removed = removeFromCollection(insp, s1.item.id);
  assert.equal(removed.id, s1.item.id);
  assert.equal(insp.saved.length, 0);
});
