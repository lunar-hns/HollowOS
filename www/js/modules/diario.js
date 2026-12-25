import { logError } from '../services/logger.js';
import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  safeHref,
  todayISO,
  fmtShortDate,
  fmtMonthYear,
  toast,
  toastUndo,
  dispatchAction,
  compressImageFileToDataUrl
} from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { setPendingPhoto, clearPendingPhoto, readDiaryPhotoWithAI } from '../services/ocr.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import { playSfx } from '../services/sound.js';
import { saveDiaryMediaBlob, getDiaryMediaUrl, deleteDiaryMediaBlob } from '../services/diaryMedia.js';

/* ==================== ESTILOS E CAPAS DE CADERNOS ==================== */
const NOTEBOOK_STYLES = [
  { id: 'classic', label: 'Capa Dura' },
  { id: 'spiral', label: 'Espiral' },
  { id: 'leather', label: 'Couro' },
  { id: 'minimal', label: 'Minimal' }
];

const NOTEBOOK_PATTERNS = [
  { id: 'none', label: 'Liso' },
  { id: 'dots', label: 'Pontilhado' },
  { id: 'grid', label: 'Grade' },
  { id: 'lines', label: 'Linhas' }
];

const COVER_PRESETS = [
  { id: 'emerald',   accent: '#40eac4', light: false, bg: 'linear-gradient(155deg, #0d2b27 0%, #174e46 55%, #091c1a 100%)' },
  { id: 'midnight',  accent: '#38bdf8', light: false, bg: 'linear-gradient(155deg, #0c1b33 0%, #1d3b66 55%, #071020 100%)' },
  { id: 'lavender',  accent: '#c084fc', light: false, bg: 'linear-gradient(155deg, #211338 0%, #44236b 55%, #120921 100%)' },
  { id: 'rose',      accent: '#fb7185', light: false, bg: 'linear-gradient(155deg, #33101d 0%, #611d36 55%, #1c0810 100%)' },
  { id: 'amber',     accent: '#fbbf24', light: false, bg: 'linear-gradient(155deg, #2e1d0b 0%, #5c3b15 55%, #1a1005 100%)' },
  { id: 'forest',    accent: '#4ade80', light: false, bg: 'linear-gradient(155deg, #0c2618 0%, #194d32 55%, #07170e 100%)' },
  { id: 'terracota', accent: '#fb923c', light: false, bg: 'linear-gradient(155deg, #3b1c12 0%, #733622 55%, #210e08 100%)' },
  { id: 'obsidian',  accent: '#94a3b8', light: false, bg: 'linear-gradient(155deg, #17171c 0%, #272730 55%, #0e0e12 100%)' },
  { id: 'cream',     accent: '#0f766e', light: true,  bg: 'linear-gradient(155deg, #f5efe2 0%, #e7dcc7 55%, #ded0b8 100%)' },
  { id: 'paper',     accent: '#3b82f6', light: true,  bg: 'linear-gradient(155deg, #eef2f7 0%, #dde5f0 55%, #d0dceb 100%)' }
];

function getBookCoverPreset(book, idx = 0) {
  if (book?.coverBg) {
    const found = COVER_PRESETS.find(p => p.id === book.coverBg);
    if (found) return found;
  }
  if (book?.color) {
    const col = String(book.color).toLowerCase();
    if (col.includes('40ea') || col.includes('4ade')) return COVER_PRESETS[0];
    if (col.includes('ff5c') || col.includes('fb71')) return COVER_PRESETS[3];
    if (col.includes('f8cd') || col.includes('f59e')) return COVER_PRESETS[4];
    if (col.includes('38bd')) return COVER_PRESETS[1];
    if (col.includes('a855')) return COVER_PRESETS[2];
  }
  return COVER_PRESETS[idx % COVER_PRESETS.length];
}

function getBookStyle(book) {
  return NOTEBOOK_STYLES.some(s => s.id === book?.coverStyle) ? book.coverStyle : 'classic';
}

function getBookPattern(book) {
  return NOTEBOOK_PATTERNS.some(p => p.id === book?.coverPattern) ? book.coverPattern : 'none';
}

/* ==================== ESTADO DE NAVEGAÇÃO DOS CADERNOS ==================== */
function getDiaryView() {
  const v = state.ui.diaryView || 'shelf';
  if (v === 'editor' && state.ui.openDiaryEntryId) return 'editor';
  if (v === 'book-editor') return 'book-editor';
  if (v === 'book' && state.ui.openDiaryBookId && state.diaryBooks.some(b => b.id === state.ui.openDiaryBookId)) {
    return 'book';
  }
  return 'shelf';
}

function getOpenBook() {
  return state.diaryBooks.find(b => b.id === state.ui.openDiaryBookId) || state.diaryBooks[0] || null;
}

/* ==================== SANITIZADOR HTML SEGURO PARA EDITOR RICO ==================== */
const ALLOWED_TAGS = new Set([
  'P', 'BR', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE',
  'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'MARK', 'A', 'LABEL', 'INPUT'
]);

function sanitizeRichHtml(rawHtml = '') {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') return esc(rawHtml);
  const doc = new DOMParser().parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 3) continue; // text
      if (child.nodeType !== 1) {
        child.remove();
        continue;
      }
      const tag = child.tagName.toUpperCase();
      if (!ALLOWED_TAGS.has(tag)) {
        const text = doc.createTextNode(child.textContent || '');
        child.replaceWith(text);
        continue;
      }
      // Remove todos atributos inseguros
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (tag === 'A' && name === 'href') {
          const safe = safeHref(attr.value);
          if (safe) {
            child.setAttribute('href', safe);
            child.setAttribute('target', '_blank');
            child.setAttribute('rel', 'noopener noreferrer');
          } else {
            child.removeAttribute('href');
          }
        } else if (tag === 'A' && (name === 'target' || name === 'rel')) {
          continue;
        } else if (tag === 'INPUT' && (name === 'type' || name === 'checked')) {
          if (name === 'type' && attr.value !== 'checkbox') child.setAttribute('type', 'checkbox');
        } else if (name === 'class' && attr.value === 'doc-check-line') {
          continue;
        } else {
          child.removeAttribute(attr.name);
        }
      }
      walk(child);
    }
  };

  walk(root);
  return root.innerHTML;
}

