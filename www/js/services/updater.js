/**
 * Serviço de verificação e auto-atualização do HollowOS via GitHub Releases.
 *
 * - Usa chave dedicada em localStorage ('hollowos_update_check_v1'), sem tocar no state do usuário.
 * - Cache de 6h + ETag (If-None-Match / 304) + respeito a rate limit (403 / 429).
 * - No Android nativo com plugin ApkUpdater: baixa e instala APK assinado com validação de URL.
 * - Na Web/PWA ou Google Play: aciona update do Service Worker e/ou abre a página da Release.
 */
import { APP_VERSION } from '../version.js';
import { safeHref } from '../utils.js';

const GITHUB_API_LATEST = 'https://api.github.com/repos/lunar-hns/HollowOS/releases/latest';
const GITHUB_RELEASES_URL = 'https://github.com/lunar-hns/HollowOS/releases';
const EXPECTED_APK_PREFIX = 'https://github.com/lunar-hns/HollowOS/releases/download/';
const CACHE_KEY = 'hollowos_update_check_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MS = 15 * 60 * 1000;

const SEMVER_RE = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/i;

/* -------------------- SEMVER & ASSETS -------------------- */
export function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const trimmed = version.trim();
  if (!trimmed) return null;
  const match = SEMVER_RE.exec(trimmed);
  if (!match) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  const patch = match[3] !== undefined ? Number.parseInt(match[3], 10) : 0;
  const prerelease = match[4] || '';
  const raw = `${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ''}`;
  return { major, minor, patch, prerelease, raw };
}

function comparePrerelease(aPre, bPre) {
  if (aPre === bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  const aParts = aPre.split('.');
  const bParts = bPre.split('.');
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    if (i >= aParts.length) return -1;
    if (i >= bParts.length) return 1;
    const ap = aParts[i];
    const bp = bParts[i];
    if (ap === bp) continue;
    const aNum = /^\d+$/.test(ap);
    const bNum = /^\d+$/.test(bp);
    if (aNum && bNum) {
      const diff = Number(ap) - Number(bp);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else {
      return ap > bp ? 1 : -1;
    }
  }
  return 0;
}

export function compareSemver(a, b) {
  const pa = typeof a === 'object' && a !== null && 'major' in a ? a : parseSemver(a);
  const pb = typeof b === 'object' && b !== null && 'major' in b ? b : parseSemver(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return comparePrerelease(pa.prerelease, pb.prerelease);
}

function isAllowedApkUrl(url) {
  const raw = String(url || '').trim();
  if (!raw || /\s/.test(raw)) return false;
  if (!raw.startsWith(EXPECTED_APK_PREFIX)) return false;
  const safe = safeHref(raw);
  return Boolean(safe && safe.startsWith(EXPECTED_APK_PREFIX));
}

export function pickApkAsset(assets) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const valid = assets
    .filter((asset) => {
      if (!asset || typeof asset !== 'object') return false;
      const name = String(asset.name || '').trim();
      const url = String(asset.browser_download_url || asset.url || '').trim();
      return name.toLowerCase().endsWith('.apk') && isAllowedApkUrl(url);
    })
    .map((asset) => {
      const name = String(asset.name).trim();
      const url = String(asset.browser_download_url || asset.url).trim();
      return {
        name,
        url,
        size: Number(asset.size) || 0,
        isDebug: /(?:^|[-_.])debug(?:\.apk|[-_.])/i.test(name) || /debug\.apk$/i.test(name)
      };
    });

  if (valid.length === 0) return null;

  valid.sort((a, b) => {
    if (a.isDebug !== b.isDebug) return a.isDebug ? 1 : -1;
    const aHollow = /^hollowos/i.test(a.name) ? 0 : 1;
    const bHollow = /^hollowos/i.test(b.name) ? 0 : 1;
    if (aHollow !== bHollow) return aHollow - bHollow;
    return a.name.localeCompare(b.name);
  });

  return valid[0];
}

/* -------------------- AMBIENTE & CACHE DEDICADO -------------------- */
function isNativeAndroidRuntime() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
      window.Capacitor?.isNativePlatform?.() &&
      window.Capacitor?.getPlatform?.() === 'android'
    );
  } catch (err) {
    return false;
  }
}

