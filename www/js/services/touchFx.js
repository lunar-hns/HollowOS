/**
 * TouchFX removido para garantir 60fps constantes no Android WebView.
 * Mantém exports no-op apenas para compatibilidade com estados/caches legados.
 */
export const TOUCH_FX_MODES = [{ id: 'off', label: 'Off' }];
export const TOUCH_FX_COLORS = [];
export const TOUCH_FX_INTENSITIES = [];

export function burstTouchFxDemo() {}
export function applyTouchFxPreferences() {}
export function initTouchFx() {}
