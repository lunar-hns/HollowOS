import { state, saveState } from '../state.js';
import { uid, esc, toast } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { applyWallpaper } from './wallpaper.js';
import { normalizeTonePack, resolveTonePalette } from './iconThemes.js';

/**
 * Temas modernos curados (7 Escuros + 4 Claros) com fallback automático para IDs antigos
 * + Modo Automático Claro/Escuro (prefers-color-scheme) + Criador de Tema com preview ao vivo.
 */
export const BUILTIN_THEMES = [
  {
    id: 'dark-default',
    name: 'Escuro',
    tagline: 'Padrão · Menta',
    mode: 'dark',
    bg: '#0b0c0f',
    panel: '#13151a',
    card: '#1a1d24',
    cardHi: '#232731',
    mutedBg: '#2a2f3b',
    border: '#282d38',
    borderHi: '#3b4252',
    text: '#f1f3f7',
    muted: '#98a0b0',
    dim: '#9298a5',
    primary: '#3ee8c0',
    primaryFg: '#06110e'
  },
  {
    id: 'midnight',
    name: 'Meia-Noite',
    tagline: 'Escuro · Azul',
    mode: 'dark',
    bg: '#070b14',
    panel: '#0e1526',
    card: '#151f36',
    cardHi: '#1e2b47',
    mutedBg: '#253559',
    border: '#233354',
    borderHi: '#364d7a',
    text: '#eef4fc',
    muted: '#91a5c7',
    dim: '#91a1b9',
    primary: '#38bdf8',
    primaryFg: '#041019'
  },
  {
    id: 'ember',
    name: 'Grafite',
    tagline: 'Escuro · Âmbar',
    mode: 'dark',
    bg: '#0f0e0d',
    panel: '#181614',
    card: '#211e1b',
    cardHi: '#2c2824',
    mutedBg: '#36312c',
    border: '#332d28',
    borderHi: '#4a413a',
    text: '#f5f2ee',
    muted: '#aba299',
    dim: '#a19b94',
    primary: '#f97316',
    primaryFg: '#140903'
  },
  {
    id: 'amethyst',
    name: 'Lavanda',
    tagline: 'Escuro · Roxo',
    mode: 'dark',
    bg: '#0c0a14',
    panel: '#151124',
    card: '#1e1833',
    cardHi: '#292145',
    mutedBg: '#332954',
    border: '#30264f',
    borderHi: '#473970',
    text: '#f3effb',
    muted: '#a69ac0',
    dim: '#9d94b1',
    primary: '#c084fc',
    primaryFg: '#12071e'
  },
  {
    id: 'rose-dark',
    name: 'Rosa',
    tagline: 'Escuro · Coral',
    mode: 'dark',
    bg: '#0e0a0c',
    panel: '#181216',
    card: '#22191f',
    cardHi: '#2e222a',
    mutedBg: '#382933',
    border: '#352630',
    borderHi: '#4d3745',
    text: '#f7eff4',
    muted: '#ad99a5',
    dim: '#a0939b',
    primary: '#fb7185',
    primaryFg: '#17060a'
  },
  {
    id: 'forest',
    name: 'Mata',
    tagline: 'Escuro · Lima',
    mode: 'dark',
    bg: '#080d0a',
    panel: '#0f1712',
    card: '#17211a',
    cardHi: '#202d24',
    mutedBg: '#2a3a2f',
    border: '#26352b',
    borderHi: '#3a5041',
    text: '#eef5ef',
    muted: '#9bb0a1',
    dim: '#94a599',
    primary: '#a3e635',
    primaryFg: '#0d1503'
  },
  {
    id: 'black',
    name: 'Preto',
    tagline: 'Escuro · Neutro',
    mode: 'dark',
    bg: '#000000',
    panel: '#0c0c0d',
    card: '#161617',
    cardHi: '#212123',
    mutedBg: '#2b2b2e',
    border: '#29292c',
    borderHi: '#434347',
    text: '#f5f5f5',
    muted: '#a3a3a8',
    dim: '#98989d',
    primary: '#e4e4e7',
    primaryFg: '#0a0a0b'
  },
  {
    id: 'light-default',
    name: 'Claro',
    tagline: 'Padrão · Limpo',
    mode: 'light',
    bg: '#f5f7fa',
    panel: '#ffffff',
    card: '#edf1f6',
    cardHi: '#e2e8f0',
    mutedBg: '#d8e0ea',
    border: '#cfd8e3',
    borderHi: '#94a3b8',
    text: '#0f172a',
    muted: '#475569',
    dim: '#525d6e',
    primary: '#0d655f',
    primaryFg: '#ffffff'
  },
  {
    id: 'paper',
    name: 'Papel',
    tagline: 'Claro · Azul',
    mode: 'light',
    bg: '#f5f2eb',
    panel: '#fcfaf6',
    card: '#ffffff',
    cardHi: '#ede8de',
    mutedBg: '#e4ddd0',
    border: '#d6cfc1',
    borderHi: '#b4ab9a',
    text: '#171614',
    muted: '#5e594f',
    dim: '#625c53',
    primary: '#185aac',
    primaryFg: '#ffffff'
  },
  {
    id: 'latte',
    name: 'Areia',
    tagline: 'Claro · Quente',
    mode: 'light',
    bg: '#f7f0e6',
    panel: '#fdf9f3',
    card: '#ffffff',
    cardHi: '#efe4d4',
    mutedBg: '#e5d6c1',
    border: '#d8c7b0',
    borderHi: '#b6a187',
    text: '#1f1812',
    muted: '#6b5b4b',
    dim: '#685a4c',
    primary: '#894b04',
    primaryFg: '#ffffff'
  },
  {
    id: 'petal',
    name: 'Pétala',
    tagline: 'Claro · Vinho',
    mode: 'light',
    bg: '#faf2f5',
    panel: '#fffbfc',
    card: '#f7eaef',
    cardHi: '#efdbe3',
    mutedBg: '#e6ccd6',
    border: '#e0c8d2',
    borderHi: '#bd98a8',
    text: '#26141c',
    muted: '#66505a',
    dim: '#735c67',
    primary: '#9d174d',
    primaryFg: '#ffffff'
  }
];

