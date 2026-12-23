import { state, saveState } from '../state.js';
import { uid, esc, safeHref, extractYouTubeId, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { openModal } from '../ui.js';
import { getAudioCtx, playSfx } from './sound.js';
import { haptic } from './permissions.js';

/* ==================== RÁDIOS GRATUITAS SEM ANÚNCIOS (SOMAFM — ÁUDIO REAL) ==================== */
export const FREE_STREAM_STATIONS = [
  {
    id: 'somafm-groovesalad',
    name: 'Groove Salad',
    desc: 'Ambient & chill beats',
    tag: 'Chill',
    bg: 'linear-gradient(145deg, #0d2b2a 0%, #165954 55%, #07191a 100%)',
    image: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=720&q=75',
    url: 'https://ice2.somafm.com/groovesalad-128-mp3'
  },
  {
    id: 'somafm-dronezone',
    name: 'Drone Zone',
    desc: 'Atmosfera espacial profunda',
    tag: 'Deep',
    bg: 'linear-gradient(145deg, #0b1026 0%, #1c2856 55%, #060916 100%)',
    image: 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?auto=format&fit=crop&w=720&q=75',
    url: 'https://ice2.somafm.com/dronezone-128-mp3'
  },
  {
    id: 'somafm-vaporwaves',
    name: 'Vaporwaves',
    desc: 'Synth & chillwave retrô',
    tag: 'Synth',
    bg: 'linear-gradient(145deg, #270e33 0%, #5b1b6d 55%, #12061c 100%)',
    image: 'https://images.unsplash.com/photo-1534796636912-3b95b3ab5986?auto=format&fit=crop&w=720&q=75',
    url: 'https://ice2.somafm.com/vaporwaves-128-mp3'
  },
  {
    id: 'somafm-deepspace',
    name: 'Deep Space One',
    desc: 'Leitura e escrita sem vocais',
    tag: 'Leitura',
    bg: 'linear-gradient(145deg, #071422 0%, #10324f 55%, #050c14 100%)',
    image: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=720&q=75',
    url: 'https://ice2.somafm.com/deepspaceone-128-mp3'
  }
];

/* ==================== PAISAGENS SONORAS ESTILO CALM / GOGH (100% OFFLINE + MIXÁVEIS) ==================== */
export const OFFLINE_STATIONS = [
  {
    id: 'rain',
    name: 'Chuva na Janela',
    short: 'Chuva',
    desc: 'Gotas suaves no vidro para foco e calma',
    tag: 'Chuva',
    accent: '#38bdf8',
    bg: 'linear-gradient(160deg, #0b1e30 0%, #163b57 52%, #08131e 100%)',
    image: 'https://images.unsplash.com/photo-1515694346937-94d85e41e6f0?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'lofi-synth',
    name: 'Quarto Lo-fi',
    short: 'Lo-fi',
    desc: 'Acordes Rhodes quentes + estalo de vinil',
    tag: 'gogh Focus',
    accent: '#c084fc',
    bg: 'linear-gradient(160deg, #1d1130 0%, #432366 52%, #11091d 100%)',
    image: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'fireplace',
    name: 'Lareira na Cabana',
    short: 'Lareira',
    desc: 'Brasas quentes estalando em noite fria',
    tag: 'Aconchego',
    accent: '#fb923c',
    bg: 'linear-gradient(160deg, #2d1408 0%, #662d10 52%, #1a0b04 100%)',
    image: 'https://images.unsplash.com/photo-1542621334-a254cf47733d?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'forest',
    name: 'Floresta & Brisa',
    short: 'Floresta',
    desc: 'Vento calmo atravessando pinheiros',
    tag: 'Natureza',
    accent: '#34d399',
    bg: 'linear-gradient(160deg, #092118 0%, #134a36 52%, #06140f 100%)',
    image: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'ocean',
    name: 'Ondas do Mar',
    short: 'Maré',
    desc: 'Maré lenta subindo e recuando na areia',
    tag: 'Calma',
    accent: '#2dd4bf',
    bg: 'linear-gradient(160deg, #08232d 0%, #0e5263 52%, #05141a 100%)',
    image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'cafe',
    name: 'Café Chuvoso',
    short: 'Café',
    desc: 'Atmosfera quente de cafeteria para estudar',
    tag: 'Estudo',
    accent: '#fbbf24',
    bg: 'linear-gradient(160deg, #241911 0%, #4d3524 52%, #140e09 100%)',
    image: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'ambient-pad',
    name: 'Céu Estrelado',
    short: 'Noite',
    desc: 'Harmônicos lentos para leitura e sono',
    tag: 'Sono',
    accent: '#818cf8',
    bg: 'linear-gradient(160deg, #0b1029 0%, #1f2b66 52%, #060917 100%)',
    image: 'https://images.unsplash.com/photo-1475274047050-1d0c0975c63e?auto=format&fit=crop&w=720&q=75'
  },
  {
    id: 'brown-noise',
    name: 'Foco Profundo TDAH',
    short: 'Ruído',
    desc: 'Ruído marrom grave que silencia distrações',
    tag: 'TDAH',
    accent: '#40eac4',
    bg: 'linear-gradient(160deg, #0a1f1e 0%, #154542 52%, #061212 100%)',
    image: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=720&q=75'
  }
];

/* ==================== CENAS PRONTAS ESTILO GOGH FOCUS AVATAR (MULTI-CAMADAS) ==================== */
const FOCUS_SCENES = [
  {
    id: 'scene_rain_room',
    name: 'Quarto na Chuva',
    desc: 'Lo-fi suave + chuva batendo no vidro',
    image: 'https://images.unsplash.com/photo-1515694346937-94d85e41e6f0?auto=format&fit=crop&w=720&q=75',
    bg: 'linear-gradient(145deg, #121d33, #2c214a)',
    layers: { 'lofi-synth': 0.72, rain: 0.56 }
  },
  {
    id: 'scene_cozy_cabin',
    name: 'Cabana & Lareira',
    desc: 'Lareira estalando + chuva lá fora',
    image: 'https://images.unsplash.com/photo-1542621334-a254cf47733d?auto=format&fit=crop&w=720&q=75',
    bg: 'linear-gradient(145deg, #33160a, #1d283a)',
    layers: { fireplace: 0.72, rain: 0.45, 'ambient-pad': 0.30 }
  },
  {
    id: 'scene_study_cafe',
    name: 'Café de Estudo',
    desc: 'Cafeteria acolhedora + lo-fi + garoa',
    image: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=720&q=75',
    bg: 'linear-gradient(145deg, #2a1c12, #252036)',
    layers: { cafe: 0.62, 'lofi-synth': 0.64, rain: 0.28 }
  },
  {
    id: 'scene_deep_sleep',
    name: 'Noite à Beira-Mar',
    desc: 'Ondas lentas + harmônicos para desligar',
    image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=720&q=75',
    bg: 'linear-gradient(145deg, #07222e, #141c45)',
    layers: { ocean: 0.74, 'ambient-pad': 0.44 }
  },
  {
    id: 'scene_adhd_lock',
    name: 'Hiperfoco TDAH',
    desc: 'Ruído marrom grave + chuva constante',
    image: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=720&q=75',
    bg: 'linear-gradient(145deg, #0a2422, #102b3d)',
    layers: { 'brown-noise': 0.68, rain: 0.36 }
  }
];

/* ==================== PLAYLISTS CURADAS ==================== */
export const CURATED_PLAYLISTS = [
  { id: 'pl_lofi_girl', title: 'Lofi Hip Hop Radio — Beats to Study/Relax', url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk', tag: 'Lo-fi' },
  { id: 'pl_synthwave', title: 'Synthwave Radio — Chill / Retro Beats', url: 'https://www.youtube.com/watch?v=4xDzrJKXOOY', tag: 'Synthwave' },
  { id: 'pl_piano', title: 'Peaceful Piano & Deep Focus', url: 'https://www.youtube.com/results?search_query=peaceful+piano+study+focus+playlist', tag: 'Foco' },
  { id: 'pl_vgm', title: 'Cozy Video Game Lo-fi (Hollow / Indie)', url: 'https://www.youtube.com/results?search_query=hollow+knight+zelda+lofi+study+beats', tag: 'Games Lo-fi' }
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

/* ==================== ESTADO DO PLAYER & ENGINE MULTI-CAMADAS ==================== */
const player = {
  playing: false,
  sourceType: 'none', // 'offline' | 'stream' | 'track'
  activeId: '',
  activeSceneId: '',
  title: '',
  subtitle: '',
  coverImage: '',
  coverBg: '',
  audioEl: null,
  objectUrl: '',
  tracksCache: [],
  uiTab: 'scenes', // 'scenes' | 'mixer' | 'radios' | 'library'
  // Web Audio master & active ambient channels (map stationId -> { gain, vol, stop() })
  masterGain: null,
  channels: new Map(),
  // Sleep timer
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
    : 'lofi-synth';
  startOfflineStation(fallback);
  return true;
}

function getMusicVol() {
  return Math.max(0.02, Math.min(1, Number(state.audio?.musicVolume ?? 0.42)));
}

function ensureMasterGain(ctx) {
  if (!player.masterGain) {
    const master = ctx.createGain();
    master.gain.value = getMusicVol() * 0.52;
    master.connect(ctx.destination);
    player.masterGain = master;
  }
  return player.masterGain;
}

function stopChannel(stationId) {
  const ch = player.channels.get(stationId);
  if (!ch) return;
  try { ch.stop(); } catch (err) {}
  player.channels.delete(stationId);
}

function stopOfflineEngine() {
  Array.from(player.channels.keys()).forEach(stopChannel);
  if (player.masterGain) {
    try { player.masterGain.disconnect(); } catch (err) {}
    player.masterGain = null;
  }
}

function stopTrackElement() {
  if (player.audioEl) {
    player.audioEl.pause();
    player.audioEl.src = '';
    player.audioEl = null;
  }
  if (player.objectUrl) {
    try { URL.revokeObjectURL(player.objectUrl); } catch (err) {}
    player.objectUrl = '';
  }
}

function clearSleepTimer() {
  if (player.sleepTimerId) {
    clearTimeout(player.sleepTimerId);
    player.sleepTimerId = null;
  }
  player.sleepEndMs = 0;
  player.sleepMinutes = 0;
}

export function stopMusic() {
  stopOfflineEngine();
  stopTrackElement();
  clearSleepTimer();
  player.playing = false;
  player.sourceType = 'none';
  player.activeSceneId = '';
  renderMusicMiniBar();
}

/* ==================== SÍNTESE PROCEDURAL REALISTA POR AMBIENTE ==================== */
function createNoiseBuffer(ctx, type = 'brown', seconds = 5) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    if (type === 'brown') {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.1;
    } else if (type === 'vinyl') {
      data[i] = Math.random() > 0.9982 ? (Math.random() * 2 - 1) * 0.42 : white * 0.02;
    } else if (type === 'fire') {
      last = (last + 0.03 * white) / 1.03;
      const crackle = Math.random() > 0.9992 ? (Math.random() * 2 - 1) * 0.95 : 0;
      data[i] = last * 2.2 + crackle;
    } else {
      // smooth pink noise
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.018) * 1.45;
    }
  }
  return buf;
}

