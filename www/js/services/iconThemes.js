/**
 * Paletas harmônicas para ícones e seções do app, calibradas para contraste WCAG AA
 * tanto em temas escuros quanto claros. Módulo puro: sem DOM nem state.
 */

export const TONE_KEYS = [
  'emerald', 'teal', 'cyan', 'sky', 'indigo', 'violet',
  'pink', 'rose', 'orange', 'amber', 'gold', 'lime', 'slate'
];

export const ICON_PACKS = [
  { id: 'harmonioso', label: 'Harmonioso', desc: 'Tons análogos ao tema' },
  { id: 'tema', label: 'Só o tema', desc: 'Monocromático com o destaque' },
  { id: 'pastel', label: 'Pastel', desc: 'Cores acetinadas para fundo escuro' },
  { id: 'quente', label: 'Quente', desc: 'Âmbar, coral, ouro e terracota' },
  { id: 'frio', label: 'Frio', desc: 'Ciano, safira, menta e lavanda' },
  { id: 'vivas', label: 'Vivas', desc: '12 cores distintas de alto destaque' },
  { id: 'rainbow', label: 'Arco-íris da Paleta', desc: '12 cores em 360° harmonizadas ao tema' }
];

export const HOME_ICON_SLOTS = [
  { id: 'corpo', label: 'Corpo', ico: 'heart', defaultTone: 'rose' },
  { id: 'treino', label: 'Treino', ico: 'dumbbell', defaultTone: 'orange' },
  { id: 'dieta', label: 'Dieta', ico: 'utensils', defaultTone: 'lime' },
  { id: 'mente', label: 'Mente', ico: 'compass', defaultTone: 'teal' },
  { id: 'estudos', label: 'Estudos', ico: 'graduation', defaultTone: 'sky' },
  { id: 'projetos', label: 'Projetos', ico: 'folder', defaultTone: 'indigo' },
  { id: 'cadernos', label: 'Cadernos', ico: 'notebook', defaultTone: 'amber' },
  { id: 'biblioteca', label: 'Biblioteca', ico: 'book', defaultTone: 'violet' },
  { id: 'tarefas', label: 'Tarefas', ico: 'check', defaultTone: 'emerald' },
  { id: 'eu', label: 'Eu', ico: 'user', defaultTone: 'pink' },
  { id: 'organizacao', label: 'Organização', ico: 'archive', defaultTone: 'gold' },
  { id: 'ferramentas', label: 'Ferramentas', ico: 'sparkles', defaultTone: 'cyan' }
];

export const ICON_COLOR_SWATCHES = [
  '#5eead4', '#6ee7b7', '#7dd3fc', '#93c5fd',
  '#a5b4fc', '#c4b5fd', '#e879f9', '#f9a8d4',
  '#fda4af', '#fca5a5', '#fdba74', '#fcd34d',
  '#fde047', '#bef264', '#cbd5e1', '#e2e8f0'
];

const PACK_IDS = new Set(ICON_PACKS.map((p) => p.id));
const HEX_RE = /^#[0-9a-f]{6}$/i;

export function normalizeTonePack(raw) {
  if (raw === 'suaves' || !raw) return 'harmonioso';
  return PACK_IDS.has(raw) ? raw : 'harmonioso';
}

/* ---------- utilidades de cor (RGB / HSL / luminância WCAG) ---------- */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapHue = (h) => ((h % 360) + 360) % 360;

function hexToRgb(hex) {
  const clean = HEX_RE.test(String(hex || '').trim()) ? String(hex).trim() : '#3ee8c0';
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16)
  };
}

