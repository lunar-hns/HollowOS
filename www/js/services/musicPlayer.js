import { state, saveState } from '../state.js';
import { uid, esc, safeHref, extractYouTubeId, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal } from '../ui.js';
import { getAudioCtx, playSfx } from './sound.js';

/* ==================== RÁDIOS GRATUITAS SEM ANÚNCIOS (OPEN / SOMAFM — ÁUDIO REAL) ==================== */
export const FREE_STREAM_STATIONS = [
  { id: 'somafm-groovesalad', name: 'Groove Salad', desc: 'Ambient & chill beats (SomaFM · grátis)', url: 'https://ice2.somafm.com/groovesalad-128-mp3' },
  { id: 'somafm-dronezone', name: 'Drone Zone', desc: 'Atmosfera espacial profunda p/ foco', url: 'https://ice2.somafm.com/dronezone-128-mp3' },
  { id: 'somafm-vaporwaves', name: 'Vaporwaves', desc: 'Synth & chillwave retrô sem anúncios', url: 'https://ice2.somafm.com/vaporwaves-128-mp3' },
  { id: 'somafm-deepspace', name: 'Deep Space One', desc: 'Leitura e escrita sem vocais', url: 'https://ice2.somafm.com/deepspaceone-128-mp3' }
];

/* ==================== AMBIENTES OFFLINE (FALLBACK 100% SEM INTERNET) ==================== */
export const OFFLINE_STATIONS = [
  { id: 'lofi-synth', name: 'Lo-fi Rhodes (Offline)', desc: 'Acordes quentes gerados ao vivo + vinil suave' },
  { id: 'rain', name: 'Chuva na Janela (Offline)', desc: 'Som suave de chuva contínua para foco' },
  { id: 'brown-noise', name: 'Ruído Marrom TDAH (Offline)', desc: 'Frequência grave que acalma mente acelerada' },
  { id: 'ambient-pad', name: 'Pad Espacial Zen (Offline)', desc: 'Harmônicos lentos para leitura e escrita' }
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

/* ==================== ESTADO DO PLAYER ATIVO ==================== */
const player = {
  playing: false,
  sourceType: 'none', // 'offline' | 'track'
  activeId: '',
  title: '',
  audioEl: null,
  objectUrl: '',
  tracksCache: [],
  // Web Audio nodes for offline synth/ambience
  masterGain: null,
  noiseSource: null,
  intervalId: null,
  oscNodes: []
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
  startOfflineStation(player.activeId && OFFLINE_STATIONS.some(s => s.id === player.activeId) ? player.activeId : 'lofi-synth');
  return true;
}

function getMusicVol() {
  return Math.max(0.02, Math.min(1, Number(state.audio?.musicVolume ?? 0.35)));
}

function stopOfflineEngine() {
  if (player.intervalId) {
    clearInterval(player.intervalId);
    player.intervalId = null;
  }
  if (player.noiseSource) {
    try { player.noiseSource.stop(); } catch (err) {}
    player.noiseSource = null;
  }
  player.oscNodes.forEach(n => {
    try { n.stop(); } catch (err) {}
  });
  player.oscNodes = [];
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

export function stopMusic() {
  stopOfflineEngine();
  stopTrackElement();
  player.playing = false;
  renderMusicMiniBar();
}

function createNoiseBuffer(ctx, type = 'brown', seconds = 4) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    if (type === 'brown') {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    } else if (type === 'vinyl') {
      data[i] = (Math.random() > 0.9985 ? (Math.random() * 2 - 1) * 0.45 : white * 0.025);
    } else {
      // pink-ish rain
      last = 0.85 * last + 0.15 * white;
      data[i] = last * 1.4;
    }
  }
  return buf;
}