function startAmbientChannel(stationId, vol = 0.72) {
  const ctx = getAudioCtx();
  if (!ctx) return false;
  if (player.channels.has(stationId)) {
    setChannelVolume(stationId, vol);
    return true;
  }

  const master = ensureMasterGain(ctx);
  const chGain = ctx.createGain();
  chGain.gain.value = Math.max(0.05, Math.min(1, vol));
  chGain.connect(master);

  const stops = [];
  const intervals = [];

  if (stationId === 'brown-noise') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'brown', 5);
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 300;
    flt.Q.value = 0.7;
    src.connect(flt);
    flt.connect(chGain);
    src.start();
    stops.push(() => src.stop());
  } else if (stationId === 'rain') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'pink', 5);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 0.42;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    src.connect(bp);
    bp.connect(lp);
    lp.connect(chGain);
    src.start();
    stops.push(() => src.stop());

    // Gentle occasional window droplets
    const dropTimer = setInterval(() => {
      if (!player.channels.has(stationId)) return;
      if (Math.random() > 0.55) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = 900 + Math.random() * 900;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.045);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.035, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(g);
      g.connect(chGain);
      osc.start(now);
      osc.stop(now + 0.06);
    }, 340);
    intervals.push(dropTimer);
  } else if (stationId === 'fireplace') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'fire', 5);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 950;
    src.connect(lp);
    lp.connect(chGain);
    src.start();
    stops.push(() => src.stop());

    // Cozy amber pops
    const popTimer = setInterval(() => {
      if (!player.channels.has(stationId) || Math.random() > 0.48) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160 + Math.random() * 260, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.03);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.08, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      osc.connect(g);
      g.connect(chGain);
      osc.start(now);
      osc.stop(now + 0.04);
    }, 280);
    intervals.push(popTimer);
  } else if (stationId === 'forest') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'pink', 5);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 640;
    bp.Q.value = 1.1;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 280;
    lfo.connect(lfoGain);
    lfoGain.connect(bp.frequency);

    src.connect(bp);
    bp.connect(chGain);
    src.start();
    lfo.start();
    stops.push(() => src.stop(), () => lfo.stop());
  } else if (stationId === 'ocean') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'pink', 5);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const waveGain = ctx.createGain();
    waveGain.gain.value = 0.55;

    const lfo = ctx.createOscillator();
    const lfoAmp = ctx.createGain();
    lfo.frequency.value = 0.11; // ~9s ocean wave cycle
    lfoAmp.gain.value = 0.38;
    lfo.connect(lfoAmp);
    lfoAmp.connect(waveGain.gain);

    const lfoFlt = ctx.createGain();
    lfoFlt.gain.value = 260;
    lfo.connect(lfoFlt);
    lfoFlt.connect(lp.frequency);

    src.connect(lp);
    lp.connect(waveGain);
    waveGain.connect(chGain);
    src.start();
    lfo.start();
    stops.push(() => src.stop(), () => lfo.stop());
  } else if (stationId === 'cafe') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'brown', 5);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 460;
    bp.Q.value = 0.65;
    src.connect(bp);
    bp.connect(chGain);
    src.start();
    stops.push(() => src.stop());

    // Soft porcelain cup clink occasionally
    const clinkTimer = setInterval(() => {
      if (!player.channels.has(stationId) || Math.random() > 0.22) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1650 + Math.random() * 550, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.022, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g);
      g.connect(chGain);
      osc.start(now);
      osc.stop(now + 0.2);
    }, 1800);
    intervals.push(clinkTimer);
  } else if (stationId === 'lofi-synth' || stationId === 'ambient-pad') {
    if (stationId === 'lofi-synth') {
      const vinyl = ctx.createBufferSource();
      vinyl.buffer = createNoiseBuffer(ctx, 'vinyl', 3);
      vinyl.loop = true;
      const vGain = ctx.createGain();
      vGain.gain.value = 0.15;
      vinyl.connect(vGain);
      vGain.connect(chGain);
      vinyl.start();
      stops.push(() => vinyl.stop());
    }

    const chords = stationId === 'lofi-synth'
      ? [
          [174.61, 220.00, 261.63, 329.63],
          [164.81, 196.00, 246.94, 293.66],
          [146.83, 174.61, 220.00, 261.63],
          [130.81, 164.81, 196.00, 246.94]
        ]
      : [
          [130.81, 196.00, 246.94, 329.63],
          [110.00, 164.81, 220.00, 261.63],
          [146.83, 220.00, 261.63, 329.63]
        ];
    let idx = 0;

    const triggerChord = () => {
      if (!player.channels.has(stationId)) return;
      const chord = chords[idx % chords.length];
      idx++;
      const dur = stationId === 'lofi-synth' ? 3.5 : 5.6;
      const now = ctx.currentTime;
      chord.forEach((hz, i) => {
        const osc = ctx.createOscillator();
        const flt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(hz + (Math.random() - 0.5) * 0.6, now);
        flt.type = 'lowpass';
        flt.frequency.value = stationId === 'lofi-synth' ? 880 : 620;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11, now + (stationId === 'lofi-synth' ? 0.12 : 1.1));
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(flt);
        flt.connect(g);
        g.connect(chGain);
        osc.start(now + i * 0.04);
        osc.stop(now + dur + 0.08);
      });
    };

    const timer = setInterval(triggerChord, stationId === 'lofi-synth' ? 3200 : 5000);
    intervals.push(timer);

    player.channels.set(stationId, {
      gain: chGain,
      vol,
      stop: () => {
        intervals.forEach(clearInterval);
        stops.forEach(fn => { try { fn(); } catch (e) {} });
        try { chGain.disconnect(); } catch (e) {}
      }
    });
    triggerChord();
    return true;
  }

  player.channels.set(stationId, {
    gain: chGain,
    vol,
    stop: () => {
      intervals.forEach(clearInterval);
      stops.forEach(fn => { try { fn(); } catch (e) {} });
      try { chGain.disconnect(); } catch (e) {}
    }
  });
  return true;
}

