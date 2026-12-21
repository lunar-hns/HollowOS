import { state, saveState } from '../state.js';
import { uid, esc, toast } from '../utils.js';
import { openModal, closeModal } from '../ui.js';

/* ==================== TEMAS DE SOM PRONTOS ==================== */
export const BUILTIN_SOUND_THEMES = [
  {
    id: 'hollow-synth',
    name: 'Hollow Synth',
    desc: 'Sintetizador suave e quentinho (padrão)',
    wave: 'triangle',
    baseHz: 440,
    decay: 0.16,
    harmony: 1.25 // terça maior
  },
  {
    id: 'mechanical',
    name: 'Tátil / Teclado',
    desc: 'Cliques secos e marimba satisfatória',
    wave: 'sine',
    baseHz: 560,
    decay: 0.08,
    harmony: 1.5 // quinta justa
  },
  {
    id: 'zen-bells',
    name: 'Zen & Sinos',
    desc: 'Sinos harmônicos longos e relaxantes',
    wave: 'sine',
    baseHz: 396,
    decay: 0.36,
    harmony: 1.5
  },
  {
    id: 'arcade-soft',
    name: 'Arcade Suave',
    desc: 'Chiptune retrô bem discreto',
    wave: 'square',
    baseHz: 523.25,
    decay: 0.10,
    harmony: 1.25
  },
  {
    id: 'mute',
    name: 'Silencioso',
    desc: 'Sem sons de interface',
    wave: 'sine',
    baseHz: 0,
    decay: 0,
    harmony: 1
  }
];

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
  const id = state.audio?.soundThemeId || 'hollow-synth';
  return getAllSoundThemes().find(t => t.id === id) || BUILTIN_SOUND_THEMES[0];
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
  filter.frequency.value = wave === 'square' ? 1400 : 3200;

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.04, duration));

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Toca micro-sons prazerosos conforme o tema de som ativo.
 * Tipos: 'click' | 'check' | 'uncheck' | 'water' | 'pop' | 'complete' | 'alarm' | 'calm'
 */
export function playSfx(type = 'click', overrideTheme = null) {
  try {
    const cfg = state.audio || { sfxEnabled: true, sfxVolume: 0.65 };
    if (!overrideTheme && cfg.sfxEnabled === false) return;

    const theme = overrideTheme || getActiveSoundTheme();
    if (!theme || theme.id === 'mute' || !theme.baseHz) return;

    const ctx = getAudioCtx();
    if (!ctx) return;

    const vol = Math.max(0.05, Math.min(1, Number(cfg.sfxVolume ?? 0.65))) * (theme.wave === 'square' ? 0.055 : 0.11);
    const b = Number(theme.baseHz) || 440;
    const d = Number(theme.decay) || 0.15;
    const h = Number(theme.harmony) || 1.25;
    const w = theme.wave || 'triangle';

    switch (type) {
      case 'click':
        playTone(ctx, { freq: b * 0.9, duration: Math.min(0.07, d * 0.6), wave: w, gainPeak: vol * 0.55, slideTo: b * 0.72 });
        break;
      case 'check':
        playTone(ctx, { freq: b, duration: d, wave: w, gainPeak: vol });
        playTone(ctx, { freq: b * h, startOffset: 0.055, duration: d * 1.35, wave: w, gainPeak: vol * 0.95 });
        break;
      case 'uncheck':
        playTone(ctx, { freq: b * 0.85, duration: d * 0.8, wave: w, gainPeak: vol * 0.6, slideTo: b * 0.65 });
        break;
      case 'water':
        playTone(ctx, { freq: b * 0.85, duration: 0.11, wave: 'sine', gainPeak: vol * 0.85, slideTo: b * 1.55 });
        playTone(ctx, { freq: b * 1.45, startOffset: 0.06, duration: 0.09, wave: 'sine', gainPeak: vol * 0.45, slideTo: b * 1.9 });
        break;
      case 'pop':
        playTone(ctx, { freq: b * 0.95, duration: 0.09, wave: w, gainPeak: vol * 0.75, slideTo: b * 1.25 });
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
  } catch (err) {}
}

/**
 * Som ambiente relaxante para exercícios de respiração guiada (tigela tibetana / pad suave).
 * phaseCls: 'inhale' | 'hold' | 'exhale' | 'pause'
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
    'Criar Tema de Som',
    `
      <div class="col">
        <div class="field mb-0">
          <label class="label">Nome do tema de som</label>
          <input class="input" id="cst-name" placeholder="Ex: Lofi Suave, Cristal, Gameboy">
        </div>
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Timbre (Onda)</label>
            <select class="select" id="cst-wave">
              <option value="sine">Puro / Sinos (Sine)</option>
              <option value="triangle" selected>Quente / Synth (Triangle)</option>
              <option value="square">Retrô / 8-bit (Square)</option>
              <option value="sawtooth">Brilhante / Eletrônico (Saw)</option>
            </select>
          </div>
          <div class="field mb-0">
            <label class="label">Altura / Tom</label>
            <select class="select" id="cst-hz">
              <option value="330">Grave (330 Hz)</option>
              <option value="440" selected>Equilibrado (440 Hz)</option>
              <option value="523">Médio-Agudo (523 Hz)</option>
              <option value="640">Cristalino (640 Hz)</option>
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Duração (Eco)</label>
            <select class="select" id="cst-decay">
              <option value="0.08">Seco / Rápido</option>
              <option value="0.16" selected>Médio</option>
              <option value="0.34">Longo / Zen</option>
            </select>
          </div>
          <div class="field mb-0">
            <label class="label">Acorde</label>
            <select class="select" id="cst-harm">
              <option value="1.25" selected>Alegre (Terça Maior)</option>
              <option value="1.5">Aberto (Quinta Justa)</option>
              <option value="1.19">Lo-fi (Terça Menor)</option>
            </select>
          </div>
        </div>
        <div class="card col">
          <div class="tiny bold">Testar sons ao vivo:</div>
          <div class="row-wrap">
            <button type="button" class="btn btn-xs btn-cyan" data-cst-test="check">✓ Concluir Tarefa</button>
            <button type="button" class="btn btn-xs btn-ghost" data-cst-test="water">💧 Água</button>
            <button type="button" class="btn btn-xs btn-ghost" data-cst-test="complete">✦ Vitória</button>
            <button type="button" class="btn btn-xs btn-ghost" data-cst-test="alarm">⏰ Alarme</button>
          </div>
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="cst-save">Salvar Tema de Som</button>
    `
  );

  const readDraft = () => ({
    name: document.getElementById('cst-name')?.value.trim() || 'Meu Som',
    desc: 'Tema personalizado',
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
    toast(`Tema de som "${draft.name}" ativado!`, 'emerald');
    onDone();
  };
}
