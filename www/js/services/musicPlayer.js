import { uid, esc, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { openModal } from '../ui.js';
import { audioManager, MUSIC_TRACKS } from './audioManager.js';
import { haptic } from './permissions.js';

/* ==================== FAIXAS LOCAIS 100% OFFLINE (ZERO SÍNTESE / ZERO HOTLINK) ==================== */
export const OFFLINE_STATIONS = MUSIC_TRACKS;
export const FREE_STREAM_STATIONS = [];

/* ==================== CENAS MULTI-CAMADAS LOCAIS ==================== */
/** Ilustrações próprias (scripts/build-covers.mjs). */
const coverImg = (id) => `<img class="calm-card-img" src="./assets/covers/${esc(id)}.webp" alt="" loading="lazy" decoding="async">`;
const SCRIM = '<span class="calm-card-scrim" aria-hidden="true"></span>';

const FOCUS_SCENES = [
  {
    id: 'scene_lofi_rain',
    cover: 'lofi_focus',
    name: 'Lo-Fi na Chuva',
    bg: 'linear-gradient(145deg, #161433, #173a54)',
    layers: { lofi_focus: 0.80, rain_gentle: 0.50 }
  },
  {
    id: 'scene_cafe_lofi',
    cover: 'cafe_ambient',
    name: 'Café & Lo-Fi',
    bg: 'linear-gradient(145deg, #291c0d, #3b205e)',
    layers: { lofi_focus: 0.78, cafe_ambient: 0.45 }
  },
  {
    id: 'scene_piano_ocean',
    cover: 'ocean_waves',
    name: 'Piano & Maré',
    bg: 'linear-gradient(145deg, #0d1d33, #14364a)',
    layers: { piano_calm: 0.80, ocean_waves: 0.48 }
  },
  {
    id: 'scene_cabin_fire',
    cover: 'fireplace_warm',
    name: 'Cabana & Lareira',
    bg: 'linear-gradient(145deg, #2e1509, #1e2d4f)',
    layers: { fireplace_warm: 0.76, thunder_soft: 0.48 }
  },
  {
    id: 'scene_forest_stream',
    cover: 'forest_birds',
    name: 'Floresta & Riacho',
    bg: 'linear-gradient(145deg, #0b2416, #0f5245)',
    layers: { forest_birds: 0.68, river_stream: 0.55 }
  },
  {
    id: 'scene_night_zen',
    cover: 'night_crickets',
    name: 'Noite Zen',
    bg: 'linear-gradient(145deg, #171230, #172347)',
    layers: { ambient_zen: 0.76, night_crickets: 0.46 }
  }
];

/* ==================== INDEXEDDB PARA MÚSICAS ENVIADAS PELO USUÁRIO ==================== */
const DB_NAME = 'hollowos_music_v1';
const STORE_NAME = 'tracks';

function openMusicDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveTrackBlob(track) {
  const db = await openMusicDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllTracksMeta() {
  try {
    const db = await openMusicDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []).map(t => ({ id: t.id, name: t.name, size: t.size || 0 })));
      req.onerror = () => resolve([]);
    });
  } catch (err) {
    return [];
  }
}

