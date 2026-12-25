import { state } from '../state.js';
import { safeImageUrl } from '../utils.js';

/**
 * Gerador Procedural de Wallpaper Topográfico (Marching Squares sobre ruído 2D suave)
 * + Presets curados para Modo Glass + Gradiente Sutil, Cor Sólida e Imagem Personalizada.
 */

export const WALLPAPER_PRESETS = [
  {
    id: 'obsidian-mesh',
    name: 'Obsidian',
    tagline: 'Escuro',
    mode: 'dark',
    bg: 'radial-gradient(ellipse 80% 60% at 15% 15%, rgba(64, 234, 196, 0.28), transparent 60%), radial-gradient(ellipse 70% 60% at 88% 82%, rgba(43, 149, 232, 0.26), transparent 62%), radial-gradient(circle at 55% 45%, rgba(255, 255, 255, 0.04), transparent 50%), linear-gradient(145deg, #040608 0%, #0b1017 52%, #050507 100%)'
  },
  {
    id: 'cyber-dusk',
    name: 'Dusk',
    tagline: 'Índigo',
    mode: 'dark',
    bg: 'radial-gradient(ellipse 75% 58% at 22% 18%, rgba(255, 92, 184, 0.30), transparent 62%), radial-gradient(ellipse 72% 62% at 82% 78%, rgba(99, 102, 241, 0.32), transparent 64%), linear-gradient(155deg, #09050e 0%, #130b20 50%, #06060b 100%)'
  },
  {
    id: 'solar-amber',
    name: 'Solar',
    tagline: 'Âmbar',
    mode: 'dark',
    bg: 'radial-gradient(ellipse 72% 55% at 80% 18%, rgba(248, 205, 0, 0.26), transparent 58%), radial-gradient(ellipse 68% 60% at 18% 84%, rgba(251, 146, 60, 0.24), transparent 62%), linear-gradient(145deg, #0b0905 0%, #171209 50%, #070605 100%)'
  },
  {
    id: 'emerald-signal',
    name: 'Forest',
    tagline: 'Verde',
    mode: 'dark',
    bg: 'radial-gradient(ellipse 75% 60% at 18% 82%, rgba(52, 211, 153, 0.28), transparent 62%), radial-gradient(ellipse 68% 54% at 84% 20%, rgba(16, 185, 129, 0.22), transparent 60%), linear-gradient(155deg, #030a07 0%, #091c15 52%, #040806 100%)'
  },
  {
    id: 'sky-mist',
    name: 'Sky Mist',
    tagline: 'Claro',
    mode: 'light',
    bg: 'radial-gradient(ellipse 80% 60% at 15% 15%, rgba(56, 189, 248, 0.28), transparent 60%), radial-gradient(ellipse 75% 62% at 86% 80%, rgba(45, 212, 191, 0.25), transparent 62%), radial-gradient(circle at 60% 30%, rgba(167, 139, 250, 0.14), transparent 55%), linear-gradient(155deg, #eef6fb 0%, #f8fafc 52%, #e6f2f5 100%)'
  },
  {
    id: 'paper-mist',
    name: 'Paper',
    tagline: 'Claro',
    mode: 'light',
    bg: 'radial-gradient(ellipse 78% 58% at 18% 18%, rgba(24, 122, 196, 0.20), transparent 62%), radial-gradient(ellipse 70% 60% at 85% 80%, rgba(232, 194, 74, 0.22), transparent 62%), linear-gradient(155deg, #f3efe6 0%, #faf8f3 55%, #ebe4d7 100%)'
  },
  {
    id: 'sage-morning',
    name: 'Sage',
    tagline: 'Claro',
    mode: 'light',
    bg: 'radial-gradient(ellipse 76% 58% at 20% 22%, rgba(16, 185, 129, 0.22), transparent 60%), radial-gradient(ellipse 72% 60% at 84% 78%, rgba(14, 165, 233, 0.18), transparent 62%), linear-gradient(155deg, #edf6f1 0%, #f7fbf9 54%, #e5f0ec 100%)'
  }
];

