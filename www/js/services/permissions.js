import { logError } from './logger.js';
import { state, saveState } from '../state.js';
import { esc, toast, dispatchAction } from '../utils.js';
import { openModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from './sound.js';

/**
 * Gerenciador Central de Permissões, WakeLock e Feedback Tátil (Android Capacitor + Web PWA).
 * Cobre Notificações, Localização (GPS), Imagens/Câmera, WakeLock e Vibração.
 *
 * No Android APK, usa:
 * 1) Plugins oficiais Capacitor (@capacitor/local-notifications, @capacitor/geolocation, @capacitor/camera)
 * 2) Fallback nativo direto na MainActivity (window.HollowAndroidPerms via ActivityCompat.requestPermissions)
 * Nunca exibe mensagens de "navegador não suportado" dentro do app Android.
 */

/* -------------------- DETECÇÃO DE AMBIENTE & PLUGINS -------------------- */
const pluginCache = new Map();

function getCapPlugin(name) {
  try {
    if (window.Capacitor?.Plugins?.[name]) return window.Capacitor.Plugins[name];
    if (pluginCache.has(name)) return pluginCache.get(name);
    if (typeof window.Capacitor?.registerPlugin === 'function' && window.Capacitor?.isPluginAvailable?.(name)) {
      const p = window.Capacitor.registerPlugin(name);
      pluginCache.set(name, p);
      return p;
    }
    return null;
  } catch (err) {
    return null;
  }
}

export function getAndroidNativeBridge() {
  try {
    return window.HollowAndroidPerms || null;
  } catch (err) {
    return null;
  }
}

export function isNativePlatform() {
  try {
    return !!window.Capacitor?.isNativePlatform?.() || !!getAndroidNativeBridge();
  } catch (err) {
    return false;
  }
}

export function isNativeAndroid() {
  try {
    if (getAndroidNativeBridge()) return true;
    if (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === 'android') return true;
    if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '') && window.Capacitor) return true;
    return false;
  } catch (err) {
    return false;
  }
}

export function getNativeLocalNotifications() {
  return getCapPlugin('LocalNotifications');
}

export function getNativeGeolocation() {
  return getCapPlugin('Geolocation');
}

export function getNativeCamera() {
  return getCapPlugin('Camera');
}

function getNativeKeepAwake() {
  return getCapPlugin('KeepAwake');
}

function ensurePermState() {
  if (!state.ui.permissions || typeof state.ui.permissions !== 'object') {
    state.ui.permissions = {
      keepScreenAwake: true,
      haptics: true,
      promptedOnce: false,
      initialPromptDone: false
    };
  }
  return state.ui.permissions;
}

function waitForNativePermEvent(timeoutMs = 3500) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('hollow-android-perms-updated', finish);
      resolve();
    };
    window.addEventListener('hollow-android-perms-updated', finish, { once: true });
    setTimeout(finish, timeoutMs);
  });
}

/* -------------------- FEEDBACK TÁTIL (VIBRATE) -------------------- */
const HAPTIC_PATTERNS = {
  light: 12,
  medium: 24,
  warning: [18, 30, 18],
  success: [16, 40, 22],
  alarm: [120, 80, 120, 80, 180]
};

export function haptic(kind = 'light') {
  try {
    const cfg = ensurePermState();
    if (cfg.haptics === false) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(HAPTIC_PATTERNS[kind] || 14);
    }
  } catch (err) { logError('permissions.js:121', err); }
}

/* -------------------- WAKELOCK -------------------- */
const wakeLockReasons = new Set();
let webWakeLockSentinel = null;
let visibilityBound = false;

export function isWakeLockSupported() {
  if (getNativeKeepAwake()) return true;
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function';
}

export function isWakeLockActive() {
  return wakeLockReasons.size > 0 && (!!webWakeLockSentinel || !!getNativeKeepAwake());
}

async function requestUnderlyingWakeLock() {
  const cfg = ensurePermState();
  if (cfg.keepScreenAwake === false) return false;
  if (wakeLockReasons.size === 0) return false;

  const nativeKA = getNativeKeepAwake();
  if (nativeKA?.keepAwake) {
    try {
      await nativeKA.keepAwake();
      return true;
    } catch (err) { logError('permissions.js:148', err); }
  }

  if (typeof navigator !== 'undefined' && navigator.wakeLock?.request) {
    try {
      if (webWakeLockSentinel && !webWakeLockSentinel.released) return true;
      webWakeLockSentinel = await navigator.wakeLock.request('screen');
      webWakeLockSentinel.addEventListener?.('release', () => {
        webWakeLockSentinel = null;
      });
      return true;
    } catch (err) {
      webWakeLockSentinel = null;
      return false;
    }
  }
  return false;
}

