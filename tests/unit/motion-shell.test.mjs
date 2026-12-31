import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { state } = await import(appModule('js/state.js'));
const { navDepth, directionFor } = await import(appModule('js/services/motion.js'));
const { renderVidaHeader, renderScopedHub, takePageBar, vidaBackTarget, HOME_BACK } = await import(appModule('js/modules/vidaShell.js'));

test('profundidade: Hoje < aba < subtela; voltar entra pela esquerda', () => {
  const hoje = navDepth('01:hoje::::');
  const estudos = navDepth('03:cursos:');
  const curso = navDepth('03:cursos:c1');
  const bib = navDepth('07:biblioteca:');
  assert.equal(hoje, 0);
  assert.equal(estudos, 1);
  assert.equal(curso, 2);
  assert.equal(bib, 2);
  assert.equal(navDepth('05::shelf::'), 1, 'estante dos Cadernos é a raiz da aba');
  assert.equal(navDepth('07:casa:', 1), 3, 'seção aberta a partir de Organização conta um nível a mais');
  assert.equal(directionFor(hoje, estudos), 'forward');
  assert.equal(directionFor(curso, estudos), 'back');
  assert.equal(directionFor(estudos, estudos), 'fade');
  assert.equal(directionFor(null, estudos), 'fade', 'abrir o app não desliza');
});

test('barra comum: seções da Vida registram ‹ Voltar · TÍTULO e não desenham a seta no painel', () => {
  state.ui.navMode = 'hub';
  state.ui.vidaReturnTo = 'organizacao';
  takePageBar();
  const head = renderVidaHeader('dinheiro', { pencil: false, actions: '<button class="x">+</button>' });
  const bar = takePageBar();
  assert.equal(bar.title, 'Dinheiro');
  assert.match(bar.back.attrs, /data-sub="organizacao"/);
  assert.equal(bar.back.label, 'Organização');
  assert.doesNotMatch(head, /chevronLeft|aria-label="Voltar/);
  assert.match(head, /class="x"/, 'ações continuam no cabeçalho');

  state.ui.vidaReturnTo = 'home';
  assert.equal(vidaBackTarget('biblioteca'), HOME_BACK);
  state.ui.vidaReturnTo = 'vida';
  assert.match(vidaBackTarget('biblioteca').attrs, /data-sub="hoje"/);

  renderScopedHub('Ferramentas', 'sky', [], {}, '');
  assert.equal(takePageBar().back, HOME_BACK);
  assert.equal(takePageBar(), null, 'a barra é consumida uma vez só');
});

test('telas de perfil levam o lápis para a barra; Inspiração usa o próprio título', () => {
  state.ui.navMode = 'hub';
  state.ui.vidaReturnTo = 'home';
  const head = renderVidaHeader('eu', { pencil: true, discreetBack: true });
  const bar = takePageBar();
  assert.equal(head, '');
  assert.match(bar.actions, /vida-toggle-edit/);
  renderVidaHeader('inspiracao', { pencil: false, title: 'Inspiração' });
  assert.equal(takePageBar().title, 'Inspiração');
});
