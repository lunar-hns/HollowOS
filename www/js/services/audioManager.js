import { logError } from './logger.js';
import { state, saveState } from '../state.js';

/**
 * AudioManager centralizado do HollowOS.
 * - ZERO síntese sonora (sem OscillatorNode, sem ruído procedural).
 * - ZERO hotlinks externos: 100% arquivos locais em ./assets/audio/sfx/ e ./assets/audio/music/.
 * - SFX em memória via Web Audio API (fetch + decodeAudioData -> AudioBufferSourceNode):
 *   latência zero, polifonia real e micro-variação orgânica de pitch (0.97–1.03).
 * - Música/Ambiente via elementos <audio> dedicados com loop e fade-in / fade-out suaves.
 * - Desbloqueio automático do AudioContext na primeira interação (Mobile / Android WebView).
 * - Throttle/cooldown por evento para evitar poluição sonora.
 * - Controles e volumes independentes para SFX e Música persistidos localmente.
 */

const PREFS_STORAGE_KEY = 'hollowos_audio_prefs_v1';

export const SFX_PROFILES = [
  { id: 'soft', label: 'Suave' },
  { id: 'subtle', label: 'Discreto' },
  { id: 'original', label: 'Original' }
];

const SFX_PROFILE_TUNING = {
  task_complete: { soft: { freq: 1950, gain: 0.44, pitch: 0.96 }, subtle: { freq: 1650, gain: 0.26, pitch: 0.94 } },
  timer_finish:  { soft: { freq: 2400, gain: 0.64, pitch: 0.98 }, subtle: { freq: 2100, gain: 0.42, pitch: 0.96 } },
  error:         { soft: { freq: 1600, gain: 0.48, pitch: 0.97 }, subtle: { freq: 1400, gain: 0.30, pitch: 0.95 } },
  _default:      { soft: { freq: 3200, gain: 0.72, pitch: 1.0 },  subtle: { freq: 2600, gain: 0.45, pitch: 0.99 } }
};

export function resolveSfxTuning(eventId, profile = 'soft') {
  if (profile === 'original') return { filterFreq: 0, gainScale: 1, pitchScale: 1 };
  const p = profile === 'subtle' ? 'subtle' : 'soft';
  const entry = SFX_PROFILE_TUNING[eventId]?.[p] || SFX_PROFILE_TUNING._default[p];
  return { filterFreq: entry.freq, gainScale: entry.gain, pitchScale: entry.pitch };
}

export const SFX_MANIFEST = {
  tap_primary:   { url: './assets/audio/sfx/tap_primary.mp3',   gain: 0.85, pitchVar: true,  cooldownMs: 55,  label: 'Botão primário' },
  tap_soft:      { url: './assets/audio/sfx/tap_soft.mp3',      gain: 0.72, pitchVar: true,  cooldownMs: 45,  label: 'Navegação / toque sutil' },
  toggle_on:     { url: './assets/audio/sfx/toggle_on.mp3',     gain: 0.82, pitchVar: true,  cooldownMs: 60,  label: 'Ativar opção' },
  toggle_off:    { url: './assets/audio/sfx/toggle_off.mp3',    gain: 0.80, pitchVar: true,  cooldownMs: 60,  label: 'Desativar opção' },
  task_complete: { url: './assets/audio/sfx/task_complete.mp3', gain: 0.92, pitchVar: false, cooldownMs: 90,  label: 'Concluir tarefa' },
  swipe:         { url: './assets/audio/sfx/swipe.mp3',         gain: 0.75, pitchVar: true,  cooldownMs: 140, label: 'Deslizar (swipe)' },
  panel_open:    { url: './assets/audio/sfx/panel_open.mp3',    gain: 0.75, pitchVar: false, cooldownMs: 120, label: 'Abrir menu / modal' },
  panel_close:   { url: './assets/audio/sfx/panel_close.mp3',   gain: 0.72, pitchVar: false, cooldownMs: 120, label: 'Fechar menu / modal' },
  timer_start:   { url: './assets/audio/sfx/timer_start.mp3',   gain: 0.85, pitchVar: false, cooldownMs: 120, label: 'Iniciar timer' },
  timer_finish:  { url: './assets/audio/sfx/timer_finish.mp3',  gain: 0.95, pitchVar: false, cooldownMs: 400, label: 'Fim do timer' },
  error:         { url: './assets/audio/sfx/error.mp3',         gain: 0.85, pitchVar: false, cooldownMs: 180, label: 'Erro / ação inválida' },
  water_drop:    { url: './assets/audio/sfx/water_drop.mp3',    gain: 0.88, pitchVar: true,  cooldownMs: 60,  label: 'Hidratação (+500ml)' }
};

