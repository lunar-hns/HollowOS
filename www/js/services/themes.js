import { state, saveState } from '../state.js';
import { uid, esc, toast } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { applyWallpaper } from './wallpaper.js';

/**
 * Paleta oficial Hollowns.com (#050505 / #0e0e0e + Aqua / Pink / Yellow)
 * + Identidade Hollow Blue (#187ac4) + Papel Editorial Claro + Criador de Temas.
 */
export const BUILTIN_THEMES = [
  {
    id: 'hollowns-aqua',
    name: 'Hollow Aqua',
    tagline: 'Paleta Hollowns.com',
    mode: 'dark',
    bg: '#050505',
    panel: '#0a0a0a',
    card: '#0f0f0f',
    cardHi: '#171717',
    mutedBg: '#1f1f1f',
    border: '#272727',
    borderHi: '#383838',
    text: '#ebebeb',
    muted: '#9b9b9b',
    dim: '#6e6e6e',
    primary: '#40eac4',
    primaryFg: '#070b0a',
    radius: '3px'
  },
  {
    id: 'hollowns-pink',
    name: 'Hollow Pink',
    tagline: 'Hollowns.com Pink',
    mode: 'dark',
    bg: '#050505',
    panel: '#0a0a0a',
    card: '#0f0f0f',
    cardHi: '#171717',
    mutedBg: '#1f1f1f',
    border: '#292427',
    borderHi: '#3d3339',
    text: '#ebebeb',
    muted: '#a0969c',
    dim: '#70666c',
    primary: '#ff5cb8',
    primaryFg: '#0d060a',
    radius: '3px'
  },
  {
    id: 'hollowns-yellow',
    name: 'Hollow Yellow',
    tagline: 'Hollowns.com Yellow',
    mode: 'dark',
    bg: '#050505',
    panel: '#0a0a0a',
    card: '#0f0f0f',
    cardHi: '#171717',
    mutedBg: '#1f1f1f',
    border: '#2a2822',
    borderHi: '#3e3a2e',
    text: '#ebebeb',
    muted: '#a09d93',
    dim: '#706d64',
    primary: '#f8cd00',
    primaryFg: '#0f0d03',
    radius: '3px'
  },
  {
    id: 'hollow-neon',
    name: 'Hollow Blue',
    tagline: 'Identidade oficial',
    mode: 'dark',
    bg: '#060709',
    panel: '#0b0d11',
    card: '#101318',
    cardHi: '#181d25',
    mutedBg: '#202630',
    border: '#262e3a',
    borderHi: '#384457',
    text: '#edf1f6',
    muted: '#97a3b3',
    dim: '#697585',
    primary: '#2b95e8',
    primaryFg: '#050b11',
    radius: '3px'
  },
  {
    id: 'brutal-paper',
    name: 'Paper Light',
    tagline: 'Editorial claro',
    mode: 'light',
    bg: '#f2efe9',
    panel: '#f8f6f2',
    card: '#ffffff',
    cardHi: '#ebe6dc',
    mutedBg: '#e4ded2',
    border: '#d3ccbe',
    borderHi: '#aba393',
    text: '#141413',
    muted: '#59554d',
    dim: '#7d776d',
    primary: '#187ac4',
    primaryFg: '#ffffff',
    radius: '3px'
  }
];

export const WALLPAPER_MODES = [
  { id: 'topo', label: 'Mapa Topográfico' },
  { id: 'gradient', label: 'Gradiente Sutil' },
  { id: 'solid', label: 'Cor Sólida' },
  { id: 'image', label: 'Minha Imagem' }
];

function hexToRgb(hex) {
  const clean = String(hex || '#40eac4').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 64, g: 234, b: 196 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function contrastFg(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? '#0a0a0a' : '#ffffff';
}

export function getAllThemes() {
  return [...BUILTIN_THEMES, ...(state.ui.customThemes || [])];
}

export function getActiveTheme() {
  const all = getAllThemes();
  return all.find(t => t.id === state.ui.themeId) || BUILTIN_THEMES[0];
}

export function applyThemePreferences() {
  const root = document.documentElement;
  const theme = getActiveTheme();
  const rgb = hexToRgb(theme.primary);
  const isLight = theme.mode === 'light';

  root.setAttribute('data-theme', theme.id);
  root.setAttribute('data-mode', isLight ? 'light' : 'dark');
  root.setAttribute('data-animations', state.ui.animations === false ? 'off' : 'on');

  const vars = {
    '--bg': theme.bg,
    '--panel': theme.panel,
    '--card': theme.card,
    '--card-hi': theme.cardHi || theme.card,
    '--muted-bg': theme.mutedBg || theme.card,
    '--border': theme.border,
    '--border-hi': theme.borderHi || theme.border,
    '--border-soft': isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)',
    '--text': theme.text,
    '--muted': theme.muted,
    '--dim': theme.dim || theme.muted,
    '--primary': theme.primary,
    '--primary-fg': theme.primaryFg || contrastFg(theme.primary),
    '--primary-soft': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLight ? '0.11' : '0.10'})`,
    '--primary-line': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.36)`,
    '--radius': theme.radius || '3px',
    '--radius-sm': theme.radius || '3px',
    '--topbar-bg': isLight ? 'rgba(242, 239, 233, 0.88)' : 'rgba(5, 5, 5, 0.88)'
  };

  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme.bg);

  applyWallpaper();
}

