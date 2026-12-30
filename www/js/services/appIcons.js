/**
 * Personalizador do ícone do app (Web/PWA + Android nativo via AppIconPlugin / activity-alias).
 * Cada preset combina fundo, brilho e cor do símbolo HollowOS; no Android troca o ícone real da tela inicial.
 */
import { esc } from '../utils.js';

export const HOLLOW_MARK_PATH = 'M106 256a150 150 0 1 0 300 0a150 150 0 1 0 -300 0Z M188 244a92 92 0 1 0 184 0a92 92 0 1 0 -184 0Z M256 244a24 24 0 1 0 48 0a24 24 0 1 0 -48 0Z';

export const APP_ICONS = [
  {
    id: 'default',
    alias: 'LauncherDefault',
    label: 'Obsidian',
    sub: 'Padrão ciano',
    bg: '#090e12',
    bg2: '#13262e',
    fg: '#40eac4',
    ring: '#40eac4'
  },
  {
    id: 'light',
    alias: 'LauncherLight',
    label: 'Claro',
    sub: 'Minimalista claro',
    bg: '#f4f7fb',
    bg2: '#dce5f0',
    fg: '#0f172a',
    ring: '#334155'
  },
  {
    id: 'mono',
    alias: 'LauncherMono',
    label: 'Mono',
    sub: 'Preto e branco',
    bg: '#0a0a0c',
    bg2: '#1c1c22',
    fg: '#f4f4f6',
    ring: '#a1a1aa'
  },
  {
    id: 'violet',
    alias: 'LauncherViolet',
    label: 'Ametista',
    sub: 'Roxo neon',
    bg: '#110a22',
    bg2: '#26144a',
    fg: '#a78bfa',
    ring: '#c4b5fd'
  },
  {
    id: 'ember',
    alias: 'LauncherEmber',
    label: 'Brasa',
    sub: 'Coral intenso',
    bg: '#1c0a0e',
    bg2: '#38121c',
    fg: '#fb7185',
    ring: '#fda4af'
  },
  {
    id: 'gold',
    alias: 'LauncherGold',
    label: 'Ouro',
    sub: 'Âmbar metálico',
    bg: '#161106',
    bg2: '#30220a',
    fg: '#fbbf24',
    ring: '#fcd34d'
  },
  {
    id: 'emerald',
    alias: 'LauncherEmerald',
    label: 'Esmeralda',
    sub: 'Verde profundo',
    bg: '#061812',
    bg2: '#0f3326',
    fg: '#34d399',
    ring: '#6ee7b7'
  },
  {
    id: 'sky',
    alias: 'LauncherSky',
    label: 'Oceano',
    sub: 'Azul celeste',
    bg: '#071320',
    bg2: '#102b47',
    fg: '#38bdf8',
    ring: '#7dd3fc'
  }
];

export function getAppIconById(id) {
  return APP_ICONS.find((it) => it.id === id) || APP_ICONS[0];
}

/** Gera o SVG completo do ícone (usado no preview em Aparência, tela inicial simulada e favicon). */
export function buildAppIconSvg(id, { size = 64, rounded = true } = {}) {
  const ic = getAppIconById(id);
  const gid = `hwic_${ic.id}`;
  const rx = rounded ? 116 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
    <defs>
      <radialGradient id="${gid}" cx="50%" cy="28%" r="76%">
        <stop offset="0%" stop-color="${ic.bg2}"/>
        <stop offset="100%" stop-color="${ic.bg}"/>
      </radialGradient>
    </defs>
    <rect width="512" height="512" rx="${rx}" fill="url(#${gid})"/>
    <g transform="translate(256 256) scale(0.76) translate(-256 -256)">
      <path fill="${ic.fg}" fill-rule="evenodd" d="${HOLLOW_MARK_PATH}"/>
    </g>
  </svg>`;
}

export function renderAppIconPreview(id, size = 48) {
  const ic = getAppIconById(id);
  return `<span class="app-icon-art" style="width:${size}px;height:${size}px" aria-hidden="true">${buildAppIconSvg(ic.id, { size, rounded: true })}</span>`;
}

export function buildFaviconDataUrl(id) {
  const svg = buildAppIconSvg(id, { size: 192, rounded: true }).replace(/\s+/g, ' ').trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Atualiza o favicon do navegador/PWA e variáveis visuais da marca dentro do app. */
export function applyAppIconWeb(id) {
  const ic = getAppIconById(id);
  if (typeof document === 'undefined') return ic;
  const href = buildFaviconDataUrl(ic.id);
  let link = document.querySelector('link[rel="icon"]');
  if (!link && document.head) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (link) link.href = href;
  const apple = document.querySelector('link[rel="apple-touch-icon"]');
  if (apple) apple.href = href;
  document.documentElement?.style?.setProperty('--app-icon-fg', ic.fg);
  document.documentElement?.style?.setProperty('--app-icon-bg', ic.bg);
  return ic;
}

export function isNativeAppIconSupported() {
  return typeof window !== 'undefined'
    && Boolean(window.Capacitor?.isNativePlatform?.())
    && window.Capacitor?.getPlatform?.() === 'android'
    && Boolean(window.Capacitor?.Plugins?.AppIcon?.setIcon);
}

/** Aplica o ícone na Web/PWA e, quando no APK Android, troca o activity-alias real da tela inicial. */
export async function applyAppIcon(id) {
  const ic = applyAppIconWeb(id);
  if (!isNativeAppIconSupported()) {
    return { id: ic.id, label: ic.label, native: false, changed: true };
  }
  try {
    const res = await window.Capacitor.Plugins.AppIcon.setIcon({ id: ic.id });
    return { id: ic.id, label: ic.label, native: true, changed: res?.changed !== false };
  } catch (err) {
    return { id: ic.id, label: ic.label, native: false, changed: false, error: err?.message || String(err) };
  }
}

export function renderAppIconThumbCss(id) {
  const ic = getAppIconById(id);
  return `radial-gradient(circle at 50% 28%, ${esc(ic.bg2)}, ${esc(ic.bg)})`;
}
