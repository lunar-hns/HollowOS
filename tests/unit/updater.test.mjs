import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

const CACHE_KEY = 'hollowos_update_check_v1';
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const storage = installEnv({ examples: false });

const { APP_VERSION } = await import(appModule('js/version.js'));
const updater = await import(appModule('js/services/updater.js'));

function makeResponse({ status = 200, json = null, headers = {} } = {}) {
  const hdrMap = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get: (name) => hdrMap.get(String(name).toLowerCase()) ?? null
    },
    async json() {
      return json;
    }
  };
}

function resetBrowserMocks({ onLine = true, webdriver = false, hostname = 'hollowns.com', capacitor = null } = {}) {
  storage.clear();
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine, webdriver },
    configurable: true
  });
  Object.defineProperty(globalThis, 'location', {
    value: { hostname },
    configurable: true
  });
  window.Capacitor = capacitor;
  window.open = () => null;
}

beforeEach(() => {
  resetBrowserMocks();
});

test('parseSemver interpreta versões válidas e rejeita inválidas', () => {
  assert.deepEqual(updater.parseSemver('v7.8.1'), {
    major: 7,
    minor: 8,
    patch: 1,
    prerelease: '',
    raw: '7.8.1'
  });
  assert.deepEqual(updater.parseSemver('7.9.0-beta.2+build.12'), {
    major: 7,
    minor: 9,
    patch: 0,
    prerelease: 'beta.2',
    raw: '7.9.0-beta.2'
  });
  assert.deepEqual(updater.parseSemver('8.1'), {
    major: 8,
    minor: 1,
    patch: 0,
    prerelease: '',
    raw: '8.1.0'
  });
  assert.equal(updater.parseSemver(''), null);
  assert.equal(updater.parseSemver('abc'), null);
  assert.equal(updater.parseSemver(null), null);
});

test('compareSemver compara major, minor, patch e prerelease corretamente', () => {
  assert.equal(updater.compareSemver('v7.7.4', '7.7.4'), 0);
  assert.equal(updater.compareSemver('7.8.0', '7.7.4'), 1);
  assert.equal(updater.compareSemver('7.7.3', '7.7.4'), -1);
  assert.equal(updater.compareSemver('8.0.0', '7.99.99'), 1);
  assert.equal(updater.compareSemver('7.8.0', '7.8.0-rc.1'), 1);
  assert.equal(updater.compareSemver('7.8.0-beta.2', '7.8.0-beta.10'), -1);
  assert.equal(updater.compareSemver('7.8.0-rc.1', '7.8.0-beta.9'), 1);
});

test('pickApkAsset prefere APK release assinado sobre -debug.apk e rejeita URLs fora do GitHub', () => {
  const assets = [
    {
      name: 'HollowOS-v9.0.0-play.aab',
      browser_download_url: 'https://github.com/lunar-hns/HollowOS/releases/download/v9.0.0/HollowOS-v9.0.0-play.aab',
      size: 12000000
    },
    {
      name: 'HollowOS-v9.0.0-debug.apk',
      browser_download_url: 'https://github.com/lunar-hns/HollowOS/releases/download/v9.0.0/HollowOS-v9.0.0-debug.apk',
      size: 15000000
    },
    {
      name: 'HollowOS-v9.0.0.apk',
      browser_download_url: 'https://github.com/lunar-hns/HollowOS/releases/download/v9.0.0/HollowOS-v9.0.0.apk',
      size: 14000000
    },
    {
      name: 'HollowOS-evil.apk',
      browser_download_url: 'https://evil.example.com/HollowOS-evil.apk',
      size: 1000
    }
  ];

  const picked = updater.pickApkAsset(assets);
  assert.equal(picked?.name, 'HollowOS-v9.0.0.apk');
  assert.equal(picked?.isDebug, false);
  assert.equal(picked?.size, 14000000);

  // Rejeita URLs não-GitHub, HTTP inseguro e outros repositórios
  assert.equal(
    updater.pickApkAsset([
      { name: 'HollowOS-v9.0.0.apk', browser_download_url: 'https://evil.example/HollowOS.apk' },
      { name: 'HollowOS-v9.0.0.apk', browser_download_url: 'http://github.com/lunar-hns/HollowOS/releases/download/v9.0.0/HollowOS.apk' },
      { name: 'HollowOS-v9.0.0.apk', browser_download_url: 'https://github.com/other/repo/releases/download/v9.0.0/HollowOS.apk' },
      { name: 'HollowOS-v9.0.0.apk', browser_download_url: 'javascript:alert(1)' }
    ]),
    null
  );

  // Usa debug apenas como fallback se não houver APK release
  const debugOnly = updater.pickApkAsset([
    {
      name: 'HollowOS-v9.0.0-debug.apk',
      browser_download_url: 'https://github.com/lunar-hns/HollowOS/releases/download/v9.0.0/HollowOS-v9.0.0-debug.apk',
      size: 11000000
    }
  ]);
  assert.equal(debugOnly?.name, 'HollowOS-v9.0.0-debug.apk');
  assert.equal(debugOnly?.isDebug, true);
});

