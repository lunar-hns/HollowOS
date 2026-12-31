import { logError } from './services/logger.js';
import { motionOff } from './services/motion.js';
/* -------------------- CONSTANTES GLOBAIS -------------------- */
export const DAYS_PT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

/* Navegação do modo Clássico: 3 grupos na barra inferior (Corpo, Vida no meio e Foco) com submenus. */
export const NAV_GROUPS = [
  {
    id: 'corpo',
    label: 'Corpo',
    short: 'Corpo',
    ico: 'heart',
    defaultTab: '09',
    tabs: [
      { id: '09', label: 'Corpo' },
      { id: '04', label: 'Treino' },
      { id: '02', label: 'Dieta' },
      { id: '08', label: 'Mente' }
    ]
  },
  {
    id: 'hoje',
    label: 'Vida',
    short: 'Vida',
    ico: 'sun',
    defaultTab: '01',
    tabs: [{ id: '01', label: 'Vida' }]
  },
  {
    id: 'foco',
    label: 'Foco',
    short: 'Foco',
    ico: 'target',
    defaultTab: '03',
    tabs: [
      { id: '03', label: 'Estudos' },
      { id: '06', label: 'Projetos' },
      { id: '05', label: 'Cadernos' }
    ]
  }
];

export function getGroupForTab(tabId) {
  if (tabId === '07') return NAV_GROUPS.find(g => g.id === 'hoje') || NAV_GROUPS[0];
  if (tabId === '10') return NAV_GROUPS.find(g => g.id === 'corpo') || NAV_GROUPS[0];
  return NAV_GROUPS.find(g => g.tabs.some(t => t.id === tabId)) || NAV_GROUPS[0];
}

export function getOrderedNavGroups(order = []) {
  const valid = Array.isArray(order) ? order.filter(id => NAV_GROUPS.some(g => g.id === id)) : [];
  const missing = NAV_GROUPS.map(g => g.id).filter(id => !valid.includes(id));
  return [...valid, ...missing].map(id => NAV_GROUPS.find(g => g.id === id));
}

/* -------------------- IDS & SEGURANÇA HTML -------------------- */
export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Permite apenas URLs http(s) ou caminhos relativos, bloqueando esquemas inseguros (ex.: javascript:). */
export function safeHref(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') || raw.startsWith('./') || raw.startsWith('#')) return raw;
  try {
    const withProto = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProto);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
  } catch (err) {
    return '';
  }
}

