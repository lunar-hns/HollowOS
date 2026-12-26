/**
 * Capas das músicas: ilustrações próprias, desenhadas por código (SVG → WebP pelo Chromium).
 * Uso: node scripts/build-covers.mjs   (precisa do Playwright instalado)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../www/assets/covers');
const W = 480;
const H = 360;

function rand(seed) {
  let s = seed;
  return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); };
}
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const sky = (...stops) => `<defs><linearGradient id="sky" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs><rect width="${W}" height="${H}" fill="url(#sky)"/>`;
let gid = 0;
const glow = (x, y, r, color, o = 0.9) => { const id = `g${gid++}`; return `<defs><radialGradient id="${id}"><stop stop-color="${color}" stop-opacity="${o}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/>`; };
const hills = (y, amp, color, seed, bottom = H) => {
  const r = rand(seed);
  const [p1, p2, f1, f2] = [r(0, 6), r(0, 6), r(0.8, 1.4), r(2, 3)];
  const pts = range(41, (i) => { const x = i * 12; return `L${x} ${(y + Math.sin(p1 + (x / W) * 6.28 * f1) * amp + Math.sin(p2 + (x / W) * 6.28 * f2) * amp * 0.35).toFixed(1)}`; });
  return `<path d="M0 ${bottom}${pts}L${W} ${bottom}Z" fill="${color}"/>`;
};
const pine = (x, y, h, color) => `<path fill="${color}" d="${range(4, (i) => { const top = y - h + i * h * 0.2; const w = h * (0.1 + i * 0.065); return `M${x} ${top}L${x + w} ${top + h * 0.36}L${x - w} ${top + h * 0.36}Z`; })}M${x - h * 0.025} ${y - h * 0.1}h${h * 0.05}v${h * 0.12}h${-h * 0.05}Z"/>`;
const pines = (n, y, hMin, hMax, color, seed) => { const r = rand(seed); return range(n, (i) => pine((i + r(0.1, 0.9)) * (W / n), y + r(-6, 8), r(hMin, hMax), color)); };
const stars = (n, seed, yMax = 200) => { const r = rand(seed); return range(n, () => `<circle cx="${r(0, W).toFixed(0)}" cy="${r(0, yMax).toFixed(0)}" r="${r(0.5, 1.7).toFixed(1)}" fill="#fff" opacity="${r(0.3, 0.95).toFixed(2)}"/>`); };
const rain = (n, seed, color, o = 0.5) => { const r = rand(seed); return range(n, () => { const x = r(-20, W); const y = r(-20, H); const l = r(14, 34); return `<path d="M${x} ${y}l${-l * 0.2} ${l}" stroke="${color}" stroke-width="${r(0.8, 1.8)}" stroke-linecap="round" opacity="${r(0.15, o)}"/>`; }); };
const cloud = (x, y, s, color, o = 1) => `<g fill="${color}" opacity="${o}" transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="0" r="34"/><circle cx="40" cy="-16" r="44"/><circle cx="88" cy="-4" r="36"/><circle cx="122" cy="8" r="24"/><rect x="-34" y="-2" width="180" height="36" rx="18"/></g>`;
const mug = (x, y, s, body, dark) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M62 14c34-4 34 46-4 42" fill="none" stroke="${dark}" stroke-width="10"/><path d="M-60 0h124l-8 66c-2 18-14 26-30 26h-48c-16 0-28-8-30-26z" fill="${body}"/><path d="M20 0h44l-8 66c-2 18-14 26-30 26h-14c14-20 14-60 8-92z" fill="${dark}" opacity=".35"/><ellipse cx="2" cy="0" rx="62" ry="12" fill="${dark}"/><ellipse cx="2" cy="2" rx="52" ry="8" fill="#2b1408"/></g>`;
const steam = (x, y, color) => range(3, (i) => `<path d="M${x + i * 22 - 22} ${y}c-14-22 14-34 0-58s12-30 2-48" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" opacity="${0.35 - i * 0.07}"/>`);
const skyline = (y, seed, color, lit) => { const r = rand(seed); let x = -10; let out = ''; while (x < W) { const w = r(28, 56); const h = r(50, 150); out += `<rect x="${x}" y="${y - h}" width="${w}" height="${h + 10}" fill="${color}"/>`; for (let wy = y - h + 10; wy < y - 8; wy += 14) for (let wx = x + 6; wx < x + w - 8; wx += 12) if (r() > 0.55) out += `<rect x="${wx}" y="${wy}" width="5" height="7" fill="${lit}" opacity="${r(0.35, 1).toFixed(2)}"/>`; x += w + r(0, 6); } return out; };

const COVERS = {
  lofi_focus: () => sky('#1b1238', '#5a2f7a', '#e0719a') + stars(30, 5, 120) + glow(370, 90, 90, '#ffd9b0', 0.6) + '<circle cx="370" cy="90" r="30" fill="#ffe6c7"/>' + skyline(262, 11, '#1d1440', '#ffc87a')
    + '<rect y="252" width="480" height="108" fill="#150d2b"/><path d="M0 0h480v14H0zM232 0h16v256h-16zM0 246h480v12H0z" fill="#0f0820"/>' + glow(110, 236, 130, '#ffb45e', 0.55)
    + '<path d="M78 176h64l22 44H56z" fill="#f59e5b"/><path d="M106 220h8v58h-8zM84 276h52v8H84z" fill="#2c1c4a"/>'
    + '<g transform="translate(372 266)"><path d="M-46 22a46 50 0 0 1 92 0" fill="none" stroke="#c084fc" stroke-width="9"/><rect x="-58" y="12" width="22" height="40" rx="10" fill="#e9d5ff"/><rect x="36" y="12" width="22" height="40" rx="10" fill="#e9d5ff"/></g>' + mug(250, 268, 0.5, '#f1e4ff', '#8b5cf6'),
  piano_calm: () => sky('#0b1030', '#273a86', '#8fa2f0') + glow(330, 110, 170, '#dfe6ff', 0.55) + '<circle cx="330" cy="110" r="44" fill="#eef2ff"/>' + stars(40, 9, 170) + hills(220, 16, '#1a2760', 3) + hills(244, 10, '#111a47', 8)
    + '<path d="M0 262h480v98H0z" fill="#0a0f2a"/>' + range(13, (i) => `<path d="M${i * 38 - 6} 274h34l${(i - 6) * 1.2} 86h-34z" fill="#f4f6ff"/><path d="M${i * 38 - 6} 274h34v6h-34z" fill="#b9c4ee"/>`) + range(13, (i) => (i % 7 === 2 || i % 7 === 6 ? '' : `<rect x="${i * 38 + 19}" y="274" width="19" height="50" rx="3" fill="#0a0f2a"/>`)),
  ambient_zen: () => sky('#231a4d', '#6d55b8', '#f0b7c8') + glow(240, 150, 170, '#ffe3cf', 0.8) + '<circle cx="240" cy="150" r="66" fill="#ffeadb"/>' + hills(238, 12, '#54439a', 5) + '<rect y="256" width="480" height="104" fill="#33276e"/>'
    + range(5, (i) => `<ellipse cx="240" cy="296" rx="${76 + i * 42}" ry="${12 + i * 7}" fill="none" stroke="#d9cbff" stroke-width="2" opacity="${0.6 - i * 0.11}"/>`)
    + '<ellipse cx="240" cy="284" rx="66" ry="20" fill="#1a1340"/><ellipse cx="236" cy="252" rx="48" ry="17" fill="#2a2060"/><ellipse cx="244" cy="224" rx="34" ry="14" fill="#1f174c"/><ellipse cx="239" cy="202" rx="20" ry="10" fill="#32276f"/>',
  rain_gentle: () => sky('#0d2236', '#1f4d6e', '#5b8fb0') + (() => { const r = rand(31); return range(16, () => glow(r(0, W), r(150, 330), r(18, 46), ['#ffd08a', '#ff9d7a', '#9fe3ff'][Math.floor(r(0, 3))], 0.6)); })() + '<rect y="0" width="480" height="360" fill="#12324a" opacity=".25"/>' + rain(70, 13, '#cfeaff', 0.5)
    + (() => { const r = rand(77); return range(46, () => { const x = r(0, W); const y = r(0, H); const s = r(2.5, 8); return `<ellipse cx="${x}" cy="${y}" rx="${s}" ry="${s * 1.2}" fill="#e8f7ff" opacity=".28"/><circle cx="${x - s * 0.3}" cy="${y - s * 0.4}" r="${s * 0.28}" fill="#fff" opacity=".85"/>`; }); })()
    + range(5, (i) => `<path d="M${60 + i * 92} ${i % 2 * 40}v${120 + (i * 53) % 110}" stroke="#e8f7ff" stroke-width="4" stroke-linecap="round" opacity=".22"/>`),
  thunder_soft: () => sky('#0c1230', '#2b3a73', '#6f7fb5') + glow(250, 130, 190, '#c6d4ff', 0.7) + '<path d="M262 96l-38 74h30l-24 74 72-94h-34l28-54z" fill="#fff6cf"/>' + cloud(40, 84, 1.25, '#1d2857') + cloud(250, 72, 1.35, '#28366c') + cloud(140, 52, 1.1, '#33437f') + rain(90, 21, '#cdd9ff', 0.55) + hills(290, 14, '#111a40', 4) + pines(12, 326, 40, 78, '#0a1030', 6) + '<rect y="318" width="480" height="42" fill="#0a1030"/>',
  ocean_waves: () => sky('#123a63', '#e9896a', '#ffd59a') + glow(240, 178, 150, '#fff0c8', 0.9) + '<circle cx="240" cy="178" r="42" fill="#fff3d6"/>' + '<rect y="196" width="480" height="164" fill="#1c7d8c"/>' + range(9, (i) => `<rect x="${240 - 52 + i * 3 - (i % 2) * 14}" y="${204 + i * 12}" width="${104 - i * 6 + (i % 2) * 28}" height="4" rx="2" fill="#ffe7b8" opacity="${0.8 - i * 0.07}"/>`)
    + hills(262, 9, '#17697a', 12) + hills(292, 11, '#0f5163', 23) + hills(322, 9, '#0a3a4b', 31) + range(3, (i) => `<path d="M${90 + i * 26} ${84 + i * 14}q9-9 16 0q7-9 16 0" fill="none" stroke="#5b3a4a" stroke-width="3" stroke-linecap="round"/>`),
  river_stream: () => sky('#8fd6c4', '#d8f3d0', '#fff3cf') + glow(380, 70, 90, '#fffbe0') + hills(150, 30, '#6fb9a0', 14) + hills(186, 22, '#3f9a7c', 6) + pines(12, 214, 46, 84, '#23705a', 3) + '<rect y="208" width="480" height="152" fill="#2f8a63"/>'
    + '<path d="M250 208c60 26-90 44-44 78s160 30 120 74H60c-20-50 130-52 110-84s-10-50 60-68z" fill="#5cc4d6"/><path d="M246 214c40 26-84 42-40 74s120 30 90 72h-60c30-44-90-40-84-76s60-44 94-70z" fill="#a6e8ee" opacity=".7"/>'
    + '<ellipse cx="124" cy="318" rx="30" ry="14" fill="#54606a"/><ellipse cx="352" cy="286" rx="24" ry="11" fill="#65727c"/><ellipse cx="164" cy="268" rx="16" ry="8" fill="#7b8891"/>' + pines(3, 356, 120, 150, '#134a3a', 19),
  forest_birds: () => sky('#ffe9a8', '#a9dc9a', '#3f8f6b') + glow(250, 80, 190, '#fffbe0', 0.95) + pines(14, 236, 90, 150, '#7dc393', 41) + pines(11, 280, 120, 190, '#3f9468', 17) + '<path d="M250 40L120 360h90zM250 40l60 320h90z" fill="#fffbe0" opacity=".16"/>' + pines(7, 338, 170, 250, '#1d5f44', 29) + '<rect y="318" width="480" height="42" fill="#0f3b2b"/>' + range(4, (i) => `<path d="M${200 + i * 30} ${62 + (i % 2) * 20}q9-10 17 0q8-10 17 0" fill="none" stroke="#2f5d46" stroke-width="3.5" stroke-linecap="round"/>`),
  breeze_meadow: () => sky('#8ecbf0', '#d5eefa', '#fff6d8') + glow(96, 84, 100, '#fffbe0') + '<circle cx="96" cy="84" r="28" fill="#fff6c9"/>' + cloud(230, 88, 0.8, '#fff', 0.92) + cloud(360, 134, 0.5, '#fff', 0.8) + hills(226, 22, '#8fd0a8', 9) + hills(262, 18, '#57b58a', 16)
    + '<rect y="290" width="480" height="70" fill="#2f9270"/>' + (() => { const r = rand(55); return range(110, () => { const x = r(-10, W); const h = r(24, 74); return `<path d="M${x} 362q${h * 0.12} ${-h * 0.6} ${h * 0.55} ${-h}" stroke="${['#1f7a5a', '#2f9d74', '#4dbb8a'][Math.floor(r(0, 3))]}" stroke-width="3" fill="none" stroke-linecap="round"/>`; }) + range(16, () => { const x = r(10, W - 10); const y = r(296, 342); return `<circle cx="${x}" cy="${y}" r="5" fill="${['#ffd35c', '#fff', '#ff9eb0'][Math.floor(r(0, 3))]}"/>`; }); })()
    + '<g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"><path d="M180 190h120c34 0 30-38 6-34"/><path d="M130 214h190c40 0 40 36 10 32"/></g>',
  night_crickets: () => sky('#060b24', '#16265c', '#3b5a92') + stars(95, 3, 240) + glow(350, 86, 110, '#dfe9ff', 0.45) + '<path d="M362 48a42 42 0 1 0 28 62a36 36 0 0 1-28-62z" fill="#f3f6ff"/>' + hills(250, 24, '#122152', 7) + pines(13, 296, 60, 120, '#0c1840', 23) + '<rect y="288" width="480" height="72" fill="#080f2c"/>' + (() => { const r = rand(91); return range(20, () => { const x = r(20, 460); const y = r(210, 340); return glow(x, y, 16, '#e8ff8a', 0.8) + `<circle cx="${x}" cy="${y}" r="2.2" fill="#fbffd0"/>`; }); })(),
  fireplace_warm: () => sky('#2a120a', '#5b2411', '#8a3a18') + glow(240, 250, 230, '#ff9a3c', 0.85) + range(6, (r) => range(8, (i) => `<rect x="${i * 66 - (r % 2) * 33}" y="${r * 26 - 6}" width="62" height="22" rx="3" fill="#7a3018" opacity=".55"/>`)) + '<path d="M70 360V200a170 120 0 0 1 340 0v160z" fill="#1b0a05"/>' + glow(240, 290, 150, '#ffb14e', 0.9)
    + '<path d="M240 126c14 46 74 70 66 138c-4 40-34 62-66 62s-64-22-66-62c-2-42 32-52 34-92c20 14 28 26 32-46z" fill="#ff7a2f"/><path d="M242 188c8 32 44 46 38 88c-4 28-20 44-40 44s-40-16-40-44c0-28 22-34 24-58c10 10 14 14 18-30z" fill="#ffb53f"/><path d="M240 244c6 18 20 26 18 48c-2 18-10 26-18 26s-20-8-20-26c0-18 16-26 20-48z" fill="#fff0b8"/>'
    + '<g stroke-linecap="round" stroke-width="24"><path d="M150 336l180-22" stroke="#4d2411"/><path d="M152 314l178 24" stroke="#6b3418"/></g>' + (() => { const r = rand(17); return range(16, () => `<circle cx="${r(150, 330)}" cy="${r(60, 220)}" r="${r(1, 3)}" fill="#ffd98a" opacity="${r(0.4, 1)}"/>`); })(),
  cafe_ambient: () => sky('#2a1810', '#6b3f22', '#b9763d') + (() => { const r = rand(63); return range(15, () => glow(r(0, W), r(10, 190), r(18, 52), '#ffd48a', 0.5)); })() + range(3, (i) => `<path d="M${90 + i * 150} 0v${50 + (i % 2) * 24}" stroke="#1c0f08" stroke-width="4"/><path d="M${58 + i * 150} ${84 + (i % 2) * 24}a32 34 0 0 1 64 0z" fill="#20120a"/>${glow(90 + i * 150, 96 + (i % 2) * 24, 60, '#ffe2a6', 0.75)}`)
    + '<rect y="288" width="480" height="72" fill="#3a1f10"/><rect y="288" width="480" height="7" fill="#7a4a28"/>' + steam(240, 186, '#fff3dc') + '<ellipse cx="240" cy="306" rx="120" ry="16" fill="#e8d3b5"/>' + mug(238, 208, 1.02, '#fff4e2', '#c98b54')
};

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
for (const [id, draw] of Object.entries(COVERS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${draw()}</svg>`;
  const b64 = await page.evaluate(async ([s, w, h]) => {
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }));
    await img.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.82).split(',')[1];
  }, [svg, W, H]);
  fs.writeFileSync(path.join(OUT, `${id}.webp`), Buffer.from(b64, 'base64'));
}
await browser.close();