function getApkUpdaterPlugin() {
  try {
    if (typeof window === 'undefined') return null;
    if (window.Capacitor?.Plugins?.ApkUpdater) return window.Capacitor.Plugins.ApkUpdater;
    if (
      typeof window.Capacitor?.registerPlugin === 'function' &&
      window.Capacitor?.isPluginAvailable?.('ApkUpdater')
    ) {
      return window.Capacitor.registerPlugin('ApkUpdater');
    }
    return null;
  } catch (err) {
    return null;
  }
}

export function shouldAutoCheck() {
  try {
    if (typeof navigator !== 'undefined') {
      if (navigator.webdriver === true) return false;
      if (navigator.onLine === false) return false;
    }
    if (!isNativeAndroidRuntime()) {
      const host = typeof location !== 'undefined' ? String(location.hostname || '') : '';
      if (host === '127.0.0.1' || host === 'localhost' || host === '') return false;
    }
    return true;
  } catch (err) {
    return false;
  }
}

function readCache() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    return {};
  }
}

function writeCache(data) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch (err) {
    // Storage indisponível ou cheio; segue em memória.
  }
}

function summarizeReleaseNotes(body) {
  const raw = String(body || '').trim();
  if (!raw) return '';
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((line) => line.replace(/^#+\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 4)
    .join('\n');
  return cleaned.length > 260 ? `${cleaned.slice(0, 257).trimEnd()}…` : cleaned;
}

function parseRateLimitReset(headers, now) {
  try {
    const resetHdr = headers?.get?.('x-ratelimit-reset') || headers?.get?.('X-RateLimit-Reset');
    if (resetHdr && /^\d+$/.test(String(resetHdr).trim())) {
      const ts = Number(resetHdr) * 1000;
      if (ts > now) return ts;
    }
    const retryAfter = headers?.get?.('retry-after') || headers?.get?.('Retry-After');
    if (retryAfter && /^\d+$/.test(String(retryAfter).trim())) {
      return now + Number(retryAfter) * 1000;
    }
  } catch (err) {
    // Cabeçalhos ausentes ou inválidos.
  }
  return now + DEFAULT_RATE_LIMIT_MS;
}

/* -------------------- ESTADO INTERNO & LISTENERS -------------------- */
const listeners = new Set();
let inflightCheck = null;
let startupTimer = null;
let progressHandle = null;

function buildInitialState() {
  const cache = readCache();
  const latestVersion = cache.latestVersion || null;
  const hasUpdate = latestVersion ? compareSemver(latestVersion, APP_VERSION) > 0 : false;
  const dismissedVersion = cache.dismissedVersion || null;
  return {
    status: latestVersion ? (hasUpdate ? 'available' : 'up-to-date') : 'idle',
    currentVersion: APP_VERSION,
    latestVersion,
    releaseName: cache.releaseName || '',
    releaseNotes: cache.releaseNotes || '',
    releaseUrl: safeHref(cache.releaseUrl) || GITHUB_RELEASES_URL,
    publishedAt: cache.publishedAt || '',
    apkAsset: cache.apkAsset && isAllowedApkUrl(cache.apkAsset.url) ? cache.apkAsset : null,
    hasUpdate,
    dismissed: Boolean(hasUpdate && dismissedVersion && dismissedVersion === latestVersion),
    dismissedVersion,
    checkedAt: Number(cache.checkedAt) || 0,
    progress: { received: 0, total: 0, percent: 0 },
    error: '',
    rateLimitResetAt: Number(cache.rateLimitResetAt) || 0,
    platform: isNativeAndroidRuntime() ? 'android' : 'web',
    canSelfUpdate: false,
    isPlayStore: false,
    canInstall: false
  };
}

let updaterState = buildInitialState();

function emit() {
  const snapshot = getUpdaterState();
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch (err) {
      // Isola falhas de ouvintes de UI.
    }
  }
}

function setState(patch) {
  updaterState = {
    ...updaterState,
    ...patch,
    currentVersion: APP_VERSION,
    platform: isNativeAndroidRuntime() ? 'android' : 'web'
  };
  emit();
  return getUpdaterState();
}

export function getUpdaterState() {
  return {
    ...updaterState,
    progress: { ...updaterState.progress },
    apkAsset: updaterState.apkAsset ? { ...updaterState.apkAsset } : null
  };
}

export function onUpdaterChange(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function refreshNativeCapabilities() {
  const plugin = isNativeAndroidRuntime() ? getApkUpdaterPlugin() : null;
  if (!plugin || typeof plugin.canSelfUpdate !== 'function') {
    updaterState.canSelfUpdate = false;
    updaterState.isPlayStore = false;
    updaterState.canInstall = false;
    return null;
  }
  try {
    const caps = await plugin.canSelfUpdate();
    updaterState.canSelfUpdate = Boolean(caps?.supported);
    updaterState.isPlayStore = Boolean(caps?.isPlayStore);
    updaterState.canInstall = Boolean(caps?.canInstall);
    return caps;
  } catch (err) {
    updaterState.canSelfUpdate = false;
    return null;
  }
}

function applyReleaseFromCache(cache) {
  const latestVersion = cache.latestVersion || null;
  const hasUpdate = latestVersion ? compareSemver(latestVersion, APP_VERSION) > 0 : false;
  const dismissedVersion = cache.dismissedVersion || null;
  const apkAsset = cache.apkAsset && isAllowedApkUrl(cache.apkAsset.url) ? cache.apkAsset : null;
  return setState({
    status: latestVersion ? (hasUpdate ? 'available' : 'up-to-date') : 'up-to-date',
    latestVersion,
    releaseName: cache.releaseName || '',
    releaseNotes: cache.releaseNotes || '',
    releaseUrl: safeHref(cache.releaseUrl) || GITHUB_RELEASES_URL,
    publishedAt: cache.publishedAt || '',
    apkAsset,
    hasUpdate,
    dismissed: Boolean(hasUpdate && dismissedVersion && dismissedVersion === latestVersion),
    dismissedVersion,
    checkedAt: Number(cache.checkedAt) || 0,
    rateLimitResetAt: 0,
    error: ''
  });
}

async function triggerServiceWorkerUpdate() {
  if (isNativeAndroidRuntime()) return false;
  try {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker?.getRegistration) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg && typeof reg.update === 'function') {
      await reg.update();
      return true;
    }
  } catch (err) {
    // SW indisponível ou offline.
  }
  return false;
}

