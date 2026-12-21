import { state, saveState } from '../state.js';
import { uid, esc, toast } from '../utils.js';
import { openModal, closeModal } from '../ui.js';

export const BUILTIN_THEMES = [
  {
    id: 'hollow-neon',
    name: 'Hollow Neon',
    tagline: 'Identidade oficial (#187ac4)',
    mode: 'dark',
    bg: '#08090b',
    panel: '#0e1014',
    card: '#13161b',
    cardHi: '#1b2028',
    mutedBg: '#222832',
    border: '#2b3340',
    borderHi: '#3d4a5e',
    text: '#eef1f5',
    muted: '#9ba6b5',
    dim: '#6c7787',
    primary: '#2b95e8',
    primaryFg: '#060c12',
    radius: '2px'
  },
  {
    id: 'topo-aqua',
    name: 'Topo Aqua',
    tagline: 'Editorial escuro + neon',
    mode: 'dark',
    bg: '#070809',
    panel: '#0d0f11',
    card: '#121518',
    cardHi: '#1a1e22',
    mutedBg: '#20252a',
    border: '#2c3238',
    borderHi: '#3d464f',
    text: '#eef1f2',
    muted: '#9ba3ab',
    dim: '#6d757e',
    primary: '#40eac4',
    primaryFg: '#09100e',
    radius: '2px'
  },
  {
    id: 'zine-crimson',
    name: 'Zine Crimson',
    tagline: 'Indie punk / editorial cru',
    mode: 'dark',
    bg: '#0a0809',
    panel: '#120e10',
    card: '#181215',
    cardHi: '#22191d',
    mutedBg: '#291f24',
    border: '#382a31',
    borderHi: '#4e3943',
    text: '#f3ecee',
    muted: '#b39da5',
    dim: '#7c6970',
    primary: '#ff4275',
    primaryFg: '#0e0508',
    radius: '2px'
  },
  {
    id: 'amber-field',
    name: 'Field Map',
    tagline: 'Cartografia oliva & ocre',
    mode: 'dark',
    bg: '#0a0c09',
    panel: '#11140f',
    card: '#161a14',
    cardHi: '#1f251c',
    mutedBg: '#262d23',
    border: '#323b2e',
    borderHi: '#465240',
    text: '#f0efe7',
    muted: '#a4ab9b',
    dim: '#747c6d',
    primary: '#f2be38',
    primaryFg: '#120e04',
    radius: '2px'
  },
  {
    id: 'ultraviolet',
    name: 'Ultraviolet Tape',
    tagline: 'Lo-fi índigo & lilás',
    mode: 'dark',
    bg: '#08070f',
    panel: '#100e1b',
    card: '#161324',
    cardHi: '#1f1b33',
    mutedBg: '#272240',
    border: '#352f54',
    borderHi: '#4b4275',
    text: '#efedfa',
    muted: '#a59ec2',
    dim: '#746d91',
    primary: '#c084fc',
    primaryFg: '#0d0614',
    radius: '4px'
  },
  {
    id: 'brutal-paper',
    name: 'Zine Paper',
    tagline: 'Editorial claro / papel zine',
    mode: 'light',
    bg: '#efeae0',
    panel: '#f7f3eb',
    card: '#fcfaf5',
    cardHi: '#eae3d6',
    mutedBg: '#e2d9c9',
    border: '#c7beae',
    borderHi: '#9b9180',
    text: '#161513',
    muted: '#575249',
    dim: '#7a7469',
    primary: '#d9381e',
    primaryFg: '#ffffff',
    radius: '2px'
  }
];

