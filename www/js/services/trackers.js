import { uid } from '../utils.js';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const TRAKT_ENDPOINT = 'https://api.trakt.tv';
export const AUTO_SYNC_COOLDOWN_MS = 30 * 60 * 1000;

const ANILIST_USER_QUERY = `
query ($userName: String, $type: MediaType) {
  MediaListCollection(userName: $userName, type: $type) {
    lists {
      name
      entries {
        status
        progress
        score(format: POINT_10)
        media {
          id
          siteUrl
          episodes
          chapters
          title { romaji english }
          coverImage { large medium }
        }
      }
    }
  }
}
`;

const ANILIST_SEARCH_QUERY = `
query ($search: String, $type: MediaType) {
  Page(perPage: 6) {
    media(search: $search, type: $type, sort: POPULARITY_DESC) {
      id
      siteUrl
      episodes
      chapters
      title { romaji english }
      coverImage { large medium }
    }
  }
}
`;

const ANILIST_SAVE_MUTATION = `
mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $scoreRaw: Int) {
  SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, scoreRaw: $scoreRaw) {
    id
    status
    progress
  }
}
`;

function mapAniListStatus(status) {
  switch (status) {
    case 'CURRENT':
    case 'REPEATING':
      return 'Consumindo';
    case 'PLANNING':
      return 'Na fila';
    case 'COMPLETED':
      return 'Concluído';
    case 'PAUSED':
    case 'DROPPED':
      return 'Pausado';
    default:
      return 'Na fila';
  }
}

function toAniListStatus(status) {
  switch (status) {
    case 'Consumindo': return 'CURRENT';
    case 'Concluído': return 'COMPLETED';
    case 'Pausado': return 'PAUSED';
    default: return 'PLANNING';
  }
}

function mapMalStatus(code) {
  switch (Number(code)) {
    case 1: return 'Consumindo';
    case 2: return 'Concluído';
    case 3:
    case 4: return 'Pausado';
    case 6: return 'Na fila';
    default: return 'Na fila';
  }
}

function toMalStatus(status, kind = 'anime') {
  if (status === 'Consumindo') return kind === 'manga' ? 'reading' : 'watching';
  if (status === 'Concluído') return 'completed';
  if (status === 'Pausado') return 'on_hold';
  return kind === 'manga' ? 'plan_to_read' : 'plan_to_watch';
}

