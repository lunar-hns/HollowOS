import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_SYNC_COOLDOWN_MS,
  hasConfiguredTracker,
  parseGoodreadsRss,
  parseLetterboxdRss,
  parseMalListJson,
  parseSteamGames,
  parseTraktItems,
  pushMediaProgressToTracker,
  shouldAutoSyncTrackers
} from '../../www/js/services/trackers.js';
import { state, buildExportPayload } from '../../www/js/state.js';

test('parseMalListJson: mapeia animes e mangás com status, progresso, total e nota', () => {
  const anime = parseMalListJson([
    {
      anime_id: 21,
      status: 1,
      score: 9,
      num_watched_episodes: 623,
      anime_num_episodes: 0,
      anime_title: 'One Piece',
      anime_title_eng: 'One Piece',
      anime_image_path: 'https://cdn.myanimelist.net/images/anime/1.jpg',
      anime_url: '/anime/21/One_Piece'
    },
    { anime_id: 1, status: 2, score: 10, num_watched_episodes: 26, anime_num_episodes: 26, anime_title: 'Cowboy Bebop' },
    { anime_id: 2, status: 3, score: 0, num_watched_episodes: 5, anime_num_episodes: 12, anime_title: 'Pausado' },
    { anime_id: 3, status: 6, score: 0, num_watched_episodes: 0, anime_num_episodes: 12, anime_title: 'Planejado' }
  ], 'anime');

  assert.equal(anime.length, 4);
  assert.equal(anime[0].id, 'mal_anime_21');
  assert.equal(anime[0].externalId, '21');
  assert.equal(anime[0].status, 'Consumindo');
  assert.equal(anime[0].progress, 623);
  assert.equal(anime[0].rating, 9);
  assert.equal(anime[0].url, 'https://myanimelist.net/anime/21/One_Piece');
  assert.equal(anime[1].status, 'Concluído');
  assert.equal(anime[2].status, 'Pausado');
  assert.equal(anime[3].status, 'Na fila');

  const manga = parseMalListJson([
    { manga_id: 14090, status: 1, score: 8, num_read_chapters: 28, manga_num_chapters: 178, manga_title: 'All Rounder Meguru' }
  ], 'manga');
  assert.equal(manga[0].type, 'Mangá');
  assert.equal(manga[0].unit, 'cap');
  assert.equal(manga[0].progress, 28);
  assert.equal(manga[0].total, 178);
});