test('cache de 6h evita chamada de rede até expirar ou forçar verificação', async () => {
  const baseTime = 1_700_000_000_000;
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    return makeResponse({
      status: 200,
      headers: { ETag: '"etag-v9"' },
      json: {
        tag_name: 'v9.0.0',
        name: 'HollowOS v9.0.0',
        body: '## Novidades\n- Auto-updater',
        html_url: 'https://github.com/lunar-hns/HollowOS/releases/tag/v9.0.0',
        assets: [
          {
            name: 'HollowOS-v9.0.0.apk',
            browser_download_url: 'https://github.com/lunar-hns/HollowOS/releases/download/v9.0.0/HollowOS-v9.0.0.apk',
            size: 9876543
          }
        ]
      }
    });
  };

  const first = await updater.checkForUpdate({ now: baseTime, fetchImpl: mockFetch });
  assert.equal(calls, 1);
  assert.equal(first.status, 'available');
  assert.equal(first.hasUpdate, true);
  assert.equal(first.latestVersion, '9.0.0');
  assert.equal(first.apkAsset?.name, 'HollowOS-v9.0.0.apk');

  // 2 horas depois -> acerto no cache (0 chamadas adicionais)
  const cached = await updater.checkForUpdate({ now: baseTime + 2 * 60 * 60 * 1000, fetchImpl: mockFetch });
  assert.equal(calls, 1);
  assert.equal(cached.status, 'available');
  assert.equal(cached.latestVersion, '9.0.0');

  // Forçado ignora TTL
  await updater.checkForUpdate({ force: true, now: baseTime + 2 * 60 * 60 * 1000, fetchImpl: mockFetch });
  assert.equal(calls, 2);

  // Após 6h da última verificação -> expira TTL e busca novamente
  await updater.checkForUpdate({ now: baseTime + 2 * 60 * 60 * 1000 + SIX_HOURS_MS + 1000, fetchImpl: mockFetch });
  assert.equal(calls, 3);
});

test('ETag 304 envia If-None-Match e preserva dados do cache atualizando checkedAt', async () => {
  const t0 = 1_700_100_000_000;
  storage.set(
    CACHE_KEY,
    JSON.stringify({
      checkedAt: t0 - SIX_HOURS_MS - 5000,
      etag: '"v9-etag-123"',
      latestVersion: '9.1.0',
      releaseName: 'HollowOS v9.1.0',
      releaseNotes: 'Melhorias de desempenho',
      releaseUrl: 'https://github.com/lunar-hns/HollowOS/releases/tag/v9.1.0',
      apkAsset: {
        name: 'HollowOS-v9.1.0.apk',
        url: 'https://github.com/lunar-hns/HollowOS/releases/download/v9.1.0/HollowOS-v9.1.0.apk',
        size: 12345678,
        isDebug: false
      }
    })
  );

  let sentIfNoneMatch = null;
  const mockFetch = async (_url, opts) => {
    sentIfNoneMatch = opts?.headers?.['If-None-Match'] || null;
    return makeResponse({ status: 304 });
  };

  const res = await updater.checkForUpdate({ now: t0, fetchImpl: mockFetch });
  assert.equal(sentIfNoneMatch, '"v9-etag-123"');
  assert.equal(res.status, 'available');
  assert.equal(res.latestVersion, '9.1.0');
  assert.equal(res.checkedAt, t0);
  const persisted = JSON.parse(storage.get(CACHE_KEY));
  assert.equal(persisted.checkedAt, t0);
  assert.equal(persisted.etag, '"v9-etag-123"');
});

