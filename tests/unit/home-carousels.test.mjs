import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNowDeckSlides, renderTrackerAndRoutines } from '../../www/js/modules/rotina.js';

test('home-carousels: buildNowDeckSlides gera múltiplos mini-widgets distintos', () => {
  const slides = buildNowDeckSlides('2026-12-31');
  assert.ok(slides.length >= 4, `esperava >= 4 widgets, veio ${slides.length}`);
  const html = slides.join('\n');
  assert.ok(html.includes('Pomodoro'), 'deve incluir mini-widget de Foco/Pomodoro');
  assert.ok(html.includes('Sono'), 'deve incluir mini-widget de Sono');
  assert.ok(html.includes('Agenda'), 'deve incluir mini-widget de Agenda');
  assert.ok(html.includes('now-deck-card'), 'mini-widgets extras usam classe now-deck-card');
});

test('home-carousels: renderRotina inclui carrossel real #orb-track com 2 faces e #now-deck', () => {
  const html = renderTrackerAndRoutines();
  assert.ok(html.includes('id="orb-track"'), 'deve renderizar #orb-track');
  assert.equal((html.match(/class="orb-slide"/g) || []).length, 2, 'deve ter 2 .orb-slide lado a lado');
  assert.ok(html.includes('id="now-deck"'), 'deve renderizar #now-deck');
  assert.ok(html.includes('class="now-deck-dots"'), 'deve renderizar indicadores .now-deck-dots');
});