/* -------------------- HELPERS HTTP MULTI-AMBIENTE -------------------- */
async function fetchWithTimeout(url, init = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchExternalText(url, { headers = {}, corsDirect = false } = {}) {
  const http = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()
    ? window.Capacitor.Plugins?.CapacitorHttp
    : null;
  if (http?.request) {
    const res = await http.request({
      url,
      method: 'GET',
      headers: { 'User-Agent': 'HollowOS/7.13', ...headers },
      responseType: 'text',
      connectTimeout: 12000,
      readTimeout: 12000
    });
    if (res.status >= 200 && res.status < 300) return String(res.data ?? '');
    throw new Error(`HTTP ${res.status}`);
  }
  if (corsDirect) {
    const res = await fetchWithTimeout(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  }
  const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`;
  const res = await fetchWithTimeout(proxyUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchExternalJson(url, opts = {}) {
  const txt = await fetchExternalText(url, opts);
  return JSON.parse(txt);
}

/* -------------------- BUSCA DE CATÁLOGO ONLINE -------------------- */
/**
 * Busca títulos + capas reais online (100% grátis, sem chave API, CORS aberto):
 * - Anime / Mangá: AniList GraphQL
 * - Livro: Open Library
 * - Série: TVMaze
 * - Filme: iTunes Search API
 */
export async function searchMediaCatalogOnline(type, query) {
  const q = String(query || '').trim();
  if (!q) return [];

  if (type === 'Anime' || type === 'Mangá') {
    const mediaType = type === 'Anime' ? 'ANIME' : 'MANGA';
    const res = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: ANILIST_SEARCH_QUERY, variables: { search: q, type: mediaType } })
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data?.Page?.media || []).map(m => ({
      type,
      title: m.title?.english || m.title?.romaji || q,
      total: Number(mediaType === 'ANIME' ? m.episodes : m.chapters) || 0,
      unit: mediaType === 'ANIME' ? 'ep' : 'cap',
      coverUrl: m.coverImage?.large || m.coverImage?.medium || '',
      url: m.siteUrl || '',
      source: 'anilist',
      externalId: String(m.id || '')
    }));
  }

  if (type === 'Livro') {
    const res = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=6`);
    if (!res.ok) return [];
    const json = await res.json();
    return (json.docs || []).map(b => ({
      type: 'Livro',
      title: b.title || q,
      total: Number(b.number_of_pages_median) || 0,
      unit: 'pág',
      coverUrl: b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : '',
      url: b.key ? `https://openlibrary.org${b.key}` : '',
      source: 'openlibrary'
    }));
  }

  if (type === 'Série') {
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
    if (!res.ok) return [];
    const json = await res.json();
    return (json || []).slice(0, 6).map(({ show }) => ({
      type: 'Série',
      title: show?.name || q,
      total: 0,
      unit: 'ep',
      coverUrl: show?.image?.medium || show?.image?.original || '',
      url: show?.url || '',
      source: 'tvmaze'
    }));
  }

  if (type === 'Filme') {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=movie&country=BR&lang=pt_br&limit=6`);
    if (!res.ok) return [];
    const json = await res.json();
    return (json.results || []).map(m => ({
      type: 'Filme',
      title: m.trackName || q,
      total: 1,
      unit: 'filme',
      coverUrl: (m.artworkUrl100 || '').replace('100x100bb', '400x600bb'),
      url: m.trackViewUrl || '',
      source: 'itunes'
    }));
  }

  if (type === 'Jogo') {
    const res = await fetch(`https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${q} jogo eletrônico`)}&gsrlimit=6&prop=pageimages|info&piprop=thumbnail&pithumbsize=400&inprop=url&format=json&origin=*`);
    if (!res.ok) return [];
    const json = await res.json();
    return Object.values(json.query?.pages || {}).sort((a, b) => a.index - b.index).map(g => ({
      type: 'Jogo',
      title: g.title,
      total: 0,
      unit: 'h',
      coverUrl: g.thumbnail?.source || '',
      url: g.fullurl || '',
      source: 'wikipedia'
    }));
  }

  return [];
}

/* -------------------- ANILIST (PULL + PUSH BIDIRECIONAL) -------------------- */
export async function fetchAniListUserMedia(userName) {
  const cleanUser = String(userName || '').trim();
  if (!cleanUser) throw new Error('Informe seu username do AniList.');

  const results = [];
  for (const mediaType of ['ANIME', 'MANGA']) {
    const res = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        query: ANILIST_USER_QUERY,
        variables: { userName: cleanUser, type: mediaType }
      })
    });

    if (!res.ok) {
      throw new Error(`AniList retornou erro ${res.status}. Verifique o nome de usuário.`);
    }

    const json = await res.json();
    if (json.errors?.length) {
      throw new Error(json.errors[0].message || 'Usuário AniList não encontrado.');
    }

    const lists = json.data?.MediaListCollection?.lists || [];
    const seenIds = new Set();

    lists.forEach(list => {
      (list.entries || []).forEach(entry => {
        const media = entry.media;
        if (!media || seenIds.has(media.id)) return;
        seenIds.add(media.id);

        results.push({
          id: `anilist_${mediaType.toLowerCase()}_${media.id}`,
          externalId: String(media.id),
          type: mediaType === 'ANIME' ? 'Anime' : 'Mangá',
          title: media.title?.english || media.title?.romaji || 'Sem título',
          status: mapAniListStatus(entry.status),
          progress: Number(entry.progress) || 0,
          total: Number(mediaType === 'ANIME' ? media.episodes : media.chapters) || 0,
          unit: mediaType === 'ANIME' ? 'ep' : 'cap',
          rating: Number(entry.score) || 0,
          coverUrl: media.coverImage?.large || media.coverImage?.medium || '',
          url: media.siteUrl || `https://anilist.co/${mediaType.toLowerCase()}/${media.id}`,
          source: 'anilist',
          notes: ''
        });
      });
    });
  }

  return results;
}

