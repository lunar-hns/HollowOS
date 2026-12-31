/** Ateliê (Quadro de Referências): gestos não se acumulam a cada render e o texto do quadro vazio é legível. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const run = (page, fn, arg) => page.evaluate(async ([f, a]) => {
  const { state } = await import('./js/state.js');
  const out = new Function('s', 'a', `return (${f})(s, a)`)(state, a);
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  return out;
}, [String(fn), arg]);

const openBoard = async (colorScheme = 'dark') => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true, colorScheme });
  const { page, errors } = await openApp(ctx, server.url);
  await run(page, (s) => { s.activeTab = '07'; s.subTabs.vida = 'referencias'; });
  await page.waitForSelector('#rb-canvas');
  return { ctx, page, errors };
};

test('quadro: renders seguidos não duplicam os gestos (um giro da roda = um passo de zoom)', async () => {
  const { ctx, page, errors } = await openBoard();
  const zoom = () => page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    const rb = state.refBoard || state.mods?.referencias;
    const b = (rb?.boards || []).find((x) => x.id === rb.activeBoardId) || rb?.boards?.[0];
    return b?.view?.zoom;
  });
  // O canvas sobrevive aos renders (morph); antes, cada render somava mais uma cópia dos listeners.
  for (let i = 0; i < 6; i++) await run(page, () => {});
  const before = await zoom();
  await page.evaluate(() => document.getElementById('rb-canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })));
  const after_ = await zoom();
  assert.ok(before > 0, 'quadro com zoom inicial');
  assert.equal(Math.round((after_ / before) * 100) / 100, 1.1, `zoom ${before} -> ${after_}`);

  // Botões do quadro mudam o quadro de verdade (antes mexiam numa cópia e nada acontecia).
  await page.tap('[data-action="rb-zoom-in"]');
  assert.equal(await page.textContent('.rb-zoom-lbl'), '132%');
  await page.tap('[data-action="rb-grid"]');
  assert.ok(await page.$eval('#rb-canvas', (c) => c.classList.contains('has-grid')), 'grade ligada');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('quadro vazio: o aviso usa cor legível sobre o fundo escolhido, também no tema claro', async () => {
  const { ctx, page } = await openBoard('light');
  const lum = (rgb) => {
    const [r, g, b] = rgb.match(/\d+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const bg of ['#14161b', '#ebe6dc']) {
    await run(page, (s, hex) => {
      const rb = s.refBoard || s.mods?.referencias;
      const b = (rb.boards || []).find((x) => x.id === rb.activeBoardId) || rb.boards[0];
      b.items = []; b.bg = hex;
    }, bg);
    const [fg, back] = await page.evaluate(() => [
      getComputedStyle(document.querySelector('.rb-empty .muted')).color,
      getComputedStyle(document.getElementById('rb-canvas')).backgroundColor
    ]);
    const [x, y] = [lum(fg), lum(back)].sort((p, q) => q - p);
    const ratio = (x + 0.05) / (y + 0.05);
    assert.ok(ratio >= 4.5, `fundo ${bg}: contraste ${ratio.toFixed(2)} (${fg} sobre ${back})`);
  }
  await ctx.close();
});
