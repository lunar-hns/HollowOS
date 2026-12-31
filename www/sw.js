const CACHE_NAME = 'hollowos-shell-7.21.2';
// Músicas ficam num cache separado que NÃO é apagado a cada versão (são grandes e não mudam).
const MEDIA_CACHE = 'hollowos-media-v1';

/* Essencial: se algum falhar, a instalação falha (melhor manter a versão anterior funcionando). */
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './privacidade.html',
  './css/layout.css',
  './css/modules/1-base.css',
  './css/modules/2-interacao.css',
  './css/modules/3-academia-som.css',
  './css/modules/4-cadernos-widgets.css',
  './css/modules/5-hoje-projetos.css',
  './css/modules/6-dieta-vida.css',
  './css/modules/7-modulos.css',
  './css/modules/8-telas.css',
  './css/modules/9-saude.css',
  './css/motion.css',
  './css/tokens.css',
  './fonts/fonts.css',
  './fonts/web/ibm-plex-mono-latin-9c2bd7.woff2',
  './fonts/web/ibm-plex-mono-latin-e5509a.woff2',
  './fonts/web/ibm-plex-mono-latin-ext-3e9c5a.woff2',
  './fonts/web/ibm-plex-mono-latin-ext-876101.woff2',
  './fonts/web/space-grotesk-latin-4ecc7e.woff2',
  './fonts/web/space-grotesk-latin-ext-c0b223.woff2',
  './fonts/web/unbounded-latin-f2b2b2.woff2',
  './fonts/web/unbounded-latin-ext-770696.woff2',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/app.js',
  './js/defaultState.js',
  './js/icons.js',
  './js/state.js',
  './js/config.js',
  './js/ui.js',
  './js/utils.js',
  './js/vendor/qrcode.js',
  './js/version.js',
  './js/modules/contato.js',
  './js/modules/corpoGeral.js',
  './js/modules/healthShell.js',
  './js/modules/diario.js',
  './js/modules/dieta.js',
  './js/modules/estudos.js',
  './js/modules/fundos.js',
  './js/modules/mente.js',
  './js/modules/noticias.js',
  './js/modules/projetos.js',
  './js/modules/revisao.js',
  './js/modules/rotina.js',
  './js/modules/dados.js',
  './js/modules/dietaPlanner.js',
  './js/modules/bemestar.js',
  './js/modules/vidaGestao.js',
  './js/modules/vidaShell.js',
  './js/modules/profileKitUi.js',
  './js/morph.js',
  './js/modules/rotinaModais.js',
  './js/modules/saude.js',
  './js/modules/treino.js',
  './js/modules/vida.js',
  './js/services/lifeModel.js',
  './js/services/lifeActions.js',
  './js/services/registry.js',
  './js/services/dayPlan.js',
  './js/services/dishArt.js',
  './js/services/areas.js',
  './js/services/models/rotinas.js',
  './js/modules/preencher.js',
  './js/services/habits.js',
  './js/services/standaloneTasks.js',
  './js/modules/formKit.js',
  './js/modules/mod/index.js',
  './js/modules/mod/dinheiro.js',
  './js/modules/mod/casa.js',
  './js/modules/mod/saude.js',
  './js/modules/mod/autocuidado.js',
  './js/modules/mod/pet.js',
  './js/modules/mod/viagens.js',
  './js/modules/mod/relacoes.js',
  './js/modules/mod/eu.js',
  './js/modules/mod/carreira.js',
  './js/modules/mod/biblioteca.js',
  './js/modules/mod/conquistas.js',
  './js/services/models/dinheiro.js',
  './js/services/models/casa.js',
  './js/services/models/saude.js',
  './js/services/models/autocuidado.js',
  './js/services/models/pet.js',
  './js/services/models/viagens.js',
  './js/services/models/relacoes.js',
  './js/services/models/eu.js',
  './js/services/models/carreira.js',
  './js/services/models/biblioteca.js',
  './js/services/models/conquistas.js',
  './js/services/models/evolucao.js',
  './js/services/models/flashcards.js',
  './js/services/models/badgeArt.js',
  './js/services/models/profileKit.js',
  './js/services/models/linkedinImport.js',
  './js/services/models/resumeBuilder.js',
  './js/services/news.js',
  './js/services/inspiration.js',
  './js/modules/inspiracao.js',
  './js/services/refBoard.js',
  './js/modules/refBoardUi.js',
  './js/services/aiClient.js',
  './js/services/aiActions.js',
  './js/services/aiAssistant.js',
  './js/modules/assistantUi.js',
  './js/services/speech.js',
  './js/services/places.js',
  './js/services/appIcons.js',
  './js/services/iconThemes.js',
  './js/services/audioManager.js',
  './js/services/dietModel.js',
  './js/services/dishCatalog.js',
  './js/services/dishPhotos.js',
  './js/services/recipeImporter.js',
  './js/services/foodDb.js',
  './js/services/backupPreview.js',
  './js/services/checkins.js',
  './js/services/diaryMedia.js',
  './js/services/drive.js',
  './js/services/donate.js',
  './js/services/pix.js',
  './js/services/googleAuth.js',
  './js/services/exerciseDemos.js',
  './js/services/exercisePool.js',
  './js/services/imageCropper.js',
  './js/services/kitchen.js',
  './js/services/localBackup.js',
  './js/services/logger.js',
  './js/services/mediaStore.js',
  './js/services/musicPlayer.js',
  './js/services/notifications.js',
  './js/services/permissions.js',
  './js/services/session.js',
  './js/services/routineWidget.js',
  './js/services/sessionBuilders.js',
  './js/services/settings.js',
  './js/services/sound.js',
  './js/services/swipe.js',
  './js/services/rowSwipeNav.js',
  './js/services/motion.js',
  './js/services/touchFx.js',
  './js/services/sync.js',
  './js/services/themes.js',
  './js/services/timer.js',
  './js/services/trackers.js',
  './js/services/updater.js',
  './js/services/wallpaper.js',
  './js/services/weather.js',
  './js/services/wellness.js'
];

