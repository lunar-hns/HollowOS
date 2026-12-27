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
        ...Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, title: `Tarefa ${i}`, done: !!window.__done[`t${i}`] })),
        { id: 'z', title: 'Conta com nome bem comprido que não cabe em uma linha só de jeito nenhum', late: true },
        { id: 'est', title: 'Revisar matéria', open: true, tab: '03', time: '00:00' }
      ],
      toggle: (id) => { window.__done[id] = !window.__done[id]; }
    }]);
  });
  await page.click('[data-action="home-area"][data-id="casa"]');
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

test('anel de fora = dia inteiro; 100% só com tudo feito, com destaque', async () => {
  const { ctx, page, errors } = await open();
  const ring = () => page.locator('.gh-ring-fg').first().evaluate((el) => Math.round((1 - el.getAttribute('stroke-dashoffset') / el.getAttribute('stroke-dasharray')) * 100));
  const score = async () => parseInt(await page.textContent('.gh-score-val'), 10);
  await page.click('[data-action="water-quick-inc"]');
  assert.equal(await ring(), await score());
  assert.equal(await page.locator('.gh-widget.is-full').count(), 0);
  await seed(page, (state, R) => {
    const d = new Date(); const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    R.registerModules([]);
    state.routines = []; state.healthGroups = []; state.radar = []; state.hobbies = []; state.standaloneTasks = []; state.vida.habits = []; state.diet.meals = [];
    Object.assign(state.tracker, { waterBlocks: 5, sleepHours: 7, workoutDoneDate: today });
    state.tracker.history[today] = { ...state.tracker.history[today], study: true };
    state.news = { ...state.news, lastReadDate: today };
  });
  assert.ok(await score() < 100);
  await page.locator('.gh-metrics [data-action="water-quick-inc"]').click();
  await page.waitForSelector('.gh-widget.is-full');
  assert.equal(await score(), 100);
  assert.equal(await ring(), 100);
  assert.equal(await page.locator('#modal-backdrop').evaluate((el) => el.classList.contains('hidden')), true, 'sem modal');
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
