import { state, saveState } from '../state.js';
import { uid, esc, toast } from '../utils.js';
import { openModal, closeModal } from '../ui.js';

/* ==================== EVENTOS DE SOM PERSONALIZÁVEIS ==================== */
export const SFX_EVENTS = [
  { id: 'check', label: 'Concluir tarefa', desc: 'Marcar tarefas, hábitos e refeições' },
  { id: 'complete', label: 'Vitória / Sessão', desc: 'Ao finalizar rotina ou sessão' },
  { id: 'water', label: 'Hidratação', desc: 'Ao somar +500ml de água' },
  { id: 'alarm', label: 'Alarme do timer', desc: 'Fim do cronômetro ou descanso' },
  { id: 'pop', label: 'Criar / Salvar', desc: 'Ao capturar item ou salvar nota' },
  { id: 'click', label: 'Toque / Navegação', desc: 'Cliques sutis em botões e abas' },
  { id: 'calm', label: 'Meditação / Pausa', desc: 'Transição suave de blocos zen' }
];

/* ==================== BIBLIOTECA CC0 / OPEN-SOURCE (GOOGLE ACTIONS SOUND LIBRARY) ==================== */
// Amostras públicas gratuitas (Google Actions Sound Library — uso livre sem royalties)
// com cache local em memória e fallback acústico instantâneo offline!
const CC0_BASE = 'https://actions.google.com/sounds/v1';

export const BUILTIN_SOUND_THEMES = [
  {
    id: 'organic-cc0',
    name: 'Orgânico (Padrão)',
    desc: 'Toques limpos, gota real e sino suave',
    wave: 'sine',
    baseHz: 523.25,
    decay: 0.16,
    harmony: 1.5,
    samples: {
      click: `${CC0_BASE}/foley/button_click.ogg`,
      uncheck: `${CC0_BASE}/foley/button_click.ogg`,
      water: `${CC0_BASE}/water/water_drop.ogg`,
      pop: `${CC0_BASE}/cartoon/wood_plank_flicks.ogg`,
      complete: `${CC0_BASE}/alarms/medium_bell_ringing_near.ogg`,
      alarm: `${CC0_BASE}/alarms/beep_short.ogg`,
      calm: `${CC0_BASE}/bells/small_bell_ring.ogg`
    }
  },
  {
    id: 'crystal-cc0',
    name: 'Cristal & Zen (CC0)',
    desc: 'Sinos suaves e harmônicos de meditação',
    wave: 'sine',
    baseHz: 528,
    decay: 0.34,
    harmony: 1.5,
    samples: {
      click: `${CC0_BASE}/foley/button_click.ogg`,
      check: `${CC0_BASE}/bells/small_bell_ring.ogg`,
      water: `${CC0_BASE}/water/water_drop.ogg`,
      complete: `${CC0_BASE}/alarms/medium_bell_ringing_near.ogg`,
      alarm: `${CC0_BASE}/bells/small_bell_ring.ogg`,
      calm: `${CC0_BASE}/bells/small_bell_ring.ogg`
    }
  },
  {
    id: 'tactile-real',
    name: 'Tátil / Mecânico',
    desc: 'Cliques secos e marimba responsiva (100% offline)',
    wave: 'sine',
    baseHz: 560,
    decay: 0.08,
    harmony: 1.5
  },
  {
    id: 'hollow-synth',
    name: 'Hollow Synth',
    desc: 'Sintetizador suave e quente (100% offline)',
    wave: 'triangle',
    baseHz: 440,
    decay: 0.16,
    harmony: 1.25
  },
  {
    id: 'mute',
    name: 'Silencioso',
    desc: 'Sem efeitos sonoros',
    wave: 'sine',
    baseHz: 0,
    decay: 0,
    harmony: 1
  }
];

/* ==================== INDEXEDDB PARA EFEITOS ENVIADOS PELO USUÁRIO ==================== */
const SFX_DB_NAME = 'hollowos_sfx_v1';
const SFX_STORE = 'custom_sfx';
const customBlobUrls = new Map(); // eventId -> { url, name }
const remoteAudioCache = new Map(); // url -> HTMLAudioElement (ou 'failed')
let customLoaded = false;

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

export async function preloadCustomSfx() {
  if (customLoaded) return;
  customLoaded = true;
  try {
    const db = await openSfxDB();
    await new Promise((resolve) => {
      const tx = db.transaction(SFX_STORE, 'readonly');
      const req = tx.objectStore(SFX_STORE).getAll();
      req.onsuccess = () => {
        (req.result || []).forEach((rec) => {
          if (rec?.eventId && rec?.blob) {
            const url = URL.createObjectURL(rec.blob);
            customBlobUrls.set(rec.eventId, { url, name: rec.name || 'Personalizado' });
          }
        });
        resolve();
      };
      req.onerror = () => resolve();
    });
  } catch (err) {}
}

