#!/usr/bin/env node
/**
 * Gera as imagens da ficha do Google Play em docs/play-store/imagens/:
 * capturas 1080×1920 das telas principais e o gráfico de destaque 1024×500.
 * Uso: node scripts/play-screenshots.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer, openApp } from '../tests/helpers/server.mjs';

const OUT = path.resolve('docs/play-store/imagens');
fs.mkdirSync(OUT, { recursive: true });

const SHOTS = [
  ['01-hoje', '01', {}],
  ['02-pratos', '02', { diet: 'cardapio' }],
  ['03-semana', '02', { diet: 'week' }],
  ['04-treino', '04', {}],
  ['05-vida', '07', { vida: 'hoje' }],
  ['06-cadernos', '05', {}]
];

const server = await startServer();
const browser = await chromium.launch();
try {
  // 360×640 com densidade 3 = 1080×1920 (proporção 9:16 aceita pelo Play)
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
  const { page, errors } = await openApp(ctx, server.url);
  for (const [name, tab, subs] of SHOTS) {
    await page.evaluate(async ([t, s]) => {
      const S = await import('./js/state.js');
      S.state.ui.onboardingSeen = true;
      S.state.activeTab = t;
      Object.assign(S.state.subTabs, s);
      document.getElementById('modal-backdrop')?.classList.add('hidden');
      const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
      app.render();
      window.scrollTo(0, 0);
    }, [tab, subs]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  }
  if (errors.length) console.warn('Erros na página:', errors);

  const icon = fs.readFileSync(path.resolve('www/icons/icon-512.png')).toString('base64');
  const g = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await g.setContent(`<!DOCTYPE html><html><body style="margin:0">
    <div style="width:1024px;height:500px;display:flex;align-items:center;gap:56px;padding:0 88px;box-sizing:border-box;
      background:radial-gradient(circle at 18% 30%, #134e4a 0, #0c0c0e 55%);color:#ecebe6;font-family:system-ui,sans-serif">
      <img src="data:image/png;base64,${icon}" style="width:200px;height:200px;border-radius:44px;box-shadow:0 20px 60px rgba(0,0,0,.5)">
      <div>
        <div style="font-size:64px;font-weight:800;letter-spacing:-1px">HollowOS</div>
        <div style="font-size:30px;line-height:1.3;color:#a8a7a0;margin-top:10px">Rotina, dieta, treino e diário.<br>Sem conta e sem anúncios.</div>
      </div>
    </div></body></html>`);
  await g.screenshot({ path: path.join(OUT, 'destaque.png') });
  console.log(`Imagens em ${path.relative(process.cwd(), OUT)}/`);
} finally {
  await browser.close();
  await server.close();
}
