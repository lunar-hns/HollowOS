const CACHE_NAME = 'hollowos-shell-6.9.0';
const APP_SHELL = [
  './',
  './css/layout.css',
  './css/modules.css',
  './css/tokens.css',
  './fonts/Altero-Outline.otf',
  './fonts/Altero-Regular.otf',
  './fonts/Kogapunk.otf',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './index.html',
  './js/app.js',
  './js/defaultState.js',
  './js/icons.js',
  './js/modules/contato.js',
  './js/modules/diario.js',
  './js/modules/dieta.js',
  './js/modules/estudos.js',
  './js/modules/mente.js',
  './js/modules/noticias.js',
  './js/modules/projetos.js',
  './js/modules/rotina.js',
  './js/modules/saude.js',
  './js/modules/treino.js',
  './js/modules/vida.js',
  './js/services/ai.js',
  './js/services/audioManager.js',
  './assets/audio/sfx/tap_primary.mp3',
  './assets/audio/sfx/tap_soft.mp3',
  './assets/audio/sfx/toggle_on.mp3',
  './assets/audio/sfx/toggle_off.mp3',
  './assets/audio/sfx/task_complete.mp3',
  './assets/audio/sfx/swipe.mp3',
  './assets/audio/sfx/panel_open.mp3',
  './assets/audio/sfx/panel_close.mp3',
  './assets/audio/sfx/timer_start.mp3',
  './assets/audio/sfx/timer_finish.mp3',
  './assets/audio/sfx/error.mp3',
  './assets/audio/sfx/water_drop.mp3',
  './assets/audio/music/lofi_focus.mp3',
  './assets/audio/music/piano_calm.mp3',
  './assets/audio/music/ambient_zen.mp3',
  './assets/audio/music/rain_gentle.mp3',
  './assets/audio/music/thunder_soft.mp3',
  './assets/audio/music/ocean_waves.mp3',
  './assets/audio/music/river_stream.mp3',
  './assets/audio/music/forest_birds.mp3',
  './assets/audio/music/breeze_meadow.mp3',
  './assets/audio/music/night_crickets.mp3',
  './assets/audio/music/fireplace_warm.mp3',
  './assets/audio/music/cafe_ambient.mp3',
  './js/services/diaryMedia.js',
  './js/services/drive.js',
  './js/services/exerciseDemos.js',
  './js/services/exercisePool.js',
  './js/services/kitchen.js',
  './js/services/localBackup.js',
  './js/services/musicPlayer.js',
  './js/services/notifications.js',
  './js/services/ocr.js',
  './js/services/permissions.js',
  './js/services/recipePool.js',
  './js/services/session.js',
  './js/services/sessionBuilders.js',
  './js/services/sound.js',
  './js/services/swipe.js',
  './js/services/sync.js',
  './js/services/tabConfig.js',
  './js/services/themes.js',
  './js/services/timer.js',
  './js/services/touchFx.js',
  './js/services/trackers.js',
  './js/services/wallpaper.js',
  './js/services/weather.js',
  './js/state.js',
  './js/ui.js',
  './js/utils.js',
  './js/version.js',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first para HTML, JS e CSS (evita misturar arquivos de versões diferentes no cache!)
  const isCodeOrDoc =
    req.mode === 'navigate' ||
    /\.(html|js|css|json)(\?|$)/i.test(url.pathname) ||
    req.headers.get('accept')?.includes('text/html');

  if (isCodeOrDoc) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Cache-first apenas para assets estáticos imutáveis (fontes e ícones)
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      });
    })
  );
});
