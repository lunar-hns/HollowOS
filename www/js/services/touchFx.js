/**
 * Feedback de toque global (o CSS fica em css/motion.css).
 *
 * - `.tfx-ripple`: brilho discreto no ponto tocado.
 * - `.chk`: o check que acabou de ser marcado ganha pop + anel. Funciona com o morph e com telas
 *   recriadas por inteiro porque procura o check de novo depois do render(); abrir uma tela ou
 *   redesenhar não anima nada.
 *
 * Os dois ouvem na fase de captura e são passivos: não mudam o clique nem a navegação.
 */
import { motionOff } from './motion.js';

const GLOW_MS = 520;
const POP_MS = 480;
/** Atributos que identificam o mesmo botão depois do render (mesma ideia do foco em app.js). */
const KEY_ATTRS = ['data-action', 'data-id', 'data-tid', 'data-rid', 'data-mid', 'data-sid', 'data-key', 'data-idx', 'data-date', 'data-slot'];

function restartClass(el, cls, ms) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

function glowAt(e) {
  const el = e.target?.closest?.('.tfx-ripple');
  if (!el || motionOff()) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--tfx-x', `${Math.round(e.clientX - r.left)}px`);
  el.style.setProperty('--tfx-y', `${Math.round(e.clientY - r.top)}px`);
  restartClass(el, 'tfx-on', GLOW_MS);
}

const checkIn = (host) => (host.matches('.chk') ? host : host.querySelector('.chk'));

/** Seletor que reencontra o botão depois do render(), ou '' se ele não tem identidade estável. */
export function hostSelector(host) {
  const parts = KEY_ATTRS.filter((a) => host.hasAttribute(a)).map((a) => `[${a}="${CSS.escape(host.getAttribute(a))}"]`);
  return parts.length > 1 || (parts.length === 1 && host.id) ? `${host.id ? `#${CSS.escape(host.id)}` : ''}${parts.join('')}` : '';
}

function popCheck(e) {
  if (motionOff()) return;
  const host = e.target?.closest?.('[data-action]');
  if (!host || host.dataset.animateCheck === '1') return; // esse fluxo já anima (app.js)
  const chk = checkIn(host);
  if (!chk || chk.classList.contains('on')) return;
  const sel = hostSelector(host);
  requestAnimationFrame(() => {
    const again = (host.isConnected ? host : (sel && document.querySelector(sel))) || null;
    const now = again && checkIn(again);
    if (now?.classList.contains('on')) restartClass(now, 'chk-pop', POP_MS);
  });
}

let ready = false;
export function initTouchFx() {
  if (ready || typeof document === 'undefined') return;
  ready = true;
  document.addEventListener('pointerdown', glowAt, { capture: true, passive: true });
  document.addEventListener('click', popCheck, { capture: true, passive: true });
}
