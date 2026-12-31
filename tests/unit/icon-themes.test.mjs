import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ICON_PACKS,
  TONE_KEYS,
  HOME_ICON_SLOTS,
  normalizeTonePack,
  resolveTonePalette,
  resolveHomeIconColor,
  contrastRatio
} from '../../www/js/services/iconThemes.js';
import { BUILTIN_THEMES } from '../../www/js/services/themes.js';

const CUSTOM_THEMES = [
  { id: 'meu-escuro', mode: 'dark', bg: '#0e0910', card: '#221728', primary: '#ff8fb8' },
  { id: 'meu-claro', mode: 'light', bg: '#f3f5ef', card: '#ffffff', primary: '#14532d' }
];

test('iconThemes: normalizeTonePack mapeia legado suaves para harmonioso', () => {
  assert.equal(normalizeTonePack('suaves'), 'harmonioso');
  assert.equal(normalizeTonePack(''), 'harmonioso');
  assert.equal(normalizeTonePack('invalido'), 'harmonioso');
  assert.equal(normalizeTonePack('pastel'), 'pastel');
  assert.equal(normalizeTonePack('tema'), 'tema');
});

test('iconThemes: todos os packs atingem contraste WCAG AA >= 4.5 em todos os temas', () => {
  const allThemes = [...BUILTIN_THEMES, ...CUSTOM_THEMES];
  for (const theme of allThemes) {
    const isLight = theme.mode === 'light';
    const cardBg = theme.card || theme.panel || theme.bg;
    for (const pack of ICON_PACKS) {
      const palette = resolveTonePalette(pack.id, theme.primary, isLight, cardBg);
      assert.equal(Object.keys(palette).length, TONE_KEYS.length);
      for (const key of TONE_KEYS) {
        const hex = palette[key];
        assert.match(hex, /^#[0-9a-f]{6}$/i, `${theme.id}/${pack.id}/${key} inválido: ${hex}`);
        const ratio = contrastRatio(hex, cardBg);
        assert.ok(ratio >= 4.5, `${theme.id}/${pack.id}/${key} (${hex} em ${cardBg}): contraste ${ratio.toFixed(2)} < 4.5`);
      }
    }
  }
});

test('iconThemes: resolveHomeIconColor valida hex e garante contraste', () => {
  assert.equal(resolveHomeIconColor('corpo', {}, false, '#1a1d24'), null);
  assert.equal(resolveHomeIconColor('corpo', { corpo: 'invalido' }, false, '#1a1d24'), null);
  const c = resolveHomeIconColor('corpo', { corpo: '#38bdf8' }, false, '#1a1d24');
  assert.ok(c && contrastRatio(c.tone, '#1a1d24') >= 4.5);
  assert.ok(c && contrastRatio(c.ink, '#1a1d24') >= 4.5);
  assert.equal(HOME_ICON_SLOTS.length, 12);
});
