import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const go = (page, tab, sub) => page.evaluate(async ([t, s]) => {
  const S = await import('./js/state.js');
  S.state.activeTab = t; if (s) S.state.subTabs.vida = s;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub]);
const media = (page) => page.evaluate(async () => (await import('./js/state.js')).state.vida.mediaItems);
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('biblioteca: criar, avançar, leitura do dia na tela inicial, empréstimo e apagar com desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await ctx.route('https://openlibrary.org/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ docs: [{ title: 'Livro Achado', number_of_pages_median: 50, key: '/works/1' }] }) }));
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'biblioteca');

  // à mão
  await page.click('.btn[data-action="bib-add"]');
  await page.click('#bib-manual');
  await page.fill('#bib-t', 'Um livro com um nome bem comprido para testar a largura da tela');
  await page.fill('#bib-tot', '25');
  await page.click('#vg-save');
  assert.equal((await media(page))[0].unit, 'pág');

  // busca com capas
  await page.click('.btn[data-action="bib-add"]');
  await page.fill('#bib-sq', 'achado');
  await page.keyboard.press('Enter');
  await page.click('[data-hit="0"][data-st="hoje"]');
  assert.equal((await media(page))[0].status, 'Concluído');
  await page.keyboard.press('Escape');

  // meta e leitura diária
  assert.equal(await page.locator('.bib-block').count(), 0, 'nada vazio ocupa a página');
  await page.click('[data-action="bib-goal"]');
  await page.fill('#bib-gl', '12');
  await page.fill('#bib-gp', '10');
  await page.click('#bib-gsave');
  assert.ok((await page.locator('.bib-block summary').first().textContent()).includes('1 de 12 livros'));
  const item = () => page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().find((i) => i.key === 'biblioteca_leitura'));
  assert.equal((await item()).done, false);

  // aparece na tela inicial e o toque leva para a página
  await go(page, '01');
  await page.click('[data-action="day-left-open"]');
  await page.locator('.day-left-row', { hasText: 'Ler 10 páginas' }).click();
  await page.waitForSelector('.bib-now');
  const card = page.locator('.bib-now', { hasText: 'bem comprido' });
  await card.locator('[data-action="bib-step"]').click();
  assert.equal((await item()).done, true);
  await card.locator('[data-action="bib-step"]').click();
  await card.locator('[data-action="bib-step"]').click();
  const mine = (await media(page)).find((i) => i.title.includes('comprido'));
  assert.deepEqual([mine.status, mine.progress, !!mine.finishedAt], ['Concluído', 25, true]);

  // item aberto: sino, favorito, estado
  await page.locator('.bib-poster', { hasText: 'bem comprido' }).click();
  await page.click('[data-action="bib-status"][data-status="Consumindo"]');
  await page.click('[data-action="bib-track"]');
  await page.click('[data-action="bib-fav"]');
  assert.equal(await page.getAttribute('[data-action="bib-fav"]', 'aria-pressed'), 'true');
  assert.ok(await fits(page));

  // apagar e desfazer
  const n = (await media(page)).length;
  await page.click('[data-action="bib-edit"]');
  await page.click('#vg-del');
  assert.equal((await media(page)).length, n - 1);
  await page.click('.toast-undo-btn >> nth=-1');
  assert.equal((await media(page)).length, n);
  await go(page, '01');
  if (!(await page.locator('.area-body[data-area="tarefas"]').count())) {
    await page.click('[data-action="home-area"][data-id="tarefas"]');
  }
  const more = page.locator('[data-action="tasks-more"][aria-expanded="false"]');
  if (await more.count()) await more.click(); // convites ficam no fim da lista
  assert.ok((await page.textContent('#hoje-tasks-card')).includes('bem comprido'), 'o sino leva para as tarefas');

  // empréstimo vai para a agenda
  await go(page, '07', 'biblioteca');
  await page.click('.fk-chip[data-action="bib-loan"]');
  await page.fill('#bib-lt', 'Duna'); await page.fill('#bib-lw', 'Ana');
  await page.fill('#bib-le', await page.evaluate(() => new Date().toLocaleDateString('sv')));
  await page.click('#vg-save');
  const agenda = () => page.evaluate(async () => { const R = await import('./js/services/registry.js'); const U = await import('./js/utils.js'); return R.modulesAgenda(U.todayISO()).filter((a) => a.kind === 'biblioteca').map((a) => a.title); });
  assert.deepEqual(await agenda(), ['Pegar Duna de volta com Ana']);
  await page.locator('.bib-block summary', { hasText: 'Emprestados' }).click();
  await page.click('[data-action="bib-loan-back"]');
  assert.deepEqual(await agenda(), []);

  // citação
  await page.click('.fk-chip[data-action="bib-quote"]');
  await page.fill('#bib-qt', '<b>Um trecho</b>');
  await page.click('#vg-save');
  assert.ok((await page.textContent('.bib-quote')).includes('<b>Um trecho</b>'));

  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('biblioteca vazia e importação de CSV sem duplicar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.vida.mediaItems = []; });
  await go(page, '07', 'biblioteca');
  assert.ok((await page.textContent('#app-main')).includes('Estante vazia'));
  for (let i = 0; i < 2; i++) {
    await page.click('[data-action="bib-import"]');
    await page.setInputFiles('[data-action="bib-csv"]', { name: 'w.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Name,Year,Letterboxd URI,Rating\n2026-01-01,Filme A,2020,https://boxd.it/a,4\n2026-01-01,Filme B,2021,https://boxd.it/b,3') });
    await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'));
  }
  assert.equal((await media(page)).length, 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('biblioteca sem internet: capa que não carrega some e não volta quebrada depois de outro render', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await ctx.route('https://covers.example.org/**', (r) => r.abort());
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    for (const it of state.vida.mediaItems) it.coverUrl = `https://covers.example.org/${it.id}.jpg`;
  });
  await go(page, '07', 'biblioteca');
  await page.waitForTimeout(600); // a imagem falha
  for (let i = 0; i < 3; i++) await go(page, '07', 'biblioteca');
  const broken = await page.$$eval('#app-main .bib-cover img', (imgs) => imgs.filter((i) => getComputedStyle(i).display !== 'none' && i.complete && i.naturalWidth === 0).length);
  assert.equal(broken, 0, 'nenhuma capa quebrada à mostra');
  assert.ok(await page.locator('#app-main .bib-cover-ph').count() > 0, 'o ícone de reserva continua');
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
  await ctx.close();
});
