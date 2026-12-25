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
