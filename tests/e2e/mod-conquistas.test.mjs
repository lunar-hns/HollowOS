import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

test('conquistas: calcular, gravar a data uma vez, abrir medalha e ver o mês', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const call = () => page.evaluate(async () => (await import('./js/modules/mod/conquistas.js')).checkAwards());
  assert.deepEqual(await call(), [], 'os dados de exemplo não dão medalha');

  const last = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const U = await import('./js/utils.js');
    for (let i = 1; i <= 6; i++) S.state.tracker.history[U.isoDaysAgo(i)] = { water: 6, sleep: 8, workout: true, dayScore: 100 };
    S.state.activeTab = '07'; S.state.subTabs.vida = 'conquistas';
    const before = JSON.stringify(S.state.mods);
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
    if (JSON.stringify(S.state.mods) !== before) throw new Error('render mudou o estado');
    return U.isoDaysAgo(6);
  });
  const fresh = await call();
  assert.deepEqual(fresh.map((x) => x.id).sort(), ['dia1', 'dia5', 'fio3', 'treino5']);
  assert.equal(fresh.find((x) => x.id === 'dia1').date, last);
  assert.deepEqual(await call(), [], 'não repete');

  // perder os dados não tira a medalha
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.tracker.history = {};
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  assert.equal(await page.locator('.cq-item .cq-medal.on').count(), 4);
  assert.equal(await page.locator('.cq-item').count(), 30);

  await page.click('.cq-item[data-id="livro1"]');
  assert.ok((await page.textContent('#modal-body')).includes('Falta 1 livro terminado'));
  await page.keyboard.press('Escape');
  await page.click('.cq-retro summary');
  assert.equal(await page.locator('.cq-table tbody tr').count(), 6);
  await page.click('[data-action="cq-copy"]');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await ctx.close();
});
