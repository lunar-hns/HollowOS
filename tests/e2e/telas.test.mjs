import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });
const st = (page, fn) => page.evaluate(`(async () => { const S = (await import('./js/state.js')).state; return (${fn})(S); })()`);
const go = (page, tab) => page.evaluate(async (t) => {
  const { state } = await import('./js/state.js');
  Object.assign(state, { activeTab: t }); state.subTabs.vida = 'hoje';
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, tab);

test('Dieta, Treino, Mente e Vida cabem na tela sem rolar (celular do dono: 393 x 800)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => (await import('./js/modules/dietaPlanner.js')).autofillWeek('', {}));
  for (const tab of ['02', '04', '08', '07']) {
    await go(page, tab);
    await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    assert.ok(over <= (tab === '07' ? 180 : (tab === '02' ? 96 : 16)), `aba ${tab} passa ${over}px`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('preencher: responder, adiar, "Não uso" esconde a seção, desfazer remédios, e nada se repete', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const { page, errors } = await openApp(ctx, server.url);
  const one = async (id) => { await page.click('.fill-card-main'); await page.click(`[data-action="fill-one"][data-id="${id}"]`); };
  const save = () => page.click('[data-action="fill-save"]');

  await one('contas');
  await page.click('.fill-chip:has-text("Internet")'); await page.fill('[aria-label="Valor de Internet"]', '99,90');
  await page.click('.fill-chip:has-text("Aluguel")'); // entra antes na lista: o valor digitado fica com a Internet
  await save();
  assert.ok(await page.locator('.fill-step').isVisible(), 'falta o valor do aluguel');
  await page.fill('[aria-label="Valor de Aluguel"]', '1.200'); await save();
  assert.deepEqual(await st(page, (s) => s.subs.filter((x) => x.since).map((x) => [x.name, x.price])), [['Aluguel', 1200], ['Internet', 99.9]]);

  await one('pet'); await page.click('.fill-chip:has-text("Gato")'); await page.fill('#fl-a', '<b>Mel</b>'); await save();
  assert.equal(await st(page, (s) => s.mods.pet.pets[0].cares.length), 4);
  await one('viagens'); await page.click('[data-action="fill-none"]');
  assert.ok(await st(page, (s) => s.ui.hiddenMods.includes('viagens')));
  const meds = await st(page, (s) => s.healthGroups.flatMap((g) => g.items).length);
  await one('remedios'); await page.click('[data-action="fill-none"]');
  assert.equal(await st(page, (s) => s.healthGroups.length), 0);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await st(page, (s) => s.healthGroups.flatMap((g) => g.items).length), meds);
  await one('casa'); await page.click('[data-action="fill-later"]');

  await page.click('.fill-card-main');
  const open = await page.$$eval('[data-action="fill-one"]', (l) => l.map((x) => x.dataset.id));
  assert.ok(!open.some((id) => ['contas', 'pet', 'viagens', 'remedios', 'casa'].includes(id)), open.join());
  await page.click('[data-action="fill-start"] >> nth=-1');
  for (const id of open) { assert.equal(await page.getAttribute('.fill-step', 'data-step'), id); await page.click('[data-action="fill-later"]'); }
  assert.equal(await page.locator('.fill-card').count(), 0, 'tudo adiado: o convite some');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cores por assunto acompanham o tema e a escolha vale na hora', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  const tone = () => page.locator('.area-tile[data-id="casa"] .area-ring').evaluate((el) => getComputedStyle(el).color);
  const seen = [];
  for (const [themeId, tones] of [['obsidian', 'suaves'], ['ember', 'suaves'], ['obsidian', 'vivas'], ['ember', 'vivas']]) {
    await page.evaluate(async ([id, t]) => {
      const { state } = await import('./js/state.js');
      Object.assign(state.ui, { themeMode: 'manual', themeId: id, tones: t });
      (await import('./js/services/themes.js')).applyThemePreferences();
    }, [themeId, tones]);
    seen.push(await tone());
  }
  assert.notEqual(seen[0], seen[1], 'suaves mudam com o tema');
  assert.equal(seen[2], seen[3], 'vivas são fixas');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('rotina pronta em um toque com desfazer; curso com capa', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const { page, errors } = await openApp(ctx, server.url);
  const n = await st(page, (s) => s.routines.length);
  await page.click('#routine-dock [data-action="routine-screen-open"]');
  await page.click('[data-action="routine-toggle-edit"]');
  await page.click('[data-action="routine-models"]'); await page.click('[data-action="routine-model"] >> nth=0');
  assert.ok((await page.textContent('.rt-active-name')).includes('Manhã leve'));
  await page.click('.toast-undo-btn');
  assert.equal(await st(page, (s) => s.routines.length), n);

  await go(page, '03');
  await page.click('[data-action="studies-sub"][data-sub="cursos"]'); await page.click('[data-action="course-add"]');
  await page.fill('#fcrs-n', 'Piano'); await page.click('[data-cvp-style="folder"]'); await page.click('[data-cvp-bg="rose"]');
  assert.ok((await page.textContent('#cvp-prev')).includes('Piano'));
  await page.click('#fcrs-save');
  assert.deepEqual(await st(page, (s) => { const c = s.courses.at(-1); return [c.name, c.coverStyle, c.coverBg]; }), ['Piano', 'folder', 'rose']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('preencher: "99.90" não vira 9990, dia 40 vira 31, plano e frase trocados têm desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const { page, errors } = await openApp(ctx, server.url);
  const one = async (id) => { await page.click('.fill-card-main'); await page.click(`[data-action="fill-one"][data-id="${id}"]`); };
  const save = () => page.click('[data-action="fill-save"]');
  await one('contas'); await page.click('.fill-chip:has-text("Luz")');
  await page.fill('[aria-label="Valor de Luz"]', '99.90'); await page.fill('[aria-label="Dia de Luz"]', '40'); await save();
  assert.deepEqual(await st(page, (s) => { const b = s.subs.at(-1); return [b.name, b.price, b.day]; }), ['Luz', 99.9, 31]);
  await one('dinheiro'); await page.fill('#fl-a', 'R$ 1.200,50'); await save();
  assert.equal(await st(page, (s) => s.vida.money.budget), 1200.5);
  await one('rotinas'); await save();
  assert.ok(await page.locator('.fill-step').isVisible(), 'sem escolha não conta como respondida');
  await page.click('[data-action="fill-later"]');
  const week = () => st(page, (s) => JSON.stringify(s.workout.weekSchedule));
  const phrase = () => st(page, (s) => s.vida.selfKnowledge.find((x) => x.kind === 'mantra').content);
  const [w, f] = [await week(), await phrase()];
  await one('treino'); await page.click('.fill-chip >> nth=1'); await save();
  assert.notEqual(await week(), w);
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await week(), w);
  await one('frase'); await page.fill('#fl-a', 'Minha'); await save();
  assert.equal(await phrase(), 'Minha');
  await page.locator('.toast-undo-btn').last().click();
  assert.equal(await phrase(), f);
  await one('habitos'); await page.click('[data-action="fill-none"]');
  assert.ok(await st(page, (s) => s.ui.hiddenMods.includes('bemestar')));
  await page.locator('.toast-undo-btn').last().click();
  assert.ok(!(await st(page, (s) => s.ui.hiddenMods.includes('bemestar'))), 'esconder por engano tem volta');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('tela inicial: contagem na hora, área estável, feitos de projeto, outros dias, muita coisa e nada', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const { page, errors } = await openApp(ctx, server.url);
  const seed = (fn) => page.evaluate(async (code) => {
    const { state } = await import('./js/state.js');
    const { todayISO, todayDayPT } = await import('./js/utils.js');
    new Function('s', 'today', 'day', `(${code})(s, today, day)`)(state, todayISO(), todayDayPT());
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  }, fn.toString());
  const area = () => page.getAttribute('.area-body', 'data-area');
  const count = (id) => page.textContent(`.area-tile[data-id="${id}"] .area-count`);
  const pick = (id) => page.click(`[data-action="home-area"][data-id="${id}"]`);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const long = 'Nome muito comprido '.repeat(8);

  await seed((s, today, day) => {
    const task = (id, extra) => ({ id, title: id, done: false, syncType: '', preTasks: [], subTasks: [], ...extra });
    const other = day === 'Seg' ? 'Ter' : 'Seg';
    s.routines = [
      { id: 'r0', name: 'Vazia hoje', reminderTime: '00:01', completedDate: null, tasks: [task('x', { days: [other] })] },
      { id: 'r1', name: 'Nome muito comprido '.repeat(8), reminderTime: '23:59', completedDate: null, tasks: [task('a', { essential: true }), task('b'), task('c')] }
    ];
    s.standaloneTasks = [
      ...Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, title: `Tarefa ${i} ${'comprida '.repeat(12)}`, recurrence: 'once', done: false })),
      { id: 'fut', title: 'Outro dia', recurrence: 'weekdays', days: [other], done: false }, { id: 'old', title: 'Passou', recurrence: 'today', onlyDate: '2020-01-02', done: false }
    ];
    s.projects = [{ id: 'p', name: 'P', status: 'Ativo', tracked: true, milestones: [{ id: 'm', title: 'E', tasks: [{ id: 'k1', text: 'Passo um', done: false }, { id: 'k2', text: 'Passo dois', done: false }] }] }];
    Object.assign(s.ui, { activeRoutineId: 'r1', hojeRoutineExpanded: true, homeArea: 'lazer', homeAreaDate: '2020-01-01' });
  });
  assert.equal(await area(), 'corpo', 'a escolha de ontem não vale hoje');
  await page.click('#routine-dock [data-action="routine-screen-open"]');
  assert.ok((await page.locator('.rt-active-name').textContent()).includes(long.trim().slice(0, 30)), 'rotina ativa visível sem quebrar largura');
  await page.click('.rt-step-clean[data-tid="a"]');
  assert.match(await page.textContent('.rt-active-head'), /1\/3/, 'contagem da rotina acompanha o passo');
  await page.click('[data-action="toggle-low-battery"]');
  assert.match(await page.textContent('.rt-active-head'), /1\/1/);
  await page.click('[data-action="toggle-low-battery"]');
  assert.ok(await fits());
  await page.click('[data-action="routine-screen-close"]');

  await pick('tarefas');
  assert.equal(await count('tarefas'), '0/40');
  assert.ok(await page.locator('#hoje-tasks-card [data-action="tasks-more"]').textContent().then((t) => t.includes('36')));
  await page.click('#hoje-tasks-card [data-action="tasks-more"]');
  await page.locator('[data-action="standalone-task-toggle"][data-id="t0"].swipe-surface').click();
  assert.equal(await count('tarefas'), '1/40');
  await page.click('[data-action="tasks-toggle-completed"]');
  await page.locator('[data-action="standalone-task-toggle"][data-id="t0"].swipe-surface').click();
  assert.equal(await count('tarefas'), '0/40');
  await page.click('#hoje-other-tasks summary');
  assert.equal(await page.locator('#hoje-other-tasks .diet-pick-row').count(), 2);
  await page.click('#hoje-other-tasks [data-id="fut"]');
  assert.equal(await page.inputValue('#fst-title'), 'Outro dia');
  await page.click('[data-action="close-modal"] >> nth=0');
  assert.ok(await fits());

  await pick('foco');
  await page.locator('[data-action="ptask-toggle"][data-tid="k1"].swipe-surface').click();
  await page.locator('.swipe-surface[data-tid="k2"]').waitFor();
  await page.locator('.is-done [data-tid="k1"].swipe-surface, .is-done.swipe-surface[data-tid="k1"]').first().click();
  assert.equal(await st(page, (s) => s.projects[0].milestones[0].tasks[0].done), false, 'reabre pelo olhinho');

  // Área automática: marcar o mais urgente não troca de área enquanto sobra algo nela.
  await seed((s) => { s.routines = []; s.standaloneTasks = [{ id: 'q', title: 'q', recurrence: 'once' }]; s.ui.homeAreaDate = ''; s.healthGroups = [{ id: 'g', name: 'G', items: [{ id: 'm1', name: 'Um', timeHint: '00:00', taken: false }, { id: 'm2', name: 'Dois', timeHint: '', taken: false }] }]; });
  assert.equal(await area(), 'corpo');
  await page.locator('#hoje-tasks-card .swipe-surface[data-action="med-toggle"][data-id="m1"]').click();
  assert.equal(await area(), 'corpo');

  await seed((s) => { s.ui.hiddenMods = ['bemestar']; });
  await pick('habitos');
  assert.equal(await page.locator('.area-body .habit-chip').count(), 0, 'seção escondida não mostra hábitos');

  await seed((s) => {
    ['routines', 'standaloneTasks', 'healthGroups', 'radar', 'hobbies', 'projects', 'courses', 'subs', 'extraStudies'].forEach((k) => { s[k] = []; });
    Object.assign(s, { mods: {} }); s.vida.habits = []; s.diet.meals = [];
  });
  for (const id of ['habitos', 'tarefas', 'corpo', 'foco', 'casa', 'lazer']) {
    await pick(id); assert.equal(await area(), id); assert.ok(await fits(), id);
  }
  const sum = await page.evaluate(async () => {
    const items = (await import('./js/services/dayPlan.js')).dayItems();
    return [items.length, Object.values((await import('./js/services/areas.js')).areaStats(items)).reduce((n, x) => n + x.total, 0)];
  });
  assert.equal(sum[0], sum[1]);
  assert.deepEqual(errors, []);
  await ctx.close();
});
