/**
 * Estúdio do ícone / logo do app (Web/PWA + Android nativo via AppIconPlugin / activity-alias).
 * Cada estilo tem iluminação própria, anel orbital, gradiente na marca HollowOS e brilho sutil;
 * no Android troca o ícone real na tela inicial.
 */
import { esc } from '../utils.js';

export const HOLLOW_MARK_PATH = 'M106 256a150 150 0 1 0 300 0a150 150 0 1 0 -300 0Z M188 244a92 92 0 1 0 184 0a92 92 0 1 0 -184 0Z M256 244a24 24 0 1 0 48 0a24 24 0 1 0 -48 0Z';

export const APP_ICONS = [
  {
    id: 'default',
    alias: 'LauncherDefault',
    label: 'Obsidian Glow',
    sub: 'Ciano luminoso',
    bg: '#071015',
    bg2: '#13323d',
    glow: '#40eac4',
    fg: '#7cf7dc',
    fg2: '#22c9a6',
    ring: 'rgba(64, 234, 196, 0.34)',
    sheen: 'rgba(255, 255, 255, 0.14)',
    light: false
  },
  {
    id: 'light',
    alias: 'LauncherLight',
    label: 'Porcelana',
    sub: 'Claro arquitetônico',
    bg: '#e6edf6',
    bg2: '#ffffff',
    glow: '#94a3b8',
    fg: '#0f172a',
    fg2: '#334155',
    ring: 'rgba(15, 23, 42, 0.16)',
    sheen: 'rgba(255, 255, 255, 0.72)',
    light: true
  },
  {
    id: 'mono',
    alias: 'LauncherMono',
    label: 'Carbono Matte',
    sub: 'Preto puro + prata',
    bg: '#070709',
    bg2: '#1b1c24',
    glow: '#d4d4d8',
    fg: '#ffffff',
    fg2: '#a1a1aa',
    ring: 'rgba(255, 255, 255, 0.22)',
    sheen: 'rgba(255, 255, 255, 0.12)',
    light: false
  },
  {
    id: 'violet',
    alias: 'LauncherViolet',
    label: 'Eclipse Violeta',
    sub: 'Orquídea neon',
    bg: '#0e0720',
    bg2: '#31145c',
    glow: '#c084fc',
    fg: '#e9d5ff',
    fg2: '#a855f7',
    ring: 'rgba(192, 132, 252, 0.36)',
    sheen: 'rgba(233, 213, 255, 0.14)',
    light: false
  },
  {
    id: 'ember',
    alias: 'LauncherEmber',
    label: 'Solar Brasa',
    sub: 'Rubi & coral quente',
    bg: '#1b070c',
    bg2: '#4b1424',
    glow: '#fb7185',
    fg: '#fecdd3',
    fg2: '#f43f5e',
    ring: 'rgba(251, 113, 133, 0.36)',
    sheen: 'rgba(255, 228, 230, 0.14)',
    light: false
  },
  {
    id: 'gold',
    alias: 'LauncherGold',
    label: 'Ouro Real',
    sub: 'Bronze & champanhe',
    bg: '#140f05',
    bg2: '#3a280a',
    glow: '#fbbf24',
    fg: '#fef08a',
    fg2: '#eab308',
    ring: 'rgba(251, 191, 36, 0.38)',
    sheen: 'rgba(254, 249, 195, 0.16)',
    light: false
  },
  {
    id: 'emerald',
    alias: 'LauncherEmerald',
    label: 'Aurora Boreal',
    sub: 'Esmeralda & menta',
    bg: '#041710',
    bg2: '#0d3b2a',
    glow: '#34d399',
    fg: '#a7f3d0',
    fg2: '#10b981',
    ring: 'rgba(52, 211, 153, 0.36)',
    sheen: 'rgba(209, 250, 229, 0.14)',
    light: false
  },
  {
    id: 'sky',
    alias: 'LauncherSky',
    label: 'Prisma Oceano',
    sub: 'Safira & azul gelo',
    bg: '#051224',
    bg2: '#0e325c',
    glow: '#38bdf8',
    fg: '#bae6fd',
    fg2: '#0ea5e9',
    ring: 'rgba(56, 189, 248, 0.36)',
    sheen: 'rgba(224, 242, 254, 0.14)',
    light: false
  }
];

let svgUid = 0;

export function getAppIconById(id) {
  return APP_ICONS.find((it) => it.id === id) || APP_ICONS[0];
}

/** Gera SVG de alta definição com iluminação em camadas, anel sutil, brilho vítreo e marca em gradiente. */
export function buildAppIconSvg(id, { size = 64, rounded = true, shape = 'squircle' } = {}) {
  const ic = getAppIconById(id);
  const uid = `${ic.id}_${++svgUid}`;
  const rx = !rounded ? 0 : shape === 'circle' ? 256 : shape === 'square' ? 76 : 124;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bg_${uid}" x1="12%" y1="0%" x2="88%" y2="100%">
        <stop offset="0%" stop-color="${ic.bg2}"/>
        <stop offset="100%" stop-color="${ic.bg}"/>
      </linearGradient>
      <radialGradient id="gl_${uid}" cx="50%" cy="22%" r="64%">
        <stop offset="0%" stop-color="${ic.glow}" stop-opacity="${ic.light ? '0.24' : '0.34'}"/>
        <stop offset="100%" stop-color="${ic.glow}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="fg_${uid}" x1="18%" y1="12%" x2="82%" y2="88%">
        <stop offset="0%" stop-color="${ic.fg}"/>
        <stop offset="100%" stop-color="${ic.fg2}"/>
      </linearGradient>
      <linearGradient id="sh_${uid}" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${ic.sheen}"/>
        <stop offset="48%" stop-color="rgba(255,255,255,0)"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="${rx}" fill="url(#bg_${uid})"/>
    <rect width="512" height="512" rx="${rx}" fill="url(#gl_${uid})"/>
    <rect width="512" height="512" rx="${rx}" fill="url(#sh_${uid})"/>
    <circle cx="256" cy="256" r="196" fill="none" stroke="${ic.ring}" stroke-width="6"/>
    <g transform="translate(256 256) scale(0.70) translate(-256 -256)">
      <path fill="url(#fg_${uid})" fill-rule="evenodd" d="${HOLLOW_MARK_PATH}"/>
    </g>
  </svg>`;
}

export function renderAppIconPreview(id, size = 48, shape = 'squircle') {
  const ic = getAppIconById(id);
  const rad = shape === 'circle' ? '50%' : shape === 'square' ? '15%' : '24%';
  return `<span class="app-icon-art" style="width:${size}px;height:${size}px;border-radius:${rad};--ic-glow:${esc(ic.glow)}" aria-hidden="true">${buildAppIconSvg(ic.id, { size, rounded: true, shape })}</span>`;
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
  return `linear-gradient(145deg, ${esc(ic.bg2)}, ${esc(ic.bg)})`;
}