function plainTextToHtml(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return '';
  return clean
    .split(/\n{2,}/)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function htmlToPlainText(html = '') {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return String(html).replace(/<[^>]+>/g, ' ').trim();
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function makeSnippet(entry) {
  const raw = entry.content || htmlToPlainText(entry.contentHtml || '');
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    const att = entry.attachments || [];
    const links = entry.links || [];
    if (att.length || links.length) {
      return [
        att.filter(a => a.type === 'image').length ? 'Foto' : '',
        att.filter(a => a.type === 'audio').length ? 'Áudio' : '',
        links.length ? 'Link' : ''
      ].filter(Boolean).join(' · ');
    }
    return '';
  }
  return clean.length > 64 ? `${clean.slice(0, 64)}…` : clean;
}

/* ==================== RENDER: CAPA FÍSICA DO CADERNO ==================== */
function renderNotebookCoverHtml(book, idx = 0, { preview = false } = {}) {
  const preset = getBookCoverPreset(book, idx);
  const style = getBookStyle(book);
  const pattern = getBookPattern(book);
  const coverImg = book?.coverImage ? safeHref(book.coverImage) || (String(book.coverImage).startsWith('data:image/') ? book.coverImage : '') : '';
  const isLight = !coverImg && !!preset.light;
  const count = preview ? 0 : (state.diary || []).filter(e => e.book === book.id).length;

  const spiralHtml = style === 'spiral'
    ? `<span class="nb-spiral-rings" aria-hidden="true">${'<i></i>'.repeat(8)}</span>`
    : '';
  const patternHtml = pattern !== 'none'
    ? `<span class="nb-cover-pattern pat-${pattern}" aria-hidden="true"></span>`
    : '';

  return `
    <div
      class="nb-cover style-${style} ${isLight ? 'is-light' : ''}"
      style="--nb-bg:${preset.bg};--nb-accent:${esc(preset.accent)}"
    >
      ${coverImg ? `<img src="${esc(coverImg)}" alt="" class="nb-cover-img"><span class="nb-cover-scrim" aria-hidden="true"></span>` : ''}
      ${patternHtml}
      ${spiralHtml}
      <div class="nb-cover-top">
        <span class="nb-cover-label" aria-hidden="true"></span>
        <div class="nb-cover-title">${esc(book?.name || 'Sem nome')}</div>
      </div>
      <div class="nb-cover-bottom">
        <span class="nb-cover-count">${preview ? 'Capa' : `${count} ${count === 1 ? 'página' : 'páginas'}`}</span>
      </div>
    </div>
  `;
}

/* ==================== VIEW 1: ESTANTE DE CADERNOS (2 EM 2 + ARRASTAR + CADERNO TRACEJADO +) ==================== */
function renderBooksShelfView() {
  return `
    <section class="panel page-notes-editorial">
      <div class="between mb-3">
        <div class="sec-title">Cadernos</div>
      </div>

      <div class="nb-shelf-grid" id="nb-shelf-grid">
        ${state.diaryBooks.map((book, idx) => `
          <div
            class="nb-card-wrap"
            draggable="true"
            data-book-id="${esc(book.id)}"
          >
            <button
              type="button"
              style="width:100%;padding:0;border:none;background:none;display:block"
              data-action="diary-open-book"
              data-id="${esc(book.id)}"
              aria-label="Abrir caderno ${esc(book.name)}"
            >
              ${renderNotebookCoverHtml(book, idx)}
            </button>
          </div>
        `).join('')}

        <!-- Caderno vazio tracejado (+) no último lugar -->
        <button
          type="button"
          class="nb-add-card"
          data-action="diary-book-create-page"
          aria-label="Criar novo caderno"
        >
          <span class="nb-add-plus" aria-hidden="true">${icon('plus', 22)}</span>
        </button>
      </div>
    </section>
  `;
}

/* ==================== VIEW 2: PÁGINA DO CADERNO ABERTO ==================== */
function getBookEntries(bookId) {
  const query = (state.ui.diarySearch || '').trim().toLowerCase();
  return (state.diary || [])
    .filter(e =>
      e.book === bookId &&
      (!query || `${e.title || ''} ${e.content || ''} ${(e.tags || []).join(' ')}`.toLowerCase().includes(query))
    )
    .sort((a, b) => String(b.updatedAt || b.date || '').localeCompare(String(a.updatedAt || a.date || '')));
}

function renderBookPageRow(entry, accent) {
  const snippet = makeSnippet(entry);
  const imgCount = (entry.attachments || []).filter(a => a.type === 'image').length;
  const audCount = (entry.attachments || []).filter(a => a.type === 'audio').length;
  const lnkCount = (entry.links || []).length;

  const metaParts = [
    `<span class="mono">${fmtShortDate(entry.date)}</span>`,
    imgCount ? `<span class="primary">${imgCount} img</span>` : '',
    audCount ? `<span class="primary">${audCount} áudio</span>` : '',
    lnkCount ? `<span class="primary">${lnkCount} link</span>` : '',
    snippet ? `<span class="note-snippet">${esc(snippet)}</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return renderSwipeRow({
    id: entry.id,
    cls: 'note-editorial-row',
    surfaceAttrs: `data-action="diary-open-page" data-id="${esc(entry.id)}" role="button" tabindex="0" style="--note-color:${esc(accent)}"`,
    leadingHtml: `<span class="note-edge-bar" style="background:${esc(accent)}" aria-hidden="true"></span>`,
    titleHtml: esc(entry.title || 'Sem título'),
    metaHtml: metaParts,
    trailingHtml: `<span class="dim" aria-hidden="true">${icon('chevronRight', 14)}</span>`,
    leftActions: [
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'diary-del', attrs: { id: entry.id } }
    ]
  });
}

function renderBookPagesListHtml(book) {
  const entries = getBookEntries(book.id);
  const preset = getBookCoverPreset(book);

  if (!entries.length) {
    if ((state.ui.diarySearch || '').trim()) {
      return `
        <div class="empty-state-box">
          <div class="empty-state-title">Nada encontrado</div>
          <button type="button" class="btn btn-sm btn-ghost mt-2" data-action="diary-clear-filters">Limpar busca</button>
        </div>
      `;
    }
    return `
      <div class="empty-state-box">
        <div class="empty-state-ico">${icon('notebook', 22)}</div>
        <div class="empty-state-title">Caderno em branco</div>
        <button type="button" class="btn btn-sm btn-primary mt-2" data-action="diary-new-page">+ Nova página</button>
      </div>
    `;
  }

  const groups = new Map();
  entries.forEach(entry => {
    const label = fmtMonthYear(entry.date);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(entry);
  });

  return Array.from(groups.entries()).map(([monthLabel, list]) => `
    <div class="notes-group">
      <div class="notes-group-head">
        <span>${esc(monthLabel)}</span>
        <span class="dim">${list.length}</span>
      </div>
      <div class="list-stack">
        ${list.map(e => renderBookPageRow(e, preset.accent)).join('')}
      </div>
    </div>
  `).join('');
}

function renderOpenedBookView() {
  const book = getOpenBook();
  if (!book) return renderBooksShelfView();
  const preset = getBookCoverPreset(book);
  const searchOpen = !!state.ui.diarySearchOpen || !!(state.ui.diarySearch || '').trim();
  const count = getBookEntries(book.id).length;

  return `
    <section class="panel notes-panel page-notes-editorial">
      <div class="between" style="gap:6px">
        <div class="row" style="gap:6px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="diary-back-shelf" aria-label="Voltar aos cadernos">${icon('chevronLeft', 18)}</button>
          <span class="note-dot" style="background:${esc(preset.accent)}"></span>
          <div class="sec-title trunc-1">${esc(book.name)}</div>
          <span class="tiny mono dim">${count}</span>
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button
            type="button"
            class="btn btn-icon ${searchOpen ? 'primary' : ''}"
            data-action="diary-toggle-search"
            aria-label="Buscar"
            aria-pressed="${searchOpen}"
          >${icon('search', 15)}</button>
          <button
            type="button"
            class="btn btn-icon"
            data-action="diary-book-edit-page"
            data-id="${esc(book.id)}"
            aria-label="Personalizar capa"
            title="Personalizar capa"
          >${icon('edit', 15)}</button>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            data-action="diary-new-page"
            aria-label="Nova página"
          >${icon('plus', 15)}</button>
        </div>
      </div>

      ${searchOpen ? `
        <div class="notes-search-wrap">
          <span class="notes-search-ico" aria-hidden="true">${icon('search', 14)}</span>
          <input
            class="input notes-search-inp"
            id="diary-search-inp"
            placeholder="Buscar em ${esc(book.name)}..."
            value="${esc(state.ui.diarySearch || '')}"
            data-action="diary-search"
          >
        </div>
      ` : ''}

      <div id="diary-list">
        ${renderBookPagesListHtml(book)}
      </div>
    </section>
  `;
}

/* ==================== VIEW 3: EDITOR DE PÁGINA ESTILO GOOGLE DOCS ==================== */
let activeRecorder = null;
let recordingChunks = [];
let recordingTimerId = null;
let recordingSec = 0;
let autoSaveTimer = null;

function isRecordingAudio() {
  return !!activeRecorder && activeRecorder.state === 'recording';
}

function stopRecorderCleanup() {
  if (recordingTimerId) {
    clearInterval(recordingTimerId);
    recordingTimerId = null;
  }
  recordingSec = 0;
  if (activeRecorder && activeRecorder.state !== 'inactive') {
    try { activeRecorder.stop(); } catch (err) { logError('diario.js:417', err); }
  }
  activeRecorder = null;
}

function getActiveEditorEntry() {
  const id = state.ui.openDiaryEntryId;
  if (!id) return null;
  return (state.diary || []).find(e => e.id === id) || null;
}

function renderDocumentAttachmentsHtml(entry) {
  const photos = (entry.attachments || []).filter(a => a.type === 'image');
  const audios = (entry.attachments || []).filter(a => a.type === 'audio');
  const links = entry.links || [];
  if (!photos.length && !audios.length && !links.length) return '';

  return `
    <div class="doc-attachments">
      ${photos.length ? `
        <div class="doc-photos-grid">
          ${photos.map(ph => `
            <div class="doc-photo-tile">
              <img data-diary-media-img="${esc(ph.id)}" alt="${esc(ph.name || 'Foto')}" data-action="doc-photo-view" data-mid="${esc(ph.id)}">
              <button type="button" class="doc-att-del" data-action="doc-att-del" data-mid="${esc(ph.id)}" aria-label="Remover foto">✕</button>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${audios.length ? `
        <div class="col" style="gap:8px">
          ${audios.map(au => `
            <div class="doc-audio-card">
              <div class="between">
                <div class="row" style="gap:6px;min-width:0">
                  ${icon('mic', 13, 'primary')}
                  <span class="tiny bold trunc-1">${esc(au.name || 'Áudio')}</span>
                </div>
                <button type="button" class="btn btn-icon danger" style="width:26px;height:26px;min-width:26px;min-height:26px" data-action="doc-att-del" data-mid="${esc(au.id)}" aria-label="Remover áudio">✕</button>
              </div>
              <audio controls preload="metadata" data-diary-media-audio="${esc(au.id)}"></audio>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${links.length ? `
        <div class="doc-links-list">
          ${links.map(lk => {
            const href = safeHref(lk.url);
            if (!href) return '';
            return `
              <span class="doc-link-chip">
                ${icon('link', 12)}
                <a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(lk.label || lk.url)} ↗</a>
                <button type="button" class="doc-link-del" data-action="doc-link-del" data-lid="${esc(lk.id)}" aria-label="Remover link">✕</button>
              </span>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderDocumentEditorView() {
  const entry = getActiveEditorEntry();
  if (!entry) return renderOpenedBookView();
  const bodyHtml = entry.contentHtml != null ? sanitizeRichHtml(entry.contentHtml) : plainTextToHtml(entry.content || '');
  const rec = isRecordingAudio();

  return `
    <section class="panel doc-page" id="doc-editor-page" data-entry-id="${esc(entry.id)}">
      <div class="doc-topbar">
        <div class="row" style="gap:6px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="doc-back" aria-label="Voltar ao caderno">${icon('chevronLeft', 18)}</button>
          <span class="doc-save-state" id="doc-save-state">Salvo</span>
        </div>
        <div class="row" style="gap:5px;flex-shrink:0">
          <button type="button" class="btn btn-icon danger" data-action="doc-delete-current" aria-label="Apagar página">${icon('trash', 15)}</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="doc-save-now">Salvar</button>
        </div>
      </div>

      <!-- Barra de formatação estilo Google Docs -->
      <div class="doc-toolbar" role="toolbar" aria-label="Formatação de texto">
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="formatBlock" data-val="H1" title="Título 1">H1</button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="formatBlock" data-val="H2" title="Título 2">H2</button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="formatBlock" data-val="P" title="Texto normal">T</button>
        <span class="doc-tool-sep" aria-hidden="true"></span>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="bold" title="Negrito"><strong>B</strong></button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="italic" title="Itálico"><em>I</em></button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="underline" title="Sublinhado"><u>U</u></button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="strikeThrough" title="Tachado"><s>S</s></button>
        <span class="doc-tool-sep" aria-hidden="true"></span>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="insertUnorderedList" title="Lista">•</button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="insertOrderedList" title="Lista numerada">1.</button>
        <button type="button" class="doc-tool-btn" data-action="doc-insert-check" title="Checklist">☑</button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="formatBlock" data-val="BLOCKQUOTE" title="Citação">”</button>
        <button type="button" class="doc-tool-btn" data-action="doc-highlight" title="Realçar">🖍</button>
        <span class="doc-tool-sep" aria-hidden="true"></span>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="undo" title="Desfazer">↶</button>
        <button type="button" class="doc-tool-btn" data-action="doc-fmt" data-cmd="redo" title="Refazer">↷</button>
      </div>

      <!-- Barra de anexos: Escanear, Fotos, Áudios e Links -->
      <div class="doc-media-bar">
        <label class="doc-media-btn">
          ${icon('scan', 14)} Escanear
          <input type="file" accept="image/*" capture="environment" class="hidden" data-action="doc-scan-photo">
        </label>
        <label class="doc-media-btn">
          ${icon('image', 14)} Foto
          <input type="file" accept="image/*" multiple class="hidden" data-action="doc-add-photo">
        </label>
        <button type="button" class="doc-media-btn ${rec ? 'recording' : ''}" id="doc-rec-btn" data-action="doc-toggle-record">
          ${icon(rec ? 'square' : 'mic', 14)} <span id="doc-rec-lbl">${rec ? `Parar (${recordingSec}s)` : 'Gravar'}</span>
        </button>
        <label class="doc-media-btn">
          ${icon('music', 14)} Áudio
          <input type="file" accept="audio/*" class="hidden" data-action="doc-add-audio">
        </label>
        <button type="button" class="doc-media-btn" data-action="doc-add-link">
          ${icon('link', 14)} Link
        </button>
      </div>

      <!-- Folha do documento -->
      <div class="doc-paper">
        <input
          class="doc-title-input"
          id="doc-title"
          value="${esc(entry.title || '')}"
          placeholder="Título da página"
          data-action="doc-title-input"
        >
        <div
          class="doc-editor-body"
          id="doc-body"
          contenteditable="true"
          spellcheck="true"
          data-placeholder="Comece a escrever..."
        >${bodyHtml}</div>

        <div id="doc-attachments-wrap">
          ${renderDocumentAttachmentsHtml(entry)}
        </div>
      </div>
    </section>
  `;
}

/* ==================== VIEW 4: PÁGINA PRÓPRIA PARA CRIAR / PERSONALIZAR CADERNO ==================== */
let bookDraft = null;

function ensureBookDraft() {
  if (bookDraft) return bookDraft;
  const editing = state.ui.editingBookId
    ? state.diaryBooks.find(b => b.id === state.ui.editingBookId)
    : null;
  if (editing) {
    const preset = getBookCoverPreset(editing);
    bookDraft = {
      id: editing.id,
      name: editing.name || '',
      coverStyle: getBookStyle(editing),
      coverBg: preset.id,
      coverPattern: getBookPattern(editing),
      coverImage: editing.coverImage || ''
    };
  } else {
    const nextPreset = COVER_PRESETS[state.diaryBooks.length % COVER_PRESETS.length];
    bookDraft = {
      id: '',
      name: '',
      coverStyle: 'classic',
      coverBg: nextPreset.id,
      coverPattern: 'none',
      coverImage: ''
    };
  }
  return bookDraft;
}

function renderBookCreatorView() {
  const draft = ensureBookDraft();
  const isEditing = !!draft.id;
  const canDelete = isEditing && state.diaryBooks.length > 1;

  return `
    <section class="panel col" style="gap:14px">
      <div class="between">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="diary-book-editor-cancel" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">${isEditing ? 'Personalizar Caderno' : 'Novo Caderno'}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="diary-book-editor-save">Salvar</button>
      </div>

      <!-- Prévia ao vivo da capa -->
      <div class="nb-preview-stage" id="nb-draft-preview">
        ${renderNotebookCoverHtml({
          name: draft.name || 'Meu Caderno',
          coverStyle: draft.coverStyle,
          coverBg: draft.coverBg,
          coverPattern: draft.coverPattern,
          coverImage: draft.coverImage
        }, 0, { preview: true })}
      </div>

      <div class="field mb-0">
        <label class="label">Nome</label>
        <input
          class="input"
          id="nb-draft-name"
          value="${esc(draft.name)}"
          placeholder="Ex: Diário, Estudos, Projetos"
          data-action="nb-draft-name"
        >
      </div>

      <div>
        <div class="label">Tipo de caderno</div>
        <div class="seg-control" role="radiogroup">
          ${NOTEBOOK_STYLES.map(st => `
            <button
              type="button"
              class="seg-option ${draft.coverStyle === st.id ? 'active' : ''}"
              data-action="nb-draft-style"
              data-style="${st.id}"
            >${st.label}</button>
          `).join('')}
        </div>
      </div>

      <div>
        <div class="label">Fundo da capa</div>
        <div class="nb-swatch-grid">
          ${COVER_PRESETS.map(p => `
            <button
              type="button"
              class="nb-swatch-btn ${!draft.coverImage && draft.coverBg === p.id ? 'active' : ''}"
              style="background:${p.bg}"
              data-action="nb-draft-bg"
              data-bg="${p.id}"
              aria-label="${p.id}"
            ></button>
          `).join('')}
        </div>
      </div>

      <div>
        <div class="label">Textura</div>
        <div class="seg-control" role="radiogroup">
          ${NOTEBOOK_PATTERNS.map(pt => `
            <button
              type="button"
              class="seg-option ${draft.coverPattern === pt.id ? 'active' : ''}"
              data-action="nb-draft-pattern"
              data-pattern="${pt.id}"
            >${pt.label}</button>
          `).join('')}
        </div>
      </div>

      <div class="card between">
        <div class="small bold">Foto na capa</div>
        <div class="row" style="gap:6px">
          <label class="btn btn-xs btn-cyan" style="cursor:pointer">
            Escolher
            <input type="file" accept="image/*" class="hidden" data-action="nb-draft-cover-img">
          </label>
          ${draft.coverImage ? `<button type="button" class="btn btn-xs btn-ghost" data-action="nb-draft-cover-clear">Remover</button>` : ''}
        </div>
      </div>

      ${canDelete ? `
        <button type="button" class="btn btn-sm btn-rose" data-action="diary-book-delete-current">Excluir caderno</button>
      ` : ''}
    </section>
  `;
}

/* ==================== RENDER PRINCIPAL ==================== */
export function renderDiario() {
  const view = getDiaryView();
  if (view === 'editor') return renderDocumentEditorView();
  if (view === 'book-editor') return renderBookCreatorView();
  if (view === 'book') return renderOpenedBookView();
  return renderBooksShelfView();
}

/* ==================== PERSISTÊNCIA DO DOCUMENTO & MÍDIAS ==================== */
function syncCurrentDocFromDom(silent = true) {
  const entry = getActiveEditorEntry();
  if (!entry) return false;
  const titleEl = document.getElementById('doc-title');
  const bodyEl = document.getElementById('doc-body');
  if (!titleEl && !bodyEl) return false;

  if (bodyEl) {
    // Sincroniza atributo checked dos checkboxes antes de serializar innerHTML
    bodyEl.querySelectorAll('input[type="checkbox"]').forEach(chk => {
      if (chk.checked) chk.setAttribute('checked', 'checked');
      else chk.removeAttribute('checked');
    });
    entry.contentHtml = sanitizeRichHtml(bodyEl.innerHTML);
    entry.content = htmlToPlainText(entry.contentHtml);
  }
  const rawTitle = titleEl ? titleEl.value.trim() : (entry.title || '');
  const autoTitle = (entry.content || '').slice(0, 46);
  entry.title = rawTitle || autoTitle || 'Sem título';
  entry.updatedAt = todayISO();
  saveState({ notify: false });
  const st = document.getElementById('doc-save-state');
  if (st) st.textContent = 'Salvo';
  if (!silent) toast('Página salva!', 'emerald');
  return true;
}

function scheduleDocAutoSave() {
  const st = document.getElementById('doc-save-state');
  if (st) st.textContent = 'Salvando…';
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    syncCurrentDocFromDom(true);
  }, 550);
}

async function hydrateMediaAttachments(container) {
  if (!container) return;
  const imgs = container.querySelectorAll('img[data-diary-media-img]');
  for (const img of imgs) {
    const id = img.dataset.diaryMediaImg;
    if (!id || img.src) continue;
    const url = await getDiaryMediaUrl(id);
    if (url) img.src = url;
  }
  const audios = container.querySelectorAll('audio[data-diary-media-audio]');
  for (const aud of audios) {
    const id = aud.dataset.diaryMediaAudio;
    if (!id || aud.src) continue;
    const url = await getDiaryMediaUrl(id);
    if (url) aud.src = url;
  }
}

/* ==================== DRAG & DROP DE CADERNOS (DESKTOP + MOBILE) ==================== */
let suppressBookClickUntil = 0;

function reorderDiaryBooks(fromId, toId, render) {
  if (!fromId || !toId || fromId === toId) return;
  const fromIdx = state.diaryBooks.findIndex(b => b.id === fromId);
  const toIdx = state.diaryBooks.findIndex(b => b.id === toId);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = state.diaryBooks.splice(fromIdx, 1);
  state.diaryBooks.splice(toIdx, 0, moved);
  saveState();
  haptic('light');
  playSfx('swipe');
  render();
}

function setupShelfDragAndDrop(grid, render) {
  if (!grid || grid.dataset.dndReady) return;
  grid.dataset.dndReady = '1';

  // Desktop HTML5 Drag & Drop
  let dragId = null;
  grid.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.nb-card-wrap[data-book-id]');
    if (!card) return;
    dragId = card.dataset.bookId;
    card.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    }
  });

  grid.addEventListener('dragover', (e) => {
    const card = e.target.closest('.nb-card-wrap[data-book-id]');
    if (!card || !dragId || card.dataset.bookId === dragId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    grid.querySelectorAll('.nb-card-wrap.drag-over').forEach(el => el.classList.remove('drag-over'));
    card.classList.add('drag-over');
  });

  grid.addEventListener('dragleave', (e) => {
    const card = e.target.closest('.nb-card-wrap[data-book-id]');
    if (card) card.classList.remove('drag-over');
  });

  grid.addEventListener('drop', (e) => {
    const card = e.target.closest('.nb-card-wrap[data-book-id]');
    if (!card || !dragId) return;
    e.preventDefault();
    const targetId = card.dataset.bookId;
    grid.querySelectorAll('.nb-card-wrap.dragging, .nb-card-wrap.drag-over').forEach(el => {
      el.classList.remove('dragging', 'drag-over');
    });
    if (dragId !== targetId) {
      suppressBookClickUntil = Date.now() + 260;
      reorderDiaryBooks(dragId, targetId, render);
    }
    dragId = null;
  });

  grid.addEventListener('dragend', () => {
    dragId = null;
    grid.querySelectorAll('.nb-card-wrap.dragging, .nb-card-wrap.drag-over').forEach(el => {
      el.classList.remove('dragging', 'drag-over');
    });
  });

  // Mobile long-press Drag & Drop
  let holdTimer = null;
  let touchDragId = null;
  let touchHoverId = null;
  let startX = 0;
  let startY = 0;

  const clearTouch = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    touchDragId = null;
    touchHoverId = null;
    grid.querySelectorAll('.nb-card-wrap.dragging, .nb-card-wrap.drag-over').forEach(el => {
      el.classList.remove('dragging', 'drag-over');
    });
  };

  grid.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const card = e.target.closest('.nb-card-wrap[data-book-id]');
    if (!card) return;
    const id = card.dataset.bookId;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    holdTimer = setTimeout(() => {
      touchDragId = id;
      card.classList.add('dragging');
      haptic('medium');
      playSfx('tap_primary');
    }, 340);
  }, { passive: true });

  grid.addEventListener('touchmove', (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    if (!touchDragId) {
      if (holdTimer && (Math.abs(t.clientX - startX) > 8 || Math.abs(t.clientY - startY) > 8)) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      return;
    }
    const over = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('.nb-card-wrap[data-book-id]');
    grid.querySelectorAll('.nb-card-wrap.drag-over').forEach(el => el.classList.remove('drag-over'));
    if (over && over.dataset.bookId !== touchDragId) {
      touchHoverId = over.dataset.bookId;
      over.classList.add('drag-over');
    } else {
      touchHoverId = null;
    }
  }, { passive: true });

  grid.addEventListener('touchend', () => {
    if (touchDragId && touchHoverId && touchDragId !== touchHoverId) {
      suppressBookClickUntil = Date.now() + 300;
      reorderDiaryBooks(touchDragId, touchHoverId, render);
    } else if (touchDragId) {
      suppressBookClickUntil = Date.now() + 260;
    }
    clearTouch();
  }, { passive: true });

  grid.addEventListener('touchcancel', clearTouch, { passive: true });
}

