/**
 * Notícias: portais brasileiros por RSS, com data conferida.
 *
 * Caminho de cada feed: app Android busca direto (HTTP nativo, sem CORS) → rss2json → proxies de XML.
 * Temas livres e "Sua Cidade" usam a busca do Bing Notícias em RSS. O que for antigo é descartado,
 * porque alguns portais mantêm no ar feeds abandonados.
 */
import { logError } from './logger.js';
import { todayISO, fmtFullDateBR } from '../utils.js';

const G1 = 'https://g1.globo.com/rss/g1/';
const FEEDS = {
  'Geral': [G1, 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml'],
  'Tecnologia': [`${G1}tecnologia/`],
  'Economia': [`${G1}economia/`],
  'Mundo': [`${G1}mundo/`],
  'Ciência': ['https://feeds.folha.uol.com.br/ciencia/rss091.xml', 'https://olhardigital.com.br/ciencia-e-espaco/feed/'],
  'Concursos': ['https://www.concursosnobrasil.com/feed/'],
  'Esportes': ['https://ge.globo.com/rss/ge/'],
  'Games': ['https://br.ign.com/feed.xml'],
  'Cultura Pop & Fofocas': [`${G1}pop-arte/`],
  'Mercado & Carreira': [`${G1}trabalho-e-carreira/`]
};
const ALIASES = { 'TI & IA': 'Tecnologia' };
const QUERIES = {
  'Tecnologia': 'tecnologia inteligência artificial',
  'Política & Economia': 'política economia Brasil',
  'Cinema & Séries': 'filmes séries streaming',
  'Concursos': 'concurso público edital',
  'Geral': 'Brasil'
};

const PER_CATEGORY = 4;
const MAX_CATEGORIES = 8;
const MAX_AGE_DAYS = 7;

export const newsSearchFeed = (query) =>
  `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=pt-br&cc=br`;

/** Feeds a tentar para uma categoria, em ordem. */
export function feedsForCategory(cat, city = '') {
  if (cat === 'Sua Cidade') return city ? [newsSearchFeed(String(city).split(',')[0].trim())] : [];
  const key = ALIASES[cat] || cat;
  return [...(FEEDS[key] || []), newsSearchFeed(QUERIES[key] || key)];
}

/** "2026-12-25 18:14:00" (rss2json, em UTC) ou data RFC do RSS → ISO. '' se não der para ler. */
export function parseFeedDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const ts = Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? `${s.replace(' ', 'T')}Z` : s);
  return Number.isNaN(ts) ? '' : new Date(ts).toISOString();
}

export function isFresh(iso, now = Date.now(), maxDays = MAX_AGE_DAYS) {
  const ts = Date.parse(iso || '');
  return !Number.isNaN(ts) && now - ts <= maxDays * 86400000;
}

/** O Bing embrulha o endereço da matéria num redirecionador: devolve o endereço real. */
export function unwrapLink(url) {
  try {
    const u = new URL(url);
    const real = /(^|\.)bing\.com$/.test(u.hostname) ? u.searchParams.get('url') : '';
    return real || u.href;
  } catch (err) {
    return '';
  }
}

function plainText(raw, max = 170) {
  const txt = String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return txt.length > max ? `${txt.slice(0, max - 1).trim()}…` : txt;
}

function hostLabel(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (err) { return 'Notícias'; }
}

export function normalizeItem({ title, link, pubDate, description }) {
  const url = unwrapLink(String(link || '').trim());
  const cleanTitle = plainText(title, 220);
  if (!cleanTitle || !url) return null;
  const snippet = plainText(description);
  const repeats = snippet.toLowerCase().startsWith(cleanTitle.slice(0, 32).toLowerCase());
  return { title: cleanTitle, source: hostLabel(url), url, pubDate: parseFeedDate(pubDate), snippet: repeats ? '' : snippet };
}

function parseXml(xml) {
  if (!xml || !/<item[\s>]/.test(xml)) throw new Error('feed sem itens');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const text = (node, tag) => node.getElementsByTagName(tag)[0]?.textContent || '';
  return Array.from(doc.getElementsByTagName('item')).map((n) => normalizeItem({
    title: text(n, 'title'), link: text(n, 'link'), pubDate: text(n, 'pubDate') || text(n, 'dc:date'), description: text(n, 'description')
  }));
}

