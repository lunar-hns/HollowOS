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
import { tabGearButton } from '../services/tabConfig.js';

const DIARY_MOODS = ['Inspirado', 'Bem', 'Neutro', 'Cansado', 'Ansioso'];

const BOOK_COLORS = ['#40eac4', '#38bdf8', '#f59e0b', '#a855f7', '#fb7185', '#4ade80'];

function getBookColor(book, idx = 0) {
  if (book?.color) return book.color;
  const foundIdx = state.diaryBooks.findIndex(b => b.id === book?.id);
  return BOOK_COLORS[(foundIdx >= 0 ? foundIdx : idx) % BOOK_COLORS.length];
}

const MOOD_META = {
  Inspirado: { cls: 'mood-inspirado', color: 'var(--primary)', short: 'Ins' },
  Bem: { cls: 'mood-bem', color: '#58d68d', short: 'Bem' },
  Neutro: { cls: 'mood-neutro', color: 'var(--muted)', short: 'Neu' },
  Cansado: { cls: 'mood-cansado', color: 'var(--warn)', short: 'Can' },
  Ansioso: { cls: 'mood-ansioso', color: 'var(--danger)', short: 'Ans' }
};

function getFilteredEntries() {
  const book = state.subTabs.diary || 'hoje';
  const query = (state.ui.diarySearch || '').trim().toLowerCase();
  const moodFilter = state.ui.diaryMoodFilter || 'Todos';
  const tagFilter = state.ui.diaryTagFilter || 'Todas';
  const favOnly = !!state.ui.diaryFavOnly;

  return state.diary
    .filter(entry =>
      (book === '__all__' || book === 'hoje' || entry.book === book) &&
      (!favOnly || !!entry.favorite) &&
      (moodFilter === 'Todos' || entry.mood === moodFilter) &&
      (tagFilter === 'Todas' || (entry.tags || []).includes(tagFilter)) &&
      (!query || `${entry.title} ${entry.content} ${(entry.tags || []).join(' ')}`.toLowerCase().includes(query))
    )
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

function getAllTagsForBook() {
  const book = state.subTabs.diary || 'hoje';
  const set = new Set();
  state.diary
    .filter(e => book === '__all__' || book === 'hoje' || e.book === book)
    .forEach(e => (e.tags || []).forEach(t => set.add(t)));
  return Array.from(set).sort();
}

/* -------------------- TRACKER POR CADERNO (ÚLTIMOS 30 DIAS) -------------------- */
function renderBookTracker(activeSub) {
  const last30 = Array.from({ length: 30 }, (_, i) => isoDaysAgo(29 - i));

  // Visão individual de um caderno específico
  const activeBook = state.diaryBooks.find(b => b.id === activeSub);
  if (activeBook) {
    const color = getBookColor(activeBook);
    const byDate = new Map();
    state.diary
      .filter(e => e.book === activeBook.id && e.date)
      .forEach(e => { if (!byDate.has(e.date)) byDate.set(e.date, e); });

    const writtenDays = last30.filter(d => byDate.has(d)).length;

    return `
      <details class="panel" open>
        <summary class="between" style="cursor:pointer;list-style:none">
          <div class="row" style="gap:8px">
            <span style="width:10px;height:10px;border-radius:2px;background:${esc(color)};display:inline-block;flex-shrink:0"></span>
            <div>
              <div class="sec-kicker">Tracker do Caderno · Últimos 30 dias</div>
              <div class="sec-title">${esc(activeBook.name)} (${writtenDays}/30 dias escritos)</div>
            </div>
          </div>
          <span class="tiny mono dim">Clique no dia p/ abrir</span>
        </summary>

        <div class="mood-grid mt-3">
          ${last30.map(date => {
            const entry = byDate.get(date);
            if (entry) {
              return `
                <button
                  type="button"
                  class="mood-cell"
                  style="background:color-mix(in srgb, ${esc(color)} 24%, transparent);border-color:${esc(color)};color:${esc(color)};font-weight:700"
                  data-action="diary-open"
                  data-id="${esc(entry.id)}"
                  title="${fmtShortDate(date)} · ${esc(entry.title)}"
                >${date.slice(8, 10)}</button>
              `;
            }
            return `<span class="mood-cell empty" title="${fmtShortDate(date)} · sem nota neste caderno">${date.slice(8, 10)}</span>`;
          }).join('')}
        </div>
      </details>
    `;
  }

  // Visão geral (Hoje / Todos): constância de cada caderno com sua cor
  const last14 = Array.from({ length: 14 }, (_, i) => isoDaysAgo(13 - i));
  return `
    <details class="panel" open>
      <summary class="between" style="cursor:pointer;list-style:none">
        <div>
          <div class="sec-kicker">Constância por Caderno · Últimos 14 dias</div>
          <div class="sec-title">Tracker dos Cadernos</div>
        </div>
        <span class="tiny mono dim">Toque p/ abrir nota</span>
      </summary>

      <div class="col mt-3" style="gap:8px">
        ${state.diaryBooks.map((bk, idx) => {
          const color = getBookColor(bk, idx);
          const byDate = new Map();
          state.diary
            .filter(e => e.book === bk.id && e.date)
            .forEach(e => { if (!byDate.has(e.date)) byDate.set(e.date, e); });
          const daysCount = last14.filter(d => byDate.has(d)).length;

          return `
            <div class="card col" style="gap:6px;padding:10px 12px">
              <div class="between">
                <button type="button" class="btn btn-xs btn-ghost" style="padding:2px 6px;gap:6px" data-action="diary-sub" data-sub="${esc(bk.id)}">
                  <span style="width:9px;height:9px;border-radius:2px;background:${esc(color)};display:inline-block"></span>
                  <strong>${esc(bk.name)}</strong>
                </button>
                <span class="tiny mono dim">${daysCount}/14 dias</span>
              </div>
              <div style="display:grid;grid-template-columns:repeat(14,1fr);gap:4px">
                ${last14.map(date => {
                  const entry = byDate.get(date);
                  if (entry) {
                    return `
                      <button
                        type="button"
                        class="mood-cell"
                        style="min-height:22px;font-size:9px;background:color-mix(in srgb, ${esc(color)} 26%, transparent);border-color:${esc(color)};color:${esc(color)};font-weight:700"
                        data-action="diary-open"
                        data-id="${esc(entry.id)}"
                        title="${fmtShortDate(date)} · ${esc(bk.name)} — ${esc(entry.title)}"
                      >${date.slice(8, 10)}</button>
                    `;
                  }
                  return `<span class="mood-cell empty" style="min-height:22px;font-size:9px" title="${fmtShortDate(date)} · sem escrita">${date.slice(8, 10)}</span>`;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </details>
  `;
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
  const bookObj = state.diaryBooks.find(b => b.id === entry.book);
  const bookName = bookObj?.name || '';
  const bookColor = getBookColor(bookObj);
  const meta = MOOD_META[entry.mood];
  const showBookBadge = state.subTabs.diary === '__all__' || state.subTabs.diary === 'hoje';
  return `
    <article class="card diary-card col" style="gap:8px">
      <div class="between">
        <div class="row-wrap" style="gap:6px">
          <span class="mono tiny" style="color:${meta ? meta.color : 'var(--primary)'}">● ${esc(entry.mood)}</span>
          ${showBookBadge && bookName ? `<span class="badge" style="gap:5px"><span style="width:7px;height:7px;border-radius:2px;background:${esc(bookColor)};display:inline-block"></span>${esc(bookName)}</span>` : ''}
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

/* -------------------- SUB-ABA: HOJE -------------------- */
function renderDiaryTodayView() {
  const today = todayISO();
  const todayEntries = state.diary.filter(e => e.date === today);
  const recentEntries = [...state.diary]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 4);

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Hoje · ${fmtShortDate(today)}</div>
          <div class="sec-title">Escrever Agora</div>
          <div class="sec-sub">Escolha um caderno para anotar rápido ou digitalizar uma página física.</div>
        </div>
        <div class="row-wrap">
          <label class="btn btn-sm btn-ghost" style="cursor:pointer">
            📷 Ler foto
            <input type="file" accept="image/*" id="diary-photo-input" class="hidden" data-action="diary-photo">
          </label>
          <button type="button" class="btn btn-sm btn-primary" data-action="diary-add">+ Nova Nota</button>
        </div>
      </div>

      <div class="row-wrap mb-3" style="gap:6px">
        ${state.diaryBooks.map((bk, idx) => {
          const color = getBookColor(bk, idx);
          const doneToday = todayEntries.some(e => e.book === bk.id);
          return `
            <button
              type="button"
              class="btn btn-xs ${doneToday ? 'btn-cyan' : 'btn-ghost'}"
              style="gap:6px"
              data-action="diary-add"
              data-book="${esc(bk.id)}"
            >
              <span style="width:8px;height:8px;border-radius:2px;background:${esc(color)};display:inline-block"></span>
              + ${esc(bk.name)} ${doneToday ? '✓' : ''}
            </button>
          `;
        }).join('')}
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

      ${todayEntries.length ? `
        <div class="label primary">Notas de Hoje (${todayEntries.length})</div>
        <div class="grid-2">${todayEntries.map(renderEntryCard).join('')}</div>
      ` : `
        <div class="card mb-3">
          <div class="small muted">Nenhuma nota escrita hoje ainda. Um parágrafo rápido já marca o dia no tracker do seu caderno!</div>
        </div>
        ${recentEntries.length ? `
          <div class="label">Últimas notas recentes</div>
          <div class="grid-2">${recentEntries.map(renderEntryCard).join('')}</div>
        ` : ''}
      `}
    </section>

    ${renderBookTracker('hoje')}
    ${renderMoodMap()}
  `;
}

/* -------------------- RENDER -------------------- */
export function renderDiario() {
  const sub = state.subTabs.diary || 'hoje';
  const validSub = sub === 'hoje' || sub === '__all__' || state.diaryBooks.some(b => b.id === sub)
    ? sub
    : 'hoje';

  const nav = `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Cadernos">
        <button type="button" role="tab" aria-selected="${validSub === 'hoje'}" class="sub-tab ${validSub === 'hoje' ? 'active' : ''}" data-action="diary-sub" data-sub="hoje">Hoje</button>
        ${state.diaryBooks.map((b, idx) => {
          const color = getBookColor(b, idx);
          return `
            <button type="button" role="tab" aria-selected="${validSub === b.id}" class="sub-tab ${validSub === b.id ? 'active' : ''}" data-action="diary-sub" data-sub="${esc(b.id)}" style="display:inline-flex;align-items:center;gap:6px">
              <span style="width:7px;height:7px;border-radius:2px;background:${esc(color)};display:inline-block"></span>
              ${esc(b.name)}
            </button>
          `;
        }).join('')}
        <button type="button" role="tab" aria-selected="${validSub === '__all__'}" class="sub-tab ${validSub === '__all__' ? 'active' : ''}" data-action="diary-sub" data-sub="__all__">Todos</button>
      </div>
      ${tabGearButton('05')}
    </div>
  `;

  if (validSub === 'hoje') {
    return nav + renderDiaryTodayView();
  }

  const moodFilter = state.ui.diaryMoodFilter || 'Todos';
  const tagFilter = state.ui.diaryTagFilter || 'Todas';
  const tags = getAllTagsForBook();
  const totalInBook = state.diary.filter(e => validSub === '__all__' || e.book === validSub).length;
  const activeBookObj = state.diaryBooks.find(b => b.id === validSub);

  return `
    ${nav}

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Organizado por mês, tags e favoritos · ${totalInBook} ${totalInBook === 1 ? 'nota' : 'notas'}</div>
          <div class="sec-title">${activeBookObj ? esc(activeBookObj.name) : 'Todos os Cadernos'}</div>
          <div class="sec-sub">Clique em qualquer nota para abrir em modo leitura completo.</div>
        </div>
        <div class="row-wrap">
          <label class="btn btn-sm btn-ghost" style="cursor:pointer">
            📷 Ler foto
            <input type="file" accept="image/*" id="diary-photo-input" class="hidden" data-action="diary-photo">
          </label>
          <button type="button" class="btn btn-sm btn-primary" data-action="diary-add">+ Nova Nota</button>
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

    ${renderBookTracker(validSub)}
    ${renderMoodMap()}
  `;
}

/* -------------------- MODAL: GERENCIAR / EXCLUIR CADERNOS & CORES -------------------- */
function openManageBooksModal(render) {
  openModal(
    'Gerenciar Cadernos & Cores',
    `
      <div class="col">
        <div class="row">
          <input class="input flex-1" id="mb-new-name" placeholder="Novo caderno (ex: Trabalho, Livros, Terapia)">
          <button type="button" class="btn btn-sm btn-primary" id="mb-add-btn">+ Criar</button>
        </div>

        <div class="col mt-2">
          ${state.diaryBooks.map((bk, idx) => {
            const count = state.diary.filter(e => e.book === bk.id).length;
            const curColor = getBookColor(bk, idx);
            return `
              <div class="card col" style="gap:8px">
                <div class="between">
                  <div class="row" style="gap:8px">
                    <span style="width:10px;height:10px;border-radius:2px;background:${esc(curColor)};display:inline-block"></span>
                    <div>
                      <strong class="small">${esc(bk.name)}</strong>
                      <div class="tiny dim mono">${count} ${count === 1 ? 'nota' : 'notas'}</div>
                    </div>
                  </div>
                  <div class="row" style="gap:4px">
                    <button type="button" class="btn btn-xs btn-ghost" data-mb-rename="${esc(bk.id)}">Renomear</button>
                    ${state.diaryBooks.length > 1
                      ? `<button type="button" class="btn btn-xs btn-rose" data-mb-del="${esc(bk.id)}">Excluir</button>`
                      : `<span class="tiny dim">Principal</span>`
                    }
                  </div>
                </div>
                <div class="row" style="gap:6px;align-items:center">
                  <span class="tiny dim">Cor do tracker:</span>
                  ${BOOK_COLORS.map(c => `
                    <button
                      type="button"
                      data-mb-color="${esc(bk.id)}"
                      data-color="${esc(c)}"
                      aria-label="Cor ${esc(c)}"
                      style="width:18px;height:18px;border-radius:3px;background:${esc(c)};border:${curColor === c ? '2px solid #fff' : '1px solid var(--border-hi)'};cursor:pointer;padding:0"
                    ></button>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="card between mt-2">
          <div>
            <div class="small bold">Exportar Notas em Markdown</div>
            <div class="tiny muted">Copia todas as suas notas formatadas para backup ou texto.</div>
          </div>
          <button type="button" class="btn btn-xs btn-cyan" id="mb-export-md">Copiar MD</button>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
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
      .map(e => `## ${e.date} — ${e.title} (${e.mood})\n\n${e.content || ''}\n`)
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
  const curSub = state.subTabs.diary;
  const fallbackBook = state.diaryBooks[0]?.id || 'noite';
  const activeBook = (curSub === '__all__' || curSub === 'hoje' || !state.diaryBooks.some(b => b.id === curSub))
    ? fallbackBook
    : curSub;
  const title = preset?.title ?? (entry ? entry.title : '');
  const mood = preset?.mood ?? (entry ? entry.mood : 'Inspirado');
  const book = preset?.book ?? (entry ? entry.book : activeBook);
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
  'diary-add': (el, render) => openDiaryFormModal(null, el?.dataset?.book ? { book: el.dataset.book } : null, render),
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
