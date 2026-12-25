#!/usr/bin/env node
/**
 * Gera as artes de publicação com a identidade visual (brand/*.svg) em docs/play-store/loja/:
 *  - play-icone-512.png         ícone da ficha do Google Play (quadrado cheio, o Play arredonda)
 *  - play-destaque-1024x500.png gráfico de destaque (sem transparência)
 *  - play-captura-0N.png        capturas 1080×1920 com título, do app real em tema escuro
 *  - oauth-logo-120.png         logo da tela de consentimento (Google Cloud › Branding)
 *  - logo-*.png / logo-*.svg    logo com o nome, para site e materiais
 * Uso: node scripts/store-assets.mjs   (requer rsvg-convert e o Chromium do Playwright)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { startServer, openApp } from '../tests/helpers/server.mjs';

const ROOT = process.cwd();
const OUT = path.resolve('docs/play-store/loja');
fs.mkdirSync(OUT, { recursive: true });

const svgPng = (svg, size, out) => execFileSync('rsvg-convert', ['-w', size, '-h', size, path.join('brand', svg), '-o', out]);
const b64 = (file) => fs.readFileSync(file).toString('base64');
const fontUrl = (f) => `data:font/otf;base64,${b64(path.join(ROOT, 'www/fonts', f))}`;
const MARK = fs.readFileSync('brand/mark.svg', 'utf8');

const FONTS = `
  @font-face { font-family: Kogapunk; src: url(${fontUrl('Kogapunk.otf')}); }
  @font-face { font-family: AlteroOutline; src: url(${fontUrl('Altero-Outline.otf')}); }
  @font-face { font-family: 'Space Grotesk'; font-weight: 300 700; src: url(data:font/woff2;base64,${b64(path.join(ROOT, 'www/fonts/web/space-grotesk-latin-4ecc7e.woff2'))}); }
  * { box-sizing: border-box; margin: 0; }
  body { font-family: 'Space Grotesk', system-ui, sans-serif; }`;
const BG = 'radial-gradient(120% 90% at 22% 18%, #0f2a25 0%, #08110f 48%, #040606 100%)';
const wordmark = (size) => `<span style="font-family:Kogapunk;font-size:${size}px;letter-spacing:.06em;color:#eefcf8">HOLLOW<span style="font-family:AlteroOutline;color:#40eac4;margin-left:.12em">OS</span></span>`;
// Símbolo colorido recortado justo (sem a margem do ícone adaptativo)
const COLOR_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="100 100 312 312"><defs><linearGradient id="g" x1="0.15" y1="0.1" x2="0.85" y2="0.95"><stop offset="0" stop-color="#8dfbe0"/><stop offset="0.5" stop-color="#40eac4"/><stop offset="1" stop-color="#139c84"/></linearGradient></defs><path fill="url(#g)" fill-rule="evenodd" d="M106 256a150 150 0 1 0 300 0a150 150 0 1 0-300 0Z M188 244a92 92 0 1 0 184 0a92 92 0 1 0-184 0Z"/><circle cx="280" cy="244" r="24" fill="#eafff9"/></svg>`;
const colorMark = (size) => `<img src="data:image/svg+xml;base64,${Buffer.from(COLOR_MARK_SVG).toString('base64')}" style="width:${size}px;height:${size}px;filter:drop-shadow(0 0 ${Math.round(size / 5)}px #40eac455)">`;

// Remove o canal alfa (o Play recusa transparência no gráfico de destaque)
const flatten = (file) => execFileSync('magick', [file, '-background', '#050505', '-alpha', 'remove', '-alpha', 'off', file]);

// 1) Ícones a partir do SVG
const tmpIcon = path.join(OUT, 'play-icone-512.png');
svgPng('icon-full.svg', 512, tmpIcon);
svgPng('icon-full.svg', 120, path.join(OUT, 'oauth-logo-120.png'));
flatten(path.join(OUT, 'oauth-logo-120.png'));
fs.writeFileSync(path.join(OUT, 'logo-marca.svg'), COLOR_MARK_SVG);
fs.writeFileSync(path.join(OUT, 'logo-marca-mono.svg'), MARK.replace('fill="currentColor"', 'fill="#40eac4"'));

const SHOTS = [
  { file: 'play-captura-01', title: 'Uma coisa<br>de cada vez', sub: 'Passo a passo, com cronômetro', setup: 'session' },
  { file: 'play-captura-02', title: 'Seu dia<br>num olhar', sub: 'Rotinas, água, dieta, sono e treino', tab: '01' },
  { file: 'play-captura-03', title: 'Dieta sem<br>complicação', sub: '100 pratos com calorias e macros', tab: '02', subs: { diet: 'cardapio' } },
  { file: 'play-captura-04', title: 'Monte sua<br>semana', sub: 'Porções e lista de compras automática', tab: '02', subs: { diet: 'week' } },
  { file: 'play-captura-05', title: 'Corpo e<br>mente', sub: 'Treino, alongamento e respiração guiada', tab: '04' },
  { file: 'play-captura-06', title: 'Cadernos<br>e diário', sub: 'Seus dados ficam no seu aparelho', tab: '05' }
];

const server = await startServer();
const browser = await chromium.launch();
try {
  // 2) Telas reais do app em tema escuro (360×720 · 3x)
  const ctx = await browser.newContext({ viewport: { width: 360, height: 720 }, deviceScaleFactor: 3, colorScheme: 'dark' });
  const { page } = await openApp(ctx, server.url);
  const raw = {};
  for (const s of SHOTS) {
    await page.evaluate(async ({ tab, subs, setup }) => {
      const S = await import('./js/state.js');
      S.state.ui.onboardingSeen = true;
      document.getElementById('modal-backdrop')?.classList.add('hidden');
      document.querySelector('[data-action="session-close"]')?.click();
      const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
      if (setup === 'session') {
        const m = await import('./js/services/session.js');
        const rt = S.state.routines.find(r => r.tasks?.length) || S.state.routines[0];
        m.launchRoutineSession(rt.id);
      } else {
        S.state.activeTab = tab;
        Object.assign(S.state.subTabs, subs || {});
        app.render();
      }
      window.scrollTo(0, 0);
    }, s);
    await page.waitForTimeout(900);
    raw[s.file] = (await page.screenshot()).toString('base64');
  }

  // 3) Capturas com título (1080×1920)
  const card = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const s of SHOTS) {
    await card.setContent(`<!DOCTYPE html><html><head><style>${FONTS}</style></head><body>
      <div style="width:1080px;height:1920px;background:${BG};position:relative;overflow:hidden;color:#eefcf8">
        <div style="position:absolute;inset:auto -200px -260px auto;width:900px;height:900px;border-radius:50%;background:radial-gradient(#40eac433,transparent 65%)"></div>
        <div style="padding:110px 96px 0">
          <div style="display:flex;align-items:center;gap:18px;margin-bottom:44px">${colorMark(52)}${wordmark(30)}</div>
          <div style="font-size:96px;font-weight:700;line-height:1.02;letter-spacing:-2px">${s.title}</div>
          <div style="font-size:40px;color:#9fb8b2;margin-top:28px">${s.sub}</div>
        </div>
        <div style="position:absolute;left:50%;top:700px;transform:translateX(-50%);width:760px;height:1520px;border-radius:64px;
          padding:14px;background:#0d1715;border:2px solid #40eac455;box-shadow:0 40px 120px #000c">
          <img src="data:image/png;base64,${raw[s.file]}" style="width:100%;border-radius:52px;display:block">
        </div>
      </div></body></html>`);
    await card.waitForTimeout(200);
    const out = path.join(OUT, `${s.file}.png`);
    await card.screenshot({ path: out });
    flatten(out);
  }

  // 4) Gráfico de destaque 1024×500
  const g = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await g.setContent(`<!DOCTYPE html><html><head><style>${FONTS}</style></head><body>
    <div style="width:1024px;height:500px;background:${BG};position:relative;overflow:hidden;color:#eefcf8">
      <div style="position:absolute;left:70px;top:78px;display:flex;align-items:center;gap:22px">${colorMark(84)}${wordmark(52)}</div>
      <div style="position:absolute;left:84px;top:236px;font-size:44px;font-weight:700;line-height:1.1;letter-spacing:-1px">Rotina, dieta, treino<br>e diário num só lugar.</div>
      <div style="position:absolute;left:86px;top:372px;font-size:24px;color:#9fb8b2">Para quem se distrai fácil · sem conta · sem anúncios</div>
      <div style="position:absolute;right:-30px;top:44px;width:300px;height:600px;border-radius:38px;padding:8px;background:#0d1715;
        border:2px solid #40eac455;box-shadow:0 30px 80px #000c;transform:rotate(-6deg)">
        <img src="data:image/png;base64,${raw['play-captura-01']}" style="width:100%;border-radius:30px;display:block">
      </div>
    </div></body></html>`);
  await g.waitForTimeout(200);
  const dest = path.join(OUT, 'play-destaque-1024x500.png');
  await g.screenshot({ path: dest });
  flatten(dest);

  // 5) Logo com o nome (horizontal), fundo escuro e transparente
  const l = await browser.newPage({ viewport: { width: 1600, height: 480 } });
  for (const [name, bg] of [['logo-horizontal-escuro', BG], ['logo-horizontal-transparente', 'transparent']]) {
    await l.setContent(`<!DOCTYPE html><html><head><style>${FONTS} html,body{background:transparent}</style></head><body>
      <div style="width:1600px;height:480px;background:${bg};display:flex;align-items:center;justify-content:center;gap:48px">
        ${colorMark(240)}${wordmark(132)}
      </div></body></html>`);
    await l.waitForTimeout(200);
    await l.screenshot({ path: path.join(OUT, `${name}.png`), omitBackground: bg === 'transparent' });
  }

  console.log(`Artes em ${path.relative(ROOT, OUT)}/`);
} finally {
  await browser.close();
  await server.close();
}
