import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  todayISO,
  fmtShortDate,
  fmtFullDateBR,
  fmtMonthYear,
  safeCopy,
  toast,
  toastUndo,
  dispatchAction
} from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { pendingPhoto, setPendingPhoto, clearPendingPhoto, readDiaryPhotoWithAI } from '../services/ocr.js';
import { tabGearButton } from '../services/tabConfig.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';

const DIARY_MOODS = ['Inspirado', 'Bem', 'Neutro', 'Cansado', 'Ansioso'];
const BOOK_COLORS = ['#40eac4', '#38bdf8', '#f59e0b', '#a855f7', '#fb7185', '#4ade80'];

function getBookColor(book, idx = 0) {
  if (book?.color) return book.color;
  const foundIdx = state.diaryBooks.findIndex(b => b.id === book?.id);
  return BOOK_COLORS[(foundIdx >= 0 ? foundIdx : idx) % BOOK_COLORS.length];
}

function getActiveBookSub() {
  const raw = state.subTabs.diary || '__all__';
  if (raw === 'hoje' || raw === '__all__') return '__all__';
  return state.diaryBooks.some(b => b.id === raw) ? raw : '__all__';
}

function getFilteredEntries() {
  const book = getActiveBookSub();
  const query = (state.ui.diarySearch || '').trim().toLowerCase();
  const tagFilter = state.ui.diaryTagFilter || 'Todas';
  const favOnly = !!state.ui.diaryFavOnly;

  return state.diary
    .filter(entry =>
      (book === '__all__' || entry.book === book) &&
      (!favOnly || !!entry.favorite) &&
      (tagFilter === 'Todas' || (entry.tags || []).includes(tagFilter)) &&
      (!query || `${entry.title} ${entry.content} ${(entry.tags || []).join(' ')}`.toLowerCase().includes(query))
    )
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

function getAllTagsForBook() {
  const book = getActiveBookSub();
  const set = new Set();
  state.diary
    .filter(e => book === '__all__' || e.book === book)
    .forEach(e => (e.tags || []).forEach(t => set.add(t)));
  return Array.from(set).sort();
}

function makeSnippet(content) {
  const clean = String(content || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Sem texto';
  return clean.length > 68 ? `${clean.slice(0, 68)}…` : clean;
}

/* -------------------- LINHA LIMPA DE NOTA (APPLE NOTES / BEAR + SWIPE) -------------------- */
function renderNoteRow(entry) {
  const activeBook = getActiveBookSub();
  const bookObj = state.diaryBooks.find(b => b.id === entry.book);
  const bookColor = getBookColor(bookObj);
  const snippet = makeSnippet(entry.content);
  const showBook = activeBook === '__all__' && bookObj;
  const firstTag = (entry.tags || [])[0];

  const metaParts = [
    `<span class="mono">${fmtShortDate(entry.date)}</span>`,
    showBook
      ? `<span class="note-book-tag"><i class="note-dot" style="background:${esc(bookColor)}"></i>${esc(bookObj.name)}</span>`
      : '',
    firstTag ? `<span class="dim">#${esc(firstTag)}</span>` : '',
    `<span class="note-snippet">${esc(snippet)}</span>`
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return renderSwipeRow({
    id: entry.id,
    cls: 'note-editorial-row',
    surfaceAttrs: `data-action="diary-open" data-id="${esc(entry.id)}" role="button" tabindex="0" style="--note-color:${esc(bookColor)}"`,
    leadingHtml: `<span class="note-edge-bar" style="background:${esc(bookColor)}" aria-hidden="true"></span>`,
    titleHtml: `
      ${entry.favorite ? `<span class="note-fav-dot" aria-label="Fixada">★</span> ` : ''}${esc(entry.title || 'Sem título')}
    `,
    metaHtml: metaParts,
    trailingHtml: `<span class="dim" aria-hidden="true">${icon('chevronRight', 14)}</span>`,
    rightSwipe: {
      label: entry.favorite ? 'Soltar' : 'Fixar',
      ico: 'star',
      tone: 'amber',
      action: 'diary-fav',
      attrs: { id: entry.id }
    },
    leftActions: [
      {
        label: 'Editar',
        ico: 'edit',
        tone: 'neutral',
        action: 'diary-edit',
        attrs: { id: entry.id }
      },
      {
        label: 'Apagar',
        ico: 'trash',
        tone: 'danger',
        action: 'diary-del',
        attrs: { id: entry.id }
      }
    ]
  });
}

function renderDiaryEntriesHtml() {
  const entries = getFilteredEntries();
  const hasFilters = !!(
    (state.ui.diarySearch || '').trim() ||
    state.ui.diaryFavOnly ||
    (state.ui.diaryTagFilter && state.ui.diaryTagFilter !== 'Todas')
  );

  if (!entries.length) {
    if (hasFilters) {
      return `
        <div class="empty-state-box">
          <div class="empty-state-title">Nada encontrado</div>
          <div class="empty-state-desc">Nenhuma nota corresponde ao filtro atual.</div>
          <button type="button" class="btn btn-sm btn-ghost mt-2" data-action="diary-clear-filters">Limpar filtros</button>
        </div>
      `;
    }
    const activeBook = getActiveBookSub();
    return `
      <div class="empty-state-box">
        <div class="empty-state-ico">${icon('notebook', 22)}</div>
        <div class="empty-state-title">Caderno em branco</div>
        <div class="empty-state-desc">Escreva acima ou toque no botão + para registrar sua primeira nota.</div>
        <button type="button" class="btn btn-sm btn-primary mt-2" data-action="diary-add" ${activeBook !== '__all__' ? `data-book="${esc(activeBook)}"` : ''}>+ Nova nota</button>
      </div>
    `;
  }

  const favorites = !state.ui.diaryFavOnly ? entries.filter(e => e.favorite) : [];
  const rest = !state.ui.diaryFavOnly ? entries.filter(e => !e.favorite) : entries;

  const groups = new Map();
  rest.forEach(entry => {
    const label = fmtMonthYear(entry.date);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(entry);
  });

  let html = '';

  if (favorites.length) {
    html += `
      <div class="notes-group">
        <div class="notes-group-head">
          <span class="amber">★ Fixadas</span>
          <span class="dim">${favorites.length}</span>
        </div>
        <div class="list-stack">
          ${favorites.map(renderNoteRow).join('')}
        </div>
      </div>
    `;
  }

  Array.from(groups.entries()).forEach(([monthLabel, list]) => {
    html += `
      <div class="notes-group">
        <div class="notes-group-head">
          <span>${esc(monthLabel)}</span>
          <span class="dim">${list.length}</span>
        </div>
        <div class="list-stack">
          ${list.map(renderNoteRow).join('')}
        </div>
      </div>
    `;
  });

  return html;
}

/* -------------------- RENDER PRINCIPAL (ULTRA CLEAN: NOTAS IMEDIATAS SEM SCROLL) -------------------- */
export function renderDiario() {
  const validSub = getActiveBookSub();
  const tagFilter = state.ui.diaryTagFilter || 'Todas';
  const tags = getAllTagsForBook();
  const activeBookObj = state.diaryBooks.find(b => b.id === validSub);
  const searchOpen = !!state.ui.diarySearchOpen || !!(state.ui.diarySearch || '').trim();
  const filtersOpen = !!state.ui.diaryFiltersOpen || !!state.ui.diaryFavOnly || tagFilter !== 'Todas';
  const hasActiveFilter = !!state.ui.diaryFavOnly || tagFilter !== 'Todas';

  const nav = `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Cadernos">
        <button type="button" role="tab" aria-selected="${validSub === '__all__'}" class="sub-tab ${validSub === '__all__' ? 'active' : ''}" data-action="diary-sub" data-sub="__all__">Todas</button>
        ${state.diaryBooks.map((b, idx) => {
          const color = getBookColor(b, idx);
          return `
            <button type="button" role="tab" aria-selected="${validSub === b.id}" class="sub-tab ${validSub === b.id ? 'active' : ''}" data-action="diary-sub" data-sub="${esc(b.id)}" style="display:inline-flex;align-items:center;gap:5px">
              <span class="note-dot" style="background:${esc(color)}"></span>
              ${esc(b.name)}
            </button>
          `;
        }).join('')}
      </div>
      ${tabGearButton('05')}
    </div>
  `;

  return `
    ${nav}

    <section class="panel notes-panel page-notes-editorial">
      <div class="between" style="gap:6px">
        <div class="row" style="gap:6px;min-width:0">
          <div class="sec-title trunc-1">${activeBookObj ? esc(activeBookObj.name) : 'Cadernos'}</div>
          <span class="tiny mono dim">${getFilteredEntries().length}</span>
        </div>
        <div class="row" style="gap:3px;flex-shrink:0">
          <button
            type="button"
            class="btn btn-icon ${searchOpen ? 'primary' : ''}"
            data-action="diary-toggle-search"
            aria-label="Buscar notas"
            aria-pressed="${searchOpen}"
            title="Buscar"
          >${icon('search', 15)}</button>
          <button
            type="button"
            class="btn btn-icon ${hasActiveFilter ? 'primary' : ''}"
            data-action="diary-toggle-filters"
            aria-label="Filtros"
            aria-pressed="${filtersOpen}"
            title="Fixadas e tags"
          >${icon('star', 15)}</button>
          <label class="btn btn-icon" aria-label="Digitalizar foto" title="Ler foto com IA" style="cursor:pointer">
            ${icon('camera', 15)}
            <input type="file" accept="image/*" id="diary-photo-input" class="hidden" data-action="diary-photo">
          </label>
          <button type="button" class="btn btn-xs btn-ghost" data-action="session-start-journal" title="10 min de escrita livre">${icon('play', 11)} 10m</button>
        </div>
      </div>

      ${searchOpen ? `
        <div class="notes-search-wrap">
          <span class="notes-search-ico" aria-hidden="true">${icon('search', 14)}</span>
          <input
            class="input notes-search-inp"
            id="diary-search-inp"
            placeholder="Buscar em ${activeBookObj ? esc(activeBookObj.name) : 'Cadernos'}..."
            value="${esc(state.ui.diarySearch)}"
            data-action="diary-search"
          >
        </div>
      ` : ''}

      ${filtersOpen ? `
        <div class="notes-tags-strip">
          <button
            type="button"
            class="notes-tag-pill ${state.ui.diaryFavOnly ? 'active' : ''}"
            data-action="diary-fav-filter"
          >★ Fixadas</button>
          ${tags.length ? `
            <button type="button" class="notes-tag-pill ${tagFilter === 'Todas' ? 'active' : ''}" data-action="diary-tag-filter" data-tag="Todas">Todas</button>
            ${tags.map(t => `
              <button type="button" class="notes-tag-pill ${tagFilter === t ? 'active' : ''}" data-action="diary-tag-filter" data-tag="${esc(t)}">#${esc(t)}</button>
            `).join('')}
          ` : ''}
        </div>
      ` : ''}

      ${pendingPhoto.dataUrl ? `
        <div class="card mb-2">
          <img class="photo-preview" src="${esc(pendingPhoto.dataUrl)}" alt="Prévia da página">
          <div class="row mt-2">
            <button type="button" class="btn btn-sm btn-primary" data-action="diary-ai-read">Transcrever</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="diary-photo-clear">Descartar</button>
          </div>
        </div>
      ` : ''}

      <div id="diary-list">
        ${renderDiaryEntriesHtml()}
      </div>
    </section>
  `;
}

/* -------------------- SHEET: GERENCIAR CADERNOS & CORES -------------------- */
function openManageBooksModal(render) {
  openModal(
    'Cadernos',
    `
      <div class="col">
        <div class="row">
          <input class="input flex-1" id="mb-new-name" placeholder="Novo caderno (ex: Trabalho, Livros)">
          <button type="button" class="btn btn-sm btn-primary" id="mb-add-btn">Criar</button>
        </div>

        <div class="col mt-2">
          ${state.diaryBooks.map((bk, idx) => {
            const count = state.diary.filter(e => e.book === bk.id).length;
            const curColor = getBookColor(bk, idx);
            return `
              <div class="card col" style="gap:8px">
                <div class="between">
                  <div class="row" style="gap:8px">
                    <span class="note-dot" style="width:10px;height:10px;background:${esc(curColor)}"></span>
                    <div>
                      <strong class="small">${esc(bk.name)}</strong>
                      <div class="tiny dim mono">${count} ${count === 1 ? 'nota' : 'notas'}</div>
                    </div>
                  </div>
                  <div class="row" style="gap:4px">
                    <button type="button" class="btn btn-xs btn-ghost" data-mb-rename="${esc(bk.id)}">Renomear</button>
                    ${state.diaryBooks.length > 1
                      ? `<button type="button" class="btn btn-xs btn-rose" data-mb-del="${esc(bk.id)}">Excluir</button>`
                      : `<span class="tiny dim">Padrão</span>`
                    }
                  </div>
                </div>
                <div class="row" style="gap:6px;align-items:center">
                  <span class="tiny dim">Cor:</span>
                  ${BOOK_COLORS.map(c => `
                    <button
                      type="button"
                      data-mb-color="${esc(bk.id)}"
                      data-color="${esc(c)}"
                      aria-label="Cor ${esc(c)}"
                      style="width:20px;height:20px;border-radius:var(--radius-xs);background:${esc(c)};border:${curColor === c ? '2px solid #fff' : '1px solid var(--border-hi)'};cursor:pointer;padding:0"
                    ></button>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="card between mt-2">
          <div>
            <div class="small bold">Exportar em Markdown</div>
            <div class="tiny muted">Copia todas as notas formatadas.</div>
          </div>
          <button type="button" class="btn btn-xs btn-cyan" id="mb-export-md">Copiar</button>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`,
    { noAutoFocus: true }
  );

  document.getElementById('mb-add-btn').onclick = () => {
    const name = document.getElementById('mb-new-name').value.trim();
    if (!name) return;
    const id = uid('bk');
    const color = BOOK_COLORS[state.diaryBooks.length % BOOK_COLORS.length];
    state.diaryBooks.push({ id, name, color });
    state.subTabs.diary = id;
    saveState();
    render();
    openManageBooksModal(render);
    toast(`Caderno "${name}" criado!`, 'emerald');
  };

  document.getElementById('mb-export-md').onclick = () => {
    const md = (state.diary || [])
      .map(e => `## ${e.date} — ${e.title}\n\n${e.content || ''}\n`)
      .join('\n---\n\n');
    safeCopy(md || 'Cadernos vazios.', 'Notas copiadas em Markdown!');
  };

  document.querySelectorAll('[data-mb-color]').forEach(btn => {
    btn.onclick = () => {
      const bk = state.diaryBooks.find(b => b.id === btn.dataset.mbColor);
      if (!bk) return;
      bk.color = btn.dataset.color;
      saveState();
      render();
      openManageBooksModal(render);
    };
  });

  document.querySelectorAll('[data-mb-rename]').forEach(btn => {
    btn.onclick = () => {
      const bk = state.diaryBooks.find(b => b.id === btn.dataset.mbRename);
      if (!bk) return;
      openModal(
        'Renomear Caderno',
        `<input class="input" id="rnb-name" value="${esc(bk.name)}">`,
        `<button type="button" class="btn btn-primary" id="rnb-save">Salvar</button>`
      );
      document.getElementById('rnb-save').onclick = () => {
        const n = document.getElementById('rnb-name').value.trim();
        if (!n) return;
        bk.name = n;
        saveState();
        render();
        openManageBooksModal(render);
      };
    };
  });

  document.querySelectorAll('[data-mb-del]').forEach(btn => {
    btn.onclick = () => {
      const bk = state.diaryBooks.find(b => b.id === btn.dataset.mbDel);
      if (!bk || state.diaryBooks.length <= 1) return;
      const fallback = state.diaryBooks.find(b => b.id !== bk.id);
      const count = state.diary.filter(e => e.book === bk.id).length;

      confirmModal(
        `Excluir "${bk.name}"`,
        count > 0
          ? `As ${count} notas serão movidas para "${fallback.name}". Confirmar?`
          : `Remover o caderno "${bk.name}"?`,
        () => {
          state.diary.forEach(e => {
            if (e.book === bk.id) e.book = fallback.id;
          });
          state.diaryBooks = state.diaryBooks.filter(b => b.id !== bk.id);
          if (state.subTabs.diary === bk.id) state.subTabs.diary = fallback.id;
          saveState();
          render();
          toast(`Caderno "${bk.name}" excluído.`, 'amber');
        }
      );
    };
  });
}

/* -------------------- SHEET: LEITURA LIMPA (BEAR / APPLE NOTES) -------------------- */
function openDiaryReaderModal(entryId, render) {
  const entries = getFilteredEntries();
  const idx = entries.findIndex(e => e.id === entryId);
  const entry = entries[idx] || state.diary.find(e => e.id === entryId);
  if (!entry) return;

  const prevEntry = idx > 0 ? entries[idx - 1] : null;
  const nextEntry = idx >= 0 && idx < entries.length - 1 ? entries[idx + 1] : null;
  const bookObj = state.diaryBooks.find(b => b.id === entry.book);
  const bookName = bookObj?.name || 'Caderno';
  const bookColor = getBookColor(bookObj);

  openModal(
    entry.title || 'Sem título',
    `
      <div class="col" style="gap:12px">
        <div class="between" style="padding-bottom:10px;border-bottom:1px solid var(--border-subtle)">
          <div class="row-wrap" style="gap:8px;align-items:center">
            <span class="note-book-tag"><i class="note-dot" style="background:${esc(bookColor)}"></i>${esc(bookName)}</span>
            <span class="tiny mono muted">${fmtFullDateBR(entry.date)}</span>
          </div>
          <button type="button" class="btn btn-xs ${entry.favorite ? 'btn-amber' : 'btn-ghost'}" id="rd-fav">
            ${entry.favorite ? '★ Fixada' : '☆ Fixar'}
          </button>
        </div>

        ${(entry.tags || []).length ? `
          <div class="row-wrap" style="gap:5px">
            ${entry.tags.map(t => `<span class="badge">#${esc(t)}</span>`).join('')}
          </div>
        ` : ''}

        <div class="diary-reader-body">${esc(entry.content || 'Nota vazia.')}</div>
      </div>
    `,
    `
      <div class="row" style="margin-right:auto;gap:4px">
        ${prevEntry ? `<button type="button" class="btn btn-xs btn-ghost" id="rd-prev" aria-label="Anterior">←</button>` : ''}
        ${nextEntry ? `<button type="button" class="btn btn-xs btn-ghost" id="rd-next" aria-label="Próxima">→</button>` : ''}
      </div>
      <button type="button" class="btn btn-xs btn-ghost" id="rd-copy">Copiar</button>
      <button type="button" class="btn btn-xs btn-rose" id="rd-del">Apagar</button>
      <button type="button" class="btn btn-sm btn-primary" id="rd-edit">Editar</button>
    `,
    { noAutoFocus: true }
  );

  document.getElementById('rd-fav').onclick = () => {
    entry.favorite = !entry.favorite;
    haptic('light');
    saveState();
    render();
    openDiaryReaderModal(entry.id, render);
  };
  document.getElementById('rd-edit').onclick = () => openDiaryFormModal(entry, null, render);
  document.getElementById('rd-copy').onclick = () => {
    const md = `# ${entry.title}\n_${fmtFullDateBR(entry.date)}_\n\n${entry.content}`;
    safeCopy(md, 'Copiado em Markdown!');
  };
  document.getElementById('rd-del').onclick = () => {
    closeModal();
    deleteEntryWithUndo(entry.id, render);
  };
  if (prevEntry) document.getElementById('rd-prev').onclick = () => openDiaryReaderModal(prevEntry.id, render);
  if (nextEntry) document.getElementById('rd-next').onclick = () => openDiaryReaderModal(nextEntry.id, render);
}

/* -------------------- SHEET: EDITOR LIMPO (TEXTO PRIMEIRO) -------------------- */
export function openDiaryFormModal(entry = null, preset = null, render = () => {}) {
  const curSub = getActiveBookSub();
  const fallbackBook = state.diaryBooks[0]?.id || 'noite';
  const activeBook = curSub === '__all__' ? fallbackBook : curSub;
  const title = preset?.title ?? (entry ? entry.title : '');
  const mood = preset?.mood ?? (entry ? entry.mood : 'Neutro');
  const book = preset?.book ?? (entry ? entry.book : activeBook);
  const tagsArr = preset?.tags ?? (entry ? (entry.tags || []) : []);
  const content = preset?.content ?? (entry ? entry.content : '');

  openModal(
    entry ? 'Editar nota' : 'Nova nota',
    `
      <div class="field">
        <input class="input notes-editor-title" id="fd-t" value="${esc(title)}" placeholder="Título">
      </div>
      <div class="field">
        <textarea class="textarea notes-editor-body" id="fd-c" placeholder="Escreva livremente...">${esc(content)}</textarea>
      </div>
      <div class="grid-2" style="gap:8px">
        <div class="field mb-0">
          <label class="label">Caderno</label>
          <select class="select" id="fd-b">
            ${state.diaryBooks.map(b => `<option value="${esc(b.id)}" ${book === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field mb-0">
          <label class="label">Tags</label>
          <input class="input" id="fd-tags" value="${esc(tagsArr.join(', '))}" placeholder="ideias, estudo">
        </div>
      </div>
      <details class="mt-2">
        <summary class="tiny mono muted" style="cursor:pointer;padding:6px 0">Mais detalhes (data e humor)</summary>
        <div class="grid-2 mt-2" style="gap:8px">
          <div class="field mb-0">
            <label class="label">Data</label>
            <input class="input" type="date" id="fd-dt" value="${esc(entry ? entry.date : todayISO())}">
          </div>
          <div class="field mb-0">
            <label class="label">Humor</label>
            <select class="select" id="fd-m">
              ${DIARY_MOODS.map(item => `<option ${mood === item ? 'selected' : ''}>${item}</option>`).join('')}
            </select>
          </div>
        </div>
      </details>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fd-save">Salvar</button>
    `
  );

  document.getElementById('fd-save').onclick = () => {
    const newContent = document.getElementById('fd-c').value.trim();
    const rawTitle = document.getElementById('fd-t').value.trim();
    const autoTitle = newContent.split('\n')[0]?.slice(0, 48) || 'Sem título';
    const newTitle = rawTitle || autoTitle;
    const newBook = document.getElementById('fd-b').value;
    const newMood = document.getElementById('fd-m').value;
    const newDate = document.getElementById('fd-dt').value || todayISO();
    const newTags = document.getElementById('fd-tags').value
      .split(',')
      .map(t => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    if (entry) {
      entry.title = newTitle;
      entry.book = newBook;
      entry.mood = newMood;
      entry.date = newDate;
      entry.tags = newTags;
      entry.content = newContent;
      entry.updatedAt = todayISO();
    } else {
      state.diary.unshift({
        id: uid('d'),
        book: newBook,
        title: newTitle,
        mood: newMood,
        tags: newTags,
        favorite: false,
        content: newContent,
        date: newDate,
        updatedAt: todayISO()
      });
    }

    clearPendingPhoto();
    haptic('success');
    saveState();
    closeModal();
    render();
    toast('Nota salva!', 'emerald');
  };
}

function deleteEntryWithUndo(entryId, render) {
  const idx = state.diary.findIndex(item => item.id === entryId);
  if (idx < 0) return;
  const [removed] = state.diary.splice(idx, 1);
  haptic('warning');
  saveState();
  render();
  toastUndo(`"${removed.title || 'Nota'}" apagada`, () => {
    state.diary.splice(Math.min(idx, state.diary.length), 0, removed);
    saveState();
    render();
  });
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'diary-sub': (el, render) => {
    state.subTabs.diary = el.dataset.sub;
    state.ui.diaryTagFilter = 'Todas';
    saveState();
    render();
  },
  'diary-books-manage': (_, render) => openManageBooksModal(render),
  'diary-open': (el, render) => openDiaryReaderModal(el.dataset.id, render),
  'diary-fav': (el, render) => {
    const entry = state.diary.find(item => item.id === el.dataset.id);
    if (!entry) return;
    entry.favorite = !entry.favorite;
    haptic('light');
    saveState();
    render();
    toast(entry.favorite ? 'Nota fixada' : 'Nota solta', entry.favorite ? 'emerald' : '');
  },
  'diary-toggle-search': (_, render) => {
    state.ui.diarySearchOpen = !state.ui.diarySearchOpen;
    if (!state.ui.diarySearchOpen) state.ui.diarySearch = '';
    render();
    if (state.ui.diarySearchOpen) {
      setTimeout(() => document.getElementById('diary-search-inp')?.focus(), 40);
    }
  },
  'diary-toggle-filters': (_, render) => {
    state.ui.diaryFiltersOpen = !state.ui.diaryFiltersOpen;
    render();
  },
  'diary-fav-filter': (_, render) => {
    state.ui.diaryFavOnly = !state.ui.diaryFavOnly;
    render();
  },
  'diary-tag-filter': (el, render) => {
    state.ui.diaryTagFilter = el.dataset.tag;
    render();
  },
  'diary-clear-filters': (_, render) => {
    state.ui.diarySearch = '';
    state.ui.diaryFavOnly = false;
    state.ui.diaryTagFilter = 'Todas';
    render();
  },
  'diary-photo-clear': (_, render) => {
    clearPendingPhoto();
    render();
  },
  'diary-quick-save': (_, render) => {
    const inp = document.getElementById('diary-quick-txt');
    const content = inp?.value.trim() || '';
    if (!content) return;
    const today = todayISO();
    const curBook = getActiveBookSub();
    const bookId = curBook !== '__all__' ? curBook : (state.diaryBooks?.[0]?.id || 'noite');
    const firstLine = content.split('\n')[0].slice(0, 48);
    state.diary.unshift({
      id: uid('d'),
      book: bookId,
      date: today,
      updatedAt: today,
      title: firstLine || `Nota · ${fmtShortDate(today)}`,
      content,
      mood: 'Neutro',
      tags: [],
      favorite: false
    });
    haptic('success');
    saveState();
    render();
    toast('Nota salva!', 'emerald');
  },
  'diary-add': (el, render) => openDiaryFormModal(null, el?.dataset?.book ? { book: el.dataset.book } : null, render),
  'diary-edit': (el, render) => {
    const entry = state.diary.find(item => item.id === el.dataset.id);
    openDiaryFormModal(entry, null, render);
  },
  'diary-del': (el, render) => deleteEntryWithUndo(el.dataset.id, render),
  'diary-ai-read': (_, render) => {
    readDiaryPhotoWithAI(parsed => openDiaryFormModal(null, parsed, render));
  }
};

export function handleDiarioClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDiarioChange(act, el, render) {
  if (act === 'diary-photo' && el.files?.[0]) {
    const file = el.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setPendingPhoto(base64, file.type || 'image/png', dataUrl);
      render();
    };
    reader.readAsDataURL(file);
    return true;
  }

  return false;
}

export function handleDiarioInput(act, el) {
  if (act !== 'diary-search') return false;

  state.ui.diarySearch = el.value;
  const listEl = document.getElementById('diary-list');
  if (listEl) {
    listEl.innerHTML = renderDiaryEntriesHtml();
  }
  return true;
}