async function getTrackRecord(id) {
  const db = await openMusicDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function deleteTrackRecord(id) {
  const db = await openMusicDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/* ==================== ESTADO DO PLAYER ==================== */
const player = {
  playing: false,
  sourceType: 'none', // 'offline' | 'track'
  activeId: '',
  activeSceneId: '',
  title: '',
  coverBg: '',
  tracksCache: [],
  uiTab: 'scenes', // 'scenes' | 'mixer' | 'library'
  sleepTimerId: null,
  sleepEndMs: 0,
  sleepMinutes: 0
};

export function isMusicPlaying() {
  return player.playing;
}

export function getMusicTitle() {
  return player.playing ? player.title : '';
}

export function toggleQuickMusic() {
  if (player.playing) {
    stopMusic();
    return false;
  }
  const fallback = player.activeId && OFFLINE_STATIONS.some(s => s.id === player.activeId)
    ? player.activeId
    : OFFLINE_STATIONS[0].id;
  startOfflineStation(fallback);
  return true;
}

function clearSleepTimer() {
  if (player.sleepTimerId) {
    clearTimeout(player.sleepTimerId);
    player.sleepTimerId = null;
  }
  player.sleepEndMs = 0;
  player.sleepMinutes = 0;
}

export function stopMusic(fadeMs = 450) {
  audioManager.stopAllMusic(fadeMs);
  clearSleepTimer();
  player.playing = false;
  player.sourceType = 'none';
  player.activeSceneId = '';
  renderMusicMiniBar();
}

function syncMixMetadata() {
  const activeIds = audioManager.getActiveMusicLayerIds().filter(id => OFFLINE_STATIONS.some(s => s.id === id));
  if (!activeIds.length) {
    stopMusic(200);
    return;
  }
  const activeList = activeIds
    .map(id => OFFLINE_STATIONS.find(s => s.id === id))
    .filter(Boolean);
  const first = activeList[0] || OFFLINE_STATIONS[0];
  const scene = player.activeSceneId ? FOCUS_SCENES.find(sc => sc.id === player.activeSceneId) : null;

  player.playing = true;
  player.sourceType = 'offline';
  player.activeId = first.id;
  if (scene) {
    player.title = scene.name;
    player.coverBg = scene.bg;
  } else if (activeList.length === 1) {
    player.title = first.name;
    player.coverBg = first.bg;
  } else {
    player.title = activeList.map(s => s.short).slice(0, 3).join(' + ');
    player.coverBg = first.bg;
  }
  renderMusicMiniBar();
}

async function startOfflineStation(stationId) {
  const st = OFFLINE_STATIONS.find(s => s.id === stationId) || OFFLINE_STATIONS[0];
  if (!st) return;

  // Fade-out suave das outras faixas
  for (const id of audioManager.getActiveMusicLayerIds()) {
    if (id !== st.id) audioManager.stopMusicLayer(id, 420);
  }
  player.activeSceneId = '';
  const ok = await audioManager.playMusicLayer(st.id, st.url, { layerVol: 0.9, loop: true, fadeMs: 600 });
  if (!ok) {
    toast('Não foi possível iniciar o áudio.', 'rose');
    return;
  }
  syncMixMetadata();
}

async function toggleAmbientLayer(stationId) {
  const st = OFFLINE_STATIONS.find(s => s.id === stationId);
  if (!st) return;

  // Remove faixa uploaded se estiver tocando
  if (player.sourceType === 'track') {
    audioManager.stopAllMusic(300);
  }

  player.activeSceneId = '';
  if (audioManager.hasMusicLayer(st.id)) {
    audioManager.stopMusicLayer(st.id, 380);
    syncMixMetadata();
    return;
  }

  const ok = await audioManager.playMusicLayer(st.id, st.url, { layerVol: 0.72, loop: true, fadeMs: 550 });
  if (!ok) {
    toast('Não foi possível iniciar esta camada.', 'rose');
    return;
  }
  syncMixMetadata();
}

async function startFocusScene(sceneId) {
  const scene = FOCUS_SCENES.find(s => s.id === sceneId);
  if (!scene) return;

  const targetIds = new Set(Object.keys(scene.layers));
  for (const id of audioManager.getActiveMusicLayerIds()) {
    if (!targetIds.has(id)) audioManager.stopMusicLayer(id, 420);
  }

  player.activeSceneId = scene.id;
  let startedAny = false;
  for (const [id, vol] of Object.entries(scene.layers)) {
    const st = OFFLINE_STATIONS.find(s => s.id === id);
    if (!st) continue;
    const ok = await audioManager.playMusicLayer(st.id, st.url, { layerVol: vol, loop: true, fadeMs: 650 });
    if (ok) startedAny = true;
  }
  if (!startedAny) {
    toast('Não foi possível iniciar a cena.', 'rose');
    return;
  }
  syncMixMetadata();
}

async function playUploadedTrack(trackId) {
  try {
    const rec = await getTrackRecord(trackId);
    if (!rec || !rec.blob) {
      toast('Faixa não encontrada.', 'amber');
      return;
    }
    audioManager.stopAllMusic(350);
    clearSleepTimer();
    const url = URL.createObjectURL(rec.blob);
    const shouldLoop = player.tracksCache.length <= 1;
    const ok = await audioManager.playMusicLayer(`track_${rec.id}`, url, {
      layerVol: 1.0,
      loop: shouldLoop,
      fadeMs: 550,
      objectUrl: url,
      onEnded: () => {
        if (player.tracksCache.length > 1) {
          const idx = player.tracksCache.findIndex(t => t.id === trackId);
          const next = player.tracksCache[(idx + 1) % player.tracksCache.length];
          if (next) playUploadedTrack(next.id);
        }
      }
    });
    if (!ok) throw new Error('play failed');

    player.playing = true;
    player.sourceType = 'track';
    player.activeId = rec.id;
    player.activeSceneId = '';
    player.title = rec.name;
    player.coverBg = 'linear-gradient(145deg, #102a27, #1c3a52)';
    renderMusicMiniBar();
  } catch (err) {
    toast('Não foi possível reproduzir esta faixa.', 'rose');
  }
}

export function setMusicVolume(vol) {
  audioManager.setMusicVolume(vol);
}

export function startAtmosphere(atmoId = 'none') {
  if (!atmoId || atmoId === 'none') {
    stopMusic();
    return;
  }
  // Mapeia IDs legados para as faixas locais reais
  const legacyMap = {
    'rain': 'rain_gentle',
    'lofi-synth': 'lofi_focus',
    'ambient-pad': 'ambient_zen',
    'brown-noise': 'rain_gentle',
    'ocean': 'ocean_waves',
    'forest': 'forest_birds',
    'fireplace': 'fireplace_warm',
    'cafe': 'cafe_ambient'
  };
  const resolved = OFFLINE_STATIONS.some(s => s.id === atmoId) ? atmoId : (legacyMap[atmoId] || OFFLINE_STATIONS[0].id);
  startOfflineStation(resolved);
}

function setSleepTimer(minutes) {
  clearSleepTimer();
  const mins = Number(minutes) || 0;
  if (mins <= 0) {
    toast('Timer de sono desativado.', '');
    return;
  }
  player.sleepMinutes = mins;
  player.sleepEndMs = Date.now() + mins * 60 * 1000;
  player.sleepTimerId = setTimeout(() => {
    stopMusic(1200);
    toast('Música encerrada pelo timer.', '');
  }, mins * 60 * 1000);
  toast(`Para automaticamente em ${mins} min.`, 'emerald');
}

export function renderMusicMiniBar() {
  const topBtn = document.getElementById('top-music-btn');
  if (topBtn) topBtn.classList.toggle('is-playing', player.playing);

  const topEq = document.getElementById('top-music-eq');
  if (topEq) {
    topEq.classList.toggle('playing', player.playing);
    topEq.classList.toggle('primary', player.playing);
  }

  const ktBtn = document.getElementById('kt-music-btn');
  if (ktBtn) ktBtn.classList.toggle('is-playing', player.playing);

  if (typeof document !== 'undefined') {
    document.dispatchEvent(new CustomEvent('hollow:music-state', {
      detail: { playing: player.playing, title: player.title }
    }));
  }

  const bar = document.getElementById('music-mini-bar');
  if (!bar) return;

  if (!player.playing) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }

  bar.classList.remove('hidden');
  bar.innerHTML = `
    <div class="eq-bars playing primary" aria-hidden="true"><span></span><span></span><span></span></div>
    <button type="button" class="btn btn-ghost btn-xs" style="border:none;padding:2px 4px" data-action="open-music-modal">
      <span class="music-mini-title">${esc(player.title)}</span>
    </button>
    <div class="row" style="gap:4px;margin-left:auto">
      ${player.sourceType === 'track' && player.tracksCache.length > 1
        ? `<button type="button" class="btn btn-icon" data-action="music-next" aria-label="Próxima faixa">⏭</button>`
        : ''}
      <button type="button" class="btn btn-icon danger" data-action="music-stop" aria-label="Parar música">■</button>
    </div>
  `;
}

/* ==================== MODAL DE MÚSICA & AMBIENTE (100% OFFLINE) ==================== */
export async function openMusicModal(render = () => {}, { preserveScroll = false } = {}) {
  player.tracksCache = await getAllTracksMeta();
  const musicOn = audioManager.isMusicEnabled();
  const volPct = Math.round(audioManager.getMusicVolume() * 100);
  const tab = player.uiTab || 'scenes';
  const activeLayersCount = audioManager.getActiveMusicLayerIds().filter(id => OFFLINE_STATIONS.some(s => s.id === id)).length;
  const sleepRemainMin = player.sleepEndMs > Date.now()
    ? Math.max(1, Math.ceil((player.sleepEndMs - Date.now()) / 60000))
    : 0;

  let bodyTabHtml;

  if (tab === 'scenes') {
    bodyTabHtml = `
      <div class="calm-scenes-strip">
        ${FOCUS_SCENES.map(sc => {
          const active = player.playing && player.activeSceneId === sc.id;
          return `
            <button type="button" class="calm-scene-pill ${active ? 'active' : ''}" style="background:${sc.bg}" data-action="music-play-scene" data-scid="${esc(sc.id)}">
              ${coverImg(sc.cover)}${SCRIM}
              <span class="calm-scene-pill-body">
                <strong class="calm-scene-pill-title">${esc(sc.name)}</strong>
              </span>
              ${active ? `<span class="calm-live-dot">●</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="calm-sound-grid mt-2">
        ${OFFLINE_STATIONS.map(st => {
          const inMix = player.playing && player.sourceType === 'offline' && audioManager.hasMusicLayer(st.id);
          return `
            <div class="calm-sound-card ${inMix ? 'active' : ''}" style="background:${st.bg};--calm-accent:${st.accent}">
              ${coverImg(st.id)}${SCRIM}
              <button type="button" class="calm-card-hit" data-action="music-play-offline" data-sid="${esc(st.id)}" aria-label="Tocar ${esc(st.name)}">
                <div class="calm-card-top">
                  <span class="calm-card-tag">${esc(st.tag)}</span>
                </div>
                <div class="calm-card-bottom">
                  <div class="calm-card-title">${esc(st.name)}</div>
                </div>
              </button>

              <button
                type="button"
                class="calm-card-mix-btn ${inMix ? 'on' : ''}"
                data-action="music-toggle-layer"
                data-sid="${esc(st.id)}"
                title="${inMix ? 'Remover do mix' : 'Misturar'}"
                aria-label="${inMix ? 'Remover do mix' : 'Misturar'}"
              >${inMix ? '✓' : '+'}</button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (tab === 'mixer') {
    bodyTabHtml = `
      <div class="calm-mixer-intro">
        <div class="small bold">Mesa de Ambiente</div>
        ${activeLayersCount > 0 ? `<span class="badge badge-cyan">${activeLayersCount}</span>` : ''}
      </div>

      <div class="calm-mixer-list">
        ${OFFLINE_STATIONS.map(st => {
          const on = audioManager.hasMusicLayer(st.id);
          const chVol = on ? Math.round(audioManager.getMusicLayerVolume(st.id) * 100) : 70;
          return `
            <div class="calm-mixer-row ${on ? 'active' : ''}" style="--calm-accent:${st.accent}">
              <button type="button" class="calm-mixer-thumb" style="background:${st.bg}" data-action="music-toggle-layer" data-sid="${esc(st.id)}" aria-label="${on ? 'Desligar' : 'Ligar'} ${esc(st.name)}">
                ${coverImg(st.id)}
                <span class="calm-mixer-play">${on ? '■' : '▶'}</span>
              </button>
              <div class="calm-mixer-body">
                <div class="between">
                  <button type="button" class="calm-mixer-name" data-action="music-toggle-layer" data-sid="${esc(st.id)}">${esc(st.name)}</button>
                  <span class="tiny mono ${on ? 'primary bold' : 'dim'}" id="ch-vol-lbl-${esc(st.id)}">${on ? `${chVol}%` : 'OFF'}</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="100"
                  value="${chVol}"
                  class="calm-mixer-slider"
                  data-action="music-layer-vol"
                  data-sid="${esc(st.id)}"
                  aria-label="Volume de ${esc(st.name)}"
                >
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else {
    bodyTabHtml = `
      <div class="col" style="gap:12px">
        <div class="card col">
          <div class="between">
            <div class="small bold">Minhas Músicas Offline</div>
            <label class="btn btn-xs btn-cyan" style="cursor:pointer">
              + Enviar áudio
              <input type="file" accept="audio/*" multiple class="hidden" data-action="music-upload">
            </label>
          </div>
          ${player.tracksCache.length ? `
            <div class="col" style="gap:6px">
              ${player.tracksCache.map(tr => {
                const active = player.playing && player.sourceType === 'track' && player.activeId === tr.id;
                return `
                  <div class="between" style="padding:8px 10px;border:1px solid ${active ? 'var(--primary)' : 'var(--border-soft)'};border-radius:var(--radius-sm);background:var(--surface-1)">
                    <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:8px;min-width:0" data-action="music-play-track" data-tid="${esc(tr.id)}">
                      <span class="tiny ${active ? 'primary' : 'muted'}">${active ? '●' : '▶'}</span>
                      <span class="small trunc-1 ${active ? 'primary bold' : ''}">${esc(tr.name)}</span>
                    </button>
                    <button type="button" class="btn btn-icon danger" data-action="music-del-track" data-tid="${esc(tr.id)}" aria-label="Remover música">${icon('trash', 13)}</button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<p class="tiny dim">Nenhuma faixa local.</p>`}
        </div>
      </div>
    `;
  }

  openModal(
    'Som & Música',
    `
      <div class="col" style="gap:12px">
        <div class="sound-modal-player ${player.playing ? 'is-playing' : ''}">
          ${player.playing ? `
            <div class="sound-now-row">
              <div class="row" style="gap:10px;min-width:0;flex:1">
                <span class="sound-now-dot" aria-hidden="true">
                  <span class="eq-bars playing primary"><span></span><span></span><span></span></span>
                </span>
                <div style="min-width:0">
                  <div class="tiny mono primary">TOCANDO</div>
                  <div class="small bold trunc-1">${esc(player.title)}</div>
                </div>
              </div>
              <button type="button" class="btn btn-xs btn-rose" data-action="music-stop" aria-label="Parar">${icon('square', 11)} Parar</button>
            </div>
          ` : ''}

          <div class="sound-ctrl-row">
            <button type="button" class="btn btn-xs ${musicOn ? 'btn-cyan' : 'btn-ghost'}" data-action="music-master-toggle" aria-pressed="${musicOn}">${musicOn ? 'Som ON' : 'Mudo'}</button>
            <input type="range" min="2" max="100" value="${volPct}" class="sound-vol-range flex-1" data-action="music-vol" aria-label="Volume da música">
            <span class="tiny mono muted" id="music-vol-lbl" style="min-width:34px;text-align:right">${volPct}%</span>
          </div>

          <div class="sound-sleep-row">
            <span class="tiny mono dim">${sleepRemainMin ? `⏱ ${sleepRemainMin}m` : 'Timer'}</span>
            <div class="row" style="gap:4px">
              ${[0, 15, 30, 60].map(m => `
                <button type="button" class="sound-sleep-chip ${player.sleepMinutes === m && m > 0 ? 'active' : ''}" data-action="music-sleep" data-min="${m}">${m === 0 ? 'OFF' : `${m}m`}</button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="sub-tabs" style="width:100%" role="tablist">
          ${[
            ['scenes', 'Ambientes'],
            ['mixer', activeLayersCount ? `Mixer (${activeLayersCount})` : 'Mixer'],
            ['library', 'Minhas']
          ].map(([id, lbl]) => `
            <button type="button" role="tab" aria-selected="${tab === id}" class="sub-tab flex-1 ${tab === id ? 'active' : ''}" data-action="music-tab" data-tab="${id}">${lbl}</button>
          `).join('')}
        </div>

        ${bodyTabHtml}
      </div>
    `,
    '',
    { noAutoFocus: true, preserveScroll }
  );
}

/* ==================== EVENTOS ==================== */
const CLICK_ACTIONS = {
  'open-music-modal': (_, render) => {
    openMusicModal(render);
  },
  'music-tab': (el, render) => {
    player.uiTab = el.dataset.tab || 'scenes';
    audioManager.playSfx('tap_soft');
    openMusicModal(render, { preserveScroll: true });
  },
  'music-master-toggle': (_, render) => {
    const next = !audioManager.isMusicEnabled();
    audioManager.setMusicEnabled(next);
    if (!next) stopMusic(350);
    audioManager.playSfx(next ? 'toggle_on' : 'toggle_off');
    openMusicModal(render, { preserveScroll: true });
  },
  'music-play-scene': async (el, render) => {
    haptic('medium');
    audioManager.playSfx('tap_primary');
    await startFocusScene(el.dataset.scid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-play-offline': async (el, render) => {
    haptic('light');
    audioManager.playSfx('tap_primary');
    await startOfflineStation(el.dataset.sid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-toggle-layer': async (el, render) => {
    haptic('light');
    const wasOn = audioManager.hasMusicLayer(el.dataset.sid);
    audioManager.playSfx(wasOn ? 'toggle_off' : 'toggle_on');
    await toggleAmbientLayer(el.dataset.sid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-sleep': (el, render) => {
    haptic('light');
    audioManager.playSfx('tap_soft');
    setSleepTimer(Number(el.dataset.min) || 0);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-play-track': async (el, render) => {
    audioManager.playSfx('tap_primary');
    await playUploadedTrack(el.dataset.tid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-next': () => {
    if (player.tracksCache.length <= 1) return;
    audioManager.playSfx('tap_soft');
    const idx = player.tracksCache.findIndex(t => t.id === player.activeId);
    const next = player.tracksCache[(idx + 1) % player.tracksCache.length];
    if (next) playUploadedTrack(next.id);
  },
  'music-del-track': async (el, render) => {
    const id = el.dataset.tid;
    if (player.activeId === id) stopMusic();
    await deleteTrackRecord(id);
    audioManager.playSfx('tap_soft');
    toast('Faixa removida.', '');
    openMusicModal(render, { preserveScroll: true });
  },
  'music-stop': (_, render) => {
    haptic('light');
    audioManager.playSfx('toggle_off');
    stopMusic();
    const modalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
    if (modalOpen) openMusicModal(render, { preserveScroll: true });
  }
};

export function handleMusicClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleMusicChange(act, el, render) {
  if (act === 'music-upload' && el.files?.length) {
    const files = Array.from(el.files);
    Promise.all(files.map(file => saveTrackBlob({
      id: uid('tr'),
      name: file.name.replace(/\.[^.]+$/, ''),
      size: file.size,
      blob: file
    }))).then(() => {
      audioManager.playSfx('task_complete');
      toast(`${files.length} faixa(s) salva(s) offline!`, 'emerald');
      openMusicModal(render, { preserveScroll: true });
    }).catch(() => toast('Falha ao salvar áudio.', 'rose'));
    return true;
  }
  return false;
}

export function handleMusicInput(act, el) {
  if (act === 'music-vol') {
    const pct = Math.max(2, Math.min(100, Number(el.value) || 45));
    setMusicVolume(pct / 100);
    const lbl = document.getElementById('music-vol-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    return true;
  }
  if (act === 'music-layer-vol') {
    const sid = el.dataset.sid;
    const pct = Math.max(5, Math.min(100, Number(el.value) || 70));
    if (!audioManager.hasMusicLayer(sid)) {
      const st = OFFLINE_STATIONS.find(s => s.id === sid);
      if (st) audioManager.playMusicLayer(st.id, st.url, { layerVol: pct / 100, loop: true, fadeMs: 350 }).then(syncMixMetadata);
    } else {
      audioManager.setMusicLayerVolume(sid, pct / 100);
    }
    const lbl = document.getElementById(`ch-vol-lbl-${sid}`);
    if (lbl) {
      lbl.textContent = `${pct}%`;
      lbl.className = 'tiny mono primary bold';
    }
    return true;
  }
  return false;
}