/* -------------------- API PÚBLICA -------------------- */
export async function checkForUpdate({ force = false, silent = false, now = Date.now(), fetchImpl } = {}) {
  if (inflightCheck) return inflightCheck;

  const task = (async () => {
    await refreshNativeCapabilities();
    const cache = readCache();

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return setState({
        status: 'offline',
        error: 'Sem conexão com a internet.'
      });
    }

    if (!force) {
      if (cache.rateLimitResetAt && now < Number(cache.rateLimitResetAt)) {
        return setState({
          status: 'rate-limited',
          rateLimitResetAt: Number(cache.rateLimitResetAt),
          error: 'Limite temporário do GitHub atingido. Tente novamente mais tarde.'
        });
      }
      if (cache.checkedAt && now - Number(cache.checkedAt) < CACHE_TTL_MS && cache.latestVersion) {
        return applyReleaseFromCache(cache);
      }
    }

    if (!silent) {
      setState({ status: 'checking', error: '' });
    }

    const doFetch = fetchImpl || globalThis.fetch;
    if (typeof doFetch !== 'function') {
      return setState({
        status: 'offline',
        error: 'Verificação de rede indisponível.'
      });
    }

    const headers = {
      Accept: 'application/vnd.github+json'
    };
    if (cache.etag) {
      headers['If-None-Match'] = cache.etag;
    }

    try {
      const res = await doFetch(GITHUB_API_LATEST, {
        method: 'GET',
        headers,
        cache: 'no-store'
      });

      if (res.status === 304) {
        const updatedCache = {
          ...cache,
          checkedAt: now,
          rateLimitResetAt: 0
        };
        writeCache(updatedCache);
        if (!isNativeAndroidRuntime() && force) {
          triggerServiceWorkerUpdate().catch(() => {});
        }
        return applyReleaseFromCache(updatedCache);
      }

      if (res.status === 403 || res.status === 429) {
        const resetAt = parseRateLimitReset(res.headers, now);
        writeCache({
          ...cache,
          rateLimitResetAt: resetAt
        });
        return setState({
          status: 'rate-limited',
          rateLimitResetAt: resetAt,
          error: 'Limite temporário do GitHub atingido. Tente novamente mais tarde.'
        });
      }

      if (!res.ok) {
        return setState({
          status: 'error',
          error: `Não foi possível verificar atualizações (HTTP ${res.status}).`
        });
      }

      const data = await res.json();
      const parsedTag = parseSemver(String(data?.tag_name || ''));
      const latestVersion = parsedTag ? parsedTag.raw : String(data?.tag_name || '').replace(/^v/i, '').trim();
      if (!latestVersion) {
        return setState({
          status: 'error',
          error: 'Resposta inválida do servidor de atualizações.'
        });
      }

      const etag = res.headers?.get?.('etag') || res.headers?.get?.('ETag') || cache.etag || '';
      const apkAsset = pickApkAsset(data?.assets);
      const releaseUrl = safeHref(data?.html_url) || GITHUB_RELEASES_URL;
      const releaseName = String(data?.name || data?.tag_name || `v${latestVersion}`).trim();
      const releaseNotes = summarizeReleaseNotes(data?.body);
      const publishedAt = String(data?.published_at || '');
      const dismissedVersion = cache.dismissedVersion === latestVersion ? cache.dismissedVersion : null;

      const updatedCache = {
        checkedAt: now,
        etag,
        latestVersion,
        releaseName,
        releaseNotes,
        releaseUrl,
        publishedAt,
        apkAsset,
        dismissedVersion,
        rateLimitResetAt: 0
      };
      writeCache(updatedCache);

      if (!isNativeAndroidRuntime() && force) {
        triggerServiceWorkerUpdate().catch(() => {});
      }

      return applyReleaseFromCache(updatedCache);
    } catch (err) {
      const offline =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        err?.name === 'TypeError' ||
        /network|offline|fetch|internet|dns|timeout|abort/i.test(String(err?.message || ''));
      return setState({
        status: offline ? 'offline' : 'error',
        error: offline
          ? 'Sem conexão para verificar atualizações.'
          : 'Não foi possível verificar atualizações agora.'
      });
    }
  })();

  inflightCheck = task;
  try {
    return await task;
  } finally {
    inflightCheck = null;
  }
}