const PRESET_ACCENTS = [
  { name: 'Hollow Aqua', hex: '#40eac4' },
  { name: 'Hollow Pink', hex: '#ff5cb8' },
  { name: 'Hollow Yellow', hex: '#f8cd00' },
  { name: 'Hollow Blue', hex: '#2b95e8' },
  { name: 'Esmeralda', hex: '#34d399' },
  { name: 'Violeta', hex: '#a78bfa' },
  { name: 'Laranja Solar', hex: '#fb923c' },
  { name: 'Coral', hex: '#f87171' },
  { name: 'Ciano Neon', hex: '#22d3ee' },
  { name: 'Lima', hex: '#a3e635' },
  { name: 'Índigo', hex: '#6366f1' },
  { name: 'Branco Puro', hex: '#f4f4f5' }
];

const PRESET_SURFACES = [
  { name: 'Preto Hollow', mode: 'dark', bg: '#050505', card: '#0f0f0f', border: '#272727', text: '#ebebeb' },
  { name: 'Carvão Suave', mode: 'dark', bg: '#0e1013', card: '#161a1f', border: '#2a3038', text: '#eef1f5' },
  { name: 'Azul Noturno', mode: 'dark', bg: '#070b14', card: '#0f1626', border: '#22304a', text: '#e9effa' },
  { name: 'Roxo Noite', mode: 'dark', bg: '#0c0814', card: '#161024', border: '#2e2244', text: '#f0ebf8' },
  { name: 'Floresta Escura', mode: 'dark', bg: '#07100c', card: '#0f1c16', border: '#21382d', text: '#e8f4ee' },
  { name: 'Papel Claro', mode: 'light', bg: '#f2efe9', card: '#ffffff', border: '#d3ccbe', text: '#141413' }
];

