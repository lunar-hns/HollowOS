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

const ALL = ['agenda', 'eventos', 'saude', 'bemestar', 'autocuidado', 'dinheiro', 'casa', 'listas', 'documentos', 'relacoes', 'pet', 'viagens', 'biblioteca', 'noticias', 'metas', 'eu', 'carreira', 'conquistas', 'dados'];

test('botões: cada um abre a sua seção e a seta volta', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openVida(page, 'hoje');
  assert.equal(await page.locator('.vida-hub .hub-tile').count(), ALL.length);
  for (const sub of ALL) {
    await page.click(`.vida-hub .hub-tile[data-sub="${sub}"]`);
    assert.equal(await st(page, (s) => s.subTabs.vida), sub);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(wide, false, `${sub} cabe na tela`);
    await page.locator('#app-main [data-action="vida-sub"][data-sub="hoje"]').first().click();
    assert.ok(await page.locator('.vida-hub').count() >= 1, `voltar de ${sub}`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('eventos: aniversário com foto e repetição anual; feito passa para o ano seguinte', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openVida(page, 'eventos', { vidaEditMode: false });
  await page.click('[data-action="ev-add"][data-model="aniversario"]');
  await page.fill('#fev-t', 'Aniversário da Ana');
  const today = await page.evaluate(async () => (await import('./js/utils.js')).todayISO());
  await page.fill('#fev-d', today);
  await page.fill('#fev-hr', '19:30');
  await page.setInputFiles('#fev-img-file', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await page.waitForFunction(() => document.getElementById('fev-img-prev').src.startsWith('data:image/'));
  await page.click('#fev-save');
  const ev = await st(page, (s) => s.vida.events[0]);
  assert.equal(ev.repeat, 'ano'); assert.equal(ev.time, '19:30'); assert.ok(ev.imageUrl.startsWith('data:image/'));
  await page.click(`.swipe-surface[data-action="ev-open"][data-id="${ev.id}"]`);
  assert.ok((await page.getAttribute('#modal-box a[href*="calendar.google.com"]', 'href')).includes('RRULE'));
  await page.click('#evd-done');
  assert.equal((await st(page, (s) => s.vida.events[0].date)).slice(0, 4), String(Number(today.slice(0, 4)) + 1));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('eventos: achar lugares e planejar a partir do resultado', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  await ctx.route('**geocoding-api.open-meteo.com/**', (r) => r.fulfill({ json: { results: [{ name: 'Curitiba', admin1: 'Paraná', country_code: 'BR', latitude: -25.4, longitude: -49.2 }] }, headers: { 'access-control-allow-origin': '*' } }));
  await ctx.route('**overpass-api.de/**', (r) => r.fulfill({ json: { elements: [{ tags: { name: 'Cantina Teste', 'addr:street': 'Rua A', opening_hours: '18:00-23:00' } }, { tags: { name: 'Cantina Teste' } }] }, headers: { 'access-control-allow-origin': '*' } }));
  const { page } = await openApp(ctx, server.url);
  await openVida(page, 'eventos');
  await page.click('[data-action="ev-discover"]');
  await page.fill('#evp-city', 'Curitiba, PR');
  await page.click('[data-place-kind="comer"]');
  await page.click('[data-place-plan="0"]');
  assert.equal(await page.inputValue('#fev-pl'), 'Cantina Teste');
  await page.click('#fev-save');
  assert.equal(await st(page, (s) => s.vida.events[0].placeName), 'Cantina Teste');
  await ctx.close();
});

test('notícias: usa portais, descarta as antigas e volta para a Vida', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => true }));
  const stamp = (h) => new Date(Date.now() - h * 3600000).toISOString().slice(0, 19).replace('T', ' ');
  const asked = [];
  await ctx.route('**api.rss2json.com/**', (r) => {
    const feed = new URL(r.request().url()).searchParams.get('rss_url');
    asked.push(feed);
    const old = feed.includes('/economia/');
    r.fulfill({ json: { status: 'ok', items: [{ title: `Matéria de ${feed}`, link: 'https://exemplo.com/x', pubDate: old ? '2018-07-23 10:00:00' : stamp(2) }] }, headers: { 'access-control-allow-origin': '*' } });
  });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { const S = await import('./js/state.js'); S.state.news.selectedCategories = ['Geral', 'Economia']; S.state.news.todayBrief = null; });
  await openVida(page, 'noticias');
  await page.locator('[data-action="news-fetch-real"]:not([disabled])').first().click({ timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll('[data-action="news-pin-headline"]').length === 2, null, { timeout: 10000 });
  const items = await st(page, (s) => s.news.todayBrief.feedItems);
  assert.ok(items.every((i) => Date.now() - Date.parse(i.pubDate) < 3 * 3600000), 'só recentes');
  assert.ok(asked.some((f) => f.includes('bing.com')), 'economia velha cai na busca');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('gestão: gasto, meta, lista, pessoa e documento', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openVida(page, 'gastos');
  await page.click('.din-big[data-type="saida"]');
  await page.fill('#vg-a', '45.90'); await page.click('#vg-save');
  assert.ok((await page.textContent('.vida-care-sum')).includes('R$ 45,90'));

  await openVida(page, 'metas');
  await page.locator('[data-action="vg-goal-add"]').first().click();
  await page.fill('#vg-t', 'Ler livros'); await page.fill('#vg-tg', '2'); await page.click('#vg-save');
  await page.click('[data-action="vg-goal-step"]'); await page.click('[data-action="vg-goal-step"]');
  assert.equal(await st(page, (s) => s.vida.goals[0].done), true);

  await openVida(page, 'listas');
  await page.click('[data-action="vg-list-model"][data-idx="2"]');
  await page.fill('#vg-li', 'Arroz'); await page.press('#vg-li', 'Enter');
  await page.fill('#vg-li', 'Feijão'); await page.press('#vg-li', 'Enter');
  await page.locator('[data-action="vg-item-toggle"]').first().click();
  assert.deepEqual(await st(page, (s) => s.vida.lists[0].items.map((i) => [i.text, i.done])), [['Arroz', true], ['Feijão', false]]);

  await openVida(page, 'pessoas');
  await page.locator('[data-action="relacoes-add"]').first().click();
  await page.fill('#rel-n', 'Bia'); await page.fill('#rel-e', '7'); await page.click('#vg-save');
  assert.ok((await page.textContent('#app-main')).includes('Hora de falar'));
  await page.click('[data-action="relacoes-talk"]');
  assert.ok((await page.textContent('#app-main')).includes('Falou hoje'));

  await openVida(page, 'documentos');
  await page.locator('[data-action="vg-doc-add"]').first().click();
  const soon = await page.evaluate(async () => { const { todayISO } = await import('./js/utils.js'); return (await import('./js/services/lifeModel.js')).addDays(todayISO(), 10); });
  await page.fill('#vg-n', 'CNH'); await page.fill('#vg-ex', soon); await page.click('#vg-save');
  await openVida(page, 'agenda');
  assert.ok((await page.textContent('#app-main')).includes('CNH vence'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('lápis da Vida: esconde e mostra seções', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  await openVida(page, 'hoje', { vidaEditMode: false });
  assert.equal(await page.locator('[data-action="vida-hide"]').count(), 0);
  await page.click('[data-action="vida-toggle-edit"]');
  await page.click('[data-action="vida-hide"][data-id="pet"]');
  await page.click('[data-action="vida-toggle-edit"]');
  assert.equal(await page.locator('.vida-hub [data-sub="pet"]').count(), 0, 'seção escondida some dos botões');
  assert.equal(await page.locator('.vida-hub [data-sub="casa"]').count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('finanças: marcar conta como paga no mês e desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page } = await openApp(ctx, server.url);
  // Preço mudado = conta de verdade (as de exemplo intocadas não aparecem na lista).
  await page.evaluate(async () => { (await import('./js/state.js')).state.subs[0].price = 89.9; });
  await openVida(page, 'financas', { vidaEditMode: false });
  const id = await st(page, (s) => s.subs.find((x) => x.using).id);
  await page.click(`.din-check-btn[data-id="${id}"]`);
  const month = new Date().toISOString().slice(0, 7);
  assert.ok(await page.evaluate(async ([i, m]) => !!(await import('./js/state.js')).state.subs.find((x) => x.id === i).paid?.[m], [id, month]));
  assert.ok((await page.textContent('.din-sum')).match(/[1-9]\d*%/));
  await page.click(`.din-check-btn[data-id="${id}"]`);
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

test('dados: o toque conta o dia e a seta mostra a semana anterior; revisão salva só com toques', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const U = await import('./js/utils.js');
    S.state.tracker.history = {};
    for (let i = 1; i < 14; i++) S.state.tracker.history[U.isoDaysAgo(i)] = { water: 6, sleep: 7.5, routines: 1, meals: 0, workout: i === 9, dayScore: i < 7 ? 80 : 40 };
  });
  await openVida(page, 'dados');
  await page.click('.dd-bars button >> nth=5');
  assert.ok((await page.textContent('.dd-day')).includes('água 3 L, sono 7,5 h, 1 rotina'));
  await page.click('[data-action="dados-semana"][data-dir="1"]');
  assert.ok((await page.textContent('.dd-big')).includes('40%'));
  assert.ok(await page.isDisabled('[data-action="dados-semana"][data-dir="1"]'), 'para onde o histórico começa');
  if (new Date().getDay() !== 0) await page.click('.review-card details > summary'); // domingo já vem aberta
  await page.click('[data-fill="review-worked"][data-value="Treinar"]');
  await page.click('[data-fill="review-worked"][data-value="Dormir melhor"]');
  await page.click('[data-fill="review-focus"][data-value="Beber água"]');
  await page.click('[data-action="review-save"]');
  assert.deepEqual(await st(page, (s) => { const r = s.weeklyReviews.at(-1); return [r.worked, r.focus]; }), ['Treinar\nDormir melhor', 'Beber água']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('eventos: dia num toque e apagar com desfazer sem o lápis', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.vida.events = []; });
  await openVida(page, 'eventos', { vidaEditMode: false });
  await page.click('[data-action="ev-add"][data-model="compromisso"]');
  await page.fill('#fev-t', 'Consulta <b>x</b>');
  await page.click('[data-fill="fev-d"] >> nth=1');
  await page.click('#fev-save');
  const saved = await st(page, (s) => [s.vida.events[0].date, s.vida.events[0].occasion]);
  assert.deepEqual(saved, [await page.evaluate(async () => (await import('./js/services/lifeModel.js')).addDays((await import('./js/utils.js')).todayISO(), 1)), 'Compromisso']);
  await page.click('.swipe-surface[data-action="ev-open"]');
  await page.click('#evd-edit');
  await page.click('#fev-del');
  assert.equal(await st(page, (s) => s.vida.events.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.vida.events.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('busca na Vida: sem acento, abre a pessoa, o documento e a seção; meta conclui no último passo', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const home = () => page.evaluate(async () => {
    (await import('./js/ui.js')).closeModal();
    const { state } = await import('./js/state.js');
    state.activeTab = '07'; state.subTabs.vida = 'hoje';
    state.vida.people = [{ id: 'p1', name: 'Mãe <b>', relation: 'Família', birthday: '' }];
    state.vida.documents = [{ id: 'd1', name: 'Garantia da geladeira', type: 'Garantia', expires: '', place: '' }];
    state.vida.goals = [{ id: 'g1', title: 'Arrumar', area: 'Casa', done: false, steps: [{ id: 'a', text: 'Um', done: true }, { id: 'b', text: 'Dois', done: false }] }];
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  const find = async (q) => { await home(); await page.click('[data-action="vida-search"]'); await page.fill('#vs-q', q); };
  await find('mae');
  await page.locator('#vs-out [data-hit]', { hasText: 'Mãe <b>' }).click();
  assert.ok(await page.isVisible('#rel-person-p1'));
  await find('geladeira');
  await page.press('#vs-q', 'Enter');
  assert.equal(await page.inputValue('#vg-n'), 'Garantia da geladeira');
  await page.evaluate(async () => (await import('./js/ui.js')).closeModal());
  await find('remedio');
  await page.click('#vs-out [data-hit]');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.subTabs.vida), 'saude');
  await find('zzz');
  assert.ok((await page.textContent('#vs-out')).includes('Nada com esse nome'));
  await find('arrumar');
  await page.press('#vs-q', 'Enter');
  await page.click('.meta-next [data-action="vg-goal-check"]');
  const done = () => page.evaluate(async () => { const g = (await import('./js/state.js')).state.vida.goals[0]; return [g.done, g.steps[1].done]; });
  assert.deepEqual(await done(), [true, true]);
  await page.locator('.toast-undo-btn').last().click();
  assert.deepEqual(await done(), [false, false]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('notícias: mostrar mais, salvar e tirar com o mesmo toque, levar a salva para os Cadernos', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    const { todayISO } = await import('./js/utils.js');
    const feedItems = Array.from({ length: 10 }, (_, i) => ({ category: i % 2 ? 'Mundo' : 'Geral', title: `Manchete <i>${i}</i>`, source: 'site.com', url: `https://example.com/${i}`, pubDate: new Date().toISOString(), snippet: 'Resumo' }));
    Object.assign(state.news, { items: [], todayBrief: { date: todayISO(), fetchedAtMs: Date.now(), feedItems }, lastAutoBriefDate: todayISO(), todayEventsCache: { date: todayISO(), holidays: [], history: [] } });
  });
  await openVida(page, 'noticias');
  const cards = page.locator('.page-news-editorial .nw-card');
  assert.equal(await cards.count(), 8);
  await page.click('[data-action="news-more"]');
  assert.equal(await cards.count(), 10);
  const star = page.locator('[data-action="news-pin-headline"]').nth(1);
  const saved = () => page.evaluate(async () => (await import('./js/state.js')).state.news.items.length);
  await star.click(); assert.equal(await saved(), 1);
  await star.click(); assert.equal(await saved(), 0);
  await page.locator('.toast-undo-btn').last().click(); assert.equal(await saved(), 1);
  await page.click('[data-action="brief-edit"]');
  await page.click('[data-action="news-save-diary"]');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.diary[0].title), 'Manchete <i>1</i>');
  assert.deepEqual(errors, []);
  await ctx.close();
});
