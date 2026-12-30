import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const openSync = (page) => page.evaluate(async () => {
  const S = await import('./js/state.js'); S.state.ui.settingsTab = 'sync';
  (await import('./js/services/settings.js')).openSettingsModal();
});

/** Google e Drive falsos: login devolve um token, o Drive guarda o que recebe. */
async function fakeGoogle(ctx) {
  const drive = { uploads: 0, file: null };
  await ctx.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `window.__gis = { prompts: [], revoked: '' };
      window.google = { accounts: { oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: (o) => { window.__gis.prompts.push(o.prompt); setTimeout(() => cfg.callback({ access_token: 'tok-1', expires_in: 3600 }), 10); } }),
        revoke: (t, cb) => { window.__gis.revoked = t; cb && cb(); }
      } } };`
  }));
  await ctx.route('https://www.googleapis.com/oauth2/v3/userinfo', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ email: 'ana@example.com', name: 'Ana Teste' })
  }));
  await ctx.route('https://www.googleapis.com/drive/v3/files**', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ files: drive.file ? [drive.file] : [] })
  }));
  await ctx.route('https://www.googleapis.com/upload/drive/v3/files**', (route) => {
    drive.uploads++;
    drive.file = { id: 'f1', name: 'hollowos_v3_sync.json', modifiedTime: new Date(Date.now() + drive.uploads).toISOString() };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(drive.file) });
  });
  return drive;
}