function hash2d(x, y, seed) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smoothstep(x - xi);
  const yf = smoothstep(y - yi);

  const a = hash2d(xi, yi, seed);
  const b = hash2d(xi + 1, yi, seed);
  const c = hash2d(xi, yi + 1, seed);
  const d = hash2d(xi + 1, yi + 1, seed);

  const top = a + (b - a) * xf;
  const bot = c + (d - c) * xf;
  return top + (bot - top) * yf;
}

function fbm(x, y, seed) {
  let val = 0;
  let amp = 0.56;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 19);
    freq *= 2.02;
    amp *= 0.46;
  }
  return val;
}

function lerpEdge(v1, v2, level) {
  const denom = v2 - v1;
  if (Math.abs(denom) < 1e-6) return 0.5;
  return Math.max(0, Math.min(1, (level - v1) / denom));
}

function renderTopographicCanvas(canvas, cfg) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  const dpr = w <= 720 ? 1 : Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const style = getComputedStyle(document.documentElement);
  const primary = style.getPropertyValue('--primary').trim() || '#40eac4';
  const isLight = document.documentElement.getAttribute('data-mode') === 'light';

  const seed = Number(cfg.seed) || 42;
  const levels = Math.max(6, Math.min(20, Number(cfg.levels) || 12));
  const opacity = Math.max(0.04, Math.min(0.45, Number(cfg.opacity) || 0.16));
  const cell = w < 720 ? 16 : 18;
  const cols = Math.ceil(w / cell) + 2;
  const rows = Math.ceil(h / cell) + 2;
  const scale = 0.0024;

  // Calcula campo de elevação suave
  const field = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      field[r * cols + c] = fbm(c * cell * scale, r * cell * scale, seed);
    }
  }

  // Marching Squares para curvas de nível contínuas e orgânicas
  for (let li = 1; li < levels; li++) {
    const level = 0.16 + (li / levels) * 0.68;
    const isMajor = li % 3 === 0;

    ctx.beginPath();
    ctx.strokeStyle = isMajor ? primary : (isLight ? '#222222' : '#d6e2e0');
    ctx.globalAlpha = isMajor ? opacity * 1.15 : opacity * 0.55;
    ctx.lineWidth = isMajor ? 1.15 : 0.65;

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const v0 = field[r * cols + c];
        const v1 = field[r * cols + (c + 1)];
        const v2 = field[(r + 1) * cols + (c + 1)];
        const v3 = field[(r + 1) * cols + c];

        const idx =
          (v0 >= level ? 8 : 0) |
          (v1 >= level ? 4 : 0) |
          (v2 >= level ? 2 : 0) |
          (v3 >= level ? 1 : 0);

        if (idx === 0 || idx === 15) continue;

        const x = c * cell;
        const y = r * cell;
        const top = [x + lerpEdge(v0, v1, level) * cell, y];
        const right = [x + cell, y + lerpEdge(v1, v2, level) * cell];
        const bot = [x + lerpEdge(v3, v2, level) * cell, y + cell];
        const left = [x, y + lerpEdge(v0, v3, level) * cell];

        const segs = [];
        switch (idx) {
          case 1: case 14: segs.push([left, bot]); break;
          case 2: case 13: segs.push([bot, right]); break;
          case 3: case 12: segs.push([left, right]); break;
          case 4: case 11: segs.push([top, right]); break;
          case 5: segs.push([left, top], [bot, right]); break;
          case 6: case 9: segs.push([top, bot]); break;
          case 7: case 8: segs.push([left, top]); break;
          case 10: segs.push([top, right], [left, bot]); break;
        }

        for (const [pA, pB] of segs) {
          ctx.moveTo(pA[0], pA[1]);
          ctx.lineTo(pB[0], pB[1]);
        }
      }
    }
    ctx.stroke();
  }

  // Coordenadas sutis nos cantos (estética cartográfica real)
  ctx.globalAlpha = opacity * 1.1;
  ctx.fillStyle = primary;
  ctx.font = '10px "IBM Plex Mono", monospace';
  const lat = (20 + (seed % 15)).toFixed(2);
  const lon = (40 + ((seed * 3) % 18)).toFixed(2);
  ctx.fillText(`ELEV // ${lat}°S ${lon}°W`, 18, h - 18);
  ctx.fillText(`CONTOUR ${levels}M`, w - 104, h - 18);
  ctx.globalAlpha = 1;
}