async function releaseUnderlyingWakeLock() {
  const nativeKA = getNativeKeepAwake();
  if (nativeKA?.allowSleep) {
    try {
      await nativeKA.allowSleep();
    } catch (err) { logError('permissions.js:172', err); }
  }

  if (webWakeLockSentinel) {
    try {
      await webWakeLockSentinel.release();
    } catch (err) { logError('permissions.js:178', err); }
    webWakeLockSentinel = null;
  }
}

function bindVisibilityReacquire() {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeLockReasons.size > 0) {
      requestUnderlyingWakeLock();
    }
  }, { passive: true });
}

export async function acquireWakeLock(reason = 'session') {
  bindVisibilityReacquire();
  wakeLockReasons.add(reason);
  return requestUnderlyingWakeLock();
}

export async function releaseWakeLock(reason = 'session') {
  wakeLockReasons.delete(reason);
  if (wakeLockReasons.size === 0) {
    await releaseUnderlyingWakeLock();
  }
}

/* -------------------- NORMALIZAÇÃO DE STATUS -------------------- */
let cachedNotifStatus = 'default';
let cachedLocationStatus = 'default';
let cachedPhotosStatus = 'default';

function normalizePermValue(val) {
  const s = String(val || '').toLowerCase();
  if (s === 'granted' || s === 'limited') return 'granted';
  if (s === 'denied') return 'denied';
  if (s === 'unsupported') return 'unsupported';
  return 'default';
}

/* -------------------- 1. NOTIFICAÇÕES -------------------- */
export function getCachedNotificationStatus() {
  if (getNativeLocalNotifications() || getAndroidNativeBridge() || isNativeAndroid()) {
    return cachedNotifStatus === 'unsupported' ? 'default' : cachedNotifStatus;
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  return normalizePermValue(Notification.permission);
}

export async function checkNotificationPermission() {
  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.checkPermissions) {
    try {
      const res = await nativeLN.checkPermissions();
      cachedNotifStatus = normalizePermValue(res?.display);
      return cachedNotifStatus;
    } catch (err) { logError('permissions.js:235', err); }
  }

  const bridge = getAndroidNativeBridge();
  if (bridge?.checkGroup) {
    try {
      cachedNotifStatus = normalizePermValue(bridge.checkGroup('notifications'));
      return cachedNotifStatus;
    } catch (err) { logError('permissions.js:243', err); }
  }

  if (isNativeAndroid()) {
    cachedNotifStatus = cachedNotifStatus === 'granted' ? 'granted' : 'default';
    return cachedNotifStatus;
  }

  if (typeof Notification === 'undefined') {
    cachedNotifStatus = 'unsupported';
    return 'unsupported';
  }
  cachedNotifStatus = normalizePermValue(Notification.permission);
  return cachedNotifStatus;
}

export async function requestNotificationPermissionDirect({ silent = false } = {}) {
  const nativeLN = getNativeLocalNotifications();
  if (nativeLN?.requestPermissions) {
    try {
      const res = await nativeLN.requestPermissions();
      const status = normalizePermValue(res?.display);
      cachedNotifStatus = status;
      if (status === 'granted') {
        state.notifications = state.notifications || { enabled: true, medsEnabled: true, waterEveryHours: 2 };
        state.notifications.enabled = true;
        saveState({ notify: false });
        if (!silent) {
          haptic('success');
          toast('Notificações ativadas!', 'emerald');
        }
      } else if (status === 'denied' && !silent) {
        toast('Permissão negada. Libere nos Ajustes do Android.', 'amber');
      }
      return status;
    } catch (err) { logError('permissions.js:278', err); }
  }

  const bridge = getAndroidNativeBridge();
  if (bridge?.requestGroup) {
    try {
      const waitP = waitForNativePermEvent(4000);
      bridge.requestGroup('notifications');
      await waitP;
      const status = normalizePermValue(bridge.checkGroup('notifications'));
      cachedNotifStatus = status;
      if (status === 'granted') {
        state.notifications = state.notifications || { enabled: true, medsEnabled: true, waterEveryHours: 2 };
        state.notifications.enabled = true;
        saveState({ notify: false });
        if (!silent) {
          haptic('success');
          toast('Notificações ativadas!', 'emerald');
        }
      } else if (!silent) {
        toast('Libere Notificações em Ajustes do Android → Apps → HollowOS.', 'amber');
      }
      return status;
    } catch (err) { logError('permissions.js:301', err); }
  }

  if (isNativeAndroid()) {
    if (!silent) {
      toast('Abra Ajustes do Android → Apps → HollowOS → Permissões para ativar notificações.', 'amber');
    }
    return cachedNotifStatus === 'granted' ? 'granted' : 'default';
  }

  if (typeof Notification === 'undefined') {
    cachedNotifStatus = 'unsupported';
    if (!silent) toast('Notificações indisponíveis neste navegador.', 'amber');
    return 'unsupported';
  }

  try {
    const perm = normalizePermValue(await Notification.requestPermission());
    cachedNotifStatus = perm;
    if (perm === 'granted') {
      state.notifications = state.notifications || { enabled: true, medsEnabled: true, waterEveryHours: 2 };
      state.notifications.enabled = true;
      saveState({ notify: false });
      if (!silent) {
        haptic('success');
        toast('Notificações ativadas!', 'emerald');
      }
    } else if (perm === 'denied' && !silent) {
      toast('Permissão bloqueada. Libere nos ajustes do sistema.', 'amber');
    }
    return perm;
  } catch (err) {
    if (!silent) toast('Não foi possível solicitar notificações.', 'rose');
    return 'denied';
  }
}

