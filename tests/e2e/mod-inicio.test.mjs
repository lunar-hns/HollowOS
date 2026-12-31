import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  return { ctx, ...(await openApp(ctx, server.url)) };
};
/** Roda `fn(state, registry)` dentro do app e redesenha. */
const seed = (page, fn) => page.evaluate(async (code) => {
  const S = await import('./js/state.js');
  const R = await import('./js/services/registry.js');
  new Function('S', 'R', `(${code})(S.state, R)`)(S, R);
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, fn.toString());
const settings = (page, tab) => page.evaluate(async (t) => {
  const S = await import('./js/state.js'); S.state.ui.settingsTab = t;
  (await import('./js/services/settings.js')).openSettingsModal();
}, tab);
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#modal-body *')].every((e) => !e.getClientRects().length || e.closest('.sub-tabs, .seg-scroll') || e.getBoundingClientRect().right <= innerWidth + 1));

test('painel do dia: 4 por urgência, "Ver mais" abre ali mesmo, item com tab leva à aba', async () => {
  const { ctx, page, errors } = await open();
  await seed(page, (state, R) => {
    state.healthGroups = []; state.radar = []; state.standaloneTasks = [];
    window.__done = {};
    R.registerModules([{
      id: 'casa', label: 'Casa', ico: 'home',
      today: () => [
        ...Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, title: `Tarefa ${i}`, area: 'tarefas', done: !!window.__done[`t${i}`] })),
        { id: 'z', title: 'Conta com nome bem comprido que não cabe em uma linha só de jeito nenhum', area: 'tarefas', late: true },
        { id: 'est', title: 'Revisar matéria', area: 'tarefas', open: true, tab: '03', time: '00:00' }
      ],
      toggle: (id) => { window.__done[id] = !window.__done[id]; }
    }]);
  });
  if (!(await page.locator('.area-body[data-area="tarefas"]').count())) {
    await page.click('[data-action="home-area"][data-id="tarefas"]');
  }
  const rows = page.locator('#hoje-tasks-card .swipe-row');
  assert.equal(await rows.count(), 4);
  const texts = await rows.allTextContents();
  assert.ok(texts.slice(0, 2).some((t) => t.includes('Conta com nome')) && texts.slice(0, 2).some((t) => t.includes('Revisar')), texts.join('|'));
  await page.click('[data-action="tasks-more"]');
  assert.ok(await rows.count() >= 11);
  assert.equal(await page.textContent('[data-action="tasks-more"]'), 'Ver menos');
  await page.click('[data-action="tasks-more"]');
  assert.equal(await rows.count(), 4);

  await rows.filter({ hasText: 'Tarefa 0' }).locator('.swipe-surface').click();
  await page.waitForFunction(() => window.__done.t0 === true);
  assert.equal(await rows.filter({ hasText: 'Tarefa 0' }).count(), 0);

  await page.click('[data-action="day-left-open"]');
  const heads = await page.locator('.day-left-group').allTextContents();
  assert.match(heads[0], /^Passou da hora/);
  assert.ok(heads.some((h) => h.startsWith('Casa')) && heads.some((h) => h.startsWith('Hábitos')), heads.join('|'));
  assert.ok(await fits(page));
  await page.locator('.day-left-row', { hasText: 'Revisar' }).click();
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.activeTab), '03');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('A Bola reflete o dia inteiro; barras abrem no toque; água em Corpo fecha 100% com destaque', async () => {
  const { ctx, page, errors } = await open();
  const ring = () => page.locator('.gh-ring-fg').first().evaluate((el) => Math.round((1 - el.getAttribute('stroke-dashoffset') / el.getAttribute('stroke-dasharray')) * 100));
  const score = async () => parseInt(await page.textContent('.gh-score-val'), 10);
  // Tocar na Bola abre barras de completude por área + checklist do que falta
  assert.equal(await page.locator('.orb-bars').count(), 0);
  await page.click('.orb-btn');
  assert.ok(await page.locator('.orb-bar-item').count() >= 4, 'mostra barras finas por área');
  await page.click('.modal-head [data-action="close-modal"]');
  await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'));

  // Água e trackers físicos vivem dentro da página dedicada Corpo (acesso em 1 toque da Home)
  assert.equal(await page.locator('.gh-metrics').count(), 0);
  await page.click('[data-action="switch-tab"][data-tab="09"]');
  await page.click('[data-action="corpo-water-add"][data-ml="500"]');
  await page.click('[data-action="corpo-water-add"][data-ml="250"]');
  await page.click('.hub-back-btn');
  assert.equal(await ring(), await score());
  assert.equal(await page.locator('.gh-widget.is-full').count(), 0);

  await seed(page, (state, R) => {
    const d = new Date(); const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    R.registerModules([]);
    state.routines = []; state.healthGroups = []; state.radar = []; state.hobbies = []; state.standaloneTasks = []; state.vida.habits = []; state.diet.meals = [];
    Object.assign(state.tracker, { waterMl: 2500, waterGoalMl: 3000, waterBlocks: 5, sleepHours: 7, workoutDoneDate: today });
    state.tracker.history[today] = { ...state.tracker.history[today], study: true };
    state.news = { ...state.news, lastReadDate: today };
  });
  assert.ok(await score() < 100);
  await page.click('[data-action="switch-tab"][data-tab="09"]');
  await page.click('[data-action="corpo-water-add"][data-ml="500"]');
  await page.click('.hub-back-btn');
  await page.waitForSelector('.gh-widget.is-full');
  assert.equal(await score(), 100);
  assert.equal(await ring(), 100);
  assert.equal(await page.locator('#modal-backdrop').evaluate((el) => el.classList.contains('hidden')), true, 'sem modal');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('slot dinâmico de check-ins: energia baixa sugere Lite, some ao esvaziar e reabre pela Bola', async () => {
  const { ctx, page, errors } = await open();
  await page.waitForSelector('.checkin-slot');
  // 1. Marcar energia baixa (2) -> sugere ativar Modo Lite
  await page.click('.checkin-slot [data-action="wl-set"][data-field="energy"][data-v="2"]');
  assert.ok((await page.textContent('.checkin-slot')).includes('Modo Lite'));
  await page.click('.checkin-slot [data-action="toggle-low-battery"]');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.ui.lowBattery), true);

  // 2. Pular o restante da fila -> o bloco desaparece da Home
  for (let i = 0; i < 8; i++) {
    if (await page.locator('.checkin-slot').count() === 0) break;
    await page.click('.checkin-slot [data-action="checkin-skip"]');
  }
  assert.equal(await page.locator('.checkin-slot').count(), 0, 'slot some completamente da Home');

  // 3. Reabrir check-ins pelo botão discreto na Bola
  await page.click('[data-action="checkins-reopen"]');
  assert.equal(await page.locator('.checkin-slot').count(), 1);
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('lembretes: interruptor com horário; aparência: um toque aplica', async () => {
  const { ctx, page, errors } = await open();
  const cfg = () => page.evaluate(async () => (await import('./js/state.js')).state.notifications);
  await settings(page, 'notificacoes');
  assert.equal(await page.locator('[data-action="notif-time"][data-key="closeTime"]').count(), 0);
  await page.click('[data-action="notif-toggle"][data-key="closeEnabled"]');
  await page.click('[data-action="notif-toggle"][data-key="habitsEnabled"]');
  await page.fill('[data-action="notif-time"][data-key="closeTime"]', '22:10');
  await page.locator('[data-action="notif-time"][data-key="closeTime"]').blur();
  const n = await cfg();
  assert.equal(n.closeEnabled, true);
  assert.equal(n.closeTime, '22:10');
  assert.ok(await fits(page), 'alertas em 360 px');

  await settings(page, 'aparencia');
  assert.equal(await page.locator('.theme-tile.active').count(), 2, 'modo automático: um escuro e um claro');
  await page.click('[data-action="theme-mode"][data-mode="manual"]');
  assert.equal(await page.locator('.theme-tile.active').count(), 1);
  await page.click('[data-action="theme-select"][data-tid="forest"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'forest');
  assert.ok(await fits(page), 'aparência em 360 px');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('atalhos do +: escolher até 4, e cada um abre algo', async () => {
  const { ctx, page, errors } = await open();
  const tap = (item) => page.evaluate(async ({ action, dataset }) => {
    const b = document.createElement('button');
    b.id = 'tmp-tap'; b.dataset.action = action; Object.assign(b.dataset, dataset || {});
    document.getElementById('app-main').appendChild(b); b.click(); b.remove();
  }, item);
  const items = () => page.evaluate(async () => (await import('./js/modules/rotinaModais.js')).homeQuickActions());
  assert.deepEqual((await items()).map((i) => i.action), ['standalone-task-add', 'sleep-log-open', 'water-quick-inc', 'diary-add', 'fill-open', 'quick-edit'], 'padrão');
  await tap({ action: 'quick-edit' });
  assert.ok(await fits(page));
  await page.click('[data-quick="gastei"]');
  assert.equal((await items()).length, 6, 'cheio: não entra o quinto');
  for (const id of ['tarefa', 'sono', 'agua', 'nota']) await page.click(`[data-quick="${id}"]`);
  const modalOpen = () => page.locator('#modal-backdrop').evaluate((el) => !el.classList.contains('hidden'));
  for (const ids of [['gastei', 'recebi', 'humor', 'foco'], ['mercado', 'evento', 'peso', 'tarefa']]) {
    for (const id of ids) await page.click(`[data-quick="${id}"]`);
    const list = await items();
    assert.equal(list.length, 6);
    for (const it of list.slice(0, 4)) {
      await page.evaluate(async () => (await import('./js/ui.js')).closeModal());
      await tap(it);
      assert.ok(await modalOpen(), `${it.label} abre`);
    }
    await page.evaluate(async () => (await import('./js/ui.js')).closeModal());
    await tap({ action: 'quick-edit' });
    for (const id of ids) await page.click(`[data-quick="${id}"]`);
  }
  await tap({ action: 'quick-mood' });
  await page.click('[data-field="mood"][data-v="4"]');
  await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'));
  assert.equal(await page.evaluate(async () => Object.values((await import('./js/state.js')).state.vida.wellness).some((w) => w.mood === 4)), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('widget da Bola: girar não muda a altura, segue o dedo e o Smart Stack não acumula ouvintes', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const { page, errors } = await openApp(ctx, server.url);
  const hero = page.locator('#orb-hero-card');
  const quick = () => page.evaluate(async () => !!(await import('./js/state.js')).state.ui.orbQuickMode);
  const h0 = (await hero.boundingBox()).height;
  assert.ok(await page.locator('.orb-info .orb-mini-bar').count() >= 1, 'resumo ao lado da Bola com mini-barras por área');

  // Antes: a pílula "Ver N" aparecia só no verso e o cartão crescia ~40 px ao girar.
  await page.click('[data-action="orb-flip"]');
  await page.waitForTimeout(400);
  assert.equal(await quick(), true);
  assert.ok(await page.locator('.orb-quick-chip').count() <= 4, 'verso em 2×2 para caber na altura da Bola');
  assert.ok(Math.abs((await hero.boundingBox()).height - h0) <= 1, 'altura igual nas duas faces');

  // Arraste para a direita volta para a Bola; o trilho acompanha o dedo durante o gesto.
  const cdp = await ctx.newCDPSession(page);
  const b = await hero.boundingBox();
  const y = b.y + b.height / 2 - 10;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 60, y }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + 60 + i * 30, y }] });
  assert.match(await page.getAttribute('#orb-track', 'style'), /translate3d\(-\d+(\.\d+)?px/, 'trilho segue o dedo');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(400);
  assert.equal(await quick(), false);
  assert.ok(Math.abs((await hero.boundingBox()).height - h0) <= 1);

  // O morph apaga atributos fora do template: a marca "já ligado" não pode depender deles.
  const added = await page.evaluate(async () => {
    const deck = document.getElementById('now-deck');
    let n = 0;
    const orig = deck.addEventListener.bind(deck);
    deck.addEventListener = (...a) => { n += 1; return orig(...a); };
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    app.render(); app.render(); app.render();
    return n;
  });
  assert.equal(added, 0, 'render repetido não liga de novo o scroll do Smart Stack');
  assert.equal(await page.locator('.home-enter').count(), 0, 'entrada dos cartões não repete a cada render');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('rotina no modo lápis: render repetido não liga de novo o arraste dos passos', async () => {
  const { ctx, page, errors } = await open();
  await seed(page, (state) => {
    state.activeTab = '01';
    state.ui.activeRoutineId = state.routines[0].id;
    state.ui.routineScreenOpen = true;
    state.ui.routineEditMode = true;
  });
  await page.waitForSelector('.rt-edit-list');
  // O morph apaga data-atributos fora do template: com a marca no dataset, cada render somava uma cópia dos handlers.
  const added = await page.evaluate(async () => {
    const list = document.querySelector('.rt-edit-list');
    let n = 0;
    const orig = list.addEventListener.bind(list);
    list.addEventListener = (...a) => { n += 1; return orig(...a); };
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    app.render(); app.render(); app.render();
    return { n, same: list === document.querySelector('.rt-edit-list') };
  });
  assert.ok(added.same, 'o morph mantém a mesma lista');
  assert.equal(added.n, 0, 'nenhum listener novo de arraste depois de 3 renders');
  assert.deepEqual(errors, []);
  await ctx.close();
});
