/** Dados dos módulos: fotos fora do localStorage, backup torto, notícias no dia e abrir sem virar edição. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp, waitForApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

test('foto grande em state.mods vai para o IndexedDB, volta ao abrir e não é apagada', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page } = await openApp(ctx, server.url);
  const stamp = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const { modData } = await import('./js/services/registry.js');
    const pic = (c) => `data:image/jpeg;base64,${c.repeat(300000)}`;
    modData('eu', { photos: [] }).photos.push({ id: 'f1', date: '2026-01-01', src: pic('A') }, { id: 'f2', date: '2026-01-02', src: pic('B') });
    S.saveState({ immediate: true });
    await new Promise((r) => setTimeout(r, 1200));
    return S.state.dataUpdatedAt;
  });
  const saved = await page.evaluate(() => localStorage.getItem('hollowos_v30_state'));
  assert.ok(!saved.includes('A'.repeat(5000)), 'a foto não fica no localStorage');
  assert.equal(saved.match(/hmedia:/g).length, 2);
  await page.reload();
  await waitForApp(page);
  const back = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    await S.whenMediaReady();
    S.saveState({ immediate: true });
    const removed = await S.pruneUnusedMedia();
    const payload = S.buildSyncPayload();
    return { removed, sizes: S.state.mods.eu.photos.map((p) => p.src.length), sent: payload.mods.eu.photos.map((p) => p.src.length), stamp: S.state.dataUpdatedAt };
  });
  assert.equal(back.removed, 0);
  assert.ok(back.sizes.every((n) => n > 300000));
  assert.deepEqual(back.sent, back.sizes);
  assert.equal(back.stamp, stamp, 'abrir de novo não é edição');
  await ctx.close();
});

test('backup torto em state.mods não derruba telas; notícias abertas contam como lidas', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const broken = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const { getModules } = await import('./js/services/registry.js');
    const { VIDA_TABS } = await import('./js/modules/vidaShell.js');
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    const keys = 'photos letters checks chores maint pantry repeats debts reserve limits trips pets cares steps quotes loans tasks jobs focus exams cards consults got'.split(' ');
    const bad = [];
    for (const v of [null, 'texto', 5, [null, null], { a: 1 }]) {
      const raw = JSON.parse(S.serializeState());
      raw.mods = Object.fromEntries(getModules().map((m) => [m.id, Object.fromEntries(keys.map((k) => [k, v]))]));
      raw.ui.hiddenMods = v;
      raw.ui.quickActions = v;
      S.applyBackupData(raw);
      for (const [tab, sub] of [['01'], ['03'], ...VIDA_TABS.map((t) => ['07', t.id])]) {
        S.state.activeTab = tab;
        if (sub) S.state.subTabs.vida = sub;
        app.render();
        if (document.getElementById('app-main').textContent.includes('não deu para ler')) bad.push(`${JSON.stringify(v)} ${tab}/${sub}`);
      }
    }
    // Item sem os campos esperados: a tela avisa e a navegação continua.
    S.state.vida.goals = [{ id: 'x', title: { a: 1 }, deadline: 5, log: 7, steps: 3 }];
    S.state.activeTab = '01';
    app.render();
    return bad;
  });
  assert.deepEqual(broken, []);

  const news = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().find((i) => i.key === 'news').done);
  assert.equal(await news(), false);
  if (!(await page.locator('.area-body[data-area="lazer"]').count())) {
    await page.click('[data-action="home-area"][data-id="lazer"]');
  }
  await page.locator('[data-sub="noticias"]').first().evaluate((el) => el.click());
  assert.equal(await news(), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});
