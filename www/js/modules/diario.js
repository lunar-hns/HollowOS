import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  todayISO,
  isoDaysAgo,
  fmtShortDate,
  fmtFullDateBR,
  fmtMonthYear,
  safeCopy,
  toast,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { pendingPhoto, setPendingPhoto, clearPendingPhoto, readDiaryPhotoWithAI } from '../services/ocr.js';

const DIARY_MOODS = ['Inspirado', 'Bem', 'Neutro', 'Cansado', 'Ansioso'];

const MOOD_META = {
  Inspirado: { cls: 'mood-inspirado', color: 'var(--primary)', short: 'Ins' },
  Bem: { cls: 'mood-bem', color: '#58d68d', short: 'Bem' },
  Neutro: { cls: 'mood-neutro', color: 'var(--muted)', short: 'Neu' },
  Cansado: { cls: 'mood-cansado', color: 'var(--warn)', short: 'Can' },
  Ansioso: { cls: 'mood-ansioso', color: 'var(--danger)', short: 'Ans' }
};

function getFilteredEntries() {
  const book = state.subTabs.diary || state.diaryBooks[0]?.id || 'noite';
  const query = (state.ui.diarySearch || '').trim().toLowerCase();
  const moodFilter = state.ui.diaryMoodFilter || 'Todos';
  const tagFilter = state.ui.diaryTagFilter || 'Todas';
  const favOnly = !!state.ui.diaryFavOnly;

  return state.diary
    .filter(entry =>
      (book === '__all__' || entry.book === book) &&
      (!favOnly || !!entry.favorite) &&
      (moodFilter === 'Todos' || entry.mood === moodFilter) &&
      (tagFilter === 'Todas' || (entry.tags || []).includes(tagFilter)) &&
      (!query || `${entry.title} ${entry.content} ${(entry.tags || []).join(' ')}`.toLowerCase().includes(query))
    )
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

function getAllTagsForBook() {
  const book = state.subTabs.diary || state.diaryBooks[0]?.id || 'noite';
  const set = new Set();
  state.diary
    .filter(e => book === '__all__' || e.book === book)
    .forEach(e => (e.tags || []).forEach(t => set.add(t)));
  return Array.from(set).sort();
}

/* -------------------- MAPA DE HUMOR (ÚLTIMOS 30 DIAS) -------------------- */
function renderMoodMap() {
  const last30 = Array.from({ length: 30 }, (_, i) => isoDaysAgo(29 - i));
  const entryByDate = new Map();
  const counts = { Inspirado: 0, Bem: 0, Neutro: 0, Cansado: 0, Ansioso: 0 };

  state.diary.forEach(e => {
    if (!e.date) return;
    if (!entryByDate.has(e.date)) entryByDate.set(e.date, e);
  });

  last30.forEach(d => {
    const e = entryByDate.get(d);
    if (e && counts[e.mood] !== undefined) counts[e.mood]++;
  });

  const loggedDays = Object.values(counts).reduce((a, b) => a + b, 0);

  return `
    <details class="panel" ${loggedDays > 0 ? 'open' : ''}>
      <summary class="between" style="cursor:pointer;list-style:none">
        <div>
          <div class="sec-kicker">Mapa de Humor · Últimos 30 dias</div>
          <div class="sec-title">Mapa Emocional (${loggedDays}/30 dias registrados)</div>
        </div>
        <span class="tiny mono dim">Clique em um dia p/ ler</span>
      </summary>

      <div class="mood-grid mt-3">
        ${last30.map(date => {
          const entry = entryByDate.get(date);
          const meta = entry ? MOOD_META[entry.mood] : null;
          if (entry) {
            return `
              <button
                type="button"
                class="mood-cell ${meta ? meta.cls : ''}"
                data-action="diary-open"
                data-id="${esc(entry.id)}"
                title="${fmtShortDate(date)} · ${esc(entry.mood)} — ${esc(entry.title)}"
              >${date.slice(8, 10)}</button>
            `;
          }
          return `<span class="mood-cell empty" title="${fmtShortDate(date)} · sem registro">${date.slice(8, 10)}</span>`;
        }).join('')}
      </div>

      <div class="row-wrap mt-3">
        ${DIARY_MOODS.map(m => `
          <span class="badge" style="gap:6px">
            <span style="width:8px;height:8px;display:inline-block;background:${MOOD_META[m].color}"></span>
            ${m}: <strong>${counts[m]}</strong>
          </span>
        `).join('')}
      </div>
    </details>
  `;
}

function renderEntryCard(entry) {
  const words = String(entry.content || '').trim().split(/\s+/).filter(Boolean).length;
  const bookName = state.diaryBooks.find(b => b.id === entry.book)?.name || '';
  const meta = MOOD_META[entry.mood];
  return `
    <article class="card diary-card col" style="gap:8px">
      <div class="between">
        <div class="row-wrap" style="gap:6px">
          <span class="mono tiny" style="color:${meta ? meta.color : 'var(--primary)'}">● ${esc(entry.mood)}</span>
          ${state.subTabs.diary === '__all__' && bookName ? `<span class="badge">${esc(bookName)}</span>` : ''}
        </div>
        <div class="row" style="gap:4px">
          <button
            type="button"
            class="btn btn-icon ${entry.favorite ? 'amber' : ''}"
            data-action="diary-fav"
            data-id="${esc(entry.id)}"
            aria-label="Favoritar página"
          >${entry.favorite ? '★' : '☆'}</button>
          <span class="tiny mono dim">${fmtShortDate(entry.date)}</span>
        </div>
      </div>

      <button
        type="button"
        class="diary-open-btn col"
        data-action="diary-open"
        data-id="${esc(entry.id)}"
        aria-label="Abrir página ${esc(entry.title)}"
      >
        <strong class="small" style="font-size:14px">${esc(entry.title)}</strong>
        <p class="small muted diary-preview">${esc(entry.content || 'Sem texto ainda.')}</p>
      </button>

      <div class="between">
        <div class="row-wrap" style="gap:4px">
          ${(entry.tags || []).slice(0, 3).map(t => `<span class="badge">#${esc(t)}</span>`).join('')}
          <span class="tiny dim mono">${words} pal.</span>
        </div>
        <div class="row" style="gap:2px">
          <button type="button" class="btn btn-xs btn-ghost" data-action="diary-open" data-id="${esc(entry.id)}">Ler</button>
          <button type="button" class="btn btn-icon" data-action="diary-edit" data-id="${esc(entry.id)}" aria-label="Editar página">✎</button>
          <button type="button" class="btn btn-icon danger" data-action="diary-del" data-id="${esc(entry.id)}" aria-label="Excluir página">✕</button>
        </div>
      </div>
    </article>
  `;
}

function renderDiaryEntriesHtml() {
  const entries = getFilteredEntries();
  if (!entries.length) {
    return `<p class="small muted">Nenhuma página encontrada neste filtro.</p>`;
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
      <div class="mb-4">
        <div class="label amber">★ Fixadas / Favoritas (${favorites.length})</div>
        <div class="grid-2">${favorites.map(renderEntryCard).join('')}</div>
      </div>
    `;
  }

  Array.from(groups.entries()).forEach(([monthLabel, list], idx) => {
    html += `
      <details class="diary-month-group mb-3" ${idx < 2 ? 'open' : ''}>
        <summary class="diary-month-head">
          <span class="mono tiny bold">${esc(monthLabel.toUpperCase())}</span>
          <span class="badge">${list.length} ${list.length === 1 ? 'página' : 'páginas'}</span>
        </summary>
        <div class="grid-2 mt-2">
          ${list.map(renderEntryCard).join('')}
        </div>
      </details>
    `;
  });

  return html;
}