async function detachProgressListener() {
  if (progressHandle && typeof progressHandle.remove === 'function') {
    try {
      await progressHandle.remove();
    } catch (err) {
      // Listener já removido.
    }
  }
  progressHandle = null;
}

function openExternalRelease(url) {
  const target = safeHref(url) || GITHUB_RELEASES_URL;
  try {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(target, '_blank', 'noopener,noreferrer');
    }
  } catch (err) {
    // Fallback silencioso.
  }
  return target;
}

export async function startUpdate() {
  const native = isNativeAndroidRuntime();
  const plugin = native ? getApkUpdaterPlugin() : null;

  if (native && plugin && typeof plugin.downloadAndInstall === 'function') {
    const caps = await refreshNativeCapabilities();
    if (!caps?.supported || caps?.isPlayStore || !updaterState.apkAsset?.url) {
      const url = openExternalRelease(updaterState.releaseUrl);
      return { status: 'external', url };
    }

    if (updaterState.status === 'permission-required') {
      try {
        const perm = await plugin.openInstallPermissionSettings();
        if (perm?.granted) {
          setState({ canInstall: true, status: 'installing', error: '' });
          const inst = await plugin.installCachedApk();
          if (inst?.status === 'permission_required') {
            setState({ status: 'permission-required', canInstall: false });
          }
          return inst;
        }
        setState({
          status: 'permission-required',
          canInstall: false,
          error: 'Ative "Permitir desta fonte" para concluir a instalação.'
        });
        return { status: 'permission_required' };
      } catch (err) {
        setState({
          status: 'error',
          error: 'Não foi possível abrir o instalador do Android.'
        });
        return { status: 'error' };
      }
    }

    setState({
      status: 'downloading',
      progress: { received: 0, total: updaterState.apkAsset.size || 0, percent: 0 },
      error: ''
    });

    await detachProgressListener();
    if (typeof plugin.addListener === 'function') {
      try {
        progressHandle = await plugin.addListener('downloadProgress', (ev) => {
          const received = Number(ev?.received) || 0;
          const total = Number(ev?.total) || updaterState.progress.total || 0;
          const percent = typeof ev?.percent === 'number' && ev.percent >= 0
            ? Math.min(100, Math.round(ev.percent))
            : (total > 0 ? Math.min(100, Math.round((received * 100) / total)) : 0);
          setState({
            status: 'downloading',
            progress: { received, total, percent }
          });
        });
      } catch (err) {
        progressHandle = null;
      }
    }

    try {
      const res = await plugin.downloadAndInstall({ url: updaterState.apkAsset.url });
      if (res?.status === 'cancelled') {
        setState({
          status: updaterState.hasUpdate ? 'available' : 'idle',
          progress: { received: 0, total: 0, percent: 0 },
          error: ''
        });
        return res;
      }

      if (res?.status === 'permission_required') {
        setState({
          status: 'permission-required',
          canInstall: false,
          progress: { received: updaterState.progress.total, total: updaterState.progress.total, percent: 100 },
          error: ''
        });
        if (typeof plugin.openInstallPermissionSettings === 'function') {
          const perm = await plugin.openInstallPermissionSettings();
          if (perm?.granted && typeof plugin.installCachedApk === 'function') {
            setState({ canInstall: true, status: 'installing', error: '' });
            return await plugin.installCachedApk();
          }
        }
        return { status: 'permission_required' };
      }

      setState({
        status: 'installing',
        progress: {
          received: updaterState.progress.total || updaterState.progress.received,
          total: updaterState.progress.total || updaterState.progress.received,
          percent: 100
        },
        error: ''
      });
      return res || { status: 'installing' };
    } catch (err) {
      setState({
        status: 'error',
        error: 'Falha ao baixar a atualização. Você pode baixar direto pelo GitHub.'
      });
      return { status: 'error', error: err };
    } finally {
      await detachProgressListener();
    }
  }

  // Web / PWA fallback: tenta atualizar o Service Worker e oferece link direto para a Release/APK.
  await triggerServiceWorkerUpdate();
  const target = openExternalRelease(updaterState.apkAsset?.url || updaterState.releaseUrl);
  return { status: 'web', url: target };
}