test('sync: sem ID do app, não pede nada técnico e o botão fica desativado', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  await openSync(page);
  const box = await page.textContent('#modal-box');
  assert.ok(!/Client ID|OAuth|console\.cloud/i.test(box), 'nenhum termo técnico na tela');
  assert.equal(await page.locator('#f-cid').count(), 0);
  assert.equal(await page.isDisabled('[data-action="drive-connect"]'), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sync: entrar com Google, primeira sincronização, conta visível e desconectar', async () => {
  const ctx = await browser.newContext();
  const drive = await fakeGoogle(ctx);
  const { page, errors } = await openApp(ctx, server.url);
  // instalação antiga com ID configurado pela pessoa: continua valendo
  await page.evaluate(async () => { (await import('./js/state.js')).state.driveClientId = 'cliente-teste'; });
  await openSync(page);

  await page.click('[data-action="drive-connect"]');
  await page.waitForFunction(() => document.getElementById('modal-box')?.textContent.includes('Ana Teste'));
  await page.waitForFunction(() => /Sincronizado/.test(document.getElementById('drive-sync-status')?.textContent || ''));

  const st = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    return { acc: S.state.driveAccount, auto: S.state.driveAutoSync, exported: 'driveAccount' in S.buildExportPayload(), prompts: window.__gis.prompts };
  });
  assert.equal(st.acc.email, 'ana@example.com');
  assert.equal(st.auto, true, 'sincronização automática ligada ao conectar');
  assert.equal(st.exported, false, 'a conta não vai para o backup em arquivo');
  assert.deepEqual(st.prompts, ['select_account']);
  assert.ok(drive.uploads >= 1, 'primeira sincronização enviou os dados');
  assert.equal(await page.getAttribute('[data-action="drive-toggle-autosync"]', 'aria-checked'), 'true');

  await page.click('.sync-card details > summary');
  await page.click('[data-action="drive-disconnect"]');
  await page.click('#modal-confirm-yes');
  await page.waitForFunction(() => document.querySelector('[data-action="drive-connect"]'));
  const after = await page.evaluate(async () => ({ acc: (await import('./js/state.js')).state.driveAccount, revoked: window.__gis.revoked }));
  assert.equal(after.acc, null);
  assert.equal(after.revoked, 'tok-1');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sync: ao voltar para o app, aplica sozinho o que mudou em outro aparelho', async () => {
  const ctx = await browser.newContext();
  const drive = await fakeGoogle(ctx);
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.driveClientId = 'cliente-teste'; });
  await openSync(page);
  await page.click('[data-action="drive-connect"]');
  await page.waitForFunction(() => /Sincronizado/.test(document.getElementById('drive-sync-status')?.textContent || ''));

  // outro aparelho envia uma versão nova
  const remote = await page.evaluate(async () => {
    const S = await import('./js/state.js');
    return { ...S.buildSyncPayload(), inbox: [{ id: 'x1', text: 'Do celular', done: false }], dataUpdatedAt: new Date(Date.now() + 5000).toISOString() };
  });
  drive.file = { ...drive.file, modifiedTime: new Date(Date.now() + 60000).toISOString() };
  await ctx.route('https://www.googleapis.com/drive/v3/files/f1?alt=media', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(remote) }));

  await page.evaluate(async () => {
    const D = await import('./js/services/drive.js');
    const S = await import('./js/state.js');
    for (let i = 0; i < 10; i++) {
      if (S.state.inbox.some((it) => it.text === 'Do celular')) break;
      await D.quietSyncDrive();
      if (S.state.inbox.some((it) => it.text === 'Do celular')) break;
      await new Promise((r) => setTimeout(r, 150));
    }
  });
  const inbox = await page.evaluate(async () => (await import('./js/state.js')).state.inbox.map((i) => i.text));
  assert.deepEqual(inbox, ['Do celular']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sync: apagar dados do Drive remove todos os arquivos do app e desconecta', async () => {
  const ctx = await browser.newContext();
  const drive = await fakeGoogle(ctx);
  const deleted = [];
  await ctx.route('https://www.googleapis.com/drive/v3/files/**', (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    deleted.push(new URL(route.request().url()).pathname.split('/').pop());
    return route.fulfill({ status: 204, body: '' });
  });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => { (await import('./js/state.js')).state.driveClientId = 'cliente-teste'; });
  await openSync(page);
  await page.click('[data-action="drive-connect"]');
  await page.waitForFunction(() => /Sincronizado/.test(document.getElementById('drive-sync-status')?.textContent || ''));
  assert.ok(drive.file, 'havia arquivo no Drive');

  await page.click('.sync-card details > summary');
  await page.click('[data-action="drive-delete-data"]');
  await page.click('#modal-confirm-yes');
  await page.waitForFunction(() => document.querySelector('[data-action="drive-connect"]'));
  assert.deepEqual(deleted, ['f1']);
  assert.equal(await page.evaluate(async () => (await import('./js/state.js')).state.driveAccount), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('privacidade: a política abre dentro do app, a partir da aba Sobre', async () => {
  const ctx = await browser.newContext();
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js'); S.state.ui.settingsTab = 'sobre';
    (await import('./js/services/settings.js')).openSettingsModal();
  });
  await page.click('[data-action="open-privacy"]');
  await page.waitForSelector('.privacy-doc');
  const text = await page.textContent('.privacy-doc');
  assert.ok(text.includes('drive.appdata'));
  assert.ok(text.includes('Uso Limitado'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('doação: com chave Pix configurada, o Sobre mostra o apoio, o QR e copia o código', async () => {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route('**/js/config.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace("export const PIX_KEY = '';", "export const PIX_KEY = 'apoio@example.com';");
    return route.fulfill({ response: res, body });
  });
  const { page, errors } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js'); S.state.ui.settingsTab = 'sobre';
    (await import('./js/services/settings.js')).openSettingsModal();
  });
  await page.click('[data-action="donate-open"]');
  await page.waitForSelector('.donate-qr svg');
  assert.equal(await page.getAttribute('[data-action="donate-amount"][data-amount="10"]', 'aria-checked'), 'true');
  assert.ok((await page.textContent('#donate-code')).includes('540510.00'));

  await page.click('[data-action="donate-amount"][data-amount="0"]');
  await page.waitForFunction(() => !document.getElementById('donate-code').textContent.includes('5405'));
  await page.click('[data-action="donate-copy"]');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.startsWith('000201') && copied.includes('apoio@example.com'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('doação: sem chave Pix, o cartão de apoio não aparece', async () => {
  const ctx = await browser.newContext();
  const { page } = await openApp(ctx, server.url);
  await page.evaluate(async () => {
    const S = await import('./js/state.js'); S.state.ui.settingsTab = 'sobre';
    (await import('./js/services/settings.js')).openSettingsModal();
  });
  assert.equal(await page.locator('[data-action="donate-open"]').count(), 0);
  await ctx.close();
});
