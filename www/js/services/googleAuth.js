/**
 * Login com Google para a sincronização no Drive.
 *
 * - Android: login nativo (folha de contas do sistema) pelo plugin SocialLogin. Depois da
 *   primeira vez, o token é renovado sem mostrar nada (conta já autorizada).
 * - Web: Google Identity Services (janela do Google). Renovar exige um toque do usuário,
 *   porque o navegador bloqueia janelas abertas sem interação.
 *
 * O escopo drive.appdata só dá acesso a uma pasta oculta do próprio app no Drive:
 * o HollowOS não vê nenhum outro arquivo da pessoa.
 */
import { GOOGLE_WEB_CLIENT_ID } from '../config.js';
import { state } from '../state.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const WEB_SCOPES = `${DRIVE_SCOPE} openid email profile`;
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const DEFAULT_TTL_MS = 55 * 60 * 1000;

let gisLoadPromise = null;
let nativeReady = null;

/** ID OAuth em uso: o do app publicado ou, em instalações antigas, o que a pessoa configurou. */
export function googleClientId() {
  return GOOGLE_WEB_CLIENT_ID || String(state.driveClientId || '').trim();
}

export function isGoogleLoginConfigured() {
  return !!googleClientId();
}

function socialLoginPlugin() {
  const cap = window.Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  if (cap.Plugins?.SocialLogin) return cap.Plugins.SocialLogin;
  if (cap.isPluginAvailable?.('SocialLogin') && typeof cap.registerPlugin === 'function') {
    cap.Plugins.SocialLogin = cap.registerPlugin('SocialLogin');
    return cap.Plugins.SocialLogin;
  }
  return null;
}

export function usesNativeGoogleLogin() {
  return !!socialLoginPlugin();
}

/** Mensagem curta e humana para os erros mais comuns do login. */
function friendlyError(err) {
  const raw = String(err?.message || err?.error || err || '');
  const msg = raw.toLowerCase();
  if (/cancel|closed|popup_closed|user denied|access_denied|16:|12501/.test(msg)) return Object.assign(new Error('Login cancelado.'), { cancelled: true });
  if (/network|offline|failed to fetch|timeout|7:/.test(msg)) return new Error('Sem conexão. Tente de novo quando estiver online.');
  if (/popup|blocked/.test(msg)) return new Error('O navegador bloqueou a janela do Google. Permita pop-ups para este site.');
  if (/developer_error|10:|no credential|nocredential|invalid_client|origin/.test(msg)) {
    return new Error('O login com Google não está liberado para esta versão do app.');
  }
  return new Error(raw || 'Não foi possível entrar com o Google.');
}

/* -------------------- ANDROID (nativo) -------------------- */
async function ensureNativeReady(plugin) {
  if (!nativeReady) {
    nativeReady = plugin.initialize({ google: { webClientId: googleClientId(), mode: 'online' } })
      .catch((err) => { nativeReady = null; throw err; });
  }
  return nativeReady;
}

async function nativeSignIn({ silent }) {
  const plugin = socialLoginPlugin();
  await ensureNativeReady(plugin);
  const res = await plugin.login({
    provider: 'google',
    options: {
      scopes: [DRIVE_SCOPE],
      style: 'bottom',
      // Silencioso: só a conta já usada no app, escolhida sozinha.
      filterByAuthorizedAccounts: silent,
      autoSelectEnabled: silent
    }
  });
  const r = res?.result || {};
  const token = r.accessToken?.token;
  if (!token) throw new Error('O Google não liberou o acesso ao Drive.');
  const exp = Date.parse(r.accessToken?.expires || '');
  return {
    accessToken: token,
    expiresAt: Number.isFinite(exp) && exp > Date.now() ? exp : Date.now() + DEFAULT_TTL_MS,
    account: {
      email: r.profile?.email || '',
      name: r.profile?.name || r.profile?.givenName || '',
      picture: r.profile?.imageUrl || ''
    }
  };
}

/* -------------------- WEB (Google Identity Services) -------------------- */
function loadGisScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { gisLoadPromise = null; reject(new Error('network: sem conexão com o Google.')); };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

async function fetchWebProfile(token) {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return {};
    const p = await res.json();
    return { email: p.email || '', name: p.name || p.given_name || '', picture: p.picture || '' };
  } catch {
    return {};
  }
}

async function webSignIn({ hint }) {
  await loadGisScript();
  const resp = await new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId(),
      scope: WEB_SCOPES,
      hint: hint || undefined,
      callback: (r) => (r?.error ? reject(new Error(r.error_description || r.error)) : resolve(r)),
      error_callback: (e) => reject(new Error(e?.type || e?.message || 'popup_closed'))
    });
    // Conta já autorizada: o Google só confirma, sem pedir permissão de novo.
    client.requestAccessToken({ prompt: hint ? '' : 'select_account' });
  });
  return {
    accessToken: resp.access_token,
    expiresAt: Date.now() + (Number(resp.expires_in) || 3500) * 1000,
    account: await fetchWebProfile(resp.access_token)
  };
}

/* -------------------- API -------------------- */
/**
 * Entra com o Google e devolve { accessToken, expiresAt, account }.
 * silent=true só funciona no Android (conta já autorizada); na web devolve null.
 */
export async function signInWithGoogle({ silent = false, hint = '' } = {}) {
  if (!isGoogleLoginConfigured()) throw new Error('O login com Google não está liberado para esta versão do app.');
  const native = usesNativeGoogleLogin();
  if (silent && !native) return null;
  try {
    return native ? await nativeSignIn({ silent }) : await webSignIn({ hint });
  } catch (err) {
    if (silent) return null;
    throw friendlyError(err);
  }
}

export async function signOutOfGoogle(accessToken) {
  try {
    const plugin = socialLoginPlugin();
    if (plugin) {
      await plugin.logout({ provider: 'google' });
    } else if (accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(accessToken, () => {});
    }
  } catch {
    /* sair localmente vale mesmo se o Google não responder */
  }
}