function setChannelVolume(stationId, vol) {
  const ch = player.channels.get(stationId);
  if (!ch) return;
  ch.vol = Math.max(0.05, Math.min(1, vol));
  if (ch.gain) ch.gain.gain.value = ch.vol;
}

function syncMixMetadata() {
  const activeIds = Array.from(player.channels.keys());
  if (!activeIds.length) {
    stopMusic();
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
    player.subtitle = activeList.map(s => s.short).join(' + ');
    player.coverImage = scene.image;
    player.coverBg = scene.bg;
  } else if (activeList.length === 1) {
    player.title = first.name;
    player.subtitle = first.desc;
    player.coverImage = first.image;
    player.coverBg = first.bg;
  } else {
    player.title = `Mix · ${activeList.map(s => s.short).slice(0, 3).join(' + ')}`;
    player.subtitle = `${activeList.length} camadas ativas`;
    player.coverImage = first.image;
    player.coverBg = first.bg;
  }
  renderMusicMiniBar();
}

function startOfflineStation(stationId) {
  stopTrackElement();
  stopOfflineEngine();
  player.activeSceneId = '';
  const st = OFFLINE_STATIONS.find(s => s.id === stationId) || OFFLINE_STATIONS[0];
  if (!startAmbientChannel(st.id, 0.78)) {
    toast('Áudio indisponível neste navegador.', 'amber');
    return;
  }
  syncMixMetadata();
}

