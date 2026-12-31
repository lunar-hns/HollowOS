import { state } from '../state.js';
import { safeImageUrl } from '../utils.js';

/**
 * Motor de Fundos do App:
 * - Criador Personalizável (mesh, aurora, linear, radial, anéis + 3 cores + ângulo + padrões em canvas)
 * - Presets curados para Modo Glass e Sólido
 * - Gerador Procedural de Relevo Topográfico (Marching Squares)
 * - Imagem (galeria ou URL online) e Cor Sólida
 */

export const DEFAULT_CUSTOM_WALLPAPER = {
  style: 'mesh', // 'mesh' | 'aurora' | 'linear' | 'radial' | 'rings'
  c1: '#0c2832',
  c2: '#1f4d5e',
  c3: '#070b10',
  angle: 140,
  pattern: 'none', // 'none' | 'topo' | 'grid' | 'dots' | 'waves' | 'stars'
  patternOpacity: 0.16,
  seed: 42
};

export const CUSTOM_WALLPAPER_STYLES = [
  { id: 'mesh', label: 'Mesh' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
  { id: 'rings', label: 'Anéis' }
];

export const CUSTOM_WALLPAPER_PATTERNS = [
  { id: 'none', label: 'Limpo' },
  { id: 'topo', label: 'Relevo' },
  { id: 'grid', label: 'Grade' },
  { id: 'dots', label: 'Pontos' },
  { id: 'waves', label: 'Ondas' },
  { id: 'stars', label: 'Estrelas' }
];

export const CUSTOM_WALLPAPER_PALETTES = [
  { id: 'mint-night', name: 'Menta Noite', c1: '#155e63', c2: '#1b3a6b', c3: '#060a0f', style: 'mesh' },
  { id: 'sakura-dusk', name: 'Sakura', c1: '#831843', c2: '#4c1d95', c3: '#0d0714', style: 'aurora' },
  { id: 'ocean-deep', name: 'Oceano', c1: '#0369a1', c2: '#0f766e', c3: '#040c14', style: 'mesh' },
  { id: 'sunset-warm', name: 'Entardecer', c1: '#b45309', c2: '#9f1239', c3: '#10080a', style: 'linear' },
  { id: 'forest-mist', name: 'Bosque', c1: '#065f46', c2: '#15803d', c3: '#040b08', style: 'aurora' },
  { id: 'violet-orbit', name: 'Órbita', c1: '#6d28d9', c2: '#0284c7', c3: '#080714', style: 'rings' },
  { id: 'sky-paper', name: 'Névoa Clara', c1: '#bae6fd', c2: '#d8b4fe', c3: '#f4f8fb', style: 'mesh' },
  { id: 'sand-gold', name: 'Areia Clara', c1: '#fde68a', c2: '#fbcfe8', c3: '#faf7f2', style: 'aurora' }
];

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

function validHex(c, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(c || '').trim()) ? String(c).trim() : fallback;
}

export function normalizeCustomWallpaper(raw = {}) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const style = CUSTOM_WALLPAPER_STYLES.some((s) => s.id === c.style) ? c.style : DEFAULT_CUSTOM_WALLPAPER.style;
  const pattern = CUSTOM_WALLPAPER_PATTERNS.some((p) => p.id === c.pattern) ? c.pattern : DEFAULT_CUSTOM_WALLPAPER.pattern;
  return {
    style,
    c1: validHex(c.c1, DEFAULT_CUSTOM_WALLPAPER.c1),
    c2: validHex(c.c2, DEFAULT_CUSTOM_WALLPAPER.c2),
    c3: validHex(c.c3, DEFAULT_CUSTOM_WALLPAPER.c3),
    angle: Math.max(0, Math.min(360, Math.round(Number(c.angle ?? DEFAULT_CUSTOM_WALLPAPER.angle) || 0))),
    pattern,
    patternOpacity: Math.max(0.05, Math.min(0.4, Number(c.patternOpacity ?? DEFAULT_CUSTOM_WALLPAPER.patternOpacity) || 0.16)),
    seed: Math.max(1, Math.round(Number(c.seed ?? DEFAULT_CUSTOM_WALLPAPER.seed) || 42))
  };
}

