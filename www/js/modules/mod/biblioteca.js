/**
 * Vida › Biblioteca: livros, filmes, séries e jogos em uma página. Contrato em docs/MODULOS.md.
 * Os itens continuam em state.vida.mediaItems (também lidos pela tela inicial, pelo sino);
 * citações, empréstimos, metas e favoritos ficam em state.mods.biblioteca.
 */
import { state, saveState } from '../../state.js';
import { compressImageFileToDataUrl, esc, fmtShortDate, plural, safeHref, safeImageUrl, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { closeModal, isModalOpen, openModal } from '../../ui.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { modData, modView } from '../../services/registry.js';
import { countdownLabel, daysBetween } from '../../services/lifeModel.js';
import {
  fetchAniListUserMedia,
  fetchGoodreadsUserMedia,
  fetchLetterboxdUserMedia,
  fetchMalUserMedia,
  fetchSteamUserMedia,
  fetchTraktUserMedia,
  hasConfiguredTracker,
  parseTrackerCsv,
  pushMediaProgressToTracker,
  searchMediaCatalogOnline,
  shouldAutoSyncTrackers,
  syncAllTrackers
} from '../../services/trackers.js';
import {
  STATUS, TYPES, UNIT_IDS, defaultUnit, forecast, inProgress, isOneShot, loanAgenda, mergeImport, percent, pickQuote,
  progressText, readingToday, setProgress, setStatus, splitLoans, statusLabel, stepLabel, stepOf, unitName, yearCount
} from '../../services/models/biblioteca.js';
import { addBtn, adds, byId, field, input, num, openForm, suggest, val } from '../formKit.js';
import { renderVidaHeader } from '../vidaShell.js';

const DEFAULTS = { quotes: [], loans: [], goals: {}, favs: [], pagesPerDay: 0, readDone: '' };
const TYPE_ICO = { Livro: 'book', Mangá: 'book', Filme: 'play', Série: 'layers', Anime: 'star', Jogo: 'target' };
const ONLOAN = ['Livro', 'Mangá', 'Jogo'];
const NOW_MAX = 4;
const PAGE = 24;
const FAV_MAX = 4;
/** Até aqui a estante cabe numa olhada: filtro só atrapalha. */
const FILTER_FROM = 6;

/** Só da tela (não vale salvar): quantos itens da estante estão à mostra, citação escolhida, último tipo buscado. */
const view = { shown: PAGE, quote: 0, searchType: 'Livro', autoSyncRunning: false };
const SOURCE_LABELS = { anilist: 'AniList', mal: 'MyAnimeList', letterboxd: 'Letterboxd', goodreads: 'Goodreads', trakt: 'Trakt.tv', steam: 'Steam' };

const items = () => state.vida.mediaItems || [];
const editItems = () => { if (!Array.isArray(state.vida.mediaItems)) state.vida.mediaItems = []; return state.vida.mediaItems; };
const read = () => modView('biblioteca', DEFAULTS);
const edit = () => modData('biblioteca', DEFAULTS);
const itemOf = (el) => items().find((x) => x.id === el.dataset.id);
const save = (render) => { saveState(); render(); };

/* ==================== PEÇAS ==================== */
/* Capas que não carregaram (sem internet, link morto). O morph.js tira o style="display:none" que o
   onerror põe, e a imagem quebrada voltava no render seguinte: quem falhou sai do template. */
const failedCovers = new Set();
function coverFailed(img) {
  failedCovers.add(img.getAttribute('src'));
  img.style.display = 'none';
}
if (typeof window !== 'undefined') window.hollowCoverFailed = coverFailed;

function cover(item, cls) {
  const src = safeImageUrl(item.coverUrl);
  return `
    <span class="bib-cover ${cls}">
      <span class="bib-cover-ph" aria-hidden="true">${icon(TYPE_ICO[item.type] || 'book', 18)}</span>
      ${src && !failedCovers.has(src) ? `<img src="${esc(src)}" alt="" loading="lazy" onerror="window.hollowCoverFailed?.(this)">` : ''}
    </span>`;
}

function endText(item) {
  const end = forecast(item, todayISO(), item.unit === 'pág' ? read().pagesPerDay : 0);
  return end ? `Termina perto de ${fmtShortDate(end)}` : '';
}

function nowRow(item) {
  return `
    <article class="card bib-now">
      <button type="button" class="bib-now-main" data-action="bib-open" data-id="${esc(item.id)}">
        ${cover(item, 'is-md')}
        <span class="bib-now-text">
          <span class="small bold trunc-1">${esc(item.title)}</span>
          <span class="tiny muted">${esc(progressText(item))}</span>
          ${endText(item) ? `<span class="tiny muted">${endText(item)}</span>` : ''}
        </span>
      </button>
      <div class="bib-now-foot">
        ${Number(item.total) > 0 && !isOneShot(item) ? `<div class="prog flex-1"><i style="width:${percent(item)}%"></i></div>` : '<span class="flex-1"></span>'}
        <button type="button" class="btn btn-sm" data-action="bib-step" data-id="${esc(item.id)}" aria-label="${esc(`${stepLabel(item)}: ${item.title}`)}">${esc(stepLabel(item))}</button>
      </div>
    </article>`;
}

function poster(item) {
  const pct = percent(item);
  return `
    <button type="button" class="bib-poster" data-action="bib-open" data-id="${esc(item.id)}">
      <span class="bib-poster-box">
        ${cover(item, 'is-lg')}
        ${item.tracked && item.status !== 'Concluído' ? `<span class="bib-flag is-left" title="Na tela inicial">${icon('bell', 11)}</span>` : ''}
        ${Number(item.rating) ? `<span class="bib-flag">★ ${Number(item.rating)}</span>` : ''}
        ${pct && pct < 100 ? `<span class="shelf-prog"><i style="width:${pct}%"></i></span>` : ''}
      </span>
      <span class="bib-poster-title">${esc(item.title)}</span>
      <span class="tiny muted trunc-1">${esc(item.status === 'Consumindo' ? progressText(item) : statusLabel(item.status))}</span>
    </button>`;
}

const chip = (kind, value, label, n, on) => `
  <button type="button" class="notes-tag-pill bib-chip ${on ? 'active' : ''}" data-action="bib-filter" data-kind="${kind}" data-value="${esc(value)}" aria-pressed="${on}">${esc(label)}${n == null ? '' : ` <span class="dim">${n}</span>`}</button>`;

const block = (title, sum, body) => `
  <details class="vida-details bib-block">
    <summary><span class="label mb-0">${title}</span><span class="tiny muted">${esc(sum)}</span></summary>
    <div class="col mt-2" style="gap:8px">${body}</div>
  </details>`;

/* ==================== PÁGINA ==================== */
function renderShelf(all) {
  const typeN = (t) => all.filter((i) => i.type === t).length;
  const types = TYPES.filter(typeN);
  const type = all.length > FILTER_FROM && types.includes(state.ui.shelfTypeFilter) ? state.ui.shelfTypeFilter : 'Todos';
  const ofType = all.filter((i) => type === 'Todos' || i.type === type);
  const statusN = (s) => ofType.filter((i) => i.status === s).length;
  const states = STATUS.filter((s) => statusN(s.id));
  const status = all.length > FILTER_FROM && states.some((s) => s.id === state.ui.shelfStatusFilter) ? state.ui.shelfStatusFilter : 'Todos';
  const list = ofType.filter((i) => status === 'Todos' || i.status === status);
  return `
    <div class="label mt-3">Estante</div>
    ${types.length > 1 && all.length > FILTER_FROM ? `<div class="notes-tags-strip mb-2" role="group" aria-label="Tipo">
      ${chip('type', 'Todos', 'Tudo', all.length, type === 'Todos')}${types.map((t) => chip('type', t, t, typeN(t), type === t)).join('')}
    </div>` : ''}
    ${states.length > 1 && all.length > FILTER_FROM ? `<div class="notes-tags-strip mb-3" role="group" aria-label="Estado">
      ${chip('status', 'Todos', 'Qualquer estado', null, status === 'Todos')}${states.map((s) => chip('status', s.id, s.label, statusN(s.id), status === s.id)).join('')}
    </div>` : ''}
    <div class="bib-grid">${list.slice(0, view.shown).map(poster).join('')}</div>
    ${list.length > view.shown ? `<button type="button" class="btn btn-ghost bib-wide mt-3" data-action="bib-more">Mostrar mais (${list.length - view.shown})</button>` : ''}`;
}

function renderGoals(all, data) {
  const year = todayISO().slice(0, 4);
  const goal = data.goals?.[year] || {};
  const count = yearCount(all, year);
  const line = (type, name) => {
    const target = Number(goal[type]) || 0;
    return `
      <div>
        <div class="between"><span class="small">${name}</span><span class="tiny mono muted">${target ? `${count[type]} de ${target}` : count[type]}</span></div>
        ${target ? `<div class="prog"><i style="width:${Math.min(100, Math.round((count[type] / target) * 100))}%"></i></div>` : ''}
      </div>`;
  };
  if (!goal.Livro && !goal.Filme && !data.pagesPerDay) return '';
  const part = (type, one, many) => (goal[type] ? `${count[type]} de ${goal[type]} ${many}` : count[type] ? plural(count[type], one, many) : '');
  const sum = part('Livro', 'livro', 'livros') || part('Filme', 'filme', 'filmes') || 'Em aberto';
  return block('Meta do ano', sum, `
    ${line('Livro', `Livros em ${year}`)}${line('Filme', `Filmes em ${year}`)}
    ${data.pagesPerDay ? `<div class="between"><span class="small">Ler por dia</span><span class="tiny mono muted">${plural(data.pagesPerDay, 'página', 'páginas')}</span></div>` : ''}
    ${count.undated ? `<span class="tiny muted">${count.undated === 1 ? '1 terminado sem data não conta' : `${count.undated} terminados sem data não contam`}. A data fica dentro do item.</span>` : ''}
    <button type="button" class="btn btn-sm btn-ghost bib-wide" data-action="bib-goal">Mudar metas</button>`);
}

function renderQuotes(data) {
  if (!data.quotes.length) return '';
  const q = pickQuote(data.quotes, todayISO(), view.quote);
  const from = (x) => esc([x.book, x.page ? `p. ${x.page}` : ''].filter(Boolean).join(' · '));
  return block('Citações', String(data.quotes.length), `
    ${q ? `
      <blockquote class="card bib-quote">
        <p>${esc(q.text)}</p>
        ${from(q) ? `<footer class="tiny muted">${from(q)}</footer>` : ''}
      </blockquote>` : ''}
    <div class="row" style="gap:8px">
      ${addBtn('bib-quote', 'Citação')}
      ${data.quotes.length > 1 ? '<button type="button" class="btn btn-sm btn-ghost" data-action="bib-quote-next">Outra ao acaso</button>' : ''}
    </div>
    ${data.quotes.length ? `<div class="list-stack">
      ${data.quotes.map((x) => `
        <button type="button" class="diet-pick-row" data-action="bib-quote" data-id="${esc(x.id)}">
          <span class="flex-1" style="min-width:0"><span class="small trunc-1" style="display:block">${esc(x.text)}</span>${from(x) ? `<span class="tiny muted trunc-1" style="display:block">${from(x)}</span>` : ''}</span>
        </button>`).join('')}
    </div>` : ''}`);
}

function renderLoans(data) {
  if (!data.loans.length) return '';
  const today = todayISO();
  const { open, back } = splitLoans(data.loans);
  const late = open.filter((l) => l.due && l.due < today).length;
  const row = (l) => {
    const left = l.due ? daysBetween(today, l.due) : null;
    const when = l.returned ? `voltou ${fmtShortDate(l.returned)}` : left == null ? `desde ${fmtShortDate(l.date)}` : `até ${fmtShortDate(l.due)}, ${countdownLabel(left)}`;
    return `
      <div class="card bib-loan">
        <button type="button" class="diet-row-main" data-action="bib-loan" data-id="${esc(l.id)}">
          <span class="small bold bib-wrap">${esc(l.title)}</span>
          <span class="tiny ${!l.returned && left != null && left < 0 ? 'amber' : 'muted'}">${l.dir === 'in' ? 'De' : 'Com'} ${esc(l.who)} · ${when}</span>
        </button>
        <button type="button" class="bib-check" data-action="bib-loan-back" data-id="${esc(l.id)}" aria-pressed="${!!l.returned}" aria-label="Devolvido: ${esc(l.title)}"><span class="chk ${l.returned ? 'on' : ''}" aria-hidden="true">${l.returned ? '✓' : ''}</span></button>
      </div>`;
  };
  const sum = late ? `${late} para devolver` : open.length ? `${open.length} em aberto` : 'Nenhum';
  return block('Emprestados', sum, `
    ${open.map(row).join('')}
    <div>${addBtn('bib-loan', 'Empréstimo')}</div>
    ${back.length ? `<details class="vida-details"><summary><span class="tiny muted">Já devolvidos</span><span class="tiny muted">${back.length}</span></summary><div class="col" style="gap:8px">${back.map(row).join('')}</div></details>` : ''}`);
}

function renderFavs(all, data) {
  const favs = data.favs.map((id) => all.find((i) => i.id === id)).filter(Boolean);
  if (!favs.length) return '';
  return block('Favoritos', `${favs.length} de ${FAV_MAX}`,
    `<div class="bib-favs">${favs.map((i) => `<button type="button" class="bib-fav" data-action="bib-open" data-id="${esc(i.id)}" aria-label="${esc(i.title)}">${cover(i, 'is-lg')}<span class="tiny trunc-1">${esc(i.title)}</span></button>`).join('')}</div>`);
}

function renderReading(all, data) {
  const r = readingToday(all, data, todayISO());
  if (!r) return '';
  return `
    <div class="card bib-loan mb-2">
      <div class="col flex-1" style="gap:6px;min-width:0">
        <div class="between"><span class="small bold">Leitura de hoje</span><span class="tiny mono muted">${r.pages} de ${r.goal} páginas</span></div>
        <div class="prog"><i style="width:${Math.min(100, Math.round(r.part * 100))}%"></i></div>
      </div>
      <button type="button" class="bib-check" data-action="bib-read-done" aria-pressed="${r.done}" aria-label="Leitura de hoje feita"><span class="chk ${r.done ? 'on' : ''}" aria-hidden="true">${r.done ? '✓' : ''}</span></button>
    </div>`;
}

function renderSyncBanner() {
  const cfg = state.vida.trackerConfig || {};
  const secrets = state.trackerSecrets || {};
  if (!hasConfiguredTracker(cfg, secrets)) return '';
  const active = [
    cfg.anilistUser && 'AniList',
    cfg.malUser && 'MAL',
    cfg.letterboxdUser && 'Letterboxd',
    cfg.goodreadsFeed && 'Goodreads',
    cfg.traktUser && secrets.traktClientId && 'Trakt',
    cfg.steamId && secrets.steamApiKey && 'Steam'
  ].filter(Boolean);
  const lastMs = Date.parse(cfg.lastSyncAt || '');
  const when = Number.isFinite(lastMs)
    ? (Date.now() - lastMs < 60_000 ? 'agora' : `há ${Math.max(1, Math.round((Date.now() - lastMs) / 60_000))} min`)
    : 'pronto para sincronizar';
  return `
    <div class="between mb-2" style="gap:8px;flex-wrap:wrap;padding:6px 10px;border-radius:var(--radius-md);background:var(--surface-2);border:1px solid var(--border-subtle)">
      <span class="tiny muted" style="min-width:0">${esc(active.join(', '))} · ${esc(when)}</span>
      <button type="button" class="btn btn-xs btn-ghost" data-action="bib-sync-all">${icon('refresh', 12)} Sincronizar</button>
    </div>`;
}

function maybeAutoSync(render) {
  if (view.autoSyncRunning) return;
  const cfg = state.vida.trackerConfig || {};
  const secrets = state.trackerSecrets || {};
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const webdriver = typeof navigator !== 'undefined' && !!navigator.webdriver;
  if (!shouldAutoSyncTrackers(cfg, secrets, Date.now(), { online, webdriver })) return;
  view.autoSyncRunning = true;
  syncAllTrackers(cfg, secrets).then((res) => {
    const merged = mergeImport(items(), res.items);
    state.vida.mediaItems = merged.items;
    state.vida.trackerConfig = { ...cfg, lastSyncAt: res.syncedAt };
    saveState();
    if (merged.added > 0 || merged.updated > 0) render();
  }).catch(() => {}).finally(() => { view.autoSyncRunning = false; });
}

function maybePushTracker(item) {
  if (!item || (item.source !== 'anilist' && item.source !== 'mal')) return;
  if (typeof navigator !== 'undefined' && (navigator.onLine === false || navigator.webdriver)) return;
  const secrets = state.trackerSecrets || {};
  pushMediaProgressToTracker(item, secrets).then((res) => {
    if (res.skipped) return;
    if (res.ok) {
      item.syncedAt = new Date().toISOString();
      saveState();
    } else if (res.status === 401 || res.status === 403) {
      toast(`Token do ${SOURCE_LABELS[item.source] || item.source} expirado. Atualize em Contas.`, 'amber');
    }
  });
}

function renderPage() {
  const all = items();
  const data = read();
  const now = inProgress(all);
  const goal = data.goals?.[todayISO().slice(0, 4)] || {};
  const hasGoal = !!(goal.Livro || goal.Filme || data.pagesPerDay);
  const actions = `<button type="button" class="btn btn-icon" data-action="bib-import" aria-label="Contas e sincronização" title="Contas e sincronização">${icon('refresh', 15)}</button>${addBtn('bib-add', 'Adicionar')}`;
  return `
    <section class="panel">
      ${renderVidaHeader('biblioteca', { pencil: false, actions })}
      ${renderSyncBanner()}
      ${renderReading(all, data)}
      ${now.length ? `
        <div class="label">Agora</div>
        <div class="col" style="gap:8px">${now.slice(0, NOW_MAX).map(nowRow).join('')}</div>
        ${now.length > NOW_MAX ? `<details class="vida-details mt-2"><summary><span class="tiny muted">Mais em andamento</span><span class="tiny muted">${now.length - NOW_MAX}</span></summary><div class="col" style="gap:8px">${now.slice(NOW_MAX).map(nowRow).join('')}</div></details>` : ''}` : ''}
      ${all.length ? renderShelf(all) : '<div class="empty-state-box"><div class="empty-state-title">Estante vazia</div><button type="button" class="btn btn-sm btn-primary mt-2" data-action="bib-add">+ Adicionar</button></div>'}
      <div class="mt-3">${renderGoals(all, data)}${renderQuotes(data)}${renderLoans(data)}${renderFavs(all, data)}</div>
      ${adds([
    ...(hasGoal ? [] : [{ label: 'Meta de leitura', action: 'bib-goal' }]),
    ...(data.quotes.length ? [] : [{ label: 'Citação', action: 'bib-quote' }]),
    ...(data.loans.length ? [] : [{ label: 'Empréstimo', action: 'bib-loan' }])
  ])}
    </section>`;
}

/* ==================== ITEM ABERTO ==================== */
function openItem(item, render) {
  const favs = read().favs;
  const href = safeHref(item.url);
  const toggle = (action, on, ico, label) => `<button type="button" class="btn btn-sm ${on ? 'btn-cyan' : 'btn-ghost'} flex-1" data-action="${action}" data-id="${esc(item.id)}" aria-pressed="${on}">${icon(ico, 13)} ${label}</button>`;
  const step = stepOf(item);
  const lent = read().loans.find((l) => !l.returned && l.title === item.title);
  openModal(item.title, `
    <div class="col" style="gap:14px">
      <div class="row" style="gap:12px;align-items:center">
        ${cover(item, 'is-md')}
        <div class="col flex-1" style="gap:4px;min-width:0">
          <span class="tiny mono primary">${esc(item.type)}${SOURCE_LABELS[item.source] ? ` · ${SOURCE_LABELS[item.source]}` : ''}${((item.source === 'anilist' && state.trackerSecrets?.anilistToken) || (item.source === 'mal' && state.trackerSecrets?.malToken)) ? ' · Sync bidirecional' : ''}</span>
          <span class="small bold">${esc(progressText(item))}</span>
          ${endText(item) ? `<span class="tiny muted">${endText(item)}</span>` : ''}
          ${item.notes && !item.notes.startsWith('Use o botão') ? `<span class="tiny muted">${esc(item.notes)}</span>` : ''}
          ${lent ? `<button type="button" class="tiny primary bib-lent" data-action="bib-loan" data-id="${esc(lent.id)}">${lent.dir === 'in' ? 'De' : 'Com'} ${esc(lent.who)} desde ${fmtShortDate(lent.date)}</button>` : ''}
        </div>
      </div>
      <div class="bib-states" role="group" aria-label="Estado">
        ${STATUS.map((s) => `<button type="button" class="notes-tag-pill bib-chip ${item.status === s.id ? 'active' : ''}" data-action="bib-status" data-id="${esc(item.id)}" data-status="${s.id}" aria-pressed="${item.status === s.id}">${s.label}</button>`).join('')}
      </div>
      ${isOneShot(item) ? '' : `
        <div class="between" style="gap:8px">
          <label class="small" for="bib-page">${esc(unitName(item.unit).replace(/^./, (c) => c.toUpperCase()))}${Number(item.total) ? ` <span class="muted">de ${Number(item.total)}</span>` : ''}</label>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-sm btn-ghost" data-action="bib-step" data-id="${esc(item.id)}" data-delta="-${step}" aria-label="Voltar ${step}">−${step}</button>
            <input class="input bib-num" id="bib-page" type="number" min="0" inputmode="numeric" value="${Number(item.progress) || 0}" data-action="bib-page" data-id="${esc(item.id)}">
            <button type="button" class="btn btn-sm" data-action="bib-step" data-id="${esc(item.id)}" data-delta="${step}" aria-label="Avançar ${step}">+${step}</button>
          </div>
        </div>`}
      ${item.status === 'Concluído' ? `
        <div class="between" style="gap:8px"><label class="small" for="bib-end">Terminou em</label><input class="input bib-date" id="bib-end" type="date" max="${todayISO()}" value="${esc(item.finishedAt || '')}" data-action="bib-end" data-id="${esc(item.id)}"></div>` : ''}
      <div class="between" style="gap:8px">
        <label class="small" for="bib-rate">Nota</label>
        <select class="select bib-num" id="bib-rate" data-action="bib-rate" data-id="${esc(item.id)}"><option value="0">Sem</option>${Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => `<option value="${n}" ${Math.round(Number(item.rating)) === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </div>
      <div class="row" style="gap:8px">
        ${toggle('bib-track', !!item.tracked, 'bell', 'Tela inicial')}
        ${toggle('bib-fav', favs.includes(item.id), 'star', 'Favorito')}
      </div>
    </div>`, `
    ${href ? `<a class="btn btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Link</a>` : ''}
    ${item.type === 'Livro' || item.type === 'Mangá' ? `<button type="button" class="btn btn-ghost" data-action="bib-quote" data-book="${esc(item.title)}" data-page="${item.unit === 'pág' ? Number(item.progress) || '' : ''}">Citar</button>` : ''}
    ${ONLOAN.includes(item.type) && !lent ? `<button type="button" class="btn btn-ghost" data-action="bib-loan" data-title="${esc(item.title)}">Emprestar</button>` : ''}
    <button type="button" class="btn btn-ghost" data-action="bib-edit" data-id="${esc(item.id)}">Editar</button>`, { noAutoFocus: true });
}

/** Depois de mexer no item: grava, redesenha a página e o item, se ele estiver aberto. */
function touched(item, render) {
  save(render);
  maybePushTracker(item);
  if (isModalOpen() && byId('modal-title')?.textContent === item.title) openItem(item, render);
}

function advance(item, delta, render) {
  const before = structuredClone({ progress: item.progress, status: item.status, finishedAt: item.finishedAt || '', days: item.days || {} });
  const today = todayISO();
  let finished;
  if (isOneShot(item)) {
    finished = delta > 0 && item.status !== 'Concluído';
    if (finished) setStatus(item, 'Concluído', today);
  } else finished = setProgress(item, Math.max(0, (Number(item.progress) || 0) + delta), today);
  haptic(finished ? 'success' : 'light');
  playSfx(finished ? 'complete' : 'pop');
  touched(item, render);
  if (finished) toastUndo(`"${item.title}" terminado`, () => { Object.assign(item, before); touched(item, render); }, 'emerald');
}

function toggleTrack(item, render) {
  item.tracked = !item.tracked;
  haptic('light');
  playSfx('click');
  touched(item, render);
  toast(item.tracked ? 'Aparece nas tarefas da tela inicial' : 'Saiu da tela inicial', item.tracked ? 'emerald' : '');
}

/* ==================== FORMULÁRIOS ==================== */
const options = (list, current) => list.map(([v, label]) => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(label)}</option>`).join('');
const pick = (id, list, current) => `<select class="select" id="${id}">${options(list, current)}</select>`;
const titles = (type) => `<datalist id="bib-titles">${items().filter((i) => !type || i.type === 'Livro' || i.type === 'Mangá').slice(0, 200).map((i) => `<option value="${esc(i.title)}"></option>`).join('')}</datalist>`;

function openItemForm(item, render, start = {}) {
  let photo = item?.coverUrl || '';
  const type = item?.type || start.type || view.searchType;
  const unit = item?.unit || defaultUnit(type);
  const units = [...new Set([...UNIT_IDS, unit])].map((u) => [u, unitName(u)]);
  openForm({
    title: item ? 'Editar item' : 'Adicionar à mão',
    body: `
      ${field('Título', input('bib-t', item?.title || start.title, 'maxlength="160"'))}
      <div class="bib-cols">
        ${field('Tipo', pick('bib-ty', TYPES.map((t) => [t, t]), type))}
        ${item ? '' : field('Estado', pick('bib-st', STATUS.map((s) => [s.id, s.label]), 'Consumindo'))}
      </div>
      <div class="bib-cols">
        ${field('Medida', pick('bib-u', units, unit))}
        ${field('Total (opcional)', input('bib-tot', Number(item?.total) || '', 'type="number" min="0" inputmode="numeric"'))}
      </div>
      <div class="field mb-0"><span class="label">Capa (opcional)</span>
        <div class="row" style="gap:10px"><span id="bib-photo"></span>
          <label class="btn btn-sm btn-ghost" style="cursor:pointer">${icon('image', 13)} Escolher foto<input type="file" accept="image/*" class="hidden" id="bib-file"></label>
          <button type="button" class="btn btn-sm btn-ghost" id="bib-photo-del">Tirar</button></div>
      </div>`,
    list: editItems(), item, make: { progress: 0, rating: 0, url: '', source: 'manual', notes: '' }, render,
    read: () => {
      if (!val('bib-t')) return 'Informe o título.';
      const data = { title: val('bib-t'), type: byId('bib-ty').value, unit: byId('bib-u').value, total: num('bib-tot'), coverUrl: photo };
      if (item) return data;
      const status = byId('bib-st').value;
      return { ...data, status, ...(status === 'Concluído' ? { progress: data.total, finishedAt: todayISO() } : {}) };
    }
  });
  const show = () => {
    byId('bib-photo').innerHTML = safeImageUrl(photo) ? cover({ type, coverUrl: photo }, 'is-sm') : '';
    byId('bib-photo-del').style.display = photo ? '' : 'none';
  };
  show();
  byId('bib-photo-del').onclick = () => { photo = ''; show(); };
  byId('bib-file').onchange = (e) => compressImageFileToDataUrl(e.target.files?.[0], 900, 0.82, { aspect: '3:4', previewMode: 'cover', title: 'Ajustar capa' })
    .then((url) => { photo = url; if (byId('bib-photo')) show(); })
    .catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
  byId('bib-ty').onchange = () => { if (!item) byId('bib-u').value = defaultUnit(byId('bib-ty').value); };
}

function openQuoteForm(item, render, start = {}) {
  openForm({
    title: item ? 'Editar citação' : 'Nova citação',
    body: `
      ${field('Trecho', `<textarea class="textarea" id="bib-qt" rows="4">${esc(item?.text || '')}</textarea>`)}
      ${field('Livro (opcional)', input('bib-qb', item?.book ?? start.book, 'list="bib-titles" autocomplete="off"') + titles('livro'))}
      ${field('Página (opcional)', input('bib-qp', item?.page ?? start.page, 'inputmode="numeric" maxlength="8"'), true)}`,
    list: edit().quotes, item, make: {}, render,
    read: () => (val('bib-qt') ? { text: val('bib-qt'), title: val('bib-qt').slice(0, 40), book: val('bib-qb'), page: val('bib-qp') } : 'Escreva o trecho.')
  });
}

function openLoanForm(item, render, title = '') {
  // Quem já está em Relações ou já pegou algo não precisa ser digitado de novo.
  const friends = [...new Set([...read().loans.map((l) => l.who), ...(state.vida.people || []).map((p) => p.name)])].filter((x) => x && x !== 'alguém').slice(0, 6);
  openForm({
    title: item ? 'Editar empréstimo' : 'Novo empréstimo',
    body: `
      ${field('Empréstimo', pick('bib-ld', [['out', 'Emprestei para alguém'], ['in', 'Peguei emprestado']], item?.dir || 'out'))}
      ${field('O quê', input('bib-lt', item?.title ?? title, 'list="bib-titles" autocomplete="off" maxlength="120"') + titles())}
      ${field('Pessoa', input('bib-lw', item?.who, 'maxlength="60"') + (item || !friends.length ? '' : suggest('bib-lw', friends)))}
      <div class="bib-cols">
        ${field('Desde', input('bib-ls', item?.date || todayISO(), 'type="date"'), true)}
        ${field('Devolver até (opcional)', input('bib-le', item?.due, 'type="date"'), true)}
      </div>`,
    list: edit().loans, item, make: { returned: '' }, render,
    read: () => {
      if (!val('bib-lt')) return 'Diga o que foi emprestado.';
      return { dir: byId('bib-ld').value, title: val('bib-lt'), who: val('bib-lw') || 'alguém', date: val('bib-ls') || todayISO(), due: val('bib-le') };
    }
  });
}

function openGoalForm(render) {
  const year = todayISO().slice(0, 4);
  const data = read();
  const goal = data.goals?.[year] || {};
  const n = (id, value) => input(id, value || '', 'type="number" min="0" inputmode="numeric" placeholder="Sem meta"');
  openModal('Metas', `
    <div class="bib-cols">${field(`Livros em ${year}`, n('bib-gl', goal.Livro))}${field(`Filmes em ${year}`, n('bib-gf', goal.Filme))}</div>
    ${field('Ler por dia, em páginas (vai para a tela inicial)', n('bib-gp', data.pagesPerDay) + suggest('bib-gp', ['5', '10', '20', '30']), true)}`,
  '<button type="button" class="btn btn-primary" id="bib-gsave">Salvar</button>', { noAutoFocus: true });
  byId('bib-gsave').onclick = () => {
    const d = edit();
    d.goals[year] = { Livro: Math.round(num('bib-gl')), Filme: Math.round(num('bib-gf')) };
    d.pagesPerDay = Math.round(num('bib-gp'));
    haptic('success');
    closeModal();
    save(render);
  };
}

/* ==================== BUSCA (capas) ==================== */
function openSearch(render) {
  openModal('Adicionar', `
    <div class="col">
      <div class="bib-search">
        <select class="select" id="bib-sty" aria-label="Tipo">${options(TYPES.map((t) => [t, t]), view.searchType)}</select>
        <input class="input" id="bib-sq" placeholder="Título" aria-label="Título" autocomplete="off" enterkeyhint="search" data-enter-action="bib-search">
        <button type="button" class="btn btn-primary" data-action="bib-search" aria-label="Buscar">${icon('search', 15)}</button>
      </div>
      <div id="bib-out" class="col" aria-live="polite"></div>
    </div>`, `
    <button type="button" class="btn btn-ghost" id="bib-manual">Adicionar à mão</button>`);
  byId('bib-manual').onclick = () => openItemForm(null, render, { title: val('bib-sq'), type: byId('bib-sty').value });
}

let searchRun = 0;
async function runSearch(render) {
  const type = byId('bib-sty')?.value;
  const q = val('bib-sq');
  if (!type || !q) return;
  view.searchType = type;
  const run = ++searchRun;
  const out = byId('bib-out');
  const mine = items().filter((i) => i.title.toLowerCase().includes(q.toLowerCase())).slice(0, 5);
  const local = mine.length ? `
    <div class="label mb-0">Já na estante</div>
    ${mine.map((i) => `<button type="button" class="diet-pick-row" data-action="bib-open" data-id="${esc(i.id)}"><span class="small flex-1 trunc-1">${esc(i.title)}</span><span class="tiny muted">${esc(statusLabel(i.status))}</span></button>`).join('')}` : '';
  out.innerHTML = `${local}<p class="tiny muted">Buscando…</p>`;
  let found = [];
  let note = 'Nada encontrado. Tente outro nome ou adicione à mão.';
  try {
    found = await searchMediaCatalogOnline(type, q);
  } catch {
    note = navigator.onLine === false ? 'Sem internet. Dá para adicionar à mão.' : 'A busca não respondeu. Dá para adicionar à mão.';
  }
  if (run !== searchRun || !out.isConnected) return;
  const verbs = [['Consumindo', 'Em andamento'], ['Na fila', 'Na fila'], ['hoje', 'Terminei hoje'], ['Concluído', 'Já terminei antes']];
  out.innerHTML = local + (found.map((r, i) => `
    <div class="card row" style="gap:10px;align-items:flex-start">
      ${cover(r, 'is-md')}
      <div class="col flex-1" style="gap:6px;min-width:0">
        <strong class="small">${esc(r.title)}</strong>
        ${Number(r.total) > 1 ? `<span class="tiny muted">${plural(r.total, unitName(r.unit, 1), unitName(r.unit))}</span>` : ''}
        <div class="row-wrap" style="gap:6px">${verbs.map(([s, label], n) => `<button type="button" class="btn btn-sm ${n ? 'btn-ghost' : 'btn-primary'}" data-hit="${i}" data-st="${s}">${label}</button>`).join('')}</div>
      </div>
    </div>`).join('') || `<p class="tiny amber">${note}</p>`);
  out.querySelectorAll('[data-hit]').forEach((btn) => {
    btn.onclick = () => {
      const r = found[Number(btn.dataset.hit)];
      const done = btn.dataset.st === 'hoje' || btn.dataset.st === 'Concluído';
      editItems().unshift({
        id: uid('mi'), type: r.type, title: r.title, status: done ? 'Concluído' : btn.dataset.st, progress: done ? r.total : 0, total: r.total, unit: r.unit,
        rating: 0, coverUrl: r.coverUrl, url: r.url, source: r.source, notes: '', finishedAt: btn.dataset.st === 'hoje' ? todayISO() : ''
      });
      haptic('success');
      save(render);
      btn.parentElement.innerHTML = '<span class="tiny primary">Na estante</span>';
    };
  });
}

/* ==================== CONTAS & SINCRONIZAÇÃO ==================== */
function openImport(render) {
  const cfg = state.vida.trackerConfig || {};
  const sec = state.trackerSecrets || {};
  const links = (state.vida.shelfLinks || []).filter((l) => safeHref(l.url));
  const configured = hasConfiguredTracker(cfg, sec);
  const account = (source, id, label, user, extra = '') => `
    <div class="field"><label class="label" for="${id}">${label}</label>
      <div class="row" style="gap:6px;flex-wrap:wrap"><input class="input flex-1" style="min-width:140px" id="${id}" value="${esc(user || '')}" placeholder="Nome de usuário" autocomplete="off">
      <button type="button" class="btn btn-sm btn-primary" data-action="bib-sync" data-source="${source}">Sincronizar</button></div>${extra}</div>`;
  openModal('Contas e sincronização', `
    ${configured ? `<div class="between mb-2" style="gap:8px;flex-wrap:wrap">
      <button type="button" class="btn btn-sm btn-primary" data-action="bib-sync-all">${icon('refresh', 13)} Sincronizar todas agora</button>
      <button type="button" class="btn btn-xs ${cfg.autoSync !== false ? 'btn-cyan' : 'btn-ghost'}" data-action="bib-autosync-toggle" aria-pressed="${cfg.autoSync !== false}">${cfg.autoSync !== false ? 'Auto: ligado' : 'Auto: desligado'}</button>
    </div>` : ''}
    ${account('mal', 'bib-mal', 'MyAnimeList (lista completa)', cfg.malUser, `
      <details class="tiny muted mt-1"><summary>Token OAuth2 (opcional · bidirecional)</summary>
        <input class="input mt-1" id="bib-mal-tok" type="password" value="${esc(sec.malToken || '')}" placeholder="Bearer token da API v2 do MAL" autocomplete="off">
      </details>`)}
    ${account('anilist', 'bib-anilist', 'AniList (animes e mangás)', cfg.anilistUser, `
      <details class="tiny muted mt-1"><summary>Access token (opcional · bidirecional)</summary>
        <input class="input mt-1" id="bib-al-tok" type="password" value="${esc(sec.anilistToken || '')}" placeholder="Access token do AniList" autocomplete="off">
      </details>`)}
    ${account('letterboxd', 'bib-lb', 'Letterboxd (RSS automático)', cfg.letterboxdUser)}
    ${account('goodreads', 'bib-gr', 'Goodreads (ID numérico ou URL RSS)', cfg.goodreadsFeed)}
    <div class="field"><label class="label" for="bib-trakt">Trakt.tv (API v2)</label>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <input class="input flex-1" style="min-width:120px" id="bib-trakt" value="${esc(cfg.traktUser || '')}" placeholder="Usuário" autocomplete="off">
        <button type="button" class="btn btn-sm btn-primary" data-action="bib-sync" data-source="trakt">Sincronizar</button>
      </div>
      <input class="input mt-1" id="bib-trakt-id" type="password" value="${esc(sec.traktClientId || '')}" placeholder="Client ID do app Trakt" autocomplete="off">
    </div>
    <div class="field"><label class="label" for="bib-steam">Steam (Web API)</label>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <input class="input flex-1" style="min-width:120px" id="bib-steam" value="${esc(cfg.steamId || '')}" placeholder="SteamID64 (17 dígitos)" autocomplete="off">
        <button type="button" class="btn btn-sm btn-primary" data-action="bib-sync" data-source="steam">Sincronizar</button>
      </div>
      <input class="input mt-1" id="bib-steam-key" type="password" value="${esc(sec.steamApiKey || '')}" placeholder="Web API Key da Steam" autocomplete="off">
    </div>
    <div class="field"><span class="label">Letterboxd ou Goodreads (CSV)</span>
      <label class="btn btn-ghost bib-wide" style="cursor:pointer">Escolher arquivo CSV<input type="file" accept=".csv,text/csv" class="hidden" data-action="bib-csv"></label></div>
    ${links.length ? `<div class="label">Links salvos</div>
      ${links.map((l) => `<div class="between" style="gap:8px"><a class="small primary flex-1 bib-link" href="${esc(safeHref(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>
        <button type="button" class="btn btn-icon" data-action="bib-link-del" data-id="${esc(l.id)}" aria-label="Apagar ${esc(l.label)}">${icon('x', 13)}</button></div>`).join('')}` : ''}`,
  '', { noAutoFocus: true });
}

function saveTrackerFields() {
  const cfg = { ...(state.vida.trackerConfig || {}) };
  const sec = { ...(state.trackerSecrets || {}) };
  if (byId('bib-mal')) cfg.malUser = val('bib-mal');
  if (byId('bib-anilist')) cfg.anilistUser = val('bib-anilist');
  if (byId('bib-lb')) cfg.letterboxdUser = val('bib-lb');
  if (byId('bib-gr')) cfg.goodreadsFeed = val('bib-gr');
  if (byId('bib-trakt')) cfg.traktUser = val('bib-trakt');
  if (byId('bib-steam')) cfg.steamId = val('bib-steam');
  if (byId('bib-mal-tok')) sec.malToken = byId('bib-mal-tok').value.trim();
  if (byId('bib-al-tok')) sec.anilistToken = byId('bib-al-tok').value.trim();
  if (byId('bib-trakt-id')) sec.traktClientId = byId('bib-trakt-id').value.trim();
  if (byId('bib-steam-key')) sec.steamApiKey = byId('bib-steam-key').value.trim();
  state.vida.trackerConfig = cfg;
  state.trackerSecrets = sec;
  saveState();
  return { cfg, sec };
}

function receive(list, render) {
  const res = mergeImport(items(), list);
  state.vida.mediaItems = res.items;
  state.vida.trackerConfig = { ...(state.vida.trackerConfig || {}), lastSyncAt: new Date().toISOString() };
  closeModal();
  save(render);
  toast(res.added ? `${plural(res.added, 'item novo', 'itens novos')} na estante` : (res.updated ? `${plural(res.updated, 'item atualizado', 'itens atualizados')}` : 'Tudo já estava na estante'), 'emerald');
}

async function syncAccount(el, render) {
  const src = el.dataset.source;
  const { cfg, sec } = saveTrackerFields();
  el.disabled = true;
  el.textContent = 'Sincronizando…';
  try {
    let list = [];
    if (src === 'anilist') list = await fetchAniListUserMedia(cfg.anilistUser);
    else if (src === 'mal') list = await fetchMalUserMedia(cfg.malUser);
    else if (src === 'letterboxd') list = await fetchLetterboxdUserMedia(cfg.letterboxdUser);
    else if (src === 'goodreads') list = await fetchGoodreadsUserMedia(cfg.goodreadsFeed);
    else if (src === 'trakt') list = await fetchTraktUserMedia(cfg.traktUser, sec.traktClientId);
    else if (src === 'steam') list = await fetchSteamUserMedia(cfg.steamId, sec.steamApiKey);
    receive(list, render);
  } catch (err) {
    toast(navigator.onLine === false ? 'Sem internet.' : (err.message || 'Não foi possível sincronizar.'), 'amber');
    el.disabled = false;
    el.textContent = 'Sincronizar';
  }
}

async function syncAll(el, render) {
  const { cfg, sec } = saveTrackerFields();
  if (!hasConfiguredTracker(cfg, sec)) return toast('Configure ao menos uma conta primeiro.', 'amber');
  if (el) { el.disabled = true; el.textContent = 'Sincronizando…'; }
  try {
    const res = await syncAllTrackers(cfg, sec);
    const merged = mergeImport(items(), res.items);
    state.vida.mediaItems = merged.items;
    const bySrc = { ...(cfg.lastSyncBySource || {}) };
    res.results.forEach((r) => { bySrc[r.source] = { ok: r.ok, count: r.count, error: r.error, at: res.syncedAt }; });
    state.vida.trackerConfig = { ...cfg, lastSyncAt: res.syncedAt, lastSyncBySource: bySrc };
    if (isModalOpen()) closeModal();
    save(render);
    const okCount = res.results.filter((r) => r.ok).length;
    const failNames = res.results.filter((r) => !r.ok).map((r) => r.label);
    const msg = failNames.length
      ? `${okCount} ok · falha em ${failNames.join(', ')}`
      : (merged.added ? `${plural(merged.added, 'item novo', 'itens novos')}` : (merged.updated ? `${plural(merged.updated, 'item atualizado', 'itens atualizados')}` : 'Tudo atualizado'));
    toast(msg, failNames.length ? 'amber' : 'emerald');
  } catch (err) {
    toast(err.message || 'Não foi possível sincronizar.', 'amber');
    if (el) { el.disabled = false; el.textContent = 'Sincronizar'; }
  }
}

/* ==================== CONTRATO ==================== */
const withItem = (fn) => (el, render) => { const item = itemOf(el); if (item) fn(item, el, render); };
const step = withItem((item, el, render) => advance(item, Number(el.dataset.delta) || stepOf(item), render));
const open = withItem((item, _, render) => openItem(item, render));
const track = withItem((item, _, render) => toggleTrack(item, render));
const add = (_, render) => openSearch(render);

export const bibliotecaModule = {
  id: 'biblioteca',
  label: 'Biblioteca',
  ico: 'book',
  render: () => {
    const html = renderPage();
    if (typeof queueMicrotask === 'function') queueMicrotask(() => maybeAutoSync(() => {}));
    return html;
  },
  status: () => {
    const now = items().filter((i) => i.status === 'Consumindo').length;
    const today = todayISO();
    const late = read().loans.filter((l) => !l.returned && l.due && l.due < today).length;
    return { text: now ? `${now} em andamento` : items().length ? `${items().length} na estante` : 'Livros, filmes…', badge: late };
  },
  today: (iso) => {
    const r = readingToday(items(), read(), iso);
    return r ? [{ id: 'leitura', title: `Ler ${plural(r.goal, 'página', 'páginas')}`, sub: `${r.pages}/${r.goal}`, ico: 'book', done: r.done, part: r.part, open: true }] : [];
  },
  toggle: (id, iso) => { if (id === 'leitura') { const d = edit(); d.readDone = d.readDone === iso ? '' : iso; } },
  agenda: (iso, days) => loanAgenda(read().loans, iso, days),
  actions: {
    'bib-add': add,
    'bib-search': (_, render) => { runSearch(render); },
    'bib-import': (_, render) => openImport(render),
    'bib-sync': (el, render) => { syncAccount(el, render); },
    'bib-sync-all': (el, render) => { syncAll(el, render); },
    'bib-autosync-toggle': (_el, render) => {
      const cfg = saveTrackerFields().cfg;
      state.vida.trackerConfig = { ...cfg, autoSync: cfg.autoSync === false };
      saveState();
      openImport(render);
    },
    'bib-link-del': (el, render) => {
      state.vida.shelfLinks = (state.vida.shelfLinks || []).filter((l) => l.id !== el.dataset.id);
      save(render);
      openImport(render);
    },
    'bib-open': open,
    'bib-step': step,
    'bib-track': track,
    'bib-edit': withItem((item, _, render) => openItemForm(item, render)),
    'bib-status': withItem((item, el, render) => { setStatus(item, el.dataset.status, todayISO()); haptic('light'); playSfx('click'); touched(item, render); }),
    'bib-fav': withItem((item, _, render) => {
      const d = edit();
      d.favs = d.favs.filter((id) => items().some((i) => i.id === id));
      if (d.favs.includes(item.id)) d.favs = d.favs.filter((id) => id !== item.id);
      else if (d.favs.length >= FAV_MAX) return toast(`Já são ${FAV_MAX} favoritos. Tire um para trocar.`, 'amber');
      else d.favs.push(item.id);
      haptic('light');
      playSfx('click');
      touched(item, render);
    }),
    'bib-filter': (el, render) => { state.ui[el.dataset.kind === 'type' ? 'shelfTypeFilter' : 'shelfStatusFilter'] = el.dataset.value; view.shown = PAGE; render(); },
    'bib-more': (_, render) => { view.shown += PAGE; render(); },
    'bib-read-done': (_, render) => {
      const iso = todayISO();
      const r = readingToday(items(), read(), iso);
      if (r?.done && read().readDone !== iso) return toast('A meta de hoje já foi lida.', 'emerald');
      bibliotecaModule.toggle('leitura', iso);
      playSfx(read().readDone === iso ? 'check' : 'uncheck');
      haptic('light');
      save(render);
    },
    'bib-goal': (_, render) => openGoalForm(render),
    'bib-quote': (el, render) => openQuoteForm(read().quotes.find((q) => q.id === el.dataset.id), render, { book: el.dataset.book, page: el.dataset.page }),
    'bib-quote-next': (_, render) => { view.quote += 1 + Math.floor(Math.random() * Math.max(1, read().quotes.length - 1)); playSfx('click'); render(); },
    'bib-loan': (el, render) => openLoanForm(read().loans.find((l) => l.id === el.dataset.id), render, el.dataset.title),
    'bib-loan-back': (el, render) => {
      const l = edit().loans.find((x) => x.id === el.dataset.id);
      if (!l) return;
      l.returned = l.returned ? '' : todayISO();
      haptic('light');
      playSfx(l.returned ? 'check' : 'uncheck');
      save(render);
      if (l.returned) toastUndo(`"${l.title}" devolvido`, () => { l.returned = ''; save(render); });
    },
    // Nomes antigos usados pela tela inicial (sino) e pelo botão flutuante.
    'media-search-add': add,
    'media-sheet': open,
    'media-step': step,
    'media-toggle-track': track
  },
  changes: {
    'bib-page': withItem((item, el, render) => advance(item, (Number(el.value) || 0) - (Number(item.progress) || 0), render)),
    'bib-rate': withItem((item, el, render) => { item.rating = Number(el.value) || 0; touched(item, render); }),
    'bib-end': withItem((item, el, render) => { item.finishedAt = el.value && el.value <= todayISO() ? el.value : ''; touched(item, render); }),
    'bib-csv': (el, render) => {
      const reader = new FileReader();
      reader.onload = () => {
        const list = parseTrackerCsv(String(reader.result || ''));
        if (!list.length) return toast('Arquivo não reconhecido. Use o CSV do Letterboxd ou do Goodreads.', 'amber');
        receive(list, render);
      };
      if (el.files?.[0]) reader.readAsText(el.files[0]);
    }
  }
};
