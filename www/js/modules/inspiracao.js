/**
 * Ferramenta Inspiração (em Ferramentas):
 * - Brincadeiras artísticas e desafios criativos com paleta copiável.
 * - Ideias rápidas conectadas ao state.ideaBank.
 * - Prévia de artes com botão "Mostrar mais" abrindo o Modo Pinterest (masonry).
 * - Salvar obras em Coleções (Boards) e navegar pelas referências salvas.
 */
import { state, saveState } from '../state.js';
import { esc, safeCopy, safeHref, safeImageUrl, toast, toastUndo, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import {
  INSPIRATION_TOPICS,
  createCollection,
  ensureInspirationState,
  fetchInspirationFeed,
  generateCreativeChallenge,
  removeFromCollection,
  saveToCollection
} from '../services/inspiration.js';
import { createBoard, ensureRefBoardState, fitViewToItems, importCollectionToBoard } from '../services/refBoard.js';
import { renderVidaHeader } from './vidaShell.js';

const CACHE_TTL_MS = 45 * 60 * 1000;
let inspMode = 'home'; // 'home' | 'pinterest' | 'collections'
let inspTopic = 'tudo';
let activeColId = 'col_fav';
let challengeSeed = Math.floor(Date.now() / 60000);
let loadingFeed = false;
let feedError = '';

function inspData() {
  state.inspiration = ensureInspirationState(state.inspiration);
  return state.inspiration;
}

async function runInspirationFetch({ silent = false, render = () => {} } = {}) {
  if (loadingFeed) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    feedError = 'Você está offline. Suas coleções salvas continuam disponíveis.';
    if (!silent) toast('Offline: mostrando cache salvo.', 'amber');
    render();
    return;
  }
  loadingFeed = true;
  feedError = '';
  if (!silent) render();
  try {
    const { items } = await fetchInspirationFeed('tudo');
    const data = inspData();
    data.cache = { fetchedAtMs: Date.now(), items };
    saveState({ notify: false });
    if (!items.length) feedError = 'Os portais de arte não responderam agora.';
    else if (!silent) toast(`${items.length} inspirações atualizadas!`, 'emerald');
  } catch (err) {
    feedError = err?.message || 'Erro ao buscar artes.';
  } finally {
    loadingFeed = false;
    render();
  }
}

function openSaveToCollectionModal(item, render) {
  const data = inspData();
  const cols = data.collections;
  openModal(
    'Salvar em Coleção',
    `
      <div class="col" style="gap:10px">
        <div class="small muted trunc-1">${esc(item.title || item.source)}</div>
        <div class="list-stack">
          ${cols.map((c) => {
            const count = data.saved.filter((s) => s.collectionId === c.id).length;
            return `
              <button type="button" class="diet-pick-row" data-insp-pick-col="${esc(c.id)}">
                <span class="hub-tile-ico">${icon('star', 14)}</span>
                <span class="flex-1" style="text-align:left"><strong class="small">${esc(c.name)}</strong></span>
                <span class="tiny muted">${count}</span>
              </button>`;
          }).join('')}
        </div>
        <div class="row" style="gap:6px">
          <input class="input flex-1" id="insp-new-col-name" placeholder="Nova coleção (ex: Personagens)">
          <button type="button" class="btn btn-sm btn-primary" id="insp-new-col-save">+ Criar e salvar</button>
        </div>
      </div>`,
    '',
    { noAutoFocus: true }
  );

  document.querySelectorAll('[data-insp-pick-col]').forEach((btn) => {
    btn.onclick = () => {
      const colId = btn.dataset.inspPickCol;
      const res = saveToCollection(data, item, colId);
      saveState();
      closeModal();
      playSfx('pop');
      toast(res.added ? 'Salvo na coleção!' : 'Já estava nessa coleção.', res.added ? 'emerald' : '');
      render();
    };
  });

  const createBtn = document.getElementById('insp-new-col-save');
  if (createBtn) {
    createBtn.onclick = () => {
      const name = document.getElementById('insp-new-col-name')?.value.trim();
      if (!name) return toast('Dê um nome para a coleção.', 'amber');
      const col = createCollection(data, name);
      if (col) {
        saveToCollection(data, item, col.id);
        activeColId = col.id;
        saveState();
        closeModal();
        playSfx('complete');
        toast(`Salvo em "${col.name}"!`, 'emerald');
        render();
      }
    };
  }
}