/** Um gesto, um som: salvar fecha a janela e conclui a tarefa, mas só o mais importante toca. */
const ONE_SOUND_MS = 160;
const SFX_RANK = { task_complete: 1, water_drop: 1, timer_start: 1, error: 2, timer_finish: 3 };

export const SFX_ALIASES = {
  click: 'tap_soft',
  pop: 'tap_primary',
  check: 'task_complete',
  complete: 'task_complete',
  uncheck: 'toggle_off',
  water: 'water_drop',
  alarm: 'timer_finish',
  calm: 'timer_start'
};

export const MUSIC_TRACKS = [
  {
    id: 'lofi_focus',
    name: 'Foco Lo-Fi',
    short: 'Lo-Fi',
    tag: 'Foco',
    url: './assets/audio/music/lofi_focus.mp3',
    accent: '#c084fc',
    bg: 'linear-gradient(155deg, #1a112e 0%, #3b205e 52%, #10091c 100%)',
    ico: 'music'
  },
  {
    id: 'piano_calm',
    name: 'Piano Calmo',
    short: 'Piano',
    tag: 'Leitura',
    url: './assets/audio/music/piano_calm.mp3',
    accent: '#818cf8',
    bg: 'linear-gradient(155deg, #0d132b 0%, #24316b 52%, #080b18 100%)',
    ico: 'sparkles'
  },
  {
    id: 'ambient_zen',
    name: 'Pad Zen',
    short: 'Zen',
    tag: 'Meditação',
    url: './assets/audio/music/ambient_zen.mp3',
    accent: '#a78bfa',
    bg: 'linear-gradient(155deg, #171230 0%, #332563 52%, #0d0a1f 100%)',
    ico: 'sparkles'
  },
  {
    id: 'rain_gentle',
    name: 'Chuva Leve',
    short: 'Chuva',
    tag: 'Ambiente',
    url: './assets/audio/music/rain_gentle.mp3',
    accent: '#38bdf8',
    bg: 'linear-gradient(155deg, #0b1e30 0%, #163b57 52%, #08131e 100%)',
    ico: 'droplet'
  },
  {
    id: 'thunder_soft',
    name: 'Chuva & Trovão',
    short: 'Trovão',
    tag: 'Imersão',
    url: './assets/audio/music/thunder_soft.mp3',
    accent: '#60a5fa',
    bg: 'linear-gradient(155deg, #0c1424 0%, #1e2d4f 52%, #070b14 100%)',
    ico: 'droplet'
  },
  {
    id: 'ocean_waves',
    name: 'Ondas do Mar',
    short: 'Maré',
    tag: 'Calma',
    url: './assets/audio/music/ocean_waves.mp3',
    accent: '#2dd4bf',
    bg: 'linear-gradient(155deg, #08232d 0%, #0e5263 52%, #05141a 100%)',
    ico: 'activity'
  },
  {
    id: 'river_stream',
    name: 'Riacho',
    short: 'Riacho',
    tag: 'Natureza',
    url: './assets/audio/music/river_stream.mp3',
    accent: '#34d399',
    bg: 'linear-gradient(155deg, #072620 0%, #0f5245 52%, #041713 100%)',
    ico: 'droplet'
  },
  {
    id: 'forest_birds',
    name: 'Floresta',
    short: 'Floresta',
    tag: 'Natureza',
    url: './assets/audio/music/forest_birds.mp3',
    accent: '#4ade80',
    bg: 'linear-gradient(155deg, #0b2416 0%, #174a2c 52%, #06140c 100%)',
    ico: 'sparkles'
  },
  {
    id: 'breeze_meadow',
    name: 'Brisa Suave',
    short: 'Brisa',
    tag: 'Natureza',
    url: './assets/audio/music/breeze_meadow.mp3',
    accent: '#5eead4',
    bg: 'linear-gradient(155deg, #0d2429 0%, #1a4c54 52%, #071518 100%)',
    ico: 'activity'
  },
  {
    id: 'night_crickets',
    name: 'Noite Serena',
    short: 'Noite',
    tag: 'Noite',
    url: './assets/audio/music/night_crickets.mp3',
    accent: '#93c5fd',
    bg: 'linear-gradient(155deg, #090e21 0%, #172347 52%, #050814 100%)',
    ico: 'moon'
  },
  {
    id: 'fireplace_warm',
    name: 'Lareira',
    short: 'Lareira',
    tag: 'Aconchego',
    url: './assets/audio/music/fireplace_warm.mp3',
    accent: '#fb923c',
    bg: 'linear-gradient(155deg, #2e1509 0%, #612c12 52%, #1a0b04 100%)',
    ico: 'sparkles'
  },
  {
    id: 'cafe_ambient',
    name: 'Cafeteria',
    short: 'Café',
    tag: 'Estudo',
    url: './assets/audio/music/cafe_ambient.mp3',
    accent: '#fbbf24',
    bg: 'linear-gradient(155deg, #291c0d 0%, #543a1a 52%, #170f06 100%)',
    ico: 'music'
  }
];