export async function requestNotificationWithRationale(onAfter = () => {}) {
  const status = await requestNotificationPermissionDirect();
  onAfter(status);
  return status;
}

/* -------------------- 2. LOCALIZAÇÃO (GPS) -------------------- */
export async function checkLocationPermission() {
  const nativeGeo = getNativeGeolocation();
  if (nativeGeo?.checkPermissions) {
    try {
      const res = await nativeGeo.checkPermissions();
      const val = res?.location || res?.coarseLocation;
      cachedLocationStatus = normalizePermValue(val);
      return cachedLocationStatus;
    } catch (err) { logError('permissions.js:353', err); }
  }

  const bridge = getAndroidNativeBridge();
  if (bridge?.checkGroup) {
    try {
      cachedLocationStatus = normalizePermValue(bridge.checkGroup('location'));
      return cachedLocationStatus;
    } catch (err) { logError('permissions.js:361', err); }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    cachedLocationStatus = isNativeAndroid() ? 'default' : 'unsupported';
    return cachedLocationStatus;
  }

  if (navigator.permissions?.query) {
    try {
      const res = await navigator.permissions.query({ name: 'geolocation' });
      cachedLocationStatus = normalizePermValue(res?.state);
      return cachedLocationStatus;
    } catch (err) { logError('permissions.js:374', err); }
  }
  return cachedLocationStatus;
}

export async function requestLocationPermission({ silent = false } = {}) {
  const nativeGeo = getNativeGeolocation();
  if (nativeGeo?.requestPermissions) {
    try {
      const res = await nativeGeo.requestPermissions({ permissions: ['location', 'coarseLocation'] });
      const val = res?.location || res?.coarseLocation;
      const status = normalizePermValue(val);
      cachedLocationStatus = status;
      if (!silent) {
        if (status === 'granted') {
          haptic('success');
          toast('Localização liberada!', 'emerald');
        } else if (status === 'denied') {
          toast('Localização negada. Libere nos Ajustes do Android.', 'amber');
        }
      }
      return status;
    } catch (err) { logError('permissions.js:396', err); }
  }

  const bridge = getAndroidNativeBridge();
  if (bridge?.requestGroup) {
    try {
      const waitP = waitForNativePermEvent(4000);
      bridge.requestGroup('location');
      await waitP;
      const status = normalizePermValue(bridge.checkGroup('location'));
      cachedLocationStatus = status;
      if (!silent) {
        if (status === 'granted') {
          haptic('success');
          toast('Localização liberada!', 'emerald');
        } else {
          toast('Libere Localização nos Ajustes do Android.', 'amber');
        }
      }
      return status;
    } catch (err) { logError('permissions.js:416', err); }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    cachedLocationStatus = isNativeAndroid() ? 'default' : 'unsupported';
    if (!silent) toast('Geolocalização indisponível neste dispositivo.', 'amber');
    return cachedLocationStatus;
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => {
        cachedLocationStatus = 'granted';
        if (!silent) {
          haptic('success');
          toast('Localização liberada!', 'emerald');
        }
        resolve('granted');
      },
      (err) => {
        cachedLocationStatus = err?.code === 1 ? 'denied' : 'default';
        if (!silent) {
          toast(
            err?.code === 1 ? 'Permissão de localização negada.' : 'Não foi possível obter localização.',
            'amber'
          );
        }
        resolve(cachedLocationStatus);
      },
      { timeout: 10000 }
    );
  });
}

