/**
 * Página dedicada: Criador de Fundos do App (Studio).
 * Abre como tela separada a partir de Configurações › Aparência (ou busca global)
 * e permite montar fundos personalizados ao vivo, salvar criações, usar presets,
 * relevo topográfico, foto da galeria ou URL online.
 */
import { state, saveState } from '../state.js';
import { compressImageFileToDataUrl, esc, safeImageUrl, toast, toastUndo, uid } from '../utils.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { applyThemePreferences, WALLPAPER_MODES } from '../services/themes.js';
import {
  CUSTOM_WALLPAPER_PALETTES,
  CUSTOM_WALLPAPER_PATTERNS,
  CUSTOM_WALLPAPER_STYLES,
  WALLPAPER_PRESETS,
  applyWallpaper,
  buildCustomWallpaperCss,
  normalizeCustomWallpaper,
  wallpaperPreviewCss
} from '../services/wallpaper.js';

function ensureWp() {
  state.ui.wallpaper = state.ui.wallpaper || {
    mode: 'custom',
    preset: 'obsidian-mesh',
    seed: 42,
    levels: 12,
    opacity: 0.16,
    imageUrl: '',
    dim: 0.56
  };
  if (!state.ui.wallpaper.custom || typeof state.ui.wallpaper.custom !== 'object') {
    state.ui.wallpaper.custom = normalizeCustomWallpaper();
  }
  if (!Array.isArray(state.ui.wallpaper.saved)) {
    state.ui.wallpaper.saved = [];
  }
  return state.ui.wallpaper;
}

const randomHex = () => {
  const h = Math.floor(Math.random() * 360);
  const s = 48 + Math.floor(Math.random() * 38);
  const l = 22 + Math.floor(Math.random() * 28);
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const col = l / 100 - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * col).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

function updateLivePreviewDom(wp) {
  const stage = document.getElementById('wp-studio-stage');
  if (stage) stage.style.background = wallpaperPreviewCss(wp);
  const scrimEl = document.getElementById('wp-studio-scrim');
  if (scrimEl) {
    const raw = Math.max(0, Math.min(0.85, Number(state.ui.glass?.scrim ?? wp.dim ?? 0.28)));
    const eff = (wp.mode === 'custom' || wp.mode === 'preset') ? raw * 0.45 : raw;
    scrimEl.style.opacity = wp.mode === 'solid' || wp.mode === 'topo' ? '0' : eff.toFixed(2);
  }
}