/* ==================== INDEXEDDB PARA SFX PERSONALIZADOS DO USUÁRIO ==================== */
const SFX_DB_NAME = 'hollowos_sfx_v1';
const SFX_STORE = 'custom_sfx';

function openSfxDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(SFX_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SFX_STORE)) {
        db.createObjectStore(SFX_STORE, { keyPath: 'eventId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function clamp01(val, fallback = 0.7) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function loadStoredPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    return null;
  }
}

function saveStoredPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch (err) { logError('audioManager.js:209', err); }
}

class AudioManager {
  constructor() {
    this.ctx = null;
    this.sfxGain = null;
    this.buffers = new Map();        // eventId -> AudioBuffer
    this.rawBytes = new Map();       // eventId -> ArrayBuffer (fetched before unlock)
    this.customBuffers = new Map();  // eventId -> { buffer, name, rawBytes }
    this.loadingPromises = new Map();
    this.lastPlayedAt = new Map();   // eventId -> timestamp ms
    this.lastSfx = null;             // último efeito: { eventId, rank, at, source, stopped }
    this.unlocked = false;
    this.initialized = false;
    this.customLoaded = false;

    // Streaming music layers: trackId -> { audio, layerVol, fadeRaf, objectUrl, onEnded }
    this.musicChannels = new Map();
    this.prefs = {
      sfxEnabled: true,
      sfxVolume: 0.7,
      sfxProfile: 'soft',
      musicEnabled: true,
      musicVolume: 0.45
    };
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;
    if (typeof window !== 'undefined') window.__hollowAudio = this;
    this.syncPrefsFromState();
    this._bindUnlockListeners();
    this.prefetchAllRaw();
    if (typeof indexedDB !== 'undefined') {
      this.preloadCustomSfx();
    }
  }

  syncPrefsFromState() {
    const stored = loadStoredPrefs();
    const cfg = state.audio || {};
    const rawProfile = cfg.sfxProfile ?? stored?.sfxProfile ?? 'soft';
    const sfxProfile = SFX_PROFILES.some((p) => p.id === rawProfile) ? rawProfile : 'soft';
    this.prefs = {
      sfxEnabled: cfg.sfxEnabled !== undefined ? cfg.sfxEnabled !== false : (stored?.sfxEnabled !== false),
      sfxVolume: clamp01(cfg.sfxVolume ?? stored?.sfxVolume, 0.7),
      sfxProfile,
      musicEnabled: cfg.musicEnabled !== undefined ? cfg.musicEnabled !== false : (stored?.musicEnabled !== false),
      musicVolume: clamp01(cfg.musicVolume ?? stored?.musicVolume, 0.45)
    };
    state.audio = {
      ...(state.audio || {}),
      sfxEnabled: this.prefs.sfxEnabled,
      sfxVolume: this.prefs.sfxVolume,
      sfxProfile: this.prefs.sfxProfile,
      musicEnabled: this.prefs.musicEnabled,
      musicVolume: this.prefs.musicVolume
    };
    this._applyMasterGains();
  }

