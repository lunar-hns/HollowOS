import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

/* Google Drive simulado no navegador (intercepta googleapis.com). */
const files = new Map();
let seq = 0;

function parseMultipart(buf, ctype) {
  const boundary = Buffer.from(`--${/boundary=(.+)/.exec(ctype)[1].replace(/"/g, '')}`);
  const parts = [];
  let start = buf.indexOf(boundary) + boundary.length;
  while (start > boundary.length - 1) {
    const end = buf.indexOf(boundary, start);
    if (end < 0) break;
    const part = buf.subarray(start, end);
    const sep = part.indexOf('\r\n\r\n');
    if (sep >= 0) parts.push(part.subarray(sep + 4, part.length - 2));
    start = end + boundary.length;
  }
  return parts;
}

async function handle(route) {
  const req = route.request();
  if (req.url().includes('/oauth2/v3/userinfo')) return route.fulfill({ json: { email: 'ana@example.com', name: 'Ana' } });
  const u = new URL(req.url());
  const meta = (f) => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime });
  if (u.pathname === '/drive/v3/files' && req.method() === 'GET') {
    const q = u.searchParams.get('q');
    const exact = /name='([^']+)'/.exec(q);
    const prefix = /name contains '([^']+)'/.exec(q);
    const list = [...files.values()].filter((f) => (exact ? f.name === exact[1] : f.name.includes(prefix[1])));
    return route.fulfill({ json: { files: list.map(meta) } });
  }
  if (u.pathname.startsWith('/drive/v3/files/')) {
    const f = files.get(u.pathname.split('/').pop());
    return route.fulfill({ body: f.body, headers: { 'content-type': f.mime } });
  }
  if (u.pathname === '/upload/drive/v3/files' && req.method() === 'POST') {
    const [metaRaw, data] = parseMultipart(req.postDataBuffer(), req.headers()['content-type']);
    const md = JSON.parse(metaRaw.toString());
    const f = { id: `f${++seq}`, name: md.name, body: Buffer.from(data), mime: md.mimeType || 'application/json', modifiedTime: `t${++seq}` };
    files.set(f.id, f);
    return route.fulfill({ json: meta(f) });
  }
  if (u.pathname.startsWith('/upload/drive/v3/files/') && req.method() === 'PATCH') {
    const f = files.get(u.pathname.split('/').pop());
    f.body = req.postDataBuffer();
    f.modifiedTime = `t${++seq}`;
    return route.fulfill({ json: meta(f) });
  }
  return route.fulfill({ status: 404, body: '?' });
}

const FAKE_GIS = `window.google = { accounts: { oauth2: {
  initTokenClient: ({ callback }) => ({ requestAccessToken: () => callback({ access_token: 'tok', expires_in: 3600 }) }),
  revoke() {} } } };`;

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

async function device() {
  const ctx = await browser.newContext();
  await ctx.addInitScript(FAKE_GIS);
  await ctx.route('https://www.googleapis.com/**', handle);
  return { ctx, ...(await openApp(ctx, server.url)) };
}

test('anexos dos Cadernos vão para o Drive e chegam em outro aparelho', async () => {
  const a = await device();
  await a.page.evaluate(async () => {
    const S = await import('./js/state.js');
    const M = await import('./js/services/diaryMedia.js');
    S.state.driveClientId = 'cid';
    const blob = new Blob([new Uint8Array(30000).map((_, i) => i % 251)], { type: 'image/jpeg' });
    await M.saveDiaryMediaBlob('img_teste_1', blob, { name: 'foto.jpg', mime: 'image/jpeg' });
    S.state.diary.unshift({
      id: 'd_t', title: 'Com foto', content: 'x', date: '2026-12-25', bookId: S.state.diaryBooks[0].id,
      attachments: [{ id: 'img_teste_1', type: 'image', name: 'foto.jpg', mime: 'image/jpeg' }]
    });
    S.saveState({ immediate: true });
    await (await import('./js/services/drive.js')).smartSyncDrive(() => {});
  });
  const media = [...files.values()].filter((f) => f.name.startsWith('hollowos_media_'));
  assert.equal(media.length, 1);
  assert.equal(media[0].body.length, 30000);

  await a.page.evaluate(async () => (await import('./js/services/drive.js')).smartSyncDrive(() => {}));
  assert.equal([...files.values()].filter((f) => f.name.startsWith('hollowos_media_')).length, 1, 'não reenvia');

  const b = await device();
  const got = await b.page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.driveClientId = 'cid';
    await (await import('./js/services/drive.js')).smartSyncDrive(() => {});
    await new Promise((r) => setTimeout(r, 300));
    const rec = await (await import('./js/services/diaryMedia.js')).getDiaryMediaRecord('img_teste_1');
    return [S.state.diary.some((d) => d.id === 'd_t'), rec ? rec.blob.size : 0, rec?.mime];
  });
  assert.deepEqual(got, [true, 30000, 'image/jpeg']);
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.ctx.close();
  await b.ctx.close();
});