/* -------------------- 3. IMAGENS & CÂMERA -------------------- */
export async function checkPhotosPermission() {
  const nativeCam = getNativeCamera();
  if (nativeCam?.checkPermissions) {
    try {
      const res = await nativeCam.checkPermissions();
      const photos = normalizePermValue(res?.photos);
      const camera = normalizePermValue(res?.camera);
      cachedPhotosStatus = (photos === 'granted' || camera === 'granted')
        ? 'granted'
        : (photos === 'denied' && camera === 'denied' ? 'denied' : 'default');
      return cachedPhotosStatus;
    } catch (err) { logError('permissions.js:462', err); }
  }

  const bridge = getAndroidNativeBridge();
  if (bridge?.checkGroup) {
    try {
      cachedPhotosStatus = normalizePermValue(bridge.checkGroup('photos'));
      return cachedPhotosStatus;
    } catch (err) { logError('permissions.js:470', err); }
  }

  cachedPhotosStatus = isNativeAndroid() ? 'default' : 'ready';
  return cachedPhotosStatus;
}

export async function requestPhotosPermission({ silent = false } = {}) {
  const nativeCam = getNativeCamera();
  if (nativeCam?.requestPermissions) {
    try {
      const res = await nativeCam.requestPermissions({ permissions: ['photos', 'camera'] });
      const photos = normalizePermValue(res?.photos);
      const camera = normalizePermValue(res?.camera);
      const status = (photos === 'granted' || camera === 'granted')
        ? 'granted'
        : (photos === 'denied' && camera === 'denied' ? 'denied' : 'default');
      cachedPhotosStatus = status;
      if (!silent) {
        if (status === 'granted') {
          haptic('success');
          toast('Acesso a imagens e câmera liberado!', 'emerald');
        } else if (status === 'denied') {
          toast('Acesso a imagens negado. Libere nos Ajustes do Android.', 'amber');
        }
      }
      return status;
    } catch (err) { logError('permissions.js:497', err); }
  }

  const bridge = getAndroidNativeBridge();
  if (bridge?.requestGroup) {
    try {
      const waitP = waitForNativePermEvent(4000);
      bridge.requestGroup('photos');
      await waitP;
      const status = normalizePermValue(bridge.checkGroup('photos'));
      cachedPhotosStatus = status;
      if (!silent) {
        if (status === 'granted') {
          haptic('success');
          toast('Acesso a imagens e câmera liberado!', 'emerald');
        } else {
          toast('Libere Fotos e Câmera nos Ajustes do Android.', 'amber');
        }
      }
      return status;
    } catch (err) { logError('permissions.js:517', err); }
  }

  if (!isNativeAndroid()) {
    cachedPhotosStatus = 'ready';
    if (!silent) toast('Seletor de imagens pronto para uso.', 'emerald');
    return 'ready';
  }
  return cachedPhotosStatus;
}

/**
 * Solicita automaticamente as permissões essenciais no primeiro boot no celular Android
 * (Notificações, Imagens/Câmera e Localização) usando os prompts nativos do sistema.
 */
export async function requestInitialMobilePermissions() {
  if (!isNativeAndroid()) return;
  const cfg = ensurePermState();
  if (cfg.initialPromptDone) return;
  cfg.initialPromptDone = true;
  saveState({ notify: false });

  // Se a MainActivity nativa já expõe HollowAndroidPerms, ela dispara o diálogo unificado no onCreate.
  // Aqui sincronizamos o estado ou disparamos via Capacitor Plugins caso o bridge nativo não esteja presente.
  const bridge = getAndroidNativeBridge();
  if (bridge?.requestGroup) {
    try {
      const [n, p, l] = await Promise.all([
        checkNotificationPermission(),
        checkPhotosPermission(),
        checkLocationPermission()
      ]);
      if (n !== 'granted' || p !== 'granted' || l !== 'granted') {
        bridge.requestGroup('all');
        await waitForNativePermEvent(3500);
      }
      await Promise.all([
        checkNotificationPermission(),
        checkPhotosPermission(),
        checkLocationPermission()
      ]);
      if (cachedNotifStatus === 'granted') {
        state.notifications = state.notifications || { enabled: true, medsEnabled: true, waterEveryHours: 2 };
        state.notifications.enabled = true;
        saveState({ notify: false });
      }
      return;
    } catch (err) { logError('permissions.js:564', err); }
  }

  try {
    const nStatus = await checkNotificationPermission();
    if (nStatus === 'default') {
      await requestNotificationPermissionDirect({ silent: true });
    }
  } catch (err) { logError('permissions.js:572', err); }

  try {
    const pStatus = await checkPhotosPermission();
    if (pStatus === 'default') {
      await requestPhotosPermission({ silent: true });
    }
  } catch (err) { logError('permissions.js:579', err); }

  try {
    const lStatus = await checkLocationPermission();
    if (lStatus === 'default') {
      await requestLocationPermission({ silent: true });
    }
  } catch (err) { logError('permissions.js:586', err); }
}

