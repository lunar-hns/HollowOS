/**
 * Serviço da ferramenta Inspiração:
 * - 16 portais verificados (HTTP 200) de artes, design, 3D, fotografia e música.
 * - Gerador de brincadeiras artísticas / desafios criativos com paleta de 4 cores.
 * - Helpers puros para salvar obras em coleções (boards estilo Pinterest).
 */
import { extractFeedImage, parseFeedDate, unwrapLink } from './news.js';
import { safeImageUrl, uid } from '../utils.js';

export const INSPIRATION_TOPICS = [
  ['tudo', 'Tudo'],
  ['artes', 'Artes'],
  ['design', 'Design'],
  ['3d', '3D'],
  ['foto', 'Foto'],
  ['musica', 'Música']
];

export const INSPIRATION_FEEDS = {
  artes: [
    { name: 'ArtStation', url: 'https://www.artstation.com/artwork.rss' },
    { name: 'DeviantArt', url: 'https://backend.deviantart.com/rss.xml?q=sort%3Apopular&type=deviation' },
    { name: 'Colossal', url: 'https://www.thisiscolossal.com/feed/' },
    { name: 'Booooooom', url: 'https://www.booooooom.com/feed/' },
    { name: 'My Modern Met', url: 'https://mymodernmet.com/feed/' }
  ],
  design: [
    { name: 'Behance Featured', url: 'https://www.behance.net/feeds/projects' },
    { name: 'Abduzeedo', url: 'https://abduzeedo.com/rss.xml' },
    { name: 'Designboom', url: 'https://www.designboom.com/feed/' },
    { name: 'Design Milk', url: 'https://design-milk.com/feed/' },
    { name: 'Awwwards', url: 'https://www.awwwards.com/blog/feed/' },
    { name: 'Creative Bloq', url: 'https://www.creativebloq.com/feeds.xml' }
  ],
  '3d': [
    { name: '80 Level', url: 'https://80.lv/feed/' },
    { name: 'BlenderNation', url: 'https://www.blendernation.com/feed/' }
  ],
  foto: [
    { name: 'Fubiz', url: 'https://www.fubiz.net/en/feed/' },
    { name: 'Wallpaper*', url: 'https://www.wallpaper.com/feeds/all' }
  ],
  musica: [
    { name: 'Bandcamp Daily', url: 'https://daily.bandcamp.com/feed' }
  ]
};

const CHALLENGE_THEMES = [
  'Uma cafeteria flutuando nas nuvens',
  'Um guardião da floresta feita de vidro',
  'Seu quarto em versão cyberpunk 2099',
  'Um gato mago lendo um mapa antigo',
  'Uma estufa abandonada cheia de vagalumes',
  'Uma bicicleta transformada em nave espacial',
  'Um farol no meio de um deserto de areia azul',
  'Um robô jardineiro cuidando de um bonsai gigante',
  'Uma livraria secreta dentro de uma árvore oca',
  'Um prato típico brasileiro em estilo fantasia'
];

const CHALLENGE_STYLES = [
  'Aquarela digital solta',
  'Linha limpa (Lignée Claire)',
  'Pixel art 16-bits',
  'Colagem editorial retrô',
  'Sombreado em hachura',
  'Silhuetas de alto contraste',
  'Estilo pôster de filme antigo',
  'Isométrico minimalista'
];

const CHALLENGE_CONSTRAINTS = [
  'Use apenas 2 cores + preto ou branco',
  'Sem tirar o lápis/caneta no rascunho inicial',
  'Timer curto de 10 minutos',
  'Inclua uma fonte de luz bem dramática',
  'Comece apenas com formas geométricas simples',
  'Desenhe olhando só para o essencial (sem zoom)'
];

const CHALLENGE_PALETTES = [
  ['#0f172a', '#38bdf8', '#f472b6', '#fef08a'],
  ['#1a1423', '#684756', '#ab8476', '#f4e8c1'],
  ['#06283d', '#1363df', '#47b5ff', '#dff6ff'],
  ['#2b2d42', '#8d99ae', '#ef233c', '#edf2f4'],
  ['#0b3d2e', '#1e7f5c', '#a8e6cf', '#ffd3b6'],
  ['#2e1a47', '#7b2cbf', '#f72585', '#4cc9f0'],
  ['#281c18', '#c86d51', '#e8a87c', '#faf3e0'],
  ['#1b263b', '#415a77', '#e07a5f', '#f4f1de']
];

function pick(list, seed, offset = 0) {
  const idx = Math.abs(Math.floor(Number(seed) + offset)) % list.length;
  return list[idx];
}

/** Gera uma brincadeira artística / desafio criativo determinístico a partir da seed. */
export function generateCreativeChallenge(seed = Date.now()) {
  const s = Number.isFinite(Number(seed)) ? Math.abs(Number(seed)) : 42;
  const theme = pick(CHALLENGE_THEMES, s, 0);
  const style = pick(CHALLENGE_STYLES, Math.floor(s / 3), 2);
  const constraint = pick(CHALLENGE_CONSTRAINTS, Math.floor(s / 7), 4);
  const palette = pick(CHALLENGE_PALETTES, Math.floor(s / 5), 1);
  return {
    title: theme,
    style,
    constraint,
    durationMin: [10, 15, 20, 30][s % 4],
    palette: [...palette],
    prompt: `${theme} · Estilo: ${style}. Regra: ${constraint}.`
  };
}

function cleanText(raw, max = 140) {
  const txt = String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return txt.length > max ? `${txt.slice(0, max - 1).trim()}…` : txt;
}

