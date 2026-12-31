/** Celular pequeno (360 px): nome de seção não quebra no meio da palavra e botão de opção não corta o texto. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const start = async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  return { ctx, ...(await openApp(ctx, server.url)) };
};

test('Vida em 360 px: cada nome da grade cabe numa linha (nada de "Documento / s")', async () => {
  const { ctx, page, errors } = await start();
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    state.activeTab = '07'; state.subTabs.vida = 'hoje';
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  await page.waitForSelector('.vida-hub .hub-tile-title');
  const broken = await page.$$eval('.vida-hub .hub-tile-title', (els) => els
    .filter((t) => !t.textContent.trim().includes(' '))
    .filter((t) => t.getBoundingClientRect().height > parseFloat(getComputedStyle(t).lineHeight) * 1.5 || t.scrollWidth > t.clientWidth + 1)
    .map((t) => t.textContent.trim()));
  assert.deepEqual(broken, []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Configurações › Aparência em 360 px: botões de opção não cortam o nome', async () => {
  const { ctx, page, errors } = await start();
  await page.tap('[data-action="open-drive-modal"]');
  await page.tap('#modal-box [data-action="cfg-tab"][data-tab="aparencia"]');
  await page.waitForSelector('#modal-box .cfg-seg .seg-option');
  const cut = await page.$$eval('#modal-box .seg-option', (els) => els
    .filter((b) => b.getBoundingClientRect().width > 0 && b.scrollWidth > b.clientWidth + 1)
    .map((b) => `${b.textContent.trim()} (${b.scrollWidth} > ${b.clientWidth})`));
  assert.deepEqual(cut, []);
  assert.deepEqual(errors, []);
  await ctx.close();
});