export const TEXTURE_MODES = [
  { id: 'topo-grain', label: 'Topografia + Grunge' },
  { id: 'topo', label: 'Só Topografia' },
  { id: 'grain', label: 'Só Grão Editorial' },
  { id: 'clean', label: 'Limpo' }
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
  return lum > 0.55 ? '#0e0e0e' : '#ffffff';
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
  root.setAttribute('data-texture', state.ui.texture || 'topo-grain');
  root.setAttribute('data-animations', state.ui.animations === false ? 'off' : 'on');

  const vars = {
    '--bg': theme.bg,
    '--panel': theme.panel,
    '--card': theme.card,
    '--card-hi': theme.cardHi || theme.card,
    '--muted-bg': theme.mutedBg || theme.card,
    '--border': theme.border,
    '--border-hi': theme.borderHi || theme.border,
    '--border-soft': isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.08)',
    '--text': theme.text,
    '--muted': theme.muted,
    '--dim': theme.dim || theme.muted,
    '--primary': theme.primary,
    '--primary-fg': theme.primaryFg || contrastFg(theme.primary),
    '--primary-soft': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLight ? '0.13' : '0.11'})`,
    '--primary-line': `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.42)`,
    '--radius': theme.radius || '2px',
    '--radius-sm': theme.radius || '2px',
    '--topbar-bg': isLight ? 'rgba(239, 234, 224, 0.92)' : 'rgba(9, 10, 11, 0.92)'
  };

  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme.bg);
}

export function openCustomThemeCreatorModal(editingTheme = null, onDone = () => {}) {
  const base = editingTheme || getActiveTheme();
  openModal(
    editingTheme ? `Editar Tema — ${editingTheme.name}` : 'Criar Meu Tema Personalizado',
    `
      <div class="col">
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Nome do Tema</label>
            <input class="input" id="ct-name" value="${esc(editingTheme ? editingTheme.name : 'Meu Tema')}">
          </div>
          <div class="field mb-0">
            <label class="label">Modo Base</label>
            <select class="select" id="ct-mode">
              <option value="dark" ${base.mode !== 'light' ? 'selected' : ''}>Escuro</option>
              <option value="light" ${base.mode === 'light' ? 'selected' : ''}>Claro</option>
            </select>
          </div>
        </div>

        <div class="grid-3">
          <div class="field mb-0">
            <label class="label">Fundo</label>
            <input class="input" type="color" id="ct-bg" value="${esc(base.bg || '#070809')}" style="height:38px;padding:3px">
          </div>
          <div class="field mb-0">
            <label class="label">Painel / Card</label>
            <input class="input" type="color" id="ct-card" value="${esc(base.card || '#121518')}" style="height:38px;padding:3px">
          </div>
          <div class="field mb-0">
            <label class="label">Destaque (Accent)</label>
            <input class="input" type="color" id="ct-pri" value="${esc(base.primary || '#40eac4')}" style="height:38px;padding:3px">
          </div>
        </div>

        <div class="grid-3">
          <div class="field mb-0">
            <label class="label">Texto</label>
            <input class="input" type="color" id="ct-txt" value="${esc(base.text || '#eef1f2')}" style="height:38px;padding:3px">
          </div>
          <div class="field mb-0">
            <label class="label">Borda</label>
            <input class="input" type="color" id="ct-brd" value="${esc(base.border || '#2c3238')}" style="height:38px;padding:3px">
          </div>
          <div class="field mb-0">
            <label class="label">Cantos</label>
            <select class="select" id="ct-rad">
              <option value="2px" ${(base.radius || '2px') === '2px' ? 'selected' : ''}>Reto Editorial (2px)</option>
              <option value="6px" ${base.radius === '6px' ? 'selected' : ''}>Suave (6px)</option>
              <option value="12px" ${base.radius === '12px' ? 'selected' : ''}>Arredondado (12px)</option>
            </select>
          </div>
        </div>
        <p class="tiny muted">As cores mudam ao vivo conforme você ajusta os seletores!</p>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="ct-save">Salvar & Aplicar Tema</button>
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
      tagline: 'Tema personalizado',
      mode,
      bg,
      panel: card,
      card,
      cardHi: border,
      mutedBg: border,
      border,
      borderHi: border,
      text,
      muted: mode === 'light' ? '#575249' : '#a1a8b0',
      dim: mode === 'light' ? '#7a7469' : '#737b84',
      primary,
      primaryFg: contrastFg(primary),
      radius
    };
  };

  // Preview ao vivo
  ['ct-bg', 'ct-card', 'ct-pri', 'ct-txt', 'ct-brd', 'ct-mode', 'ct-rad'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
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
        root.style.setProperty('--primary-soft', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`);
        root.style.setProperty('--primary-line', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.42)`);
        root.style.setProperty('--radius', draft.radius);
        root.style.setProperty('--radius-sm', draft.radius);
      });
    }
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
    toast(`Tema "${draft.name}" aplicado!`, 'emerald');
    onDone();
  };
}