const LEGACY_THEME_MAP = {
  'obsidian': 'dark-default',
  'alabaster': 'light-default',
  'hollowns-aqua': 'dark-default',
  'hollowns-pink': 'rose-dark',
  'hollowns-yellow': 'ember',
  'hollow-neon': 'midnight',
  'brutal-paper': 'paper'
};

export const WALLPAPER_MODES = [
  { id: 'custom', label: 'Criador' },
  { id: 'preset', label: 'Prontos' },
  { id: 'topo', label: 'Relevo' },
  { id: 'image', label: 'Foto' },
  { id: 'solid', label: 'Sólido' }
];

export const GEOMETRY_MODES = [
  { id: 'sharp', label: 'Quadrado', desc: 'Reto' },
  { id: 'balanced', label: 'Equilibrado', desc: 'Médio' },
  { id: 'rounded', label: 'Arredondado', desc: 'Suave' }
];

export const SURFACE_MODES = [
  { id: 'solid', label: 'Sólido', desc: 'Fosco' },
  { id: 'glass', label: 'Vidro', desc: 'Translúcido' }
];

let systemSchemeBound = false;

export function isDeviceDarkMode() {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function bindSystemSchemeListener() {
  if (systemSchemeBound || typeof window === 'undefined' || !window.matchMedia) return;
  systemSchemeBound = true;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (state.ui?.themeMode === 'auto') {
      applyThemePreferences();
    }
  };
  if (mq.addEventListener) mq.addEventListener('change', onChange);
  else if (mq.addListener) mq.addListener(onChange);
}