/* ==================== HIDRATAÇÃO PÓS-RENDER (CHAMADA PELO APP.JS) ==================== */
export function hydrateDiaryView(mainEl, render) {
  if (!mainEl) return;
  const grid = mainEl.querySelector('#nb-shelf-grid');
  if (grid) setupShelfDragAndDrop(grid, render);

  const editorPage = mainEl.querySelector('#doc-editor-page');
  if (editorPage) {
    hydrateMediaAttachments(editorPage);
    const bodyEl = editorPage.querySelector('#doc-body');
    if (bodyEl && !bodyEl.dataset.bound) {
      bodyEl.dataset.bound = '1';
      bodyEl.addEventListener('input', () => scheduleDocAutoSave());
      bodyEl.addEventListener('change', (e) => {
        if (e.target?.type === 'checkbox') {
          playSfx(e.target.checked ? 'task_complete' : 'toggle_off');
          scheduleDocAutoSave();
        }
      });
    }
    // Impede que os botões da barra tirem o foco/seleção do texto no editor
    editorPage.querySelectorAll('.doc-tool-btn').forEach(btn => {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
    });
  }
}

/* ==================== CRIAR / ABRIR PÁGINA NO EDITOR FULL-PAGE ==================== */
function createAndOpenPage(bookId, preset = null, render = () => {}) {
  const targetBook = (bookId && state.diaryBooks.some(b => b.id === bookId))
    ? bookId
    : (state.ui.openDiaryBookId && state.diaryBooks.some(b => b.id === state.ui.openDiaryBookId)
        ? state.ui.openDiaryBookId
        : (state.diaryBooks[0]?.id || 'noite'));

  const today = todayISO();
  const id = uid('d');
  const content = preset?.content || '';
  const newEntry = {
    id,
    book: targetBook,
    title: preset?.title || '',
    mood: preset?.mood || 'Neutro',
    tags: Array.isArray(preset?.tags) ? preset.tags : [],
    favorite: false,
    content,
    contentHtml: preset?.contentHtml ?? plainTextToHtml(content),
    attachments: [],
    links: [],
    date: today,
    updatedAt: today
  };

  state.diary = state.diary || [];
  state.diary.unshift(newEntry);
  state.activeTab = '05';
  state.ui.openDiaryBookId = targetBook;
  state.ui.openDiaryEntryId = id;
  state.ui.diaryView = 'editor';
  saveState();
  render();
  setTimeout(() => document.getElementById('doc-title')?.focus(), 40);
}

