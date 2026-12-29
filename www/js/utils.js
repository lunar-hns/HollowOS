import { logError } from './services/logger.js';
/* -------------------- CONSTANTES GLOBAIS -------------------- */
export const DAYS_PT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export const NAV_ITEMS = [
  { id: '01', label: 'Hoje', short: 'Hoje', ico: 'sun' },
  { id: '02', label: 'Dieta', short: 'Dieta', ico: 'utensils' },
  { id: '03', label: 'Estudos', short: 'Estudos', ico: 'book' },
  { id: '04', label: 'Treino', short: 'Treino', ico: 'dumbbell' },
  { id: '05', label: 'Cadernos', short: 'Cadernos', ico: 'notebook' },
  { id: '06', label: 'Projetos', short: 'Projetos', ico: 'folder' },
  { id: '07', label: 'Vida', short: 'Vida', ico: 'compass' }
];

/* Navegação direta por domínios independentes: Corpo, Treino, Dieta e Mente separados; Cadernos + Projetos unificados em Foco */
export const NAV_GROUPS = [
  {
    id: 'hoje',
    label: 'Hoje',
    short: 'Hoje',
    ico: 'sun',
    defaultTab: '01',
    tabs: [{ id: '01', label: 'Hoje' }]
  },
  {
    id: 'corpo',
    label: 'Corpo',
    short: 'Corpo',
    ico: 'heart',
    defaultTab: '09',
    tabs: [{ id: '09', label: 'Corpo' }]
  },
  {
    id: 'treino',
    label: 'Treino',
    short: 'Treino',
    ico: 'dumbbell',
    defaultTab: '04',
    tabs: [{ id: '04', label: 'Treino' }]
  },
  {
    id: 'dieta',
    label: 'Dieta',
    short: 'Dieta',
    ico: 'utensils',
    defaultTab: '02',
    tabs: [{ id: '02', label: 'Dieta' }]
  },
  {
    id: 'mente',
    label: 'Mente',
    short: 'Mente',
    ico: 'compass',
    defaultTab: '08',
    tabs: [{ id: '08', label: 'Mente' }]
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
  if (tabId === '10') return NAV_GROUPS.find(g => g.id === 'corpo') || NAV_GROUPS[0];
  return NAV_GROUPS.find(g => g.tabs.some(t => t.id === tabId)) || NAV_GROUPS[0];
}

export function getOrderedNavGroups(order = []) {
  const valid = Array.isArray(order) ? order.filter(id => NAV_GROUPS.some(g => g.id === id)) : [];
  const missing = NAV_GROUPS.map(g => g.id).filter(id => !valid.includes(id));
  return [...valid, ...missing].map(id => NAV_GROUPS.find(g => g.id === id));
}

export function getOrderedNavItems(order = []) {
  const valid = Array.isArray(order) ? order.filter(id => NAV_ITEMS.some(n => n.id === id)) : [];
  const missing = NAV_ITEMS.map(n => n.id).filter(id => !valid.includes(id));
  return [...valid, ...missing].map(id => NAV_ITEMS.find(n => n.id === id));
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

/** Extrai ID de playlist do YouTube quando presente. */
export function extractYouTubePlaylistId(url) {
  const raw = String(url || '').trim();
  const match = raw.match(/[?&]list=([a-zA-Z0-9_-]+)/);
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
        el.remove();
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
      try { el.remove(); } catch (err) { logError('utils.js:266', err); }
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
/** Converte linhas em subitens preservando status `done` de itens com mesmo texto. */
export function parseLinesToSub(text, existing = []) {
  const prevByText = new Map(
    (existing || []).map(item => [String(item.text || '').trim().toLowerCase(), item])
  );

  return String(text || '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const prev = prevByText.get(line.toLowerCase());
      return prev
        ? { id: prev.id, text: line, done: !!prev.done }
        : { id: uid('st'), text: line, done: false };
    });
}

/** Executa a função associada à ação `act` dentro do mapa `actions`. */
export function dispatchAction(actions, act, el, render) {
  const handler = actions[act];
  if (!handler) return false;
  handler(el, render);
  return true;
}

/** Comprime uma imagem enviada pelo dispositivo para DataURL leve (ideal p/ avatar e wallpapers). */
export function compressImageFileToDataUrl(file, maxSize = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Arquivo inválido.'));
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