/* -------------------- RENDER -------------------- */
export function renderDiario() {
  const book = state.subTabs.diary || state.diaryBooks[0]?.id || 'noite';
  const moodFilter = state.ui.diaryMoodFilter || 'Todos';
  const tagFilter = state.ui.diaryTagFilter || 'Todas';
  const tags = getAllTagsForBook();
  const totalInBook = state.diary.filter(e => book === '__all__' || e.book === book).length;

  return `
    <div class="sub-tabs" role="tablist" aria-label="Cadernos">
      ${state.diaryBooks.map(b => `
        <button type="button" role="tab" aria-selected="${book === b.id}" class="sub-tab ${book === b.id ? 'active' : ''}" data-action="diary-sub" data-sub="${esc(b.id)}">${esc(b.name)}</button>
      `).join('')}
      <button type="button" role="tab" aria-selected="${book === '__all__'}" class="sub-tab ${book === '__all__' ? 'active' : ''}" data-action="diary-sub" data-sub="__all__">Todos</button>
      <button type="button" class="sub-tab" data-action="diary-books-manage" title="Criar, renomear ou excluir cadernos">⚙ Cadernos</button>
    </div>

    ${renderMoodMap()}

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Organizado por mês, tags e favoritos · ${totalInBook} páginas</div>
          <div class="sec-title">Diário & Notas</div>
          <div class="sec-sub">Clique em qualquer página para abrir em modo leitura completo.</div>
        </div>
        <div class="row-wrap">
          <label class="btn btn-sm btn-ghost" style="cursor:pointer">
            📷 Ler foto
            <input type="file" accept="image/*" id="diary-photo-input" class="hidden" data-action="diary-photo">
          </label>
          <button type="button" class="btn btn-sm btn-primary" data-action="diary-add">+ Nova Página</button>
        </div>
      </div>

      ${pendingPhoto.dataUrl ? `
        <div class="card mb-3">
          <img class="photo-preview" src="${esc(pendingPhoto.dataUrl)}" alt="Prévia da página do caderno">
          <div class="row mt-2">
            <button type="button" class="btn btn-sm btn-cyan" data-action="diary-ai-read">Transcrever com IA</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="diary-photo-clear">Remover</button>
          </div>
        </div>
      ` : ''}

      <div class="row-wrap mb-3">
        <input
          class="input flex-1"
          id="diary-search-inp"
          placeholder="Buscar por título, texto ou #tag..."
          value="${esc(state.ui.diarySearch)}"
          data-action="diary-search"
        >
        <select class="select" style="width:130px" id="diary-mood-sel" aria-label="Filtrar por humor" data-action="diary-mood-filter">
          ${['Todos', ...DIARY_MOODS].map(mood =>
            `<option ${moodFilter === mood ? 'selected' : ''}>${mood}</option>`
          ).join('')}
        </select>
        <button
          type="button"
          class="btn btn-sm ${state.ui.diaryFavOnly ? 'btn-amber' : 'btn-ghost'}"
          data-action="diary-fav-filter"
        >★ Favoritas</button>
      </div>

      ${tags.length ? `
        <div class="row-wrap mb-3">
          <button type="button" class="btn btn-xs ${tagFilter === 'Todas' ? 'btn-cyan' : 'btn-ghost'}" data-action="diary-tag-filter" data-tag="Todas">Todas as tags</button>
          ${tags.map(t => `
            <button type="button" class="btn btn-xs ${tagFilter === t ? 'btn-cyan' : 'btn-ghost'}" data-action="diary-tag-filter" data-tag="${esc(t)}">#${esc(t)}</button>
          `).join('')}
        </div>
      ` : ''}

      <div id="diary-list">
        ${renderDiaryEntriesHtml()}
      </div>
    </section>
  `;
}