export function openDiaryFormModal(entry = null, preset = null, render = () => {}) {
  if (entry) {
    state.activeTab = '05';
    state.ui.openDiaryBookId = entry.book || state.diaryBooks[0]?.id || '';
    state.ui.openDiaryEntryId = entry.id;
    state.ui.diaryView = 'editor';
    saveState();
    render();
    return;
  }
  createAndOpenPage(preset?.book || '', preset, render);
}

/* ==================== ANEXAR LINKS, FOTOS, SCAN E GRAVAÇÃO DE ÁUDIO ==================== */
function openAddLinkModal(render) {
  openModal(
    'Adicionar Link',
    `
      <div class="field">
        <label class="label">URL</label>
        <input class="input" id="dlk-url" placeholder="https://...">
      </div>
      <div class="field mb-0">
        <label class="label">Título (opcional)</label>
        <input class="input" id="dlk-lbl" placeholder="Nome do link">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="dlk-save">Fixar</button>
    `
  );

  const save = () => {
    const rawUrl = document.getElementById('dlk-url')?.value.trim() || '';
    if (!rawUrl) return;
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const safe = safeHref(normalized);
    if (!safe) return toast('Link inválido.', 'rose');
    const label = document.getElementById('dlk-lbl')?.value.trim() || safe.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0];

    syncCurrentDocFromDom(true);
    const entry = getActiveEditorEntry();
    if (!entry) return;
    entry.links = entry.links || [];
    entry.links.push({ id: uid('lk'), url: safe, label });
    saveState();
    playSfx('tap_primary');
    closeModal();
    render();
    toast('Link fixado!', 'emerald');
  };

  document.getElementById('dlk-save').onclick = save;
  document.getElementById('dlk-url').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') save();
  });
}

