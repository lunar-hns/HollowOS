/* global require, process, console, __dirname */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function resolveProjectRoot(eventCwd) {
  if (eventCwd && fs.existsSync(path.join(eventCwd, 'package.json'))) return eventCwd;
  const fallback = path.resolve(__dirname, '..', '..');
  if (fs.existsSync(path.join(fallback, 'package.json'))) return fallback;
  return eventCwd || process.cwd();
}

function hasDirtyCodeFiles(cwd) {
  try {
    const status = execSync('git status --porcelain', { cwd, stdio: 'pipe' }).toString().trim();
    if (!status) return false;
    return status.split('\n').some((line) => {
      const file = line.slice(3).trim();
      return !file.startsWith('.agents/') && /\.(?:[cm]?js|jsx|ts|tsx|css|scss|html|java|json)$/i.test(file);
    });
  } catch (err) {
    return false;
  }
}

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  try {
    const event = JSON.parse(raw || '{}');

    if (event.continuationActive || (event.terminationReason && event.terminationReason !== 'NO_TOOL_CALL')) {
      console.log(JSON.stringify({ decision: 'allow' }));
      return;
    }

    const cwd = resolveProjectRoot(event.cwd);
    const pkgPath = path.join(cwd, 'package.json');
    if (!fs.existsSync(pkgPath) || !hasDirtyCodeFiles(cwd)) {
      console.log(JSON.stringify({ decision: 'allow' }));
      return;
    }

    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const hasCheck = Boolean(pkg.scripts && pkg.scripts.check);
    const hasTest = Boolean(pkg.scripts && pkg.scripts.test && !pkg.scripts.test.includes('no test specified'));
    const hasBuild = Boolean(pkg.scripts && pkg.scripts.build);
    const cmd = hasTest ? 'npm test' : (hasBuild ? 'npm run build' : null);

    if (!cmd && !hasCheck) {
      console.log(JSON.stringify({ decision: 'allow' }));
      return;
    }

    try {
      if (hasCheck) execSync('npm run check', { cwd, stdio: 'pipe' });
      if (cmd) execSync(cmd, { cwd, stdio: 'pipe' });
      console.log(JSON.stringify({ decision: 'allow' }));
    } catch (err) {
      const output = (err.stdout?.toString() || err.stderr?.toString() || err.message || '').trim().slice(-1500);
      console.log(JSON.stringify({
        decision: 'continue',
        reason: `O comando "${cmd || 'npm run check'}" falhou antes do encerramento. Corrija o erro e rode novamente:\n${output}`
      }));
    }
  } catch (err) {
    console.log(JSON.stringify({ decision: 'allow' }));
  }
});