test('respostas 403 e 429 ativam rate-limited e respeitam janela de espera', async () => {
  const now = 1_700_200_000_000;
  const resetSec = Math.floor((now + 10 * 60 * 1000) / 1000);
  let calls = 0;

  const res403 = await updater.checkForUpdate({
    now,
    fetchImpl: async () => {
      calls++;
      return makeResponse({ status: 403, headers: { 'X-RateLimit-Reset': String(resetSec) } });
    }
  });
  assert.equal(calls, 1);
  assert.equal(res403.status, 'rate-limited');
  assert.equal(res403.rateLimitResetAt, resetSec * 1000);

  // Chamada não-forçada durante a janela não dispara fetch
  const skipped = await updater.checkForUpdate({
    now: now + 60_000,
    fetchImpl: async () => {
      calls++;
      return makeResponse({ status: 200, json: { tag_name: `v${APP_VERSION}` } });
    }
  });
  assert.equal(calls, 1);
  assert.equal(skipped.status, 'rate-limited');

  // 429 com Retry-After também entra em rate-limited
  storage.clear();
  const res429 = await updater.checkForUpdate({
    now,
    fetchImpl: async () => makeResponse({ status: 429, headers: { 'Retry-After': '120' } })
  });
  assert.equal(res429.status, 'rate-limited');
  assert.equal(res429.rateLimitResetAt, now + 120_000);
});

test('offline e erro de rede são tratados com status offline sem lançar exceção', async () => {
  // navigator.onLine === false
  resetBrowserMocks({ onLine: false });
  let fetchCalled = false;
  const offlineRes = await updater.checkForUpdate({
    force: true,
    fetchImpl: async () => {
      fetchCalled = true;
      return makeResponse({ status: 200, json: { tag_name: 'v9.0.0' } });
    }
  });
  assert.equal(fetchCalled, false);
  assert.equal(offlineRes.status, 'offline');

  // Erro de rede durante fetch
  resetBrowserMocks({ onLine: true });
  const netErrRes = await updater.checkForUpdate({
    force: true,
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    }
  });
  assert.equal(netErrRes.status, 'offline');
  assert.ok(netErrRes.error.length > 0);
});

test('shouldAutoCheck bloqueia webdriver, offline e localhost na Web, mas libera Android nativo', () => {
  resetBrowserMocks({ onLine: true, webdriver: true, hostname: 'hollowns.com' });
  assert.equal(updater.shouldAutoCheck(), false);

  resetBrowserMocks({ onLine: false, webdriver: false, hostname: 'hollowns.com' });
  assert.equal(updater.shouldAutoCheck(), false);

  resetBrowserMocks({ onLine: true, webdriver: false, hostname: 'localhost' });
  assert.equal(updater.shouldAutoCheck(), false);

  resetBrowserMocks({ onLine: true, webdriver: false, hostname: '127.0.0.1' });
  assert.equal(updater.shouldAutoCheck(), false);

  resetBrowserMocks({ onLine: true, webdriver: false, hostname: 'hollowns.com' });
  assert.equal(updater.shouldAutoCheck(), true);

  resetBrowserMocks({
    onLine: true,
    webdriver: false,
    hostname: 'localhost',
    capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android'
    }
  });
  assert.equal(updater.shouldAutoCheck(), true);
});

test('dismissUpdate persiste dismissedVersion e marca atualização como dispensada', async () => {
  await updater.checkForUpdate({
    force: true,
    now: 1_700_300_000_000,
    fetchImpl: async () =>
      makeResponse({
        status: 200,
        json: {
          tag_name: 'v9.2.0',
          html_url: 'https://github.com/lunar-hns/HollowOS/releases/tag/v9.2.0',
          assets: []
        }
      })
  });
  assert.equal(updater.getUpdaterState().dismissed, false);
  updater.dismissUpdate();
  assert.equal(updater.getUpdaterState().dismissed, true);
  assert.equal(JSON.parse(storage.get(CACHE_KEY)).dismissedVersion, '9.2.0');
});
