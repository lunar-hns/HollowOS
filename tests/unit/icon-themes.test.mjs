import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  assert.equal(normalizeTonePack('rainbow'), 'rainbow');
});

test('iconThemes: pack rainbow existe, gera 12 cores distintas e passa >= 4.8 nos 13 temas', () => {
  const rainbowPack = ICON_PACKS.find((p) => p.id === 'rainbow');
  assert.ok(rainbowPack, 'pack rainbow deve existir em ICON_PACKS');
  assert.equal(rainbowPack.label, 'Arco-íris da Paleta');

  const allThemes = [...BUILTIN_THEMES, ...CUSTOM_THEMES];
  assert.equal(allThemes.length, 13, 'esperado 13 temas (11 builtin + 2 custom)');
  const chromaticKeys = TONE_KEYS.filter((k) => k !== 'slate');
  assert.equal(chromaticKeys.length, 12);

  for (const theme of allThemes) {
    const isLight = theme.mode === 'light';
    const cardBg = theme.card || theme.panel || theme.bg;
    const palette = resolveTonePalette('rainbow', theme.primary, isLight, cardBg);
    assert.equal(Object.keys(palette).length, TONE_KEYS.length);

    const distinctChromatic = new Set(chromaticKeys.map((k) => palette[k].toLowerCase()));
    assert.equal(distinctChromatic.size, 12, `${theme.id}/rainbow deve ter 12 cores cromáticas distintas`);

    for (const key of TONE_KEYS) {
      const hex = palette[key];
      assert.match(hex, /^#[0-9a-f]{6}$/i, `${theme.id}/rainbow/${key} inválido: ${hex}`);
      const ratio = contrastRatio(hex, cardBg);
      assert.ok(ratio >= 4.8, `${theme.id}/rainbow/${key} (${hex} em ${cardBg}): contraste ${ratio.toFixed(2)} < 4.8`);
    }
  }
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

test('settings: icon-color-free é tratado em handleSettingsInput sem recriar modal e aplica cor com saveState({ immediate: true })', () => {
  const src = fs.readFileSync(new URL('../../www/js/services/settings.js', import.meta.url), 'utf8');
  const inputStart = src.indexOf('export function handleSettingsInput(');
  const inputEnd = src.indexOf('function syncAiFieldsFromDom()');
  const inputBody = src.slice(inputStart, inputEnd);
  assert.match(inputBody, /act === 'icon-color-free'/, 'handleSettingsInput deve tratar icon-color-free');
  assert.doesNotMatch(inputBody, /openIconColorsModal/, 'handleSettingsInput não deve recriar o modal');

  const changeStart = src.indexOf('export function handleSettingsChange(');
  const changeEnd = src.indexOf("if (act === 'sfx-upload-ev'");
  const changeBody = src.slice(changeStart, changeEnd);
  assert.match(changeBody, /act === 'icon-color-free'[\s\S]*handleSettingsInput\(act, el\)/, 'handleSettingsChange deve delegar icon-color-free para handleSettingsInput');

  const applyStart = src.indexOf("'icon-color-apply':");
  const applyEnd = src.indexOf("'icon-color-reset':");
  const applyBody = src.slice(applyStart, applyEnd);
  assert.match(applyBody, /saveState\(\{\s*immediate:\s*true\s*\}\)/, 'icon-color-apply deve salvar com saveState({ immediate: true })');
  assert.match(src, /data-action="icon-color-apply"[^>]*>Aplicar cor</, 'modal deve exibir botão explícito Aplicar cor');
});
