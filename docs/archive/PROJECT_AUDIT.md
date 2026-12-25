# Auditoria Técnica — HollowOS
Gerado em: 2026-12-22 14:32:05

## 1. Estrutura de Pastas (até 3 níveis)
```
.
./android-res
./android-res/mipmap-anydpi-v26
./android-res/mipmap-anydpi-v26/ic_launcher_round.xml
./android-res/mipmap-anydpi-v26/ic_launcher.xml
./android-res/mipmap-hdpi
./android-res/mipmap-hdpi/ic_launcher_foreground.png
./android-res/mipmap-hdpi/ic_launcher.png
./android-res/mipmap-hdpi/ic_launcher_round.png
./android-res/mipmap-mdpi
./android-res/mipmap-mdpi/ic_launcher_foreground.png
./android-res/mipmap-mdpi/ic_launcher.png
./android-res/mipmap-mdpi/ic_launcher_round.png
./android-res/mipmap-xhdpi
./android-res/mipmap-xhdpi/ic_launcher_foreground.png
./android-res/mipmap-xhdpi/ic_launcher.png
./android-res/mipmap-xhdpi/ic_launcher_round.png
./android-res/mipmap-xxhdpi
./android-res/mipmap-xxhdpi/ic_launcher_foreground.png
./android-res/mipmap-xxhdpi/ic_launcher.png
./android-res/mipmap-xxhdpi/ic_launcher_round.png
./android-res/mipmap-xxxhdpi
./android-res/mipmap-xxxhdpi/ic_launcher_foreground.png
./android-res/mipmap-xxxhdpi/ic_launcher.png
./android-res/mipmap-xxxhdpi/ic_launcher_round.png
./android-res/values
./android-res/values/hollowos_colors.xml
./capacitor.config.json
./package.json
./PROJECT_AUDIT.md
./README.md
./SNIPPET_PWA.html
./www
./www/css
./www/css/layout.css
./www/css/modules.css
./www/css/tokens.css
./www/fonts
./www/fonts/Altero-Outline.otf
./www/fonts/Altero-Regular.otf
./www/fonts/Kogapunk.otf
./www/icons
./www/icons/apple-touch-icon.png
./www/icons/icon-192.png
./www/icons/icon-512.png
./www/icons/icon-maskable-512.png
./www/index.html
./www/js
./www/js/app.js
./www/js/defaultState.js
./www/js/icons.js
./www/js/modules
./www/js/services
./www/js/state.js
./www/js/ui.js
./www/js/utils.js
./www/manifest.json
./www/README.md
./www/sw.js
```

## 2. Top 15 Maiores Arquivos de Código (Candidatos a Refatoração)
```
 23554 total
  2266 ./www/css/modules.css
  1638 ./www/js/modules/vida.js
  1392 ./www/js/modules/rotina.js
  1311 ./www/js/modules/treino.js
  1260 ./www/js/services/drive.js
  1220 ./www/js/modules/dieta.js
  1202 ./www/js/modules/estudos.js
  1002 ./www/js/defaultState.js
   927 ./www/js/services/session.js
   884 ./www/js/modules/diario.js
   827 ./www/js/modules/projetos.js
   779 ./www/css/layout.css
   618 ./www/js/app.js
   592 ./www/js/modules/guia.js
   574 ./www/js/modules/noticias.js
```

