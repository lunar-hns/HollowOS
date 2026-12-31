import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CREATIVE_FEEDS,
  extractFeedImage,
  feedsForCategory,
  normalizeItem,
  scoreNewsItem
} from '../../www/js/services/news.js';
import { SFX_PROFILES, resolveSfxTuning } from '../../www/js/services/audioManager.js';

test('news: feedsForCategory traz múltiplos portais e busca local para Sua Cidade', () => {
  const tech = feedsForCategory('Tecnologia');
  assert.ok(tech.length >= 3, 'Tecnologia deve consultar múltiplos portais');
  const city = feedsForCategory('Sua Cidade', 'Curitiba, PR');
  assert.equal(city.length, 2);
  assert.ok(city[0].includes('Curitiba'));
});

test('news: extractFeedImage e normalizeItem preservam imagens HTTPS seguras', () => {
  const img = extractFeedImage({ description: '<p><img src="https://cdn.example/art.jpg"> Texto</p>' });
  assert.equal(img, 'https://cdn.example/art.jpg');
  const item = normalizeItem({
    title: 'Nova exposição de arte digital em Curitiba',
    link: 'https://www.artstation.com/artwork/123',
    pubDate: new Date().toISOString(),
    description: '<img src="https://cdn.example/cover.webp"> Confira'
  });
  assert.equal(item.image, 'https://cdn.example/cover.webp');
  assert.ok(CREATIVE_FEEDS.artes.length >= 3);
  assert.ok(CREATIVE_FEEDS.design.length >= 2);
  assert.ok(CREATIVE_FEEDS['3d'].length >= 2);
  assert.ok(CREATIVE_FEEDS.musica.length >= 1);
});

test('news: scoreNewsItem prioriza cidade do usuário e itens com imagem', () => {
  const now = Date.now();
  const base = { title: 'Notícia longa o suficiente sobre o tema', pubDate: new Date(now).toISOString(), category: 'Geral' };
  const sBase = scoreNewsItem(base, 'Curitiba', now);
  const sCityImg = scoreNewsItem({ ...base, title: 'Festival de arte em Curitiba hoje', image: 'https://x.com/a.jpg' }, 'Curitiba', now);
  assert.ok(sCityImg > sBase);
});

test('audioManager: perfil Suave atenua volume e aplica low-pass em task_complete', () => {
  assert.ok(SFX_PROFILES.some((p) => p.id === 'soft'));
  const soft = resolveSfxTuning('task_complete', 'soft');
  const subtle = resolveSfxTuning('task_complete', 'subtle');
  const orig = resolveSfxTuning('task_complete', 'original');
  assert.ok(soft.filterFreq > 0 && soft.filterFreq <= 2200);
  assert.ok(soft.gainScale < 0.6);
  assert.ok(subtle.gainScale < soft.gainScale);
  assert.equal(orig.filterFreq, 0);
  assert.equal(orig.gainScale, 1);
});