export async function saveCustomSfxFile(eventId, file) {
  if (!eventId || !file) return;
  const db = await openSfxDB();
  const cleanName = file.name.replace(/\.[^.]+$/, '');
  await new Promise((resolve, reject) => {
    const tx = db.transaction(SFX_STORE, 'readwrite');
    tx.objectStore(SFX_STORE).put({ eventId, name: cleanName, blob: file });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  const old = customBlobUrls.get(eventId);
  if (old?.url) {
    try { URL.revokeObjectURL(old.url); } catch (err) {}
  }
  const url = URL.createObjectURL(file);
  customBlobUrls.set(eventId, { url, name: cleanName });
  state.audio = state.audio || {};
  state.audio.customEventNames = state.audio.customEventNames || {};
  state.audio.customEventNames[eventId] = cleanName;
  saveState({ notify: false });
}

export async function deleteCustomSfxFile(eventId) {
  if (!eventId) return;
  try {
    const db = await openSfxDB();
    await new Promise((resolve) => {
      const tx = db.transaction(SFX_STORE, 'readwrite');
      tx.objectStore(SFX_STORE).delete(eventId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) {}
  const old = customBlobUrls.get(eventId);
  if (old?.url) {
    try { URL.revokeObjectURL(old.url); } catch (err) {}
  }
  customBlobUrls.delete(eventId);
  if (state.audio?.customEventNames) {
    delete state.audio.customEventNames[eventId];
    saveState({ notify: false });
  }
}

export function getCustomEventName(eventId) {
  return customBlobUrls.get(eventId)?.name || state.audio?.customEventNames?.[eventId] || '';
}

/* ==================== AUDIO CONTEXT & REPRODUÇÃO ==================== */
let sharedCtx = null;

export function getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function getAllSoundThemes() {
  return [...BUILTIN_SOUND_THEMES, ...(state.audio?.customSoundThemes || [])];
}

export function getActiveSoundTheme() {
  const id = state.audio?.soundThemeId || 'organic-cc0';
  return getAllSoundThemes().find(t => t.id === id) || BUILTIN_SOUND_THEMES[0];
}

function playAudioUrl(url, volume = 0.65) {
  if (!url) return false;
  try {
    const el = new Audio(url);
    el.volume = Math.max(0.05, Math.min(1, volume));
    el.crossOrigin = 'anonymous';
    const p = el.play();
    if (p && p.catch) {
      p.catch(() => {
        remoteAudioCache.set(url, 'failed');
      });
    }
    return true;
  } catch (err) {
    return false;
  }
}

function playTone(ctx, { freq, startOffset = 0, duration = 0.14, wave = 'triangle', gainPeak = 0.08, slideTo = null }) {
  if (!ctx || !freq) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = wave;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
  }

  filter.type = 'lowpass';
  filter.frequency.value = wave === 'square' ? 1400 : 2800;

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.04, duration));

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Toca efeito sonoro priorizando:
 * 1. Arquivo próprio do usuário enviado para este evento (IndexedDB)
 * 2. Amostra real gratuita CC0 do pack selecionado (quando online)
 * 3. Fallback acústico instantâneo offline (Web Audio)
 */
export function playSfx(type = 'click', overrideTheme = null) {
  try {
    if (!customLoaded) preloadCustomSfx();
    const cfg = state.audio || { sfxEnabled: true, sfxVolume: 0.65 };
    if (!overrideTheme && cfg.sfxEnabled === false) return;

    const rawVol = Math.max(0.05, Math.min(1, Number(cfg.sfxVolume ?? 0.65)));

    // 1. Efeito personalizado do usuário para este evento
    if (!overrideTheme && customBlobUrls.has(type)) {
      const rec = customBlobUrls.get(type);
      if (rec?.url && playAudioUrl(rec.url, rawVol)) return;
    }

    const theme = overrideTheme || getActiveSoundTheme();
    if (!theme || theme.id === 'mute' || !theme.baseHz) return;

    // 2. Amostra real CC0 (quando online e não bloqueada)
    const sampleUrl = theme.samples?.[type];
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (sampleUrl && isOnline && remoteAudioCache.get(sampleUrl) !== 'failed') {
      const el = new Audio(sampleUrl);
      el.volume = Math.max(0.05, Math.min(1, rawVol * 0.72));
      const p = el.play();
      if (p && p.catch) {
        p.catch(() => {
          remoteAudioCache.set(sampleUrl, 'failed');
          playSynthFallback(type, theme, rawVol);
        });
      }
      return;
    }

    // 3. Fallback acústico offline imediato
    playSynthFallback(type, theme, rawVol);
  } catch (err) {}
}

function playSynthFallback(type, theme, rawVol) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const vol = rawVol * (theme.wave === 'square' ? 0.055 : 0.11);
  const b = Number(theme.baseHz) || 440;
  const d = Number(theme.decay) || 0.15;
  const h = Number(theme.harmony) || 1.25;
  const w = theme.wave || 'triangle';

  switch (type) {
    case 'click':
      playTone(ctx, { freq: b * 0.9, duration: Math.min(0.06, d * 0.55), wave: w, gainPeak: vol * 0.5, slideTo: b * 0.72 });
      break;
    case 'check': {
      // Som limpo e satisfatório de conclusão (marimba/sino cristalino estilo Things 3 / iOS)
      const f1 = Math.max(440, Math.min(620, b * 1.12));
      const f2 = f1 * 1.498; // quinta justa cristalina
      playTone(ctx, { freq: f1, duration: 0.11, wave: 'sine', gainPeak: vol * 0.95 });
      playTone(ctx, { freq: f1 * 2, duration: 0.06, wave: 'triangle', gainPeak: vol * 0.22 });
      playTone(ctx, { freq: f2, startOffset: 0.062, duration: 0.22, wave: 'sine', gainPeak: vol * 1.05 });
      playTone(ctx, { freq: f2 * 2, startOffset: 0.062, duration: 0.12, wave: 'sine', gainPeak: vol * 0.2 });
      break;
    }
    case 'uncheck':
      playTone(ctx, { freq: b * 0.85, duration: d * 0.75, wave: w, gainPeak: vol * 0.55, slideTo: b * 0.65 });
      break;
    case 'water':
      playTone(ctx, { freq: b * 0.85, duration: 0.11, wave: 'sine', gainPeak: vol * 0.85, slideTo: b * 1.55 });
      playTone(ctx, { freq: b * 1.45, startOffset: 0.06, duration: 0.09, wave: 'sine', gainPeak: vol * 0.45, slideTo: b * 1.9 });
      break;
    case 'pop':
      playTone(ctx, { freq: b * 0.95, duration: 0.08, wave: w, gainPeak: vol * 0.72, slideTo: b * 1.25 });
      break;
    case 'complete':
      playTone(ctx, { freq: b, duration: d * 1.2, wave: w, gainPeak: vol });
      playTone(ctx, { freq: b * h, startOffset: 0.09, duration: d * 1.3, wave: w, gainPeak: vol });
      playTone(ctx, { freq: b * 1.5, startOffset: 0.18, duration: d * 1.6, wave: w, gainPeak: vol * 1.05 });
      playTone(ctx, { freq: b * 2, startOffset: 0.27, duration: d * 2.1, wave: 'sine', gainPeak: vol * 0.85 });
      break;
    case 'alarm':
      [0, 0.22, 0.44].forEach(off => {
        playTone(ctx, { freq: b * 1.5, startOffset: off, duration: 0.16, wave: w, gainPeak: vol * 1.25 });
        playTone(ctx, { freq: b * 2, startOffset: off + 0.07, duration: 0.16, wave: 'sine', gainPeak: vol * 1.0 });
      });
      break;
    case 'calm':
      playTone(ctx, { freq: b * 0.66, duration: 0.45, wave: 'sine', gainPeak: vol * 0.7 });
      playTone(ctx, { freq: b * 0.99, startOffset: 0.12, duration: 0.55, wave: 'sine', gainPeak: vol * 0.55 });
      break;
    default:
      playTone(ctx, { freq: b, duration: d, wave: w, gainPeak: vol * 0.7 });
  }
}

/**
 * Som ambiente relaxante para exercícios de respiração guiada (tigela / pad suave).
 */
export function playBreathCue(phaseCls = 'inhale', durSec = 4) {
  try {
    const cfg = state.audio || { sfxEnabled: true, sfxVolume: 0.65 };
    if (cfg.sfxEnabled === false) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const vol = Math.max(0.04, Math.min(1, Number(cfg.sfxVolume ?? 0.65))) * 0.085;
    const now = ctx.currentTime;
    const len = Math.max(0.8, Math.min(2.6, (Number(durSec) || 4) * 0.62));

    const playPad = (startHz, endHz, wave, gainMult, duration) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(startHz, now);
      if (endHz && endHz !== startHz) {
        osc.frequency.exponentialRampToValueAtTime(endHz, now + duration);
      }

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(phaseCls === 'inhale' ? 520 : 1200, now);
      filter.frequency.exponentialRampToValueAtTime(phaseCls === 'inhale' ? 1400 : 420, now + duration);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol * gainMult, now + duration * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.05);
    };

    if (phaseCls === 'inhale') {
      playPad(220, 329.63, 'sine', 1.0, len);
      playPad(329.63, 493.88, 'triangle', 0.38, len);
    } else if (phaseCls === 'hold') {
      playPad(329.63, 329.63, 'sine', 0.72, Math.min(1.4, len));
      playPad(493.88, 493.88, 'sine', 0.32, Math.min(1.4, len));
    } else if (phaseCls === 'exhale') {
      playPad(329.63, 196.0, 'sine', 0.95, len);
      playPad(493.88, 293.66, 'triangle', 0.3, len);
    } else {
      playPad(196.0, 174.61, 'sine', 0.65, Math.min(1.1, len));
    }
  } catch (err) {}
}