export function renderFundosPage() {
  const wp = ensureWp();
  const mode = wp.mode || 'topo';
  const custom = normalizeCustomWallpaper(wp.custom);
  const surface = state.ui.surface || 'solid';
  const glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.28, noise: true };
  const scrimPct = Math.max(0, Math.min(85, Math.round(Number(glass.scrim ?? wp.dim ?? 0.28) * 100)));
  const stageScrim = (mode === 'custom' || mode === 'preset') ? ((scrimPct / 100) * 0.45).toFixed(2) : (scrimPct / 100).toFixed(2);
  const patPct = Math.round(custom.patternOpacity * 100);
  const previewBg = wallpaperPreviewCss(wp);
  const saved = Array.isArray(wp.saved) ? wp.saved : [];
  const sbg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };

  return `
    <section class="wp-studio-page">
      <div class="between mb-2 pk-page-head" style="gap:8px">
        <div class="row" style="gap:4px;min-width:0">
          <button type="button" class="btn-back-discreet" data-action="wp-studio-back" aria-label="Voltar">${icon('chevronLeft', 16)}</button>
          <span class="pk-page-title">Criador de Fundos</span>
        </div>
        <div class="row" style="gap:6px">
          ${mode === 'custom' ? `<button type="button" class="btn btn-xs btn-ghost" data-action="wp-custom-random">${icon('sparkles', 12)} Sortear</button><button type="button" class="btn btn-xs btn-primary" data-action="wp-custom-save">Salvar</button>` : ''}
        </div>
      </div>

      <!-- PREVIEW AMPLO DO FUNDO AO VIVO -->
      <div class="wp-studio-stage mb-3" id="wp-studio-stage" style="background:${previewBg}">
        <span class="wp-studio-scrim" id="wp-studio-scrim" style="opacity:${mode === 'solid' || mode === 'topo' ? 0 : stageScrim}"></span>
        <div class="wp-studio-pill ${surface === 'glass' ? 'is-glass' : ''}">
          <span class="wp-studio-mock-ring">85%</span>
          <div class="col" style="gap:1px;min-width:0">
            <strong class="tiny" style="color:#f8fafc">Prévia ao vivo</strong>
            <span class="tiny" style="color:rgba(241,245,249,0.72)">${esc(WALLPAPER_MODES.find((m) => m.id === mode)?.label || 'Personalizado')} · ${surface === 'glass' ? 'Vidro' : 'Sólido'}</span>
          </div>
        </div>
      </div>

      <!-- SELETOR DE MODO -->
      <div class="wp-mode-bar mb-3" role="tablist" aria-label="Tipo de fundo">
        ${WALLPAPER_MODES.map((m) => `
          <button type="button" class="wp-mode-pill ${mode === m.id ? 'active' : ''}" data-action="wp-studio-mode" data-mode="${m.id}" aria-pressed="${mode === m.id}">${esc(m.label)}</button>
        `).join('')}
      </div>

      ${mode === 'custom' ? `
        <div class="panel col mb-3" style="gap:14px">
          <!-- Paletas em rolagem horizontal limpa -->
          <div>
            <span class="label">Paletas</span>
            <div class="wp-palettes-rail">
              ${CUSTOM_WALLPAPER_PALETTES.map((pal) => `
                <button type="button" class="wp-pal-orb" data-action="wp-custom-palette" data-id="${pal.id}">
                  <span class="wp-pal-circle" style="background:${buildCustomWallpaperCss({ ...custom, ...pal })}"></span>
                  <span class="tiny trunc-1">${esc(pal.name)}</span>
                </button>`).join('')}
            </div>
          </div>

          <!-- 3 cores em esferas limpas -->
          <div class="between" style="gap:10px">
            <span class="label mb-0">Cores</span>
            <div class="wp-color-orbs">
              ${[['c1', 'Cor 1', custom.c1], ['c2', 'Cor 2', custom.c2], ['c3', 'Base', custom.c3]].map(([k, lbl, val]) => `
                <label class="wp-orb-pick" title="${lbl}">
                  <span class="wp-orb-swatch" style="background:${esc(val)}">
                    <input type="color" value="${esc(val)}" data-action="wp-custom-color" data-key="${k}" aria-label="${lbl}">
                  </span>
                  <span class="tiny muted">${lbl}</span>
                </label>`).join('')}
            </div>
          </div>

          <!-- Estilo & Textura em pílulas limpas -->
          <div>
            <span class="label">Estilo</span>
            <div class="seg-scroll">
              ${CUSTOM_WALLPAPER_STYLES.map((s) => `
                <button type="button" class="seg-chip ${custom.style === s.id ? 'active' : ''}" data-action="wp-custom-style" data-style="${s.id}">${esc(s.label)}</button>
              `).join('')}
            </div>
          </div>

          <div>
            <div class="between mb-1">
              <span class="label mb-0">Textura</span>
              ${custom.pattern === 'topo' || custom.pattern === 'waves' || custom.pattern === 'stars'
                ? `<button type="button" class="btn btn-xs btn-ghost" data-action="wp-custom-seed">↻ Variar</button>` : ''}
            </div>
            <div class="seg-scroll">
              ${CUSTOM_WALLPAPER_PATTERNS.map((p) => `
                <button type="button" class="seg-chip ${custom.pattern === p.id ? 'active' : ''}" data-action="wp-custom-pattern" data-pattern="${p.id}">${esc(p.label)}</button>
              `).join('')}
            </div>
          </div>

          <details class="vida-details">
            <summary><span class="small">Ajustes finos</span><span class="tiny muted">${custom.angle}°${custom.pattern !== 'none' ? ` · ${patPct}%` : ''}</span></summary>
            <div class="col mt-2" style="gap:12px">
              <div class="slider-row">
                <div class="between">
                  <label class="tiny muted" for="wp-custom-angle">Ângulo</label>
                  <span class="tiny mono primary" id="wp-custom-angle-lbl">${custom.angle}°</span>
                </div>
                <input id="wp-custom-angle" class="range-input" type="range" min="0" max="360" step="5" value="${custom.angle}" data-action="wp-custom-angle">
              </div>
              ${custom.pattern !== 'none' ? `
                <div class="slider-row">
                  <div class="between">
                    <label class="tiny muted" for="wp-custom-pat-op">Intensidade da textura</label>
                    <span class="tiny mono primary" id="wp-custom-pat-op-lbl">${patPct}%</span>
                  </div>
                  <input id="wp-custom-pat-op" class="range-input" type="range" min="6" max="36" step="2" value="${patPct}" data-action="wp-custom-pat-op">
                </div>` : ''}
            </div>
          </details>

          ${saved.length ? `
            <div>
              <span class="label">Salvos</span>
              <div class="wp-saved-grid">
                ${saved.map((item) => `
                  <div class="wp-saved-card">
                    <button type="button" class="wp-saved-hit" data-action="wp-custom-apply-saved" data-id="${esc(item.id)}">
                      <span class="wp-preset-thumb" style="background:${buildCustomWallpaperCss(item.cfg)}"></span>
                      <span class="tiny bold trunc-1">${esc(item.name)}</span>
                    </button>
                    <button type="button" class="wp-saved-del" data-action="wp-custom-del-saved" data-id="${esc(item.id)}" aria-label="Remover ${esc(item.name)}">✕</button>
                  </div>`).join('')}
              </div>
            </div>` : ''}
        </div>` : ''}

      ${mode === 'preset' ? `
        <div class="panel col mb-3" style="gap:10px">
          <span class="label mb-0">Fundos prontos</span>
          <div class="wp-preset-grid">
            ${WALLPAPER_PRESETS.map((p) => {
              const active = (wp.preset || 'obsidian-mesh') === p.id;
              return `
                <button type="button" class="wp-preset-card ${active ? 'active' : ''}" data-action="wp-studio-preset" data-preset="${esc(p.id)}" aria-pressed="${active}">
                  <span class="wp-preset-thumb" style="background:${p.bg}" aria-hidden="true"></span>
                  <span class="tiny bold">${esc(p.name)}</span>
                </button>`;
            }).join('')}
          </div>
        </div>` : ''}

      ${mode === 'topo' ? `
        <div class="panel col mb-3" style="gap:10px">
          <div class="between">
            <span class="small bold">Relevo topográfico</span>
            <button type="button" class="btn btn-xs btn-cyan" data-action="wp-studio-seed">↻ Novo mapa</button>
          </div>
          <div class="row-wrap" style="gap:6px">
            ${[[0.09, 'Sutil'], [0.16, 'Médio'], [0.26, 'Forte']].map(([v, lbl]) => {
              const cur = Number(wp.opacity ?? 0.16);
              const on = v === 0.09 ? cur <= 0.10 : v === 0.16 ? (cur > 0.10 && cur <= 0.20) : cur > 0.20;
              return `<button type="button" class="btn btn-xs ${on ? 'btn-cyan' : 'btn-ghost'}" data-action="wp-studio-topo-op" data-val="${v}">${lbl}</button>`;
            }).join('')}
          </div>
        </div>` : ''}

      ${mode === 'image' ? `
        <div class="panel col mb-3" style="gap:10px">
          <span class="small bold">Imagem de fundo</span>
          <div class="row-wrap" style="gap:8px">
            <label class="btn btn-sm btn-primary" style="cursor:pointer">
              ${icon('image', 14)} Galeria
              <input type="file" accept="image/*" class="hidden" data-action="wp-studio-upload">
            </label>
            ${wp.imageUrl ? `<button type="button" class="btn btn-sm btn-ghost" data-action="wp-studio-clear-img">Remover</button>` : ''}
          </div>
          <div class="row" style="gap:6px">
            <input type="url" class="input flex-1" id="wp-studio-url-input" placeholder="Ou cole URL (https://...)" value="${wp.imageUrl && wp.imageUrl.startsWith('http') ? esc(wp.imageUrl) : ''}">
            <button type="button" class="btn btn-sm btn-cyan" data-action="wp-studio-url-apply">Usar</button>
          </div>
        </div>` : ''}

      ${mode === 'solid' ? `
        <div class="panel col mb-3" style="gap:4px">
          <span class="small bold">Fundo sólido</span>
          <span class="tiny muted">Usa a cor limpa do tema ativo.</span>
        </div>` : ''}

      <!-- LEGIBILIDADE & ROTINA (COMPACTO E RECOLHÍVEL) -->
      <div class="panel col" style="gap:10px">
        <div class="between">
          <span class="small">Superfície dos cartões</span>
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs ${surface === 'solid' ? 'btn-primary' : 'btn-ghost'}" data-action="wp-studio-surface" data-surface="solid">Sólido</button>
            <button type="button" class="btn btn-xs ${surface === 'glass' ? 'btn-primary' : 'btn-ghost'}" data-action="wp-studio-surface" data-surface="glass">Vidro</button>
          </div>
        </div>

        ${mode !== 'solid' && mode !== 'topo' ? `
          <div class="slider-row">
            <div class="between">
              <label class="tiny muted" for="wp-studio-scrim-inp">Escurecer fundo</label>
              <span class="tiny mono primary" id="wp-studio-scrim-lbl">${scrimPct}%</span>
            </div>
            <input id="wp-studio-scrim-inp" class="range-input" type="range" min="0" max="85" step="1" value="${scrimPct}" data-action="wp-studio-scrim">
          </div>` : ''}

        <details class="vida-details">
          <summary><span class="small">Fundo durante rotinas</span><span class="tiny muted">${esc(sbg.mode || 'aurora')}</span></summary>
          <div class="col mt-2" style="gap:8px">
            <div class="seg-scroll">
              ${[['aurora', 'Aurora'], ['theme', 'Limpo'], ['topo', 'Relevo'], ['image', 'Foto']].map(([id, lbl]) => `
                <button type="button" class="seg-chip ${sbg.mode === id ? 'active' : ''}" data-action="wp-studio-swp-mode" data-mode="${id}">${lbl}</button>
              `).join('')}
            </div>
            ${sbg.mode === 'image' ? `
              <div class="row-wrap" style="gap:8px;align-items:center">
                <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                  Escolher foto
                  <input type="file" accept="image/*" class="hidden" data-action="wp-studio-swp-upload">
                </label>
                ${sbg.imageUrl ? '<span class="tiny primary">✓ Salva</span>' : '<span class="tiny dim">Sem foto</span>'}
              </div>` : ''}
          </div>
        </details>
      </div>
    </section>
  `;
}