function hexToRgb(hex) {
  const clean = String(hex || '#3ee8c0').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 62, g: 232, b: 192 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

/** Luminância relativa e contraste entre duas cores (WCAG). */
function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function mixHex(a, b, k) {
  const [x, y] = [hexToRgb(a), hexToRgb(b)];
  return `#${['r', 'g', 'b'].map((c) => Math.round(x[c] + (y[c] - x[c]) * k).toString(16).padStart(2, '0')).join('')}`;
}
/** A mesma cor, só o quanto for preciso mais perto de `toward`, até dar para ler em todos os fundos. */
export function readableOn(hex, backgrounds, toward, min = 4.6) {
  for (let k = 0; k < 1; k += 0.05) {
    const c = mixHex(hex, toward, k);
    if (backgrounds.every((bg) => contrast(c, bg) >= min)) return c;
  }
  return toward;
}
/** Preto ou branco sobre a cor: o que se lê melhor. */
function contrastFg(hex) {
  return contrast('#0a0a0c', hex) >= contrast('#ffffff', hex) ? '#0a0a0c' : '#ffffff';
}

/**
 * Tema criado pela pessoa: as cores que ela escolheu ficam como estão. Só o que o app deduz
 * (textos apagados e a letra sobre o destaque) é ajustado para dar para ler.
 */
export function withReadableText(theme) {
  const backs = [theme.bg, theme.panel || theme.card, theme.card, theme.cardHi || theme.card];
  const fg = theme.primaryFg && contrast(theme.primaryFg, theme.primary) >= 4.5 ? theme.primaryFg : contrastFg(theme.primary);
  return { ...theme, muted: readableOn(theme.muted || theme.text, backs, theme.text), dim: readableOn(theme.dim || theme.muted || theme.text, backs, theme.text), primaryFg: fg };
}

export function getAllThemes() {
  return [...BUILTIN_THEMES, ...(state.ui?.customThemes || [])];
}

/** Id que está valendo (nomes antigos de tema apontam para os atuais). */
export const resolveThemeId = (rawId, fallbackId) => resolveThemeById(rawId, fallbackId).id;

function resolveThemeById(rawId, fallbackId = 'dark-default') {
  const mapped = LEGACY_THEME_MAP[rawId] || rawId;
  const all = getAllThemes();
  return all.find(t => t.id === mapped) || all.find(t => t.id === fallbackId) || BUILTIN_THEMES[0];
}

export function getActiveTheme() {
  const mode = state.ui?.themeMode || 'manual';
  if (mode === 'auto') {
    const dark = isDeviceDarkMode();
    const targetId = dark
      ? (state.ui?.themeDarkId || 'dark-default')
      : (state.ui?.themeLightId || 'light-default');
    return resolveThemeById(targetId, dark ? 'dark-default' : 'light-default');
  }
  return resolveThemeById(state.ui?.themeId || 'dark-default', 'dark-default');
}

export function applyThemePreferences() {
  bindSystemSchemeListener();
  const root = document.documentElement;
  const chosen = getActiveTheme();
  const isCustom = !BUILTIN_THEMES.some(b => b.id === chosen.id);
  const theme = isCustom ? withReadableText(chosen) : chosen;
  const rgb = hexToRgb(theme.primary);
  const bgRgb = hexToRgb(theme.bg);
  const panelRgb = hexToRgb(theme.panel || theme.card);
  const cardRgb = hexToRgb(theme.card);
  const isLight = theme.mode === 'light';

  const geometry = ['sharp', 'balanced', 'rounded'].includes(state.ui.geometry)
    ? state.ui.geometry
    : 'rounded';
  const surface = ['solid', 'glass'].includes(state.ui.surface)
    ? state.ui.surface
    : 'solid';
  const glass = state.ui.glass || {};
  const blurPx = Math.max(4, Math.min(28, Number(glass.blur ?? 16)));
  const alpha = Math.max(0.25, Math.min(0.90, Number(glass.opacity ?? 0.64)));
  const innerAlpha = Math.max(0.14, Math.min(0.65, Number((alpha * 0.54).toFixed(2))));
  const rawScrim = Math.max(0, Math.min(0.85, Number(glass.scrim ?? state.ui.wallpaper?.dim ?? 0.28)));
  const wpMode = state.ui.wallpaper?.mode || 'topo';
  const scrim = (wpMode === 'custom' || wpMode === 'preset') ? Number((rawScrim * 0.45).toFixed(2)) : rawScrim;
  const noiseOn = glass.noise !== false;

  root.setAttribute('data-theme', theme.id);
  root.setAttribute('data-mode', isLight ? 'light' : 'dark');
  root.setAttribute('data-animations', state.ui.animations === false ? 'off' : 'on');
  const tonePack = normalizeTonePack(state.ui.tones);
  root.setAttribute('data-tones', tonePack);
  root.setAttribute('data-nav-mode', state.ui.navMode === 'tabs' ? 'tabs' : 'hub');
  root.setAttribute('data-geometry', geometry);
  root.setAttribute('data-surface', surface);

  root.style.removeProperty('--radius');
  root.style.removeProperty('--radius-sm');
  root.style.removeProperty('--border');
  root.style.removeProperty('--border-hi');
  root.style.removeProperty('--border-soft');
  root.style.removeProperty('--primary-soft');
  root.style.removeProperty('--primary-line');

  const vars = {
    '--surface-0': theme.bg,
    '--surface-1': theme.panel || theme.card,
    '--surface-2': theme.card,
    '--surface-3': theme.cardHi || theme.mutedBg || theme.card,
    '--surface-0-rgb': `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`,
    '--surface-1-rgb': `${panelRgb.r}, ${panelRgb.g}, ${panelRgb.b}`,
    '--surface-2-rgb': `${cardRgb.r}, ${cardRgb.g}, ${cardRgb.b}`,
    '--text': theme.text,
    '--muted': theme.muted,
    '--dim': theme.dim || theme.muted,
    '--accent': theme.primary,
    '--accent-rgb': `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    '--accent-fg': theme.primaryFg || contrastFg(theme.primary),
    '--glass-blur': `${blurPx}px`,
    '--glass-alpha': String(alpha),
    '--glass-inner-alpha': String(innerAlpha),
    '--scrim-opacity': String(scrim),
    '--glass-noise-opacity': noiseOn ? '0.025' : '0'
  };

  const palette = resolveTonePalette(tonePack, theme.primary, isLight, theme.card || theme.panel);
  Object.entries(palette).forEach(([k, hex]) => { vars[`--tone-${k}`] = hex; });

  if (isCustom && theme.border) {
    vars['--border'] = theme.border;
    vars['--border-hi'] = theme.borderHi || theme.border;
  }

  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme.bg);

  applyWallpaper();
}

const PRESET_ACCENTS = [
  { name: 'Menta', hex: '#3ee8c0' },
  { name: 'Celeste', hex: '#38bdf8' },
  { name: 'Laranja', hex: '#f97316' },
  { name: 'Lavanda', hex: '#c084fc' },
  { name: 'Rosa', hex: '#fb7185' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Ouro', hex: '#facc15' },
  { name: 'Índigo', hex: '#6366f1' },
  { name: 'Coral', hex: '#f87171' },
  { name: 'Ciano', hex: '#22d3ee' },
  { name: 'Lima', hex: '#84cc16' },
  { name: 'Magenta', hex: '#ec4899' },
  { name: 'Azul Real', hex: '#2563eb' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Terracota', hex: '#ea580c' },
  { name: 'Mono', hex: '#e4e4e7' }
];

const QUICK_PALETTES = [
  { name: 'Cyber Mint', mode: 'dark', bg: '#070a0b', panel: '#0f1416', card: '#161d20', border: '#243036', text: '#edf5f4', primary: '#3ee8c0' },
  { name: 'Tokyo Sunset', mode: 'dark', bg: '#0e0910', panel: '#18101c', card: '#221728', border: '#382542', text: '#f6effa', primary: '#fb7185' },
  { name: 'Nordic Ice', mode: 'dark', bg: '#0b1017', panel: '#121a24', card: '#192433', border: '#2a3a52', text: '#e8f0fa', primary: '#38bdf8' },
  { name: 'Forest Pine', mode: 'dark', bg: '#08100c', panel: '#0f1c15', card: '#16271e', border: '#243e30', text: '#eaf4ee', primary: '#4ade80' },
  { name: 'Matcha Paper', mode: 'light', bg: '#f3f5ef', panel: '#fafcf8', card: '#ffffff', border: '#cfd8c5', text: '#182117', primary: '#16a34a' },
  { name: 'Sakura Light', mode: 'light', bg: '#faf2f5', panel: '#fffafc', card: '#ffffff', border: '#e5cdd6', text: '#26141c', primary: '#db2777' }
];

const PRESET_SURFACES = [
  { name: 'Obsidian', mode: 'dark', bg: '#08090b', panel: '#101216', card: '#16191f', border: '#252933', text: '#eef1f5' },
  { name: 'Noite Azul', mode: 'dark', bg: '#060a13', panel: '#0d1424', card: '#131c31', border: '#21304f', text: '#ebf2fc' },
  { name: 'Carvão Quente', mode: 'dark', bg: '#0c0a09', panel: '#151210', card: '#1d1916', border: '#2e2722', text: '#f5f0eb' },
  { name: 'Roxo Escuro', mode: 'dark', bg: '#0a0812', panel: '#130f20', card: '#1b152d', border: '#2c2247', text: '#f2eefb' },
  { name: 'Papel Claro', mode: 'light', bg: '#f4f1ea', panel: '#fbf9f5', card: '#ffffff', border: '#d6cfc1', text: '#161513' },
  { name: 'Branco Limpo', mode: 'light', bg: '#f4f6f9', panel: '#ffffff', card: '#eef2f6', border: '#cbd5e1', text: '#0f172a' }
];

export function openCustomThemeCreatorModal(editingTheme = null, onDone = () => {}) {
  const base = editingTheme || getActiveTheme();
  let saved = false;

  openModal(
    editingTheme ? `Editar · ${editingTheme.name}` : 'Novo Tema',
    `
      <div class="col" style="gap:12px">
        <!-- Mini Preview interativo ao vivo -->
        <div id="ct-preview" class="ct-preview-box" style="background:${esc(base.bg)};border-color:${esc(base.border || '#2a2e38')};color:${esc(base.text)}">
          <div class="ct-preview-panel" id="ct-prev-panel" style="background:${esc(base.panel || base.card)};border-color:${esc(base.border || '#2a2e38')}">
            <div class="between">
              <div class="col" style="gap:2px">
                <span class="tiny mono" style="opacity:0.65">COMO VAI FICAR</span>
                <strong class="small" id="ct-prev-title">${esc(editingTheme ? editingTheme.name : 'Meu Tema')}</strong>
              </div>
              <span class="ct-prev-btn" id="ct-prev-btn" style="background:${esc(base.primary)};color:${esc(contrastFg(base.primary))}">Iniciar</span>
            </div>
            <div class="ct-prev-bar" style="background:${esc(base.card)}">
              <i id="ct-prev-fill" style="width:68%;background:${esc(base.primary)}"></i>
            </div>
            <div class="tone-demo" aria-hidden="true">${['amber', 'lime', 'emerald', 'rose', 'orange', 'sky', 'violet', 'pink'].map((t) => `<i data-tone="${t}"></i>`).join('')}</div>
          </div>
        </div>

        <button type="button" class="btn btn-sm hidden" id="ct-fix">Destaque difícil de ler aqui. Ajustar</button>

        <div class="field mb-0">
          <label class="label">Nome</label>
          <input class="input" id="ct-name" value="${esc(editingTheme ? editingTheme.name : 'Meu Tema')}" placeholder="Ex: Meu Tema">
        </div>

        <!-- Paletas prontas 1 clique -->
        <div class="col" style="gap:6px">
          <div class="label mb-0">Paletas prontas</div>
          <div class="notes-tags-strip">
            ${QUICK_PALETTES.map((pal, i) => `
              <button type="button" class="notes-tag-pill" data-ct-pal="${i}" style="display:inline-flex;align-items:center;gap:6px">
                <span style="width:10px;height:10px;border-radius:50%;background:linear-gradient(135deg,${pal.bg} 50%,${pal.primary} 50%);border:1px solid ${pal.border}"></span>
                ${esc(pal.name)}
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Cor de destaque -->
        <div class="col" style="gap:6px">
          <div class="between">
            <span class="label mb-0">Cor de destaque</span>
            <div class="row" style="gap:6px">
              <input type="color" id="ct-pri" value="${esc(base.primary || '#3ee8c0')}" style="width:28px;height:24px;border:none;background:none;padding:0;cursor:pointer" aria-label="Escolher cor de destaque">
              <input class="input mono tiny" id="ct-pri-hex" value="${esc(base.primary || '#3ee8c0')}" style="width:82px;min-height:28px;padding:4px 7px;text-transform:uppercase" aria-label="Código hex">
            </div>
          </div>
          <div class="swatch-grid">
            ${PRESET_ACCENTS.map(sw => `
              <button type="button" class="swatch-btn ${String(base.primary).toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}" style="background:${sw.hex}" title="${sw.name}" aria-label="${sw.name}" data-ct-accent="${sw.hex}"></button>
            `).join('')}
          </div>
        </div>

        <!-- Base Claro/Escuro + Superfícies -->
        <div class="col" style="gap:6px">
          <div class="label mb-0">Base e fundo</div>
          <div class="notes-tags-strip">
            ${PRESET_SURFACES.map((sf, idx) => `
              <button type="button" class="notes-tag-pill" data-ct-surface="${idx}" style="display:inline-flex;align-items:center;gap:6px">
                <span style="width:10px;height:10px;border-radius:2px;background:${sf.bg};border:1px solid ${sf.border}"></span>
                ${esc(sf.name)}
              </button>
            `).join('')}
          </div>
        </div>

        <details>
          <summary class="tiny mono muted" style="cursor:pointer;padding:4px 0">Ajuste fino de cores</summary>
          <div class="col mt-2" style="gap:8px">
            <div class="grid-3">
              <div class="field mb-0"><label class="label">Fundo</label><input class="input" type="color" id="ct-bg" value="${esc(base.bg || '#08090b')}" style="height:36px;padding:2px"></div>
              <div class="field mb-0"><label class="label">Painel</label><input class="input" type="color" id="ct-panel" value="${esc(base.panel || base.card || '#101216')}" style="height:36px;padding:2px"></div>
              <div class="field mb-0"><label class="label">Card</label><input class="input" type="color" id="ct-card" value="${esc(base.card || '#16191f')}" style="height:36px;padding:2px"></div>
            </div>
            <div class="grid-2">
              <div class="field mb-0"><label class="label">Texto</label><input class="input" type="color" id="ct-txt" value="${esc(base.text || '#eef1f5')}" style="height:36px;padding:2px"></div>
              <div class="field mb-0"><label class="label">Borda</label><input class="input" type="color" id="ct-brd" value="${esc(base.border || '#252933')}" style="height:36px;padding:2px"></div>
            </div>
          </div>
        </details>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="ct-save">Salvar</button>
    `,
    {
      noAutoFocus: true,
      onClose: () => {
        if (!saved) applyThemePreferences();
      }
    }
  );

  const readDraft = () => {
    const bg = document.getElementById('ct-bg').value;
    const panel = document.getElementById('ct-panel').value;
    const card = document.getElementById('ct-card').value;
    const primary = document.getElementById('ct-pri').value;
    const text = document.getElementById('ct-txt').value;
    const border = document.getElementById('ct-brd').value;
    const mode = luminance(bg) > 0.3 ? 'light' : 'dark'; // claro ou escuro: o próprio fundo diz
    return withReadableText({
      name: document.getElementById('ct-name').value.trim() || 'Meu Tema',
      tagline: mode === 'light' ? 'Claro · Custom' : 'Escuro · Custom',
      mode,
      bg,
      panel,
      card,
      cardHi: border,
      mutedBg: border,
      border,
      borderHi: border,
      text,
      muted: mode === 'light' ? '#5e594f' : '#949cab',
      dim: mode === 'light' ? '#857e72' : '#666e7d',
      primary,
      primaryFg: contrastFg(primary)
    });
  };

  const previewLive = () => {
    const draft = readDraft();
    const root = document.documentElement;
    const rgb = hexToRgb(draft.primary);
    const bgRgb = hexToRgb(draft.bg);
    const panelRgb = hexToRgb(draft.panel);
    const cardRgb = hexToRgb(draft.card);
    document.getElementById('ct-fix').classList.toggle('hidden', contrast(draft.primary, draft.card) >= 3);

    root.setAttribute('data-mode', draft.mode);
    root.style.setProperty('--surface-0', draft.bg);
    root.style.setProperty('--surface-1', draft.panel);
    root.style.setProperty('--surface-2', draft.card);
    root.style.setProperty('--surface-3', draft.cardHi);
    root.style.setProperty('--muted', draft.muted);
    root.style.setProperty('--dim', draft.dim);
    root.style.setProperty('--surface-0-rgb', `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`);
    root.style.setProperty('--surface-1-rgb', `${panelRgb.r}, ${panelRgb.g}, ${panelRgb.b}`);
    root.style.setProperty('--surface-2-rgb', `${cardRgb.r}, ${cardRgb.g}, ${cardRgb.b}`);
    root.style.setProperty('--border', draft.border);
    root.style.setProperty('--text', draft.text);
    root.style.setProperty('--accent', draft.primary);
    root.style.setProperty('--accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
    root.style.setProperty('--accent-fg', draft.primaryFg);

    // Atualiza mini-preview no modal
    const box = document.getElementById('ct-preview');
    const pPanel = document.getElementById('ct-prev-panel');
    const pTitle = document.getElementById('ct-prev-title');
    const pBtn = document.getElementById('ct-prev-btn');
    const pFill = document.getElementById('ct-prev-fill');
    if (box) { box.style.background = draft.bg; box.style.borderColor = draft.border; box.style.color = draft.text; }
    if (pPanel) { pPanel.style.background = draft.panel; pPanel.style.borderColor = draft.border; }
    if (pTitle) pTitle.textContent = draft.name;
    if (pBtn) { pBtn.style.background = draft.primary; pBtn.style.color = draft.primaryFg; }
    if (pFill) pFill.style.background = draft.primary;

    applyWallpaper();
  };

  document.querySelectorAll('[data-ct-pal]').forEach(btn => {
    btn.onclick = () => {
      const pal = QUICK_PALETTES[Number(btn.dataset.ctPal)];
      if (!pal) return;
      document.getElementById('ct-bg').value = pal.bg;
      document.getElementById('ct-panel').value = pal.panel;
      document.getElementById('ct-card').value = pal.card;
      document.getElementById('ct-brd').value = pal.border;
      document.getElementById('ct-txt').value = pal.text;
      document.getElementById('ct-pri').value = pal.primary;
      document.getElementById('ct-pri-hex').value = pal.primary;
      if (!editingTheme) document.getElementById('ct-name').value = pal.name;
      previewLive();
    };
  });

  document.querySelectorAll('[data-ct-accent]').forEach(btn => {
    btn.onclick = () => {
      const hex = btn.dataset.ctAccent;
      document.getElementById('ct-pri').value = hex;
      document.getElementById('ct-pri-hex').value = hex;
      document.querySelectorAll('[data-ct-accent]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      previewLive();
    };
  });

  document.querySelectorAll('[data-ct-surface]').forEach(btn => {
    btn.onclick = () => {
      const sf = PRESET_SURFACES[Number(btn.dataset.ctSurface)];
      if (!sf) return;
      document.getElementById('ct-bg').value = sf.bg;
      document.getElementById('ct-panel').value = sf.panel;
      document.getElementById('ct-card').value = sf.card;
      document.getElementById('ct-brd').value = sf.border;
      document.getElementById('ct-txt').value = sf.text;
      previewLive();
    };
  });

  document.getElementById('ct-fix').onclick = () => {
    const d = readDraft();
    const hex = readableOn(d.primary, [d.panel, d.card], d.text);
    document.getElementById('ct-pri').value = hex;
    document.getElementById('ct-pri-hex').value = hex;
    previewLive();
  };

  const priInp = document.getElementById('ct-pri');
  const hexInp = document.getElementById('ct-pri-hex');
  if (priInp) {
    priInp.addEventListener('input', () => {
      if (hexInp) hexInp.value = priInp.value;
      previewLive();
    });
  }
  if (hexInp) {
    hexInp.addEventListener('input', () => {
      const val = hexInp.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
        priInp.value = val;
        previewLive();
      }
    });
  }

  ['ct-name', 'ct-bg', 'ct-panel', 'ct-card', 'ct-txt', 'ct-brd'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', previewLive);
  });

  document.getElementById('ct-save').onclick = () => {
    const draft = readDraft();
    state.ui.customThemes = state.ui.customThemes || [];
    if (editingTheme) {
      Object.assign(editingTheme, draft);
      if (state.ui.themeMode !== 'auto') state.ui.themeId = editingTheme.id;
    } else {
      const id = uid('thm');
      state.ui.customThemes.push({ id, ...draft });
      if (state.ui.themeMode === 'auto') {
        if (draft.mode === 'light') state.ui.themeLightId = id;
        else state.ui.themeDarkId = id;
      } else {
        state.ui.themeId = id;
      }
    }
    saved = true;
    applyThemePreferences();
    saveState();
    closeModal();
    const later = state.ui.themeMode === 'auto' && (draft.mode === 'light') === isDeviceDarkMode();
    toast(later ? `Salvo. Aparece quando o aparelho estiver no modo ${draft.mode === 'light' ? 'claro' : 'escuro'}.` : `Tema "${draft.name}" salvo!`, 'emerald');
    onDone();
  };
}