/* -------------------- MODAL CENTRAL: PERMISSÕES DO SISTEMA -------------------- */
let lastPermRenderFn = () => {};

function statusBadgeHtml(status) {
  if (status === 'granted' || status === 'ready') {
    return `<span class="badge badge-emerald">Ativo</span>`;
  }
  if (status === 'denied') {
    return `<span class="badge badge-rose">Bloqueado</span>`;
  }
  if (status === 'off') {
    return `<span class="badge">OFF</span>`;
  }
  if (status === 'unsupported') {
    return `<span class="badge">Indisponível</span>`;
  }
  return `<span class="badge badge-amber">Pendente</span>`;
}

export async function openPermissionsModal(render = lastPermRenderFn, { preserveScroll = true } = {}) {
  lastPermRenderFn = render;
  const [notifStatus, locStatus, photosStatus] = await Promise.all([
    checkNotificationPermission(),
    checkLocationPermission(),
    checkPhotosPermission()
  ]);

  const cfg = ensurePermState();
  const wakeSupported = isWakeLockSupported();
  const wakeOn = cfg.keepScreenAwake !== false;
  const hapticsOn = cfg.haptics !== false;
  const hasVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const envLabel = isNativeAndroid() ? 'Android APK' : 'Web / PWA';
  const hasNativeSettings = !!getAndroidNativeBridge()?.openAppSettings;

  const anyDenied = notifStatus === 'denied' || locStatus === 'denied' || photosStatus === 'denied';
  const deniedHelpHtml = anyDenied ? `
    <div class="card late-card col" style="gap:6px;padding:9px 11px">
      <div class="tiny bold rose">Alguma permissão foi bloqueada</div>
      <div class="tiny muted">
        ${isNativeAndroid()
          ? 'Abra Ajustes do Android → Apps → HollowOS → Permissões para liberar.'
          : 'Clique no ícone de cadeado na barra do navegador para liberar as permissões.'}
      </div>
      ${hasNativeSettings ? `<button type="button" class="btn btn-xs btn-rose" style="align-self:flex-start" data-action="perm-open-android-settings">Abrir Ajustes do Android</button>` : ''}
    </div>
  ` : '';

  openModal(
    'Permissões do Sistema',
    `
      <div class="col" style="gap:8px">
        <div class="between" style="padding:0 2px">
          <span class="tiny muted">Ambiente</span>
          <div class="row" style="gap:6px">
            <span class="badge">${esc(envLabel)}</span>
            ${hasNativeSettings ? `<button type="button" class="btn btn-xs btn-ghost" data-action="perm-open-android-settings">Ajustes</button>` : ''}
          </div>
        </div>

        ${deniedHelpHtml}

        <!-- 1. NOTIFICAÇÕES -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('bell', 15, 'primary')}
              <span class="small bold">Notificações</span>
            </div>
            ${statusBadgeHtml(notifStatus)}
          </div>
          <div class="row-wrap">
            ${notifStatus === 'granted'
              ? `<button type="button" class="btn btn-xs btn-cyan" data-action="perm-test-notif">Testar</button>`
              : `<button type="button" class="btn btn-xs btn-primary" data-action="perm-req-notif">Permitir</button>`
            }
          </div>
        </div>

        <!-- 2. IMAGENS & CÂMERA -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('camera', 15, 'primary')}
              <span class="small bold">Imagens & Câmera</span>
            </div>
            ${statusBadgeHtml(photosStatus)}
          </div>
          <div class="row-wrap">
            ${photosStatus === 'granted' || photosStatus === 'ready'
              ? `<button type="button" class="btn btn-xs btn-ghost" data-action="perm-req-photos">Revalidar</button>`
              : `<button type="button" class="btn btn-xs btn-primary" data-action="perm-req-photos">Permitir</button>`
            }
          </div>
        </div>

        <!-- 3. LOCALIZAÇÃO -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('mapPin', 15, 'primary')}
              <span class="small bold">Localização</span>
            </div>
            ${statusBadgeHtml(locStatus)}
          </div>
          <div class="row-wrap">
            ${locStatus === 'granted'
              ? `<button type="button" class="btn btn-xs btn-ghost" data-action="perm-req-loc">Atualizar</button>`
              : `<button type="button" class="btn btn-xs btn-primary" data-action="perm-req-loc">Permitir</button>`
            }
          </div>
        </div>

        <!-- 4. TELA ATIVA / WAKELOCK -->
        <div class="settings-section between">
          <div class="row" style="gap:8px">
            ${icon('sun', 15, 'primary')}
            <span class="small bold">Tela Ativa</span>
          </div>
          ${wakeSupported
            ? `<button type="button" class="btn btn-xs ${wakeOn ? 'btn-cyan' : 'btn-ghost'}" data-action="perm-toggle-wakelock">${wakeOn ? 'ON' : 'OFF'}</button>`
            : `<span class="tiny dim">Indisponível</span>`}
        </div>

        <!-- 5. VIBRAÇÃO / HAPTICS -->
        <div class="settings-section between">
          <div class="row" style="gap:8px">
            ${icon('activity', 15, 'primary')}
            <span class="small bold">Vibração Tátil</span>
          </div>
          ${hasVibrate ? `
            <div class="row" style="gap:6px">
              <button type="button" class="btn btn-xs btn-ghost" data-action="perm-test-haptic">Testar</button>
              <button type="button" class="btn btn-xs ${hapticsOn ? 'btn-cyan' : 'btn-ghost'}" data-action="perm-toggle-haptics">${hapticsOn ? 'ON' : 'OFF'}</button>
            </div>
          ` : `<span class="tiny dim">Indisponível</span>`}
        </div>
      </div>
    `,
    '',
    { noAutoFocus: true, preserveScroll }
  );
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'open-permissions-modal': (_, render) => {
    playSfx('click');
    openPermissionsModal(render, { preserveScroll: false });
  },
  'perm-open-android-settings': () => {
    try {
      getAndroidNativeBridge()?.openAppSettings?.();
    } catch (err) { logError('permissions.js:742', err); }
  },
  'perm-req-notif': async (_, render) => {
    await requestNotificationPermissionDirect();
    openPermissionsModal(render, { preserveScroll: true });
  },
  'perm-req-photos': async (_, render) => {
    await requestPhotosPermission();
    openPermissionsModal(render, { preserveScroll: true });
  },
  'perm-req-loc': async (_, render) => {
    await requestLocationPermission();
    openPermissionsModal(render, { preserveScroll: true });
  },
  'perm-recheck': async (_, render) => {
    await Promise.all([
      checkNotificationPermission(),
      checkLocationPermission(),
      checkPhotosPermission()
    ]);
    openPermissionsModal(render, { preserveScroll: true });
  },
  'perm-test-notif': async () => {
    const { fireSystemNotification } = await import('./notifications.js');
    fireSystemNotification('HollowOS', 'Notificações funcionando perfeitamente!');
  },
  'perm-toggle-wakelock': async (_, render) => {
    const cfg = ensurePermState();
    cfg.keepScreenAwake = cfg.keepScreenAwake === false;
    if (!cfg.keepScreenAwake) {
      await releaseUnderlyingWakeLock();
    } else if (wakeLockReasons.size > 0) {
      await requestUnderlyingWakeLock();
    }
    playSfx('click');
    saveState({ notify: false });
    openPermissionsModal(render, { preserveScroll: true });
  },
  'perm-toggle-haptics': (_, render) => {
    const cfg = ensurePermState();
    cfg.haptics = cfg.haptics === false;
    if (cfg.haptics) haptic('light');
    playSfx('click');
    saveState({ notify: false });
    openPermissionsModal(render, { preserveScroll: true });
  },
  'perm-test-haptic': () => {
    haptic('success');
    toast('Vibração testada!', '');
  }
};

export function handlePermissionsClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

if (typeof window !== 'undefined') {
  const refreshAll = () => {
    checkNotificationPermission().catch(() => {});
    checkLocationPermission().catch(() => {});
    checkPhotosPermission().catch(() => {});
  };
  refreshAll();
  window.addEventListener('hollow-android-perms-updated', refreshAll);
}
