import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

/*
 * Fileira Saúde do Início (Corpo, Treino, Dieta, Mente): as quatro telas usam a mesma
 * moldura (healthShell.js) — cabeçalho, hero, conteúdo, doca de atalhos e Sequência —
 * e nenhum atalho que existia antes some.
 */
let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const SCREENS = [
  { tab: '09', id: 'corpo', actions: ['corpo-water-add', 'corpo-sleep-set', 'sleep-log-open', 'corpo-water-goal-open', 'med-toggle', 'corpo-weight-quick', 'goto-tab-sub'] },
  { tab: '04', id: 'treino', actions: ['workout-goal', 'workout-toggle-edit', 'workout-open-group', 'workout-open-exercises', 'workout-open-schedule', 'workout-plans', 'workout-open-contents'] },
  { tab: '02', id: 'dieta', actions: ['diet-open-goals', 'diet-toggle-edit', 'diet-more', 'diet-sub', 'diet-off-all', 'meal-toggle', 'diet-slot-open'] },
  { tab: '08', id: 'mente', actions: ['mind-start-free', 'mind-start-breath', 'mind-time', 'mind-toggle-edit', 'mind-view-videos', 'mind-breath-add'] }
];

const go = (page, tab) => page.evaluate(async (t) => {
  const { state } = await import('./js/state.js');
  state.activeTab = t;
  Object.assign(state.ui, { workoutView: '', openWorkoutGroupId: '', openWorkoutLoc: '', openWorkoutSplitId: '', workoutEditMode: false, dietEditMode: false, mindEditMode: false, mindView: 'home' });
  state.subTabs.diet = 'today';
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, tab);

const rerender = (page) => page.evaluate(async () => (await import(document.querySelector('script[type=module]').getAttribute('src'))).render());

/** Esqueleto da tela, lido do DOM: o mesmo formato tem que sair igual nas quatro. */
const shape = (page, id) => page.evaluate((hid) => {
  const panel = document.querySelector(`.health-panel[data-health="${hid}"]`);
  if (!panel) return null;
  const actions = panel.querySelector('.health-head-actions');
  const dock = panel.nextElementSibling;
  const streak = dock?.nextElementSibling;
  return {
    head: !!panel.querySelector(':scope > .health-head .sec-title'),
    primaries: actions.querySelectorAll('.btn-primary').length,
    toolLast: actions.lastElementChild?.classList.contains('health-tool') || false,
    hero: !!panel.querySelector(':scope > .health-hero'),
    body: !!panel.querySelector(':scope > .health-body'),
    dock: !!dock && dock.matches(`.hub-grid.is-dock.health-dock[data-health-dock="${hid}"]`),
    tiles: dock ? [...dock.children].every((t) => t.matches('button.hub-tile') && t.querySelector('.hub-tile-ico') && t.querySelector('.hub-tile-title')) : false,
    streak: !!streak && streak.matches('.health-streak') && !!streak.querySelector('.body-streak-card')
  };
}, id);

test('as quatro telas da fileira Saúde usam o mesmo shell, a mesma doca e a Sequência no mesmo lugar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await ctx.route(/exercisedb|githubusercontent/, (r) => r.abort());
  const { page, errors } = await openApp(ctx, server.url);
  for (const { tab, id, actions } of SCREENS) {
    await go(page, tab);
    assert.deepEqual(await shape(page, id), {
      head: true, primaries: 0, toolLast: true, hero: true, body: true,
      dock: true, tiles: true, streak: true
    }, `moldura de ${id}`);
    assert.ok((await page.locator('.health-dock .hub-tile').count()) >= 3, `doca de ${id} tem atalhos`);
    for (const act of actions) assert.ok(await page.locator(`#app-main [data-action="${act}"]`).count(), `${id}: ${act} continua acessível`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${id} estoura a largura`);
  }
  // Dieta: Metas e Montar saíram da doca, mas seguem no menu "Mais".
  await go(page, '02');
  await page.click('.health-dock [data-action="diet-more"]');
  assert.ok(await page.locator('#modal-box [data-action="diet-autofill-open"]').count());
  assert.ok(await page.locator('#modal-box [data-action="diet-open-goals"]').count());
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('modo edição: no máximo uma ação principal e o lápis continua por último', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await ctx.route(/exercisedb|githubusercontent/, (r) => r.abort());
  const { page, errors } = await openApp(ctx, server.url);
  for (const [tab, id, pencil] of [['04', 'treino', 'workout-toggle-edit'], ['02', 'dieta', 'diet-toggle-edit'], ['08', 'mente', 'mind-toggle-edit']]) {
    await go(page, tab);
    await page.click(`.health-head [data-action="${pencil}"]`);
    const s = await shape(page, id);
    assert.equal(s.primaries, 1, `${id} em edição mostra a ação de criar`);
    assert.equal(s.toolLast, true);
    assert.equal(await page.getAttribute(`.health-head [data-action="${pencil}"]`, 'aria-pressed'), 'true');
    await page.click(`.health-head [data-action="${pencil}"]`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a entrada anima só ao abrir a tela, não a cada render', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/exercisedb|githubusercontent/, (r) => r.abort());
  const { page, errors } = await openApp(ctx, server.url);
  for (const { tab, id } of SCREENS) {
    await go(page, '01');
    await go(page, tab);
    assert.equal(await page.locator(`.health-panel[data-health="${id}"][data-intro]`).count(), 1, `${id} anima ao abrir`);
    assert.equal(await page.locator(`.health-dock[data-health-dock="${id}"][data-intro]`).count(), 1);
    await rerender(page);
    assert.equal(await page.locator(`.health-panel[data-health="${id}"][data-intro]`).count(), 0, `${id} não anima de novo no render seguinte`);
    assert.equal(await page.locator('.health-dock[data-intro]').count(), 0);
  }
  // Barra do hero: o valor vai no transform (GPU), e muda sem recriar a tela.
  await go(page, '09');
  const before0 = await page.getAttribute('.health-hero .hh-bar > i', 'style');
  await page.click('[data-action="corpo-water-add"][data-ml="500"]');
  assert.notEqual(await page.getAttribute('.health-hero .hh-bar > i', 'style'), before0);
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.health-hero .hh-bar > i')).transform), /matrix/);
  // Subtela entra pela direita; voltar entra pela esquerda.
  await go(page, '08');
  await page.click('.health-dock [data-action="mind-view-videos"]');
  assert.equal(await page.locator('.health-sub[data-health-sub="mente"][data-enter="fwd"]').count(), 1);
  await page.click('[data-action="mind-view-home"]');
  assert.equal(await page.locator('.health-panel[data-health="mente"][data-enter="back"]').count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});
