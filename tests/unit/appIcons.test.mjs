import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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

test('appIcons: patch-android-manifest gera ícones adaptativos em mipmap-anydpi-v26 dentro da zona segura', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../..');
  const scriptPath = path.join(repoRoot, 'scripts/patch-android-manifest.mjs');
  const pluginSrc = fs.readFileSync(path.join(repoRoot, 'android-src/AppIconPlugin.java'), 'utf8');
  const monoPath = path.join(repoRoot, 'android-res/drawable/ic_hollow_mono.xml');
  const monoXml = fs.readFileSync(monoPath, 'utf8');
  const monoScaleMatch = monoXml.match(/android:scaleX="([0-9.]+)"/);
  assert.ok(monoScaleMatch, 'ic_hollow_mono.xml deve definir scaleX');
  assert.ok(Number(monoScaleMatch[1]) <= 0.62, `ic_hollow_mono.xml scaleX=${monoScaleMatch[1]} deve ficar <= 0.62`);

  for (const ic of APP_ICONS) {
    assert.ok(
      pluginSrc.includes(`ICON_ALIASES.put("${ic.id}", ".${ic.alias}")`),
      `AppIconPlugin.java deve registrar ${ic.id} -> .${ic.alias}`
    );
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hollow-icon-test-'));
  try {
    const manifestDir = path.join(tmpDir, 'android/app/src/main');
    const resDir = path.join(manifestDir, 'res');
    fs.mkdirSync(resDir, { recursive: true });
    fs.mkdirSync(path.join(resDir, 'drawable-v26'), { recursive: true });
    fs.writeFileSync(path.join(resDir, 'drawable-v26/ic_appicon_default.xml'), '<adaptive-icon />', 'utf8');
    fs.writeFileSync(
      path.join(manifestDir, 'AndroidManifest.xml'),
      `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application>
        <activity android:name=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
        <activity-alias android:name=".LauncherDefault" android:enabled="true" android:targetActivity=".MainActivity">
        </activity-alias>
    </application>
</manifest>
`,
      'utf8'
    );

    execFileSync(process.execPath, [scriptPath], { cwd: tmpDir, stdio: 'pipe' });
    // Executa novamente para garantir idempotência sem duplicar aliases.
    execFileSync(process.execPath, [scriptPath], { cwd: tmpDir, stdio: 'pipe' });

    const manifest = fs.readFileSync(path.join(manifestDir, 'AndroidManifest.xml'), 'utf8');
    assert.ok(!manifest.includes('@drawable/ic_appicon_'), 'Manifesto não deve referenciar @drawable/ic_appicon_');
    assert.ok(!manifest.includes('android:name=".Launcher'), 'Manifesto não deve manter aliases legados .Launcher*');

    for (const ic of APP_ICONS) {
      const aliasCount = (manifest.match(new RegExp(`android:name="\\.${ic.alias}"`, 'g')) || []).length;
      assert.equal(aliasCount, 1, `alias .${ic.alias} deve aparecer exatamente 1 vez`);
      assert.ok(manifest.includes(`android:icon="@mipmap/ic_appicon_${ic.id}"`), `alias ${ic.id} deve usar @mipmap/`);
      assert.ok(manifest.includes(`android:roundIcon="@mipmap/ic_appicon_${ic.id}"`), `alias ${ic.id} roundIcon deve usar @mipmap/`);

      const adaptivePath = path.join(resDir, `mipmap-anydpi-v26/ic_appicon_${ic.id}.xml`);
      const compatPath = path.join(resDir, `mipmap-anydpi/ic_appicon_${ic.id}.xml`);
      const legacyV26Path = path.join(resDir, `drawable-v26/ic_appicon_${ic.id}.xml`);
      const fgPath = path.join(resDir, `drawable/ic_appicon_fg_${ic.id}.xml`);
      const bgPath = path.join(resDir, `drawable/ic_appicon_bg_${ic.id}.xml`);

      assert.ok(fs.existsSync(adaptivePath), `deve gerar ${adaptivePath}`);
      assert.ok(fs.existsSync(compatPath), `deve gerar ${compatPath}`);
      assert.ok(!fs.existsSync(legacyV26Path), `não deve deixar ${legacyV26Path}`);

      const fgXml = fs.readFileSync(fgPath, 'utf8');
      const ringMatch = fgXml.match(/a(\d+),(\d+) 0,1 0,0/);
      assert.ok(ringMatch, `fg ${ic.id} deve ter anel orbital`);
      assert.ok(Number(ringMatch[1]) <= 140, `anel ${ic.id} raio=${ringMatch[1]} deve ficar <= 140`);
      const scaleMatch = fgXml.match(/android:scaleX="([0-9.]+)"/);
      assert.ok(scaleMatch && Number(scaleMatch[1]) <= 0.56, `fg ${ic.id} scaleX deve ficar <= 0.56`);

      const bgXml = fs.readFileSync(bgPath, 'utf8');
      assert.ok(bgXml.includes('xmlns:aapt=') && bgXml.includes('<gradient'), `bg ${ic.id} deve usar gradiente aapt`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
