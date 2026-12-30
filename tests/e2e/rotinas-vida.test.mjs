import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const st = (page, fn) => page.evaluate(`(async () => { const S = (await import('./js/state.js')).state; return (${fn})(S); })()`);

test('Modo Hub Único: sem topbar nem busca, retorno direto para Hoje, Clássico com Vida no meio e personalizador de ícone', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);

  assert.equal(await page.locator('#mobile-nav').isVisible(), false, 'modo Hub oculta barra inferior');
  assert.equal(await page.locator('#app-topbar').isVisible(), false, 'modo Minimalista não exibe menu superior');
  assert.equal(await page.locator('[data-action="vida-search"]').count(), 0, 'barra/botão de pesquisa removida');
  assert.equal(await page.locator('.minimal-home-head .home-greet-wrap').isVisible(), true, 'modo Minimalista mostra saudação do usuário no topo da Home');
  assert.equal(await page.locator('#top-music-btn .music-ico-idle svg').isVisible(), true, 'ícone de música parado mostra nota musical');

  // Abrir Organização -> Dinheiro pela Home e voltar para Hoje
  await page.click('.area-tile[data-sub="organizacao"]');
  await page.click('.scoped-hub-row[data-sub="dinheiro"]');
  assert.equal(await st(page, (s) => `${s.activeTab}/${s.subTabs.vida}`), '07/dinheiro');
  await page.click('#app-main [data-action="vida-sub"][data-sub="organizacao"]');
  await page.click('#app-main [data-action="go-home"]');
  assert.equal(await st(page, (s) => s.activeTab), '01', 'voltar devolve direto para Hoje');

  // Abrir Treino direto pela Home (1 toque) e voltar pela barra contextual ‹ Hoje
  await page.click('.area-tile[data-action="switch-tab"][data-tab="04"]');
  assert.equal(await st(page, (s) => s.activeTab), '04');
  assert.equal(await page.locator('.hub-back-btn').isVisible(), true);
  await page.click('.hub-back-btn');
  assert.equal(await st(page, (s) => s.activeTab), '01');

  // Trocar para Clássico em Configurações › Aparência: exibe topbar, Vida no meio de #mobile-nav e usuário centralizado separado
  await page.click('.minimal-home-head [data-action="open-drive-modal"]');
  await page.click('[data-action="cfg-tab"][data-tab="aparencia"]');
  await page.click('[data-action="ui-nav-mode"][data-mode="tabs"]');
  assert.equal(await page.locator('#app-topbar').isVisible(), true, 'modo Clássico exibe menu superior');
  assert.equal(await page.locator('#mobile-nav').isVisible(), true, 'modo Clássico reexibe #mobile-nav');
  const mobLabels = await page.locator('#mobile-nav .mob-tab-lbl').allTextContents();
  assert.deepEqual(mobLabels, ['Corpo', 'Vida', 'Foco'], 'ícone Vida fica no meio no modo Clássico');
  assert.equal(await page.locator('#top-brand-slot .brand-title').isVisible(), true, 'modo Clássico exibe logo HOLLOWOS no topo');
  assert.equal(await page.locator('.classic-user-bar .home-greet-wrap').isVisible(), true, 'modo Clássico mostra usuário separado e centralizado');
  assert.equal(await page.locator('#orb-hero-card .home-greet-wrap').count(), 0, 'widget Orb fica limpo sem o usuário dentro');

  // Personalizador de ícone do app
  await page.click('[data-action="open-app-icon-modal"]');
  await page.click('[data-action="ui-app-icon-pick"][data-id="violet"]');
  assert.equal(await st(page, (s) => s.ui.appIcon), 'violet', 'personalizador salva ícone escolhido');
  await page.click('#modal-box [data-action="open-drive-modal"]');
  await page.click('[data-action="cfg-tab"][data-tab="aparencia"]');
  await page.click('[data-action="ui-nav-mode"][data-mode="hub"]');
  assert.equal(await page.locator('#mobile-nav').isVisible(), false);
  assert.equal(await page.locator('#app-topbar').isVisible(), false);

  // Ocultar check-ins pela Home e reativar em Aparência
  await page.click('.modal-head [data-action="close-modal"]');
  assert.equal(await page.locator('.checkin-slot').isVisible(), true);
  await page.click('.checkin-slot [data-action="checkins-hide"]');
  assert.equal(await page.locator('.checkin-slot').count(), 0, 'ocultar remove o bloco de check-ins');
  assert.equal(await page.locator('[data-action="checkins-reopen"]').count(), 0, 'ocultar também remove o pill Check-ins do Orb');
  await page.click('.minimal-home-head [data-action="open-drive-modal"]');
  await page.click('[data-action="cfg-tab"][data-tab="aparencia"]');
  await page.click('[data-action="ui-checkins-toggle"]');
  await page.click('.modal-head [data-action="close-modal"]');
  assert.equal(await page.locator('.checkin-slot').isVisible(), true, 'toggle em Aparência restaura os check-ins');

  // Editor interativo de foto (redimensionar/zoom + reposicionar + proporção)
  await page.click('.minimal-home-head [data-action="open-drive-modal"]');
  await page.click('[data-action="cfg-tab"][data-tab="perfil"]');
  await page.evaluate(() => { window.__HOLLOW_FORCE_CROP = true; });
  const png1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR42mP8z8AARAwMDAwAAgQBAU9/L7MAAAAASUVORK5CYII=', 'base64');
  await page.setInputFiles('[data-action="prof-avatar-upload"]', { name: 'foto.png', mimeType: 'image/png', buffer: png1x1 });
  await page.waitForSelector('#img-crop-overlay');
  await page.click('#icr-zin');
  assert.equal(await page.textContent('#icr-zval'), '120%', 'zoom aumenta corretamente no editor de foto');
  await page.click('[data-icr-aspect="1:1"]');
  await page.click('#icr-apply');
  await page.waitForFunction(() => !document.getElementById('img-crop-overlay'));
  assert.ok((await st(page, (s) => s.profile?.avatarUrl || '')).startsWith('data:image/'), 'foto recortada é salva no perfil');
  await page.evaluate(() => { window.__HOLLOW_FORCE_CROP = false; });
  await page.click('.modal-head [data-action="close-modal"]');

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Rotinas Vivas: Resolver o dia, Cozinha por cima sem perder rotina, Minimizar e voltar', async () => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);

  // Semeia pendências reais e uma rotina com Cozinha + Passo comum
  await page.evaluate(async () => {
    const { state, saveState } = await import('./js/state.js');
    const { todayISO } = await import('./js/utils.js');
    const today = todayISO();
    state.standaloneTasks = [{ id: 't_life_1', title: 'Enviar contrato', recurrence: 'today', onlyDate: today, done: false }];
    state.healthGroups = [{ id: 'hg_t', name: 'Remédios', items: [{ id: 'med_life_1', name: 'Vitamina D', timeHint: '00:01', taken: false }] }];
    state.routines = [{
      id: 'rt_cook',
      name: 'Teste Cozinha',
      tasks: [
        { id: 'st_k', title: 'Cozinhar almoço', durationSec: 0, essential: true, done: false, syncType: 'session_kitchen', syncTargetId: '', preTasks: [], subTasks: [] },
        { id: 'st_after', title: 'Lavar louça', durationSec: 60, essential: true, done: false, syncType: '', syncTargetId: '', preTasks: [], subTasks: [] }
      ]
    }];
    saveState();
    (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
  });

  // 1. Resolver o dia pela Tela da Rotina (aberta pelo mini-player fixo no rodapé)
  await page.click('#routine-dock [data-action="routine-screen-open"]');
  await page.click('[data-action="session-start-dayrun"]');
  await page.waitForSelector('#session-overlay:not(.hidden)');
  assert.ok((await page.textContent('.zen-title')).includes('Vitamina D'), 'item mais urgente vem primeiro');
  await page.click('.zen-done-btn');
  assert.equal(await st(page, (s) => s.healthGroups[0].items[0].taken), true, 'concluir na rotina marca o remédio real');

  // 2. Minimizar a rotina, navegar e voltar ao passo exato
  await page.click('[data-action="session-minimize"]');
  assert.equal(await page.locator('#session-overlay').isVisible(), false);
  assert.equal(await page.locator('#session-mini-bar').isVisible(), true);
  await page.click('[data-action="session-restore"]');
  assert.equal(await page.locator('#session-overlay').isVisible(), true);
  assert.equal(await page.locator('#session-mini-bar').isVisible(), false);
  await page.click('[data-action="session-close"]');

  // 3. Modo Cozinha por cima da rotina sem destruí-la
  await page.click('.rt-tab-pill[data-id="rt_cook"]');
  await page.click('.rt-row-play[data-id="rt_cook"]');
  await page.waitForSelector('#session-overlay:not(.hidden)');
  await page.click('[data-action="session-open-kitchen"]');
  await page.waitForSelector('#kitchen-overlay:not(.hidden)');
  await page.click('[data-action="kitchen-finish-routine"]');
  await page.waitForFunction(() => document.getElementById('kitchen-overlay')?.classList.contains('hidden'));
  assert.equal(await page.locator('#session-overlay').isVisible(), true, 'rotina continuou viva por baixo da Cozinha');
  assert.ok((await page.textContent('.zen-title')).includes('Lavar louça'), 'avançou automaticamente para o próximo passo');
  await page.click('[data-action="session-close"]');

  // 4. Lápis libera edição + sugestões de Beleza/Autocuidado + criar rotina automática
  await page.click('[data-action="routine-toggle-edit"]');
  assert.ok(await page.locator('.rt-drag-handle').count() >= 2, 'alças de arraste aparecem só no modo lápis');
  await page.click('[data-action="routine-beauty-add"] >> nth=0');
  await page.click('[data-action="routine-models"]');
  await page.click('[data-action="routine-model-live"]');
  assert.ok(await st(page, (s) => s.routines.some((r) => r.name === 'Resolver o dia' && r.tasks.some((t) => t.syncType === 'auto_slot'))));

  assert.deepEqual(errors, []);
  await ctx.close();
});