function toggleAmbientLayer(stationId) {
  stopTrackElement();
  player.activeSceneId = '';
  if (player.channels.has(stationId)) {
    stopChannel(stationId);
    syncMixMetadata();
    return;
  }
  if (!startAmbientChannel(stationId, 0.65)) {
    toast('Áudio indisponível neste navegador.', 'amber');
    return;
  }
  syncMixMetadata();
}

function startFocusScene(sceneId) {
  const scene = FOCUS_SCENES.find(s => s.id === sceneId);
  if (!scene) return;
  stopTrackElement();
  stopOfflineEngine();
  player.activeSceneId = scene.id;
  let startedAny = false;
  Object.entries(scene.layers).forEach(([id, vol]) => {
    if (startAmbientChannel(id, vol)) startedAny = true;
  });
  if (!startedAny) {
    toast('Áudio indisponível neste navegador.', 'amber');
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
    stopMusic();
    const url = URL.createObjectURL(rec.blob);
    const audio = new Audio(url);
    audio.volume = getMusicVol();
    audio.loop = player.tracksCache.length <= 1;
    audio.onended = () => {
      if (player.tracksCache.length > 1) {
        const idx = player.tracksCache.findIndex(t => t.id === trackId);
        const next = player.tracksCache[(idx + 1) % player.tracksCache.length];
        if (next) playUploadedTrack(next.id);
      }
    };
    await audio.play();
    player.audioEl = audio;
    player.objectUrl = url;
    player.playing = true;
    player.sourceType = 'track';
    player.activeId = rec.id;
    player.title = rec.name;
    player.subtitle = 'Música local offline';
    player.coverImage = '';
    player.coverBg = 'linear-gradient(145deg, #102a27, #1c3a52)';
    renderMusicMiniBar();
  } catch (err) {
    toast('Não foi possível reproduzir esta faixa.', 'rose');
  }
}