/* Opcional e pequeno: tenta cachear, mas uma falha aqui não impede a instalação. */
const OPTIONAL_ASSETS = [
  './fonts/Altero-Outline.otf',
  './fonts/Altero-Regular.otf',
  './fonts/Kogapunk.otf',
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
  './assets/audio/sfx/water_drop.mp3'
];
// As músicas (~8 MB) NÃO são baixadas na instalação: entram no cache ao tocar pela primeira vez
// ou pelo botão "Baixar para offline" em Configurações › Som.

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).then(() =>
        Promise.allSettled(OPTIONAL_ASSETS.map((url) => cache.add(url)))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== MEDIA_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isMusic(url) {
  return url.pathname.includes('/assets/audio/music/');
}

// Tocar num aviso traz o app para a frente e abre a tela do assunto.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const go = event.notification.data?.go || null;
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    if (!list.length) return self.clients.openWindow('./');
    if (go) list[0].postMessage({ type: 'open-from-notification', go });
    return list[0].focus();
  }));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Música: do cache se já baixada; senão toca da rede e guarda o arquivo inteiro em segundo plano.
  // (O <audio> pede trechos com Range; respostas 206 não podem ir para o cache, por isso o download separado.)
  if (isMusic(url)) {
    const cleanUrl = url.origin + url.pathname;
    event.respondWith(
      caches.open(MEDIA_CACHE).then((cache) =>
        cache.match(cleanUrl).then((cached) => {
          if (cached) return cached;
          if (!req.headers.has('range')) {
            // Pedido do arquivo inteiro (ex.: botão "Baixar para offline"): baixa uma vez só.
            return fetch(cleanUrl).then((res) => {
              if (res.ok && res.status === 200) cache.put(cleanUrl, res.clone());
              return res;
            });
          }
          event.waitUntil(
            fetch(cleanUrl).then((res) => (res.ok && res.status === 200 ? cache.put(cleanUrl, res) : null)).catch(() => {})
          );
          return fetch(req);
        })
      )
    );
    return;
  }

  // Network-first para HTML, JS, CSS e JSON (evita misturar arquivos de versões diferentes).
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
        // ignoreSearch: `app.js?v=6.9.0` encontra o `app.js` pré-cacheado mesmo offline.
        .catch(() => caches.match(req, { ignoreSearch: true }).then((c) => c || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Cache-first para assets estáticos (fontes, ícones, sons).
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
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
