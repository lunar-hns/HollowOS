/**
 * Notícias & Explorar Criativo:
 * - Portais brasileiros verificados por RSS (BBC Brasil, Canaltech, Tecnoblog, Agência Brasil,
 *   Folha Ciência, Olhar Digital, G1, IGN Brasil, ge.globo) com busca paralela e curadoria.
 * - Busca local inteligente para "Sua Cidade".
 * - Galeria "Explorar Criativo" (ArtStation, DeviantArt, Colossal, Abduzeedo, Designboom,
 *   80 Level, BlenderNation e Bandcamp Daily) com imagens e link original.
 */
import { logError } from './logger.js';
import { todayISO, fmtFullDateBR, safeImageUrl } from '../utils.js';

const G1 = 'https://g1.globo.com/rss/g1/';
const FEEDS = {
  'Geral': [
    'https://feeds.bbci.co.uk/portuguese/rss.xml',
    'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml',
    G1
  ],
  'Tecnologia': [
    `${G1}tecnologia/`,
    'https://canaltech.com.br/rss/',
    'https://tecnoblog.net/feed/'
  ],
  'Economia': [
    `${G1}economia/`,
    'https://feeds.bbci.co.uk/portuguese/rss.xml'
  ],
  'Mundo': [
    'https://feeds.bbci.co.uk/portuguese/rss.xml',
    `${G1}mundo/`
  ],
  'Ciência': [
    'https://feeds.folha.uol.com.br/ciencia/rss091.xml',
    'https://olhardigital.com.br/ciencia-e-espaco/feed/',
    'https://feeds.bbci.co.uk/portuguese/rss.xml'
  ],
  'Concursos': ['https://www.concursosnobrasil.com/feed/'],
  'Esportes': ['https://ge.globo.com/rss/ge/'],
  'Games': ['https://br.ign.com/feed.xml', `${G1}pop-arte/`],
  'Cultura Pop & Fofocas': [`${G1}pop-arte/`],
  'Mercado & Carreira': [`${G1}trabalho-e-carreira/`]
};

export const CREATIVE_FEEDS = {
  artes: [
    { name: 'ArtStation', url: 'https://www.artstation.com/artwork.rss' },
    { name: 'DeviantArt', url: 'https://backend.deviantart.com/rss.xml?q=sort%3Apopular&type=deviation' },
    { name: 'Colossal', url: 'https://www.thisiscolossal.com/feed/' }
  ],
  design: [
    { name: 'Abduzeedo', url: 'https://abduzeedo.com/rss.xml' },
    { name: 'Designboom', url: 'https://www.designboom.com/feed/' }
  ],
  '3d': [
    { name: '80 Level', url: 'https://80.lv/feed/' },
    { name: 'BlenderNation', url: 'https://www.blendernation.com/feed/' }
  ],
  musica: [
    { name: 'Bandcamp Daily', url: 'https://daily.bandcamp.com/feed' }
  ]
};

const ALIASES = { 'TI & IA': 'Tecnologia' };
const QUERIES = {
  'Tecnologia': 'tecnologia inteligência artificial',
  'Política & Economia': 'política economia Brasil',
  'Cinema & Séries': 'filmes séries streaming',
  'Concursos': 'concurso público edital',
  'Geral': 'Brasil'
};

const PER_CATEGORY = 8;
const MAX_CATEGORIES = 10;
const MAX_AGE_DAYS = 7;

export const newsSearchFeed = (query) =>
  `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=pt-br&cc=br`;

/** Feeds a tentar para uma categoria, em ordem. */
export function feedsForCategory(cat, city = '') {
  if (cat === 'Sua Cidade') {
    const cleanCity = String(city || '').split(',')[0].trim();
    return cleanCity
      ? [newsSearchFeed(`${cleanCity} notícias`), newsSearchFeed(`${cleanCity} cultura eventos`)]
      : [];
  }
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

/** Extrai a melhor imagem HTTPS encontrada em description/enclosure/thumbnail de um item RSS. */
export function extractFeedImage(raw = {}) {
  const candidates = [
    raw.image,
    raw.thumbnail,
    raw.enclosure?.link,
    raw.enclosure?.url
  ];
  const html = String(raw.description || '') + ' ' + String(raw.content || '');
  const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch?.[1]) candidates.push(imgMatch[1]);
  const rawUrlMatch = html.match(/https:\/\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>]*)?/i);
  if (rawUrlMatch?.[0]) candidates.push(rawUrlMatch[0]);

  for (const c of candidates) {
    const clean = safeImageUrl(String(c || '').replace(/&amp;/gi, '&').trim());
    if (clean && /^https:\/\//i.test(clean)) return clean;
  }
  return '';
}

export function normalizeItem({ title, link, pubDate, description, content, thumbnail, enclosure, image }) {
  const url = unwrapLink(String(link || '').trim());
  const cleanTitle = plainText(title, 220);
  if (!cleanTitle || !url) return null;
  const snippet = plainText(description);
  const repeats = snippet.toLowerCase().startsWith(cleanTitle.slice(0, 32).toLowerCase());
  const img = extractFeedImage({ image, thumbnail, enclosure, description, content });
  return {
    title: cleanTitle,
    source: hostLabel(url),
    url,
    pubDate: parseFeedDate(pubDate),
    snippet: repeats ? '' : snippet,
    ...(img ? { image: img } : {})
  };
}