/* -------------------- MYANIMELIST (LISTA COMPLETA + FALLBACK FAVORITOS) -------------------- */
export function parseMalListJson(rows, mediaType = 'anime') {
  if (!Array.isArray(rows)) return [];
  const isManga = mediaType === 'manga';
  return rows.map((r) => {
    const id = isManga ? r?.manga_id : r?.anime_id;
    const rawTitle = isManga ? (r?.manga_english || r?.manga_title) : (r?.anime_title_eng || r?.anime_title);
    if (!id || !rawTitle) return null;
    const rawUrl = isManga ? r?.manga_url : r?.anime_url;
    return {
      id: `mal_${isManga ? 'manga' : 'anime'}_${id}`,
      externalId: String(id),
      type: isManga ? 'Mangá' : 'Anime',
      title: String(rawTitle),
      status: mapMalStatus(r?.status),
      progress: Number(isManga ? r?.num_read_chapters : r?.num_watched_episodes) || 0,
      total: Number(isManga ? r?.manga_num_chapters : r?.anime_num_episodes) || 0,
      unit: isManga ? 'cap' : 'ep',
      rating: Number(r?.score) || 0,
      coverUrl: String((isManga ? r?.manga_image_path : r?.anime_image_path) || ''),
      url: rawUrl ? `https://myanimelist.net${rawUrl}` : `https://myanimelist.net/${isManga ? 'manga' : 'anime'}/${id}`,
      source: 'mal',
      notes: ''
    };
  }).filter(Boolean);
}

export async function fetchMalUserMedia(userName) {
  const cleanUser = String(userName || '').trim();
  if (!cleanUser) throw new Error('Informe seu username do MyAnimeList.');

  const all = [];
  let loadedAny = false;
  for (const kind of ['anime', 'manga']) {
    const endpoint = kind === 'manga' ? 'mangalist' : 'animelist';
    for (let page = 0; page < 3; page++) {
      const offset = page * 300;
      const url = `https://myanimelist.net/${endpoint}/${encodeURIComponent(cleanUser)}/load.json?offset=${offset}&status=7`;
      try {
        const rows = await fetchExternalJson(url);
        if (!Array.isArray(rows)) break;
        loadedAny = true;
        all.push(...parseMalListJson(rows, kind));
        if (rows.length < 300) break;
      } catch {
        break;
      }
    }
  }

  if (loadedAny) return all;
  return fetchMalUserFavorites(cleanUser);
}

export async function fetchMalUserFavorites(userName) {
  const cleanUser = String(userName || '').trim();
  if (!cleanUser) throw new Error('Informe seu username do MyAnimeList.');

  const res = await fetch(`https://api.jikan.moe/v4/users/${encodeURIComponent(cleanUser)}/full`);
  if (!res.ok) {
    throw new Error(`MyAnimeList (Jikan) retornou ${res.status}. Verifique o username.`);
  }
  const json = await res.json();
  const favs = json.data?.favorites || {};
  const results = [];

  (favs.anime || []).forEach(a => {
    results.push({
      id: `mal_anime_${a.mal_id}`,
      externalId: String(a.mal_id || ''),
      type: 'Anime',
      title: a.title || 'Anime',
      status: 'Concluído',
      progress: 0,
      total: 0,
      unit: 'ep',
      rating: 0,
      coverUrl: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url || '',
      url: a.url || '',
      source: 'mal',
      notes: 'Favorito no MyAnimeList'
    });
  });

  (favs.manga || []).forEach(m => {
    results.push({
      id: `mal_manga_${m.mal_id}`,
      externalId: String(m.mal_id || ''),
      type: 'Mangá',
      title: m.title || 'Mangá',
      status: 'Concluído',
      progress: 0,
      total: 0,
      unit: 'cap',
      rating: 0,
      coverUrl: m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || '',
      url: m.url || '',
      source: 'mal',
      notes: 'Favorito no MyAnimeList'
    });
  });

  return results;
}