function rgbToHex({ r, g, b }) {
  const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToRgb({ h, s, l }) {
  const hn = wrapHue(h) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = ln * 255;
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return {
    r: hue2rgb(hn + 1 / 3) * 255,
    g: hue2rgb(hn) * 255,
    b: hue2rgb(hn - 1 / 3) * 255
  };
}

const hslHex = (h, s, l) => rgbToHex(hslToRgb({ h: wrapHue(h), s: clamp(s, 0, 100), l: clamp(l, 0, 100) }));

function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => {
    const n = v / 255;
    return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(hexA, hexB) {
  const la = luminance(hexA);
  const lb = luminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Ajusta apenas a luminosidade HSL da cor (preservando a matiz) até atingir contraste
 * WCAG >= minRatio em relação ao fundo bgHex.
 */
export function ensureWcagContrast(hex, bgHex, minRatio = 4.8) {
  const safeHex = HEX_RE.test(String(hex || '').trim()) ? String(hex).trim() : '#3ee8c0';
  const safeBg = HEX_RE.test(String(bgHex || '').trim()) ? String(bgHex).trim() : '#1a1d24';
  if (contrastRatio(safeHex, safeBg) >= minRatio) return safeHex;
  const { h, s, l } = rgbToHsl(hexToRgb(safeHex));
  const bgLum = luminance(safeBg);
  const lighten = bgLum < 0.4;
  let curL = l;
  for (let i = 0; i < 40; i++) {
    curL = lighten ? Math.min(96, curL + 2) : Math.max(8, curL - 2);
    const next = hslHex(h, s, curL);
    if (contrastRatio(next, safeBg) >= minRatio) return next;
    if ((lighten && curL >= 96) || (!lighten && curL <= 8)) return next;
  }
  return lighten ? '#f1f5f9' : '#0f172a';
}

/* ---------- paletas fixas curadas ---------- */
const FIXED_PACKS = {
  pastel: {
    emerald: '#7ee2b8', teal: '#7bd8d3', cyan: '#7fd7ea', sky: '#93cdfa',
    indigo: '#a8b7f7', violet: '#c4aff6', pink: '#efaed3', rose: '#f4a9b9',
    orange: '#f8be95', amber: '#f6cf8a', gold: '#ece08c', lime: '#b9e38a',
    slate: '#b9c6d8'
  },
  quente: {
    emerald: '#d8b46e', teal: '#e0a978', cyan: '#e8b98a', sky: '#ebb18d',
    indigo: '#d89b93', violet: '#d68c9b', pink: '#ee9db4', rose: '#f28b9a',
    orange: '#f7a26a', amber: '#f5be6b', gold: '#edd274', lime: '#c9cc72',
    slate: '#c9bcb2'
  },
  frio: {
    emerald: '#6bd8b7', teal: '#5fd4cc', cyan: '#64d2eb', sky: '#7fc4fb',
    indigo: '#93a9f7', violet: '#b29df7', pink: '#c8a6ee', rose: '#bca9dc',
    orange: '#98c2e3', amber: '#95cce0', gold: '#8dd4c8', lime: '#8fdcb1',
    slate: '#aab9cd'
  },
  vivas: {
    emerald: '#34d399', teal: '#2dd4bf', cyan: '#22d3ee', sky: '#38bdf8',
    indigo: '#818cf8', violet: '#c084fc', pink: '#f472b6', rose: '#fb7185',
    orange: '#fb923c', amber: '#fbbf24', gold: '#facc15', lime: '#a3e635',
    slate: '#94a3b8'
  }
};

/**
 * Resolve as 13 cores --tone-* para o pack e tema ativos, com contraste AA garantido.
 */
export function resolveTonePalette(packId, accentHex, isLight = false, cardHex = '') {
  const pack = normalizeTonePack(packId);
  const bgRef = HEX_RE.test(String(cardHex || '').trim())
    ? String(cardHex).trim()
    : (isLight ? '#ffffff' : '#1a1d24');
  const { h, s } = rgbToHsl(hexToRgb(accentHex));
  const out = {};

  if (pack === 'tema') {
    const baseS = clamp(s, 36, 78);
    TONE_KEYS.forEach((k, i) => {
      const lOff = ((i % 4) - 1.5) * 4;
      const sOff = (i % 3 === 0 ? -10 : 0);
      const raw = isLight
        ? hslHex(h, clamp(baseS + sOff, 28, 70), clamp(35 + lOff, 24, 42))
        : hslHex(h, clamp(baseS + sOff, 32, 74), clamp(71 + lOff, 62, 82));
      out[k] = ensureWcagContrast(raw, bgRef, 4.8);
    });
    return out;
  }

  if (pack === 'harmonioso') {
    // 4 famílias harmônicas (sem arco-íris): base, análogo +28°, análogo -28° e complementar suave +150°
    const shifts = {
      teal: [-6, 56, 70],
      sky: [0, 58, 72],
      indigo: [10, 54, 73],
      emerald: [24, 52, 70],
      amber: [34, 62, 72],
      violet: [20, 50, 74],
      rose: [-24, 56, 72],
      orange: [-34, 62, 71],
      lime: [-18, 48, 70],
      pink: [146, 46, 74],
      gold: [154, 44, 72],
      cyan: [160, 48, 71],
      slate: [0, 14, 70]
    };
    const satScale = isLight ? 0.92 : 1.0;
    for (const k of TONE_KEYS) {
      const [dh, baseS, darkL] = shifts[k];
      const sat = k === 'slate' ? (isLight ? 16 : 14) : clamp(Math.round((baseS + (s - 60) * 0.2) * satScale), 34, 68);
      const lum = isLight ? clamp(darkL - 36, 28, 40) : darkL;
      out[k] = ensureWcagContrast(hslHex(h + dh, sat, lum), bgRef, 4.8);
    }
    return out;
  }

  if (pack === 'rainbow') {
    const chromaticKeys = TONE_KEYS.filter((k) => k !== 'slate');
    const baseS = isLight
      ? clamp(Math.round(52 + (s - 55) * 0.35), 42, 72)
      : clamp(Math.round(58 + (s - 55) * 0.3), 46, 76);
    const baseL = isLight ? 36 : 71;
    chromaticKeys.forEach((k, i) => {
      const hue = h + i * 30;
      const lWave = (i % 2 === 0 ? 0 : 2);
      const raw = hslHex(hue, baseS, isLight ? baseL - lWave : baseL + lWave);
      out[k] = ensureWcagContrast(raw, bgRef, 4.8);
    });
    const slateRaw = hslHex(h, isLight ? 16 : 14, isLight ? 36 : 70);
    out.slate = ensureWcagContrast(slateRaw, bgRef, 4.8);
    return out;
  }

  const fixed = FIXED_PACKS[pack] || FIXED_PACKS.pastel;
  for (const k of TONE_KEYS) {
    out[k] = ensureWcagContrast(fixed[k], bgRef, 4.8);
  }
  return out;
}

/**
 * Resolve a cor customizada de um ícone individual da Home, garantindo contraste AA.
 */
export function resolveHomeIconColor(slotId, iconColors, _isLight = false, cardHex = '') {
  const raw = iconColors?.[slotId];
  if (!HEX_RE.test(String(raw || '').trim())) return null;
  const bgRef = HEX_RE.test(String(cardHex || '').trim()) ? String(cardHex).trim() : '#1a1d24';
  const tone = ensureWcagContrast(String(raw).trim(), bgRef, 4.6);
  const ink = ensureWcagContrast(String(raw).trim(), bgRef, 4.8);
  return { tone, ink };
}