/** Converte configuração do Criador de Fundos em CSS multi-camada rico. */
export function buildCustomWallpaperCss(raw = {}) {
  const { style, c1, c2, c3, angle } = normalizeCustomWallpaper(raw);
  if (style === 'linear') {
    return `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 52%, ${c3} 100%)`;
  }
  if (style === 'radial') {
    return `radial-gradient(circle at 28% 24%, ${c1} 0%, ${c2} 48%, ${c3} 100%)`;
  }
  if (style === 'aurora') {
    return `radial-gradient(ellipse 90% 48% at 20% 12%, ${c1}cc, transparent 62%), radial-gradient(ellipse 85% 52% at 84% 26%, ${c2}bb, transparent 65%), radial-gradient(ellipse 75% 45% at 48% 92%, ${c1}66, transparent 60%), linear-gradient(${angle}deg, ${c3} 0%, ${c3} 100%)`;
  }
  if (style === 'rings') {
    return `repeating-radial-gradient(circle at 50% 42%, ${c1}44 0px, ${c1}44 2px, transparent 2px, transparent 42px), radial-gradient(circle at 22% 22%, ${c1}99, transparent 58%), radial-gradient(circle at 80% 78%, ${c2}99, transparent 60%), linear-gradient(${angle}deg, ${c3} 0%, ${c3} 100%)`;
  }
  // mesh (padrão)
  return `radial-gradient(ellipse 78% 62% at 16% 18%, ${c1}dd, transparent 62%), radial-gradient(ellipse 74% 62% at 84% 82%, ${c2}dd, transparent 64%), radial-gradient(circle at 54% 44%, ${c1}40, transparent 52%), linear-gradient(${angle}deg, ${c3} 0%, ${c3} 100%)`;
}

/** Devolve o CSS inline de preview para miniaturas (Configurações e Studio). */
export function wallpaperPreviewCss(wp = {}) {
  const mode = wp?.mode || 'topo';
  if (mode === 'custom') return buildCustomWallpaperCss(wp.custom);
  if (mode === 'preset') {
    const p = WALLPAPER_PRESETS.find((x) => x.id === wp.preset) || WALLPAPER_PRESETS[0];
    return p.bg;
  }
  if (mode === 'image' && wp.imageUrl) {
    const safe = safeImageUrl(wp.imageUrl);
    if (safe) return `url("${safe}") center/cover no-repeat`;
  }
  if (mode === 'solid') return 'var(--bg)';
  return 'radial-gradient(circle at 25% 25%, rgba(64,234,196,0.22), transparent 58%), linear-gradient(145deg, #0b1016, #141d26)';
}

function hash2d(x, y, seed) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smootherstep(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smootherstep(x - xi);
  const yf = smootherstep(y - yi);

  const a = hash2d(xi, yi, seed);
  const b = hash2d(xi + 1, yi, seed);
  const c = hash2d(xi, yi + 1, seed);
  const d = hash2d(xi + 1, yi + 1, seed);

  const top = a + (b - a) * xf;
  const bot = c + (d - c) * xf;
  return top + (bot - top) * yf;
}

function fbm(x, y, seed) {
  return (
    0.68 * valueNoise(x, y, seed) +
    0.32 * valueNoise(x * 2.0, y * 2.0, seed + 19)
  );
}

function lerpEdge(v1, v2, level) {
  const denom = v2 - v1;
  if (Math.abs(denom) < 1e-6) return 0.5;
  return Math.max(0, Math.min(1, (level - v1) / denom));
}

function setupCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

