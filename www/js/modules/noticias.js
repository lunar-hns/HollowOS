import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtFullDateBR, nowHHMM, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import {
  hasGeminiKey,
  fetchLiveNewsForCategories,
  buildInAppNewsSummary,
  openGeminiWebWithPrompt,
  buildNewsBriefingPrompt
} from '../services/ai.js';
import { fetchCurrentWeather, detectCurrentCity, fetchTodayCalendarEvents } from '../services/weather.js';

const DEFAULT_NEWS_CATEGORIES = [
  'TI & IA',
  'Games',
  'Cultura Pop & Fofocas',
  'Política & Economia',
  'Sua Cidade',
  'Clima',
  'Esportes',
  'Ciência',
  'Cinema & Séries',
  'Mercado & Carreira'
];

let liveWeatherState = { cityKey: '', loading: false, data: null, error: '' };
let fetchingNews = false;
let fetchingCalendar = false;
let schedulerStarted = false;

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

export async function runNewsBriefingFetch({ silent = false, render = () => {} } = {}) {
  if (fetchingNews) return false;
  fetchingNews = true;
  if (!silent) render();

  try {
    const today = todayISO();
    const items = await fetchLiveNewsForCategories(state.news.selectedCategories, state.userCity);
    const summary = await buildInAppNewsSummary(items, state.userCity, liveWeatherState.data);

    // Rotaciona o resumo de um dia anterior para "Ontem" antes de gravar o de hoje
    if (state.news.todayBrief && state.news.todayBrief.date && state.news.todayBrief.date !== today) {
      state.news.yesterdayBrief = state.news.todayBrief;
    }

    const briefObj = {
      date: today,
      fetchAt: nowHHMM(),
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
      playSfx('complete');
      toast(hasGeminiKey() ? 'Resumo gerado com IA + manchetes reais!' : `${items.length} manchetes reais salvas!`, 'emerald');
    }
    return true;
  } catch (err) {
    if (!silent) toast(err.message || 'Falha ao buscar notícias.', 'rose');
    return false;
  } finally {
    fetchingNews = false;
    render();
  }
}

/**
 * Roda automaticamente às 06:00 (ou na primeira abertura após 06:00) uma vez por dia,
 * preservando o briefing de ontem em `yesterdayBrief` e buscando também os eventos do dia.
 */