function openArtworkLightbox(item, render, { isSaved = false } = {}) {
  if (!item) return;
  const img = safeImageUrl(item.image);
  const href = safeHref(item.url);
  openModal(
    item.title || item.source,
    `
      <div class="col" style="gap:10px">
        ${img ? `<img class="creative-lightbox-img" src="${esc(img)}" alt="">` : ''}
        <div class="between">
          <span class="badge">${esc(item.source)}</span>
          <span class="tiny muted">${esc(item.topic || '')}</span>
        </div>
        ${item.snippet ? `<p class="small muted">${esc(item.snippet)}</p>` : ''}
      </div>`,
    `${isSaved
      ? `<button type="button" class="btn btn-ghost danger" id="insp-lb-del">${icon('trash', 13)} Remover</button>`
      : `<button type="button" class="btn btn-ghost" id="insp-lb-save">${icon('star', 13)} Salvar</button>`}
     ${href ? `<a class="btn btn-primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir original ↗</a>` : '<button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>'}`,
    { noAutoFocus: true }
  );

  const saveBtn = document.getElementById('insp-lb-save');
  if (saveBtn) saveBtn.onclick = () => openSaveToCollectionModal(item, render);
  const delBtn = document.getElementById('insp-lb-del');
  if (delBtn) {
    delBtn.onclick = () => {
      const data = inspData();
      const removed = removeFromCollection(data, item.id);
      if (removed) {
        saveState();
        closeModal();
        render();
        toastUndo('Arte removida da coleção', () => {
          data.saved.unshift(removed);
          saveState();
          render();
        });
      }
    };
  }
}

