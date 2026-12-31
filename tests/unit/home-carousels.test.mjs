import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

test('home-carousels: container #orb-track não colide com .orb-track do círculo SVG', () => {
  const html = renderTrackerAndRoutines();
  const trackMatch = html.match(/<div\s+class="([^"]*)"\s+id="orb-track">/);
  assert.ok(trackMatch, 'container #orb-track deve ser renderizado');
  const classes = trackMatch[1].split(/\s+/);
  assert.ok(classes.includes('orb-carousel-track'), 'deve usar classe orb-carousel-track');
  assert.ok(!classes.includes('orb-track'), 'não deve usar classe orb-track para não herdar opacity: 0.26 do SVG');

  const cssPath = path.resolve(process.cwd(), 'www/css/modules/8-telas.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  assert.ok(css.includes('.orb-svg .orb-track'), 'regra opacity do anel SVG deve ser escopada em .orb-svg .orb-track');
  assert.ok(css.includes('.orb-carousel-track {'), 'carrossel deve usar .orb-carousel-track');
});
