import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtFullDateBR, nowHHMM, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import {
  hasGeminiKey,
  fetchLiveNewsForCategories,
  buildInAppNewsSummary,
  openGeminiWebWithPrompt,
  buildNewsBriefingPrompt
} from '../services/ai.js';
import { fetchCurrentWeather, detectCurrentCity } from '../services/weather.js';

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

export function renderNoticiasSection(render) {
  const news = state.news;
  const selected = news.selectedCategories || [];
  const allCats = Array.from(new Set([...DEFAULT_NEWS_CATEGORIES, ...(news.customCategories || [])]));
  const city = String(state.userCity || '').trim();

  if (city && liveWeatherState.cityKey !== city.toLowerCase() && !liveWeatherState.loading) {
    setTimeout(() => loadLiveWeather(render), 20);
  }

  const wx = liveWeatherState.data;
  const feedItems = news.feedItems || [];

  return `
    <!-- CIDADE ATUAL & CLIMA -->
    <section class="panel">
      <div class="between" style="align-items:center">
        <div>
          <div class="sec-kicker">Clima & Cidade Atual</div>
          <div class="sec-title">
            ${icon('mapPin', 14)}
            <span>${city ? esc(wx?.city || city) : 'Defina sua cidade'}</span>
            ${wx ? `<span class="mono primary" style="margin-left:6px">${wx.icon} ${wx.temp}°C</span>` : ''}
          </div>
          ${wx
            ? `<div class="tiny muted mt-1">${esc(wx.label)} · Mín ${wx.min}° / Máx ${wx.max}° · Chuva ${wx.rainProb}% · Vento ${wx.wind} km/h</div>`
            : `<div class="tiny dim mt-1">${city ? (liveWeatherState.loading ? 'Consultando clima...' : esc(liveWeatherState.error || 'Atualize para ver o clima.')) : 'Usada para notícias locais, clima ao vivo e previsão dos seus eventos.'}</div>`
          }
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-action="news-detect-city">${icon('mapPin', 12)} GPS</button>
          ${city ? `<button type="button" class="btn btn-xs btn-ghost" data-action="news-refresh-wx">${icon('refresh', 12)} Clima</button>` : ''}
        </div>
      </div>

      <div class="row mt-2">
        <input class="input flex-1" id="news-city-inp" value="${esc(city)}" placeholder="Sua cidade (ex: Curitiba, São Paulo, Rio de Janeiro)">
        <button type="button" class="btn btn-sm btn-ghost" data-action="news-save-city">Salvar</button>
      </div>
    </section>

    <!-- BRIEFING REAL DENTRO DO APP -->
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Briefing ao vivo · ${fmtFullDateBR(todayISO())}${news.lastFetchAt ? ` · ${esc(news.lastFetchAt)}` : ''}</div>
          <div class="sec-title">Notícias & Assuntos do Dia</div>
          <div class="sec-sub">Busca manchetes reais de hoje direto aqui no app${hasGeminiKey() ? ' e sintetiza com Gemini IA' : ' (adicione sua chave Gemini gratuita em Config para resumo com IA)'}.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="news-fetch-real" ${fetchingNews ? 'disabled' : ''}>
            ${icon('sparkles', 13)} ${fetchingNews ? 'Buscando...' : 'Gerar Resumo Aqui'}
          </button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="news-open-gemini" title="Abrir prompt pronto no Gemini Web">Gemini Web ${icon('external', 12)}</button>
        </div>
      </div>

      <div class="between mb-1">
        <span class="label mb-0">Categorias (${selected.length})</span>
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

      ${news.lastSummary ? `
        <div class="card mb-3">
          <div class="between mb-2">
            <span class="mono tiny primary">RESUMO DO DIA (${esc(fmtFullDateBR(news.lastSummaryDate || todayISO()))})</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="news-clear-summary">Limpar</button>
          </div>
          <div class="small muted" style="white-space:pre-line;line-height:1.6">${esc(news.lastSummary)}</div>
        </div>
      ` : ''}

      ${feedItems.length ? `
        <div class="label">Manchetes Coletadas (${feedItems.length})</div>
        <div class="grid-2">
          ${feedItems.map(item => `
            <a class="card col" style="text-decoration:none;gap:4px" href="${esc(safeHref(item.url) || '#')}" target="_blank" rel="noopener noreferrer">
              <div class="between">
                <span class="badge badge-cyan">${esc(item.category)}</span>
                <span class="tiny dim mono">${esc(item.source)}</span>
              </div>
              <div class="small bold" style="color:var(--text)">${esc(item.title)}</div>
            </a>
          `).join('')}
        </div>
      ` : ''}
    </section>

    <section class="panel">
      <div class="between mb-2">
        <div class="sec-title">Links & Tópicos Fixados</div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="brief-add">+ Fixar</button>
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
              <p class="tiny muted mt-1">${esc(item.summary)}</p>
              ${href ? `<a class="tiny primary mono mt-1" style="display:inline-block" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>` : ''}
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhum tópico fixado.</p>`}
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
    fetchingNews = true;
    render();
    toast('Coletando notícias reais de hoje...', '');

    try {
      const items = await fetchLiveNewsForCategories(state.news.selectedCategories, state.userCity);
      const summary = await buildInAppNewsSummary(items, state.userCity, liveWeatherState.data);
      state.news.feedItems = items;
      state.news.lastSummary = summary;
      state.news.lastSummaryDate = todayISO();
      state.news.lastFetchAt = nowHHMM();
      saveState();
      toast(hasGeminiKey() ? 'Resumo gerado com IA + manchetes reais!' : `${items.length} manchetes reais carregadas!`, 'emerald');
    } catch (err) {
      toast(err.message || 'Falha ao buscar notícias.', 'rose');
    } finally {
      fetchingNews = false;
      render();
    }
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
    state.news.lastSummary = '';
    state.news.feedItems = [];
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