/* -------------------- MODAL: GERENCIAR / EXCLUIR CADERNOS -------------------- */
function openManageBooksModal(render) {
  openModal(
    'Gerenciar Cadernos',
    `
      <div class="col">
        <div class="row">
          <input class="input flex-1" id="mb-new-name" placeholder="Nome do novo caderno (ex: Trabalho, Livros, Terapia)">
          <button type="button" class="btn btn-sm btn-primary" id="mb-add-btn">+ Criar</button>
        </div>

        <div class="col mt-2">
          ${state.diaryBooks.map(bk => {
            const count = state.diary.filter(e => e.book === bk.id).length;
            return `
              <div class="card between">
                <div>
                  <strong class="small">${esc(bk.name)}</strong>
                  <div class="tiny dim mono">${count} ${count === 1 ? 'página' : 'páginas'}</div>
                </div>
                <div class="row" style="gap:4px">
                  <button type="button" class="btn btn-xs btn-ghost" data-mb-rename="${esc(bk.id)}">Renomear</button>
                  ${state.diaryBooks.length > 1
                    ? `<button type="button" class="btn btn-xs btn-rose" data-mb-del="${esc(bk.id)}">Excluir</button>`
                    : `<span class="tiny dim">Principal</span>`
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

  document.getElementById('mb-add-btn').onclick = () => {
    const name = document.getElementById('mb-new-name').value.trim();
    if (!name) return;
    const id = uid('bk');
    state.diaryBooks.push({ id, name });
    state.subTabs.diary = id;
    saveState();
    render();
    openManageBooksModal(render);
    toast(`Caderno "${name}" criado!`, 'emerald');
  };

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
        `Excluir caderno "${bk.name}"`,
        count > 0
          ? `As ${count} páginas deste caderno serão movidas com segurança para "${fallback.name}". Confirmar exclusão do caderno?`
          : `Deseja remover o caderno "${bk.name}"?`,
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

/* -------------------- MODAL: MODO LEITURA COMPLETO -------------------- */
function openDiaryReaderModal(entryId, render) {
  const entries = getFilteredEntries();
  const idx = entries.findIndex(e => e.id === entryId);
  const entry = entries[idx] || state.diary.find(e => e.id === entryId);
  if (!entry) return;

  const prevEntry = idx > 0 ? entries[idx - 1] : null;
  const nextEntry = idx >= 0 && idx < entries.length - 1 ? entries[idx + 1] : null;
  const bookName = state.diaryBooks.find(b => b.id === entry.book)?.name || 'Diário';

  openModal(
    entry.title,
    `
      <div class="col">
        <div class="between" style="padding-bottom:10px;border-bottom:1px solid var(--border-soft)">
          <div class="row-wrap">
            <span class="badge badge-cyan">${esc(bookName)}</span>
            <span class="badge">${esc(entry.mood)}</span>
            <span class="tiny mono muted">${fmtFullDateBR(entry.date)}</span>
          </div>
          <button type="button" class="btn btn-xs ${entry.favorite ? 'btn-amber' : 'btn-ghost'}" id="rd-fav">
            ${entry.favorite ? '★ Favorita' : '☆ Favoritar'}
          </button>
        </div>

        ${(entry.tags || []).length ? `
          <div class="row-wrap">
            ${entry.tags.map(t => `<span class="badge">#${esc(t)}</span>`).join('')}
          </div>
        ` : ''}

        <div class="diary-reader-body">${esc(entry.content || 'Página vazia.')}</div>
      </div>
    `,
    `
      <div class="row" style="margin-right:auto;gap:4px">
        ${prevEntry ? `<button type="button" class="btn btn-xs btn-ghost" id="rd-prev">← Anterior</button>` : ''}
        ${nextEntry ? `<button type="button" class="btn btn-xs btn-ghost" id="rd-next">Próxima →</button>` : ''}
      </div>
      <button type="button" class="btn btn-xs btn-ghost" id="rd-copy">Copiar MD</button>
      <button type="button" class="btn btn-xs btn-rose" id="rd-del">Excluir</button>
      <button type="button" class="btn btn-sm btn-primary" id="rd-edit">✎ Editar</button>
    `
  );

  document.getElementById('rd-fav').onclick = () => {
    entry.favorite = !entry.favorite;
    saveState();
    render();
    openDiaryReaderModal(entry.id, render);
  };
  document.getElementById('rd-edit').onclick = () => openDiaryFormModal(entry, null, render);
  document.getElementById('rd-copy').onclick = () => {
    const md = `# ${entry.title}\n_${fmtFullDateBR(entry.date)} · ${entry.mood}_\n\n${entry.content}`;
    safeCopy(md, 'Página copiada em Markdown!');
  };
  document.getElementById('rd-del').onclick = () => {
    confirmModal('Excluir Página', `Apagar "${entry.title}" permanentemente?`, () => {
      state.diary = state.diary.filter(x => x.id !== entry.id);
      saveState();
      render();
      toast('Página excluída.', 'amber');
    });
  };
  if (prevEntry) document.getElementById('rd-prev').onclick = () => openDiaryReaderModal(prevEntry.id, render);
  if (nextEntry) document.getElementById('rd-next').onclick = () => openDiaryReaderModal(nextEntry.id, render);
}

/* -------------------- MODAL: CRIAR / EDITAR PÁGINA -------------------- */
export function openDiaryFormModal(entry = null, preset = null, render = () => {}) {
  const activeBook = state.subTabs.diary === '__all__' ? (state.diaryBooks[0]?.id || 'noite') : (state.subTabs.diary || 'noite');
  const title = preset?.title ?? (entry ? entry.title : '');
  const mood = preset?.mood ?? (entry ? entry.mood : 'Inspirado');
  const book = entry ? entry.book : activeBook;
  const tagsArr = preset?.tags ?? (entry ? (entry.tags || []) : []);
  const content = preset?.content ?? (entry ? entry.content : '');

  openModal(
    entry ? 'Editar Página' : 'Nova Página',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fd-t" value="${esc(title)}" placeholder="Título da página"></div>
      <div class="grid-3">
        <div class="field">
          <label class="label">Caderno</label>
          <select class="select" id="fd-b">
            ${state.diaryBooks.map(b => `<option value="${esc(b.id)}" ${book === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Humor</label>
          <select class="select" id="fd-m">
            ${DIARY_MOODS.map(item => `<option ${mood === item ? 'selected' : ''}>${item}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Data</label>
          <input class="input" type="date" id="fd-dt" value="${esc(entry ? entry.date : todayISO())}">
        </div>
      </div>
      <div class="field">
        <label class="label">Tags (separadas por vírgula)</label>
        <input class="input" id="fd-tags" value="${esc(tagsArr.join(', '))}" placeholder="Ex: saúde, aprendizado, gratidão">
      </div>
      <div class="field mb-0">
        <label class="label">Texto</label>
        <textarea class="textarea" style="min-height:180px" id="fd-c">${esc(content)}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fd-save">Salvar</button>
    `
  );

  document.getElementById('fd-save').onclick = () => {
    const newTitle = document.getElementById('fd-t').value.trim() || 'Página sem título';
    const newBook = document.getElementById('fd-b').value;
    const newMood = document.getElementById('fd-m').value;
    const newDate = document.getElementById('fd-dt').value || todayISO();
    const newTags = document.getElementById('fd-tags').value
      .split(',')
      .map(t => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);
    const newContent = document.getElementById('fd-c').value.trim();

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
    saveState();
    closeModal();
    render();
    toast('Página salva!', 'emerald');
  };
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
    saveState();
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
  'diary-photo-clear': (_, render) => {
    clearPendingPhoto();
    render();
  },
  'diary-add': (_, render) => openDiaryFormModal(null, null, render),
  'diary-edit': (el, render) => {
    const entry = state.diary.find(item => item.id === el.dataset.id);
    openDiaryFormModal(entry, null, render);
  },
  'diary-del': (el, render) => {
    const entry = state.diary.find(item => item.id === el.dataset.id);
    confirmModal('Excluir Página', `Deseja apagar "${entry?.title || 'esta página'}"?`, () => {
      state.diary = state.diary.filter(item => item.id !== el.dataset.id);
      saveState();
      render();
    });
  },
  'diary-ai-read': (_, render) => {
    readDiaryPhotoWithAI(parsed => openDiaryFormModal(null, parsed, render));
  }
};

export function handleDiarioClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDiarioChange(act, el, render) {
  if (act === 'diary-mood-filter') {
    state.ui.diaryMoodFilter = el.value;
    render();
    return true;
  }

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
