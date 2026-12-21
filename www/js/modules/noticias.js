import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtFullDateBR, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import {
  hasGeminiKey,
  callGeminiAPI,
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

let liveWeatherState = {
  cityKey: '',
  loading: false,
  data: null,
  error: ''
};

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

  return `
    <!-- CIDADE ATUAL & CLIMA AO VIVO -->
    <section class="panel">
      <div class="between" style="align-items:flex-start">
        <div>
          <div class="sec-kicker">Localização & Clima ao Vivo</div>
          <div class="sec-title">
            ${city ? `📍 ${esc(wx?.city || city)}` : 'Defina sua cidade atual'}
          </div>
          ${wx ? `
            <div class="row-wrap mt-2">
              <span class="mono bold primary" style="font-size:20px">${wx.icon} ${wx.temp}°C</span>
              <span class="small muted">${esc(wx.label)} · Mín ${wx.min}° / Máx ${wx.max}° · Chuva ${wx.rainProb}% · Vento ${wx.wind} km/h</span>
            </div>
          ` : (city ? `<div class="tiny muted mt-1">${liveWeatherState.loading ? 'Consultando clima...' : esc(liveWeatherState.error || 'Toque em atualizar para ver o clima.')}</div>` : `<div class="tiny muted mt-1">Usada no clima ao vivo, no resumo de notícias locais e na previsão dos seus encontros.</div>`)}
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-action="news-detect-city">📍 Detectar GPS</button>
          ${city ? `<button type="button" class="btn btn-xs btn-ghost" data-action="news-refresh-wx">↻ Clima</button>` : ''}
        </div>
      </div>

      <div class="row mt-3">
        <input class="input flex-1" id="news-city-inp" value="${esc(city)}" placeholder="Digite sua cidade (ex: Curitiba, São Paulo, Belo Horizonte)">
        <button type="button" class="btn btn-sm btn-primary" data-action="news-save-city">Salvar cidade</button>
      </div>
    </section>

    <!-- BRIEFING GEMINI -->
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Briefing Inteligente · ${fmtFullDateBR(todayISO())}</div>
          <div class="sec-title">Notícias & Assuntos do Dia</div>
          <div class="sec-sub">Escolha seus temas e clique para o Gemini resumir notícias, fofocas online, clima e puxadores de assunto.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="news-open-gemini">✨ Resumo no Gemini ↗</button>
          ${hasGeminiKey()
            ? `<button type="button" class="btn btn-sm btn-cyan" data-action="news-gen-api">⚡ Gerar aqui</button>`
            : ''
          }
        </div>
      </div>

      <div class="between mb-2">
        <div class="label mb-0">Categorias ativas (${selected.length})</div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="news-cat-add">+ Categoria</button>
      </div>
      <div class="row-wrap mb-3">
        ${allCats.map(cat => {
          const active = selected.includes(cat);
          return `
            <button
              type="button"
              class="btn btn-xs ${active ? 'btn-primary' : 'btn-ghost'}"
              data-action="news-cat-toggle"
              data-cat="${esc(cat)}"
              aria-pressed="${active}"
            >${active ? '✓ ' : ''}${esc(cat)}</button>
          `;
        }).join('')}
      </div>

      ${news.lastSummary ? `
        <div class="card mt-3">
          <div class="between mb-2">
            <span class="mono tiny primary">RESUMO GERADO EM ${esc(fmtFullDateBR(news.lastSummaryDate || todayISO()))}</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="news-clear-summary">Limpar</button>
          </div>
          <div class="small muted" style="white-space:pre-line;line-height:1.6">${esc(news.lastSummary)}</div>
        </div>
      ` : ''}
    </section>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Notas & Links salvos</div>
          <div class="sec-title">Tópicos Fixados</div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-action="brief-add">+ Tópico</button>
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
                  <button type="button" class="btn btn-icon" data-action="brief-edit" data-id="${esc(item.id)}" aria-label="Editar tópico">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="brief-del" data-id="${esc(item.id)}" aria-label="Excluir tópico">✕</button>
                </div>
              </div>
              <p class="small muted mt-1">${esc(item.summary)}</p>
              ${href
                ? `<a class="tiny primary mono mt-2" style="display:inline-block" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>`
                : ''
              }
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhum tópico fixado.</p>`}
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
      <div class="field"><label class="label">Resumo / Nota</label><textarea class="textarea" id="fb-s">${esc(item ? item.summary : '')}</textarea></div>
      <div class="field mb-0"><label class="label">Link opcional (https://...)</label><input class="input" id="fb-u" value="${esc(item ? item.url : '')}"></div>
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
    toast('Detectando sua cidade...', '');
    try {
      const detected = await detectCurrentCity();
      state.userCity = detected.displayName;
      liveWeatherState = { cityKey: '', loading: false, data: null, error: '' };
      saveState();
      render();
      loadLiveWeather(render);
      toast(`Cidade detectada: ${detected.displayName}`, 'emerald');
    } catch (err) {
      toast(err.message || 'Não foi possível detectar via GPS.', 'amber');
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
      'Nova Categoria de Notícias',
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
  'news-open-gemini': () => {
    const inp = document.getElementById('news-city-inp');
    if (inp && inp.value.trim() !== state.userCity) {
      state.userCity = inp.value.trim();
      saveState();
    }
    const prompt = buildNewsBriefingPrompt(state.news.selectedCategories, state.userCity);
    openGeminiWebWithPrompt(prompt, 'Prompt do resumo de notícias copiado! Cole no Gemini.');
  },
  'news-gen-api': async (_, render) => {
    const inp = document.getElementById('news-city-inp');
    if (inp && inp.value.trim() !== state.userCity) {
      state.userCity = inp.value.trim();
      saveState();
    }
    const prompt = buildNewsBriefingPrompt(state.news.selectedCategories, state.userCity);
    toast('Gerando resumo do dia com Gemini...', '');
    try {
      const summary = await callGeminiAPI(prompt, { expectJson: false, useSearch: true });
      state.news.lastSummary = summary;
      state.news.lastSummaryDate = todayISO();
      saveState();
      render();
      toast('Resumo do dia pronto!', 'emerald');
    } catch (err) {
      toast(err.message || 'Falha ao gerar resumo.', 'rose');
    }
  },
  'news-clear-summary': (_, render) => {
    state.news.lastSummary = '';
    saveState();
    render();
  },
  'brief-add': (_, render) => openBriefingModal(null, render),
  'brief-edit': (el, render) => {
    const item = state.news.items.find(entry => entry.id === el.dataset.id);
    openBriefingModal(item, render);
  },
  'brief-del': (el, render) => {
    state.news.items = state.news.items.filter(item => item.id !== el.dataset.id);
    saveState();
    render();
  }
};

export function handleNoticiasClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
