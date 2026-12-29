import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

/** Abre o app em 360 px já com o módulo Estudos registrado. */
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const R = await import('./js/services/registry.js');
    const { estudosModule } = await import('./js/modules/estudos.js');
    if (!R.getModule('estudos')) R.registerModules([...R.getModules(), estudosModule]);
  });
  const go = (tab, sub = 'hoje') => page.evaluate(async ([t, s]) => {
    const S = await import('./js/state.js');
    S.state.activeTab = t; S.state.subTabs.studies = s; S.state.ui.activeCourseId = '';
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  }, [tab, sub]);
  const data = () => page.evaluate(async () => structuredClone((await import('./js/state.js')).state.mods?.estudos || {}));
  const iso = (n) => page.evaluate(async (d) => { const L = await import('./js/services/lifeModel.js'); return L.addDays((await import('./js/utils.js')).todayISO(), d); }, n);
  const item = (key) => page.evaluate(async (k) => (await import('./js/services/dayPlan.js')).dayItems().find((i) => i.key.startsWith(k)), key);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const block = async (name) => {
    const d = page.locator('.est-block', { hasText: name });
    if (await d.getAttribute('open') === null) await d.locator('summary').first().click();
  };
  return { ctx, page, errors, go, data, iso, item, fits, block };
}