/* -------------------- PARSERS XML PUROS (LETTERBOXD & GOODREADS) -------------------- */
function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const m = String(block || '').match(re);
  if (!m) return '';
  return m[1]
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseLetterboxdRss(xml) {
  const blocks = String(xml || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const items = [];
  for (const block of blocks) {
    const guid = extractTag(block, 'guid');
    if (guid.startsWith('letterboxd-list-')) continue;
    const title = extractTag(block, 'letterboxd:filmTitle');
    if (!title) continue;
    const link = extractTag(block, 'link');
    const ratingRaw = Number(extractTag(block, 'letterboxd:memberRating'));
    const rating = Number.isFinite(ratingRaw) && ratingRaw > 0 ? Math.round(ratingRaw * 2) : 0;
    const watchedDate = extractTag(block, 'letterboxd:watchedDate');
    const desc = extractTag(block, 'description');
    const imgMatch = desc.match(/<img[^>]+src="([^"]+)"/i);
    const slug = (guid || link || title).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48);
    items.push({
      id: `lb_${slug}`,
      type: 'Filme',
      title,
      status: 'Concluído',
      progress: 1,
      total: 1,
      unit: 'filme',
      rating,
      finishedAt: /^\d{4}-\d{2}-\d{2}$/.test(watchedDate) ? watchedDate : '',
      coverUrl: imgMatch ? imgMatch[1] : '',
      url: link,
      source: 'letterboxd',
      notes: ''
    });
  }
  return items;
}

export async function fetchLetterboxdUserMedia(userName) {
  const cleanUser = String(userName || '').trim().replace(/^@/, '');
  if (!cleanUser) throw new Error('Informe seu usuário do Letterboxd.');
  const url = `https://letterboxd.com/${encodeURIComponent(cleanUser)}/rss/`;
  const xml = await fetchExternalText(url);
  return parseLetterboxdRss(xml);
}

function toIsoDate(raw) {
  if (!raw) return '';
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toISOString().slice(0, 10);
}

export function parseGoodreadsRss(xml) {
  const blocks = String(xml || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const items = [];
  for (const block of blocks) {
    const bookId = extractTag(block, 'book_id');
    const title = extractTag(block, 'title');
    if (!title) continue;
    const shelves = extractTag(block, 'user_shelves').toLowerCase();
    const status = shelves.includes('currently-reading')
      ? 'Consumindo'
      : shelves.includes('to-read')
        ? 'Na fila'
        : 'Concluído';
    const pages = Number(extractTag(block, 'num_pages')) || 0;
    const ratingRaw = Number(extractTag(block, 'user_rating'));
    const rating = Number.isFinite(ratingRaw) && ratingRaw > 0 ? Math.round(ratingRaw * 2) : 0;
    const coverUrl = extractTag(block, 'book_large_image_url') || extractTag(block, 'book_image_url');
    const link = extractTag(block, 'link');
    const readAt = toIsoDate(extractTag(block, 'user_read_at'));
    const idSlug = (bookId || title).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48);
    items.push({
      id: `gr_${idSlug}`,
      externalId: bookId || '',
      type: 'Livro',
      title,
      status,
      progress: status === 'Concluído' ? pages : 0,
      total: pages,
      unit: 'pág',
      rating,
      finishedAt: status === 'Concluído' ? readAt : '',
      coverUrl,
      url: link,
      source: 'goodreads',
      notes: ''
    });
  }
  return items;
}

export async function fetchGoodreadsUserMedia(userOrUrl) {
  const clean = String(userOrUrl || '').trim();
  if (!clean) throw new Error('Informe o ID ou link RSS do Goodreads.');
  let url;
  if (/^https?:\/\//i.test(clean)) {
    if (!/^https:\/\/(www\.)?goodreads\.com\/review\/list_rss\//i.test(clean)) {
      throw new Error('Use um link RSS oficial do Goodreads (goodreads.com/review/list_rss/...).');
    }
    url = clean;
  } else if (/^\d+$/.test(clean)) {
    url = `https://www.goodreads.com/review/list_rss/${clean}?shelf=%23ALL%23`;
  } else {
    throw new Error('Informe seu ID numérico ou URL RSS do Goodreads.');
  }
  const xml = await fetchExternalText(url);
  return parseGoodreadsRss(xml);
}

