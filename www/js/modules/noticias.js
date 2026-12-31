import { state, saveState } from '../state.js';
import { uid, esc, safeHref, safeImageUrl, todayISO, fmtFullDateBR, nowHHMM, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { fetchLiveNewsDetailed, fetchCreativeInspiration, buildNewsSummary, curateNewsWithAi, buildLocalSpeechScript } from '../services/news.js';
import { fetchCurrentWeather, detectCurrentCity, fetchTodayCalendarEvents } from '../services/weather.js';
import { hasAiConfigured } from '../services/aiClient.js';
import { speakSegments, stopSpeaking, getSpeechState, onSpeechChange, isTtsSupported } from '../services/speech.js';

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos
const CREATIVE_TOPICS = [
  ['tudo', 'Tudo'],
  ['artes', 'Artes'],
  ['design', 'Design'],
  ['3d', '3D'],
  ['musica', 'Música']
];

const DEFAULT_NEWS_CATEGORIES = [
  'Tecnologia',
  'Economia',
  'Concursos',
  'Geral',
  'Mundo',
  'Games',
  'Ciência',
  'Esportes',
  'Sua Cidade'
];

let liveWeatherState = { cityKey: '', loading: false, data: null, error: '' };
let fetchingNews = false;
let curatingAi = false;
let lastNewsRender = () => {};
let fetchingCreative = false;
let creativeTopic = 'tudo';
let creativeError = '';
const SPEECH_RATES = [0.9, 1.0, 1.15, 1.3];

onSpeechChange(() => {
  if (state.activeTab === '01' || (state.activeTab === '07' && state.subTabs?.vida === 'noticias')) {
    lastNewsRender();
  }
});
/** Depois de uma falha, só tenta de novo sozinho passados alguns minutos. */
const RETRY_MS = 5 * 60 * 1000;
let lastFailMs = 0;
let lastFetchMeta = { failedCategories: [], usedFallback: false, error: '' };
let fetchingCalendar = false;
let schedulerStarted = false;
let activeReaderCat = 'Todas';
/** Quantas notícias ficam à mostra (só da tela). */
const PAGE = 14;
let shown = PAGE;

/* -------------------- TEMPO RELATIVO ("há 2h", "há 18m") -------------------- */
function formatRelativeTime(dateInput) {
  if (!dateInput) return '';
  const ts = typeof dateInput === 'number' ? dateInput : Date.parse(String(dateInput));
  if (!ts || Number.isNaN(ts)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 2) return 'agora';
  if (diffMin < 60) return `há ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `há ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? 'ontem' : `há ${days}d`;
}

function isBriefCacheStale(brief) {
  if (!brief || !Array.isArray(brief.feedItems) || !brief.feedItems.length) return true;
  if (brief.date !== todayISO()) return true;
  if (!brief.fetchedAtMs) return true;
  return Date.now() - Number(brief.fetchedAtMs) > CACHE_TTL_MS;
}

/* -------------------- CLIMA & CALENDÁRIO -------------------- */
async function loadLiveWeather(render) {
  const city = String(state.userCity || '').trim();
  if (!city || liveWeatherState.loading) return;
  if (liveWeatherState.cityKey === city.toLowerCase() && liveWeatherState.data) return;

  liveWeatherState = { cityKey: city.toLowerCase(), loading: true, data: null, error: '' };
  try {
    const data = await fetchCurrentWeather(city);
    liveWeatherState = { cityKey: city.toLowerCase(), loading: false, data, error: '' };
  } catch (err) {
    liveWeatherState = { cityKey: city.toLowerCase(), loading: false, data: null, error: err.message || 'Erro no clima' };
  }
  if (typeof render === 'function') render();
}

export async function ensureTodayCalendarEvents(render) {
  const today = todayISO();
  const cache = state.news.todayEventsCache;
  if (fetchingCalendar || (cache && cache.date === today)) return;

  fetchingCalendar = true;
  try {
    const data = await fetchTodayCalendarEvents(today);
    state.news.todayEventsCache = data;
    saveState({ notify: false });
  } catch (err) {
    state.news.todayEventsCache = { date: today, holidays: [], history: [] };
  } finally {
    fetchingCalendar = false;
    if (typeof render === 'function') render();
  }
}

/* -------------------- BUSCA DO BRIEFING DIÁRIO (CACHE 30 MIN + FALLBACK) -------------------- */
export async function runNewsBriefingFetch({ silent = false, render = () => {} } = {}) {
  if (fetchingNews) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    lastFetchMeta = { failedCategories: [], usedFallback: false, error: 'Sem conexão com a internet.' };
    if (!silent) toast('Você está offline. Exibindo cache salvo.', 'amber');
    render();
    return false;
  }

  fetchingNews = true;
  lastFetchMeta = { failedCategories: [], usedFallback: false, error: '' };
  if (!silent) render();

  try {
    const today = todayISO();
    const { items, failedCategories, usedFallback } = await fetchLiveNewsDetailed(
      state.news.selectedCategories,
      state.userCity
    );
    lastFetchMeta = { failedCategories, usedFallback, error: '' };

    if (!items.length) {
      lastFailMs = Date.now();
      lastFetchMeta.error = 'Nenhuma fonte respondeu agora. Tente de novo em alguns minutos.';
      if (!silent) toast('Fontes indisponíveis no momento. Tente novamente.', 'amber');
      return false;
    }

    const summary = buildNewsSummary(items, state.userCity, liveWeatherState.data);

    if (state.news.todayBrief && state.news.todayBrief.date && state.news.todayBrief.date !== today) {
      state.news.yesterdayBrief = state.news.todayBrief;
    }

    const briefObj = {
      date: today,
      fetchAt: nowHHMM(),
      fetchedAtMs: Date.now(),
      summary,
      feedItems: items
    };

    state.news.todayBrief = briefObj;
    state.news.briefView = 'today';
    state.news.feedItems = items;
    state.news.lastSummary = summary;
    state.news.lastSummaryDate = today;
    state.news.lastFetchAt = briefObj.fetchAt;
    state.news.lastAutoBriefDate = today;
    saveState({ notify: false });

    if (hasAiConfigured() && state.ai?.newsCurationEnabled !== false) {
      setTimeout(() => runAiNewsCuration({ silent: true, render }), 80);
    }

    if (!silent) {
      haptic('light');
      playSfx('complete');
      toast(
        usedFallback
          ? `${items.length} destaques carregados via fonte reserva.`
          : `${items.length} notícias atualizadas!`,
        'emerald'
      );
    }
    return true;
  } catch (err) {
    lastFailMs = Date.now();
    lastFetchMeta.error = err.message || 'Falha ao atualizar o briefing.';
    if (!silent) toast(lastFetchMeta.error, 'rose');
    return false;
  } finally {
    fetchingNews = false;
    render();
  }
}

