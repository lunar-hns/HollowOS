import { uid } from '../utils.js';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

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
      source: 'anilist'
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

/**
 * Busca listas reais do AniList direto do navegador (CORS liberado).
 */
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