/* ==================== CRIADOR DE TEMA DE SOM ==================== */
export function openCustomSoundThemeModal(onDone = () => {}) {
  openModal(
    'Criar Perfil de Som',
    `
      <div class="col">
        <div class="field mb-0">
          <label class="label">Nome</label>
          <input class="input" id="cst-name" placeholder="Ex: Lo-fi Suave, Cristal">
        </div>
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Timbre</label>
            <select class="select" id="cst-wave">
              <option value="sine">Puro / Sinos</option>
              <option value="triangle" selected>Quente / Synth</option>
              <option value="square">Retrô / 8-bit</option>
              <option value="sawtooth">Brilhante</option>
            </select>
          </div>
          <div class="field mb-0">
            <label class="label">Tom</label>
            <select class="select" id="cst-hz">
              <option value="330">Grave (330 Hz)</option>
              <option value="440" selected>Equilibrado (440 Hz)</option>
              <option value="523">Agudo (523 Hz)</option>
              <option value="640">Cristalino (640 Hz)</option>
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Eco</label>
            <select class="select" id="cst-decay">
              <option value="0.08">Curto / Seco</option>
              <option value="0.16" selected>Médio</option>
              <option value="0.34">Longo / Zen</option>
            </select>
          </div>
          <div class="field mb-0">
            <label class="label">Acorde</label>
            <select class="select" id="cst-harm">
              <option value="1.25" selected>Alegre</option>
              <option value="1.5">Aberto</option>
              <option value="1.19">Lo-fi</option>
            </select>
          </div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-cst-test="check">▶ Tarefa</button>
          <button type="button" class="btn btn-xs btn-ghost" data-cst-test="water">▶ Água</button>
          <button type="button" class="btn btn-xs btn-ghost" data-cst-test="complete">▶ Vitória</button>
          <button type="button" class="btn btn-xs btn-ghost" data-cst-test="alarm">▶ Alarme</button>
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="cst-save">Salvar</button>
    `
  );

  const readDraft = () => ({
    name: document.getElementById('cst-name')?.value.trim() || 'Meu Som',
    desc: 'Personalizado',
    wave: document.getElementById('cst-wave')?.value || 'triangle',
    baseHz: Number(document.getElementById('cst-hz')?.value) || 440,
    decay: Number(document.getElementById('cst-decay')?.value) || 0.16,
    harmony: Number(document.getElementById('cst-harm')?.value) || 1.25
  });

  document.querySelectorAll('[data-cst-test]').forEach(btn => {
    btn.onclick = () => playSfx(btn.dataset.cstTest, readDraft());
  });

  document.getElementById('cst-save').onclick = () => {
    const draft = readDraft();
    state.audio = state.audio || {};
    state.audio.customSoundThemes = state.audio.customSoundThemes || [];
    const id = uid('sfx');
    state.audio.customSoundThemes.push({ id, ...draft });
    state.audio.soundThemeId = id;
    state.audio.sfxEnabled = true;
    saveState();
    playSfx('complete');
    closeModal();
    toast(`Perfil "${draft.name}" ativado!`, 'emerald');
    onDone();
  };
}

// Pré-carrega sons customizados do usuário em segundo plano
if (typeof indexedDB !== 'undefined') {
  preloadCustomSfx();
}