/* -------------------- TRAKT.TV (API V2) -------------------- */
export function parseTraktItems(movies = [], shows = [], watchlist = []) {
  const items = [];
  const seen = new Set();
  const push = (it) => {
    if (!it || seen.has(it.id)) return;
    seen.add(it.id);
    items.push(it);
  };

  for (const row of Array.isArray(movies) ? movies : []) {
    const m = row?.movie;
    if (!m?.title) continue;
    const slug = m.ids?.slug || m.ids?.trakt || m.title;
    push({
      id: `trakt_movie_${slug}`,
      externalId: String(m.ids?.trakt || ''),
      type: 'Filme',
      title: m.title,
      status: 'Concluído',
      progress: 1,
      total: 1,
      unit: 'filme',
      rating: 0,
      finishedAt: toIsoDate(row?.last_watched_at),
      coverUrl: '',
      url: m.ids?.slug ? `https://trakt.tv/movies/${m.ids.slug}` : '',
      source: 'trakt',
      notes: ''
    });
  }

  for (const row of Array.isArray(shows) ? shows : []) {
    const s = row?.show;
    if (!s?.title) continue;
    const slug = s.ids?.slug || s.ids?.trakt || s.title;
    const watchedEps = (row?.seasons || []).reduce((sum, se) => sum + ((se?.episodes || []).length), 0);
    push({
      id: `trakt_show_${slug}`,
      externalId: String(s.ids?.trakt || ''),
      type: 'Série',
      title: s.title,
      status: 'Consumindo',
      progress: watchedEps,
      total: 0,
      unit: 'ep',
      rating: 0,
      coverUrl: '',
      url: s.ids?.slug ? `https://trakt.tv/shows/${s.ids.slug}` : '',
      source: 'trakt',
      notes: ''
    });
  }

  for (const row of Array.isArray(watchlist) ? watchlist : []) {
    const isMovie = row?.type === 'movie' && row?.movie?.title;
    const isShow = row?.type === 'show' && row?.show?.title;
    if (!isMovie && !isShow) continue;
    const obj = isMovie ? row.movie : row.show;
    const slug = obj.ids?.slug || obj.ids?.trakt || obj.title;
    push({
      id: `trakt_${isMovie ? 'movie' : 'show'}_${slug}`,
      externalId: String(obj.ids?.trakt || ''),
      type: isMovie ? 'Filme' : 'Série',
      title: obj.title,
      status: 'Na fila',
      progress: 0,
      total: isMovie ? 1 : 0,
      unit: isMovie ? 'filme' : 'ep',
      rating: 0,
      coverUrl: '',
      url: obj.ids?.slug ? `https://trakt.tv/${isMovie ? 'movies' : 'shows'}/${obj.ids.slug}` : '',
      source: 'trakt',
      notes: ''
    });
  }

  return items;
}

export async function fetchTraktUserMedia(userName, clientId) {
  const cleanUser = String(userName || '').trim();
  const cleanKey = String(clientId || '').trim();
  if (!cleanUser || !cleanKey) throw new Error('Informe usuário e Client ID do Trakt.tv.');
  const headers = {
    'Content-Type': 'application/json',
    'trakt-api-version': '2',
    'trakt-api-key': cleanKey
  };
  const [movies, shows, watchlist] = await Promise.all([
    fetchExternalJson(`${TRAKT_ENDPOINT}/users/${encodeURIComponent(cleanUser)}/watched/movies`, { headers, corsDirect: true }),
    fetchExternalJson(`${TRAKT_ENDPOINT}/users/${encodeURIComponent(cleanUser)}/watched/shows`, { headers, corsDirect: true }),
    fetchExternalJson(`${TRAKT_ENDPOINT}/users/${encodeURIComponent(cleanUser)}/watchlist`, { headers, corsDirect: true }).catch(() => [])
  ]);
  return parseTraktItems(movies, shows, watchlist);
}

/* -------------------- STEAM (WEB API) -------------------- */
export function parseSteamGames(games = []) {
  if (!Array.isArray(games)) return [];
  return [...games]
    .filter((g) => g?.appid && g?.name)
    .sort((a, b) => (Number(b.rtime_last_played) || 0) - (Number(a.rtime_last_played) || 0) || (Number(b.playtime_forever) || 0) - (Number(a.playtime_forever) || 0))
    .slice(0, 120)
    .map((g) => {
      const hours = Math.round((Number(g.playtime_forever) || 0) / 60);
      return {
        id: `steam_${g.appid}`,
        externalId: String(g.appid),
        type: 'Jogo',
        title: String(g.name),
        status: hours > 0 ? 'Consumindo' : 'Na fila',
        progress: hours,
        total: 0,
        unit: 'h',
        rating: 0,
        coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/library_600x900_2x.jpg`,
        url: `https://store.steampowered.com/app/${g.appid}`,
        source: 'steam',
        notes: ''
      };
    });
}