/** Pontuação heurística para priorizar notícias relevantes, recentes, com imagem e da cidade. */
export function scoreNewsItem(item = {}, city = '', now = Date.now()) {
  let score = 0;
  const ts = Date.parse(item.pubDate || '');
  if (!Number.isNaN(ts)) {
    const ageHours = Math.max(0, (now - ts) / 3600000);
    score += Math.max(0, 48 - ageHours * 0.4);
  }
  if (item.image) score += 12;
  if (item.snippet) score += 5;
  const cleanCity = String(city || '').split(',')[0].trim().toLowerCase();
  if (cleanCity && `${item.title || ''} ${item.snippet || ''}`.toLowerCase().includes(cleanCity)) {
    score += 22;
  }
  if (['Tecnologia', 'Ciência', 'Games', 'Sua Cidade'].includes(item.category)) {
    score += 6;
  }
  if (String(item.title || '').length < 22) score -= 8;
  return score;
}

function parseXml(xml) {
  if (!xml || !/<item[\s>]|<entry[\s>]/.test(xml)) throw new Error('feed sem itens');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const text = (node, tag) => node.getElementsByTagName(tag)[0]?.textContent || '';
  const nodes = Array.from(doc.getElementsByTagName('item'));
  return nodes.map((n) => {
    const media = n.getElementsByTagName('media:content')[0] || n.getElementsByTagName('media:thumbnail')[0] || n.getElementsByTagName('enclosure')[0];
    const mediaUrl = media?.getAttribute?.('url') || '';
    return normalizeItem({
      title: text(n, 'title'),
      link: text(n, 'link'),
      pubDate: text(n, 'pubDate') || text(n, 'dc:date'),
      description: text(n, 'description'),
      content: text(n, 'content:encoded'),
      image: mediaUrl
    });
  });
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
async function loadFeed(feed, maxDays = MAX_AGE_DAYS) {
  let lastErr = null;
  for (const route of ROUTES) {
    try {
      const items = (await route(feed)).filter((it) => it && (!it.pubDate || isFresh(it.pubDate, Date.now(), maxDays)));
      return items.sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('feed indisponível');
}

async function loadCategory(cat, city) {
  const feeds = feedsForCategory(cat, city).slice(0, 3);
  if (!feeds.length) throw new Error(`sem feeds em ${cat}`);
  const batch = await Promise.allSettled(feeds.slice(0, 2).map((f) => loadFeed(f)));
  const merged = [];
  for (const r of batch) {
    if (r.status === 'fulfilled') merged.push(...r.value);
  }
  if (!merged.length && feeds[2]) {
    try {
      merged.push(...await loadFeed(feeds[2]));
    } catch (err) { logError(`news.js:${cat}`, err); }
  }
  if (!merged.length) throw new Error(`sem notícias recentes em ${cat}`);
  return merged;
}

async function loadFallback() {
  try {
    const list = await (await fetchWithTimeout('https://www.tabnews.com.br/api/v1/contents?page=1&per_page=10&strategy=relevant')).json();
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
  const cats = wanted.length ? wanted : ['Geral', 'Tecnologia', 'Economia', 'Ciência', 'Mundo'];
  const results = await Promise.allSettled(cats.map((c) => loadCategory(c, city)));

  const seen = new Set();
  const items = [];
  const failedCategories = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') { failedCategories.push(cats[i]); return; }
    const ranked = [...r.value].sort((a, b) => scoreNewsItem({ ...b, category: cats[i] }, city) - scoreNewsItem({ ...a, category: cats[i] }, city));
    let taken = 0;
    for (const it of ranked) {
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
  items.sort((a, b) => scoreNewsItem(b, city) - scoreNewsItem(a, city));
  return { items, failedCategories, usedFallback };
}

/** Busca obras visuais, design, 3D e música dos portais criativos verificados. */
export async function fetchCreativeInspiration(topic = 'tudo') {
  const entries = topic && topic !== 'tudo' && CREATIVE_FEEDS[topic]
    ? CREATIVE_FEEDS[topic].map((f) => ({ ...f, topic }))
    : Object.entries(CREATIVE_FEEDS).flatMap(([t, list]) => list.map((f) => ({ ...f, topic: t })));

  const results = await Promise.allSettled(entries.map((e) => loadFeed(e.url, 30)));
  const items = [];
  const failed = [];
  const seen = new Set();

  results.forEach((r, i) => {
    const entry = entries[i];
    if (r.status === 'rejected') { failed.push(entry.name); return; }
    let taken = 0;
    for (const it of r.value) {
      const key = String(it.url || it.title).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `cr_${i}_${taken}`,
        topic: entry.topic,
        source: entry.name,
        title: it.title,
        url: it.url,
        image: it.image || '',
        snippet: it.snippet || '',
        pubDate: it.pubDate || ''
      });
      if (++taken >= 8) break;
    }
  });

  // Prioriza itens com imagem para a galeria ficar visualmente rica.
  items.sort((a, b) => Number(!!b.image) - Number(!!a.image) || (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
  return { items, failed };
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
