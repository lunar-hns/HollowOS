import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

test('reconciliação: de qualquer tela real para qualquer outra fica idêntico a montar do zero', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page } = await openApp(ctx, server.url);
  const result = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const { morphInnerHTML } = await import('./js/morph.js');
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    const main = document.getElementById('app-main');
    const screens = [];
    for (const tab of ['01', '02', '03', '04', '05', '06', '07', '08']) {
      S.state.activeTab = tab; app.render(); screens.push(main.innerHTML);
      for (const b of [...main.querySelectorAll('[data-action$="-sub"]')].slice(0, 4)) {
        const sel = `[data-action="${b.dataset.action}"][data-sub="${b.dataset.sub}"]`;
        main.querySelector(sel)?.click();
        await new Promise((r) => setTimeout(r, 20));
        if (S.state.activeTab === tab) screens.push(main.innerHTML);
      }
    }
    const box = document.createElement('div');
    let pairs = 0; const bad = [];
    for (let i = 0; i < screens.length; i++) {
      for (const j of [i + 1, i + 3, screens.length - 1 - i]) {
        if (j < 0 || j >= screens.length || j === i) continue;
        box.innerHTML = screens[i];
        morphInnerHTML(box, screens[j]);
        pairs++;
        const want = document.createElement('div'); want.innerHTML = screens[j];
        // isEqualNode compara a árvore DOM (atributos como conjunto, sem depender da ordem).
        if (!box.isEqualNode(want)) {
          const a = [...box.querySelectorAll('*')]; const b = [...want.querySelectorAll('*')];
          const k = b.findIndex((el, idx) => !a[idx] || a[idx].cloneNode(false).isEqualNode(el.cloneNode(false)) === false);
          bad.push(`${i}->${j}: elemento ${k} ${b[k]?.outerHTML.slice(0, 120)}`);
        }
      }
    }
    return { screens: screens.length, pairs, bad };
  });
  assert.ok(result.screens >= 15, `poucas telas: ${result.screens}`);
  assert.deepEqual(result.bad, [], `pares divergentes de ${result.pairs}`);
  await ctx.close();
});

test('reconciliação: reaproveita nós, mantém texto digitado e respeita valor novo', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  const r = await page.evaluate(async () => {
    const { morphInnerHTML } = await import('./js/morph.js');
    const box = document.createElement('div'); document.body.appendChild(box);
    box.innerHTML = '<img id="foto" src="a.png"><ul><li>1</li><li>2</li></ul><input id="q" value=""><input id="n" value="5"><input type="checkbox" id="c">';
    const img = box.querySelector('#foto'); const li2 = box.querySelectorAll('li')[1];
    const q = box.querySelector('#q'); q.value = 'digitando'; q.focus();
    box.querySelector('#n').value = '7';
    morphInnerHTML(box, '<p>novo</p><img id="foto" src="a.png" class="x"><ul><li>1</li><li>dois</li><li>3</li></ul><input id="q" value=""><input id="n" value="9"><input type="checkbox" id="c" checked>');
    return {
      sameImg: box.querySelector('#foto') === img, imgClass: img.className,
      sameLi: box.querySelectorAll('li')[1] === li2, liText: li2.textContent, items: box.querySelectorAll('li').length,
      typed: box.querySelector('#q').value, focused: document.activeElement === box.querySelector('#q'),
      replacedDefault: box.querySelector('#n').value, checked: box.querySelector('#c').checked,
      first: box.firstChild.textContent
    };
  });
  assert.deepEqual(r, { sameImg: true, imgClass: 'x', sameLi: true, liText: 'dois', items: 3, typed: 'digitando', focused: true, replacedDefault: '9', checked: true, first: 'novo' });
  await ctx.close();
});

test('na tela Hoje, marcar água não recria a tela (mesmos nós, conteúdo atualizado)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  const r = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    S.state.activeTab = '01'; S.state.subTabs.routine = 'hoje'; app.render(); app.render();
    const main = document.getElementById('app-main');
    const marker = main.firstElementChild; marker.__marca = true;
    const htmlBefore = main.innerHTML;
    S.state.tracker.waterBlocks = (Number(S.state.tracker.waterBlocks) || 0) + 1; app.render();
    return { kept: main.firstElementChild.__marca === true, changed: main.innerHTML !== htmlBefore };
  });
  assert.equal(r.kept, true);
  assert.equal(r.changed, true, 'a tela mostrou a água nova');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Hoje com cliques reais: água, remédio e seções atualizam sem recriar a tela', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(() => { document.getElementById('app-main').firstElementChild.__marca = true; });
  const water0 = await page.evaluate(async () => (await import('./js/state.js')).state.tracker.waterBlocks || 0);
  await page.click('[data-action="water-quick-inc"]');
  await page.click('[data-action="water-quick-inc"]');
  await page.click('[data-action="home-area"][data-id="corpo"]');
  const med = page.locator('.swipe-surface[data-action="med-toggle"]').first();
  const medId = await med.getAttribute('data-id');
  await med.click();
  if (!(await page.locator('.swipe-surface[data-action="radar-toggle"]').count())) await page.click('[data-action="tasks-more"]');
  await page.locator('.swipe-surface[data-action="radar-toggle"]').first().dispatchEvent('click');
  const r = await page.evaluate(async (id) => {
    const S = await import('./js/state.js');
    const taken = S.state.healthGroups.flatMap((g) => g.items).find((i) => i.id === id);
    return {
      water: S.state.tracker.waterBlocks || 0,
      medTaken: taken?.taken === true,
      kept: document.getElementById('app-main').firstElementChild.__marca === true
    };
  }, medId);
  assert.equal(r.water, water0 + 2, 'água somou 2');
  assert.equal(r.medTaken, true, 'remédio marcado');
  assert.equal(r.kept, true, 'a tela não foi recriada');
  assert.deepEqual(errors, []);
  await ctx.close();
});