export async function fetchSteamUserMedia(steamId, apiKey) {
  const cleanId = String(steamId || '').trim();
  const cleanKey = String(apiKey || '').trim();
  if (!/^\d{17}$/.test(cleanId) || !cleanKey) {
    throw new Error('Informe um SteamID64 (17 dígitos) e sua Web API Key da Steam.');
  }
  const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(cleanKey)}&steamid=${encodeURIComponent(cleanId)}&include_appinfo=1&include_played_free_games=1&format=json`;
  const data = await fetchExternalJson(url);
  return parseSteamGames(data?.response?.games || []);
}

/* -------------------- PUSH BIDIRECIONAL (ANILIST & MAL) -------------------- */
function extractNumericId(item, pattern) {
  if (/^\d+$/.test(String(item?.externalId || ''))) return Number(item.externalId);
  const mId = String(item?.id || '').match(pattern);
  if (mId) return Number(mId[1]);
  const mUrl = String(item?.url || '').match(/\/(?:anime|manga)\/(\d+)/i);
  if (mUrl) return Number(mUrl[1]);
  return 0;
}

export async function pushMediaProgressToTracker(item, secrets = {}) {
  if (!item) return { ok: false, skipped: true };

  if (item.source === 'anilist') {
    const token = String(secrets?.anilistToken || '').trim();
    if (!token) return { ok: false, skipped: true };
    const mediaId = extractNumericId(item, /^anilist_(?:anime|manga)_(\d+)$/);
    if (!mediaId) return { ok: false, skipped: true };
    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          query: ANILIST_SAVE_MUTATION,
          variables: {
            mediaId,
            status: toAniListStatus(item.status),
            progress: Math.max(0, Math.round(Number(item.progress) || 0)),
            scoreRaw: Math.max(0, Math.min(100, Math.round((Number(item.rating) || 0) * 10)))
          }
        })
      });
      if (!res.ok) return { ok: false, skipped: false, status: res.status, error: `AniList retornou HTTP ${res.status}` };
      const json = await res.json();
      if (json.errors?.length) return { ok: false, skipped: false, error: json.errors[0].message };
      return { ok: true, skipped: false };
    } catch (err) {
      return { ok: false, skipped: false, error: err?.message || 'Erro de rede' };
    }
  }

  if (item.source === 'mal') {
    const token = String(secrets?.malToken || '').trim();
    if (!token) return { ok: false, skipped: true };
    const malId = extractNumericId(item, /^mal_(?:anime|manga)_(\d+)$/);
    if (!malId) return { ok: false, skipped: true };
    const kind = item.type === 'Mangá' ? 'manga' : 'anime';
    const progressKey = kind === 'manga' ? 'num_read_chapters' : 'num_watched_episodes';
    const body = new URLSearchParams({
      status: toMalStatus(item.status, kind),
      [progressKey]: String(Math.max(0, Math.round(Number(item.progress) || 0))),
      score: String(Math.max(0, Math.min(10, Math.round(Number(item.rating) || 0))))
    });
    try {
      const res = await fetch(`https://api.myanimelist.net/v2/${kind}/${malId}/my_list_status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Bearer ${token}`
        },
        body: body.toString()
      });
      if (!res.ok) return { ok: false, skipped: false, status: res.status, error: `MAL retornou HTTP ${res.status}` };
      return { ok: true, skipped: false };
    } catch (err) {
      return { ok: false, skipped: false, error: err?.message || 'Erro de rede' };
    }
  }

  return { ok: false, skipped: true };
}

/* -------------------- ORQUESTRADOR CONTÍNUO -------------------- */
export function hasConfiguredTracker(config = {}, secrets = {}) {
  return Boolean(
    String(config?.anilistUser || '').trim() ||
    String(config?.malUser || '').trim() ||
    String(config?.letterboxdUser || '').trim() ||
    String(config?.goodreadsFeed || '').trim() ||
    (String(config?.traktUser || '').trim() && String(secrets?.traktClientId || '').trim()) ||
    (String(config?.steamId || '').trim() && String(secrets?.steamApiKey || '').trim())
  );
}

export function shouldAutoSyncTrackers(config = {}, secrets = {}, nowMs = Date.now(), { online = true, webdriver = false } = {}) {
  if (!config?.autoSync || !online || webdriver) return false;
  if (!hasConfiguredTracker(config, secrets)) return false;
  const lastMs = Date.parse(config.lastSyncAt || '');
  if (Number.isFinite(lastMs) && (nowMs - lastMs) < AUTO_SYNC_COOLDOWN_MS) return false;
  return true;
}

