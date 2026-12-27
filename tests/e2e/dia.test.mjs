import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

test('hábitos na tela inicial, lista do que falta e hábito novo', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const items = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().filter((i) => !i.done).length);
  const before0 = await items();
  await page.click('[data-action="home-area"][data-id="habitos"]');
  await page.locator('#hoje-habits-card .habit-chip').first().click();
  assert.equal(await items(), before0 - 1);

  await page.click('[data-action="day-left-open"]');
  assert.equal(await page.locator('.day-left-row').count(), before0 - 1);
  await page.locator('.day-left-row[data-action="habit-toggle"]').first().click();
  await page.waitForFunction((n) => document.querySelectorAll('.day-left-row').length === n, before0 - 2);
  await page.click('.day-left-nav');
  assert.equal(await page.locator('#modal-backdrop').evaluate((el) => el.classList.contains('hidden')), true);

  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.activeTab = '07'; S.state.subTabs.vida = 'bemestar';
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  await page.click('.btn[data-action="habit-edit"]:not([data-id])');
  await page.fill('#hb-n', 'Ler 5 min'); await page.click('#vg-save');
  assert.ok((await page.textContent('#app-main')).includes('Ler 5 min'));
  assert.deepEqual(errors, []);
  await ctx.close();
});