/** Valida URLs de imagem (http/https/relativa ou data:image raster seguro) para CSS url() e <img>. */
export function safeImageUrl(url) {
  const raw = String(url || '').trim();
  if (!raw || /["'()\r\n\\]/.test(raw)) return '';
  if (/^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
    return raw;
  }
  return safeHref(raw);
}

/** Extrai o ID de 11 caracteres de uma URL do YouTube (watch, youtu.be, shorts, embed). */
export function extractYouTubeId(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : '';
}

/* -------------------- DATAS & TIMERS -------------------- */
export function todayISO() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function todayDayPT() {
  const jsDay = new Date().getDay(); // 0=Dom, 1=Seg...
  const map = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return map[jsDay] || 'Seg';
}

export function isoDaysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function diffDaysFromToday(iso) {
  if (!iso) return 999;
  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${iso}T00:00:00`);
  return Math.round((today - target) / 86400000);
}

export function fmtShortDate(iso) {
  if (!iso || iso.length < 10) return '--/--';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export function fmtFullDateBR(iso) {
  if (!iso || iso.length < 10) return '--/--/----';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export function fmtMonthYear(iso) {
  if (!iso || iso.length < 7) return 'Sem data';
  const year = iso.slice(0, 4);
  const monthIdx = Math.max(0, Math.min(11, Number(iso.slice(5, 7)) - 1));
  return `${MONTHS_PT[monthIdx]} ${year}`;
}

export function nowHHMM() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function fmtTimer(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function fmtDurationShort(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!total) return '';
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return secs ? `${mins}m${String(secs).padStart(2, '0')}` : `${mins}m`;
}

export function fmtMinutesHours(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

/* -------------------- FORMATAÇÃO -------------------- */
export function money(value) {
  const amount = Number(value) || 0;
  return `R$ ${amount.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** Concordância simples: plural(1, 'ativo', 'ativos') -> "1 ativo" */
export function plural(count, singular, pluralForm) {
  const n = Number(count) || 0;
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

/* -------------------- FEEDBACK & CLIPBOARD -------------------- */
/** Toast sai com animação (css/motion.css); o botão dele deixa de ser clicável na hora. */
function leaveToast(el) {
  if (!el?.isConnected || el.classList.contains('is-leaving')) return;
  if (motionOff()) { el.remove(); return; }
  el.classList.add('is-leaving');
  el.querySelectorAll('.toast-undo-btn').forEach((b) => { b.classList.replace('toast-undo-btn', 'toast-undo-gone'); b.disabled = true; });
  el.addEventListener('animationend', () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 400);
}

export function toast(message, tone = '') {
  try {
    if (tone === 'rose' && typeof window !== 'undefined' && window.__hollowAudio) {
      window.__hollowAudio.playSfx('error');
    }
    const wrap = document.getElementById('toast-wrap');
    if (!wrap) return;

    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = message;
    wrap.appendChild(el);

    setTimeout(() => {
      try {
        leaveToast(el);
      } catch (err) { logError('utils.js:244', err); }
    }, 3000);
  } catch (err) { logError('utils.js:246', err); }
}

/** Toast interativo com botão "Desfazer" (5s) para exclusões rápidas sem modal de confirmação. */
export function toastUndo(message, onUndo, tone = '', label = 'Desfazer') {
  try {
    const wrap = document.getElementById('toast-wrap');
    if (!wrap) return;

    const el = document.createElement('div');
    el.className = `toast toast-interactive ${tone}`;
    const span = document.createElement('span');
    span.textContent = message;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo-btn';
    btn.textContent = label;

    let undone = false;
    const dismiss = () => {
      try { leaveToast(el); } catch (err) { logError('utils.js:266', err); }
    };
    const timer = setTimeout(dismiss, 5200);

    btn.onclick = () => {
      if (undone) return;
      undone = true;
      clearTimeout(timer);
      dismiss();
      try { if (typeof onUndo === 'function') onUndo(); } catch (err) { logError('utils.js:275', err); }
    };

    el.appendChild(span);
    el.appendChild(btn);
    wrap.appendChild(el);
  } catch (err) { logError('utils.js:281', err); }
}

export function safeCopy(text, successMsg = 'Copiado!') {
  try {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => toast(successMsg, 'emerald'))
        .catch(() => fallbackCopy(text, successMsg));
      return;
    }
  } catch (err) { logError('utils.js:293', err); }
  fallbackCopy(text, successMsg);
}

export function fallbackCopy(text, successMsg = 'Copiado!') {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();

    const ok = document.execCommand('copy');
    textarea.remove();
    toast(ok ? successMsg : 'Use Ctrl+C para copiar', ok ? 'emerald' : 'amber');
  } catch (err) {
    toast('Use Ctrl+C para copiar', 'amber');
  }
}

/* -------------------- HELPERS DE LISTAS & EVENTOS -------------------- */
/** Executa a função associada à ação `act` dentro do mapa `actions`. */
export function dispatchAction(actions, act, el, render) {
  const handler = actions[act];
  if (!handler) return false;
  handler(el, render);
  return true;
}

let imageCropperHook = null;
let multiImageCropperHook = null;

/** Registra o editor visual de recorte/zoom chamado automaticamente ao enviar uma foto. */
export function setImageCropper(fn) {
  imageCropperHook = typeof fn === 'function' ? fn : null;
}

/** Registra o editor visual em lote estilo Instagram para seleção múltipla de fotos. */
export function setMultiImageCropper(fn) {
  multiImageCropperHook = typeof fn === 'function' ? fn : null;
}

/** Processa vários arquivos de imagem de uma vez (com editor em lote estilo Instagram quando fora de webdriver). */
export async function compressImageFilesToDataUrls(files, maxSize = 1280, quality = 0.82, options = {}) {
  const list = Array.from(files || []).filter(Boolean);
  if (!list.length) return [];
  const allowCrop = options.crop !== false
    && typeof multiImageCropperHook === 'function'
    && typeof document !== 'undefined'
    && (Boolean(options.forceCrop) || Boolean(globalThis.__HOLLOW_FORCE_CROP) || !globalThis.navigator?.webdriver);
  if (allowCrop) {
    return multiImageCropperHook(list, {
      maxSize,
      quality,
      aspect: options.aspect || 'free',
      round: Boolean(options.round),
      previewMode: options.previewMode || '',
      title: options.title || 'Ajustar fotos'
    });
  }
  const out = [];
  for (const file of list) {
    const url = await compressImageFileToDataUrl(file, maxSize, quality, { ...options, crop: false });
    if (url) out.push(url);
  }
  return out;
}

/** Comprime uma imagem enviada pelo dispositivo para DataURL leve (ideal p/ avatar e wallpapers). */
export function compressImageFileToDataUrl(file, maxSize = 1280, quality = 0.82, options = {}) {
  if (!file) return Promise.reject(new Error('Arquivo inválido.'));
  const allowCrop = options.crop !== false
    && typeof imageCropperHook === 'function'
    && typeof document !== 'undefined'
    && (Boolean(options.forceCrop) || Boolean(globalThis.__HOLLOW_FORCE_CROP) || !globalThis.navigator?.webdriver);
  if (allowCrop) {
    return imageCropperHook(file, {
      maxSize,
      quality,
      aspect: options.aspect || 'free',
      round: Boolean(options.round),
      previewMode: options.previewMode || '',
      title: options.title || 'Ajustar foto'
    });
  }
  return new Promise((resolve, reject) => {
    const drawToJpeg = (img) => {
      let w = img.naturalWidth || img.width || maxSize;
      let h = img.naturalHeight || img.height || maxSize;
      if (w > maxSize || h > maxSize) {
        const scale = Math.min(maxSize / w, maxSize / h);
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', quality);
    };
    const readWithFileReader = () => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.onload = () => {
        const rawUrl = String(reader.result || '');
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const out = drawToJpeg(img);
              if (out) return resolve(out);
            } catch (err) { /* fallback abaixo */ }
            if (safeImageUrl(rawUrl)) return resolve(rawUrl);
            reject(new Error('Formato de imagem não suportado.'));
          };
          img.onerror = () => {
            if (safeImageUrl(rawUrl)) return resolve(rawUrl);
            reject(new Error('Não foi possível abrir a imagem.'));
          };
          img.src = rawUrl;
        } catch (err) {
          if (safeImageUrl(rawUrl)) return resolve(rawUrl);
          reject(new Error('Não foi possível abrir a imagem.'));
        }
      };
      reader.readAsDataURL(file);
    };

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      let objUrl = '';
      try {
        objUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          try {
            const out = drawToJpeg(img);
            URL.revokeObjectURL(objUrl);
            if (out) return resolve(out);
          } catch (err) {
            URL.revokeObjectURL(objUrl);
          }
          readWithFileReader();
        };
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          readWithFileReader();
        };
        img.src = objUrl;
        return;
      } catch (err) {
        if (objUrl) URL.revokeObjectURL(objUrl);
      }
    }
    readWithFileReader();
  });
}

/** Remove chaves perigosas (__proto__, constructor, prototype) de JSON vindo de fora. */
export function stripProtoPollution(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripProtoPollution);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = stripProtoPollution(v);
  }
  return clean;
}

