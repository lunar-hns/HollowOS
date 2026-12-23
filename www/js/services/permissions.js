import { state, saveState } from '../state.js';
import { esc, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from './sound.js';

/**
 * Gerenciador Central de Permissões, WakeLock e Feedback Tátil (Android Capacitor + Web PWA).
 * - Detecta runtime nativo Android (Capacitor) vs. navegador web sem quebrar quando plugins não existem.
 * - Explica o motivo de cada permissão antes de acionar o prompt nativo (padrão de UX profissional).
 * - Gerencia WakeLock com contagem de referências e reaquisição automática ao voltar para o app.
 */

/* -------------------- DETECÇÃO DE AMBIENTE & PLUGINS -------------------- */
export function isNativePlatform() {
  try {
    return !!window.Capacitor?.isNativePlatform?.();
  } catch (err) {
    return false;
  }
}

export function isNativeAndroid() {
  try {
    return isNativePlatform() && window.Capacitor?.getPlatform?.() === 'android';
  } catch (err) {
    return false;
  }
}

export function getNativeLocalNotifications() {
  try {
    return window.Capacitor?.Plugins?.LocalNotifications || null;
  } catch (err) {
    return null;
  }
}

function getNativeKeepAwake() {
  try {
    return window.Capacitor?.Plugins?.KeepAwake || null;
  } catch (err) {
    return null;
  }
}

function ensurePermState() {
  if (!state.ui.permissions || typeof state.ui.permissions !== 'object') {
    state.ui.permissions = {
      keepScreenAwake: true,
      haptics: true,
      promptedOnce: false
    };
  }
  return state.ui.permissions;
}

/* -------------------- FEEDBACK TÁTIL (VIBRATE) -------------------- */
const HAPTIC_PATTERNS = {
  light: 12,
  medium: 24,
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
  } catch (err) {}
}

/* -------------------- WAKELOCK (IMPEDIR TELA DE APAGAR / TIMER CONGELAR) -------------------- */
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
    } catch (err) {}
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
    } catch (err) {}
  }

  if (webWakeLockSentinel) {
    try {
      await webWakeLockSentinel.release();
    } catch (err) {}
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
  });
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

/* -------------------- VERIFICAÇÃO & SOLICITAÇÃO DE NOTIFICAÇÕES -------------------- */
let cachedNotifStatus = 'default';

function normalizePermValue(val) {
  const s = String(val || '').toLowerCase();
  if (s === 'granted') return 'granted';
  if (s === 'denied') return 'denied';
  if (s === 'unsupported') return 'unsupported';
  return 'default'; // 'prompt' | 'prompt-with-rationale' | 'default'
}

export function getCachedNotificationStatus() {
  const nativeLN = getNativeLocalNotifications();
  if (nativeLN) return cachedNotifStatus;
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
    } catch (err) {}
  }

  if (typeof Notification === 'undefined') {
    cachedNotifStatus = 'unsupported';
    return 'unsupported';
  }
  cachedNotifStatus = normalizePermValue(Notification.permission);
  return cachedNotifStatus;
}

export async function requestNotificationPermissionDirect() {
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
        haptic('success');
        toast('Notificações ativadas!', 'emerald');
      } else if (status === 'denied') {
        toast('Permissão negada. Libere nos Ajustes do Android.', 'amber');
      }
      return status;
    } catch (err) {}
  }

  if (typeof Notification === 'undefined') {
    cachedNotifStatus = 'unsupported';
    toast('Este navegador não suporta notificações do sistema.', 'amber');
    return 'unsupported';
  }

  try {
    const perm = normalizePermValue(await Notification.requestPermission());
    cachedNotifStatus = perm;
    if (perm === 'granted') {
      state.notifications = state.notifications || { enabled: true, medsEnabled: true, waterEveryHours: 2 };
      state.notifications.enabled = true;
      saveState({ notify: false });
      haptic('success');
      toast('Notificações ativadas!', 'emerald');
    } else if (perm === 'denied') {
      toast('Permissão bloqueada. Libere nas configurações do navegador/app.', 'amber');
    } else {
      toast('Permissão adiada.', 'amber');
    }
    return perm;
  } catch (err) {
    toast('Não foi possível solicitar notificações.', 'rose');
    return 'denied';
  }
}