function startOfflineStation(stationId) {
  stopMusic();
  const ctx = getAudioCtx();
  if (!ctx) {
    toast('Áudio indisponível neste navegador.', 'amber');
    return;
  }

  const station = OFFLINE_STATIONS.find(s => s.id === stationId) || OFFLINE_STATIONS[0];
  const master = ctx.createGain();
  master.gain.value = getMusicVol() * 0.45;
  master.connect(ctx.destination);
  player.masterGain = master;

  if (station.id === 'brown-noise' || station.id === 'rain') {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, station.id === 'brown-noise' ? 'brown' : 'rain', 4);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = station.id === 'brown-noise' ? 'lowpass' : 'bandpass';
    filter.frequency.value = station.id === 'brown-noise' ? 320 : 1200;
    filter.Q.value = station.id === 'brown-noise' ? 0.7 : 0.45;

    src.connect(filter);
    filter.connect(master);
    src.start();
    player.noiseSource = src;
  } else if (station.id === 'lofi-synth' || station.id === 'ambient-pad') {
    // Subtle vinyl crackle for lo-fi
    if (station.id === 'lofi-synth') {
      const vinyl = ctx.createBufferSource();
      vinyl.buffer = createNoiseBuffer(ctx, 'vinyl', 3);
      vinyl.loop = true;
      const vGain = ctx.createGain();
      vGain.gain.value = 0.14;
      vinyl.connect(vGain);
      vGain.connect(master);
      vinyl.start();
      player.noiseSource = vinyl;
    }

    // Warm chord progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7
    const chords = station.id === 'lofi-synth'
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
      if (!player.masterGain) return;
      const chord = chords[idx % chords.length];
      idx++;
      const dur = station.id === 'lofi-synth' ? 3.4 : 5.5;
      const now = ctx.currentTime;

      chord.forEach((hz, i) => {
        const osc = ctx.createOscillator();
        const flt = ctx.createBiquadFilter();
        const g = ctx.createGain();

        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(hz + (Math.random() - 0.5) * 0.6, now);

        flt.type = 'lowpass';
        flt.frequency.value = station.id === 'lofi-synth' ? 900 : 650;

        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11, now + (station.id === 'lofi-synth' ? 0.12 : 1.1));
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(flt);
        flt.connect(g);
        g.connect(master);
        osc.start(now + i * 0.04);
        osc.stop(now + dur + 0.08);
      });
    };

    triggerChord();
    player.intervalId = setInterval(triggerChord, station.id === 'lofi-synth' ? 3200 : 5000);
  }

  player.playing = true;
  player.sourceType = 'offline';
  player.activeId = station.id;
  player.title = station.name;
  renderMusicMiniBar();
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
    renderMusicMiniBar();
  } catch (err) {
    toast('Não foi possível reproduzir esta faixa.', 'rose');
  }
}

export function setMusicVolume(vol) {
  state.audio = state.audio || {};
  state.audio.musicVolume = Math.max(0.02, Math.min(1, Number(vol) || 0.35));
  if (player.masterGain) player.masterGain.gain.value = state.audio.musicVolume * 0.45;
  if (player.audioEl) player.audioEl.volume = state.audio.musicVolume;
  saveState({ notify: false });
}

/* ==================== MINI-BARRA FLUTUANTE ==================== */
export function startStreamStation(stationId) {
  const st = FREE_STREAM_STATIONS.find(s => s.id === stationId);
  if (!st) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    toast('Sem internet — use um ambiente offline ou suas músicas locais.', 'amber');
    return;
  }
  stopOfflineEngine();
  stopTrackElement();

  const audio = new Audio();
  audio.src = st.url;
  audio.volume = getMusicVol();
  audio.crossOrigin = 'anonymous';
  audio.play().catch(() => {
    toast('Rádio indisponível no momento — tente outra ou modo offline.', 'amber');
    stopMusic();
  });

  player.audioEl = audio;
  player.playing = true;
  player.sourceType = 'stream';
  player.activeId = st.id;
  player.title = st.name;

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