async function toggleAudioRecording(render) {
  if (isRecordingAudio()) {
    try { activeRecorder.stop(); } catch (err) { logError('diario.js:1023', err); }
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    toast('Gravação indisponível — use o botão Áudio para anexar arquivo.', 'amber');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    recordingChunks = [];
    recordingSec = 0;
    activeRecorder = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordingChunks.push(ev.data);
    };

    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      if (recordingTimerId) {
        clearInterval(recordingTimerId);
        recordingTimerId = null;
      }
      const dur = recordingSec;
      recordingSec = 0;
      activeRecorder = null;

      const blob = new Blob(recordingChunks, { type: recorder.mimeType || 'audio/webm' });
      recordingChunks = [];
      if (blob.size < 100) {
        render();
        return;
      }
      syncCurrentDocFromDom(true);
      const entry = getActiveEditorEntry();
      if (!entry) return;
      const mid = uid('aud');
      const name = `Gravação (${dur || 1}s)`;
      await saveDiaryMediaBlob(mid, blob, { name, mime: blob.type });
      entry.attachments = entry.attachments || [];
      entry.attachments.push({ id: mid, type: 'audio', name, mime: blob.type });
      saveState();
      playSfx('task_complete');
      render();
      toast('Áudio fixado na página!', 'emerald');
    };

    recorder.start();
    playSfx('timer_start');
    haptic('medium');

    const btn = document.getElementById('doc-rec-btn');
    const lbl = document.getElementById('doc-rec-lbl');
    if (btn) btn.classList.add('recording');
    if (lbl) lbl.textContent = 'Parar (0s)';

    recordingTimerId = setInterval(() => {
      recordingSec++;
      const l = document.getElementById('doc-rec-lbl');
      if (l) l.textContent = `Parar (${recordingSec}s)`;
    }, 1000);
  } catch (err) {
    toast('Permissão de microfone negada.', 'rose');
  }
}