function renderArtCard(it, { isSaved = false } = {}) {
  const img = safeImageUrl(it.image);
  return `
    <article class="insp-pin">
      <button type="button" class="insp-pin-open" data-action="insp-open" data-id="${esc(it.id)}" data-saved="${isSaved ? '1' : '0'}">
        ${img
          ? `<img class="insp-pin-img" src="${esc(img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
          : `<div class="insp-pin-ph">${icon('sparkles', 22)}</div>`}
        <div class="insp-pin-meta">
          <span class="tiny muted trunc-1">${esc(it.source)}</span>
          <span class="insp-pin-title">${esc(it.title)}</span>
        </div>
      </button>
      ${!isSaved ? `<button type="button" class="insp-pin-save" data-action="insp-save" data-id="${esc(it.id)}" aria-label="Salvar arte">${icon('star', 13)}</button>` : ''}
    </article>`;
}

export function renderInspiracaoPage(render) {
  const data = inspData();
  const cachedItems = data.cache?.items || [];
  const stale = !cachedItems.length || Date.now() - Number(data.cache?.fetchedAtMs || 0) > CACHE_TTL_MS;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (online && !loadingFeed && stale && inspMode !== 'collections') {
    setTimeout(() => runInspirationFetch({ silent: cachedItems.length > 0, render }), 30);
  }

  const headActions = `<button type="button" class="btn btn-icon" data-action="insp-refresh" aria-label="Atualizar artes" ${loadingFeed ? 'disabled' : ''}>${icon('refresh', 15)}</button>`;
  const modeTabs = `
    <div class="seg-control mb-3" role="tablist" aria-label="Modo de Inspiração">
      <button type="button" role="tab" aria-selected="${inspMode === 'home'}" class="seg-option ${inspMode === 'home' ? 'active' : ''}" data-action="insp-mode" data-mode="home">Início</button>
      <button type="button" role="tab" aria-selected="${inspMode === 'pinterest'}" class="seg-option ${inspMode === 'pinterest' ? 'active' : ''}" data-action="insp-mode" data-mode="pinterest">Pinterest</button>
      <button type="button" role="tab" aria-selected="${inspMode === 'collections'}" class="seg-option ${inspMode === 'collections' ? 'active' : ''}" data-action="insp-mode" data-mode="collections">Coleções (${data.saved.length})</button>
    </div>`;

  if (inspMode === 'pinterest') {
    const filtered = cachedItems.filter((it) => inspTopic === 'tudo' || it.topic === inspTopic);
    return `
      <section class="panel panel-hero insp-page">
        ${renderVidaHeader('inspiracao', { pencil: false, actions: headActions, title: 'Inspiração' })}
        ${modeTabs}
        <div class="seg-scroll mb-3" role="group" aria-label="Filtrar tema">
          ${INSPIRATION_TOPICS.map(([id, lbl]) => `<button type="button" class="seg-chip ${inspTopic === id ? 'active' : ''}" data-action="insp-topic" data-topic="${id}">${lbl}</button>`).join('')}
        </div>
        ${filtered.length
          ? `<div class="insp-masonry">${filtered.map((it) => renderArtCard(it)).join('')}</div>`
          : `<div class="empty-state-box"><div class="small bold">${loadingFeed ? 'Buscando artes em 16 portais…' : (feedError || 'Nenhuma arte carregada ainda')}</div></div>`}
      </section>`;
  }

  if (inspMode === 'collections') {
    if (!data.collections.some((c) => c.id === activeColId)) activeColId = data.collections[0].id;
    const savedInCol = data.saved.filter((s) => s.collectionId === activeColId);
    return `
      <section class="panel panel-hero insp-page">
        ${renderVidaHeader('inspiracao', { pencil: false, actions: '<button type="button" class="btn btn-xs btn-ghost" data-action="insp-col-new">+ Coleção</button>', title: 'Inspiração' })}
        ${modeTabs}
        <div class="seg-scroll mb-3" role="group" aria-label="Minhas coleções">
          ${data.collections.map((c) => `<button type="button" class="seg-chip ${activeColId === c.id ? 'active' : ''}" data-action="insp-col-pick" data-id="${esc(c.id)}">${esc(c.name)} (${data.saved.filter((s) => s.collectionId === c.id).length})</button>`).join('')}
        </div>
        ${savedInCol.length
          ? `<div class="between mb-2" style="gap:8px;flex-wrap:wrap">
               <span class="tiny muted">${savedInCol.length} item(ns) salvo(s)</span>
               <button type="button" class="btn btn-xs btn-primary" data-action="insp-col-to-board">${icon('maximize', 12)} Abrir no PureRef</button>
             </div>
             <div class="insp-masonry">${savedInCol.map((it) => renderArtCard(it, { isSaved: true })).join('')}</div>`
          : `<div class="empty-state-box"><div class="small bold">Coleção vazia</div><button type="button" class="btn btn-sm btn-primary mt-2" data-action="insp-mode" data-mode="pinterest">Explorar artes</button></div>`}
      </section>`;
  }

  const ch = generateCreativeChallenge(challengeSeed);
  const ideas = (state.ideaBank || []).slice(0, 3);
  const previewArts = cachedItems.filter((it) => Boolean(it.image)).slice(0, 6);
  return `
    <section class="panel panel-hero insp-page">
      ${renderVidaHeader('inspiracao', { pencil: false, actions: headActions, title: 'Inspiração' })}
      ${modeTabs}

      <div class="card insp-challenge mb-3">
        <div class="between mb-2">
          <span class="tiny mono primary bold">BRINCADEIRA ARTÍSTICA · ${ch.durationMin} MIN</span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="insp-shuffle">${icon('refresh', 12)} Sortear</button>
        </div>
        <strong class="small" style="display:block">${esc(ch.title)}</strong>
        <div class="tiny muted mt-1">${esc(ch.style)} · ${esc(ch.constraint)}</div>
        <div class="insp-palette mt-2">
          ${ch.palette.map((hex) => `<button type="button" class="insp-swatch" style="background:${esc(hex)}" data-action="insp-copy-hex" data-hex="${esc(hex)}" aria-label="Copiar cor ${esc(hex)}" title="${esc(hex)}"></button>`).join('')}
        </div>
        <div class="row mt-2" style="gap:6px">
          <button type="button" class="btn btn-xs btn-primary" data-action="insp-save-challenge">${icon('sparkles', 12)} Virar ideia</button>
        </div>
      </div>

      <div class="card col mb-3" style="gap:8px">
        <span class="small bold">Ideias rápidas</span>
        <div class="row" style="gap:6px">
          <input class="input flex-1" id="insp-idea-inp" placeholder="Anotar uma ideia..." autocomplete="off">
          <button type="button" class="btn btn-sm btn-primary" data-action="insp-idea-add">+</button>
        </div>
        ${ideas.map((i) => `<div class="tiny muted trunc-1">• ${esc(i.title)}</div>`).join('')}
      </div>

      <div class="between mb-2">
        <span class="label mb-0">Artes em destaque</span>
        <button type="button" class="btn btn-xs btn-ghost" data-action="insp-mode" data-mode="pinterest">Mostrar mais ›</button>
      </div>
      ${previewArts.length
        ? `<div class="insp-masonry">${previewArts.map((it) => renderArtCard(it)).join('')}</div>
           <button type="button" class="btn btn-primary w-full mt-3" data-action="insp-mode" data-mode="pinterest">${icon('sparkles', 14)} Mostrar mais (Modo Pinterest)</button>`
        : `<div class="empty-state-box"><div class="small bold">${loadingFeed ? 'Carregando artes…' : (feedError || 'Nenhuma arte carregada')}</div><button type="button" class="btn btn-sm btn-primary mt-2" data-action="insp-refresh">Buscar artes</button></div>`}
    </section>`;
}

export const INSPIRACAO_ACTIONS = {
  'insp-mode': (el, render) => {
    inspMode = el.dataset.mode || 'home';
    playSfx('click');
    render();
  },
  'insp-topic': (el, render) => {
    inspTopic = el.dataset.topic || 'tudo';
    playSfx('click');
    render();
  },
  'insp-refresh': (_, render) => runInspirationFetch({ silent: false, render }),
  'insp-shuffle': (_, render) => {
    challengeSeed = Math.floor(Math.random() * 100000);
    playSfx('pop');
    render();
  },
  'insp-copy-hex': (el) => {
    safeCopy(el.dataset.hex || '');
    toast(`Cor ${el.dataset.hex} copiada!`, 'emerald');
  },
  'insp-save-challenge': (_, render) => {
    const ch = generateCreativeChallenge(challengeSeed);
    state.ideaBank = state.ideaBank || [];
    state.ideaBank.unshift({ id: uid('ct'), title: ch.title, stage: 'Ideia', category: 'Arte', notes: ch.prompt, url: '' });
    playSfx('complete');
    saveState();
    render();
    toast('Desafio salvo em Ideias!', 'emerald');
  },
  'insp-idea-add': (_, render) => {
    const inp = document.getElementById('insp-idea-inp');
    const title = inp?.value.trim();
    if (!title) return;
    state.ideaBank = state.ideaBank || [];
    state.ideaBank.unshift({ id: uid('ct'), title, stage: 'Ideia', category: 'Inspiração', notes: '', url: '' });
    playSfx('pop');
    saveState();
    render();
  },
  'insp-open': (el, render) => {
    const isSaved = el.dataset.saved === '1';
    const data = inspData();
    const list = isSaved ? data.saved : (data.cache?.items || []);
    const item = list.find((x) => x.id === el.dataset.id);
    if (item) openArtworkLightbox(item, render, { isSaved });
  },
  'insp-save': (el, render) => {
    const data = inspData();
    const item = (data.cache?.items || []).find((x) => x.id === el.dataset.id);
    if (item) openSaveToCollectionModal(item, render);
  },
  'insp-col-pick': (el, render) => {
    activeColId = el.dataset.id || 'col_fav';
    playSfx('click');
    render();
  },
  'insp-col-new': (_, render) => {
    openModal(
      'Nova coleção',
      '<div class="field mb-0"><label class="label" for="insp-cn">Nome da coleção</label><input class="input" id="insp-cn" placeholder="Ex: Cenários, Paletas, UI"></div>',
      '<button type="button" class="btn btn-primary" id="insp-cn-ok">Criar</button>'
    );
    document.getElementById('insp-cn-ok').onclick = () => {
      const name = document.getElementById('insp-cn')?.value.trim();
      if (!name) return;
      const col = createCollection(inspData(), name);
      if (col) activeColId = col.id;
      saveState();
      closeModal();
      render();
    };
  },
  'insp-col-to-board': (_, render) => {
    const data = inspData();
    const col = data.collections.find((c) => c.id === activeColId) || data.collections[0];
    const pins = data.saved.filter((s) => s.collectionId === col.id && s.image);
    if (!pins.length) return toast('Salve pelo menos uma arte com imagem.', 'amber');
    state.refBoard = ensureRefBoardState(state.refBoard);
    let board = state.refBoard.boards.find((b) => b.name.toLowerCase() === col.name.toLowerCase());
    if (board) {
      state.refBoard.activeBoardId = board.id;
    } else {
      const created = createBoard(state.refBoard, col.name);
      state.refBoard = created.state;
      board = created.board;
    }
    const res = importCollectionToBoard(board, pins);
    board.view = fitViewToItems(board);
    state.subTabs.vida = 'referencias';
    saveState();
    toast(res.added ? `${res.added} referência(s) aberta(s) no PureRef!` : 'Coleção já está no quadro.', 'emerald');
    render();
  }
};