export function openCustomThemeCreatorModal(editingTheme = null, onDone = () => {}) {
  const base = editingTheme || getActiveTheme();
  openModal(
    editingTheme ? `Editar Tema — ${editingTheme.name}` : 'Criar Tema Personalizado',
    `
      <div class="col">
        <div class="grid-2">
          <div class="field mb-0"><label class="label">Nome do Tema</label><input class="input" id="ct-name" value="${esc(editingTheme ? editingTheme.name : 'Meu Tema')}"></div>
          <div class="field mb-0">
            <label class="label">Cantos</label>
            <select class="select" id="ct-rad">
              <option value="2px" ${base.radius === '2px' ? 'selected' : ''}>Reto (2px)</option>
              <option value="3px" ${(base.radius || '3px') === '3px' ? 'selected' : ''}>Preciso (3px)</option>
              <option value="6px" ${base.radius === '6px' ? 'selected' : ''}>Suave (6px)</option>
            </select>
          </div>
        </div>

        <div class="card col">
          <div class="tiny bold">1. Escolha uma cor de destaque pronta</div>
          <div class="swatch-grid">
            ${PRESET_ACCENTS.map(sw => `
              <button type="button" class="swatch-btn ${String(base.primary).toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}" style="background:${sw.hex}" title="${sw.name}" aria-label="Cor ${sw.name}" data-ct-accent="${sw.hex}"></button>
            `).join('')}
          </div>
        </div>

        <div class="card col">
          <div class="tiny bold">2. Escolha o estilo de fundo</div>
          <div class="row-wrap">
            ${PRESET_SURFACES.map((sf, idx) => `
              <button type="button" class="btn btn-xs btn-ghost" data-ct-surface="${idx}" style="gap:6px">
                <span style="width:11px;height:11px;border:1px solid ${sf.border};background:${sf.bg};display:inline-block"></span>
                ${sf.name}
              </button>
            `).join('')}
          </div>
        </div>

        <details class="card">
          <summary class="tiny bold muted" style="cursor:pointer">Ajuste fino (conta-gotas avançado)</summary>
          <div class="col mt-2">
            <div class="field mb-0">
              <label class="label">Base</label>
              <select class="select" id="ct-mode">
                <option value="dark" ${base.mode !== 'light' ? 'selected' : ''}>Escuro</option>
                <option value="light" ${base.mode === 'light' ? 'selected' : ''}>Claro</option>
              </select>
            </div>
            <div class="grid-3">
              <div class="field mb-0"><label class="label">Fundo</label><input class="input" type="color" id="ct-bg" value="${esc(base.bg || '#050505')}" style="height:34px;padding:2px"></div>
              <div class="field mb-0"><label class="label">Superfície</label><input class="input" type="color" id="ct-card" value="${esc(base.card || '#0f0f0f')}" style="height:34px;padding:2px"></div>
              <div class="field mb-0"><label class="label">Destaque</label><input class="input" type="color" id="ct-pri" value="${esc(base.primary || '#40eac4')}" style="height:34px;padding:2px"></div>
            </div>
            <div class="grid-2">
              <div class="field mb-0"><label class="label">Texto</label><input class="input" type="color" id="ct-txt" value="${esc(base.text || '#ebebeb')}" style="height:34px;padding:2px"></div>
              <div class="field mb-0"><label class="label">Borda</label><input class="input" type="color" id="ct-brd" value="${esc(base.border || '#272727')}" style="height:34px;padding:2px"></div>
            </div>
          </div>
        </details>

        <p class="tiny muted">As cores mudam ao vivo conforme você clica.</p>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="ct-save">Salvar Tema</button>
    `
  );

  const readDraft = () => {
    const mode = document.getElementById('ct-mode').value;
    const bg = document.getElementById('ct-bg').value;
    const card = document.getElementById('ct-card').value;
    const primary = document.getElementById('ct-pri').value;
    const text = document.getElementById('ct-txt').value;
    const border = document.getElementById('ct-brd').value;
    const radius = document.getElementById('ct-rad').value;
    return {
      name: document.getElementById('ct-name').value.trim() || 'Meu Tema',
      tagline: 'Personalizado',
      mode, bg, panel: card, card, cardHi: border, mutedBg: border,
      border, borderHi: border, text,
      muted: mode === 'light' ? '#59554d' : '#9b9b9b',
      dim: mode === 'light' ? '#7d776d' : '#6e6e6e',
      primary, primaryFg: contrastFg(primary), radius
    };
  };

  const previewLive = () => {
    const draft = readDraft();
    const root = document.documentElement;
    const rgb = hexToRgb(draft.primary);
    root.setAttribute('data-mode', draft.mode);
    root.style.setProperty('--bg', draft.bg);
    root.style.setProperty('--panel', draft.panel);
    root.style.setProperty('--card', draft.card);
    root.style.setProperty('--border', draft.border);
    root.style.setProperty('--text', draft.text);
    root.style.setProperty('--primary', draft.primary);
    root.style.setProperty('--primary-fg', draft.primaryFg);
    root.style.setProperty('--primary-soft', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.11)`);
    root.style.setProperty('--primary-line', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.36)`);
    root.style.setProperty('--radius', draft.radius);
    root.style.setProperty('--radius-sm', draft.radius);
    applyWallpaper();
  };

  document.querySelectorAll('[data-ct-accent]').forEach(btn => {
    btn.onclick = () => {
      document.getElementById('ct-pri').value = btn.dataset.ctAccent;
      document.querySelectorAll('[data-ct-accent]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      previewLive();
    };
  });

  document.querySelectorAll('[data-ct-surface]').forEach(btn => {
    btn.onclick = () => {
      const sf = PRESET_SURFACES[Number(btn.dataset.ctSurface)];
      if (!sf) return;
      document.getElementById('ct-mode').value = sf.mode;
      document.getElementById('ct-bg').value = sf.bg;
      document.getElementById('ct-card').value = sf.card;
      document.getElementById('ct-brd').value = sf.border;
      document.getElementById('ct-txt').value = sf.text;
      previewLive();
    };
  });

  ['ct-bg', 'ct-card', 'ct-pri', 'ct-txt', 'ct-brd', 'ct-mode', 'ct-rad'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', previewLive);
  });

  document.getElementById('ct-save').onclick = () => {
    const draft = readDraft();
    state.ui.customThemes = state.ui.customThemes || [];
    if (editingTheme) {
      Object.assign(editingTheme, draft);
      state.ui.themeId = editingTheme.id;
    } else {
      const id = uid('thm');
      state.ui.customThemes.push({ id, ...draft });
      state.ui.themeId = id;
    }
    applyThemePreferences();
    saveState();
    closeModal();
    toast(`Tema "${draft.name}" salvo!`, 'emerald');
    onDone();
  };
}
