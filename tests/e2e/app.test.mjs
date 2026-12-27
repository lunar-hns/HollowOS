import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp, waitForApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => {
  server = await startServer();
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const stateMod = './js/state.js';

test('abre sem erros, com fontes locais', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  const fonts = await page.evaluate(() => Promise.all(['Space Grotesk', 'Unbounded', 'IBM Plex Mono']
    .map(async (f) => (await document.fonts.load(`500 16px "${f}"`)).length > 0)));
  const external = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('fonts.g')));
  assert.deepEqual(errors, []);
  assert.deepEqual(fonts, [true, true, true]);
  assert.deepEqual(external, []);
  await ctx.close();
});

test('todas as abas e sub-abas renderizam sem erro', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 900 } });
  const { page, errors } = await openApp(ctx, server.url);
  const visited = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    const main = document.getElementById('app-main');
    const seen = [];
    for (const tab of ['01', '02', '03', '04', '05', '06', '07', '08']) {
      S.state.activeTab = tab;
      app.render();
      if (main.innerHTML.trim().length < 50) throw new Error(`aba ${tab} vazia`);
      seen.push(tab);
      // Explora em largura os botões de sub-aba (a navegação muda depois de cada clique).
      const keyOf = (b) => `${b.dataset.action}|${b.dataset.sub || b.dataset.tab || ''}|${b.dataset.mod || ''}`;
      const done = new Set();
      for (let guard = 0; guard < 60; guard++) {
        const next = [...main.querySelectorAll('[data-action$="-sub"], [data-action="goto-tab-sub"]')].find((b) => !done.has(keyOf(b)));
        if (!next) break;
        const key = keyOf(next);
        done.add(key);
        next.click();
        await new Promise((r) => setTimeout(r, 30));
        if (S.state.activeTab !== tab) { S.state.activeTab = tab; app.render(); continue; }
        if (main.innerHTML.trim().length < 50) throw new Error(`aba ${tab} / ${key} vazia`);
        seen.push(`${tab}:${key.split('|')[1]}`);
      }
    }
    return seen;
  });
  assert.ok(visited.length >= 15, `visitou só ${visited.length} telas: ${visited.join(' ')}`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('imagens grandes vão para o IndexedDB e voltam ao recarregar', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  const big = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 900;
    const g = c.getContext('2d');
    for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${i % 360},70%,50%)`; g.fillRect(Math.random() * 900, Math.random() * 900, 20, 20); }
    return c.toDataURL('image/jpeg', 0.9);
  });
  await page.evaluate(async ([mod, img]) => {
    const S = await import(mod);
    S.state.ui.wallpaper.imageUrl = img; S.state.ui.wallpaper.mode = 'image'; S.state.profile.avatarUrl = img;
    S.saveState({ immediate: true });
  }, [stateMod, big]);
  await page.waitForTimeout(800);
  const raw = await page.evaluate(() => localStorage.getItem('hollowos_v30_state'));
  assert.ok(!raw.includes('data:image/'), 'localStorage sem a imagem');
  assert.equal(raw.split('hmedia:').length - 1, 2, 'duas referências');

  await page.reload();
  await waitForApp(page);
  const [restored, tsBefore, tsAfter] = await page.evaluate(async (mod) => {
    const S = await import(mod);
    await S.whenMediaReady();
    const before = S.state.dataUpdatedAt;
    S.saveState({ immediate: true });
    return [S.state.ui.wallpaper.imageUrl, before, S.state.dataUpdatedAt];
  }, stateMod);
  assert.equal(restored, big, 'imagem restaurada');
  assert.equal(tsAfter, tsBefore, 'restaurar imagens não conta como edição');
  const bg = await page.evaluate(() => getComputedStyle(document.getElementById('bg-wallpaper-img')).backgroundImage);
  assert.ok(bg.includes('data:image'), 'wallpaper reaplicado');

  const exported = await page.evaluate(async (mod) => {
    const S = await import(mod); S.state.geminiApiKey = 'AIzaTEST';
    const p = S.buildExportPayload(); return [p.ui.wallpaper.imageUrl.slice(0, 10), 'geminiApiKey' in p];
  }, stateMod);
  assert.deepEqual(exported, ['data:image', false], 'exportação com a imagem real e sem a chave');

  await page.evaluate(async (mod) => { const S = await import(mod); S.state.ui.wallpaper.imageUrl = ''; S.saveState({ immediate: true }); }, stateMod);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(async (mod) => (await import(mod)).pruneUnusedMedia([]), stateMod), 0, 'ainda usada pelo avatar');
  await page.evaluate(async (mod) => { const S = await import(mod); S.state.profile.avatarUrl = ''; S.saveState({ immediate: true }); }, stateMod);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(async (mod) => (await import(mod)).pruneUnusedMedia([]), stateMod), 1, 'sem uso: removida');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('referência de imagem nunca é perdida, mesmo sem a imagem no IndexedDB', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async (mod) => (await import(mod)).saveState({ immediate: true }), stateMod);
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('hollowos_v30_state'));
    raw.profile.avatarUrl = 'hmedia:m_inexistente';
    localStorage.setItem('hollowos_v30_state', JSON.stringify(raw));
  });
  await page.reload();
  await waitForApp(page);
  const [inMemory, stored] = await page.evaluate(async (mod) => {
    const S = await import(mod);
    await S.whenMediaReady();
    S.state.inbox.push({ id: 'x', text: 'edição qualquer', tag: 'x' });
    S.saveState({ immediate: true });
    return [S.state.profile.avatarUrl, JSON.parse(localStorage.getItem('hollowos_v30_state')).profile.avatarUrl];
  }, stateMod);
  assert.equal(inMemory, '', 'na memória fica vazio (nada tenta carregar hmedia: como URL)');
  assert.equal(stored, 'hmedia:m_inexistente', 'no armazenamento a referência continua');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('vira o dia com o app aberto (ao voltar para o app)', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(async (mod) => {
    const S = await import(mod);
    S.state.lastDate = '2000-01-01';
    S.state.routines.forEach((r) => r.tasks.forEach((t) => { t.done = true; }));
    document.dispatchEvent(new Event('visibilitychange'));
  }, stateMod);
  const [lastDate, cleared] = await page.evaluate(async (mod) => {
    const S = await import(mod);
    return [S.state.lastDate, S.state.routines.every((r) => r.tasks.every((t) => !t.done))];
  }, stateMod);
  assert.notEqual(lastDate, '2000-01-01');
  assert.equal(cleared, true);
  await ctx.close();
});

test('Configurações: cópias de segurança, registro de erros e músicas offline', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  const openTab = (tab) => page.evaluate(async (t) => {
    const S = await import('./js/state.js'); S.state.ui.settingsTab = t;
    (await import('./js/services/settings.js')).openSettingsModal();
  }, tab);

  await page.evaluate(async () => {
    const L = await import('./js/services/localBackup.js');
    await L.saveSnapshot('manual', JSON.stringify({ version: '6.0', inbox: [] }));
  });
  await openTab('sync');
  await page.waitForSelector('[data-action="snapshot-restore"]', { timeout: 5000 });

  await page.evaluate(async () => (await import('./js/services/logger.js')).logError('teste.js:1', new Error('erro de teste')));
  await openTab('sobre');
  assert.ok((await page.textContent('#modal-box')).includes('Registro de erros (1)'));

  await openTab('som');
  await page.waitForFunction(() => (document.getElementById('music-offline-status')?.textContent || '').includes(' de '));
  await page.click('[data-action="music-offline-download"]');
  await page.waitForFunction(() => (document.getElementById('music-offline-status')?.textContent || '').startsWith('Músicas no aparelho: 12 de 12'), null, { timeout: 60000 });
  await ctx.close();
});

test('digitar no meio da busca mantém foco e cursor', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.activeTab = '02'; S.state.subTabs.diet = 'cardapio'; S.state.ui.dietSource = 'catalog'; S.state.ui.dietQuery = '';
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    app.render();
  });
  await page.click('#diet-search');
  await page.keyboard.type('arroz');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('X');
  await page.waitForTimeout(300); // busca redesenha a lista após 120 ms
  const focus = await page.evaluate(() => [document.activeElement?.id, document.activeElement?.value, document.activeElement?.selectionStart]);
  assert.deepEqual(focus, ['diet-search', 'arXroz', 3]);
  await ctx.close();
});

test('primeira visita: service worker assume sem recarregar a página', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(() => { window.__semReload = true; });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => window.__semReload === true), true, 'a página foi recarregada');
  await ctx.close();
});

test('texto digitado sobrevive a um render em segundo plano', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.activeTab = '02'; S.state.subTabs.diet = 'cardapio'; S.state.ui.dietSource = 'catalog'; S.state.ui.dietQuery = '';
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });
  // Digita sem disparar o handler de input (como num campo sem data-action) e redesenha.
  const value = await page.evaluate(async () => {
    const el = document.getElementById('diet-search');
    el.value = 'texto não salvo';
    el.blur();
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
    return document.getElementById('diet-search').value;
  });
  assert.equal(value, 'texto não salvo');
  await ctx.close();
});

test('modais da Rotina abrem sem erro (sono, refeições, tarefa avulsa, rotina)', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  const titles = await page.evaluate(async () => {
    const { handleRotinaClick } = await import('./js/modules/rotina.js');
    const { closeModal } = await import('./js/ui.js');
    const S = await import('./js/state.js');
    const out = [];
    const fake = (dataset = {}) => ({ dataset, closest: () => null, getAttribute: () => null });
    for (const [act, ds] of [['sleep-log-open'], ['hoje-meals-modal'], ['standalone-task-add'], ['routine-add'], ['routine-edit', { id: S.state.routines[0]?.id }]]) {
      handleRotinaClick(act, fake(ds), () => {});
      out.push(document.getElementById('modal-backdrop').classList.contains('hidden') ? `${act}: não abriu` : document.querySelector('.modal-title')?.textContent);
      closeModal();
    }
    return out;
  });
  assert.equal(titles.filter((t) => !t || t.includes('não abriu')).length, 0, titles.join(' | '));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('abre offline pelo service worker', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  await ctx.setOffline(true);
  await page.reload();
  await waitForApp(page);
  await ctx.setOffline(false);
  await ctx.close();
});

test('dados corrompidos: guarda cópia, avisa e volta a salvar', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(() => localStorage.setItem('hollowos_v30_state', '{"inbox":[{"quebrado"'));
  await page.reload();
  await page.waitForFunction(() => document.getElementById('modal-box')?.textContent.includes('corrompidos'), null, { timeout: 10000 });
  await page.waitForTimeout(800);
  const reasons = await page.evaluate(async () => (await (await import('./js/services/localBackup.js')).listSnapshots()).map((s) => s.reason));
  assert.ok(reasons.includes('corrupt-startup'));
  await page.evaluate(async () => (await import('./js/state.js')).saveState({ immediate: true }));
  const raw = await page.evaluate(() => localStorage.getItem('hollowos_v30_state'));
  assert.ok(!raw.includes('quebrado'), 'voltou a salvar normalmente');
  await ctx.close();
});

test('instalação nova: abre limpa, com o convite para preencher, e todas as abas funcionam', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url, { examples: false });
  const text = await page.locator('#app-main').innerText();
  assert.match(text, /Preencher aos poucos/);
  assert.doesNotMatch(text, /Remédio diário|atrasad|Plataforma de Cursos|CNH/);
  assert.equal(await page.evaluate(async () => (await import('./js/services/dayPlan.js')).dayItems().some((i) => /med|maint|workout|study|hobby/.test(i.kind || ''))), false);
  for (const tab of ['02', '03', '04', '05', '06', '07', '08']) {
    await page.evaluate(async (t) => { const S = await import('./js/state.js'); S.state.activeTab = t; (await import(document.querySelector('script[type=module]').getAttribute('src'))).render(); }, tab);
    assert.ok(!(await page.locator('#app-main').innerText()).includes('não deu para ler'), `aba ${tab}`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('fechar sem querer (tocar fora, arrastar) devolve o que estava escrito; Cancelar não pergunta', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 }, hasTouch: true, isMobile: true });
  const { page, errors } = await openApp(ctx, server.url);
  const closed = () => page.locator('#modal-backdrop').evaluate((el) => el.classList.contains('hidden'));
  const open = async () => {
    await page.click('#app-fab');
    await page.click('[data-fab-item][data-action="standalone-task-add"]');
    await page.waitForTimeout(350);
  };
  const back = page.locator('.toast-undo-btn', { hasText: 'Voltar a escrever' });

  await open();
  await page.mouse.click(190, 20);
  assert.equal(await closed(), true);
  assert.equal(await back.count(), 0, 'nada escrito: fecha quieto');

  await open();
  const field = page.locator('#modal-body input[type="text"], #modal-body input:not([type]), #modal-body textarea').first();
  await field.fill('Ligar para a Bia');
  // arrasta pela alça
  const box = await page.locator('.sheet-handle').boundingBox();
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === null ? [] : [{ x: box.x + 10, y }] });
  await touch('touchStart', box.y); for (const d of [40, 90, 160]) await touch('touchMove', box.y + d);
  await touch('touchEnd', null);
  await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#modal-box').isVisible(), false, 'a folha sai da tela');
  await back.click();
  assert.equal(await closed(), false);
  assert.equal(await field.inputValue(), 'Ligar para a Bia');
  await page.click('.modal-foot .btn-primary');
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.standaloneTasks.some((t) => t.title === 'Ligar para a Bia')), true, 'a janela devolvida ainda salva');

  await open();
  await field.fill('outra');
  await page.click('[data-action="close-modal"] >> nth=0');
  assert.equal(await back.count(), 0, 'fechar pelo X é de propósito');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Voltar do sistema: fecha a janela, volta à Hoje, avisa e sai no segundo toque', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page } = await openApp(ctx, server.url);
  const tab = () => page.evaluate(async () => (await import('./js/state.js')).state.activeTab);
  // Botão +: um redesenho em segundo plano não fecha o menu; o Voltar fecha.
  const menuOpen = () => page.locator('#fab-menu').evaluate((el) => !el.classList.contains('hidden'));
  await page.click('#app-fab');
  await page.evaluate(async () => (await import(document.querySelector('script[type=module]').getAttribute('src'))).render());
  assert.equal(await menuOpen(), true);
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => document.getElementById('fab-menu').classList.contains('hidden'));
  await page.click('.mob-tab[data-group="vida"]');
  await page.click('#top-actions-bar [data-action="open-drive-modal"]');
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => document.getElementById('modal-backdrop').classList.contains('hidden'));
  assert.equal(await tab(), '07');
  await page.evaluate(() => history.back());
  await page.waitForFunction(async () => (await import('./js/state.js')).state.activeTab === '01');
  await page.evaluate(() => history.back());
  await page.waitForSelector('.toast:has-text("Voltar de novo")');
  assert.equal(await page.evaluate(() => history.state?.hollowBackGuard || false), false, 'o próximo Voltar sai');
  // No APK quem chama é a MainActivity: avisa no primeiro toque e solta no segundo.
  assert.deepEqual(await page.evaluate(() => [window.hollowBack(), window.hollowBack()]), [true, false]);
  await page.waitForFunction(() => history.state?.hollowBackGuard === true, null, { timeout: 4000 });
  await ctx.close();
});