async function fetchWithTimeout(url, ms = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function viaNative(feed) {
  const http = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.CapacitorHttp : null;
  if (!http?.request) throw new Error('sem HTTP nativo');
  const res = await http.request({ url: feed, method: 'GET', responseType: 'text', connectTimeout: 8000, readTimeout: 8000 });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return parseXml(String(res.data || ''));
}

async function viaRss2Json(feed) {
  const data = await (await fetchWithTimeout(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feed)}`)).json();
  if (data.status !== 'ok' || !Array.isArray(data.items)) throw new Error('rss2json sem itens');
  return data.items.map(normalizeItem);
}

const viaProxy = (prefix) => async (feed) => parseXml(await (await fetchWithTimeout(prefix + encodeURIComponent(feed))).text());

const ROUTES = [
  viaNative,
  viaRss2Json,
  viaProxy('https://api.allorigins.win/raw?url='),
  viaProxy('https://api.codetabs.com/v1/proxy/?quest=')
];

/** Itens recentes de um feed, pelo primeiro caminho que responder. */
async function loadFeed(feed) {
  let lastErr = null;
  for (const route of ROUTES) {
    try {
      const items = (await route(feed)).filter((it) => it && isFresh(it.pubDate));
      // Respondeu, mas só com notícia velha: outro caminho traria o mesmo feed.
      return items.sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate));
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('feed indisponível');
}

async function loadCategory(cat, city) {
  for (const feed of feedsForCategory(cat, city)) {
    try {
      const items = await loadFeed(feed);
      if (items.length) return items;
    } catch (err) { logError(`news.js:${cat}`, err); }
  }
  throw new Error(`sem notícias recentes em ${cat}`);
}

async function loadFallback() {
  try {
    const list = await (await fetchWithTimeout('https://www.tabnews.com.br/api/v1/contents?page=1&per_page=8&strategy=relevant')).json();
    return (Array.isArray(list) ? list : []).map((a) => ({
      category: 'Tecnologia', title: a.title, source: 'TabNews', snippet: '', pubDate: a.published_at || '',
      url: `https://www.tabnews.com.br/${a.owner_username}/${a.slug}`
    })).filter((a) => a.title);
  } catch (err) {
    logError('news.js:reserva', err);
    return [];
  }
}

/** Busca as categorias escolhidas. Devolve { items, failedCategories, usedFallback }. */
export async function fetchLiveNewsDetailed(categories, city = '') {
  const wanted = (categories || []).filter((c) => c !== 'Clima' && (c !== 'Sua Cidade' || city)).slice(0, MAX_CATEGORIES);
  const cats = wanted.length ? wanted : ['Geral', 'Tecnologia', 'Economia', 'Mundo'];
  const results = await Promise.allSettled(cats.map((c) => loadCategory(c, city)));

  const seen = new Set();
  const items = [];
  const failedCategories = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') { failedCategories.push(cats[i]); return; }
    let taken = 0;
    for (const it of r.value) {
      const key = it.title.toLowerCase().slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ category: cats[i], ...it });
      if (++taken >= PER_CATEGORY) break;
    }
  });

  let usedFallback = false;
  if (!items.length) {
    items.push(...await loadFallback());
    usedFallback = items.length > 0;
  }
  items.sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
  return { items, failedCategories, usedFallback };
}

/** Resumo do dia montado com as manchetes baixadas. */
export function buildNewsSummary(items, city = '', weather = null) {
  const lines = [`${fmtFullDateBR(todayISO())}${city ? ` · ${city}` : ''}`];
  if (weather) lines.push(`${weather.icon} ${weather.temp}°C, ${weather.label}. Mín ${weather.min}°, máx ${weather.max}°, chuva ${weather.rainProb}%.`);
  const byCat = new Map();
  items.forEach((it) => byCat.set(it.category, [...(byCat.get(it.category) || []), it]));
  byCat.forEach((list, cat) => {
    lines.push('', `▸ ${cat.toUpperCase()}`, ...list.slice(0, 3).map((it) => `  • ${it.title} (${it.source})`));
  });
  return lines.join('\n');
}