export function setMusicVolume(vol) {
  state.audio = state.audio || {};
  state.audio.musicVolume = Math.max(0.02, Math.min(1, Number(vol) || 0.42));
  if (player.masterGain) player.masterGain.gain.value = state.audio.musicVolume * 0.52;
  if (player.audioEl) player.audioEl.volume = state.audio.musicVolume;
  saveState({ notify: false });
}

export function startStreamStation(stationId) {
  const st = FREE_STREAM_STATIONS.find(s => s.id === stationId);
  if (!st) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    toast('Sem internet — use os ambientes offline ou o Mixer.', 'amber');
    return;
  }
  stopOfflineEngine();
  stopTrackElement();
  player.activeSceneId = '';

  const audio = new Audio();
  audio.src = st.url;
  audio.volume = getMusicVol();
  audio.crossOrigin = 'anonymous';
  audio.play().catch(() => {
    toast('Rádio indisponível no momento — tente outro canal ou modo offline.', 'amber');
    stopMusic();
  });

  player.audioEl = audio;
  player.playing = true;
  player.sourceType = 'stream';
  player.activeId = st.id;
  player.title = st.name;
  player.subtitle = `${st.desc} · SomaFM`;
  player.coverImage = st.image;
  player.coverBg = st.bg;

  state.audio = state.audio || {};
  state.audio.lastStation = st.id;
  saveState({ notify: false });
  renderMusicMiniBar();
  toast(`Tocando rádio: ${st.name}`, 'emerald');
}

export function startAtmosphere(atmoId = 'none') {
  if (!atmoId || atmoId === 'none') {
    stopMusic();
    return;
  }
  if (OFFLINE_STATIONS.some(s => s.id === atmoId)) {
    startOfflineStation(atmoId);
    return;
  }
  if (FREE_STREAM_STATIONS.some(s => s.id === atmoId)) {
    startStreamStation(atmoId);
  }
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
    stopMusic();
    toast('Som encerrado pelo timer de sono.', '');
  }, mins * 60 * 1000);
  toast(`Som vai parar automaticamente em ${mins} min.`, 'emerald');
}

