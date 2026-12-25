/**
 * Verificação estática do app web (sem dependências):
 *  1. sintaxe de todos os módulos JS;
 *  2. todo `import { x } from './y.js'` aponta para um arquivo que existe e exporta `x`
 *     (num app de ES modules sem bundler, isso deixa a tela em branco sem aviso);
 *  3. o service worker pré-cacheia todos os módulos/fontes e só arquivos que existem;
 *  4. versão consistente entre package.json, version.js, index.html e sw.js.
 *
 *   node scripts/check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const www = path.join(root, 'www');
const problems = [];
const fail = (msg) => problems.push(msg);
const rel = (p) => path.relative(root, p);

function walk(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return walk(p, ext);
    return p.endsWith(ext) ? [p] : [];
  });
}

const jsFiles = walk(path.join(www, 'js'), '.js');

/* ---------- 1. sintaxe ---------- */
for (const file of [...jsFiles, path.join(www, 'sw.js')]) {
  const isModule = !file.endsWith('sw.js');
  const args = isModule ? ['--input-type=module', '--check'] : ['--check', file];
  const res = spawnSync(process.execPath, args, { input: isModule ? fs.readFileSync(file) : undefined, encoding: 'utf8' });
  if (res.status !== 0) fail(`sintaxe: ${rel(file)}\n${(res.stderr || '').split('\n').slice(0, 6).join('\n')}`);
}

/* ---------- 2. imports nomeados ---------- */
// Declarações de import/export ficam no início da linha: regex ancoradas evitam confundir
// strings como "image/*" com comentários.

const exportCache = new Map();
function exportsOf(file) {
  if (exportCache.has(file)) return exportCache.get(file);
  const src = fs.readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/^\s*export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of src.matchAll(/^\s*export\s*\{([^}]*)\}(\s*from\s*['"]([^'"]+)['"])?/gm)) {
    m[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((spec) => {
      const parts = spec.split(/\s+as\s+/);
      names.add((parts[1] || parts[0]).trim());
    });
  }
  if (/^\s*export\s+default\b/m.test(src)) names.add('default');
  exportCache.set(file, names);
  return names;
}

for (const file of jsFiles) {
  const src = fs.readFileSync(file, 'utf8');
  const re = /^\s*import\s+(?:([A-Za-z_$][\w$]*)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+[\w$]+)?\s*from\s*['"]([^'"]+)['"]/gm;
  for (const m of src.matchAll(re)) {
    const [, defaultName, named, spec] = m;
    if (!spec.startsWith('.')) continue;
    const target = path.resolve(path.dirname(file), spec.split('?')[0]);
    if (!fs.existsSync(target)) {
      fail(`import: ${rel(file)} importa "${spec}", que não existe`);
      continue;
    }
    const available = exportsOf(target);
    if (defaultName && !available.has('default')) fail(`import: ${rel(file)} usa export default de "${spec}", que não tem`);
    (named || '').split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => {
      const name = s.split(/\s+as\s+/)[0].trim();
      if (!available.has(name)) fail(`import: ${rel(file)} importa "${name}" de "${spec}", que não exporta esse nome`);
    });
  }
}

/* ---------- 3. service worker ---------- */
const sw = fs.readFileSync(path.join(www, 'sw.js'), 'utf8');
const listed = new Set([...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]));
for (const p of listed) {
  if (p && !fs.existsSync(path.join(www, p))) fail(`sw.js lista "./${p}", que não existe`);
}
const mustCache = [
  ...jsFiles,
  ...walk(path.join(www, 'css'), '.css'),
  ...walk(path.join(www, 'fonts'), '.woff2'),
  path.join(www, 'fonts', 'fonts.css')
];
for (const file of mustCache) {
  const p = path.relative(www, file).split(path.sep).join('/');
  if (!listed.has(p)) fail(`sw.js não pré-cacheia "./${p}" (o app quebra offline)`);
}

const indexHtml = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
for (const file of walk(path.join(www, 'css'), '.css')) {
  const p = path.relative(www, file).split(path.sep).join('/');
  if (!indexHtml.includes(`href="./${p}"`)) fail(`index.html não carrega "./${p}"`);
}

/* ---------- 4. versão ---------- */
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const checks = [
  ['www/js/version.js', new RegExp(`APP_VERSION = '${version.replace(/\./g, '\\.')}'`)],
  ['www/index.html', new RegExp(`app\\.js\\?v=${version.replace(/\./g, '\\.')}"`)],
  ['www/sw.js', new RegExp(`CACHE_NAME = 'hollowos-shell-${version.replace(/\./g, '\\.')}'`)]
];
for (const [file, re] of checks) {
  if (!re.test(fs.readFileSync(path.join(root, file), 'utf8'))) fail(`versão: ${file} não está em ${version} (rode npm run version:sync)`);
}

/* ---------- resultado ---------- */
if (problems.length) {
  console.error(`✗ ${problems.length} problema(s):\n\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`✓ ${jsFiles.length} módulos: sintaxe, imports, cache offline e versão ok`);
