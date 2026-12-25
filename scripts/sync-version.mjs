/**
 * Fonte única de versão: package.json.
 * Propaga a versão para o app web (rodapé, Sobre, cache do service worker,
 * cache-busting do app.js) e, se existir, para o android/app/build.gradle.
 *
 *   node scripts/sync-version.mjs              -> usa package.json
 *   node scripts/sync-version.mjs --code 123   -> também define o versionCode do Android
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(pkg.version || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`[sync-version] versão inválida no package.json: "${version}"`);
  process.exit(1);
}
const codeArg = process.argv.indexOf('--code');
const versionCode = codeArg > -1 ? Number(process.argv[codeArg + 1]) : null;

function patch(rel, replacers) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) return false;
  let src = fs.readFileSync(file, 'utf8');
  const before = src;
  for (const [re, to] of replacers) {
    if (!re.test(src)) {
      console.error(`[sync-version] padrão não encontrado em ${rel}: ${re}`);
      process.exit(1);
    }
    src = src.replace(re, to);
  }
  if (src !== before) fs.writeFileSync(file, src, 'utf8');
  console.log(`[sync-version] ${rel}${src !== before ? ' atualizado' : ' ok'}`);
  return true;
}

patch('www/js/version.js', [[/APP_VERSION = '[^']*'/, `APP_VERSION = '${version}'`]]);
patch('www/index.html', [
  [/app\.js\?v=[^"]+"/, `app.js?v=${version}"`],
  [/HOLLOWOS v[\d.]+</, `HOLLOWOS v${version}<`]
]);
patch('www/sw.js', [[/const CACHE_NAME = '[^']*';/, `const CACHE_NAME = 'hollowos-shell-${version}';`]]);

const gradleReplacers = [[/versionName\s+"[^"]*"/, `versionName "${version}"`]];
if (Number.isInteger(versionCode) && versionCode > 0) {
  gradleReplacers.push([/versionCode\s+\d+/, `versionCode ${versionCode}`]);
}
patch('android/app/build.gradle', gradleReplacers);
console.log(`[sync-version] versão ${version}${versionCode ? ` (code ${versionCode})` : ''}`);