export async function cancelUpdate() {
  const plugin = isNativeAndroidRuntime() ? getApkUpdaterPlugin() : null;
  if (plugin && typeof plugin.cancelDownload === 'function') {
    try {
      await plugin.cancelDownload();
    } catch (err) {
      // Ignora erro ao cancelar.
    }
  }
  await detachProgressListener();
  return setState({
    status: updaterState.hasUpdate ? 'available' : 'idle',
    progress: { received: 0, total: 0, percent: 0 },
    error: ''
  });
}

export function dismissUpdate(version = updaterState.latestVersion) {
  const target = version || updaterState.latestVersion || null;
  const cache = readCache();
  writeCache({
    ...cache,
    dismissedVersion: target
  });
  return setState({
    dismissedVersion: target,
    dismissed: Boolean(target && target === updaterState.latestVersion)
  });
}

export function scheduleStartupUpdateCheck(delayMs = 4500) {
  if (!shouldAutoCheck()) return null;
  if (startupTimer) clearTimeout(startupTimer);
  startupTimer = setTimeout(() => {
    startupTimer = null;
    if (shouldAutoCheck()) {
      checkForUpdate({ silent: true }).catch(() => {});
    }
  }, Math.max(0, Number(delayMs) || 0));
  return () => {
    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }
  };
}