export function applyWallpaper() {
  const canvas = document.getElementById('bg-wallpaper');
  const imgLayer = document.getElementById('bg-wallpaper-img');
  const scrimLayer = document.getElementById('bg-scrim');
  const noiseLayer = document.getElementById('bg-noise');
  if (!canvas || !imgLayer) return;

  const wp = state.ui.wallpaper || { mode: 'topo', preset: 'obsidian-mesh', seed: 42, levels: 12, opacity: 0.16, imageUrl: '', dim: 0.56 };
  const isGlass = state.ui.surface === 'glass';
  const glass = state.ui.glass || {};
  const scrimVal = Math.max(0.10, Math.min(0.92, Number(glass.scrim ?? wp.dim ?? 0.56)));

  canvas.classList.add('hidden');
  imgLayer.classList.add('hidden');
  imgLayer.style.background = '';
  imgLayer.style.backgroundImage = '';
  imgLayer.style.backgroundSize = '';
  if (scrimLayer) scrimLayer.classList.add('hidden');

  document.documentElement.setAttribute('data-wallpaper', wp.mode || 'topo');
  document.documentElement.style.setProperty('--scrim-opacity', String(scrimVal));

  if (wp.mode === 'topo') {
    canvas.classList.remove('hidden');
    renderTopographicCanvas(canvas, wp);
  } else if (wp.mode === 'preset') {
    const isLight = document.documentElement.getAttribute('data-mode') === 'light';
    let preset = WALLPAPER_PRESETS.find(p => p.id === wp.preset);
    // No modo claro + Glass, evita fundo preto escuro por trás de vidro branco (fica feio/barrento)
    if (isLight && isGlass && (!preset || preset.mode !== 'light')) {
      preset = WALLPAPER_PRESETS.find(p => p.id === 'sky-mist') || WALLPAPER_PRESETS.find(p => p.mode === 'light');
    }
    if (!preset) preset = WALLPAPER_PRESETS[0];
    if (preset) {
      imgLayer.classList.remove('hidden');
      imgLayer.style.background = preset.bg;
      if (preset.bgSize) imgLayer.style.backgroundSize = preset.bgSize;
      if (scrimLayer) scrimLayer.classList.remove('hidden');
    }
  } else if (wp.mode === 'image' && wp.imageUrl) {
    const safeUrl = safeImageUrl(wp.imageUrl);
    if (safeUrl) {
      imgLayer.classList.remove('hidden');
      imgLayer.style.backgroundImage = `url("${safeUrl}")`;
      imgLayer.style.backgroundSize = 'cover';
      if (scrimLayer) scrimLayer.classList.remove('hidden');
    }
  }

  if (noiseLayer) {
    // Desativa filtro SVG feTurbulence no mobile para evitar repaints pesados durante scroll
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 720;
    const showNoise = !isMobile && isGlass && glass.noise !== false;
    noiseLayer.classList.toggle('hidden', !showNoise);
  }
}

let resizeTimer = null;
let lastWpWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => {
    // Ignora mudanças apenas de altura (barra de endereço / teclado virtual no mobile)
    if (Math.abs(window.innerWidth - lastWpWidth) < 24) return;
    lastWpWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if ((state.ui.wallpaper?.mode || 'topo') === 'topo') {
        applyWallpaper();
      }
    }, 240);
  }, { passive: true });
}