async function handleScanPhotoFile(file, render) {
  syncCurrentDocFromDom(true);
  const entry = getActiveEditorEntry();
  if (!entry || !file) return;

  try {
    const dataUrl = await compressImageFileToDataUrl(file, 1440, 0.85);
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const mid = uid('img');
    await saveDiaryMediaBlob(mid, blob, { name: file.name || 'Página escaneada', mime: blob.type });
    entry.attachments = entry.attachments || [];
    entry.attachments.push({ id: mid, type: 'image', name: 'Escaneado', mime: blob.type });
    saveState();
    render();

    const base64 = dataUrl.split(',')[1] || '';
    setPendingPhoto(base64, blob.type || 'image/jpeg', dataUrl);
    if (String(state.geminiApiKey || '').trim()) {
      readDiaryPhotoWithAI((parsed) => {
        clearPendingPhoto();
        const cur = getActiveEditorEntry();
        if (!cur) return;
        if (parsed?.title && (!cur.title || cur.title === 'Sem título')) {
          cur.title = parsed.title;
        }
        if (parsed?.content) {
          const extra = plainTextToHtml(parsed.content);
          cur.contentHtml = sanitizeRichHtml((cur.contentHtml || '') + extra);
          cur.content = htmlToPlainText(cur.contentHtml);
        }
        saveState();
        playSfx('task_complete');
        render();
        toast('Texto escaneado inserido!', 'emerald');
      });
    } else {
      clearPendingPhoto();
      playSfx('task_complete');
      toast('Foto escaneada fixada!', 'emerald');
    }
  } catch (err) {
    toast('Não foi possível ler a imagem.', 'rose');
  }
}