## 3. Stack, Pacotes e Wrapper Android
### Arquivo: package.json
```
{
  "name": "hollowos-android",
  "version": "6.0.0",
  "private": true,
  "description": "Sistema operacional pessoal offline-first anti-TDAH: rotinas guiadas, dieta semanal, cursos/hobbies, treino com mente e alongamento, diario, projetos, eventos com IA, estantes e sync real com Google Drive.",
  "scripts": {
    "cap:add": "npx cap add android",
    "cap:sync": "npx cap sync android",
    "cap:open": "npx cap open android"
  },
  "dependencies": {
    "@capacitor/core": "^8.6.0"
  },
  "devDependencies": {
    "@capacitor/android": "^8.6.0",
    "@capacitor/cli": "^8.6.0"
  }
}
```
### Arquivo: capacitor.config.json
```
{
  "appId": "com.hollowns.hollowos",
  "appName": "HollowOS",
  "webDir": "www",
  "backgroundColor": "#050505",
  "server": {
    "androidScheme": "https"
  },
  "android": {
    "backgroundColor": "#050505",
    "allowMixedContent": false
  }
}
```
### Arquivo: www/manifest.json
```
{
  "name": "HollowOS — Sistema Pessoal",
  "short_name": "HollowOS",
  "description": "Sistema operacional pessoal offline-first anti-TDAH: rotinas guiadas, dieta, cursos, treino completo, diario, projetos, eventos com IA, estantes e Google Drive.",
  "start_url": "./index.html",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait-primary",
  "background_color": "#050505",
  "theme_color": "#050505",
  "lang": "pt-BR",
  "categories": [
    "productivity",
    "lifestyle",
    "health"
  ],
  "icons": [
    {
      "src": "./icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "./icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "./icons/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

## 4. Auditoria de Permissões Android
Nenhum AndroidManifest.xml encontrado na árvore local (verificar workflow do GitHub Actions).
### Chamadas de permissão e WakeLock no código JS/TS:
```
./www/js/app.js:7:import { startNotificationScheduler } from './services/notifications.js';
./www/js/app.js:612:startNotificationScheduler();
./www/js/modules/guia.js:6:import { requestNotificationPermission, getNotificationPermission } from '../services/notifications.js';
./www/js/modules/guia.js:137:  const notifPerm = getNotificationPermission();
./www/js/modules/guia.js:570:    await requestNotificationPermission();
./www/js/services/drive.js:14:  getNotificationPermission,
./www/js/services/drive.js:15:  requestNotificationPermission,
./www/js/services/drive.js:16:  fireSystemNotification
./www/js/services/drive.js:678:  const perm = getNotificationPermission();
./www/js/services/drive.js:1071:    await requestNotificationPermission();
./www/js/services/drive.js:1075:    fireSystemNotification('HollowOS', 'Notificação de teste funcionando!');
./www/js/services/kitchen.js:7:import { fireSystemNotification } from './notifications.js';
./www/js/services/kitchen.js:48:        fireSystemNotification('HollowOS Cozinha', `Timer finalizado: ${t.label}`);
./www/js/services/notifications.js:8:export function getNotificationPermission() {
./www/js/services/notifications.js:9:  if (typeof Notification === 'undefined') return 'unsupported';
./www/js/services/notifications.js:10:  return Notification.permission; // 'default' | 'granted' | 'denied'
./www/js/services/notifications.js:13:export async function requestNotificationPermission() {
./www/js/services/notifications.js:14:  if (typeof Notification === 'undefined') {
./www/js/services/notifications.js:18:  const perm = await Notification.requestPermission();
./www/js/services/notifications.js:22:    fireSystemNotification('HollowOS', 'Notificações ativadas! Você será avisado nos horários das suas rotinas.');
./www/js/services/notifications.js:30:export function fireSystemNotification(title, body) {
./www/js/services/notifications.js:34:  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
./www/js/services/notifications.js:36:      new Notification(title, {
./www/js/services/notifications.js:42:      // Alguns navegadores mobile exigem SW para Notification()
./www/js/services/notifications.js:44:        reg?.showNotification?.(title, { body, icon: './icons/icon-192.png' });
./www/js/services/notifications.js:67:        fireSystemNotification(`Rotina: ${rt.name}`, 'Hora de iniciar sua rotina no HollowOS.');
./www/js/services/notifications.js:81:            fireSystemNotification(`Saúde: ${item.name}`, `${item.dose || 'Lembrete programado'}`);
./www/js/services/notifications.js:95:        fireSystemNotification('Hidratação', `Você bebeu ${(state.tracker.waterBlocks * 0.5).toFixed(1)}L hoje. Hora de mais 500ml!`);
./www/js/services/notifications.js:101:export function startNotificationScheduler() {
```

## 5. Diagnóstico de Cronômetro e Rede/Notícias
### Timers (verificar se usa setInterval puro ou timestamp):
```
./www/js/app.js:148:        suppressNavClickUntil = Date.now() + 250;
./www/js/app.js:185:      holdTimer = setTimeout(() => {
./www/js/app.js:213:        suppressNavClickUntil = Date.now() + 300;
./www/js/app.js:216:        suppressNavClickUntil = Date.now() + 250;
./www/js/app.js:422:    if (Date.now() < suppressNavClickUntil) return;
./www/js/app.js:434:    if (Date.now() < suppressNavClickUntil) return;
./www/js/app.js:542:    setTimeout(() => {
./www/js/app.js:611:setInterval(updateClock, 15000);
./www/js/app.js:617:  setTimeout(() => openGuideModal(render, true), 250);
./www/js/modules/estudos.js:944:  timerId = setInterval(() => {
./www/js/modules/noticias.js:145:  setTimeout(checkMorningAuto, 1200);
./www/js/modules/noticias.js:146:  setInterval(checkMorningAuto, 60 * 1000);
./www/js/modules/noticias.js:155:    setTimeout(() => loadLiveWeather(render), 20);
./www/js/modules/noticias.js:158:    setTimeout(() => ensureTodayCalendarEvents(render), 40);
./www/js/modules/rotina.js:1352:    setTimeout(() => render(), 180);
./www/js/modules/vida.js:1391:  timerId = setInterval(() => {
./www/js/services/drive.js:64:  return !!driveSession.accessToken && Date.now() < driveSession.expiresAt - 15000;
./www/js/services/drive.js:124:        driveSession.expiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
./www/js/services/drive.js:300:  autoSyncTimer = setTimeout(() => { pushStateToDrive({ silent: true, interactive: false }); }, 2500);
./www/js/services/drive.js:864:    setTimeout(() => URL.revokeObjectURL(url), 1000);
./www/js/services/kitchen.js:34:  kitchen.tickId = setInterval(() => {
./www/js/services/musicPlayer.js:273:    player.intervalId = setInterval(triggerChord, station.id === 'lofi-synth' ? 3200 : 5000);
./www/js/services/notifications.js:103:  notifInterval = setInterval(checkScheduledReminders, 25000);
./www/js/services/session.js:156:    session.timerId = setInterval(() => {
./www/js/services/session.js:186:    session.timerId = setInterval(() => {
./www/js/services/session.js:201:  session.timerId = setInterval(() => {
./www/js/services/timer.js:21:  restTimer.id = setInterval(() => {
./www/js/services/wallpaper.js:245:    resizeTimer = setTimeout(() => {
./www/js/services/weather.js:164:  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached.data;
./www/js/services/weather.js:230:  forecastCache.set(cacheKey, { ts: Date.now(), data: result });
./www/js/services/weather.js:315:  if (cached && Date.now() - cached.ts < 20 * 60 * 1000) return cached.data;
./www/js/services/weather.js:362:  forecastCache.set(cacheKey, { ts: Date.now(), data: result });
./www/js/ui.js:29:  if (firstInput) setTimeout(() => firstInput.focus(), 40);
./www/js/utils.js:82:  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
./www/js/utils.js:230:    setTimeout(() => {
```
### Chamadas externas / RSS / APIs (Notícias e Sync):
```
./www/js/app.js:18:import { renderNoticiasSection, handleNoticiasClick, startDailyNewsScheduler } from './modules/noticias.js';
./www/js/app.js:33:  const sub = ['hoje', 'semana', 'noticias', 'stats'].includes(rawSub) ? rawSub : 'hoje';
./www/js/app.js:39:        <button type="button" role="tab" aria-selected="${sub === 'noticias'}" class="sub-tab ${sub === 'noticias' ? 'active' : ''}" data-action="routine-sub" data-sub="noticias">Notícias</button>
./www/js/app.js:46:  if (sub === 'noticias') return subNav + renderNoticiasSection(render);
./www/js/defaultState.js:307:    news: {
./www/js/defaultState.js:553:          { id: 'med_1', title: 'Meditação Guiada — Foco e Presença (10 min)', url: 'https://www.youtube.com/results?search_query=meditacao+guiada+foco+10+minutos', durationMin: 10 },
./www/js/defaultState.js:554:          { id: 'med_2', title: 'Mindfulness para Ansiedade e Clareza Mental', url: 'https://www.youtube.com/results?search_query=mindfulness+guiado+ansiedade+portugues', durationMin: 10 }
./www/js/defaultState.js:587:          { id: 'spl_1', title: 'Alongamento & Mobilidade Pré-Treino (10 min)', url: 'https://www.youtube.com/results?search_query=alongamento+dinamico+mobilidade+pre+treino+10+minutos', durationMin: 10 },
./www/js/defaultState.js:588:          { id: 'spl_2', title: 'Mobilidade Articular Completa (Laércio Refundini)', url: 'https://www.youtube.com/results?search_query=mobilidade+articular+completa+laercio+refundini', durationMin: 12 }
./www/js/defaultState.js:956:        { id: 'sl_1', label: 'Letterboxd (Filmes)', type: 'Filme', url: 'https://letterboxd.com' },
./www/js/defaultState.js:957:        { id: 'sl_2', label: 'AniList (Animes & Mangás)', type: 'Anime', url: 'https://anilist.co' },
./www/js/defaultState.js:958:        { id: 'sl_3', label: 'Skoob / Goodreads (Livros)', type: 'Livro', url: 'https://www.skoob.com.br' },
./www/js/defaultState.js:959:        { id: 'sl_4', label: 'Backloggd (Jogos)', type: 'Jogo', url: 'https://www.backloggd.com' }
./www/js/defaultState.js:975:          coverUrl: 'https://covers.openlibrary.org/b/isbn/9780735211292-M.jpg',
./www/js/modules/estudos.js:716:        <input class="input" id="fcrs-d" value="${esc(course ? course.driveUrl : '')}" placeholder="https://drive.google.com/drive/folders/...">
./www/js/modules/estudos.js:720:        <input class="input" id="fcrs-p" value="${esc(course ? course.platformUrl : '')}" placeholder="https://...">
./www/js/modules/estudos.js:767:        <input class="input" id="fqd-url" value="${esc(course.driveUrl || '')}" placeholder="https://drive.google.com/...">
./www/js/modules/estudos.js:805:        <input class="input" id="fsub-d" value="${esc(subject ? subject.driveUrl : '')}" placeholder="https://drive.google.com/...">
./www/js/modules/estudos.js:874:          <input class="input" id="fhb-d" value="${esc(hobby ? hobby.driveUrl : '')}" placeholder="https://drive.google.com/...">
./www/js/modules/estudos.js:878:          <input class="input" id="fhb-r" value="${esc(hobby ? hobby.resourcesUrl : '')}" placeholder="https://...">
./www/js/modules/estudos.js:980:        <div class="field"><label class="label">Link opcional (Drive / Vídeo)</label><input class="input" id="fx-u" value="${esc(extra ? extra.url : '')}" placeholder="https://..."></div>
./www/js/modules/noticias.js:50:  const cache = state.news.todayEventsCache;
./www/js/modules/noticias.js:56:    state.news.todayEventsCache = data;
./www/js/modules/noticias.js:59:    state.news.todayEventsCache = { date: today, holidays: [], history: [] };
./www/js/modules/noticias.js:73:    const items = await fetchLiveNewsForCategories(state.news.selectedCategories, state.userCity);
./www/js/modules/noticias.js:77:    if (state.news.todayBrief && state.news.todayBrief.date && state.news.todayBrief.date !== today) {
./www/js/modules/noticias.js:78:      state.news.yesterdayBrief = state.news.todayBrief;
./www/js/modules/noticias.js:88:    state.news.todayBrief = briefObj;
./www/js/modules/noticias.js:89:    state.news.briefView = 'today';
./www/js/modules/noticias.js:90:    state.news.feedItems = items;
./www/js/modules/noticias.js:91:    state.news.lastSummary = summary;
./www/js/modules/noticias.js:92:    state.news.lastSummaryDate = today;
./www/js/modules/noticias.js:93:    state.news.lastFetchAt = briefObj.fetchAt;
./www/js/modules/noticias.js:94:    state.news.lastAutoBriefDate = today;
./www/js/modules/noticias.js:122:    const targetHour = Number(state.news.autoBriefHour ?? 6);
./www/js/modules/noticias.js:125:    if (state.news.todayEventsCache?.date !== today) {
./www/js/modules/noticias.js:130:    if (state.news.todayBrief?.date && state.news.todayBrief.date !== today) {
./www/js/modules/noticias.js:131:      state.news.yesterdayBrief = state.news.todayBrief;
./www/js/modules/noticias.js:132:      state.news.todayBrief = null;
./www/js/modules/noticias.js:138:    if (online && hour >= targetHour && state.news.lastAutoBriefDate !== today && !fetchingNews) {
```

## 6. Pontos Pendentes (TODO / FIXME)
```
Nenhum TODO encontrado.
```