export async function syncAllTrackers(config = {}, secrets = {}) {
  const jobs = [];
  if (String(config?.anilistUser || '').trim()) {
    jobs.push({ source: 'anilist', label: 'AniList', run: () => fetchAniListUserMedia(config.anilistUser) });
  }
  if (String(config?.malUser || '').trim()) {
    jobs.push({ source: 'mal', label: 'MyAnimeList', run: () => fetchMalUserMedia(config.malUser) });
  }
  if (String(config?.letterboxdUser || '').trim()) {
    jobs.push({ source: 'letterboxd', label: 'Letterboxd', run: () => fetchLetterboxdUserMedia(config.letterboxdUser) });
  }
  if (String(config?.goodreadsFeed || '').trim()) {
    jobs.push({ source: 'goodreads', label: 'Goodreads', run: () => fetchGoodreadsUserMedia(config.goodreadsFeed) });
  }
  if (String(config?.traktUser || '').trim() && String(secrets?.traktClientId || '').trim()) {
    jobs.push({ source: 'trakt', label: 'Trakt.tv', run: () => fetchTraktUserMedia(config.traktUser, secrets.traktClientId) });
  }
  if (String(config?.steamId || '').trim() && String(secrets?.steamApiKey || '').trim()) {
    jobs.push({ source: 'steam', label: 'Steam', run: () => fetchSteamUserMedia(config.steamId, secrets.steamApiKey) });
  }

  const settled = await Promise.allSettled(jobs.map((j) => j.run()));
  const items = [];
  const results = settled.map((r, i) => {
    const job = jobs[i];
    if (r.status === 'fulfilled') {
      const list = Array.isArray(r.value) ? r.value : [];
      items.push(...list);
      return { source: job.source, label: job.label, ok: true, count: list.length, error: '' };
    }
    return { source: job.source, label: job.label, ok: false, count: 0, error: r.reason?.message || 'Erro' };
  });

  return { items, results, syncedAt: new Date().toISOString() };
}

/* -------------------- PARSER CSV (LETTERBOXD & GOODREADS) -------------------- */
function parseCsvRow(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function parseTrackerCsv(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];

  const header = parseCsvRow(lines[0]).map(h => h.toLowerCase());
  const isLetterboxd = header.includes('letterboxd uri') || (header.includes('name') && header.includes('year'));
  const isGoodreads = header.includes('book id') || header.includes('exclusive shelf');

  const items = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]);
    if (!cols.length) continue;

    if (isLetterboxd) {
      const nameIdx = header.indexOf('name');
      const uriIdx = header.indexOf('letterboxd uri');
      const ratingIdx = header.indexOf('rating');
      const title = cols[nameIdx] || '';
      if (!title) continue;
      items.push({
        id: uid('lb'),
        type: 'Filme',
        title,
        status: ratingIdx >= 0 ? 'Concluído' : 'Na fila',
        progress: ratingIdx >= 0 ? 1 : 0,
        total: 1,
        unit: 'filme',
        rating: ratingIdx >= 0 ? Math.round((Number(cols[ratingIdx]) || 0) * 2) : 0,
        coverUrl: '',
        url: uriIdx >= 0 ? cols[uriIdx] : '',
        source: 'letterboxd',
        notes: ''
      });
    } else if (isGoodreads) {
      const titleIdx = header.indexOf('title');
      const shelfIdx = header.indexOf('exclusive shelf');
      const ratingIdx = header.indexOf('my rating');
      const pagesIdx = header.indexOf('number of pages');
      const title = cols[titleIdx] || '';
      if (!title) continue;
      const shelf = cols[shelfIdx] || '';
      const status = shelf === 'currently-reading' ? 'Consumindo' : (shelf === 'read' ? 'Concluído' : 'Na fila');
      items.push({
        id: uid('gr'),
        type: 'Livro',
        title,
        status,
        progress: status === 'Concluído' ? (Number(cols[pagesIdx]) || 0) : 0,
        total: Number(cols[pagesIdx]) || 0,
        unit: 'pág',
        rating: ratingIdx >= 0 ? Math.round((Number(cols[ratingIdx]) || 0) * 2) : 0,
        coverUrl: '',
        url: '',
        source: 'goodreads',
        notes: ''
      });
    }
  }

  return items;
}
