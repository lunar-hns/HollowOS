const CACHE_NAME = 'hollowos-shell-v31';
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
  './js/modules/guia.js',
  './js/modules/mente.js',
  './js/modules/noticias.js',
  './js/modules/projetos.js',
  './js/modules/rotina.js',
  './js/modules/saude.js',
  './js/modules/treino.js',
  './js/modules/vida.js',
  './js/services/ai.js',
  './js/services/drive.js',
  './js/services/exerciseDemos.js',
  './js/services/exercisePool.js',
  './js/services/kitchen.js',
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