function parseXmlItems(xml, entry) {
  if (!xml || !/<item[\s>]|<entry[\s>]/.test(xml)) throw new Error('feed vazio');
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const text = (node, tag) => node.getElementsByTagName(tag)[0]?.textContent || '';
  const nodes = Array.from(doc.getElementsByTagName('item'));
  const out = [];
  for (const n of nodes) {
    const media = n.getElementsByTagName('media:content')[0] || n.getElementsByTagName('media:thumbnail')[0] || n.getElementsByTagName('enclosure')[0];
    const desc = text(n, 'description');
    const content = text(n, 'content:encoded');
    const url = unwrapLink(text(n, 'link').trim());
    const title = cleanText(text(n, 'title'), 160);
    if (!title || !url) continue;
    const image = extractFeedImage({ image: media?.getAttribute?.('url') || '', description: desc, content });
    out.push({
      id: `insp_${entry.name.toLowerCase().replace(/[^a-z0-9]/g, '')}_${out.length}`,
      topic: entry.topic,
      source: entry.name,
      title,
      url,
      image: safeImageUrl(image),
      snippet: cleanText(desc, 160),
      pubDate: parseFeedDate(text(n, 'pubDate') || text(n, 'dc:date'))
    });
    if (out.length >= 10) break;
  }
  return out;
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

async function loadOneFeed(entry) {
  const http = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()
    ? window.Capacitor.Plugins?.CapacitorHttp
    : null;
  if (http?.request) {
    try {
      const res = await http.request({ url: entry.url, method: 'GET', responseType: 'text', connectTimeout: 8000, readTimeout: 8000 });
      if (res.status === 200) return parseXmlItems(String(res.data || ''), entry);
    } catch { /* tenta proxy */ }
  }
  try {
    const data = await (await fetchWithTimeout(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(entry.url)}`)).json();
    if (data.status === 'ok' && Array.isArray(data.items)) {
      return data.items.slice(0, 10).map((it, idx) => ({
        id: `insp_${entry.name.toLowerCase().replace(/[^a-z0-9]/g, '')}_${idx}`,
        topic: entry.topic,
        source: entry.name,
        title: cleanText(it.title, 160),
        url: unwrapLink(String(it.link || '').trim()),
        image: safeImageUrl(extractFeedImage(it)),
        snippet: cleanText(it.description, 160),
        pubDate: parseFeedDate(it.pubDate)
      })).filter((x) => x.title && x.url);
    }
  } catch { /* tenta proxy */ }

  const raw = await (await fetchWithTimeout(`https://api.allorigins.win/raw?url=${encodeURIComponent(entry.url)}`)).text();
  return parseXmlItems(raw, entry);
}

export async function fetchInspirationFeed(topic = 'tudo') {
  const entries = topic && topic !== 'tudo' && INSPIRATION_FEEDS[topic]
    ? INSPIRATION_FEEDS[topic].map((f) => ({ ...f, topic }))
    : Object.entries(INSPIRATION_FEEDS).flatMap(([t, list]) => list.map((f) => ({ ...f, topic: t })));

  const settled = await Promise.allSettled(entries.map((e) => loadOneFeed(e)));
  const seen = new Set();
  const items = [];
  const failed = [];
  settled.forEach((r, i) => {
    if (r.status === 'rejected') { failed.push(entries[i].name); return; }
    for (const it of r.value) {
      const key = String(it.url || it.title).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(it);
    }
  });
  items.sort((a, b) => Number(Boolean(b.image)) - Number(Boolean(a.image)) || (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
  return { items, failed };
}

/* ---------- Helpers puros de Coleções (Boards estilo Pinterest) ---------- */
export function ensureInspirationState(raw) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const collections = Array.isArray(base.collections) && base.collections.length
    ? base.collections
    : [{ id: 'col_fav', name: 'Favoritas' }];
  const saved = Array.isArray(base.saved) ? base.saved : [];
  const cache = base.cache && typeof base.cache === 'object' ? base.cache : { fetchedAtMs: 0, items: [] };
  return { collections, saved, cache };
}

export function createCollection(insp, name) {
  const state = ensureInspirationState(insp);
  const clean = String(name || '').trim().slice(0, 40);
  if (!clean) return null;
  const existing = state.collections.find((c) => c.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  const col = { id: uid('col'), name: clean };
  state.collections.push(col);
  return col;
}

export function saveToCollection(insp, item, collectionId = 'col_fav') {
  const state = ensureInspirationState(insp);
  if (!item?.url && !item?.title) return { added: false, item: null };
  const targetCol = state.collections.some((c) => c.id === collectionId) ? collectionId : state.collections[0].id;
  const key = String(item.url || item.title).toLowerCase();
  const existing = state.saved.find((s) => String(s.url || s.title).toLowerCase() === key && s.collectionId === targetCol);
  if (existing) return { added: false, item: existing };
  const record = {
    id: uid('pin'),
    collectionId: targetCol,
    title: cleanText(item.title, 160),
    source: cleanText(item.source || 'Inspiração', 40),
    topic: item.topic || 'artes',
    url: item.url || '',
    image: safeImageUrl(item.image || ''),
    snippet: cleanText(item.snippet || '', 180),
    savedAt: new Date().toISOString()
  };
  state.saved.unshift(record);
  return { added: true, item: record };
}

export function removeFromCollection(insp, pinId) {
  const state = ensureInspirationState(insp);
  const idx = state.saved.findIndex((s) => s.id === pinId);
  if (idx < 0) return null;
  const [removed] = state.saved.splice(idx, 1);
  return removed;
}