export const FUNDOS_ACTIONS = {
  'wp-studio-back': (_, render) => {
    const ret = state.ui.fundosReturn || { tab: '01', vida: 'hoje' };
    state.activeTab = ret.tab || '01';
    if (ret.tab === '07') state.subTabs.vida = ret.vida || 'hoje';
    state.ui.fundosReturn = null;
    playSfx('click');
    saveState({ notify: false });
    render();
    window.scrollTo({ top: 0 });
  },
  'wp-studio-mode': (el, render) => {
    const wp = ensureWp();
    wp.mode = el.dataset.mode || 'custom';
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-style': (el, render) => {
    const wp = ensureWp();
    wp.mode = 'custom';
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), style: el.dataset.style || 'mesh' };
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-palette': (el, render) => {
    const pal = CUSTOM_WALLPAPER_PALETTES.find((p) => p.id === el.dataset.id);
    if (!pal) return;
    const wp = ensureWp();
    wp.mode = 'custom';
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), c1: pal.c1, c2: pal.c2, c3: pal.c3, style: pal.style };
    playSfx('pop');
    haptic('light');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-random': (_, render) => {
    const wp = ensureWp();
    const styles = CUSTOM_WALLPAPER_STYLES.map((s) => s.id);
    const isLight = document.documentElement.getAttribute('data-mode') === 'light';
    wp.mode = 'custom';
    wp.custom = {
      ...normalizeCustomWallpaper(wp.custom),
      style: styles[Math.floor(Math.random() * styles.length)],
      c1: randomHex(),
      c2: randomHex(),
      c3: isLight ? '#f4f7fb' : '#070a10',
      angle: Math.floor(Math.random() * 72) * 5,
      seed: Math.floor(Math.random() * 9999) + 1
    };
    playSfx('pop');
    haptic('light');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-pattern': (el, render) => {
    const wp = ensureWp();
    wp.mode = 'custom';
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), pattern: el.dataset.pattern || 'none' };
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-seed': (_, render) => {
    const wp = ensureWp();
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), seed: Math.floor(Math.random() * 9999) + 1 };
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-save': (_, render) => {
    const wp = ensureWp();
    const cfg = normalizeCustomWallpaper(wp.custom);
    const styleName = CUSTOM_WALLPAPER_STYLES.find((s) => s.id === cfg.style)?.label || 'Fundo';
    const item = { id: uid('wp'), name: `${styleName} ${wp.saved.length + 1}`, cfg };
    wp.saved.unshift(item);
    wp.saved = wp.saved.slice(0, 12);
    playSfx('task_complete');
    haptic('success');
    saveState();
    render();
    toast('Fundo salvo nos seus fundos!', 'emerald');
  },
  'wp-custom-apply-saved': (el, render) => {
    const wp = ensureWp();
    const item = wp.saved.find((x) => x.id === el.dataset.id);
    if (!item) return;
    wp.mode = 'custom';
    wp.custom = normalizeCustomWallpaper(item.cfg);
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-custom-del-saved': (el, render) => {
    const wp = ensureWp();
    const idx = wp.saved.findIndex((x) => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = wp.saved.splice(idx, 1);
    playSfx('uncheck');
    saveState();
    render();
    toastUndo(`"${removed.name}" removido.`, () => {
      wp.saved.splice(Math.min(idx, wp.saved.length), 0, removed);
      saveState();
      render();
    });
  },
  'wp-studio-preset': (el, render) => {
    const wp = ensureWp();
    wp.mode = 'preset';
    wp.preset = el.dataset.preset || 'obsidian-mesh';
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-studio-seed': (_, render) => {
    const wp = ensureWp();
    wp.seed = Math.floor(Math.random() * 9999) + 1;
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-studio-topo-op': (el, render) => {
    const wp = ensureWp();
    wp.opacity = Number(el.dataset.val) || 0.16;
    playSfx('click');
    applyWallpaper();
    saveState();
    render();
  },
  'wp-studio-clear-img': (_, render) => {
    const wp = ensureWp();
    wp.imageUrl = '';
    applyWallpaper();
    saveState();
    render();
    toast('Imagem de fundo removida.', '');
  },
  'wp-studio-url-apply': (_, render) => {
    const raw = String(document.getElementById('wp-studio-url-input')?.value || '').trim();
    const safe = safeImageUrl(raw);
    if (!safe) return toast('Cole uma URL válida começando com https://', 'amber');
    const wp = ensureWp();
    wp.imageUrl = safe;
    wp.mode = 'image';
    playSfx('task_complete');
    applyWallpaper();
    saveState();
    render();
    toast('Fundo atualizado!', 'emerald');
  },
  'wp-studio-surface': (el, render) => {
    const surf = el.dataset.surface;
    if (!['solid', 'glass'].includes(surf)) return;
    state.ui.surface = surf;
    playSfx('click');
    applyThemePreferences();
    saveState();
    render();
  },
  'wp-studio-swp-mode': (el, render) => {
    state.ui.sessionBg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };
    state.ui.sessionBg.mode = el.dataset.mode || 'aurora';
    playSfx('click');
    saveState();
    render();
  }
};