export function renderMusicMiniBar() {
  const bar = document.getElementById('music-mini-bar');
  if (!bar) return;

  const topEq = document.getElementById('top-music-eq');
  if (topEq) topEq.classList.toggle('playing', player.playing);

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

/* ==================== MODAL REFEITO — ESTILO CALM + GOGH FOCUS AVATAR ==================== */
export async function openMusicModal(render = () => {}, { preserveScroll = false } = {}) {
  player.tracksCache = await getAllTracksMeta();
  const volPct = Math.round(getMusicVol() * 100);
  const tab = player.uiTab || 'scenes';
  const customPlaylists = state.audio?.customPlaylists || [];
  const allPlaylists = [...CURATED_PLAYLISTS, ...customPlaylists];
  const activeEmbed = state.audio?.activeEmbedUrl || '';
  const embedYtId = extractYouTubeId(activeEmbed);
  const activeLayersCount = player.channels.size;
  const heroBg = player.playing && player.coverBg
    ? player.coverBg
    : 'linear-gradient(150deg, #0b1c2d 0%, #1b284d 55%, #09131e 100%)';
  const heroImg = player.playing && player.coverImage
    ? player.coverImage
    : OFFLINE_STATIONS[0].image;

  const sleepRemainMin = player.sleepEndMs > Date.now()
    ? Math.max(1, Math.ceil((player.sleepEndMs - Date.now()) / 60000))
    : 0;

  let bodyTabHtml = '';

  if (tab === 'scenes') {
    bodyTabHtml = `
      <div class="calm-section-head">
        <span class="tiny mono dim">CENAS RÁPIDAS · GOGH FOCUS</span>
      </div>
      <div class="calm-scenes-strip">
        ${FOCUS_SCENES.map(sc => {
          const active = player.playing && player.activeSceneId === sc.id;
          return `
            <button type="button" class="calm-scene-pill ${active ? 'active' : ''}" style="background:${sc.bg}" data-action="music-play-scene" data-scid="${esc(sc.id)}">
              <img src="${esc(sc.image)}" alt="" class="calm-card-img" loading="lazy" decoding="async" onerror="this.style.display='none'">
              <span class="calm-card-scrim"></span>
              <span class="calm-scene-pill-body">
                <strong class="calm-scene-pill-title">${esc(sc.name)}</strong>
                <span class="calm-scene-pill-sub">${esc(sc.desc)}</span>
              </span>
              ${active ? `<span class="calm-live-dot">●</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="calm-section-head mt-2">
        <span class="tiny mono dim">PAISAGENS SONORAS · TOQUE PARA OUVIR OU + PARA MIXAR</span>
      </div>
      <div class="calm-sound-grid">
        ${OFFLINE_STATIONS.map(st => {
          const inMix = player.playing && player.sourceType === 'offline' && player.channels.has(st.id);
          return `
            <div class="calm-sound-card ${inMix ? 'active' : ''}" style="background:${st.bg};--calm-accent:${st.accent}">
              <img src="${esc(st.image)}" alt="" class="calm-card-img" loading="lazy" decoding="async" onerror="this.style.display='none'">
              <span class="calm-card-scrim"></span>

              <button type="button" class="calm-card-hit" data-action="music-play-offline" data-sid="${esc(st.id)}" aria-label="Tocar ${esc(st.name)}">
                <div class="calm-card-top">
                  <span class="calm-card-tag">${esc(st.tag)}</span>
                </div>
                <div class="calm-card-bottom">
                  <div class="calm-card-title">${esc(st.name)}</div>
                  <div class="calm-card-desc">${esc(st.desc)}</div>
                </div>
              </button>

              <button
                type="button"
                class="calm-card-mix-btn ${inMix ? 'on' : ''}"
                data-action="music-toggle-layer"
                data-sid="${esc(st.id)}"
                title="${inMix ? 'Remover do mix' : 'Adicionar ao mix atual'}"
                aria-label="${inMix ? 'Remover do mix' : 'Adicionar ao mix'}"
              >${inMix ? '✓' : '+'}</button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (tab === 'mixer') {
    bodyTabHtml = `
      <div class="calm-mixer-intro">
        <div>
          <div class="small bold">Mesa de Ambiente (estilo gogh)</div>
          <div class="tiny muted">Misture chuva, lareira, lo-fi e cafeteria ao mesmo tempo com volumes independentes.</div>
        </div>
        ${activeLayersCount > 0 ? `<span class="badge badge-cyan">${activeLayersCount} ${activeLayersCount === 1 ? 'camada' : 'camadas'}</span>` : ''}
      </div>

      <div class="calm-mixer-list">
        ${OFFLINE_STATIONS.map(st => {
          const ch = player.channels.get(st.id);
          const on = !!ch;
          const chVol = on ? Math.round(ch.vol * 100) : 65;
          return `
            <div class="calm-mixer-row ${on ? 'active' : ''}" style="--calm-accent:${st.accent}">
              <button type="button" class="calm-mixer-thumb" style="background:${st.bg}" data-action="music-toggle-layer" data-sid="${esc(st.id)}" aria-label="${on ? 'Desligar' : 'Ligar'} ${esc(st.name)}">
                <img src="${esc(st.image)}" alt="" loading="lazy" decoding="async" onerror="this.style.display='none'">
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
  } else if (tab === 'radios') {
    bodyTabHtml = `
      <div class="calm-section-head">
        <span class="tiny mono dim">RÁDIOS AO VIVO SEM ANÚNCIOS · SOMAFM</span>
      </div>
      <div class="calm-sound-grid">
        ${FREE_STREAM_STATIONS.map(st => {
          const active = player.playing && player.sourceType === 'stream' && player.activeId === st.id;
          return `
            <div class="calm-sound-card calm-radio-card ${active ? 'active' : ''}" style="background:${st.bg}">
              <img src="${esc(st.image)}" alt="" class="calm-card-img" loading="lazy" decoding="async" onerror="this.style.display='none'">
              <span class="calm-card-scrim"></span>
              <button type="button" class="calm-card-hit" data-action="music-play-stream" data-sid="${esc(st.id)}">
                <div class="calm-card-top">
                  <span class="calm-card-tag">${active ? '● AO VIVO' : esc(st.tag)}</span>
                </div>
                <div class="calm-card-bottom">
                  <div class="calm-card-title">${esc(st.name)}</div>
                  <div class="calm-card-desc">${esc(st.desc)}</div>
                </div>
              </button>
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
            <div>
              <div class="small bold">Minhas Músicas Offline</div>
              <div class="tiny muted">MP3, WAV, OGG ou M4A salvos localmente no aparelho.</div>
            </div>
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
          ` : `<p class="tiny dim">Nenhuma faixa local enviada ainda.</p>`}
        </div>

        <div class="card col">
          <div class="between">
            <div class="small bold">Playlists Lo-fi & YouTube</div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="music-add-pl">+ Link</button>
          </div>
          ${embedYtId ? `
            <div style="position:relative;padding-top:46%;border:1px solid var(--border);overflow:hidden;border-radius:var(--radius-md)">
              <iframe src="https://www.youtube.com/embed/${esc(embedYtId)}?autoplay=0" title="Player YouTube" allow="autoplay; encrypted-media" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
            </div>
          ` : ''}
          <div class="col" style="gap:6px">
            ${allPlaylists.map(pl => {
              const ytId = extractYouTubeId(pl.url);
              const isCustom = customPlaylists.some(c => c.id === pl.id);
              return `
                <div class="between" style="padding:8px 10px;border:1px solid var(--border-soft);border-radius:var(--radius-sm);background:var(--surface-1)">
                  <div style="min-width:0">
                    <div class="small bold trunc-1">${esc(pl.title)}</div>
                    <span class="tiny dim mono">${esc(pl.tag || 'Playlist')}</span>
                  </div>
                  <div class="row" style="gap:4px;flex-shrink:0">
                    ${ytId ? `<button type="button" class="btn btn-xs btn-cyan" data-action="music-embed-pl" data-url="${esc(pl.url)}">▶ Embutir</button>` : ''}
                    <a class="btn btn-xs btn-ghost" href="${esc(safeHref(pl.url))}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>
                    ${isCustom ? `<button type="button" class="btn btn-icon danger" data-action="music-del-pl" data-pid="${esc(pl.id)}">${icon('trash', 12)}</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  openModal(
    'Som & Atmosfera',
    `
      <div class="col calm-studio" style="gap:12px">
        <!-- HERO ATMOSFÉRICO ESTILO CALM -->
        <div class="calm-hero-stage ${player.playing ? 'is-playing' : ''}" style="background:${heroBg}">
          <img src="${esc(heroImg)}" alt="" class="calm-hero-img" decoding="async" onerror="this.style.display='none'">
          <span class="calm-hero-scrim"></span>

          <div class="calm-hero-top">
            <span class="calm-hero-status">
              <span class="eq-bars ${player.playing ? 'playing' : ''}"><span></span><span></span><span></span></span>
              <span>${player.playing ? 'TOCANDO AGORA' : 'MODO SILÊNCIO'}</span>
            </span>
            <div class="row" style="gap:4px">
              ${[15, 30, 60].map(m => `
                <button type="button" class="calm-timer-chip ${player.sleepMinutes === m && sleepRemainMin ? 'active' : ''}" data-action="music-sleep-timer" data-min="${player.sleepMinutes === m && sleepRemainMin ? 0 : m}">
                  ${icon('moon', 10)} ${m}m
                </button>
              `).join('')}
            </div>
          </div>

          <div class="calm-hero-main">
            <div class="calm-hero-info">
              <div class="calm-hero-title">${player.playing ? esc(player.title) : 'Escolha sua paisagem sonora'}</div>
              <div class="calm-hero-sub">${player.playing ? esc(player.subtitle || 'Atmosfera ativa') : 'Toque em qualquer cena abaixo ou misture sons no Mixer'}</div>
            </div>
            ${player.playing
              ? `<button type="button" class="calm-hero-playbtn stop" data-action="music-stop" aria-label="Parar áudio">■</button>`
              : `<button type="button" class="calm-hero-playbtn" data-action="music-play-scene" data-scid="scene_rain_room" aria-label="Iniciar Quarto na Chuva">${icon('play', 16)}</button>`
            }
          </div>

          <div class="calm-hero-vol">
            <span class="calm-vol-ico" aria-hidden="true">${icon('volume', 13)}</span>
            <input type="range" min="5" max="100" value="${volPct}" class="calm-vol-slider" data-action="music-volume" aria-label="Volume geral">
            <span class="tiny mono" id="mus-vol-lbl">${volPct}%</span>
          </div>
        </div>

        <!-- NAVEGAÇÃO DO ESTÚDIO DE SOM -->
        <div class="calm-nav-pills" role="tablist">
          ${[
            ['scenes', 'Paisagens'],
            ['mixer', activeLayersCount > 1 ? `Mixer (${activeLayersCount})` : 'Mixer'],
            ['radios', 'Rádios'],
            ['library', 'Biblioteca']
          ].map(([id, lbl]) => `
            <button type="button" role="tab" aria-selected="${tab === id}" class="calm-nav-pill ${tab === id ? 'active' : ''}" data-action="music-tab" data-tab="${id}">${lbl}</button>
          `).join('')}
        </div>

        ${bodyTabHtml}
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-sound-settings">Efeitos & Cliques →</button>
      <button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Fechar</button>
    `,
    { noAutoFocus: true, preserveScroll }
  );
}

const CLICK_ACTIONS = {
  'open-music-modal': (_, render) => {
    playSfx('click');
    openMusicModal(render);
  },
  'music-tab': (el, render) => {
    player.uiTab = el.dataset.tab || 'scenes';
    playSfx('click');
    openMusicModal(render);
  },
  'music-play-scene': (el, render) => {
    haptic('light');
    startFocusScene(el.dataset.scid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-play-stream': (el, render) => {
    haptic('light');
    startStreamStation(el.dataset.sid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-play-offline': (el, render) => {
    haptic('light');
    startOfflineStation(el.dataset.sid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-toggle-layer': (el, render) => {
    haptic('light');
    toggleAmbientLayer(el.dataset.sid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-sleep-timer': (el, render) => {
    haptic('light');
    setSleepTimer(Number(el.dataset.min) || 0);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-play-track': async (el, render) => {
    haptic('light');
    await playUploadedTrack(el.dataset.tid);
    openMusicModal(render, { preserveScroll: true });
  },
  'music-next': async () => {
    if (!player.tracksCache.length) return;
    const idx = player.tracksCache.findIndex(t => t.id === player.activeId);
    const next = player.tracksCache[(idx + 1) % player.tracksCache.length];
    if (next) await playUploadedTrack(next.id);
  },
  'music-stop': (_, render) => {
    stopMusic();
    if (document.getElementById('mus-vol-lbl')) openMusicModal(render, { preserveScroll: true });
  },
  'music-del-track': async (el, render) => {
    if (player.activeId === el.dataset.tid) stopMusic();
    await deleteTrackRecord(el.dataset.tid);
    toast('Música removida.', 'amber');
    openMusicModal(render, { preserveScroll: true });
  },
  'music-embed-pl': (el, render) => {
    stopMusic();
    state.audio = state.audio || {};
    state.audio.activeEmbedUrl = el.dataset.url;
    saveState({ notify: false });
    openMusicModal(render, { preserveScroll: true });
  },
  'music-add-pl': (_, render) => {
    openModal(
      'Adicionar Playlist / Link de Música',
      `
        <div class="field"><label class="label">Nome</label><input class="input" id="fpl-title" placeholder="Ex: Minha Playlist Lo-fi"></div>
        <div class="field"><label class="label">Link (YouTube, Spotify, etc.)</label><input class="input" id="fpl-url" placeholder="https://www.youtube.com/watch?v=..."></div>
        <div class="field mb-0"><label class="label">Estilo</label><input class="input" id="fpl-tag" placeholder="Lo-fi, Clássica, Rock, Foco..."></div>
      `,
      `<button type="button" class="btn btn-primary" id="fpl-save">Salvar</button>`
    );
    document.getElementById('fpl-save').onclick = () => {
      const title = document.getElementById('fpl-title')?.value.trim();
      const url = document.getElementById('fpl-url')?.value.trim();
      if (!title || !url) return;
      state.audio = state.audio || {};
      state.audio.customPlaylists = state.audio.customPlaylists || [];
      state.audio.customPlaylists.push({ id: uid('pl'), title, url, tag: document.getElementById('fpl-tag')?.value.trim() || 'Custom' });
      saveState();
      openMusicModal(render);
    };
  },
  'music-del-pl': (el, render) => {
    state.audio.customPlaylists = (state.audio.customPlaylists || []).filter(p => p.id !== el.dataset.pid);
    saveState();
    openMusicModal(render, { preserveScroll: true });
  }
};

export function handleMusicClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleMusicChange(act, el, render) {
  if (act === 'music-upload' && el.files?.length) {
    (async () => {
      let added = 0;
      for (const file of Array.from(el.files)) {
        const cleanName = file.name.replace(/\.[^.]+$/, '');
        await saveTrackBlob({ id: uid('trk'), name: cleanName, size: file.size, blob: file });
        added++;
      }
      playSfx('pop');
      toast(`${added} música(s) salva(s) offline!`, 'emerald');
      openMusicModal(render);
    })();
    return true;
  }
  return false;
}

export function handleMusicInput(act, el) {
  if (act === 'music-volume') {
    const pct = Number(el.value) || 42;
    setMusicVolume(pct / 100);
    const lbl = document.getElementById('mus-vol-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    return true;
  }
  if (act === 'music-layer-vol') {
    const sid = el.dataset.sid;
    const pct = Number(el.value) || 65;
    if (!player.channels.has(sid)) {
      stopTrackElement();
      player.activeSceneId = '';
      startAmbientChannel(sid, pct / 100);
      syncMixMetadata();
    } else {
      setChannelVolume(sid, pct / 100);
    }
    const lbl = document.getElementById(`ch-vol-lbl-${sid}`);
    if (lbl) {
      lbl.textContent = `${pct}%`;
      lbl.classList.add('primary', 'bold');
      lbl.classList.remove('dim');
    }
    const row = el.closest('.calm-mixer-row');
    if (row) {
      row.classList.add('active');
      const playIco = row.querySelector('.calm-mixer-play');
      if (playIco) playIco.textContent = '■';
    }
    return true;
  }
  return false;
}
