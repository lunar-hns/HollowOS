import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { state } from '../../www/js/state.js';
import { buildNowDeckSlides, renderTrackerAndRoutines } from '../../www/js/modules/rotina.js';

test('home-carousels: buildNowDeckSlides gera widgets com personalidade, dieta, rotinas, pessoa e check-in', () => {
  const prevRoutines = state.routines;
  const prevDiet = state.diet;
  const prevVida = state.vida;
  const prevHide = state.ui.hideCheckins;

  state.routines = [{
    id: 'rt_test_1',
    name: 'Manhã Teste',
    icon: 'sun',
    essential: true,
    scheduleMode: 'daily',
    tasks: [{ id: 't1', title: 'Água', done: false, essential: true }]
  }];
  state.diet = {
    ...(state.diet || {}),
    meals: [{ id: 'm1', name: 'Almoço', time: '12:00', done: false }]
  };
  state.vida = {
    ...(state.vida || {}),
    people: [{ id: 'p1', name: 'Ana', everyDays: 7, lastContact: '2026-12-01' }]
  };
  state.ui.hideCheckins = false;

  try {
    const slides = buildNowDeckSlides('2026-12-31');
    assert.ok(slides.length >= 6, `esperava >= 6 widgets, veio ${slides.length}`);
    const html = slides.join('\n');
    assert.ok(!html.includes('is-kind-now'), 'não deve mais renderizar o primeiro widget genérico Agora');
    assert.ok(html.includes('is-kind-routines'), 'deve incluir widget de rotinas essenciais');
    assert.ok(html.includes('now-rt-ico-btn'), 'deve incluir ícones circulares de rotinas essenciais');
    assert.ok(html.includes('is-kind-diet'), 'deve incluir widget de dieta');
    assert.ok(html.includes('is-kind-people'), 'deve incluir widget de pessoa rastreada');
    assert.ok(html.includes('data-action="relacoes-talk" data-pid="p1"'), 'widget de pessoa deve usar data-pid');
    assert.ok(html.includes('is-kind-focus'), 'deve incluir mini-widget de Foco/Pomodoro');
    assert.ok(html.includes('is-kind-sleep'), 'deve incluir mini-widget de Sono');
    assert.ok(html.includes('is-kind-agenda'), 'deve incluir mini-widget de Agenda');
    assert.ok(html.includes('now-deck-card'), 'mini-widgets extras usam classe now-deck-card');
  } finally {
    state.routines = prevRoutines;
    state.diet = prevDiet;
    state.vida = prevVida;
    state.ui.hideCheckins = prevHide;
  }
});

test('home-carousels: renderRotina usa indicador Smart Stack sem bolinhas nem barra/pílula', () => {
  const html = renderTrackerAndRoutines();
  assert.ok(html.includes('id="orb-track"'), 'deve renderizar #orb-track');
  assert.equal((html.match(/class="orb-slide"/g) || []).length, 2, 'deve ter 2 .orb-slide lado a lado');
  assert.ok(html.includes('id="now-deck"'), 'deve renderizar #now-deck');
  assert.ok(!html.includes('class="now-deck-dots"'), 'não deve renderizar .now-deck-dots');
  assert.ok(!html.includes('id="now-deck-pill"'), 'não deve renderizar pílula superior 1/N ›');
  assert.ok(!html.includes('id="now-deck-progress-bar"'), 'não deve renderizar barra linear superior');
  assert.ok(html.includes('class="now-deck-stack"'), 'deve renderizar pilha Smart Stack abaixo do widget');
  assert.ok(html.includes('id="now-deck-next"'), 'pilha deve acionar o próximo widget');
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
  assert.ok(css.includes('.now-rt-ring > svg'), 'anel SVG de rotinas deve usar filho direto > svg para não deslocar ícone interno');
  assert.ok(!css.includes('.now-rt-ring svg {'), 'não deve aplicar regra do anel em todos os svgs descendentes');
  assert.ok(/\.now-deck-wrap\s*\{[^}]*margin-bottom:\s*12px/.test(css), '.now-deck-wrap deve ter margem inferior');
});
