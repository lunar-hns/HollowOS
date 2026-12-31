/* global require, process, console, __dirname */
const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function resolveProjectRoot(eventCwd) {
  if (eventCwd && fs.existsSync(path.join(eventCwd, 'package.json'))) return eventCwd;
  const fallback = path.resolve(__dirname, '..', '..');
  if (fs.existsSync(path.join(fallback, 'package.json'))) return fallback;
  return eventCwd || process.cwd();
}

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  try {
    const event = JSON.parse(raw || '{}');
    const editedPath = event?.toolCall?.args?.Path || event?.toolCall?.args?.path || '';
    if (editedPath && !/\.(?:[cm]?js|jsx|ts|tsx)$/i.test(editedPath)) {
      console.log('{}');
      return;
    }

    const cwd = resolveProjectRoot(event.cwd);
    const pkgPath = path.join(cwd, 'package.json');
    if (!fs.existsSync(pkgPath)) {
      console.log('{}');
      return;
    }

    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const eslintBin = path.join(cwd, 'node_modules', '.bin', 'eslint');
    if (editedPath && fs.existsSync(editedPath) && fs.existsSync(eslintBin)) {
      execFileSync(eslintBin, ['--no-warn-ignored', editedPath], { cwd, stdio: 'pipe' });
    } else if (pkg.scripts && pkg.scripts.lint) {
      execSync('npm run lint', { cwd, stdio: 'pipe' });
    }
    console.log('{}');
  } catch (err) {
    const out = (err.stdout?.toString() || err.stderr?.toString() || '').trim().slice(-1200);
    if (out) {
      console.log(JSON.stringify({
        overwriteResult: `Aviso de lint após edição:\n${out}`
      }));
    } else {
      console.log('{}');
    }
  }
});