test('dois aparelhos ao mesmo tempo: editar durante o envio não se perde e nada é atropelado', async () => {
  files.clear();
  const a = await device();
  const b = await device();
  const put = (page, id, extra = '') => page.evaluate(async ([i, how]) => {
    const S = await import('./js/state.js');
    const D = await import('./js/services/drive.js');
    S.state.driveClientId = 'cid';
    S.state.driveAccount = { email: 'ana@example.com' };
    if (how === 'durante') {
      // a pessoa escreve enquanto a sincronização ainda está no ar
      S.state.inbox.unshift({ id: `${i}-antes`, text: 'antes', tag: '' });
      S.saveState();
      const going = D.smartSyncDrive(() => {});
      const real = window.fetch;
      window.fetch = async (...args) => {
        const res = await real(...args);
        if (args[1]?.method === 'PATCH' || args[1]?.method === 'POST') { S.state.inbox.unshift({ id: i, text: i, tag: '' }); S.saveState(); window.fetch = real; }
        return res;
      };
      await going;
    } else { S.state.inbox.unshift({ id: i, text: i, tag: '' }); S.saveState(); await D.smartSyncDrive(() => {}); }
    await new Promise((r) => setTimeout(r, 350));
    return S.hasLocalChangesSinceSync();
  }, [id, extra]);
  const inbox = (page) => page.evaluate(async () => (await import('./js/state.js')).state.inbox.map((i) => i.id));
  const cloud = () => JSON.parse([...files.values()].find((f) => f.name === 'hollowos_v3_sync.json').body.toString()).inbox.map((i) => i.id);

  assert.equal(await put(a.page, 'a1'), false);
  assert.equal(await put(a.page, 'a2', 'durante'), true, 'o que foi escrito durante o envio continua pendente');

  // B muda sem ter visto A: o envio automático não atropela, e a sincronização pergunta.
  await b.page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.state.driveClientId = 'cid';
    S.state.driveAccount = { email: 'ana@example.com' };
    S.state.driveAutoSync = true;
    S.state.inbox.unshift({ id: 'b1', text: 'b1', tag: '' });
    S.saveState();
  });
  const quiet = await b.page.evaluate(async () => {
    const D = await import('./js/services/drive.js');
    return D.pushStateToDrive({ silent: true, interactive: true });
  });
  assert.equal(quiet, false);
  assert.ok(!cloud().includes('b1'));
  await b.page.evaluate(() => { import('./js/services/drive.js').then((D) => D.smartSyncDrive(() => {})); });
  await b.page.click('#sync-conflict-local');
  await b.page.waitForFunction(() => /anterior do Drive foi guardada/.test(document.getElementById('toast-wrap').textContent));
  assert.ok(cloud().includes('b1'));
  assert.ok([...files.values()].some((f) => f.name.endsWith('_prev.json') && f.body.toString().includes('a1')));

  // Apagar tudo num aparelho não limpa a nuvem sozinho.
  await b.page.evaluate(async () => {
    const S = await import('./js/state.js');
    S.resetState();
    S.saveState({ immediate: true });
    await (await import('./js/services/drive.js')).pushStateToDrive({ silent: true });
  });
  assert.ok(cloud().includes('b1'));
  assert.ok((await inbox(a.page)).includes('a2'));
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.ctx.close();
  await b.ctx.close();
});