/** Encadeia segmentos soltos do Marching Squares em polilinhas contínuas para suavização Bézier. */
export function chainContourSegments(segs) {
  if (!Array.isArray(segs) || !segs.length) return [];
  const key = (pt) => `${Math.round(pt[0] * 2)},${Math.round(pt[1] * 2)}`;
  const adj = new Map();
  const used = new Uint8Array(segs.length);

  for (let i = 0; i < segs.length; i++) {
    const [a, b] = segs[i];
    const ka = key(a);
    const kb = key(b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka).push(i);
    adj.get(kb).push(i);
  }

  const nextEdge = (k) => {
    const list = adj.get(k);
    if (!list) return -1;
    for (let j = 0; j < list.length; j++) {
      if (!used[list[j]]) return list[j];
    }
    return -1;
  };

  const chains = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts = [segs[i][0], segs[i][1]];

    // Estende para frente
    while (true) {
      const k = key(pts[pts.length - 1]);
      const ei = nextEdge(k);
      if (ei < 0) break;
      used[ei] = 1;
      const [a, b] = segs[ei];
      pts.push(key(a) === k ? b : a);
    }

    // Estende para trás
    const prefix = [];
    while (true) {
      const k = key(prefix.length ? prefix[prefix.length - 1] : pts[0]);
      const ei = nextEdge(k);
      if (ei < 0) break;
      used[ei] = 1;
      const [a, b] = segs[ei];
      prefix.push(key(a) === k ? b : a);
    }

    if (prefix.length) {
      prefix.reverse();
      chains.push(prefix.concat(pts));
    } else {
      chains.push(pts);
    }
  }
  return chains;
}

function strokeSmoothChain(ctx, pts) {
  const n = pts.length;
  if (n < 2) return;
  if (n === 2) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    return;
  }
  const closed = Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) < 1.5;
  if (closed && n >= 4) {
    const startX = (pts[n - 2][0] + pts[0][0]) / 2;
    const startY = (pts[n - 2][1] + pts[0][1]) / 2;
    ctx.moveTo(startX, startY);
    for (let i = 0; i < n - 1; i++) {
      const cur = pts[i];
      const next = pts[(i + 1) % (n - 1)];
      ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + next[0]) / 2, (cur[1] + next[1]) / 2);
    }
    ctx.closePath();
    return;
  }
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < n - 1; i++) {
    const midX = (pts[i][0] + pts[i + 1][0]) / 2;
    const midY = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], midX, midY);
  }
  ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
}

function renderTopographicCanvas(canvas, cfg) {
  const env = setupCanvas(canvas);
  if (!env) return;
  const { ctx, w, h } = env;

  const style = getComputedStyle(document.documentElement);
  const primary = style.getPropertyValue('--primary').trim() || '#40eac4';
  const isLight = document.documentElement.getAttribute('data-mode') === 'light';

  const seed = Number(cfg.seed) || 42;
  const levels = Math.max(6, Math.min(20, Number(cfg.levels) || 12));
  const opacity = Math.max(0.04, Math.min(0.45, Number(cfg.opacity) || 0.16));
  const cell = w < 720 ? 11 : 13;
  const cols = Math.ceil(w / cell) + 2;
  const rows = Math.ceil(h / cell) + 2;
  const scale = 0.0021;

  const field = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      field[r * cols + c] = fbm(c * cell * scale, r * cell * scale, seed);
    }
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let li = 1; li < levels; li++) {
    const level = 0.16 + (li / levels) * 0.68;
    const isMajor = li % 3 === 0;
    const segs = [];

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
      }
    }

    if (!segs.length) continue;
    const chains = chainContourSegments(segs);
    ctx.beginPath();
    ctx.strokeStyle = isMajor ? primary : (isLight ? '#222222' : '#d6e2e0');
    ctx.globalAlpha = isMajor ? opacity * 1.15 : opacity * 0.55;
    ctx.lineWidth = isMajor ? 1.25 : 0.72;
    for (const chain of chains) strokeSmoothChain(ctx, chain);
    ctx.stroke();
  }

  ctx.globalAlpha = opacity * 1.1;
  ctx.fillStyle = primary;
  ctx.font = '10px "IBM Plex Mono", monospace';
  const lat = (20 + (seed % 15)).toFixed(2);
  const lon = (40 + ((seed * 3) % 18)).toFixed(2);
  ctx.fillText(`ELEV // ${lat}°S ${lon}°W`, 18, h - 18);
  ctx.fillText(`CONTOUR ${levels}M`, w - 104, h - 18);
  ctx.globalAlpha = 1;
}

