import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtFullDateBR, nowHHMM, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import {
  hasGeminiKey,
  fetchLiveNewsDetailed,
  buildInAppNewsSummary,
  openGeminiWebWithPrompt,
  buildNewsBriefingPrompt
} from '../services/ai.js';
import { fetchCurrentWeather, detectCurrentCity, fetchTodayCalendarEvents } from '../services/weather.js';

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos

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
let lastFetchMeta = { failedCategories: [], usedFallback: false, error: '' };
let fetchingCalendar = false;
let schedulerStarted = false;
let activeReaderCat = 'Todas';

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
      lastFetchMeta.error = 'Nenhuma fonte respondeu agora (possível bloqueio temporário de rede/CORS).';
      if (!silent) toast('Fontes indisponíveis no momento. Tente novamente.', 'amber');
      return false;
    }

    const summary = await buildInAppNewsSummary(items, state.userCity, liveWeatherState.data);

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
    if (online && hour >= targetHour && state.news.lastAutoBriefDate !== today && !fetchingNews) {
      state.news.lastAutoBriefDate = today;
      saveState({ notify: false });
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
          ${hasHighlight ? `<span class="badge badge-amber">${myTodayEvents[0]?.title || cal.holidays[0]}</span>` : ''}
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
    'Categorias do Briefing',
    `
      <div class="col" style="gap:12px">
        <p class="tiny muted">Escolha até 6 categorias para montar seu Briefing Diário.</p>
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

/* -------------------- RENDER PRINCIPAL: BRIEFING DIÁRIO -------------------- */
export function renderNoticiasSection(render) {
  const news = state.news;
  const briefView = news.briefView === 'yesterday' && news.yesterdayBrief ? 'yesterday' : 'today';
  const activeBrief = briefView === 'yesterday' ? news.yesterdayBrief : news.todayBrief;
  const allItems = activeBrief?.feedItems || [];
  const pinnedUrls = new Set((news.items || []).map(i => (i.url || i.title || '').toLowerCase()));

  // Auto-refresh silencioso quando cache > 30 min e usuário está online
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (briefView === 'today' && online && !fetchingNews && !lastFetchMeta.error && isBriefCacheStale(news.todayBrief)) {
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

  const updatedLabel = activeBrief?.fetchedAtMs
    ? `Atualizado ${formatRelativeTime(activeBrief.fetchedAtMs)}`
    : (activeBrief?.fetchAt ? `às ${activeBrief.fetchAt}` : 'Sem cache ainda');

  const showWarning = lastFetchMeta.usedFallback || lastFetchMeta.failedCategories.length > 0 || lastFetchMeta.error;
  const readMins = Math.max(1, Math.min(8, Math.ceil(visibleItems.length * 0.45)));

  return `
    ${renderCompactContextBar(render)}

    <section class="panel panel-hero page-news-editorial">
      <div class="news-masthead mb-3">
        <div class="between" style="gap:10px">
          <div>
            <div class="sec-kicker">Edição · ${fmtFullDateBR(todayISO())}</div>
            <div class="sec-title">Briefing Diário</div>
            <div class="tiny mono muted mt-1">${esc(updatedLabel)}${visibleItems.length ? ` · ~${readMins} min de leitura` : ''}</div>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs btn-cyan" data-action="session-start-news" title="Ler briefing em modo foco (5m)">${icon('play', 11)} Foco</button>
            <button type="button" class="btn btn-icon" data-action="route-item-open" data-key="news" data-label="Notícias: Briefing Diário" title="Encaixar na rotina" aria-label="Encaixar na rotina">${icon('layers', 14)}</button>
            <button type="button" class="btn btn-icon" data-action="news-manage-cats" aria-label="Configurar categorias" title="Categorias">${icon('sliders', 14)}</button>
            <button type="button" class="btn btn-sm btn-primary" data-action="news-fetch-real" ${fetchingNews ? 'disabled' : ''}>
              ${icon('refresh', 13)} ${fetchingNews ? '...' : 'Atualizar'}
            </button>
          </div>
        </div>
      </div>

      <!-- Alternador Hoje / Ontem + Filtro rápido de leitura por categoria -->
      <div class="between mb-3" style="gap:8px;flex-wrap:wrap">
        <div class="seg-scroll flex-1" role="tablist" aria-label="Filtrar por categoria">
          <button type="button" class="seg-chip ${activeReaderCat === 'Todas' ? 'active' : ''}" data-action="news-reader-cat" data-cat="Todas">Todas</button>
          ${itemCats.map(cat => `
            <button type="button" class="seg-chip ${activeReaderCat === cat ? 'active' : ''}" data-action="news-reader-cat" data-cat="${esc(cat)}">${esc(cat)}</button>
          `).join('')}
        </div>

        ${news.yesterdayBrief ? `
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs ${briefView === 'today' ? 'btn-cyan' : 'btn-ghost'}" data-action="news-brief-view" data-view="today">Hoje</button>
            <button type="button" class="btn btn-xs ${briefView === 'yesterday' ? 'btn-cyan' : 'btn-ghost'}" data-action="news-brief-view" data-view="yesterday">Ontem</button>
          </div>
        ` : ''}
      </div>

      <!-- Aviso resiliente se alguma fonte falhou ou usou fallback -->
      ${showWarning ? `
        <div class="card warn-card between mb-3" style="padding:9px 12px">
          <span class="tiny muted">
            ${lastFetchMeta.error
              ? esc(lastFetchMeta.error)
              : (lastFetchMeta.usedFallback
                ? 'Fontes RSS oscilaram — exibindo destaques da fonte reserva.'
                : `Algumas fontes oscilaram (${esc(lastFetchMeta.failedCategories.join(', '))}).`)}
          </span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="news-fetch-real">Tentar</button>
        </div>
      ` : ''}

      <!-- Resumo opcional (recolhível para não poluir a leitura rápida) -->
      ${activeBrief?.summary ? `
        <details class="card mb-3 briefing-summary-box">
          <summary class="between" style="cursor:pointer;list-style:none">
            <span class="tiny mono primary bold">RESUMO RÁPIDO · ${briefView === 'yesterday' ? 'ONTEM' : 'HOJE'}</span>
            <span class="tiny dim">Ler ▾</span>
          </summary>
          <div class="small muted mt-2" style="white-space:pre-line;line-height:1.6">${esc(activeBrief.summary)}</div>
        </details>
      ` : ''}

      <!-- Feed de leitura confortável (ou Skeleton enquanto carrega) -->
      ${fetchingNews && !visibleItems.length
        ? renderNewsSkeleton()
        : (visibleItems.length ? `
          <div class="news-grid">
            ${visibleItems.map((item, vIdx) => {
              const origIdx = allItems.indexOf(item);
              const isPinned = pinnedUrls.has((item.url || item.title || '').toLowerCase());
              const href = safeHref(item.url);
              const relTime = formatRelativeTime(item.pubDate);
              const isLead = vIdx === 0 && visibleItems.length > 1;
              return `
                <article class="news-card ${isLead ? 'news-card-lead' : ''}">
                  <div class="news-meta">
                    ${isLead ? `<span class="badge badge-amber">Manchete</span>` : ''}
                    <span class="badge badge-cyan">${esc(item.category || 'Geral')}</span>
                    <span class="tiny mono muted news-source">${esc(item.source || 'Fonte')}</span>
                    ${relTime ? `<span class="tiny mono dim">· ${esc(relTime)}</span>` : ''}
                  </div>

                  ${href
                    ? `<a class="news-title" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a>`
                    : `<div class="news-title">${esc(item.title)}</div>`
                  }

                  ${item.snippet ? `<p class="news-snippet">${esc(item.snippet)}</p>` : ''}

                  <div class="news-actions">
                    ${href ? `<a class="btn btn-xs btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Ler ${icon('external', 11)}</a>` : ''}
                    <button type="button" class="btn btn-xs btn-ghost" data-action="news-save-diary" data-idx="${origIdx}" data-view="${briefView}" title="Salvar nos Cadernos">${icon('notebook', 12)} Caderno</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-action="news-save-idea" data-idx="${origIdx}" data-view="${briefView}" title="Salvar em Ideias">${icon('sparkles', 12)} Ideia</button>
                    <button type="button" class="btn btn-xs ${isPinned ? 'btn-cyan' : 'btn-ghost'}" data-action="news-pin-headline" data-idx="${origIdx}" data-view="${briefView}">${isPinned ? 'Fixado' : 'Fixar'}</button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="empty-state-box">
            <div class="small bold">Briefing ainda vazio</div>
            <p class="tiny muted">Toque em Atualizar para coletar as principais manchetes das suas categorias.</p>
            <div class="row-wrap mt-2">
              <button type="button" class="btn btn-sm btn-primary" data-action="news-fetch-real">${icon('refresh', 13)} Atualizar</button>
              <button type="button" class="btn btn-sm btn-ghost" data-action="news-open-gemini">Gemini ${icon('external', 12)}</button>
            </div>
          </div>
        `)
      }
    </section>

    <!-- Tópicos fixados (só expandido se houver itens, ou discreto) -->
    ${(news.items || []).length ? `
      <section class="panel">
        <div class="between mb-2">
          <div class="sec-title">Salvos (${news.items.length})</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="brief-add">+ Link</button>
        </div>

        <div class="grid-2">
          ${news.items.map(item => {
            const href = safeHref(item.url);
            return `
              <div class="card col" style="gap:5px">
                <div class="between">
                  <span class="tiny mono primary">${esc(item.category || 'Link')}</span>
                  <div class="row" style="gap:2px">
                    <button type="button" class="btn btn-icon" data-action="brief-edit" data-id="${esc(item.id)}" aria-label="Editar">${icon('edit', 13)}</button>
                    <button type="button" class="btn btn-icon danger" data-action="brief-del" data-id="${esc(item.id)}" aria-label="Excluir">${icon('trash', 13)}</button>
                  </div>
                </div>
                <strong class="small">${esc(item.title)}</strong>
                ${item.summary ? `<p class="tiny muted">${esc(item.summary)}</p>` : ''}
                ${href ? `<a class="tiny primary mono mt-1" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </section>
    ` : ''}
  `;
}

function openBriefingModal(item, render) {
  openModal(
    item ? 'Editar Link' : 'Salvar Link',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Título</label><input class="input" id="fb-t" value="${esc(item ? item.title : '')}"></div>
        <div class="field"><label class="label">Categoria</label><input class="input" id="fb-c" value="${esc(item ? item.category : 'Geral')}"></div>
      </div>
      <div class="field"><label class="label">Nota</label><textarea class="textarea" id="fb-s">${esc(item ? item.summary : '')}</textarea></div>
      <div class="field mb-0"><label class="label">URL</label><input class="input" id="fb-u" value="${esc(item ? item.url : '')}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fb-save">Salvar</button>`
  );

  document.getElementById('fb-save').onclick = () => {
    const title = document.getElementById('fb-t').value.trim();
    if (!title) return;
    const payload = {
      title,
      category: document.getElementById('fb-c').value.trim() || 'Geral',
      summary: document.getElementById('fb-s').value.trim(),
      url: document.getElementById('fb-u').value.trim()
    };
    if (item) Object.assign(item, payload);
    else state.news.items.unshift({ id: uid('br'), ...payload });
    saveState();
    closeModal();
    render();
  };
}

function resolveBriefItem(el) {
  const view = el.dataset.view === 'yesterday' ? 'yesterday' : 'today';
  const brief = view === 'yesterday' ? state.news.yesterdayBrief : state.news.todayBrief;
  return { brief, item: brief?.feedItems?.[Number(el.dataset.idx)] || null };
}

const CLICK_ACTIONS = {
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
  'news-refresh-wx': (_, render) => {
    liveWeatherState = { cityKey: '', loading: false, data: null, error: '' };
    loadLiveWeather(render);
  },
  'news-refresh-events': (_, render) => {
    state.news.todayEventsCache = { date: '', holidays: [], history: [] };
    ensureTodayCalendarEvents(render);
    toast('Atualizando...', '');
  },
  'news-brief-view': (el, render) => {
    state.news.briefView = el.dataset.view === 'yesterday' ? 'yesterday' : 'today';
    activeReaderCat = 'Todas';
    haptic('light');
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'news-reader-cat': (el, render) => {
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
    const { item } = resolveBriefItem(el);
    if (!item) return;
    const defaultBookId = state.diaryBooks?.[0]?.id || 'bk_diario';
    const today = todayISO();
    const bodyLines = [
      item.snippet || '',
      item.source ? `Fonte: ${item.source}` : '',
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
      tags: ['Briefing', item.category || 'Geral'].filter(Boolean),
      favorite: false
    });
    haptic('success');
    playSfx('pop');
    saveState();
    render();
    toast('Salvo nos Cadernos!', 'emerald');
  },
  'news-save-idea': (el, render) => {
    const { item } = resolveBriefItem(el);
    if (!item) return;
    state.ideaBank = state.ideaBank || [];
    state.ideaBank.unshift({
      id: uid('ct'),
      title: item.title,
      stage: 'Ideia',
      category: item.category || 'Briefing',
      notes: item.snippet || `Fonte: ${item.source || 'Briefing'}`,
      url: item.url || ''
    });
    haptic('success');
    playSfx('pop');
    saveState();
    render();
    toast('Salvo em Ideias (Foco → Projetos)!', 'emerald');
  },
  'news-pin-headline': (el, render) => {
    const { brief, item } = resolveBriefItem(el);
    if (!item) return;

    const key = (item.url || item.title || '').toLowerCase();
    const exists = (state.news.items || []).some(i => (i.url || i.title || '').toLowerCase() === key);
    if (exists) {
      toast('Já está nos Salvos!', '');
      return;
    }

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
    toast('Fixado nos Salvos!', 'emerald');
  },
  'news-cat-toggle': (el, render) => {
    const cat = el.dataset.cat;
    const list = state.news.selectedCategories || [];
    const idx = list.indexOf(cat);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(cat);
    state.news.selectedCategories = list;
    saveState();
    render();
  },
  'news-cat-add': (_, render) => openCategoriesModal(render),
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
  'news-open-gemini': () => {
    openGeminiWebWithPrompt(buildNewsBriefingPrompt(state.news.selectedCategories, state.userCity));
  },
  'news-clear-summary': (_, render) => {
    if (state.news.briefView === 'yesterday') state.news.yesterdayBrief = null;
    else {
      state.news.todayBrief = null;
      state.news.lastSummary = '';
      state.news.feedItems = [];
    }
    saveState();
    render();
  },
  'brief-add': (_, render) => openBriefingModal(null, render),
  'brief-edit': (el, render) => openBriefingModal(state.news.items.find(entry => entry.id === el.dataset.id), render),
  'brief-del': (el, render) => {
    const idx = state.news.items.findIndex(item => item.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.news.items.splice(idx, 1);
    saveState();
    render();
    toastUndo('Link removido.', () => {
      state.news.items.splice(Math.min(idx, state.news.items.length), 0, removed);
      saveState();
      render();
      toast('Link restaurado!', 'emerald');
    });
  }
};

export function handleNoticiasClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