/**
 * Padrão de UX profissional (pre-prompt):
 * Explica o benefício real antes de disparar o diálogo nativo do sistema.
 */
export async function requestNotificationWithRationale(onAfter = () => {}) {
  const current = await checkNotificationPermission();
  if (current === 'granted') {
    state.notifications = state.notifications || { enabled: true, medsEnabled: true, waterEveryHours: 2 };
    state.notifications.enabled = true;
    saveState({ notify: false });
    onAfter('granted');
    return 'granted';
  }

  if (current === 'denied') {
    openPermissionsModal(() => onAfter(cachedNotifStatus));
    return 'denied';
  }

  if (current === 'unsupported') {
    toast('Notificações do sistema não suportadas neste navegador.', 'amber');
    onAfter('unsupported');
    return 'unsupported';
  }

  openModal(
    'Ativar Notificações',
    `
      <div class="col" style="gap:10px">
        <div class="settings-section col">
          <div class="small bold">Por que o HollowOS pede esta permissão?</div>
          <p class="tiny muted" style="line-height:1.55">
            Usamos notificações apenas para avisar o <strong>fim do cronômetro</strong>, seus <strong>horários de rotina</strong>, hidratação e medicação — mesmo com a tela apagada. Zero spam ou marketing.
          </p>
        </div>
        <p class="tiny dim">Você pode desativar ou ajustar horários a qualquer momento em Configurações → Alertas.</p>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Agora não</button>
      <button type="button" class="btn btn-primary" id="perm-notif-confirm">Continuar</button>
    `
  );

  const btn = document.getElementById('perm-notif-confirm');
  if (btn) {
    btn.onclick = async () => {
      const cfg = ensurePermState();
      cfg.promptedOnce = true;
      closeModal();
      const status = await requestNotificationPermissionDirect();
      onAfter(status);
    };
  }
  return current;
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

export async function openPermissionsModal(render = lastPermRenderFn) {
  lastPermRenderFn = render;
  const notifStatus = await checkNotificationPermission();
  const cfg = ensurePermState();
  const wakeSupported = isWakeLockSupported();
  const wakeOn = cfg.keepScreenAwake !== false;
  const hapticsOn = cfg.haptics !== false;
  const hasVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const envLabel = isNativeAndroid() ? 'Android APK (Capacitor)' : 'Web / PWA';

  const deniedHelpHtml = notifStatus === 'denied' ? `
    <div class="card late-card col" style="gap:6px;padding:10px 12px">
      <div class="tiny bold rose">Permissão bloqueada pelo sistema</div>
      <div class="tiny muted" style="line-height:1.5">
        ${isNativeAndroid()
          ? 'Abra <strong>Ajustes do Android → Apps → HollowOS → Notificações</strong> e ative "Permitir notificações". Depois volte aqui.'
          : 'Clique no ícone de <strong>cadeado / ajustes</strong> na barra de endereço do navegador → <strong>Notificações → Permitir</strong> e recarregue.'}
      </div>
    </div>
  ` : '';

  openModal(
    'Permissões do Sistema',
    `
      <div class="col" style="gap:10px">
        <div class="between" style="padding:0 2px">
          <span class="tiny muted">Ambiente detectado</span>
          <span class="badge">${esc(envLabel)}</span>
        </div>

        <!-- 1. NOTIFICAÇÕES -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('bell', 15, 'primary')}
              <span class="small bold">Notificações</span>
            </div>
            ${statusBadgeHtml(notifStatus)}
          </div>
          <div class="tiny muted">Avisos de rotina, medicação, água e alerta ao encerrar o cronômetro.</div>
          ${deniedHelpHtml}
          <div class="row-wrap">
            ${notifStatus === 'granted'
              ? `<button type="button" class="btn btn-xs btn-cyan" data-action="perm-test-notif">Testar</button>`
              : (notifStatus === 'denied'
                ? `<button type="button" class="btn btn-xs btn-ghost" data-action="perm-recheck">Verificar novamente</button>`
                : (notifStatus === 'default'
                  ? `<button type="button" class="btn btn-xs btn-primary" data-action="perm-req-notif">Permitir</button>`
                  : `<span class="tiny dim">Navegador sem suporte a notificações.</span>`))
            }
          </div>
        </div>

        <!-- 2. TELA ATIVA / WAKELOCK -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('sun', 15, 'primary')}
              <span class="small bold">Tela Ativa (WakeLock)</span>
            </div>
            ${statusBadgeHtml(!wakeSupported ? 'unsupported' : (wakeOn ? 'granted' : 'off'))}
          </div>
          <div class="tiny muted">Mantém a tela ligada durante sessões de foco, rotinas e cozinha para o cronômetro não travar.</div>
          <div class="between">
            <span class="tiny dim">${wakeSupported ? 'Suportado neste aparelho' : 'Não suportado neste navegador'}</span>
            ${wakeSupported
              ? `<button type="button" class="btn btn-xs ${wakeOn ? 'btn-cyan' : 'btn-ghost'}" data-action="perm-toggle-wakelock">${wakeOn ? 'ON' : 'OFF'}</button>`
              : ''}
          </div>
        </div>

        <!-- 3. MÍDIA & ARQUIVOS (PHOTO PICKER MODERNO) -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('folder', 15, 'primary')}
              <span class="small bold">Mídia & Backups</span>
            </div>
            ${statusBadgeHtml('ready')}
          </div>
          <div class="tiny muted">Usa o seletor nativo seguro do sistema (Android 13+ Photo Picker) sob demanda para wallpaper, avatar e backup .json — sem precisar de acesso total ao armazenamento.</div>
        </div>

        <!-- 4. VIBRAÇÃO / HAPTICS -->
        <div class="settings-section col">
          <div class="between">
            <div class="row" style="gap:8px">
              ${icon('activity', 15, 'primary')}
              <span class="small bold">Vibração Tátil</span>
            </div>
            ${statusBadgeHtml(!hasVibrate ? 'unsupported' : (hapticsOn ? 'granted' : 'off'))}
          </div>
          <div class="tiny muted">Pulso tátil leve ao marcar tarefas, trocar etapas e encerrar o cronômetro.</div>
          <div class="between">
            <span class="tiny dim">${hasVibrate ? 'Motor de vibração disponível' : 'Indisponível neste dispositivo'}</span>
            ${hasVibrate ? `
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-xs btn-ghost" data-action="perm-test-haptic">Testar</button>
                <button type="button" class="btn btn-xs ${hapticsOn ? 'btn-cyan' : 'btn-ghost'}" data-action="perm-toggle-haptics">${hapticsOn ? 'ON' : 'OFF'}</button>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
  );
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'open-permissions-modal': (_, render) => {
    playSfx('click');
    openPermissionsModal(render);
  },
  'perm-req-notif': async (_, render) => {
    await requestNotificationPermissionDirect();
    openPermissionsModal(render);
  },
  'perm-recheck': async (_, render) => {
    const status = await checkNotificationPermission();
    toast(status === 'granted' ? 'Notificações liberadas!' : 'Ainda bloqueado nos ajustes do sistema.', status === 'granted' ? 'emerald' : 'amber');
    openPermissionsModal(render);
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
    openPermissionsModal(render);
  },
  'perm-toggle-haptics': (_, render) => {
    const cfg = ensurePermState();
    cfg.haptics = cfg.haptics === false;
    if (cfg.haptics) haptic('light');
    playSfx('click');
    saveState({ notify: false });
    openPermissionsModal(render);
  },
  'perm-test-haptic': () => {
    haptic('success');
    toast('Vibração testada!', '');
  }
};

export function handlePermissionsClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

// Pré-carrega status nativo silenciosamente no boot
if (typeof window !== 'undefined') {
  checkNotificationPermission().catch(() => {});
}