test('prova: criar, dividir revisão, marcar na tela inicial, apagar e desfazer', async () => {
  const { ctx, page, errors, go, data, iso, item, fits, block } = await open();
  await go('03');
  assert.equal(await page.locator('.est-near').count(), 0);
  await block('Provas e entregas');
  await page.click('[data-action="estudos-exam-add"]');
  await page.click('#vg-save');
  assert.equal(await page.locator('#ex-d').isVisible(), true, 'sem data não salva');
  await page.fill('#ex-d', await iso(3));
  await page.fill('#ex-t', 'Era Vargas\nDitadura');
  await page.evaluate(() => { const s = document.getElementById('ex-s'); s.value = '__new'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.fill('#ex-s-new', 'História Contemporânea do Brasil e da América Latina');
  await page.click('#vg-save');
  assert.ok((await page.textContent('.est-near')).includes('Prova de História'));
  await page.click('.est-near [data-action="estudos-split"]');
  assert.deepEqual((await data()).reviews.map((r) => r.date), [await iso(0), await iso(1), await iso(2)]);
  assert.equal(await fits(), true);

  await go('01');
  assert.equal((await item('estudos_rev')).done, false);
  await page.click('[data-action="day-left-open"]');
  await page.locator('.day-left-row[data-action="day-toggle"][data-mod="estudos"]').first().click();
  await page.click('.modal-head [data-action="close-modal"]');
  assert.equal((await item('estudos_rev')).done, true);
  assert.equal(await page.evaluate(async () => (await import('./js/services/registry.js')).modulesAgenda((await import('./js/utils.js')).todayISO(), 30).filter((i) => i.kind === 'estudos' && i.remind).length), 1);

  await go('03');
  await page.click('.est-near [data-action="estudos-exam-edit"]');
  await page.click('#vg-del');
  assert.deepEqual([(await data()).exams.length, (await data()).reviews.length], [0, 0]);
  await page.locator('.toast-undo-btn').last().click();
  assert.deepEqual([(await data()).exams.length, (await data()).reviews.length], [1, 3]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cartões: criar em sequência, colar, revisar em tela cheia e apagar com desfazer', async () => {
  const { ctx, page, errors, go, data, iso, item, fits, block } = await open();
  await go('03');
  await block('Cartões');
  await page.click('[data-action="estudos-card-add"]');
  for (const [f, b] of [['Casa', 'House'], ['Gato', 'Cat']]) {
    await page.fill('#fc-f', f); await page.press('#fc-f', 'Enter');
    await page.fill('#fc-b', b); await page.press('#fc-b', 'Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id + document.activeElement.value), 'fc-f');
  }
  await page.click('#fc-many');
  await page.fill('#fp-t', 'Cão ; Dog\nCasa ; House\nsem verso');
  await page.click('#fp-save');
  assert.equal((await data()).cards.length, 3);
  assert.equal(await page.inputValue('#fp-t'), 'sem verso');
  await page.click('.modal-head [data-action="close-modal"]');

  assert.match(await page.textContent('[data-action="estudos-now"]'), /Revisar 3 cartões/);
  await page.click('[data-action="estudos-now"]');
  const box = await page.locator('#modal-box').boundingBox();
  assert.deepEqual([Math.round(box.width), Math.round(box.height)], [360, 800]);
  for (const g of ['errei', 'bom', 'dificil', 'bom']) {
    await page.click('.est-rev-card'); await page.click(`[data-action="estudos-grade"][data-g="${g}"]`);
  }
  assert.ok((await page.textContent('.est-rev-end')).includes('3 cartões revistos'));
  await page.click('.est-rev-end button');
  assert.deepEqual((await data()).cards.map((c) => c.due), [await iso(1), await iso(2), await iso(1)]);
  assert.equal((await item('estudos_cards')).done, true);

  await page.click('[data-action="estudos-deck"]');
  await page.locator('[data-action="estudos-card-edit"]').first().click();
  await page.click('#vg-del');
  assert.equal((await data()).cards.length, 2);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal((await data()).cards.length, 3);
  assert.equal(await fits(), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('explicação: a travada vira cartão e a resposta é escrita na revisão', async () => {
  const { ctx, page, errors, go, data, block } = await open();
  await go('03');
  await block('Explicar');
  await page.click('[data-action="estudos-explain"]');
  await page.fill('#xp-t', 'Fotossíntese'); await page.fill('#xp-x', 'A planta usa luz para fazer açúcar.');
  await page.fill('#xp-w', 'O que faz a clorofila'); await page.press('#xp-w', 'Enter');
  await page.click('[data-card]');
  await page.click('.modal-foot [data-action="close-modal"]');
  const d = await data();
  assert.deepEqual([d.explains.length, d.cards[0].front, d.explains[0].stuck[0].card === d.cards[0].id], [1, 'O que faz a clorofila', true]);
  await page.click('[data-action="estudos-now"]');
  await page.click('.est-rev-card');
  await page.fill('#est-rev-ans', 'Captura a luz'); await page.click('[data-g="bom"]');
  assert.equal((await data()).cards[0].back, 'Captura a luz');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cursos: desejo vira curso, leitura marcada, e apagar matéria não perde os cartões', async () => {
  const { ctx, page, errors, go, data, block, fits } = await open();
  await go('03', 'cursos');
  await block('Quero fazer');
  await page.click('[data-action="estudos-wish-edit"]');
  await page.fill('#ws-n', 'Fotografia'); await page.fill('#ws-u', 'javascript:alert(1)'); await page.click('#vg-save');
  assert.equal((await data()).wish.length, 0, 'link inseguro não passa');
  await page.fill('#ws-u', 'https://exemplo.com/curso'); await page.click('#vg-save');
  await page.click('[data-action="estudos-wish-start"]');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.courses.at(-1).platformUrl), 'https://exemplo.com/curso');

  await page.locator('[data-action="course-open"]').first().click();
  await block('Leituras e resumos');
  await page.click('[data-action="estudos-topic-add"]');
  await page.fill('#tp-t', 'Crase\nRegência'); await page.click('#tp-save');
  await page.locator('[data-action="estudos-topic-mark"][data-k="read"]').first().click();
  assert.ok((await page.textContent('.est-block summary')).includes('1 de 2 lidos'));
  assert.equal(await fits(), true);

  const name = await page.evaluate(async () => {
    const S = (await import('./js/state.js')).state;
    const sub = S.courses[0].subjects[0];
    S.mods.estudos.cards.push({ id: 'k', front: 'a', back: 'b', sid: sub.id, due: '2020-01-01', ivl: 0, ease: 2.5, last: '' });
    return sub.name;
  });
  await page.evaluate(() => document.querySelector('[data-action="subject-del"]').click());
  assert.equal((await data()).subjects[0].name, name);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal((await data()).subjects.length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('semana: escolher curso, folga e automático muda os estudos de hoje na tela inicial', async () => {
  const { ctx, page, errors, go, fits, block, item } = await open();
  const day = await page.evaluate(async () => {
    const S = (await import('./js/state.js')).state;
    S.courses = [{ id: 'c1', name: 'Inglês', subjects: [] }, { id: 'c2', name: 'Curso <b>muito</b> comprido de história contemporânea do Brasil', subjects: [] }];
    return (await import('./js/utils.js')).todayDayPT();
  });
  await go('03');
  await block('Semana');
  const sel = `[data-action="study-sched-course"][data-day="${day}"]`;
  await page.selectOption(sel, 'c2');
  assert.match((await item('study')).title, /comprido/);
  assert.equal(await fits(), true);
  await page.selectOption(sel, 'off');
  assert.equal(await item('study'), undefined, 'folga não cobra');
  await page.selectOption(sel, '');
  assert.equal((await item('study')).title, 'Inglês');
  assert.equal(await page.locator('.est-block', { hasText: 'Semana' }).getAttribute('open') !== null, true, 'o bloco continua aberto');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sem curso, Semana não promete dias de estudo; cartão novo já vem com a matéria da prova', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url, { examples: false });
  await page.evaluate(async () => {
    const { state } = await import('./js/state.js');
    const d = new Date(Date.now() + 6 * 864e5);
    state.ui.onboardingSeen = true; state.activeTab = '03'; state.subTabs.studies = 'hoje'; state.courses = [];
    state.mods = { ...state.mods, estudos: { subjects: [{ id: 'bio', name: 'Biologia' }], exams: [{ id: 'e', type: 'Prova', sid: 'bio', done: '', date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }] } };
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  const week = page.locator('.est-block', { has: page.locator('summary:has-text("Semana")') });
  assert.match(await week.locator('summary').textContent(), /sem curso/);
  await page.locator('summary:has-text("Cartões")').click(); await page.click('.est-blocks [data-action="estudos-card-add"]');
  assert.equal(await page.inputValue('#fc-s'), 'bio');
  await page.keyboard.press('Escape');
  await week.locator('summary').click(); await page.click('.est-block [data-action="course-add"]');
  await page.fill('#fcrs-n', 'Japonês'); await page.click('#fcrs-save');
  assert.equal(await page.locator('[data-action="subject-add"]').isVisible(), true, 'curso novo abre pronto para a primeira matéria');
  assert.deepEqual(errors, []);
  await ctx.close();
});
