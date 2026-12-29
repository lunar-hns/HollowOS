/** Vida por toque: cada cuidado numa seção só, e entrar, criar e voltar em todas as seções. */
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
const start = async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  return { ctx, ...(await openApp(ctx, server.url)) };
};
const open = (page, sub) => run(page, (s, a) => { s.activeTab = a ? '07' : '01'; if (a) s.subTabs.vida = a; }, sub);
const text = (page) => page.textContent('#app-main');

test('cada cuidado aparece numa seção só, muda de seção e nunca some', async () => {
  const { ctx, page, errors } = await start();
  const homes = { Beleza: 'autocuidado', Casa: 'casa', Pets: 'pet', Geral: 'saude', Antiga: 'saude' };
  await run(page, (s, cats) => {
    s.radar = cats.map((category) => ({ id: `r_${category}`, name: `Cuidado ${category}`, category, intervalDays: 3, history: [] }));
  }, Object.keys(homes));
  for (const sub of ['saude', 'autocuidado', 'casa', 'pet']) {
    await open(page, sub);
    const page_ = await text(page);
    for (const [cat, home] of Object.entries(homes)) assert.equal(page_.includes(`Cuidado ${cat}`), home === sub, `${cat} em ${sub}`);
  }

  // Marcar em Casa vale no mesmo registro.
  await open(page, 'casa');
  await page.tap('[data-action="casa-care"][data-id="r_Casa"]');
  assert.equal(await run(page, (s) => s.radar.find((r) => r.id === 'r_Casa').history.length), 1);

  // "Fica em" leva para outra seção; salvar sem trocar mantém a categoria desconhecida.
  await open(page, 'saude');
  await page.tap('[data-action="radar-edit"][data-id="r_Antiga"] .list-row-title');
  await page.tap('#vg-save');
  assert.equal(await run(page, (s) => s.radar.find((r) => r.id === 'r_Antiga').category), 'Antiga');
  await page.tap('[data-action="radar-edit"][data-id="r_Geral"] .list-row-title');
  await page.selectOption('#frd-cat', 'Pet');
  await page.tap('#vg-save');
  await open(page, 'pet');
  assert.ok((await text(page)).includes('Cuidado Geral'));

  // Seção escondida: o cuidado cai em Saúde.
  await run(page, (s) => { s.ui.hiddenMods = ['pet']; });
  await open(page, 'saude');
  assert.ok((await text(page)).includes('Cuidado Pets'));

  // Tela inicial: cuidado de casa cai na área Casa; o de beleza, em Corpo.
  await run(page, (s) => { s.ui.hiddenMods = []; s.radar = ['Beleza', 'Casa'].map((c) => ({ id: `z${c}`, name: `Z ${c}`, category: c, intervalDays: 1, history: [] })); });
  await open(page, '');
  const areas = await page.evaluate(async () => {
    const D = await import('./js/services/dayPlan.js');
    const A = await import('./js/services/areas.js');
    return Object.fromEntries(D.dayItems().filter((i) => i.title.startsWith('Z ')).map((i) => [i.title, A.areaOf(i)]));
  });
  assert.deepEqual(areas, { 'Z Casa': 'casa', 'Z Beleza': 'corpo' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('todas as seções por toque: entrar, abrir o formulário, voltar pela seta e pelo Voltar do sistema', async () => {
  const { ctx, page, errors } = await start();
  await open(page, 'hoje');
  const add = { agenda: 'ev-add', saude: 'med-add', bemestar: 'habit-edit', autocuidado: 'autocuidado-care-add', dinheiro: 'dinheiro-conta', casa: 'casa-chore-add', listas: 'vg-list-add', documentos: 'vg-doc-add', relacoes: 'relacoes-add', pet: 'pet-add', viagens: 'viagens-add', biblioteca: 'bib-add', metas: 'vg-goal-add' };
  const subs = await page.$$eval('.vida-hub [data-sub]', (l) => l.map((x) => x.dataset.sub));
  assert.ok(subs.length >= 19);
  const sub = () => run(page, (s) => `${s.activeTab}/${s.subTabs.vida}`);
  for (const id of subs) {
    await page.tap(`.vida-hub [data-sub="${id}"]`);
    assert.equal(await sub(), `07/${id}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${id} cabe`);
    if (add[id]) {
      await page.tap(`#app-main [data-action="${add[id]}"]`);
      await page.waitForSelector('body.modal-open', { timeout: 3000 });
      await page.goBack();
      await page.waitForFunction(() => !document.body.classList.contains('modal-open'), null, { timeout: 3000 });
      assert.equal(await sub(), `07/${id}`, 'fechar o formulário não sai da seção');
    }
    await page.tap('#app-main [aria-label^="Voltar"]');
    assert.equal(await sub(), '07/hoje', `${id}: seta`);
    await page.tap(`.vida-hub [data-sub="${id}"]`);
    await page.goBack();
    await page.waitForSelector('.vida-hub', { timeout: 3000 });
    assert.equal(await sub(), '07/hoje', `${id}: Voltar do sistema`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});