function renderPatternCanvas(canvas, custom) {
  if (custom.pattern === 'topo') {
    renderTopographicCanvas(canvas, { seed: custom.seed, levels: 11, opacity: custom.patternOpacity });
    return;
  }
  const env = setupCanvas(canvas);
  if (!env) return;
  const { ctx, w, h } = env;
  const isLight = document.documentElement.getAttribute('data-mode') === 'light';
  const ink = isLight ? '#0f172a' : '#ffffff';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.globalAlpha = custom.patternOpacity;

  if (custom.pattern === 'grid') {
    const step = 34;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 0; y <= h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  } else if (custom.pattern === 'dots') {
    const step = 26;
    for (let y = step / 2; y < h; y += step) {
      for (let x = step / 2; x < w; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (custom.pattern === 'waves') {
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const rows = Math.ceil(h / 46) + 2;
    for (let r = 0; r < rows; r++) {
      const baseY = r * 46;
      const pts = [];
      for (let x = 0; x <= w + 24; x += 24) {
        pts.push([x, baseY + Math.sin(x * 0.014 + r * 0.8 + custom.seed) * 14]);
      }
      ctx.beginPath();
      strokeSmoothChain(ctx, pts);
      ctx.stroke();
    }
  } else if (custom.pattern === 'stars') {
    const count = Math.min(180, Math.round((w * h) / 6000));
    for (let i = 0; i < count; i++) {
      const x = hash2d(i, 1, custom.seed) * w;
      const y = hash2d(1, i, custom.seed + 7) * h;
      const r = 0.7 + hash2d(i, i, custom.seed + 13) * 1.9;
      ctx.globalAlpha = custom.patternOpacity * (0.45 + hash2d(i, 3, custom.seed) * 0.9);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function applyWallpaper() {
  const canvas = document.getElementById('bg-wallpaper');
  const imgLayer = document.getElementById('bg-wallpaper-img');
  const scrimLayer = document.getElementById('bg-scrim');
  const noiseLayer = document.getElementById('bg-noise');
  if (!canvas || !imgLayer) return;

  const wp = state.ui.wallpaper || { mode: 'topo', preset: 'obsidian-mesh', seed: 42, levels: 12, opacity: 0.16, imageUrl: '', dim: 0.28 };
  const isGlass = state.ui.surface === 'glass';
  const glass = state.ui.glass || {};
  const rawScrim = Math.max(0, Math.min(0.85, Number(glass.scrim ?? wp.dim ?? 0.28)));
  const effectiveScrim = (wp.mode === 'custom' || wp.mode === 'preset') ? Number((rawScrim * 0.45).toFixed(2)) : rawScrim;

  canvas.classList.add('hidden');
  imgLayer.classList.add('hidden');
  imgLayer.style.background = '';
  imgLayer.style.backgroundImage = '';
  imgLayer.style.backgroundSize = '';
  if (scrimLayer) scrimLayer.classList.add('hidden');

  document.documentElement.setAttribute('data-wallpaper', wp.mode || 'topo');
  document.documentElement.style.setProperty('--scrim-opacity', String(effectiveScrim));

  if (wp.mode === 'custom') {
    const custom = normalizeCustomWallpaper(wp.custom);
    imgLayer.classList.remove('hidden');
    imgLayer.style.background = buildCustomWallpaperCss(custom);
    if (scrimLayer) scrimLayer.classList.remove('hidden');
    if (custom.pattern !== 'none') {
      canvas.classList.remove('hidden');
      renderPatternCanvas(canvas, custom);
    }
  } else if (wp.mode === 'topo') {
    canvas.classList.remove('hidden');
    renderTopographicCanvas(canvas, wp);
  } else if (wp.mode === 'preset') {
    const isLight = document.documentElement.getAttribute('data-mode') === 'light';
    let preset = WALLPAPER_PRESETS.find((p) => p.id === wp.preset);
    if (isLight && isGlass && (!preset || preset.mode !== 'light')) {
      preset = WALLPAPER_PRESETS.find((p) => p.id === 'sky-mist') || WALLPAPER_PRESETS.find((p) => p.mode === 'light');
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
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 720;
    const showNoise = !isMobile && isGlass && glass.noise !== false;
    noiseLayer.classList.toggle('hidden', !showNoise);
  }
}

let resizeTimer = null;
let lastWpWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - lastWpWidth) < 24) return;
    lastWpWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const m = state.ui.wallpaper?.mode || 'topo';
      if (m === 'topo' || (m === 'custom' && (state.ui.wallpaper?.custom?.pattern || 'none') !== 'none')) {
        applyWallpaper();
      }
    }, 240);
  }, { passive: true });
}