test('parseLetterboxdRss: extrai filmes assistidos, nota 0-10 e ignora listas', () => {
  const xml = `
    <rss><channel>
      <item>
        <guid>letterboxd-list-90958991</guid>
        <title>Lista qualquer</title>
      </item>
      <item>
        <guid>letterboxd-watch-123</guid>
        <link>https://letterboxd.com/user/film/duna/</link>
        <letterboxd:filmTitle>Duna</letterboxd:filmTitle>
        <letterboxd:memberRating>4.5</letterboxd:memberRating>
        <letterboxd:watchedDate>2026-12-20</letterboxd:watchedDate>
        <description><![CDATA[<p><img src="https://a.ltrbxd.com/poster.jpg" /></p>]]></description>
      </item>
    </channel></rss>`;
  const items = parseLetterboxdRss(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Duna');
  assert.equal(items[0].rating, 9);
  assert.equal(items[0].finishedAt, '2026-12-20');
  assert.equal(items[0].coverUrl, 'https://a.ltrbxd.com/poster.jpg');
  assert.equal(items[0].source, 'letterboxd');
});

test('parseGoodreadsRss: mapeia estantes currently-reading, read e to-read', () => {
  const xml = `
    <rss><channel>
      <item>
        <book_id>101</book_id>
        <title>O Hobbit</title>
        <user_shelves>currently-reading</user_shelves>
        <num_pages>310</num_pages>
        <user_rating>0</user_rating>
        <book_large_image_url>https://i.gr-assets.com/hobbit.jpg</book_large_image_url>
      </item>
      <item>
        <book_id>102</book_id>
        <title>Duna</title>
        <user_shelves>read</user_shelves>
        <num_pages>680</num_pages>
        <user_rating>5</user_rating>
        <user_read_at>2026-11-10T00:00:00+00:00</user_read_at>
      </item>
      <item>
        <book_id>103</book_id>
        <title>Fundação</title>
        <user_shelves>to-read</user_shelves>
        <num_pages>255</num_pages>
      </item>
    </channel></rss>`;
  const items = parseGoodreadsRss(xml);
  assert.equal(items.length, 3);
  assert.equal(items[0].status, 'Consumindo');
  assert.equal(items[1].status, 'Concluído');
  assert.equal(items[1].progress, 680);
  assert.equal(items[1].rating, 10);
  assert.equal(items[2].status, 'Na fila');
});

test('parseTraktItems e parseSteamGames mapeiam séries, filmes e jogos', () => {
  const trakt = parseTraktItems(
    [{ last_watched_at: '2026-12-01T10:00:00Z', movie: { title: 'Matrix', ids: { slug: 'matrix', trakt: 99 } } }],
    [{ show: { title: 'Dark', ids: { slug: 'dark', trakt: 77 } }, seasons: [{ episodes: [{}, {}] }, { episodes: [{}] }] }],
    [{ type: 'movie', movie: { title: 'Interstellar', ids: { slug: 'interstellar', trakt: 55 } } }]
  );
  assert.equal(trakt.length, 3);
  assert.equal(trakt[0].status, 'Concluído');
  assert.equal(trakt[1].type, 'Série');
  assert.equal(trakt[1].progress, 3);
  assert.equal(trakt[2].status, 'Na fila');

  const steam = parseSteamGames([
    { appid: 413150, name: 'Stardew Valley', playtime_forever: 720, rtime_last_played: 1700000000 },
    { appid: 620, name: 'Portal 2', playtime_forever: 0, rtime_last_played: 0 }
  ]);
  assert.equal(steam.length, 2);
  assert.equal(steam[0].title, 'Stardew Valley');
  assert.equal(steam[0].progress, 12);
  assert.equal(steam[0].status, 'Consumindo');
  assert.equal(steam[1].status, 'Na fila');
});

test('shouldAutoSyncTrackers respeita cooldown, autoSync, online e webdriver', () => {
  const now = Date.now();
  const cfg = { malUser: 'lunar', autoSync: true, lastSyncAt: '' };
  assert.equal(hasConfiguredTracker(cfg, {}), true);
  assert.equal(shouldAutoSyncTrackers(cfg, {}, now, { online: true, webdriver: false }), true);
  assert.equal(shouldAutoSyncTrackers(cfg, {}, now, { online: true, webdriver: true }), false);
  assert.equal(shouldAutoSyncTrackers(cfg, {}, now, { online: false, webdriver: false }), false);
  assert.equal(shouldAutoSyncTrackers({ ...cfg, autoSync: false }, {}, now), false);
  assert.equal(shouldAutoSyncTrackers({ ...cfg, lastSyncAt: new Date(now - 60_000).toISOString() }, {}, now), false);
  assert.equal(shouldAutoSyncTrackers({ ...cfg, lastSyncAt: new Date(now - AUTO_SYNC_COOLDOWN_MS - 1000).toISOString() }, {}, now), true);
});

test('pushMediaProgressToTracker: skipped sem token e envia AniList/MAL com fetch mockado', async () => {
  assert.deepEqual(await pushMediaProgressToTracker({ source: 'anilist', id: 'anilist_anime_1', progress: 3, status: 'Consumindo' }, {}), { ok: false, skipped: true });
  assert.deepEqual(await pushMediaProgressToTracker({ source: 'mal', id: 'mal_anime_21', progress: 10, status: 'Consumindo' }, {}), { ok: false, skipped: true });

  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ data: { SaveMediaListEntry: { id: 1 } } }) };
  };
  try {
    const r1 = await pushMediaProgressToTracker({ source: 'anilist', id: 'anilist_anime_10', type: 'Anime', progress: 5, status: 'Consumindo', rating: 8 }, { anilistToken: 'tok_al' });
    const r2 = await pushMediaProgressToTracker({ source: 'mal', id: 'mal_manga_20', type: 'Mangá', progress: 12, status: 'Consumindo', rating: 9 }, { malToken: 'tok_mal' });
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(calls.length, 2);
    assert.ok(calls[0].url.includes('graphql.anilist.co'));
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok_al');
    assert.ok(calls[1].url.includes('api.myanimelist.net/v2/manga/20/my_list_status'));
    assert.equal(calls[1].init.method, 'PUT');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('trackerSecrets nunca sai em buildExportPayload', () => {
  const prev = state.trackerSecrets;
  try {
    state.trackerSecrets = { anilistToken: 'secret_al', malToken: 'secret_mal', traktClientId: 'secret_trakt', steamApiKey: 'secret_steam' };
    const payload = buildExportPayload();
    assert.equal('trackerSecrets' in payload, false);
    assert.equal(JSON.stringify(payload).includes('secret_al'), false);
    assert.equal(JSON.stringify(payload).includes('secret_mal'), false);
  } finally {
    state.trackerSecrets = prev;
  }
});