export function startDailyNewsScheduler(render) {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const checkMorningAuto = () => {
    const today = todayISO();
    const hour = new Date().getHours();
    const targetHour = Number(state.news.autoBriefHour ?? 6);

    // Sempre garante eventos & efemérides do dia
    if (state.news.todayEventsCache?.date !== today) {
      ensureTodayCalendarEvents(render);
    }

    // Rotaciona todayBrief antigo -> yesterdayBrief mesmo antes das 6h
    if (state.news.todayBrief?.date && state.news.todayBrief.date !== today) {
      state.news.yesterdayBrief = state.news.todayBrief;
      state.news.todayBrief = null;
      saveState({ notify: false });
    }

    // Dispara auto-briefing das 06:00 se ainda não rodou hoje e houver internet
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

/* -------------------- RENDER: CLIMA COMPLETO + EVENTOS DO DIA -------------------- */
function renderRichWeatherAndDayEvents(render) {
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

  return `
    <div class="grid-2 mb-3">
      <!-- CLIMA DETALHADO -->
      <section class="panel" style="margin-bottom:0">
        <div class="between" style="align-items:flex-start">
          <div>
            <div class="sec-kicker">Previsão do Tempo · Ao Vivo</div>
            <div class="sec-title">
              ${icon('mapPin', 14)}
              <span>${city ? esc(wx?.city || city) : 'Defina sua cidade'}</span>
              ${wx ? `<span class="mono primary" style="margin-left:6px">${wx.icon} ${wx.temp}°C</span>` : ''}
            </div>
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs btn-cyan" data-action="news-detect-city">${icon('mapPin', 12)} GPS</button>
            ${city ? `<button type="button" class="btn btn-xs btn-ghost" data-action="news-refresh-wx" aria-label="Atualizar clima">${icon('refresh', 12)}</button>` : ''}
          </div>
        </div>

        ${wx ? `
          <div class="tiny bold mt-2">${esc(wx.label)} · Sensação ${wx.feelsLike}°C</div>
          <div class="tiny muted mt-1">${esc(wx.tip)}</div>

          <div class="grid-4 mt-2" style="gap:6px">
            <div class="card" style="padding:7px 8px;text-align:center">
              <div class="tiny dim">Mín / Máx</div>
              <div class="tiny mono bold">${wx.min}° / ${wx.max}°</div>
            </div>
            <div class="card" style="padding:7px 8px;text-align:center">
              <div class="tiny dim">Chuva</div>
              <div class="tiny mono bold ${wx.rainProb >= 45 ? 'amber' : 'primary'}">${wx.rainProb}%</div>
            </div>
            <div class="card" style="padding:7px 8px;text-align:center">
              <div class="tiny dim">Umidade</div>
              <div class="tiny mono bold">${wx.humidity}%</div>
            </div>
            <div class="card" style="padding:7px 8px;text-align:center">
              <div class="tiny dim">UV / Vento</div>
              <div class="tiny mono bold">${wx.uvMax} · ${wx.wind}km/h</div>
            </div>
          </div>

          ${wx.periods?.length ? `
            <div class="grid-3 mt-2" style="gap:6px">
              ${wx.periods.map(p => `
                <div class="card between" style="padding:6px 8px">
                  <span class="tiny dim">${p.label}</span>
                  <span class="tiny mono bold">${p.icon} ${p.temp}° <span class="dim">${p.rain}%</span></span>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <div class="between tiny dim mono mt-2" style="padding-top:6px;border-top:1px solid var(--border-soft)">
            <span>☀ ${esc(wx.sunrise || '--:--')} · ☾ ${esc(wx.sunset || '--:--')} · UV ${esc(wx.uvLabel)}</span>
            ${wx.tomorrow ? `<span>Amanhã: ${wx.tomorrow.icon} ${wx.tomorrow.min}°/${wx.tomorrow.max}°</span>` : ''}
          </div>
        ` : `
          <div class="tiny dim mt-2">${city ? (liveWeatherState.loading ? 'Consultando clima completo...' : esc(liveWeatherState.error || 'Atualize para ver a previsão.')) : 'Salve sua cidade abaixo para clima por período, umidade, UV e notícias locais.'}</div>
        `}

        <div class="row mt-2">
          <input class="input flex-1" id="news-city-inp" value="${esc(city)}" placeholder="Sua cidade (ex: Curitiba, São Paulo)">
          <button type="button" class="btn btn-xs btn-ghost" data-action="news-save-city">Salvar</button>
        </div>
      </section>

      <!-- EVENTOS, FERIADOS & HOJE NA HISTÓRIA -->
      <section class="panel" style="margin-bottom:0">
        <div class="between mb-2">
          <div>
            <div class="sec-kicker">Agenda Automática · ${fmtFullDateBR(today)}</div>
            <div class="sec-title">O que acontece hoje</div>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="news-refresh-events" title="Recarregar eventos do dia">${icon('refresh', 12)}</button>
        </div>

        <div class="col" style="gap:6px">
          ${myTodayEvents.map(ev => `
            <div class="card" style="padding:8px 10px;border-color:var(--primary-line);background:var(--primary-soft)">
              <div class="between">
                <span class="badge badge-cyan">Seu Evento</span>
                ${ev.time ? `<span class="tiny mono primary">${esc(ev.time)}</span>` : ''}
              </div>
              <div class="small bold mt-1">${esc(ev.title)}</div>
              ${ev.placeName ? `<div class="tiny muted">${esc(ev.placeName)}</div>` : ''}
            </div>
          `).join('')}

          ${(cal.holidays || []).length ? `
            <div class="card" style="padding:8px 10px;border-color:var(--warn-line);background:var(--warn-soft)">
              <div class="tiny mono amber bold">DATA COMEMORATIVA / FERIADO</div>
              ${cal.holidays.map(h => `<div class="small bold mt-1">${esc(h)}</div>`).join('')}
            </div>
          ` : `
            <div class="card" style="padding:8px 10px">
              <div class="tiny dim">Nenhum feriado nacional ou data especial cadastrada para hoje.</div>
            </div>
          `}

          ${(cal.history || []).length ? `
            <div class="card col" style="padding:8px 10px;gap:5px">
              <div class="tiny mono muted bold">HOJE NA HISTÓRIA</div>
              ${cal.history.map(h => `
                <div class="tiny muted" style="line-height:1.45">
                  ${h.year ? `<strong class="mono primary">${esc(h.year)}</strong> — ` : ''}${esc(h.text)}
                </div>
              `).join('')}
            </div>
          ` : (fetchingCalendar ? `<div class="tiny dim">Buscando efemérides do dia...</div>` : '')}
        </div>
      </section>
    </div>
  `;
}

export function renderNoticiasSection(render) {
  const news = state.news;
  const selected = news.selectedCategories || [];
  const allCats = Array.from(new Set([...DEFAULT_NEWS_CATEGORIES, ...(news.customCategories || [])]));
  const briefView = news.briefView === 'yesterday' && news.yesterdayBrief ? 'yesterday' : 'today';
  const activeBrief = briefView === 'yesterday' ? news.yesterdayBrief : news.todayBrief;
  const feedItems = activeBrief?.feedItems || [];
  const pinnedUrls = new Set((news.items || []).map(i => (i.url || i.title || '').toLowerCase()));

  return `
    ${renderRichWeatherAndDayEvents(render)}

    <!-- BRIEFING AUTOMÁTICO ÀS 06:00 (HOJE & ONTEM) -->
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Auto-briefing diário às 06:00 · ${fmtFullDateBR(activeBrief?.date || todayISO())}${activeBrief?.fetchAt ? ` · ${esc(activeBrief.fetchAt)}` : ''}</div>
          <div class="sec-title">Notícias & Assuntos do Dia</div>
          <div class="sec-sub">Salva automaticamente o briefing de Hoje e Ontem. Clique em <strong>Fixar</strong> em qualquer manchete para guardar abaixo.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="news-fetch-real" ${fetchingNews ? 'disabled' : ''}>
            ${icon('sparkles', 13)} ${fetchingNews ? 'Buscando...' : 'Atualizar Agora'}
          </button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="news-open-gemini" title="Abrir prompt pronto no Gemini Web">Gemini Web ${icon('external', 12)}</button>
        </div>
      </div>

      <div class="between mb-3" style="flex-wrap:wrap;gap:8px">
        <div class="row" style="gap:4px">
          <button type="button" class="btn btn-xs ${briefView === 'today' ? 'btn-primary' : 'btn-ghost'}" data-action="news-brief-view" data-view="today">
            Hoje ${news.todayBrief ? `(${news.todayBrief.feedItems?.length || 0})` : ''}
          </button>
          <button type="button" class="btn btn-xs ${briefView === 'yesterday' ? 'btn-primary' : 'btn-ghost'}" data-action="news-brief-view" data-view="yesterday" ${!news.yesterdayBrief ? 'disabled' : ''}>
            Ontem ${news.yesterdayBrief ? `(${news.yesterdayBrief.feedItems?.length || 0})` : '(sem registro)'}
          </button>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="news-cat-add">+ Categoria</button>
      </div>

      <div class="row-wrap mb-3">
        ${allCats.map(cat => {
          const active = selected.includes(cat);
          return `
            <button
              type="button"
              class="btn btn-xs ${active ? 'btn-cyan' : 'btn-ghost'}"
              data-action="news-cat-toggle"
              data-cat="${esc(cat)}"
              aria-pressed="${active}"
            >${esc(cat)}</button>
          `;
        }).join('')}
      </div>

      ${activeBrief?.summary ? `
        <div class="card mb-3">
          <div class="between mb-2">
            <span class="mono tiny primary">RESUMO · ${briefView === 'yesterday' ? 'ONTEM' : 'HOJE'} (${esc(fmtFullDateBR(activeBrief.date || todayISO()))})</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="news-clear-summary">Limpar</button>
          </div>
          <div class="small muted" style="white-space:pre-line;line-height:1.6">${esc(activeBrief.summary)}</div>
        </div>
      ` : ''}

      ${feedItems.length ? `
        <div class="label">Manchetes (${feedItems.length})</div>
        <div class="grid-2">
          ${feedItems.map((item, idx) => {
            const isPinned = pinnedUrls.has((item.url || item.title || '').toLowerCase());
            const href = safeHref(item.url);
            return `
              <div class="card col" style="gap:6px">
                <div class="between">
                  <span class="badge badge-cyan">${esc(item.category)}</span>
                  <div class="row" style="gap:6px">
                    <span class="tiny dim mono">${esc(item.source)}</span>
                    <button
                      type="button"
                      class="btn btn-xs ${isPinned ? 'btn-primary' : 'btn-ghost'}"
                      data-action="news-pin-headline"
                      data-idx="${idx}"
                      data-view="${briefView}"
                      title="Salvar nos Tópicos Fixados abaixo"
                    >${isPinned ? '✓ Fixado' : '📌 Fixar'}</button>
                  </div>
                </div>
                ${href
                  ? `<a class="small bold" style="color:var(--text);text-decoration:none" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ↗</a>`
                  : `<div class="small bold">${esc(item.title)}</div>`
                }
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="card">
          <p class="small muted">${fetchingNews ? 'Coletando manchetes reais de hoje...' : 'Clique em "Atualizar Agora" para buscar as manchetes de hoje (ou aguarde a coleta automática diária às 06:00).'}</p>
        </div>
      `}
    </section>

    <section class="panel">
      <div class="between mb-2">
        <div class="sec-title">Links & Tópicos Fixados (${(news.items || []).length})</div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="brief-add">+ Fixar Manual</button>
      </div>

      <div class="grid-2">
        ${(news.items || []).map(item => {
          const href = safeHref(item.url);
          return `
            <div class="card">
              <div class="between">
                <div>
                  ${item.category ? `<span class="tiny mono primary">${esc(item.category)}</span> ` : ''}
                  <strong class="small">${esc(item.title)}</strong>
                </div>
                <div class="row" style="gap:2px">
                  <button type="button" class="btn btn-icon" data-action="brief-edit" data-id="${esc(item.id)}" aria-label="Editar">${icon('edit', 13)}</button>
                  <button type="button" class="btn btn-icon danger" data-action="brief-del" data-id="${esc(item.id)}" aria-label="Excluir">${icon('trash', 13)}</button>
                </div>
              </div>
              ${item.summary ? `<p class="tiny muted mt-1">${esc(item.summary)}</p>` : ''}
              ${href ? `<a class="tiny primary mono mt-1" style="display:inline-block" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>` : ''}
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhum tópico fixado ainda. Use o botão 📌 Fixar em qualquer manchete acima!</p>`}
      </div>
    </section>
  `;
}

function openBriefingModal(item, render) {
  openModal(
    item ? 'Editar Tópico' : 'Novo Tópico / Link',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Título</label><input class="input" id="fb-t" value="${esc(item ? item.title : '')}"></div>
        <div class="field"><label class="label">Categoria</label><input class="input" id="fb-c" value="${esc(item ? item.category : 'Geral')}"></div>
      </div>
      <div class="field"><label class="label">Nota</label><textarea class="textarea" id="fb-s">${esc(item ? item.summary : '')}</textarea></div>
      <div class="field mb-0"><label class="label">Link opcional</label><input class="input" id="fb-u" value="${esc(item ? item.url : '')}"></div>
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
    toast('Atualizando eventos do dia...', '');
  },
  'news-brief-view': (el, render) => {
    state.news.briefView = el.dataset.view === 'yesterday' ? 'yesterday' : 'today';
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'news-pin-headline': (el, render) => {
    const view = el.dataset.view === 'yesterday' ? 'yesterday' : 'today';
    const brief = view === 'yesterday' ? state.news.yesterdayBrief : state.news.todayBrief;
    const item = brief?.feedItems?.[Number(el.dataset.idx)];
    if (!item) return;

    const key = (item.url || item.title || '').toLowerCase();
    const exists = (state.news.items || []).some(i => (i.url || i.title || '').toLowerCase() === key);
    if (exists) {
      toast('Essa manchete já está nos Tópicos Fixados!', '');
      return;
    }

    state.news.items.unshift({
      id: uid('br'),
      category: item.category || 'Notícia',
      title: item.title,
      summary: `Salvo de ${item.source || 'Briefing'} (${fmtFullDateBR(brief.date || todayISO())})`,
      url: item.url || ''
    });
    playSfx('pop');
    saveState();
    render();
    toast('Manchete salva nos Tópicos Fixados!', 'emerald');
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
  'news-cat-add': (_, render) => {
    openModal(
      'Nova Categoria',
      `<input class="input" id="fnc-cat" placeholder="Ex: Fórmula 1, Música, Cripto, Concursos">`,
      `<button type="button" class="btn btn-primary" id="fnc-save">Adicionar</button>`
    );
    document.getElementById('fnc-save').onclick = () => {
      const cat = document.getElementById('fnc-cat').value.trim();
      if (!cat) return;
      state.news.customCategories = state.news.customCategories || [];
      if (!state.news.customCategories.includes(cat)) state.news.customCategories.push(cat);
      if (!state.news.selectedCategories.includes(cat)) state.news.selectedCategories.push(cat);
      saveState();
      closeModal();
      render();
    };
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
    toast('Coletando notícias reais de hoje...', '');
    await runNewsBriefingFetch({ silent: false, render });
  },
  'news-open-gemini': () => {
    const inp = document.getElementById('news-city-inp');
    if (inp && inp.value.trim() !== state.userCity) {
      state.userCity = inp.value.trim();
      saveState();
    }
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
    state.news.items = state.news.items.filter(item => item.id !== el.dataset.id);
    saveState();
    render();
  }
};

export function handleNoticiasClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
