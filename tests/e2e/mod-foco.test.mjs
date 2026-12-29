import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

async function open() {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  /** Ajusta o estado (texto de função que recebe `s`) e desenha a aba. */
  const go = (tab, fn = () => {}) => page.evaluate(async ([t, src]) => {
    const S = await import('./js/state.js');
    S.state.ui.onboardingSeen = true;
    S.state.activeTab = t;
    new Function('s', `return (${src})(s)`)(S.state);
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  }, [tab, fn.toString()]);
  const st = (fn) => page.evaluate(async (src) => new Function('s', `return (${src})(s)`)((await import('./js/state.js')).state), fn.toString());
  const undo = () => page.locator('.toast-undo-btn').last().click();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  return { ctx, page, errors, go, st, undo, fits };
}

test('projetos: próximo passo na tela, marcar, desfazer, somar passo e concluir', async () => {
  const { ctx, page, errors, go, st, undo, fits } = await open();
  await go('06', (s) => {
    s.subTabs.projects = 'hoje';
    s.inbox = [];
    s.projects = [{ id: 'p', name: 'Projeto de nome muito comprido que não cabe em uma linha só', status: 'Ativo', budget: [], milestones: [
      { id: 'm1', title: 'Um', tasks: [{ id: 'a', text: 'Ligar', done: true }] },
      { id: 'm2', title: 'Dois', tasks: [{ id: 'b', text: 'Comprar <b>tinta</b>', done: false }] }] }];
  });
  assert.match(await page.textContent('.foco-next'), /1 de 2[\s\S]*Comprar <b>tinta<\/b>/);
  assert.equal(await fits(), true);
  await page.click('[data-action="prj-step-done"]');
  assert.equal(await st((s) => s.projects[0].milestones[1].tasks[0].done), true);
  await undo();
  assert.equal(await st((s) => s.projects[0].milestones[1].tasks[0].done), false);
  await page.click('[data-action="prj-step-done"]');
  await page.fill('#prj-first-p', 'Pintar'); await page.press('#prj-first-p', 'Enter');
  assert.deepEqual(await st((s) => s.projects[0].milestones.map((m) => m.tasks.map((t) => t.text))), [['Ligar'], ['Comprar <b>tinta</b>', 'Pintar']], 'entra na etapa atual');
  assert.match(await page.textContent('.foco-step'), /Pintar/);
  await page.click('[data-action="prj-step-done"]');
  await page.click('[data-action="prj-finish"]');
  assert.equal(await st((s) => s.projects[0].status), 'Concluído');
  await undo();
  assert.equal(await st((s) => s.projects[0].status), 'Ativo');

  await page.fill('#inbox-quick-txt', 'Comprar pilha'); await page.press('#inbox-quick-txt', 'Enter');
  assert.deepEqual([await st((s) => s.inbox.length), await page.inputValue('#inbox-quick-txt')], [1, ''], 'o campo esvazia');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('projetos: criar com primeiro passo; apagar etapa e projeto tem desfazer', async () => {
  const { ctx, page, errors, go, st, undo, fits } = await open();
  await go('06', (s) => { s.projects = []; });
  await page.click('[data-action="prj-add"]');
  await page.fill('#pcfg-name', 'Reforma'); await page.fill('#pcfg-first', 'Medir a parede');
  await page.click('#pcfg-look summary'); await page.click('[data-action="pcfg-style"][data-style="folder"]');
  assert.equal(await page.inputValue('#pcfg-first'), 'Medir a parede', 'mexer na capa não apaga o que foi escrito');
  await page.locator('[data-action="prj-config-save"]').first().click();
  assert.equal(await st((s) => s.projects[0].milestones[0].tasks[0].text), 'Medir a parede');
  await page.fill('#prj-quick-step', 'Comprar tinta'); await page.press('#prj-quick-step', 'Enter');
  assert.equal(await st((s) => s.projects[0].milestones[0].tasks.length), 2);
  assert.equal(await fits(), true);
  await page.click('[data-action="prj-toggle-edit"]'); await page.click('[data-action="ms-del"]');
  assert.equal(await st((s) => s.projects[0].milestones.length), 0);
  await undo();
  assert.equal(await st((s) => s.projects[0].milestones[0].tasks.length), 2);
  await page.click('[data-action="prj-config-open"]'); await page.click('[data-action="prj-del-current"]');
  assert.equal(await st((s) => s.projects.length), 0);
  await undo();
  assert.equal(await st((s) => s.projects[0].name), 'Reforma');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('pomodoro: continua contando depois de fechar o app e lembra o tempo escolhido', async () => {
  const { ctx, page, errors, go, st } = await open();
  await go('03', (s) => { s.subTabs.studies = 'hoje'; });
  await page.click('[data-action="pomo-config"]'); await page.click('[data-pomo-pick="deep"]');
  await page.click('[data-action="pomo-toggle"]');
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#app-main')?.children.length);
  await go('03', (s) => { s.subTabs.studies = 'hoje'; });
  assert.match(await page.textContent('#pomo-time'), /^49:/);
  assert.match(await page.textContent('.pomo-main-btn'), /Pausar/);
  await page.click('[data-action="pomo-skip"]');
  assert.match(await page.textContent('#pomo-time'), /^05:00/);
  await page.click('[data-action="pomo-skip"]');
  assert.match(await page.textContent('#pomo-time'), /^50:00/, 'volta para o foco de 50');
  assert.equal(await st((s) => s.studyPlan.pomoRun), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('curso: apagar tem desfazer e devolve as leituras; cartão só com a frente não se perde', async () => {
  const { ctx, page, errors, go, st, undo, fits } = await open();
  await go('03', (s) => {
    s.courses = [{ id: 'c', name: 'Curso de nome bem comprido mesmo para testar', subjects: [{ id: 's', name: 'Gramática', totalLessons: 4, completedLessons: 1 }] }];
    s.mods.estudos = { ...s.mods.estudos, topics: [{ id: 't', sid: 's', title: 'Crase' }], cards: [] };
    s.subTabs.studies = 'cursos'; s.ui.activeCourseId = 'c';
  });
  assert.match(await page.textContent('.foco-course'), /1 de 4 aulas[\s\S]*Gramática, aula 2/);
  assert.equal(await fits(), true);
  await page.click('[data-action="course-edit"]'); await page.click('#fcrs-del');
  assert.deepEqual(await st((s) => [s.courses.length, s.mods.estudos.topics.length]), [0, 0]);
  await undo();
  assert.deepEqual(await st((s) => [s.courses.length, s.mods.estudos.topics.length]), [1, 1]);

  await go('03', (s) => { s.subTabs.studies = 'hoje'; });
  await page.locator('.est-block', { hasText: 'Cartões' }).locator('summary').first().click();
  await page.click('[data-action="estudos-card-add"]');
  await page.fill('#fc-f', 'Só a pergunta');
  await page.click('.modal-head [data-action="close-modal"]');
  assert.deepEqual(await st((s) => s.mods.estudos.cards.map((c) => [c.front, c.back])), [['Só a pergunta', '']]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('cadernos: escrever sem perder texto, achar em todos e só ler não muda a data', async () => {
  const { ctx, page, errors, go, st, undo, fits } = await open();
  await go('05', (s) => {
    s.diaryBooks = [{ id: 'b1', name: 'Diário' }, { id: 'b2', name: 'Ideias' }];
    s.diary = [{ id: 'a', book: 'b2', title: 'Receita da avó', contentHtml: '<p>Pão de queijo</p><p>Assar bem</p>', date: '2025-01-05', updatedAt: '2025-01-05', attachments: [], tags: [], links: [{ id: 'l', url: 'https://exemplo.com', label: 'Vídeo' }] }];
  });
  await page.fill('#diary-find', 'assar pao');
  assert.match(await page.textContent('#diary-shelf-out'), /1 página[\s\S]*Receita da avó[\s\S]*Ideias/);
  assert.equal(await fits(), true);
  await page.click('.swipe-surface[data-action="diary-open-page"]');
  await page.click('[data-action="doc-link-del"]'); await undo();
  assert.equal(await st((s) => s.diary[0].links.length), 1);
  await page.click('[data-action="doc-back"]');
  assert.equal(await st((s) => s.diary[0].updatedAt), '2025-01-05');
  assert.equal(await page.inputValue('#diary-find'), 'assar pao', 'volta para a busca');

  await page.click('.panel [data-action="diary-new-page"]');
  await page.waitForFunction(() => document.activeElement?.id === 'doc-body');
  await page.keyboard.type('Primeira linha'); await page.keyboard.press('Enter'); await page.keyboard.type('segunda');
  await page.locator('.hub-back-btn').click();
  assert.deepEqual(await st((s) => [s.diary[0].title, s.diary[0].content]), ['Primeira linha', 'Primeira linha segunda'], 'trocar de aba na hora não perde texto');

  await go('05', (s) => { s.ui.openDiaryBookId = 'b2'; s.ui.diaryView = 'book'; });
  await page.click('[data-action="diary-book-edit-page"]'); await page.click('[data-action="diary-book-delete-current"]');
  assert.deepEqual(await st((s) => [s.diaryBooks.length, s.diary.find((e) => e.id === 'a').book]), [1, 'b1']);
  await undo();
  assert.deepEqual(await st((s) => [s.diaryBooks.length, s.diary.find((e) => e.id === 'a').book]), [2, 'b2']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('caixa: organizar em sequência leva cada ideia para um lugar, sem perder nenhuma', async () => {
  const { ctx, page, errors, go, st, undo } = await open();
  await go('06', (s) => {
    s.subTabs.projects = 'inbox'; s.inbox = []; s.ideaBank = [];
    s.projects = [{ id: 'p', name: 'Reforma', status: 'Ativo', budget: [], milestones: [] }];
  });
  await page.click('#inbox-quick-txt');
  for (const t of ['Um', 'Dois', 'Três <b>x</b>']) { await page.keyboard.type(t); await page.keyboard.press('Enter'); await page.waitForTimeout(60); }
  assert.equal(await st((s) => s.inbox.length), 3, 'o campo continua pronto para a próxima');
  await page.click('[data-action="inbox-sort-all"]');
  for (const v of ['prj:p', 'idea', 'tag:Casa']) await page.click(`[data-picker-val="${v}"]`);
  assert.deepEqual(await st((s) => [s.inbox.map((i) => [i.text, i.tag]), s.ideaBank.map((i) => i.title), s.projects[0].milestones[0].tasks.map((t) => t.text)]), [[['Um', 'Casa']], ['Dois'], ['Três <b>x</b>']]);
  await page.click('[data-action="inbox-sort"]'); await page.click('[data-picker-val="prj:p"]');
  assert.equal(await st((s) => s.inbox.length), 0);
  await undo();
  assert.deepEqual(await st((s) => [s.inbox.length, s.projects[0].milestones[0].tasks.length]), [1, 1]);
  await page.click('[data-action="inbox-toggle"].swipe-surface'); await page.click('[data-action="inbox-clear"]');
  assert.equal(await st((s) => s.inbox.length), 0);
  await undo();
  assert.equal(await st((s) => s.inbox.length), 1, 'limpar tem desfazer');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('projeto: concluir e reabrir de dentro dele; etapa vazia recebe tarefa direto', async () => {
  const { ctx, page, errors, go, st } = await open();
  await go('06', (s) => {
    s.subTabs.projects = 'ativos'; s.ui.activeProjectId = 'p';
    s.projects = [{ id: 'p', name: 'CNH', status: 'Ativo', deadline: '2020-01-01', budget: [], milestones: [{ id: 'm1', title: 'A', tasks: [{ id: 'a', text: 'Ligar', done: false }] }, { id: 'm2', title: 'B', tasks: [] }] }];
  });
  assert.match(await page.textContent('.macro-header'), /prazo foi 01\/01/);
  await page.fill('#prj-quick-m2', 'Exame'); await page.press('#prj-quick-m2', 'Enter');
  assert.equal(await st((s) => s.projects[0].milestones[1].tasks[0].text), 'Exame');
  await page.evaluate(async () => { (await import('./js/state.js')).state.projects[0].milestones[1].tasks[0].done = true; });
  await page.click('[data-action="ptask-toggle"].swipe-surface');
  await page.click('[data-action="prj-finish"]');
  assert.match(await page.textContent('.macro-header'), /Projeto concluído/);
  await page.click('[data-action="prj-reopen"]');
  assert.equal(await st((s) => s.projects[0].status), 'Ativo');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('caderno: voltar antes de a foto terminar não perde a página; a busca acha pelo mês e mostra o trecho', async () => {
  const { ctx, page, errors, go, st } = await open();
  await go('05', (s) => { s.diary = []; s.ui.diaryView = 'shelf'; });
  await page.click('[data-action="diary-new-page"]');
  await page.evaluate(() => {
    const real = window.fetch;
    window.fetch = async (...a) => { if (String(a[0]).startsWith('data:')) await new Promise((r) => { setTimeout(r, 400); }); return real(...a); };
  });
  await page.setInputFiles('[data-action="doc-add-photo"]', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await page.click('[data-action="doc-back"]');
  assert.equal(await st((s) => s.diary.length), 1, 'a página não é descartada como vazia');
  for (let i = 0; i < 40 && !(await st((s) => s.diary[0].attachments.length)); i++) await page.waitForTimeout(100);
  assert.equal(await st((s) => s.diary[0].attachments.length), 1);
  await go('05', (s) => {
    s.diary[0].date = '2026-03-05';
    s.diary.push({ id: 'r', book: s.diaryBooks[0].id, title: 'Domingo', content: `${'palavra '.repeat(30)}receita do pão da avó`, tags: [], attachments: [], links: [], date: '2026-04-02' });
  });
  await page.fill('#diary-find', 'foto março');
  assert.equal(await page.locator('#diary-shelf-out [data-action="diary-open-page"]').count(), 1);
  await page.fill('#diary-find', 'pao');
  assert.match(await page.textContent('#diary-shelf-out'), /…[^…]*receita do pão/);
  assert.equal(await st((s) => s.diary.length), 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});