function deleteEntryWithUndo(entryId, render, returnToBook = false) {
  const idx = state.diary.findIndex(item => item.id === entryId);
  if (idx < 0) return;
  const [removed] = state.diary.splice(idx, 1);
  if (returnToBook) {
    state.ui.openDiaryEntryId = '';
    state.ui.diaryView = 'book';
  }
  haptic('warning');
  playSfx('tap_soft');
  saveState();
  render();
  toastUndo(`"${removed.title || 'Página'}" apagada`, () => {
    state.diary.splice(Math.min(idx, state.diary.length), 0, removed);
    saveState();
    render();
  });
}

function updateDraftCoverPreview() {
  const host = document.getElementById('nb-draft-preview');
  const draft = ensureBookDraft();
  if (!host) return;
  host.innerHTML = renderNotebookCoverHtml({
    name: draft.name || 'Meu Caderno',
    coverStyle: draft.coverStyle,
    coverBg: draft.coverBg,
    coverPattern: draft.coverPattern,
    coverImage: draft.coverImage
  }, 0, { preview: true });
}

/* ==================== EVENTOS ==================== */
const CLICK_ACTIONS = {
  'diary-open-book': (el, render) => {
    if (Date.now() < suppressBookClickUntil) return;
    const id = el.dataset.id;
    if (!id) return;
    state.ui.openDiaryBookId = id;
    state.ui.diaryView = 'book';
    state.ui.diarySearch = '';
    state.ui.diarySearchOpen = false;
    playSfx('tap_primary');
    saveState({ notify: false });
    render();
  },
  'diary-back-shelf': (_, render) => {
    stopRecorderCleanup();
    state.ui.diaryView = 'shelf';
    state.ui.openDiaryEntryId = '';
    state.ui.diarySearch = '';
    state.ui.diarySearchOpen = false;
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'diary-book-create-page': (_, render) => {
    bookDraft = null;
    state.ui.editingBookId = '';
    state.ui.diaryView = 'book-editor';
    playSfx('panel_open');
    render();
  },
  'diary-book-edit-page': (el, render) => {
    bookDraft = null;
    state.ui.editingBookId = el.dataset.id || state.ui.openDiaryBookId || '';
    state.ui.diaryView = 'book-editor';
    playSfx('panel_open');
    render();
  },
  'diary-book-editor-cancel': (_, render) => {
    const wasEditing = !!bookDraft?.id;
    bookDraft = null;
    state.ui.editingBookId = '';
    state.ui.diaryView = wasEditing && state.ui.openDiaryBookId ? 'book' : 'shelf';
    playSfx('panel_close');
    render();
  },
  'nb-draft-style': (el, render) => {
    const draft = ensureBookDraft();
    draft.coverStyle = el.dataset.style || 'classic';
    playSfx('tap_soft');
    render();
  },
  'nb-draft-bg': (el, render) => {
    const draft = ensureBookDraft();
    draft.coverBg = el.dataset.bg || COVER_PRESETS[0].id;
    draft.coverImage = '';
    playSfx('tap_soft');
    render();
  },
  'nb-draft-pattern': (el, render) => {
    const draft = ensureBookDraft();
    draft.coverPattern = el.dataset.pattern || 'none';
    playSfx('tap_soft');
    render();
  },
  'nb-draft-cover-clear': (_, render) => {
    const draft = ensureBookDraft();
    draft.coverImage = '';
    playSfx('tap_soft');
    render();
  },
  'diary-book-editor-save': (_, render) => {
    const draft = ensureBookDraft();
    const nameInp = document.getElementById('nb-draft-name');
    const name = (nameInp ? nameInp.value : draft.name).trim();
    if (!name) return toast('Informe o nome do caderno.', 'amber');

    const preset = COVER_PRESETS.find(p => p.id === draft.coverBg) || COVER_PRESETS[0];
    if (draft.id) {
      const existing = state.diaryBooks.find(b => b.id === draft.id);
      if (existing) {
        existing.name = name;
        existing.color = preset.accent;
        existing.coverStyle = draft.coverStyle;
        existing.coverBg = draft.coverBg;
        existing.coverPattern = draft.coverPattern;
        existing.coverImage = draft.coverImage || '';
      }
      state.ui.openDiaryBookId = draft.id;
      state.ui.diaryView = 'book';
    } else {
      const id = uid('bk');
      state.diaryBooks.push({
        id,
        name,
        color: preset.accent,
        coverStyle: draft.coverStyle,
        coverBg: draft.coverBg,
        coverPattern: draft.coverPattern,
        coverImage: draft.coverImage || ''
      });
      state.ui.openDiaryBookId = id;
      state.ui.diaryView = 'book';
    }

    bookDraft = null;
    state.ui.editingBookId = '';
    haptic('success');
    playSfx('task_complete');
    saveState();
    render();
    toast(`Caderno "${name}" salvo!`, 'emerald');
  },
  'diary-book-delete-current': (_, render) => {
    const draft = ensureBookDraft();
    if (!draft.id || state.diaryBooks.length <= 1) return;
    const bk = state.diaryBooks.find(b => b.id === draft.id);
    if (!bk) return;
    const fallback = state.diaryBooks.find(b => b.id !== bk.id);
    const count = state.diary.filter(e => e.book === bk.id).length;

    confirmModal(
      `Excluir "${bk.name}"`,
      count > 0
        ? `As ${count} páginas serão movidas para "${fallback.name}".`
        : `Remover o caderno "${bk.name}"?`,
      () => {
        state.diary.forEach(e => { if (e.book === bk.id) e.book = fallback.id; });
        state.diaryBooks = state.diaryBooks.filter(b => b.id !== bk.id);
        bookDraft = null;
        state.ui.editingBookId = '';
        state.ui.openDiaryBookId = '';
        state.ui.diaryView = 'shelf';
        saveState();
        render();
        toast(`Caderno "${bk.name}" excluído.`, 'amber');
      }
    );
  },
  'diary-new-page': (el, render) => {
    playSfx('tap_primary');
    createAndOpenPage(el.dataset.book || state.ui.openDiaryBookId || '', null, render);
  },
  'diary-add': (el, render) => {
    playSfx('tap_primary');
    createAndOpenPage(el?.dataset?.book || state.ui.openDiaryBookId || '', null, render);
  },
  'diary-open-page': (el, render) => {
    const entry = (state.diary || []).find(e => e.id === el.dataset.id);
    if (!entry) return;
    state.ui.openDiaryBookId = entry.book || state.ui.openDiaryBookId;
    state.ui.openDiaryEntryId = entry.id;
    state.ui.diaryView = 'editor';
    playSfx('tap_primary');
    saveState({ notify: false });
    render();
  },
  'doc-back': (_, render) => {
    clearTimeout(autoSaveTimer);
    stopRecorderCleanup();
    syncCurrentDocFromDom(true);
    // Se a página acabou de ser criada e ficou 100% vazia, descarta sem poluir o caderno
    const entry = getActiveEditorEntry();
    if (entry && !entry.title.replace('Sem título', '').trim() && !entry.content && !(entry.attachments || []).length && !(entry.links || []).length) {
      state.diary = state.diary.filter(e => e.id !== entry.id);
      saveState({ notify: false });
    }
    state.ui.openDiaryEntryId = '';
    state.ui.diaryView = 'book';
    playSfx('tap_soft');
    render();
  },
  'doc-save-now': () => {
    clearTimeout(autoSaveTimer);
    syncCurrentDocFromDom(false);
    playSfx('task_complete');
  },
  'doc-delete-current': (_, render) => {
    const entry = getActiveEditorEntry();
    if (!entry) return;
    stopRecorderCleanup();
    deleteEntryWithUndo(entry.id, render, true);
  },
  'doc-fmt': (el) => {
    const body = document.getElementById('doc-body');
    if (!body) return;
    body.focus();
    const cmd = el.dataset.cmd;
    const val = el.dataset.val || null;
    try {
      document.execCommand(cmd, false, val);
    } catch (err) { logError('diario.js:1362', err); }
    playSfx('tap_soft');
    scheduleDocAutoSave();
  },
  'doc-highlight': () => {
    const body = document.getElementById('doc-body');
    if (!body) return;
    body.focus();
    try {
      document.execCommand('hiliteColor', false, 'rgba(251, 191, 36, 0.32)');
    } catch (err) { logError('diario.js:1372', err); }
    playSfx('tap_soft');
    scheduleDocAutoSave();
  },
  'doc-insert-check': () => {
    const body = document.getElementById('doc-body');
    if (!body) return;
    body.focus();
    const html = `<div class="doc-check-line"><input type="checkbox"><span>&nbsp;</span></div>`;
    try {
      document.execCommand('insertHTML', false, html);
    } catch (err) {
      body.insertAdjacentHTML('beforeend', html);
    }
    playSfx('tap_soft');
    scheduleDocAutoSave();
  },
  'doc-toggle-record': (_, render) => toggleAudioRecording(render),
  'doc-add-link': (_, render) => openAddLinkModal(render),
  'doc-photo-view': async (el) => {
    const url = await getDiaryMediaUrl(el.dataset.mid);
    if (!url) return;
    openModal(
      'Foto',
      `<img src="${esc(url)}" alt="Foto fixada" style="width:100%;max-height:70vh;object-fit:contain;border-radius:var(--radius-md)">`,
      '',
      { noAutoFocus: true }
    );
  },
  'doc-att-del': async (el, render) => {
    syncCurrentDocFromDom(true);
    const entry = getActiveEditorEntry();
    if (!entry) return;
    const mid = el.dataset.mid;
    entry.attachments = (entry.attachments || []).filter(a => a.id !== mid);
    await deleteDiaryMediaBlob(mid);
    saveState();
    playSfx('tap_soft');
    render();
  },
  'doc-link-del': (el, render) => {
    syncCurrentDocFromDom(true);
    const entry = getActiveEditorEntry();
    if (!entry) return;
    entry.links = (entry.links || []).filter(l => l.id !== el.dataset.lid);
    saveState();
    playSfx('tap_soft');
    render();
  },
  'diary-toggle-search': (_, render) => {
    state.ui.diarySearchOpen = !state.ui.diarySearchOpen;
    if (!state.ui.diarySearchOpen) state.ui.diarySearch = '';
    playSfx('tap_soft');
    render();
    if (state.ui.diarySearchOpen) {
      setTimeout(() => document.getElementById('diary-search-inp')?.focus(), 40);
    }
  },
  'diary-clear-filters': (_, render) => {
    state.ui.diarySearch = '';
    playSfx('tap_soft');
    render();
  },
  'diary-del': (el, render) => deleteEntryWithUndo(el.dataset.id, render, false),
  'diary-books-manage': (_, render) => {
    bookDraft = null;
    state.ui.editingBookId = '';
    state.ui.diaryView = 'book-editor';
    playSfx('panel_open');
    render();
  }
};

export function handleDiarioClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDiarioChange(act, el, render) {
  if (act === 'nb-draft-cover-img' && el.files?.[0]) {
    compressImageFileToDataUrl(el.files[0], 640, 0.82).then((dataUrl) => {
      const draft = ensureBookDraft();
      draft.coverImage = dataUrl;
      playSfx('task_complete');
      render();
    }).catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
    return true;
  }

  if (act === 'doc-scan-photo' && el.files?.[0]) {
    handleScanPhotoFile(el.files[0], render);
    return true;
  }

  if (act === 'doc-add-photo' && el.files?.length) {
    syncCurrentDocFromDom(true);
    const entry = getActiveEditorEntry();
    if (!entry) return true;
    const files = Array.from(el.files);
    Promise.all(files.map(async (file) => {
      const dataUrl = await compressImageFileToDataUrl(file, 1400, 0.84);
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const mid = uid('img');
      await saveDiaryMediaBlob(mid, blob, { name: file.name, mime: blob.type });
      entry.attachments = entry.attachments || [];
      entry.attachments.push({ id: mid, type: 'image', name: file.name, mime: blob.type });
    })).then(() => {
      saveState();
      playSfx('task_complete');
      render();
      toast('Foto(s) fixada(s)!', 'emerald');
    }).catch(() => toast('Não foi possível anexar a foto.', 'rose'));
    return true;
  }

  if (act === 'doc-add-audio' && el.files?.[0]) {
    syncCurrentDocFromDom(true);
    const entry = getActiveEditorEntry();
    if (!entry) return true;
    const file = el.files[0];
    const mid = uid('aud');
    const name = file.name.replace(/\.[^.]+$/, '');
    saveDiaryMediaBlob(mid, file, { name, mime: file.type }).then(() => {
      entry.attachments = entry.attachments || [];
      entry.attachments.push({ id: mid, type: 'audio', name, mime: file.type });
      saveState();
      playSfx('task_complete');
      render();
      toast('Áudio fixado!', 'emerald');
    }).catch(() => toast('Não foi possível anexar o áudio.', 'rose'));
    return true;
  }

  return false;
}

export function handleDiarioInput(act, el) {
  if (act === 'diary-search') {
    state.ui.diarySearch = el.value;
    const book = getOpenBook();
    const listEl = document.getElementById('diary-list');
    if (listEl && book) {
      listEl.innerHTML = renderBookPagesListHtml(book);
    }
    return true;
  }

  if (act === 'nb-draft-name') {
    const draft = ensureBookDraft();
    draft.name = el.value;
    updateDraftCoverPreview();
    return true;
  }

  if (act === 'doc-title-input') {
    scheduleDocAutoSave();
    return true;
  }

  return false;
}
