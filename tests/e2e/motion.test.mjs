import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const go = (page, tab, sub = '', ret = 'home') => page.evaluate(async ([t, s, r]) => {
  const S = await import('./js/state.js');
  S.state.activeTab = t;
  if (s) S.state.subTabs.vida = s;
  S.state.ui.vidaReturnTo = r;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub, ret]);
const rerender = (page) => page.evaluate(async () => (await import(document.querySelector('script[type=module]').getAttribute('src'))).render());
const mainState = (page) => page.evaluate(() => ({ enter: document.getElementById('app-main').classList.contains('page-enter'), dir: document.getElementById('app-main').dataset.enter || '' }));

test('troca de tela anima uma vez, na direção certa; re-render da mesma tela não anima', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.waitForTimeout(800);
  await page.click('.area-tile[data-action="switch-tab"][data-tab="03"]');
  assert.deepEqual(await mainState(page), { enter: true, dir: 'forward' });
  await page.waitForFunction(() => !document.getElementById('app-main').classList.contains('page-enter'));
  await rerender(page);
  assert.equal((await mainState(page)).enter, false, 'render() da mesma tela não repete a entrada');
  await page.click('.page-bar .hub-back-btn');
  assert.deepEqual(await mainState(page), { enter: true, dir: 'back' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('animações desligadas: nada de classe de entrada nem toast esperando sair', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(() => document.documentElement.setAttribute('data-animations', 'off'));
  await go(page, '03');
  assert.equal((await mainState(page)).enter, false);
  await page.evaluate(async () => (await import('./js/utils.js')).toast('oi'));
  await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 4000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('mesma barra ‹ Voltar · TÍTULO em todas as telas; o painel não tem seta própria', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
  const { page, errors } = await openApp(ctx, server.url);
  const screens = [['03'], ['04'], ['02'], ['07', 'biblioteca'], ['07', 'eu'], ['07', 'organizacao'], ['07', 'extras'], ['07', 'dinheiro', 'organizacao'], ['07', 'noticias'], ['07', 'relacoes'], ['07', 'carreira', 'eu']];
  for (const [tab, sub, ret] of screens) {
    await go(page, tab, sub, ret);
    const got = await page.evaluate(() => {
      const main = document.getElementById('app-main');
      const bar = main.firstElementChild;
      const backs = [...main.querySelectorAll('button[aria-label^="Voltar"]')].filter((b) => !/^Voltar \d/.test(b.getAttribute('aria-label')));
      return { bar: bar?.matches('.page-bar') && !!bar.querySelector('.hub-back-btn'), title: bar?.querySelector('.hub-nav-title')?.textContent.trim(), backs: backs.length, wide: document.documentElement.scrollWidth > innerWidth };
    });
    const name = `${tab}/${sub || ''}`;
    assert.equal(got.bar, true, `${name}: barra de topo`);
    assert.ok(got.title, `${name}: título`);
    assert.equal(got.backs, 1, `${name}: um único Voltar`);
    assert.equal(got.wide, false, `${name}: cabe em 360px`);
  }
  await go(page, '07', 'dinheiro', 'organizacao');
  assert.equal(await page.textContent('.page-bar .hub-back-btn'), 'Organização');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('modal: sai com animação e termina escondido; folha volta a abrir normalmente', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const { page, errors } = await openApp(ctx, server.url);
  await page.click('.minimal-home-head [data-action="open-drive-modal"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('modal-box')).animationName === 'hmSheetIn');
  await page.click('#modal-box [data-action="close-modal"]');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('modal-box')).animationName), 'hmSheetOut');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('modal-backdrop')).display === 'none', null, { timeout: 2000 });
  await page.click('.minimal-home-head [data-action="open-drive-modal"]');
  await page.waitForFunction(() => getComputedStyle(document.getElementById('modal-backdrop')).opacity === '1');
  assert.deepEqual(errors, []);
  await ctx.close();
});