export function handleFundosInput(act, el) {
  if (act === 'wp-custom-color') {
    const wp = ensureWp();
    const key = el.dataset.key;
    if (!['c1', 'c2', 'c3'].includes(key)) return false;
    wp.mode = 'custom';
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), [key]: el.value };
    if (el.parentElement) el.parentElement.style.background = el.value;
    applyWallpaper();
    updateLivePreviewDom(wp);
    saveState({ notify: false });
    return true;
  }
  if (act === 'wp-custom-angle') {
    const wp = ensureWp();
    const deg = Math.max(0, Math.min(360, Number(el.value) || 0));
    wp.mode = 'custom';
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), angle: deg };
    const lbl = document.getElementById('wp-custom-angle-lbl');
    if (lbl) lbl.textContent = `${deg}°`;
    applyWallpaper();
    updateLivePreviewDom(wp);
    saveState({ notify: false });
    return true;
  }
  if (act === 'wp-custom-pat-op') {
    const wp = ensureWp();
    const pct = Math.max(6, Math.min(36, Number(el.value) || 16));
    wp.custom = { ...normalizeCustomWallpaper(wp.custom), patternOpacity: Number((pct / 100).toFixed(2)) };
    const lbl = document.getElementById('wp-custom-pat-op-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    applyWallpaper();
    saveState({ notify: false });
    return true;
  }
  if (act === 'wp-studio-scrim') {
    const wp = ensureWp();
    const pct = Math.max(0, Math.min(85, Number(el.value) || 0));
    const scrim = Number((pct / 100).toFixed(2));
    state.ui.glass = state.ui.glass || { blur: 16, opacity: 0.64, scrim: 0.28, noise: true };
    state.ui.glass.scrim = scrim;
    wp.dim = scrim;
    const eff = (wp.mode === 'custom' || wp.mode === 'preset') ? Number((scrim * 0.45).toFixed(2)) : scrim;
    document.documentElement.style.setProperty('--scrim-opacity', String(eff));
    const lbl = document.getElementById('wp-studio-scrim-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    updateLivePreviewDom(wp);
    saveState({ notify: false });
    return true;
  }
  return false;
}

export function handleFundosChange(act, el, render) {
  if (act === 'wp-studio-upload' && el.files?.[0]) {
    const file = el.files[0];
    el.value = '';
    compressImageFileToDataUrl(file, 1440, 0.8, { aspect: '9:16', title: 'Ajustar fundo do app' }).then((dataUrl) => {
      const wp = ensureWp();
      wp.imageUrl = dataUrl;
      wp.mode = 'image';
      applyWallpaper();
      saveState();
      render();
      toast('Imagem de fundo salva!', 'emerald');
    }).catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
    return true;
  }
  if (act === 'wp-studio-swp-upload' && el.files?.[0]) {
    const file = el.files[0];
    el.value = '';
    compressImageFileToDataUrl(file, 1440, 0.8, { aspect: '9:16', title: 'Ajustar fundo da sessão' }).then((dataUrl) => {
      state.ui.sessionBg = state.ui.sessionBg || { mode: 'image', imageUrl: '', dim: 0.72 };
      state.ui.sessionBg.imageUrl = dataUrl;
      state.ui.sessionBg.mode = 'image';
      saveState();
      render();
      toast('Fundo da sessão salvo!', 'emerald');
    }).catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
    return true;
  }
  return false;
}