  _persistPrefs() {
    state.audio = {
      ...(state.audio || {}),
      sfxEnabled: this.prefs.sfxEnabled,
      sfxVolume: this.prefs.sfxVolume,
      musicEnabled: this.prefs.musicEnabled,
      musicVolume: this.prefs.musicVolume
    };
    saveStoredPrefs(this.prefs);
    saveState({ notify: false });
  }

  _bindUnlockListeners() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.unlock();
      if (this.unlocked) {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('touchstart', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new Ctx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.prefs.sfxEnabled ? this.prefs.sfxVolume : 0;
      this.sfxGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  unlock() {
    try {
      const ctx = this._ensureContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        ctx.resume().then(() => {
          this.unlocked = true;
          this._decodePendingBuffers();
        }).catch(() => {});
      } else if (ctx.state === 'running') {
        this.unlocked = true;
        this._decodePendingBuffers();
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  prefetchAllRaw() {
    if (typeof fetch === 'undefined') return;
    Object.keys(SFX_MANIFEST).forEach((id) => {
      this._fetchRaw(id);
    });
  }

  _fetchRaw(eventId) {
    const spec = SFX_MANIFEST[eventId];
    if (!spec) return Promise.resolve(null);
    if (this.buffers.has(eventId)) return Promise.resolve(this.buffers.get(eventId));
    if (this.loadingPromises.has(eventId)) return this.loadingPromises.get(eventId);

    const p = fetch(spec.url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (!arr || arr.byteLength < 64) return null;
        this.rawBytes.set(eventId, arr);
        if (this.ctx && this.ctx.state === 'running') {
          return this._decodeEvent(eventId);
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        this.loadingPromises.delete(eventId);
      });

    this.loadingPromises.set(eventId, p);
    return p;
  }

  async _decodeEvent(eventId) {
    if (this.buffers.has(eventId)) return this.buffers.get(eventId);
    const ctx = this._ensureContext();
    const raw = this.rawBytes.get(eventId);
    if (!ctx || !raw) return null;
    try {
      // slice(0) evita detach do ArrayBuffer caso decode falhe
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.buffers.set(eventId, decoded);
      this.rawBytes.delete(eventId);
      return decoded;
    } catch (err) {
      return null;
    }
  }

  _decodePendingBuffers() {
    for (const eventId of Array.from(this.rawBytes.keys())) {
      this._decodeEvent(eventId);
    }
    for (const [eventId, rec] of this.customBuffers.entries()) {
      if (!rec.buffer && rec.rawBytes) {
        this._decodeCustomBuffer(eventId);
      }
    }
  }

  async _decodeCustomBuffer(eventId) {
    const rec = this.customBuffers.get(eventId);
    const ctx = this._ensureContext();
    if (!rec || !rec.rawBytes || !ctx) return null;
    try {
      const decoded = await ctx.decodeAudioData(rec.rawBytes.slice(0));
      rec.buffer = decoded;
      rec.rawBytes = null;
      return decoded;
    } catch (err) {
      return null;
    }
  }

  resolveEventId(name) {
    if (!name) return 'tap_soft';
    if (SFX_MANIFEST[name]) return name;
    return SFX_ALIASES[name] || 'tap_soft';
  }

  /**
   * Dispara efeito sonoro em memória (latência zero, polifônico, com cooldown e micro-pitch).
   */
  playSfx(name = 'tap_soft', options = {}) {
    try {
      if (!this.initialized) this.init();
      const eventId = this.resolveEventId(name);
      const spec = SFX_MANIFEST[eventId];
      if (!spec) return false;
      if (!options.force && !this.prefs.sfxEnabled) return false;
      if (this.prefs.sfxVolume <= 0.005) return false;

      // Cooldown anti-poluição sonora
      const nowMs = performance.now();
      const lastMs = this.lastPlayedAt.get(eventId) || 0;
      const cooldown = options.cooldownMs ?? spec.cooldownMs ?? 50;
      if (!options.ignoreCooldown && nowMs - lastMs < cooldown) {
        return false;
      }
      const rank = SFX_RANK[eventId] || 0;
      const last = this.lastSfx;
      if (!options.ignoreCooldown && last && last.eventId !== eventId && nowMs - last.at < ONE_SOUND_MS) {
        if (rank <= last.rank) return false;
        last.stopped = true;
        try { last.source?.stop(); } catch (err) { logError('audioManager.js:um-som', err); }
      }
      const mark = { eventId, rank, at: nowMs, source: null, stopped: false };
      this.lastSfx = mark;
      this.lastPlayedAt.set(eventId, nowMs);

      const ctx = this._ensureContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const customRec = this.customBuffers.get(eventId);
      const buffer = customRec?.buffer || this.buffers.get(eventId);

      if (!buffer) {
        // Ainda carregando ou decodificando — garante decodificação e dispara logo se rápido
        if (customRec?.rawBytes) {
          this._decodeCustomBuffer(eventId).then((buf) => {
            if (buf) this._playDecodedBuffer(buf, spec, options, mark);
          });
        } else if (this.rawBytes.has(eventId)) {
          this._decodeEvent(eventId).then((buf) => {
            if (buf) this._playDecodedBuffer(buf, spec, options, mark);
          });
        } else {
          this._fetchRaw(eventId).then(() => this._decodeEvent(eventId)).then((buf) => {
            if (buf) this._playDecodedBuffer(buf, spec, options, mark);
          });
        }
        return true;
      }

      this._playDecodedBuffer(buffer, spec, options, mark);
      return true;
    } catch (err) {
      return false;
    }
  }

  _playDecodedBuffer(buffer, spec, options = {}, mark = null) {
    const ctx = this.ctx;
    if (!ctx || !buffer || !this.sfxGain || mark?.stopped) return;
    const isCustom = Boolean(mark?.eventId && this.customBuffers.has(mark.eventId));
    const tuning = isCustom ? { filterFreq: 0, gainScale: 1, pitchScale: 1 } : resolveSfxTuning(mark?.eventId, this.prefs.sfxProfile);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    // Micro-variação orgânica de pitch em toques repetitivos
    if (options.pitchRate) {
      source.playbackRate.value = options.pitchRate;
    } else if (spec.pitchVar) {
      source.playbackRate.value = tuning.pitchScale * (0.97 + Math.random() * 0.06);
    } else if (mark?.eventId === 'task_complete' && tuning.filterFreq > 0) {
      source.playbackRate.value = tuning.pitchScale * (0.98 + Math.random() * 0.04);
    } else {
      source.playbackRate.value = tuning.pitchScale;
    }

    const gainNode = ctx.createGain();
    const volMult = Math.max(0.03, Math.min(1.2, (options.volumeScale ?? spec.gain ?? 0.85) * tuning.gainScale));
    const now = ctx.currentTime;
    const dur = buffer.duration / Math.max(0.5, source.playbackRate.value);
    if (tuning.filterFreq > 0 && dur > 0.06) {
      // Ataque e fade-out suaves para evitar estalos e deixar o som mais acolhedor.
      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.linearRampToValueAtTime(volMult, now + 0.008);
      gainNode.gain.setValueAtTime(volMult, Math.max(now + 0.01, now + dur - 0.045));
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + dur);
    } else {
      gainNode.gain.value = volMult;
    }

    if (tuning.filterFreq > 0 && typeof ctx.createBiquadFilter === 'function') {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = tuning.filterFreq;
      filter.Q.value = 0.5;
      source.connect(filter);
      filter.connect(gainNode);
    } else {
      source.connect(gainNode);
    }
    gainNode.connect(this.sfxGain);
    source.start(0);
    if (mark) mark.source = source;
  }

  /* ==================== CONTROLES SEPARADOS (SFX & MÚSICA) ==================== */
  isSfxEnabled() {
    return this.prefs.sfxEnabled;
  }

  getSfxVolume() {
    return this.prefs.sfxVolume;
  }

  getSfxProfile() {
    return this.prefs.sfxProfile || 'soft';
  }

  setSfxProfile(profile) {
    this.prefs.sfxProfile = SFX_PROFILES.some((p) => p.id === profile) ? profile : 'soft';
    this._persistPrefs();
  }

  setSfxEnabled(enabled) {
    this.prefs.sfxEnabled = !!enabled;
    this._applyMasterGains();
    this._persistPrefs();
  }

  setSfxVolume(vol) {
    this.prefs.sfxVolume = clamp01(vol, 0.7);
    this._applyMasterGains();
    this._persistPrefs();
  }

  isMusicEnabled() {
    return this.prefs.musicEnabled;
  }

  getMusicVolume() {
    return this.prefs.musicVolume;
  }

  setMusicEnabled(enabled) {
    this.prefs.musicEnabled = !!enabled;
    if (!this.prefs.musicEnabled) {
      this.stopAllMusic(380);
    } else {
      this._applyMusicVolumes();
    }
    this._persistPrefs();
  }

  setMusicVolume(vol) {
    this.prefs.musicVolume = clamp01(vol, 0.45);
    this._applyMusicVolumes();
    this._persistPrefs();
  }

  _applyMasterGains() {
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(
        this.prefs.sfxEnabled ? this.prefs.sfxVolume : 0,
        this.ctx.currentTime,
        0.015
      );
    }
    this._applyMusicVolumes();
  }

  _applyMusicVolumes() {
    const master = this.prefs.musicEnabled ? this.prefs.musicVolume : 0;
    for (const ch of this.musicChannels.values()) {
      if (ch.fadeRaf) {
        cancelAnimationFrame(ch.fadeRaf);
        ch.fadeRaf = null;
      }
      if (ch.audio) {
        ch.audio.volume = clamp01(master * ch.layerVol, 0);
      }
    }
  }

  /* ==================== STREAMING DE MÚSICA / AMBIENTE COM FADE-IN / FADE-OUT ==================== */
  _fadeAudio(ch, targetVol, durationMs = 550, onDone = null) {
    if (!ch || !ch.audio) {
      if (onDone) onDone();
      return;
    }
    if (ch.fadeRaf) {
      cancelAnimationFrame(ch.fadeRaf);
      ch.fadeRaf = null;
    }
    const startVol = ch.audio.volume;
    const endVol = clamp01(targetVol, 0);
    if (durationMs <= 16 || Math.abs(endVol - startVol) < 0.005) {
      ch.audio.volume = endVol;
      if (onDone) onDone();
      return;
    }
    const startTime = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Curva suave ease-out
      const eased = 1 - Math.pow(1 - t, 2);
      try {
        ch.audio.volume = clamp01(startVol + (endVol - startVol) * eased, 0);
      } catch (err) { logError('audioManager.js:576', err); }
      if (t < 1) {
        ch.fadeRaf = requestAnimationFrame(step);
      } else {
        ch.fadeRaf = null;
        if (onDone) onDone();
      }
    };
    ch.fadeRaf = requestAnimationFrame(step);
  }

  async playMusicLayer(id, url, { layerVol = 0.85, loop = true, fadeMs = 650, objectUrl = '', onEnded = null } = {}) {
    if (!this.initialized) this.init();
    if (!this.prefs.musicEnabled) {
      this.prefs.musicEnabled = true;
      this._persistPrefs();
    }

    const existing = this.musicChannels.get(id);
    if (existing) {
      existing.layerVol = clamp01(layerVol, 0.85);
      const target = clamp01(this.prefs.musicVolume * existing.layerVol, 0);
      this._fadeAudio(existing, target, 250);
      return true;
    }

    try {
      const audio = new Audio(url);
      audio.loop = loop;
      audio.preload = 'auto';
      audio.volume = 0;

      const ch = { audio, layerVol: clamp01(layerVol, 0.85), fadeRaf: null, objectUrl, onEnded };
      if (!loop && typeof onEnded === 'function') {
        audio.onended = () => {
          this._cleanupChannel(id, false);
          onEnded();
        };
      }

      this.musicChannels.set(id, ch);
      await audio.play();
      // Confirma que ainda não foi cancelado durante o await
      if (this.musicChannels.get(id) !== ch) {
        audio.pause();
        return false;
      }
      const target = clamp01(this.prefs.musicVolume * ch.layerVol, 0);
      this._fadeAudio(ch, target, fadeMs);
      return true;
    } catch (err) {
      this._cleanupChannel(id, false);
      return false;
    }
  }

  setMusicLayerVolume(id, layerVol) {
    const ch = this.musicChannels.get(id);
    if (!ch) return;
    ch.layerVol = clamp01(layerVol, 0.85);
    if (ch.audio) {
      ch.audio.volume = clamp01((this.prefs.musicEnabled ? this.prefs.musicVolume : 0) * ch.layerVol, 0);
    }
  }

  getMusicLayerVolume(id) {
    return this.musicChannels.get(id)?.layerVol ?? 0.75;
  }

  hasMusicLayer(id) {
    return this.musicChannels.has(id);
  }

  getActiveMusicLayerIds() {
    return Array.from(this.musicChannels.keys());
  }

  stopMusicLayer(id, fadeMs = 420) {
    const ch = this.musicChannels.get(id);
    if (!ch) return;
    this.musicChannels.delete(id);
    this._fadeAudio(ch, 0, fadeMs, () => {
      try { ch.audio.pause(); ch.audio.src = ''; } catch (err) { logError('audioManager.js:658', err); }
      if (ch.objectUrl) {
        try { URL.revokeObjectURL(ch.objectUrl); } catch (err) { logError('audioManager.js:660', err); }
      }
    });
  }

  stopAllMusic(fadeMs = 420) {
    for (const id of Array.from(this.musicChannels.keys())) {
      this.stopMusicLayer(id, fadeMs);
    }
  }

  _cleanupChannel(id, doFade = false) {
    const ch = this.musicChannels.get(id);
    if (!ch) return;
    this.musicChannels.delete(id);
    if (ch.fadeRaf) cancelAnimationFrame(ch.fadeRaf);
    if (!doFade) {
      try { ch.audio.pause(); ch.audio.src = ''; } catch (err) { logError('audioManager.js:677', err); }
      if (ch.objectUrl) {
        try { URL.revokeObjectURL(ch.objectUrl); } catch (err) { logError('audioManager.js:679', err); }
      }
    }
  }

  /* ==================== EFEITOS PERSONALIZADOS (INDEXEDDB) ==================== */
  async preloadCustomSfx() {
    if (this.customLoaded) return;
    this.customLoaded = true;
    try {
      const db = await openSfxDB();
      await new Promise((resolve) => {
        const tx = db.transaction(SFX_STORE, 'readonly');
        const req = tx.objectStore(SFX_STORE).getAll();
        req.onsuccess = async () => {
          for (const rec of (req.result || [])) {
            if (rec?.eventId && rec?.blob) {
              const id = this.resolveEventId(rec.eventId);
              try {
                const rawBytes = await rec.blob.arrayBuffer();
                this.customBuffers.set(id, { buffer: null, rawBytes, name: rec.name || 'Personalizado' });
                if (this.ctx && this.ctx.state === 'running') {
                  this._decodeCustomBuffer(id);
                }
              } catch (err) { logError('audioManager.js:703', err); }
            }
          }
          resolve();
        };
        req.onerror = () => resolve();
      });
    } catch (err) { logError('audioManager.js:710', err); }
  }

  async saveCustomSfxFile(eventId, file) {
    const id = this.resolveEventId(eventId);
    if (!id || !file) return;
    const db = await openSfxDB();
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SFX_STORE, 'readwrite');
      tx.objectStore(SFX_STORE).put({ eventId: id, name: cleanName, blob: file });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const rawBytes = await file.arrayBuffer();
    this.customBuffers.set(id, { buffer: null, rawBytes, name: cleanName });
    await this._decodeCustomBuffer(id);
    state.audio = state.audio || {};
    state.audio.customEventNames = state.audio.customEventNames || {};
    state.audio.customEventNames[id] = cleanName;
    saveState({ notify: false });
  }

  async deleteCustomSfxFile(eventId) {
    const id = this.resolveEventId(eventId);
    if (!id) return;
    try {
      const db = await openSfxDB();
      await new Promise((resolve) => {
        const tx = db.transaction(SFX_STORE, 'readwrite');
        tx.objectStore(SFX_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (err) { logError('audioManager.js:744', err); }
    this.customBuffers.delete(id);
    if (state.audio?.customEventNames) {
      delete state.audio.customEventNames[id];
      saveState({ notify: false });
    }
  }

  getCustomEventName(eventId) {
    const id = this.resolveEventId(eventId);
    return this.customBuffers.get(id)?.name || state.audio?.customEventNames?.[id] || '';
  }
}

export const audioManager = new AudioManager();