export function startDailyNewsScheduler(render) {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const checkMorningAuto = () => {
    const today = todayISO();
    const hour = new Date().getHours();
    const targetHour = Number(state.news.autoBriefHour ?? 6);

    if (state.news.todayEventsCache?.date !== today) {
      ensureTodayCalendarEvents(render);
    }

    if (state.news.todayBrief?.date && state.news.todayBrief.date !== today) {
      state.news.yesterdayBrief = state.news.todayBrief;
      state.news.todayBrief = null;
      saveState({ notify: false });
    }

    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (online && hour >= targetHour && state.news.lastAutoBriefDate !== today && !fetchingNews && Date.now() - lastFailMs > RETRY_MS) {
      runNewsBriefingFetch({ silent: true, render });
    }
  };

  setTimeout(checkMorningAuto, 1200);
  setInterval(checkMorningAuto, 60 * 1000);
}

/* -------------------- RENDER: BARRA COMPACTA DE CLIMA & DIA -------------------- */
function renderCompactContextBar(render) {
  const today = todayISO();
  const city = String(state.userCity || '').trim();

  if (city && liveWeatherState.cityKey !== city.toLowerCase() && !liveWeatherState.loading) {
    setTimeout(() => loadLiveWeather(render), 20);
  }
  if (state.news.todayEventsCache?.date !== today && !fetchingCalendar) {
    setTimeout(() => ensureTodayCalendarEvents(render), 40);
  }

  const wx = liveWeatherState.data;
  const cal = state.news.todayEventsCache?.date === today ? state.news.todayEventsCache : { holidays: [], history: [] };
  const myTodayEvents = (state.vida?.events || []).filter(ev => ev.date === today);
  const hasHighlight = myTodayEvents.length > 0 || (cal.holidays || []).length > 0;

  return `
    <details class="panel briefing-context-bar">
      <summary class="between briefing-context-sum">
        <div class="row" style="gap:8px;min-width:0;flex-wrap:wrap">
          ${icon('mapPin', 14, 'primary')}
          ${wx ? `
            <span class="small bold">${esc(wx.city || city)}</span>
            <span class="mono primary bold">${wx.icon} ${wx.temp}°C</span>
            <span class="tiny muted hide-mob">${esc(wx.label)} · ${wx.rainProb}% chuva</span>
          ` : `
            <span class="small muted">${city ? (liveWeatherState.loading ? 'Atualizando clima...' : esc(city)) : 'Definir cidade'}</span>
          `}
          ${hasHighlight ? `<span class="badge badge-amber">${esc(myTodayEvents[0]?.title || cal.holidays[0])}</span>` : ''}
        </div>
        <span class="tiny mono dim">Detalhes ▾</span>
      </summary>

      <div class="col mt-3" style="gap:10px">
        ${wx ? `
          <div class="grid-4" style="gap:6px">
            <div class="card" style="padding:8px;text-align:center">
              <div class="tiny dim">Mín / Máx</div>
              <div class="tiny mono bold">${wx.min}° / ${wx.max}°</div>
            </div>
            <div class="card" style="padding:8px;text-align:center">
              <div class="tiny dim">Chuva</div>
              <div class="tiny mono bold ${wx.rainProb >= 45 ? 'amber' : 'primary'}">${wx.rainProb}%</div>
            </div>
            <div class="card" style="padding:8px;text-align:center">
              <div class="tiny dim">Umidade</div>
              <div class="tiny mono bold">${wx.humidity}%</div>
            </div>
            <div class="card" style="padding:8px;text-align:center">
              <div class="tiny dim">UV / Vento</div>
              <div class="tiny mono bold">${wx.uvMax} · ${wx.wind}km/h</div>
            </div>
          </div>
          ${wx.tip ? `<div class="tiny muted">${esc(wx.tip)}</div>` : ''}
        ` : ''}

        <div class="row" style="gap:6px">
          <input class="input flex-1" id="news-city-inp" value="${esc(city)}" placeholder="Sua cidade (ex: São Paulo)">
          <button type="button" class="btn btn-xs btn-cyan" data-action="news-detect-city">${icon('mapPin', 12)} GPS</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="news-save-city">Salvar</button>
        </div>

        ${(cal.history || []).length ? `
          <div class="card col" style="gap:4px">
            <div class="tiny mono dim">HOJE NA HISTÓRIA · ${fmtFullDateBR(today)}</div>
            ${cal.history.slice(0, 3).map(h => `
              <div class="tiny muted">${h.year ? `<strong class="mono primary">${esc(h.year)}</strong> — ` : ''}${esc(h.text)}</div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    </details>
  `;
}

/* -------------------- RENDER: SKELETON LOADING -------------------- */
function renderNewsSkeleton() {
  return `
    <div class="news-grid" aria-label="Carregando notícias">
      ${[1, 2, 3, 4].map(() => `
        <div class="news-card news-skeleton">
          <div class="skel-line skel-sm"></div>
          <div class="skel-line skel-lg"></div>
          <div class="skel-line skel-md"></div>
          <div class="skel-line skel-sm" style="margin-top:8px"></div>
        </div>
      `).join('')}
    </div>
  `;
}

/* -------------------- MODAL: CONFIGURAR CATEGORIAS -------------------- */
function openCategoriesModal(render) {
  const selected = state.news.selectedCategories || [];
  const allCats = Array.from(new Set([...DEFAULT_NEWS_CATEGORIES, ...(state.news.customCategories || []), ...selected]));

  openModal(
    'Categorias das notícias',
    `
      <div class="col" style="gap:12px">
        <div class="row-wrap">
          ${allCats.map(cat => {
            const active = selected.includes(cat);
            return `
              <button
                type="button"
                class="btn btn-xs ${active ? 'btn-cyan' : 'btn-ghost'}"
                data-cat-modal-toggle="${esc(cat)}"
                aria-pressed="${active}"
              >${active ? '✓ ' : ''}${esc(cat)}</button>
            `;
          }).join('')}
        </div>
        <div class="row" style="gap:6px">
          <input class="input flex-1" id="fnc-cat-inline" placeholder="Nova categoria (ex: Fórmula 1, Cripto)">
          <button type="button" class="btn btn-xs btn-cyan" id="fnc-add-inline">+ Criar</button>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-primary btn-sm" id="fnc-done-refresh">Aplicar</button>`
  );

  document.querySelectorAll('[data-cat-modal-toggle]').forEach(btn => {
    btn.onclick = () => {
      const cat = btn.dataset.catModalToggle;
      const list = state.news.selectedCategories || [];
      const idx = list.indexOf(cat);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(cat);
      state.news.selectedCategories = list;
      haptic('light');
      saveState({ notify: false });
      openCategoriesModal(render);
    };
  });

  const addBtn = document.getElementById('fnc-add-inline');
  if (addBtn) {
    addBtn.onclick = () => {
      const val = document.getElementById('fnc-cat-inline')?.value.trim();
      if (!val) return;
      state.news.customCategories = state.news.customCategories || [];
      if (!state.news.customCategories.includes(val)) state.news.customCategories.push(val);
      if (!state.news.selectedCategories.includes(val)) state.news.selectedCategories.push(val);
      saveState({ notify: false });
      openCategoriesModal(render);
    };
  }

  const doneBtn = document.getElementById('fnc-done-refresh');
  if (doneBtn) {
    doneBtn.onclick = () => {
      closeModal();
      runNewsBriefingFetch({ silent: false, render });
    };
  }
}

async function runCreativeFetch({ silent = false, render = () => {} } = {}) {
  if (fetchingCreative) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    creativeError = 'Sem conexão com a internet.';
    if (!silent) toast('Você está offline.', 'amber');
    render();
    return false;
  }
  fetchingCreative = true;
  creativeError = '';
  if (!silent) render();
  try {
    const { items } = await fetchCreativeInspiration('tudo');
    state.news.creativeCache = { fetchedAtMs: Date.now(), items };
    saveState({ notify: false });
    if (!items.length) creativeError = 'Os portais criativos não responderam agora.';
    else if (!silent) toast(`${items.length} inspirações atualizadas!`, 'emerald');
    return items.length > 0;
  } catch (err) {
    creativeError = err.message || 'Falha ao carregar galeria criativa.';
    return false;
  } finally {
    fetchingCreative = false;
    render();
  }
}

function openCreativeLightbox(item, render) {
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
          <span class="tiny muted">${esc(formatRelativeTime(item.pubDate))}</span>
        </div>
        ${item.snippet ? `<p class="small muted">${esc(item.snippet)}</p>` : ''}
      </div>
    `,
    `<button type="button" class="btn btn-ghost" id="cr-save-btn">${icon('star', 13)} Salvar</button>
     ${href ? `<a class="btn btn-primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir original ↗</a>` : '<button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>'}`,
    { noAutoFocus: true }
  );
  const saveBtn = document.getElementById('cr-save-btn');
  if (saveBtn) {
    saveBtn.onclick = () => {
      state.news.items = state.news.items || [];
      state.news.items.unshift({
        id: uid('br'),
        category: item.topic || 'Criativo',
        title: item.title,
        summary: item.snippet || `${item.source} · Inspiração criativa`,
        url: item.url || ''
      });
      playSfx('pop');
      saveState();
      closeModal();
      render();
      toast('Salvo nas suas notícias!', 'emerald');
    };
  }
}

async function runAiNewsCuration({ silent = false, render = () => {} } = {}) {
  const brief = state.news.todayBrief;
  if (curatingAi || !brief?.feedItems?.length) return false;
  if (!hasAiConfigured()) {
    if (!silent) toast('Configure sua chave em Configurações › IA.', 'amber');
    return false;
  }
  curatingAi = true;
  if (!silent) render();
  try {
    const res = await curateNewsWithAi(brief.feedItems, {
      city: state.userCity,
      weather: liveWeatherState.data,
      categories: state.news.selectedCategories
    });
    brief.aiHighlights = res.highlights || [];
    brief.aiScript = res.script || [];
    brief.aiMode = res.mode || 'ai';
    brief.aiCuratedAt = res.curatedAt || new Date().toISOString();
    saveState({ notify: false });
    if (!silent) {
      haptic('light');
      playSfx('complete');
      toast(brief.aiHighlights.length ? `${brief.aiHighlights.length} destaques selecionados pela IA!` : 'Roteiro do resumo atualizado!', 'emerald');
    }
    return true;
  } catch (err) {
    if (!silent) toast(err.message || 'Falha na curadoria IA.', 'rose');
    return false;
  } finally {
    curatingAi = false;
    render();
  }
}

/* -------------------- RENDER PRINCIPAL: BRIEFING DIÁRIO -------------------- */
/** `back`: ação do botão voltar (a tela abre tanto pelo Início quanto pela Vida). */
export function renderNoticiasSection(render, back = { action: 'routine-sub' }) {
  lastNewsRender = render;
  const news = state.news;
  const mode = state.ui.newsMode === 'creative' ? 'creative' : 'news';
  const briefView = news.briefView === 'yesterday' && news.yesterdayBrief ? 'yesterday' : 'today';
  const activeBrief = briefView === 'yesterday' ? news.yesterdayBrief : news.todayBrief;
  const allItems = activeBrief?.feedItems || [];
  const pinnedUrls = new Set((news.items || []).map(i => (i.url || i.title || '').toLowerCase()));

  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (mode === 'creative') {
    const cache = news.creativeCache || { fetchedAtMs: 0, items: [] };
    const stale = !cache.items?.length || Date.now() - Number(cache.fetchedAtMs || 0) > CACHE_TTL_MS;
    if (online && !fetchingCreative && stale) {
      setTimeout(() => runCreativeFetch({ silent: (cache.items || []).length > 0, render }), 30);
    }
    const list = (cache.items || []).filter((it) => creativeTopic === 'tudo' || it.topic === creativeTopic);
    return `
      <section class="panel panel-hero page-news-editorial">
        <div class="news-masthead mb-3">
          <div class="between" style="gap:10px">
            <div class="row" style="gap:8px;min-width:0">
              ${back.action ? `<button type="button" class="btn btn-icon" data-action="${back.action}" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>` : ''}
              <div class="sec-title">Criativo</div>
            </div>
            <button type="button" class="btn btn-icon" data-action="news-creative-refresh" aria-label="Atualizar galeria" ${fetchingCreative ? 'disabled' : ''}>${icon('refresh', 15)}</button>
          </div>
        </div>
        <div class="seg-control mb-3" role="tablist" aria-label="Modo de leitura">
          <button type="button" role="tab" aria-selected="false" class="seg-option" data-action="news-mode" data-mode="news">Notícias</button>
          <button type="button" role="tab" aria-selected="true" class="seg-option active" data-action="news-mode" data-mode="creative">Criativo</button>
        </div>
        <div class="seg-scroll mb-3" role="group" aria-label="Filtrar tema criativo">
          ${CREATIVE_TOPICS.map(([id, lbl]) => `<button type="button" class="seg-chip nw-chip ${creativeTopic === id ? 'active' : ''}" data-action="news-creative-topic" data-topic="${id}" aria-pressed="${creativeTopic === id}">${lbl}</button>`).join('')}
        </div>
        ${fetchingCreative && !list.length ? renderNewsSkeleton() : list.length ? `
          <div class="creative-grid">
            ${list.map((it) => {
              const img = safeImageUrl(it.image);
              return `
                <button type="button" class="creative-card" data-action="news-creative-open" data-id="${esc(it.id)}">
                  <span class="creative-img-wrap">
                    ${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<span class="dim">${icon('sparkles', 22)}</span>`}
                  </span>
                  <span class="creative-meta">
                    <span class="tiny muted trunc-1">${esc(it.source)}</span>
                    <span class="creative-title">${esc(it.title)}</span>
                  </span>
                </button>`;
            }).join('')}
          </div>` : `
          <div class="empty-state-box">
            <div class="small bold">${creativeError ? esc(creativeError) : 'Nenhuma inspiração carregada ainda'}</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="news-creative-refresh">${icon('refresh', 13)} Atualizar</button>
          </div>`}
      </section>`;
  }

  // Auto-refresh silencioso quando cache > 30 min e usuário está online
  if (briefView === 'today' && online && !fetchingNews && Date.now() - lastFailMs > RETRY_MS && isBriefCacheStale(news.todayBrief)) {
    setTimeout(() => runNewsBriefingFetch({ silent: allItems.length > 0, render }), 30);
  }

  // Categorias disponíveis nos cards atuais para filtro instantâneo de leitura
  const itemCats = Array.from(new Set(allItems.map(i => i.category).filter(Boolean)));
  if (activeReaderCat !== 'Todas' && !itemCats.includes(activeReaderCat)) {
    activeReaderCat = 'Todas';
  }
  const visibleItems = activeReaderCat === 'Todas'
    ? allItems
    : allItems.filter(i => i.category === activeReaderCat);

  const showWarning = lastFetchMeta.usedFallback || lastFetchMeta.failedCategories.length > 0 || lastFetchMeta.error;
  const isNewspaper = state.ui.newsLayout === 'newspaper';
  const wx = liveWeatherState.data;
  const renderNewsCard = (item, { isLead = false, showCat = true } = {}) => {
    const saved = pinnedUrls.has((item.url || item.title || '').toLowerCase());
    const href = safeHref(item.url);
    const meta = [showCat ? item.category : '', item.source, formatRelativeTime(item.pubDate)].filter(Boolean).map(esc).join(' · ');
    const thumb = safeImageUrl(item.image);
    const body = isLead && !isNewspaper
      ? `${thumb ? `<img class="nw-hero-img" src="${esc(thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}
         <span class="nw-kicker">${meta}</span>
         <span class="nw-hero-title">${esc(item.title)}</span>
         ${item.snippet ? `<span class="news-snippet">${esc(item.snippet)}</span>` : ''}`
      : `<span class="tiny muted trunc-1">${meta}</span>
         <span class="news-title">${esc(item.title)}</span>
         ${isLead && item.snippet ? `<span class="news-snippet">${esc(item.snippet)}</span>` : ''}`;
    return `
      <article class="news-card nw-card ${isLead ? (isNewspaper ? 'news-card-lead' : 'nw-hero-card news-card-lead') : ''}">
        ${href
          ? `<a class="${isLead && !isNewspaper ? 'nw-main nw-hero-link' : 'nw-main nw-has-thumb'}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${isLead && !isNewspaper ? body : `<span class="flex-1 col" style="gap:3px;min-width:0">${body}</span>${thumb ? `<img class="nw-thumb" src="${esc(thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}`}</a>`
          : `<div class="nw-main">${body}</div>`}
        <button type="button" class="btn btn-icon nw-save ${saved ? 'on' : ''}" data-action="news-pin-headline" data-idx="${allItems.indexOf(item)}" data-view="${briefView}" aria-pressed="${saved}" aria-label="${saved ? 'Tirar dos salvos' : 'Salvar'}: ${esc(item.title)}">${icon('star', 16)}</button>
      </article>`;
  };
  const renderGroupedNewspaper = (list) => {
    const groups = new Map();
    for (const it of list) {
      const cat = it.category || 'Geral';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(it);
    }
    return Array.from(groups.entries()).map(([cat, entries]) => `
      <div class="np-section">
        <div class="np-section-head"><span>${esc(cat)}</span><span class="tiny mono dim">${entries.length}</span></div>
        <div class="np-columns">${entries.map((it, i) => renderNewsCard(it, { isLead: i === 0, showCat: false })).join('')}</div>
      </div>`).join('');
  };
  return `
    ${renderCompactContextBar(render)}

    <section class="panel panel-hero page-news-editorial ${isNewspaper ? 'is-newspaper' : ''}">
      <div class="news-masthead mb-3">
        <div class="between" style="gap:10px">
          <div class="row" style="gap:8px;min-width:0">
            ${back.action ? `<button type="button" class="btn btn-icon" data-action="${back.action}" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>` : ''}
            <div class="sec-title">${isNewspaper ? 'O Diário Hollow' : 'Notícias'}</div>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs ${isNewspaper ? 'btn-primary' : 'btn-ghost'}" data-action="news-layout-toggle" aria-pressed="${isNewspaper}">${isNewspaper ? 'App' : 'Jornal'}</button>
            <button type="button" class="btn btn-icon" data-action="news-manage-cats" aria-label="Categorias" title="Categorias">${icon('sliders', 14)}</button>
            <button type="button" class="btn btn-icon" data-action="news-fetch-real" aria-label="${fetchingNews ? 'Atualizando' : 'Atualizar'}" title="Atualizar" ${fetchingNews ? 'disabled' : ''}>${icon('refresh', 15)}</button>
          </div>
        </div>
        ${isNewspaper ? `
          <div class="np-edition-bar">
            <span>${esc(fmtFullDateBR(activeBrief?.date || todayISO()))}</span>
            <span>${wx ? `${wx.icon} ${wx.temp}°C · ${esc(wx.city || state.userCity || '')}` : esc(state.userCity || 'Edição diária')}</span>
          </div>` : ''}
      </div>

      ${allItems.length ? (() => {
        const sp = getSpeechState();
        const curRate = Number(state.ai?.voiceRate) || 1.0;
        const script = activeBrief?.aiScript?.length
          ? activeBrief.aiScript
          : buildLocalSpeechScript(allItems, state.userCity, liveWeatherState.data);
        const aiConfigured = hasAiConfigured();
        const statusText = sp.speaking
          ? `Lendo ${Math.min(sp.totalSegments, sp.segmentIndex + 1)}/${sp.totalSegments}${sp.currentTitle ? ` · ${sp.currentTitle}` : ''}`
          : (activeBrief?.aiMode === 'ai' ? 'Roteiro IA pronto' : 'Ouvir resumo do dia');
        return `
          <div class="news-brief-bar mb-3">
            <div class="news-brief-controls">
              <button type="button" class="btn btn-sm ${sp.speaking ? 'btn-cyan' : 'btn-primary'}" data-action="news-speak-toggle" aria-pressed="${sp.speaking}">
                ${icon(sp.speaking ? 'square' : 'volume', 13)} ${sp.speaking ? 'Parar' : 'Ouvir'}
              </button>
              <button type="button" class="btn btn-sm btn-ghost mono" data-action="news-speak-rate" aria-label="Velocidade da voz">${curRate.toFixed(curRate % 1 === 0 ? 1 : 2)}×</button>
              <button type="button" class="btn btn-sm btn-ghost" data-action="${aiConfigured ? 'news-ai-curate' : 'open-ia-settings'}" ${curatingAi ? 'disabled' : ''}>
                ${icon('sparkles', 13)} ${curatingAi ? 'Analisando…' : (aiConfigured ? 'Curadoria IA' : 'Ativar IA')}
              </button>
            </div>
            <div class="tiny muted trunc-1 mt-1">${esc(statusText)}</div>
            ${script.length ? `
              <details class="news-script-details mt-2">
                <summary class="tiny muted">Ver roteiro (${script.length} tópicos)</summary>
                <div class="col mt-2" style="gap:6px">
                  ${script.map((s) => `<div class="tiny"><strong class="primary">${esc(s.title)}:</strong> <span class="muted">${esc(s.text)}</span></div>`).join('')}
                </div>
              </details>` : ''}
          </div>`;
      })() : ''}

      ${Array.isArray(activeBrief?.aiHighlights) && activeBrief.aiHighlights.length ? `
        <div class="news-ai-picks mb-3">
          <div class="row mb-2" style="gap:6px;align-items:center">
            ${icon('sparkles', 13, 'primary')}
            <span class="tiny bold">Destaques selecionados pela IA</span>
          </div>
          <div class="col" style="gap:8px">
            ${activeBrief.aiHighlights.map((h) => {
              const it = allItems[h.idx];
              if (!it) return '';
              const href = safeHref(it.url);
              const inner = `
                <span class="news-ai-badge">${esc(h.tag || it.category || 'Destaque')}</span>
                <span class="news-title">${esc(it.title)}</span>
                ${h.reason ? `<span class="news-ai-reason">${esc(h.reason)}</span>` : ''}`;
              return href
                ? `<a class="news-ai-card" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
                : `<div class="news-ai-card">${inner}</div>`;
            }).join('')}
          </div>
        </div>` : ''}

      ${briefView === 'yesterday' ? '<div class="label">Ontem</div>' : ''}
      ${itemCats.length > 1 ? `
        <div class="seg-scroll mb-3" role="group" aria-label="Filtrar por categoria">
          ${['Todas', ...itemCats].map((cat) => `<button type="button" class="seg-chip nw-chip ${activeReaderCat === cat ? 'active' : ''}" data-action="news-reader-cat" data-cat="${esc(cat)}" aria-pressed="${activeReaderCat === cat}">${esc(cat)}</button>`).join('')}
        </div>` : ''}

      <!-- Aviso resiliente se alguma fonte falhou ou usou fallback -->
      ${showWarning ? `
        <div class="card warn-card between mb-3" style="padding:9px 12px">
          <span class="tiny muted">
            ${lastFetchMeta.error
              ? esc(lastFetchMeta.error)
              : (lastFetchMeta.usedFallback
                ? 'Os portais não responderam. Mostrando a fonte reserva.'
                : `Sem notícias recentes em: ${esc(lastFetchMeta.failedCategories.join(', '))}.`)}
          </span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="news-fetch-real">Tentar</button>
        </div>
      ` : ''}

      <!-- Feed de leitura confortável (ou Skeleton enquanto carrega) -->
      ${fetchingNews && !visibleItems.length
        ? renderNewsSkeleton()
        : (visibleItems.length ? `
          ${isNewspaper
            ? renderGroupedNewspaper(visibleItems.slice(0, shown))
            : `<div class="news-grid">${visibleItems.slice(0, shown).map((item, i) => renderNewsCard(item, { isLead: i === 0 && visibleItems.length > 1, showCat: activeReaderCat === 'Todas' })).join('')}</div>`}
          ${visibleItems.length > shown ? `<button type="button" class="btn btn-ghost nw-wide mt-3" data-action="news-more">Mostrar mais (${visibleItems.length - shown})</button>` : ''}
        ` : `
          <div class="empty-state-box">
            <div class="small bold">Nenhuma notícia ainda</div>
            <div class="row-wrap mt-2">
              <button type="button" class="btn btn-sm btn-primary" data-action="news-fetch-real">${icon('refresh', 13)} Atualizar</button>
            </div>
          </div>
        `)
      }
      ${news.yesterdayBrief?.feedItems?.length ? `<button type="button" class="btn btn-ghost nw-wide mt-3" data-action="news-brief-view" data-view="${briefView === 'today' ? 'yesterday' : 'today'}">${briefView === 'today' ? 'Ver as de ontem' : 'Voltar para hoje'}</button>` : ''}
    </section>

    ${(news.items || []).length ? `
      <section class="panel">
        <details class="vida-details" id="nw-saved" open>
          <summary><span class="label mb-0">Salvas</span><span class="tiny muted">${news.items.length}</span></summary>
          <div class="news-grid mt-2">
            ${news.items.map((item) => {
              const href = safeHref(item.url);
              const body = `<span class="tiny muted trunc-1">${esc(item.category || 'Link')}</span><span class="news-title">${esc(item.title)}</span>`;
              return `
                <article class="news-card nw-card">
                  ${href ? `<a class="nw-main" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${body}</a>` : `<div class="nw-main">${body}</div>`}
                  <button type="button" class="btn btn-icon nw-save" data-action="brief-edit" data-id="${esc(item.id)}" aria-label="Opções: ${esc(item.title)}">${icon('edit', 15)}</button>
                </article>`;
            }).join('')}
          </div>
        </details>
      </section>
    ` : ''}
  `;
}

/** Notícia salva: anotar, levar para os Cadernos ou para Ideias, ou tirar da lista. */
function openBriefingModal(item, render) {
  if (!item) return;
  const id = esc(item.id);
  openModal('Notícia salva', `
    <div class="field"><label class="label" for="fb-t">Título</label><input class="input" id="fb-t" value="${esc(item.title)}"></div>
    <div class="field"><label class="label" for="fb-s">Nota (opcional)</label><textarea class="textarea" id="fb-s">${esc(item.summary)}</textarea></div>
    <div class="row" style="gap:8px">
      <button type="button" class="btn btn-ghost flex-1" data-action="news-save-diary" data-id="${id}">${icon('notebook', 13)} Pôr nos Cadernos</button>
      <button type="button" class="btn btn-ghost flex-1" data-action="news-save-idea" data-id="${id}">${icon('sparkles', 13)} Virar ideia</button>
    </div>`, `
    <button type="button" class="btn btn-ghost" id="fb-del">Apagar</button>
    <button type="button" class="btn btn-primary" id="fb-save">Salvar</button>`, { noAutoFocus: true });
  document.getElementById('fb-del').onclick = () => { closeModal(); removeSaved(item, render); };
  document.getElementById('fb-save').onclick = () => {
    const title = document.getElementById('fb-t').value.trim();
    if (!title) return toast('Dê um título.', 'amber');
    Object.assign(item, { title, summary: document.getElementById('fb-s').value.trim() });
    saveState();
    closeModal();
    render();
  };
}

function removeSaved(item, render) {
  const idx = state.news.items.indexOf(item);
  if (idx < 0) return;
  state.news.items.splice(idx, 1);
  haptic('light');
  playSfx('uncheck');
  saveState();
  render();
  toastUndo('Saiu das salvas', () => {
    state.news.items.splice(Math.min(idx, state.news.items.length), 0, item);
    saveState();
    render();
  });
}

const savedItem = (el) => state.news.items.find((i) => i.id === el.dataset.id) || null;

function resolveBriefItem(el) {
  const view = el.dataset.view === 'yesterday' ? 'yesterday' : 'today';
  const brief = view === 'yesterday' ? state.news.yesterdayBrief : state.news.todayBrief;
  return { brief, item: brief?.feedItems?.[Number(el.dataset.idx)] || null };
}

const CLICK_ACTIONS = {
  'news-speak-toggle': async (_, render) => {
    const sp = getSpeechState();
    if (sp.speaking) {
      await stopSpeaking();
      render();
      return;
    }
    if (!isTtsSupported()) {
      toast('Leitura em voz alta indisponível neste aparelho.', 'amber');
      return;
    }
    const briefView = state.news.briefView === 'yesterday' && state.news.yesterdayBrief ? 'yesterday' : 'today';
    const brief = briefView === 'yesterday' ? state.news.yesterdayBrief : state.news.todayBrief;
    const items = brief?.feedItems || [];
    const script = brief?.aiScript?.length ? brief.aiScript : buildLocalSpeechScript(items, state.userCity, liveWeatherState.data);
    if (!script.length) {
      toast('Atualize as notícias primeiro para ouvir o resumo.', 'amber');
      return;
    }
    await speakSegments(script, {
      rate: Number(state.ai?.voiceRate) || 1.0,
      onError: (err) => toast(err?.message || 'Erro ao ler o resumo.', 'amber')
    });
    render();
  },
  'news-speak-rate': (_, render) => {
    state.ai = state.ai || {};
    const cur = Number(state.ai.voiceRate) || 1.0;
    const idx = SPEECH_RATES.findIndex((r) => Math.abs(r - cur) < 0.05);
    state.ai.voiceRate = SPEECH_RATES[(idx + 1) % SPEECH_RATES.length];
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'news-ai-curate': (_, render) => {
    if (!hasAiConfigured()) {
      toast('Configure sua chave gratuita em Configurações › IA.', 'amber');
      return;
    }
    runAiNewsCuration({ silent: false, render });
  },
  'news-layout-toggle': (_, render) => {
    state.ui.newsLayout = state.ui.newsLayout === 'newspaper' ? 'app' : 'newspaper';
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'news-mode': (el, render) => {
    state.ui.newsMode = el.dataset.mode === 'creative' ? 'creative' : 'news';
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'news-creative-topic': (el, render) => {
    creativeTopic = el.dataset.topic || 'tudo';
    playSfx('click');
    render();
  },
  'news-creative-refresh': (_, render) => runCreativeFetch({ silent: false, render }),
  'news-creative-open': (el, render) => {
    const item = (state.news.creativeCache?.items || []).find((x) => x.id === el.dataset.id);
    if (item) openCreativeLightbox(item, render);
  },
  'news-detect-city': async (_, render) => {
    toast('Detectando cidade...', '');
    try {
      const detected = await detectCurrentCity();
      state.userCity = detected.displayName;
      liveWeatherState = { cityKey: '', loading: false, data: null, error: '' };
      saveState();
      render();
      loadLiveWeather(render);
      toast(`Cidade: ${detected.displayName}`, 'emerald');
    } catch (err) {
      toast(err.message || 'Falha no GPS.', 'amber');
    }
  },
  'news-brief-view': (el, render) => {
    state.news.briefView = el.dataset.view === 'yesterday' ? 'yesterday' : 'today';
    activeReaderCat = 'Todas';
    shown = PAGE;
    haptic('light');
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'news-more': (_, render) => { shown += PAGE; render(); },
  'news-reader-cat': (el, render) => {
    shown = PAGE;
    activeReaderCat = el.dataset.cat || 'Todas';
    haptic('light');
    playSfx('click');
    render();
  },
  'news-manage-cats': (_, render) => {
    playSfx('click');
    openCategoriesModal(render);
  },
  'news-save-diary': (el, render) => {
    const item = savedItem(el);
    if (!item) return;
    const defaultBookId = state.diaryBooks?.[0]?.id || 'bk_diario';
    const today = todayISO();
    const bodyLines = [
      item.summary || '',
      item.url ? `Link: ${item.url}` : ''
    ].filter(Boolean).join('\n\n');

    state.diary = state.diary || [];
    state.diary.unshift({
      id: uid('d'),
      book: defaultBookId,
      date: today,
      updatedAt: today,
      title: item.title,
      content: bodyLines,
      mood: 'Neutro',
      tags: ['Notícias', item.category || 'Geral'].filter(Boolean),
      favorite: false
    });
    haptic('success');
    playSfx('pop');
    saveState();
    closeModal();
    render();
    toast('Está nos Cadernos.', 'emerald');
  },
  'news-save-idea': (el, render) => {
    const item = savedItem(el);
    if (!item) return;
    state.ideaBank = state.ideaBank || [];
    state.ideaBank.unshift({
      id: uid('ct'),
      title: item.title,
      stage: 'Ideia',
      category: item.category || 'Notícias',
      notes: item.summary || '',
      url: item.url || ''
    });
    haptic('success');
    playSfx('pop');
    saveState();
    closeModal();
    render();
    toast('Está em Ideias, em Projetos.', 'emerald');
  },
  'news-pin-headline': (el, render) => {
    const { brief, item } = resolveBriefItem(el);
    if (!item) return;

    const key = (item.url || item.title || '').toLowerCase();
    const saved = (state.news.items || []).find((i) => (i.url || i.title || '').toLowerCase() === key);
    if (saved) return removeSaved(saved, render);

    state.news.items.unshift({
      id: uid('br'),
      category: item.category || 'Geral',
      title: item.title,
      summary: item.snippet || `${item.source || 'Briefing'} (${fmtFullDateBR(brief?.date || todayISO())})`,
      url: item.url || ''
    });
    haptic('light');
    playSfx('pop');
    saveState();
    render();
  },
  'news-save-city': (_, render) => {
    const inp = document.getElementById('news-city-inp');
    if (inp) state.userCity = inp.value.trim();
    liveWeatherState = { cityKey: '', loading: false, data: null, error: '' };
    saveState();
    render();
    loadLiveWeather(render);
    toast('Cidade salva!', 'emerald');
  },
  'news-fetch-real': async (_, render) => {
    const inp = document.getElementById('news-city-inp');
    if (inp && inp.value.trim() !== state.userCity) {
      state.userCity = inp.value.trim();
      saveState();
    }
    await runNewsBriefingFetch({ silent: false, render });
  },
  'brief-edit': (el, render) => openBriefingModal(state.news.items.find(entry => entry.id === el.dataset.id), render)
};

export function handleNoticiasClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
