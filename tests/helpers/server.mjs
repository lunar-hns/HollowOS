/** Servidor estático mínimo para a pasta www/ (testes ponta a ponta). */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WWW } from './env.mjs';
import { STORAGE_KEY, exampleState } from './exemplos.mjs';
import { chromium } from 'playwright';

/* Teste não depende da internet: fora do servidor local nenhum nome resolve. page.route() continua valendo. */
const launch = chromium.launch.bind(chromium);
chromium.launch = (options = {}) => launch({ ...options, args: [...(options.args || []), '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'] });

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.otf': 'font/otf', '.mp3': 'audio/mpeg', '.gif': 'image/gif', '.webp': 'image/webp'
};

export function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(WWW, urlPath);
    if (!file.startsWith(WWW)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}/`,
      close: () => new Promise((r) => {
        server.closeAllConnections?.();
        server.close(r);
      })
    }));
  });
}

/** Abre o app com os dados de exemplo (`examples: false` = instalação nova) e espera a tela renderizar. Junta erros de JS em `errors`. */
export async function openApp(context, url, { examples = true } = {}) {
  const page = await context.newPage();
  if (examples) {
    await page.addInitScript(([key, json]) => {
      try { if (!localStorage.getItem(key) && !localStorage.getItem('hollowos_v26_state')) localStorage.setItem(key, json); } catch { /* sem armazenamento: segue limpo */ }
    }, [STORAGE_KEY, JSON.stringify(exampleState())]);
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // Serviço externo fora do ar não é erro do app (os testes não dependem da internet).
  page.on('console', (m) => {
    const external = m.location().url && !m.location().url.startsWith(url);
    if (/blocked by CORS policy/.test(m.text())) return;
    if (m.type() === 'error' && !(external && /Failed to load resource|CORS|ERR_FAILED/.test(m.text()))) errors.push(`console: ${m.text()}`);
  });
  await page.goto(url);
  await waitForApp(page);
  return { page, errors };
}

export async function waitForApp(page) {
  await page.waitForFunction(() => document.getElementById('app-main')?.innerHTML.trim().length > 100, null, { timeout: 15000 });
  await page.waitForTimeout(600);
}
