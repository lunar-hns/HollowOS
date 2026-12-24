import { audioManager, SFX_MANIFEST } from './audioManager.js';

/**
 * Fachada de efeitos sonoros conectada ao AudioManager.
 * Todos os sons são arquivos reais locais em ./assets/audio/sfx/ (zero síntese).
 */
export const SFX_EVENTS = Object.entries(SFX_MANIFEST).map(([id, meta]) => ({
  id,
  label: meta.label
}));

export function playSfx(type = 'tap_soft', options = {}) {
  return audioManager.playSfx(type, options);
}

/**
 * Dica sonora suave para transições de respiração guiada (usa samples reais locais).
 */
export function playBreathCue(phaseCls = 'inhale') {
  if (phaseCls === 'inhale') {
    audioManager.playSfx('panel_open', { volumeScale: 0.45, ignoreCooldown: true });
  } else if (phaseCls === 'exhale') {
    audioManager.playSfx('panel_close', { volumeScale: 0.40, ignoreCooldown: true });
  } else if (phaseCls === 'hold') {
    audioManager.playSfx('tap_soft', { volumeScale: 0.30, ignoreCooldown: true });
  }
}

export function saveCustomSfxFile(eventId, file) {
  return audioManager.saveCustomSfxFile(eventId, file);
}

export function deleteCustomSfxFile(eventId) {
  return audioManager.deleteCustomSfxFile(eventId);
}

export function getCustomEventName(eventId) {
  return audioManager.getCustomEventName(eventId);
}