/* ==================== MODAL PRINCIPAL DE SOM & MÚSICA ==================== */
export async function openMusicModal(render = () => {}) {
  player.tracksCache = await getAllTracksMeta();
  const volPct = Math.round(getMusicVol() * 100);
  const customPlaylists = state.audio?.customPlaylists || [];
  const allPlaylists = [...CURATED_PLAYLISTS, ...customPlaylists];
  const activeEmbed = state.audio?.activeEmbedUrl || '';
  const embedYtId = extractYouTubeId(activeEmbed);

  openModal(
    'Som & Música de Fundo',
    `
      <div class="col">
        <div class="card between">
          <div class="row" style="gap:8px">
            <div class="eq-bars ${player.playing ? 'playing primary' : 'muted'}"><span></span><span></span><span></span></div>
            <div>
              <div class="small bold">${player.playing ? esc(player.title) : 'Nenhuma faixa tocando'}</div>
              <div class="tiny muted">Volume da música: <span id="mus-vol-lbl">${volPct}%</span></div>
            </div>
          </div>
          ${player.playing
            ? `<button type="button" class="btn btn-xs btn-rose" data-action="music-stop">■ Parar</button>`
            : `<button type="button" class="btn btn-xs btn-primary" data-action="music-play-offline" data-sid="lofi-synth">▶ Lo-fi Agora</button>`
          }
        </div>

        <input type="range" min="5" max="100" value="${volPct}" data-action="music-volume" aria-label="Volume da música de fundo" style="width:100%;accent-color:var(--primary)">

        <div class="card col">
          <div class="between">
            <div class="small bold">Rádios Gratuitas (Áudio Real · Sem Anúncios)</div>
            <span class="tiny dim mono">SomaFM</span>
          </div>
          <div class="grid-2">
            ${FREE_STREAM_STATIONS.map(st => {
              const active = player.playing && player.sourceType === 'stream' && player.activeId === st.id;
              return `
                <button type="button" class="card between" style="text-align:left;cursor:pointer;padding:8px 10px;border-color:${active ? 'var(--primary)' : 'var(--border)'}" data-action="music-play-stream" data-sid="${st.id}">
                  <div style="min-width:0">
                    <div class="tiny bold ${active ? 'primary' : ''}">${esc(st.name)}</div>
                    <div class="tiny dim">${esc(st.desc)}</div>
                  </div>
                  <span class="tiny mono ${active ? 'primary' : 'muted'}">${active ? '● ON' : '▶'}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card col">
          <div class="small bold">Ambientes 100% Offline</div>
          <div class="grid-2">
            ${OFFLINE_STATIONS.map(st => {
              const active = player.playing && player.sourceType === 'offline' && player.activeId === st.id;
              return `
                <button type="button" class="card between" style="text-align:left;cursor:pointer;padding:8px 10px;border-color:${active ? 'var(--primary)' : 'var(--border)'}" data-action="music-play-offline" data-sid="${st.id}">
                  <div>
                    <div class="tiny bold ${active ? 'primary' : ''}">${esc(st.name)}</div>
                    <div class="tiny dim">${esc(st.desc)}</div>
                  </div>
                  <span class="tiny mono ${active ? 'primary' : 'muted'}">${active ? '● ON' : '▶'}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card col">
          <div class="between">
            <div>
              <div class="small bold">Minhas Músicas (Upload Local)</div>
              <div class="tiny muted">Envie MP3, WAV, OGG ou M4A — ficam salvos offline no seu aparelho.</div>
            </div>
            <label class="btn btn-xs btn-cyan" style="cursor:pointer">
              + Enviar áudio
              <input type="file" accept="audio/*" multiple class="hidden" data-action="music-upload">
            </label>
          </div>
          ${player.tracksCache.length ? `
            <div class="col" style="gap:5px">
              ${player.tracksCache.map(tr => {
                const active = player.playing && player.sourceType === 'track' && player.activeId === tr.id;
                return `
                  <div class="between" style="padding:6px 8px;border:1px solid ${active ? 'var(--primary)' : 'var(--border-soft)'};border-radius:var(--radius)">
                    <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:7px" data-action="music-play-track" data-tid="${esc(tr.id)}">
                      <span class="tiny ${active ? 'primary' : 'muted'}">${active ? '●' : '▶'}</span>
                      <span class="small ${active ? 'primary bold' : ''}">${esc(tr.name)}</span>
                    </button>
                    <button type="button" class="btn btn-icon danger" data-action="music-del-track" data-tid="${esc(tr.id)}" aria-label="Remover música">${icon('trash', 12)}</button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<p class="tiny dim">Nenhuma música enviada ainda.</p>`}
        </div>

        <div class="card col">
          <div class="between">
            <div class="small bold">Playlists Lo-fi & Foco</div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="music-add-pl">+ Link</button>
          </div>
          ${embedYtId ? `
            <div style="position:relative;padding-top:42%;border:1px solid var(--border);overflow:hidden;border-radius:var(--radius)">
              <iframe src="https://www.youtube.com/embed/${esc(embedYtId)}?autoplay=0" title="Player YouTube" allow="autoplay; encrypted-media" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
            </div>
          ` : ''}
          <div class="col" style="gap:5px">
            ${allPlaylists.map(pl => {
              const ytId = extractYouTubeId(pl.url);
              const isCustom = customPlaylists.some(c => c.id === pl.id);
              return `
                <div class="between" style="padding:5px 8px;border:1px solid var(--border-soft);border-radius:var(--radius)">
                  <div>
                    <div class="tiny bold">${esc(pl.title)}</div>
                    <span class="tiny dim mono">${esc(pl.tag || 'Playlist')}</span>
                  </div>
                  <div class="row" style="gap:4px">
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
    `,
    `
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-sound-settings">Temas de Som →</button>
      <button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Fechar</button>
    `
  );
}

const CLICK_ACTIONS = {
  'open-music-modal': (_, render) => {
    playSfx('click');
    openMusicModal(render);
  },
  'music-play-stream': (el, render) => {
    startStreamStation(el.dataset.sid);
    openMusicModal(render);
  },
  'music-play-offline': (el, render) => {
    startOfflineStation(el.dataset.sid);
    openMusicModal(render);
  },
  'music-play-track': async (el, render) => {
    await playUploadedTrack(el.dataset.tid);
    openMusicModal(render);
  },
  'music-next': async () => {
    if (!player.tracksCache.length) return;
    const idx = player.tracksCache.findIndex(t => t.id === player.activeId);
    const next = player.tracksCache[(idx + 1) % player.tracksCache.length];
    if (next) await playUploadedTrack(next.id);
  },
  'music-stop': (_, render) => {
    stopMusic();
    if (document.getElementById('mus-vol-lbl')) openMusicModal(render);
  },
  'music-del-track': async (el, render) => {
    if (player.activeId === el.dataset.tid) stopMusic();
    await deleteTrackRecord(el.dataset.tid);
    toast('Música removida.', 'amber');
    openMusicModal(render);
  },
  'music-embed-pl': (el, render) => {
    stopMusic();
    state.audio = state.audio || {};
    state.audio.activeEmbedUrl = el.dataset.url;
    saveState({ notify: false });
    openMusicModal(render);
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
    openMusicModal(render);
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
    const pct = Number(el.value) || 35;
    setMusicVolume(pct / 100);
    const lbl = document.getElementById('mus-vol-lbl');
    if (lbl) lbl.textContent = `${pct}%`;
    return true;
  }
  return false;
}
