import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

async function openVida(page, sub, ui = {}) {
  await page.evaluate(async ([s, u]) => {
    const S = await import('./js/state.js');
    Object.assign(S.state.ui, u);
    S.state.activeTab = '07'; S.state.subTabs.vida = s;
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  }, [sub, ui]);
}
const st = (page, fn) => page.evaluate(async (src) => { const S = await import('./js/state.js'); return new Function('state', `return (${src})(state)`)(S.state); }, fn.toString());

test('resumo: cartões levam às seções e a navegação fica visível em todas', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openVida(page, 'hoje');
  assert.equal(await page.locator('.vida-card').count(), 6);
  const overflow = await page.evaluate(() => [...document.querySelectorAll('.vida-card')].some((c) => c.getBoundingClientRect().right > window.innerWidth));
  assert.equal(overflow, false, 'cartões cabem na tela');
  for (const sub of ['cuidados', 'eventos', 'estantes', 'financas', 'autoconhecimento', 'dados']) {
    await page.click(`.vida-nav-item[data-sub="${sub}"]`);
    assert.equal(await page.locator(`.vida-nav-item.active[data-sub="${sub}"]`).count(), 1, sub);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('lápis: sem ele não há controles de edição; com ele aparecem', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  const editControls = '[data-action="hg-add"], [data-action="hg-del"], [data-action="med-add"], [data-action="radar-add"], [data-action="sk-del"], [data-action="sub-add"], .swipe-tray-right';
  for (const sub of ['cuidados', 'autoconhecimento', 'financas']) {
    await openVida(page, sub, { vidaEditMode: false });
    assert.equal(await page.locator(`#app-main ${editControls.split(', ').join(', #app-main ')}`).count(), 0, `${sub} sem lápis`);
  }
  await openVida(page, 'cuidados', { vidaEditMode: false });
  await page.click('[data-action="vida-toggle-edit"]');
  assert.ok(await page.locator('[data-action="hg-add"]').count() === 1);
  assert.ok(await page.locator('[data-action="med-add"]').count() >= 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('finanças: marcar conta como paga no mês e desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page } = await openApp(ctx, server.url);
  await openVida(page, 'financas', { vidaEditMode: false });
  const id = await st(page, (s) => s.subs.find((x) => x.using).id);
  await page.click(`.swipe-surface[data-action="sub-paid"][data-id="${id}"]`);
  const month = new Date().toISOString().slice(0, 7);
  assert.ok(await page.evaluate(async ([i, m]) => !!(await import('./js/state.js')).state.subs.find((x) => x.id === i).paid?.[m], [id, month]));
  assert.ok((await page.textContent('.bobby-hero')).match(/[1-9]\d*% pago/));
  await page.click(`.swipe-surface[data-action="sub-paid"][data-id="${id}"]`);
  assert.equal(await page.evaluate(async ([i, m]) => !!(await import('./js/state.js')).state.subs.find((x) => x.id === i).paid?.[m], [id, month]), false);
  await ctx.close();
});

test('eventos: agrupa próximos e ideias; marcar como feito com desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const d = new Date(); d.setDate(d.getDate() + 3);
    S.state.vida.events = [
      { id: 'e1', title: 'Jantar', occasion: 'Encontro', type: 'Jantar', status: 'Planejando', date: d.toISOString().slice(0, 10), checklist: [] },
      { id: 'e2', title: 'Viagem à praia', occasion: 'Amigos', type: 'Viagem', status: 'Ideia', date: '', checklist: [] }
    ];
  });
  await openVida(page, 'eventos', { vidaEditMode: false, eventFilter: 'Todos' });
  const text = await page.textContent('#app-main');
  assert.ok(/Próximos[\s\S]*Jantar[\s\S]*Ideias sem data[\s\S]*Viagem/.test(text));
  await page.evaluate(() => document.querySelector('[data-action="ev-done"][data-id="e1"]').click());
  assert.equal(await st(page, (s) => s.vida.events.find((e) => e.id === 'e1').status), 'Feito');
  assert.ok((await page.textContent('#app-main')).includes('Feitos e passados'));
  await ctx.close();
});
