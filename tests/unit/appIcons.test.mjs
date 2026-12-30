import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_ICONS,
  getAppIconById,
  buildAppIconSvg,
  buildFaviconDataUrl,
  applyAppIcon
} from '../../www/js/services/appIcons.js';

test('appIcons: catálogo tem 8 estilos válidos com ids e aliases únicos', () => {
  assert.equal(APP_ICONS.length, 8);
  const ids = new Set(APP_ICONS.map((i) => i.id));
  const aliases = new Set(APP_ICONS.map((i) => i.alias));
  assert.equal(ids.size, 8);
  assert.equal(aliases.size, 8);
  for (const ic of APP_ICONS) {
    assert.match(ic.bg, /^#[0-9a-f]{6}$/i);
    assert.match(ic.bg2, /^#[0-9a-f]{6}$/i);
    assert.match(ic.fg, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(getAppIconById('inexistente').id, 'default');
});

test('appIcons: SVG e favicon data URL são válidos para cada estilo', () => {
  for (const ic of APP_ICONS) {
    const svg = buildAppIconSvg(ic.id, { size: 64 });
    assert.ok(svg.includes('<svg') && svg.includes(ic.fg) && svg.includes(ic.bg));
    const url = buildFaviconDataUrl(ic.id);
    assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));
  }
});

test('appIcons: applyAppIcon chama plugin nativo no Android e faz fallback seguro na Web', async () => {
  const prevWin = globalThis.window;
  try {
    globalThis.window = undefined;
    const webRes = await applyAppIcon('violet');
    assert.equal(webRes.id, 'violet');
    assert.equal(webRes.native, false);

    let calledWith = null;
    globalThis.window = {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        Plugins: {
          AppIcon: {
            setIcon: async (arg) => {
              calledWith = arg;
              return { id: arg.id, changed: true };
            }
          }
        }
      }
    };
    const nativeRes = await applyAppIcon('ember');
    assert.deepEqual(calledWith, { id: 'ember' });
    assert.equal(nativeRes.id, 'ember');
    assert.equal(nativeRes.native, true);
    assert.equal(nativeRes.changed, true);
  } finally {
    globalThis.window = prevWin;
  }
});
