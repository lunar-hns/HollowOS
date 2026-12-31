/**
 * Figura do prato: ilustração própria em SVG (vista de cima; copos, canecas e lanches de lado),
 * montada com a louça certa e os 1 a 3 alimentos principais. A foto da pessoa tem prioridade.
 * Todo o texto do SVG é constante deste arquivo: nada do que a pessoa digita entra no desenho.
 */
import { state } from '../state.js';
import { safeImageUrl } from '../utils.js';
import { resolveIngredient } from './dietModel.js';
import { resolveCatalogDishPhoto } from './dishPhotos.js';

/* ---------- traços básicos ---------- */
const n1 = (v) => Math.round(v * 10) / 10;
const C = (x, y, r, f, o = '') => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${f}" ${o}/>`;
const E = (x, y, rx, ry, f, rot = 0, o = '') => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${rx}" ry="${ry}" fill="${f}"${rot ? ` transform="rotate(${n1(rot)} ${n1(x)} ${n1(y)})"` : ''} ${o}/>`;
const R = (x, y, w, h, r, f, rot = 0, o = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${w}" height="${h}" rx="${r}" fill="${f}"${rot ? ` transform="rotate(${n1(rot)} ${n1(x + w / 2)} ${n1(y + h / 2)})"` : ''} ${o}/>`;
const P = (d, f, o = '') => `<path d="${d}" fill="${f}" ${o}/>`;
const L = (d, s, w = 1, o = '') => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${o}/>`;
const G = (x, y, s, body, rot = 0) => `<g transform="translate(${n1(x)} ${n1(y)})${rot ? ` rotate(${n1(rot)})` : ''}${s === 1 ? '' : ` scale(${s})`}">${body}</g>`;
/** Forma com sombra suave por baixo. */
const S = (d, f) => P(d, '#000', 'opacity=".2" transform="translate(.5 1.5)"') + P(d, f);
const SC = (x, y, r, f) => C(x + 0.3, y + 0.9, r, '#000', 'opacity=".18"') + C(x, y, r, f);
/** Contorno orgânico fechado. */
const blob = (rx, ry = rx, k = 1, wob = 0.07, n = 9) => {
  const q = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2; const m = 1 + wob * Math.sin(i * 2.7 + k * 1.9) + wob * 0.6 * Math.cos(i * 4.1 + k);
    return [Math.cos(a) * rx * m, Math.sin(a) * ry * m];
  });
  const mid = (a, b) => `${n1((a[0] + b[0]) / 2)} ${n1((a[1] + b[1]) / 2)}`;
  return `M${mid(q[n - 1], q[0])}${q.map((pt, i) => `Q${n1(pt[0])} ${n1(pt[1])} ${mid(pt, q[(i + 1) % n])}`).join('')}Z`;
};
/** n pontos bem espalhados num disco. */
const spread = (n, r, turn = 0) => Array.from({ length: n }, (_, i) => {
  const d = r * Math.sqrt((i + 0.5) / n); const a = i * 2.4 + turn; return [Math.cos(a) * d, Math.sin(a) * d, i];
});
const many = (n, r, fn, turn) => spread(n, r, turn).map(([x, y, i]) => fn(x, y, i)).join('');
const pick = (list, i) => list[i % list.length];

/* ---------- alimentos: centro em 0,0 e raio ~11 ---------- */
const grain = (base, dark, light) => S(blob(11.5, 10.5, 2), base) + many(17, 9.3, (x, y, i) => E(x, y, 1.5, 0.65, i % 3 ? dark : light, i * 67));
const legume = (pool, bean, shine) => S(blob(11.3, 10.3, 5), pool) + many(12, 8.6, (x, y, i) => E(x, y, 2.3, 1.6, bean, i * 53) + E(x - 0.4, y - 0.5, 0.9, 0.4, shine, i * 53));
const balls = (n, r, list, shine, area = 8.6) => many(n, area, (x, y, i) => SC(x, y, r, pick(list, i)) + C(x - r * 0.3, y - r * 0.35, r * 0.28, shine));
const cubes = (list, top, n = 6) => many(n, 7.8, (x, y, i) => R(x - 3, y - 2, 6.2, 6.2, 1.3, '#000', i * 37, 'opacity=".16"') + R(x - 3.1, y - 3.1, 6.2, 6.2, 1.3, pick(list, i), i * 37) + R(x - 2.1, y - 2.2, 4.2, 1.4, 0.7, top, i * 37, 'opacity=".6"'));
const mash = (base, dark, light) => S(blob(11.5, 10.5, 3), base) + L('M-7 2C-7-6 5-8 7-1 8 6-3 8-3 2-3-2 3-2 2.6 1', dark, 1.5) + L('M-6 .4C-5-5.5 3-6.8 5.6-2.4', light, 1.1);
const slice = (x, y, r, rim, flesh, core) => SC(x, y, r, rim) + C(x, y, r * 0.84, flesh) + core(x, y, r);
const trio = (fn) => fn(-4.4, -3.6, 0) + fn(4.8, -2.4, 1) + fn(-0.4, 5, 2);
const citrus = (rim, pith, flesh) => (x, y, r = 6) => slice(x, y, r, rim, pith, () => Array.from({ length: 8 }, (_, i) => E(x + Math.cos(i * 0.785) * r * 0.47, y + Math.sin(i * 0.785) * r * 0.47, n1(r * 0.29), n1(r * 0.15), flesh, i * 45)).join(''));
const leafShape = 'M0-7C4-6 5.6-1 4 3 3 6 1 7.4 0 8-1 7.4-3 6-4 3-5.6-1-4-6 0-7Z';
const oneLeaf = (x, y, rot, f, vein, s = 1) => G(x, y, s, S(leafShape, f) + L('M0-4.5V7M0-1 2.2-3M0 2-2.3 0', vein, 0.7), rot);
const nest = (a, b, hi) => S(blob(11.6, 10.8, 4, 0.05), a)
  + [0, 40, 80, 120, 160].map((r, i) => `<ellipse rx="${9.8 - i * 0.7}" ry="${6.6 - i * 0.9}" fill="none" stroke="${i % 2 ? hi : b}" stroke-width="1.15" transform="rotate(${r})"/>`).join('');
const floret = (x, y, s) => G(x, y, s, P('M-1.3 1H1.3L1.8 6.5H-1.8Z', '#a9c878') + S('M-5 1C-7-1-5-4-3-4-2.5-6.5 2.5-6.5 3-4 5.5-4 6.5-.5 5 1 4 3.5 1.5 2.5 0 3-2 3.5-4 3-5 1Z', '#4c9a4a') + C(-2.4, -1.6, 1.7, '#66b45c') + C(1.4, -2.9, 1.7, '#66b45c') + C(2.7, 0, 1.2, '#5aa852'));
const breast = (f, mark, hi) => S('M-10.5 1C-11-6-4-9.5 2-8.5 8-7.5 12-3 11 2 10 6.5 4 6 0 7.5-5 9.5-10 7-10.5 1Z', f) + L('M-8-3C-5-7 0-7.6 3-7', hi, 1.2) + L('M-6.5 5-1-6M-1.5 6 4-6.5M3.5 5 8-4.5', mark, 1.5, 'opacity=".75"');
const crumbs = (list, n = 20) => S(blob(11, 10, 6), list[0]) + many(n, 9.4, (x, y, i) => C(x, y, 1.5 + (i % 3) * 0.35, pick(list.slice(1), i)));
const coins = (rim, flesh, core, dot = 1.6) => trio((x, y, i) => slice(x, y, 5.4 - i * 0.3, rim, flesh, () => C(x, y, dot, core)));
const mint = (x, y, s = 1) => G(x, y, s, oneLeaf(-2.6, 0, -58, '#4fa65a', '#8fd08c', 0.55) + oneLeaf(2.6, 0, 58, '#5cb565', '#9bd996', 0.55) + oneLeaf(0, -2.4, 4, '#68c070', '#a8e0a2', 0.5));

const FOOD = {
  rice: grain('#f3ead6', '#dccdab', '#fffaf0'), brownrice: grain('#d9b98c', '#b98f5c', '#edd6b0'), quinoa: S(blob(11.5, 10.5, 2), '#e6cf9f') + many(26, 9.8, (x, y, i) => C(x, y, 0.95, pick(['#c9a765', '#f6e7c4', '#b5563f'], i))),
  farofa: crumbs(['#e0b161', '#f0cb82', '#c98f3d', '#eebf6e']), couscous: crumbs(['#efc24a', '#f9d873', '#e2ab2c', '#f6cd5c'], 24),
  beans: legume('#6e3b28', '#9a573a', '#c98a68'), blackbeans: legume('#3b2a30', '#5d454d', '#94777f'), lentil: S(blob(11.3, 10.3, 5), '#8a5a2c') + many(20, 9.2, (x, y, i) => E(x, y, 1.7, 1.4, pick(['#b98243', '#a87038', '#c99455'], i), i * 40)),
  chickpea: balls(11, 2.7, ['#e8c47a', '#dfb565'], '#f9e6b8'), pea: balls(13, 2.4, ['#7fb94c', '#92c95c'], '#c9e8a0'), corn: balls(15, 2.1, ['#f6c63c', '#fbd65f'], '#fff0b0'),
  poultry: breast('#e3a75c', '#a4642a', '#f6cd8e'), pork: breast('#d99a78', '#97563c', '#f0c0a2'),
  drumstick: S('M3 3 9.5 8.5C11.5 7.5 13 9.5 11.5 11 12 13 9 13.5 8.5 11.5L1.5 6Z', '#f5ead4') + S('M-9-6C-5-11 4-9 6-3 7.5 2 5 6 1.5 7-5 8.5-12-1-9-6Z', '#cf8238') + L('M-7-4.5C-4.5-8 0-7.5 2-5', '#f0b56e', 1.8) + C(-3, 0.5, 0.8, '#a5601f') + C(1, 2.6, 0.8, '#a5601f'),
  shredded: S(blob(10.8, 9.6, 7), '#d9a469') + many(13, 8.4, (x, y, i) => L(`M${n1(x - 2.4)} ${n1(y)}q2.4-1.8 4.8 .3`, pick(['#f3d3a0', '#c1864a', '#eabf83'], i), 1.5)),
  meat: S('M-10.5-2C-10-8-3-9.5 2-8.5 8-8 12-3 10.5 2 9 7.5 3 7 -1 8.5-7 9.5-11 4-10.5-2Z', '#e9c7a4') + P('M-9-1.5C-8.5-6.5-3-8 2-7 7-6.5 10.2-2.5 9 1.5 7.5 6 3 5.5-1 7-6 7.8-9.4 3.5-9-1.5Z', '#93472f') + L('M-6 3.5-1.5-5M-1 5 4-5.5M4 4 7.5-3.5', '#642a1b', 1.4) + L('M-7-2C-5.5-5 -2-6 1-5.8', '#bd6d4e', 1),
  mince: crumbs(['#7a402b', '#99573c', '#6a3322', '#b27150']), beefcubes: cubes(['#8d4a32', '#7c3e29'], '#bf7a58', 5),
  skewer: L('M-12 9 12-9', '#cfa56b', 1.3) + [-8, -3, 2, 7].map((t, i) => G(t, -t * 0.75, 1, R(-2.7, -2.9, 5.4, 6.8, 1.5, '#000', 0, 'opacity=".18"') + R(-2.7, -3.6, 5.4, 7, 1.5, pick(['#8d4a32', '#e0523c', '#8d4a32', '#6cab4b'], i)) + R(-1.7, -2.7, 3.2, 1.2, 0.6, '#fff', 0, 'opacity=".25"'), -37)).join(''),
  bacon: [-4.6, 0.4, 5.4].map((y, i) => G(0, y, 1, S('M-10-2Q-6.5-4.5-3-2T4-2 10-2.5L10 1.8Q7 .5 4 2T-3 2-10 2Z', pick(['#b5432f', '#c04d36'], i)) + L('M-9.5 0Q-6.5-2-3 0T4 0 9.5-.3', '#f3cfae', 1.3), i * 5 - 5)).join(''),
  ham: trio((x, y, i) => S(`M${x - 6} ${y}C${x - 6} ${y - 7} ${x + 6} ${y - 7} ${x + 6} ${y}C${x + 5} ${y + 5} ${x - 5} ${y + 5} ${x - 6} ${y}Z`, pick(['#ef9f9a', '#e98d8a', '#f3aca6'], i)) + L(`M${x - 4} ${n1(y - 1)}q4-4.5 8 0`, '#fbd3cd', 1)),
  salmon: S('M-11 2C-11-4-5-8 2-7.5 8-7 12-3 11 1.5 10 6-6 9-11 2Z', '#f0845a') + L('M-7.5 2.5Q-4.5-1-6-5M-3 4.2Q0-1-1.5-6.5M2 4.2Q5-1 3.3-6.5M6.5 3Q9-.5 7.6-4.6', '#fbc0a0', 1.3),
  fish: S('M-11 2C-11-4-5-8 2-7.5 8-7 12-3 11 1.5 10 6-6 9-11 2Z', '#f0d3a2') + P('M-9 1.5C-8.5-3-4-6 2-5.8 7-5.5 9.8-2.5 9 .8 7.5 4-5 6.6-9 1.5Z', '#fbeed6') + L('M-4.5 3Q-2-.5-3.5-4M.5 3.3Q3-.5 1.5-4.8M5 2.3Q7-.5 5.8-3.6', '#dfb67c', 1.1),
  tuna: crumbs(['#c99a80', '#e6c3ab', '#d5a88e', '#f0d8c5'], 15),
  shrimp: trio((x, y, i) => G(x, y, 0.82, L('M-4 4.5C-7-1-2-7 3-4.5 6-3 6 1 3.5 2.5', '#000', 4.4, 'opacity=".16" transform="translate(.4 1.3)"') + L('M-4 4.5C-7-1-2-7 3-4.5 6-3 6 1 3.5 2.5', '#f58d6c', 4.2) + L('M-6-.5-2.8-.2M-3.6-5-2-2.3M1.8-6.3 1.5-3.2M6.5-2.5 3.7-1.5', '#fcd0bb', 1) + P('M-5 3.5-7.5 7-3.5 6.5-2 8Z', '#e4623f'), i * 115)),
  egg: S(blob(11, 10, 8, 0.1), '#fffdf6') + C(0.4, 0.5, 4.9, '#f2a51d') + C(0, 0, 4.6, '#fbbd34') + E(-1.5, -1.6, 1.5, 0.9, '#ffe49a', -35),
  boiledegg: [[-4.6, -2.4, -25], [4.6, 2.6, 20]].map(([x, y, r]) => G(x, y, 1, S('M0-7C4-7 5.8-1.5 5.5 1.5 5 5.5-5 5.5-5.5 1.5-5.8-1.5-4-7 0-7Z', '#fffdf6') + C(0, 0.8, 3, '#fbb933') + C(-0.8, 0, 0.8, '#ffe08a'), r)).join(''),
  scramble: S(blob(11, 9.8, 9, 0.1), '#f3b93a') + many(9, 8, (x, y, i) => P(blob(3.2, 2.5, i), pick(['#fdd766', '#f9c94c', '#ffe48d'], i), `transform="translate(${n1(x)} ${n1(y)})"`)),
  whites: S(blob(11, 9.8, 9, 0.1), '#eadfc6') + many(9, 8, (x, y, i) => P(blob(3.2, 2.5, i), pick(['#fffdf5', '#f8f0dd'], i), `transform="translate(${n1(x)} ${n1(y)})"`)),
  freshcheese: [-4.8, 0.2, 5.2].map((y, i) => R(-7.6 + i, y - 2, 14, 5.4, 1.6, '#000', -12, 'opacity=".15"') + R(-7.6 + i, y - 3.2, 14, 5.4, 1.6, pick(['#fffaea', '#fbf1d8'], i), -12) + R(-5.6 + i, y - 2.2, 7, 1, 0.5, '#fff', -12)).join(''),
  cheese: S('M-10 5-3-8C4-8.5 9-4 10.5 3L9 7.5-9 8Z', '#eeb038') + P('M-10 5-3-8C4-8.5 9-4 10.5 3Z', '#fbd05c') + E(-2.5, 0, 2, 1.5, '#e9ae38') + E(4, -1.6, 1.6, 1.2, '#e9ae38') + E(0.8, -5, 1.1, 0.8, '#e9ae38'),
  cream: mash('#fbf3e2', '#e4d6ba', '#ffffff'), butter: S('M-8-4 5-6 8 3-5 6Z', '#fbdc74') + P('M-8-4 5-6 5.7-3.6-7.2-1.6Z', '#fff0ae'),
  tofu: cubes(['#fbeccb', '#f2d9a4'], '#ffffff'), leaf: oneLeaf(-5, -1, -48, '#4f9f4c', '#8acb7a', 1.15) + oneLeaf(5, -2, 44, '#6fb955', '#b0df92', 1.15) + oneLeaf(0.5, 4, 170, '#5caa4f', '#9ad586', 1.05) + oneLeaf(0, -3, 5, '#86c964', '#c4eaa4', 0.95),
  tomato: trio((x, y, i) => slice(x, y, 5.7 - i * 0.2, '#d83a2b', '#f0634d', () => [0, 120, 240].map((a) => G(x, y, 1, E(0, -2.6, 1.7, 1.2, '#fba08a') + C(0, -2.6, 0.45, '#ffe3b0'), a + i * 30)).join(''))),
  onion: trio((x, y) => C(x, y, 4.6, 'none', 'stroke="#c78bc0" stroke-width="1.9"') + C(x, y, 2.4, 'none', 'stroke="#ecd3ea" stroke-width="1.5"')),
  carrot: trio((x, y, i) => slice(x, y, 5 - i * 0.3, '#e8772a', '#f8953f', () => C(x, y, 1.9, '#fbb368'))) + G(8.6, 6.4, 0.5, slice(0, 0, 5, '#e8772a', '#f8953f', () => '')),
  sticks: [-6, -2, 2, 6].map((x, i) => R(x - 1.5, -9 + (i % 2) * 2, 3.4, 18, 1.6, '#000', 14, 'opacity=".16"') + R(x - 1.7, -10 + (i % 2) * 2, 3.4, 18, 1.6, pick(['#f28a34', '#f89f4c'], i), 14)).join(''),
  beet: coins('#8e2350', '#b23568', '#d56792', 2), pumpkin: mash('#f0913a', '#d5711f', '#fbbb74'), pumpkincubes: cubes(['#f2953d', '#e8822b'], '#ffd19a'),
  broccoli: floret(-4.8, -2, 0.95) + floret(5, -3, 0.9) + floret(0.3, 4, 1), greenbeans: [-5, -1.6, 1.8, 5.2].map((y, i) => L(`M-9 ${y + 1.2}Q0 ${y - 2 + (i % 2) * 5} 9 ${y}`, pick(['#5aa24a', '#78bd5a'], i), 2.4)).join(''),
  cucumber: coins('#3f8c46', '#d5ecb4', '#b2d98a', 2.2), zucchini: nest('#a9cf72', '#5f9f45', '#dcefb2'),
  pepper: L('M-8-5Q-2-9 3-5', '#df3f31', 3) + L('M-7 4Q-3-3 5 1', '#f3b32b', 3) + L('M-3 8Q4 9 8 2', '#58a64a', 3) + L('M2-3Q8-6 9-1', '#df3f31', 2.6),
  mushroom: trio((x, y, i) => G(x, y, 0.92, S('M-6.5 .5C-6.5-7.5 6.5-7.5 6.5 .5 6.5 2.2 3 2 2 1.8L2.3 6H-2.3L-2 1.8C-3 2-6.5 2.2-6.5 .5Z', '#c79b72') + P('M-5 0C-4.5-5 4.5-5 5 0 4 1.3 1.5 .8 1.2 .8L1.4 5H-1.4L-1.2 .8C-1.5 .8-4 1.3-5 0Z', '#f3dfc3'), i * 40 - 35)),
  olive: trio((x, y) => SC(x, y, 4, '#7f8f3a') + C(x, y, 1.4, '#d0452f')), garlic: trio((x, y, i) => G(x, y, 0.8, S('M0-6C5-3 5 5 0 5.5-5 5-5-3 0-6Z', '#f7efdf') + L('M0-4Q-2 0 0 4', '#dccbb0', 0.9), i * 60)),
  herb: oneLeaf(-4, 1, -55, '#3f9a4f', '#7cc985', 0.95) + oneLeaf(4, 1, 55, '#4fae5c', '#93d897', 0.95) + oneLeaf(0, -2.5, 0, '#62bd68', '#a8e2a4', 0.95), ginger: S(blob(9, 6, 3, 0.16), '#dcb47c') + L('M-4-2Q-3 1-4 3M2-3Q3 0 2 3', '#b98a50', 0.9),
  potato: [[-5, -3, -30], [4.5, -4.5, 25], [-2.5, 4.5, 10], [6, 3.5, -40]].map(([x, y, r], i) => G(x, y, 1, S('M-6 2C-5-4 5-4 6 2 3 4-3 4-6 2Z', '#c98a34') + P('M-5 1.2C-4-3 4-3 5 1.2 2.5 2.4-2.5 2.4-5 1.2Z', pick(['#f8d377', '#f3c65f'], i)), r)).join(''),
  sweetpotato: trio((x, y, i) => slice(x, y, 5.6 - i * 0.2, '#9c4a5b', '#f0a04b', () => L(`M${n1(x - 2.4)} ${n1(y - 1)}q2.4-1.8 4.6 .2`, '#fbc784', 1.1))), cassava: mash('#f4dc9a', '#d9b765', '#fff3c9'),
  pasta: nest('#f1c865', '#d9a53c', '#fbe09a'), wholepasta: nest('#c99459', '#a26f37', '#e3ba86'),
  penne: many(9, 8.4, (x, y, i) => G(x, y, 1, R(-4.4, -1, 8.8, 3.6, 1.2, '#000', 0, 'opacity=".16"') + P('M-4.8-1.8 3.4-1.8 4.8 1.8-3.4 1.8Z', pick(['#f5cf72', '#eec05a'], i)) + L('M-3-.5H3', '#fbe6ab', 0.8), i * 71)),
  sauce: S(blob(8.8, 7.8, 5, 0.12), '#cf3d28') + many(6, 5.5, (x, y) => C(x, y, 1.3, '#ea6147')) + mint(0, 0, 0.8), ragu: S(blob(8.8, 7.8, 5, 0.12), '#a53a24') + many(11, 6.6, (x, y, i) => C(x, y, 1.4, pick(['#7d3a24', '#c9583c', '#8f4730'], i))) + mint(0, -0.5, 0.7),
  toast: S('M-9 9.5V-2C-12-4-10.5-9.5-6-9.5H6C10.5-9.5 12-4 9 -2V9.5Q9 10.5 8 10.5H-8Q-9 10.5-9 9.5Z', '#b9773a') + P('M-7.3 8.8V-2.8C-9.5-4-8.5-7.9-5.5-7.9H5.5C8.5-7.9 9.5-4 7.3-2.8V8.8Z', '#f0cd93') + many(7, 5.6, (x, y) => C(x, y, 0.6, '#d3a261')),
  baguette: G(0, 0, 1, S('M-12 0C-12-6-6-6.5 0-6.5S12-6 12 0 6 6 0 6-12 6-12 0Z', '#cf8c42') + P('M-10.5-1.5C-9.5-4.7-5-5 0-5S9.5-4.7 10.5-1.5C6-3-6-3-10.5-1.5Z', '#e6ad66') + L('M-6.5-3.2-4 2.5M-1.5-3.5 1 2.8M3.5-3.5 6 2.3', '#f8dfae', 1.7), -20),
  flatbread: SC(0, 0, 11, '#e2bd83') + C(0, 0, 9.8, '#f3daa9') + many(7, 7.5, (x, y, i) => E(x, y, 1.5, 1, '#cf9c58', i * 50)),
  chips: [[-5, -3, 10], [4.5, -4, 70], [0, 5, 130]].map(([x, y, r], i) => G(x, y, 1, S('M0-6.5Q1-7 1.5-6L6.5 3.5Q7 5 5.5 5H-5.5Q-7 5-6.5 3.5Z', pick(['#eeb544', '#f6c65c'], i)) + C(-1.5, 1.5, 0.7, '#c98a26') + C(2, 2.6, 0.6, '#c98a26') + C(0.5, -2, 0.6, '#c98a26'), r)).join(''),
  popcorn: many(10, 8, (x, y, i) => SC(x, y, 3.6, '#fdf3d4') + C(x - 1.5, y - 1.3, 1.9, '#fffdf2') + C(x + 1.6, y + 0.9, 1.5, pick(['#f8d470', '#f1e0ae'], i))),
  banana: trio((x, y, i) => slice(x, y, 5.6 - i * 0.2, '#efcd66', '#fdf0bd', () => [0, 120, 240].map((a) => G(x, y, 1, E(0, -1.4, 0.55, 1.1, '#c9a24f'), a + i * 25)).join(''))),
  bananas: L('M-9.5-4C-6 6 4 8 10 1', '#000', 6, 'opacity=".16" transform="translate(.5 1.5)"') + L('M-9.5-4C-6 6 4 8 10 1', '#f6cd4b', 6) + L('M-8.5-4C-5.5 3.5 3 5.5 8.5 .5', '#fde694', 1.5) + C(-9.9, -5.6, 1.4, '#8a6a34') + C(11, -0.4, 1.4, '#8a6a34'),
  apple: S('M0-5C4-9 11-6 10.5 1 10 7 5 11 0 9.5-5 11-10 7-10.5 1-11-6-4-9 0-5Z', '#db3e36') + E(-5.4, -2, 1.7, 3, '#f58f80', 25) + L('M0-5Q0-8.5 2-10', '#7b5232', 1.4) + E(4.6, -9, 3, 1.4, '#6db553', -20),
  strawberry: trio((x, y, i) => G(x, y, 0.86, S('M0 7C-4 5-7 0-5.5-3.5-3.5-6 3.5-6 5.5-3.5 7 0 4 5 0 7Z', '#e23b44') + P('M-4.5-4.5Q0-2 4.5-4.5 2-7 0-6-2-7-4.5-4.5Z', '#5dae4d') + [[-2.4, -0.6], [2.2, -0.8], [0, 2.4]].map(([a, b]) => E(a, b, 0.5, 0.8, '#ffd98c')).join(''), i * 25 - 25)),
  berries: balls(9, 3.1, ['#4d5aa8', '#d6365a', '#5d6bbd', '#a92d62'], '#ffffff88'), grapes: balls(10, 3, ['#7c4a9c', '#8d5bb0'], '#cfaee4'),
  melon: cubes(['#f59256', '#ee7f42'], '#ffc9a2'), mango: cubes(['#fcb737', '#f6a522'], '#ffe19a'), watermelon: S('M-10.5-4H10.5C10 5 4 9 0 9S-10 5-10.5-4Z', '#3f9b52') + P('M-9-4H9C8.5 3.5 3.5 7 0 7S-8.5 3.5-9-4Z', '#f05a5e') + [[-4, -1], [0, 1.5], [4, -1]].map(([x, y]) => E(x, y, 0.7, 1.1, '#46262b')).join(''),
  pineapple: SC(0, 0, 10, '#eaa924') + C(0, 0, 8.6, '#fcd551') + Array.from({ length: 10 }, (_, i) => G(0, 0, 1, L('M0-4.5V-7.5', '#eab02f', 1.2), i * 36)).join('') + C(0, 0, 2.9, '#e0a127'),
  orange: trio((x, y, i) => citrus('#ee8a1d', '#fde2ae', '#f9a732')(x, y, 6 - i * 0.2)), lemon: trio((x, y, i) => citrus('#6faf3b', '#eef6cd', '#b3d765')(x, y, 5.9 - i * 0.2)),
  avocado: G(0, 0, 1, S('M0-11C4-11 5-6 7.5-1.5 11 5 6 11 0 11S-11 5-7.5-1.5C-5-6-4-11 0-11Z', '#4a7a38') + P('M0-9.3C3-9.3 3.7-5 6-1 9 4.5 5 9.4 0 9.4S-9 4.5-6-1C-3.7-5-3-9.3 0-9.3Z', '#cfe08a') + C(0, 3.4, 4, '#8a5a36') + C(-1.2, 2.2, 1.2, '#b98658'), 28),
  guacamole: mash('#a5c55a', '#7fa33c', '#d3e694'), hummus: mash('#e6c88f', '#c9a362', '#f9e8c2') + E(0.5, 1, 3, 1.4, '#d98a2e'),
  coconut: SC(0, 0, 10, '#7a5238') + C(0, 0, 8.4, '#fffdf7') + C(0, 0.8, 5.6, '#ece5d8'), peanutbutter: mash('#c98a48', '#a56a2c', '#e8b984'),
  nuts: many(8, 8.2, (x, y, i) => G(x, y, 1, i % 3 === 1 ? S('M-3.5 1C-3.5-4 3-4 3.5 0 3.5 3 1 2 0 1-1 3-3.5 3-3.5 1Z', '#ecca8e') : S('M0-4.5C3.5-2 3.5 3 0 4 -3.5 3-3.5-2 0-4.5Z', i % 3 ? '#8d5530' : '#b87741') + L('M0-2.8V2.6', '#e4b27c', 0.7), i * 55)),
  granola: crumbs(['#c58b45', '#e2b068', '#a5682c', '#f0cf96', '#7a4a28'], 22), oats: S(blob(11.3, 10.3, 2), '#e8d2a6') + many(16, 9, (x, y, i) => E(x, y, 1.9, 1.3, pick(['#f8ebcd', '#d3b47d'], i), i * 48)),
  honey: S(blob(9.5, 7.5, 3, 0.14), '#e39a1f') + P(blob(7.4, 5.4, 3, 0.14), '#f8bb3c') + L('M-5-1.5Q-3-4.5 1-4', '#ffe9a8', 1.3) + SC(7.5, 7.5, 1.5, '#f0aa2c'),
  chocolate: G(0, 0, 1, S('M-9-7H9V7H-9Z', '#4f2c20') + [-6, 0, 6].flatMap((x) => [-3.5, 3.5].map((y) => R(x - 2.6, y - 3, 5.2, 6, 0.9, '#6b3f2d') + L(`M${x - 1.8} ${y - 2.2}h3.6`, '#93614a', 0.8))).join(''), -16),
  shavings: many(9, 7, (x, y, i) => R(x - 2.4, y - 0.8, 4.8, 1.7, 0.7, pick(['#4a2a1e', '#6b3f2d'], i), i * 63)), cinnamon: many(14, 9, (x, y, i) => C(x, y, 0.7, pick(['#a5602c', '#c17c42'], i))),
  coffee: SC(0, 0, 10, '#f5eee2') + C(0, 0, 8, '#6b4029') + E(-1, -1, 4.5, 3.4, '#a87349', -20), tea: SC(0, 0, 10, '#f5eee2') + C(0, 0, 8, '#c4702c') + E(-2, -2.4, 3, 1.5, '#e69a55', -30),
  milk: SC(0, 0, 10, '#e4eaf0') + C(0, 0, 8.2, '#ffffff'), wine: SC(0, 0, 10, '#ece6e8') + C(0, 0, 8, '#8c2441') + E(-2, -2.4, 3, 1.5, '#b94a68', -30), powder: S(blob(10, 9, 3), '#e9d5b5') + many(12, 8, (x, y) => C(x, y, 0.8, '#cbb086')),
  squid: trio((x, y) => C(x, y, 5, 'none', 'stroke="#f7ede2" stroke-width="2.4"') + C(x, y, 5.2, 'none', 'stroke="#dfa59a" stroke-width=".7"')),
  crab: trio((x, y, i) => G(x, y, 0.9, S('M-5 2C-6-4 4-6 6 0 6 4 0 5-5 2Z', pick(['#e85a3c', '#f27855'], i)) + L('M-3-1q3-2 6 0', '#ffd8c4', 1.2), i * 55)),
  sashimi: [-4.5, 0.5, 5.5].map((y, i) => G(0, y, 1, S('M-9-2C-6-4 6-4 9-1.5 9 2 5 3.5-6 3.5-9 1Z', pick(['#d93f46', '#e55258', '#cf353d'], i)) + L('M-6-1Q0-2 6-.5', '#f79a9d', 0.9), i * 6 - 6)).join(''),
  shell: S('M-9 3C-10-6 10-6 9 3 6 7-6 7-9 3Z', '#d8cfc0') + P('M-7 2C-7-4 7-4 7 2 4 5-4 5-7 2Z', '#f6e7cf') + C(0, 1.5, 3, '#f2c094'),
  azuki: legume('#4a2029', '#753340', '#b56e7a'),
  aburaage: trio((x, y, i) => G(x, y, 0.9, S('M-6-4H6V4H-6Z', pick(['#d89a48', '#e5ac5b'], i)) + L('M-4-2H4M-4 1H3', '#f7d69a', 0.9), i * 25 - 15)),
  udon: nest('#faf4e4', '#dfd3b8', '#ffffff'),
  radish: coins('#d8dfc8', '#fbfaf4', '#eef1e4', 2.4),
  scallion: trio((x, y) => C(x, y, 4.2, 'none', 'stroke="#58a64c" stroke-width="1.9"') + C(x, y, 2.2, 'none', 'stroke="#dff2cc" stroke-width="1.4"')),
  bamboo: trio((x, y, i) => G(x, y, 0.9, S('M-6 3-1-6 6 3Z', pick(['#ebd59c', '#dfbe78'], i)) + L('M-3 1 1-3M0 2 3-1', '#c79f56', 0.8), i * 40 - 20)),
  nori: G(0, 0, 1, S('M-8-7H8V7H-8Z', '#263a2c') + L('M-6-4H6M-6 0H6M-6 4H6', '#354f3d', 0.8), -14),
  peach: trio((x, y, i) => slice(x, y, 5.5 - i * 0.2, '#e86f58', '#fcc894', () => C(x, y, 1.8, '#b5563c'))),
  plum: balls(5, 3.8, ['#b5344f', '#cf4862'], '#f5a5b2', 6),
  matcha: SC(0, 0, 10, '#f3efe4') + C(0, 0, 8.2, '#6ea342') + E(-2, -2, 3.4, 2, '#99c968', -25),
  miso: mash('#b97332', '#8f521d', '#dfa05e'),
  guava: G(0, 0, 1, S('M-9-5H9V5H-9Z', '#9e2638') + P('M-8-4H8V1H-8Z', '#bf3a4d') + L('M-6-2H6', '#e07a85', 0.9), -12),
  sake: SC(0, 0, 9.5, '#f4f0e8') + C(0, 0, 7.2, '#ecebd8') + C(0, 0, 4.5, 'none', 'stroke="#3b5e8c" stroke-width="1.4"'),
  mint: mint(0, 1, 1.7), plate: ''
};

/* ---------- peças grandes: ocupam a louça toda (raio ~24) ---------- */
const bunTop = P('M-20-3C-20-15-10-19 0-19S20-15 20-3Q20-1 18-1H-18Q-20-1-20-3Z', '#d98f42') + P('M-17-6C-15-14-8-16.5 0-16.5S9-15.5 12-13C2-14-10-13-17-6Z', '#efb46c')
  + [[-8, -11, 20], [-1, -14, -10], [7, -11.5, 15], [1, -8, 0], [13, -7, 30], [-13, -6, -30]].map(([x, y, r]) => E(x, y, 1.5, 0.85, '#fdebc4', r)).join('');
const burger = (patty, char, o = {}) => E(0, 19.5, 20, 3, '#000', 0, 'opacity=".22"') + P('M-19 11H19V13C19 18 16 19 13 19H-13C-16 19-19 18-19 13Z', '#d08a3f') + P('M-19 11H19V12.5H-19Z', '#f3cd8f')
  + R(-19.5, 5, 39, 7, 3.5, patty) + L('M-14 9.5H-9M-3 9.5H4M10 9.5H14', char, 1.2)
  + (o.cheese ? P('M-19 4H19L13 6 9 10 4 6H-6L-10 8.5-14 6Z', '#fbc53f') : '') + (o.bacon ? L('M-18 3.5Q-14 .5-10 3.5T-2 3.5 6 3.5 14 3.5 18 3', '#b5402e', 2.6) + L('M-17 3.2Q-14 .8-10 3.2T-2 3.2 6 3.2 14 3.2', '#f0b795', 0.8) : R(-18, 1.5, 36, 3, 1.5, '#e04a38'))
  + P('M-21-.5C-19-3 19-3 21-.5 21 2 18 2.5 16 1 13 4 10 3.5 8 1.2 5 4 2 3.5 0 1.2-3 4-6 3.5-8 1.2-11 4-14 3.5-16 1-18 2.5-21 2-21-.5Z', '#74bb4e') + bunTop;
/** Sanduíche em dois triângulos de pão de forma, com o recheio aparecendo no corte. */
const halfSand = (crumb, layers) => S('M-13 8.5V-6L12-14Q15-14.5 15-11.5V8.5Z', '#c07f3e') + P('M-11.5-5.2 12-12.7Q13.5-13 13.5-11.3V-8.5L-11.5-1Z', crumb)
  + layers.map(([f, w], i) => L(`M-12 ${n1(1 + i * 2.6)} 14.3 ${n1(-6.5 + i * 3.9)}`, f, w)).join('') + P('M-13 6.5H15V10.5Q15 12.5 13 12.5H-11Q-13 12.5-13 10.5Z', '#c07f3e') + P('M-11.5 6.5H13.5V9.5H-11.5Z', crumb);
const sandwich = (crumb, layers) => G(-7, -5, 0.98, halfSand(crumb, layers), -8) + G(7, 9, 0.98, halfSand(crumb, layers), 6);
const folded = (f, edge, hi, spots, fill) => E(0, 11, 21, 4, '#000', 0, 'opacity=".2"') + P('M-22 7C-22-11-10-18 1-17 13-16 22-7 22 7Z', edge) + fill + P('M-22 9C-23-6-11-13 0-12.5 12-12 22-5 22 9Q22 11.5 19 11.5H-19Q-22 11.5-22 9Z', f)
  + L('M-18 3C-15-5-7-9 1-8.8', hi, 1.8) + [[-9, 1], [2, 5], [9, -2], [14, 6], [-13, 8], [0, -3]].map(([x, y]) => E(x, y, 2, 1.2, spots)).join('');
const poke = (list) => many(11, 18, (x, y, i) => i % 2 ? '' : C(x * 0.9, -13.5 - Math.abs(x % 3) + Math.abs(x) * 0.2, 3.4, pick(list, i / 2)));
const mug = (inside, top) => E(0, 20, 16, 3, '#000', 0, 'opacity=".22"') + L('M14-5C23-6 23 9 13 9', '#e9e3d8', 4) + P('M-16-10H15V11Q15 20 6 20H-7Q-16 20-16 11Z', '#f3eee4') + P('M8-10H15V11Q15 20 6 20H2Q8 18 8 10Z', '#dcd4c5') + E(-0.5, -10, 15.5, 4.6, '#fffdf8') + E(-0.5, -9.6, 13.5, 3.5, inside) + top;
const BIG = {
  burger: burger('#7c3f28', '#5a2a19', { cheese: 1 }), baconburger: burger('#7c3f28', '#5a2a19', { cheese: 1, bacon: 1 }), chickenburger: burger('#dca055', '#aa6a2c'), veggieburger: burger('#a88a45', '#6f8a3a'),
  sandwich: sandwich('#f1d3a0', [['#7dbf57', 2.6], ['#e14d3b', 2], ['#f2d9b4', 2.6]]), toastie: sandwich('#f0c98d', [['#fbc743', 2.6], ['#ef9a97', 3], ['#fbd76d', 2.2]]), tunasandwich: sandwich('#dcb27a', [['#7dbf57', 2.4], ['#e2bda6', 4], ['#7dbf57', 1.4]]), turkeysandwich: sandwich('#dcb27a', [['#7dbf57', 2.4], ['#f3c0ab', 2.8], ['#fdf0cf', 2.6]]),
  tapioca: folded('#fbf5e8', '#e6dcc6', '#ffffff', '#efe3cb', poke(['#fbd257', '#fffbe9', '#f6bf3c'])), crepioca: folded('#f0c87c', '#cf9743', '#fbe2ac', '#d59c48', poke(['#f3d6a8', '#e0ad6a', '#7dbf57'])), cheesecrepe: folded('#f0c87c', '#cf9743', '#fbe2ac', '#d59c48', poke(['#fff3cf', '#fbd05c', '#fff9e6'])),
  omelet: folded('#fbcf52', '#e3a62c', '#fee79b', '#e8ab36', poke(['#5aa64c', '#fff6da', '#74bb5c'])), whiteomelet: folded('#fdeeb4', '#e2cf9c', '#ffffff', '#ecd9a6', poke(['#e4523e', '#74bb5c', '#f5b335'])),
  taco: folded('#f3c763', '#d49a35', '#fde39f', '#dba63f', poke(['#74bb5c', '#e4523e', '#8a4a30'])),
  wrap: [[-7, -6], [7, 8]].map(([x, y]) => G(x, y, 1, S('M-17-7.5H11C16-7.5 16 7.5 11 7.5H-17C-20 7.5-20-7.5-17-7.5Z', '#ecc890') + many(5, 5, (a, b, i) => E(a * 1.8 - 6, b, 1.5, 1, '#cf9a55', i * 40)) + E(11.5, 0, 5, 7.5, '#f8e3bb') + E(11.7, 0, 3.7, 5.8, '#7dbf57') + E(12, -2, 2.4, 2.4, '#f3d6a6') + E(12, 2.6, 2.2, 1.9, '#e4523e'), -28)).join(''),
  pizza: SC(0, 0, 23, '#d4954a') + C(0, 0, 20, '#f7c44e') + many(6, 16, (x, y) => C(x, y, 3.4, '#cf432f') + C(x - 0.8, y - 0.8, 1, '#ea7a5f')) + many(5, 13, (x, y, i) => E(x, y, 1.8, 1, '#4f9f4c', i * 70), 1.4) + L('M-20 0H20M-10-17.3 10 17.3M10-17.3-10 17.3', '#d99a35', 0.8),
  pancakes: [[3, 4, '#c98a42', '#edbb70'], [-1, 0, '#c98a42', '#f3c67e'], [2, -4, '#c98a42', '#f7d08d']].map(([x, y, a, b]) => SC(x, y, 17, a) + C(x, y - 0.4, 15.4, b)).join('') + G(2, -4, 0.95, FOOD.banana) + L('M-9-9C-4-15 8-15 13-8S14 6 9 7', '#c9761d', 1.8, 'opacity=".75"'),
  cake: SC(0, 0, 21, '#b9773a') + C(0, 0, 18.5, '#e8b56c') + many(9, 14, (x, y) => C(x, y, 1.2, '#c98a42')),
  lasagna: S('M-18-10 14-15Q17-15 17.5-12L20 9Q20 12 17 12.5L-13 17Q-16 17-16.5 14L-20-6Q-20-9.5-18-10Z', '#b93a26') + P('M-16.5-8.5 13.5-13Q15.5-13 16 -11L18 7Q18 9.5 16 10L-12.5 14Q-14.5 14-15 12L-18-5.5Q-18-8-16.5-8.5Z', '#f8cf72') + many(8, 12, (x, y, i) => P(blob(3.2, 2.2, i), pick(['#d9512f', '#e7a040', '#fff0bf'], i), `transform="translate(${n1(x)} ${n1(y)})"`)) + mint(1, -1, 1.3),
  gratin: S('M-22-10Q-22-15-17-15H17Q22-15 22-10V10Q22 15 17 15H-17Q-22 15-22 10Z', '#e8e0d2') + R(-19, -12, 38, 24, 4, '#f2c65e') + many(12, 12, (x, y, i) => P(blob(3.8, 2.2, i), pick(['#d9963a', '#fbe08f', '#e8ad48'], i), `transform="translate(${n1(x * 1.35)} ${n1(y * 0.8)})"`)) + mint(0, 0, 1.1),
  mugcake: mug('#c98a48', P('M-14-9.5C-15-18-7-20 0-20S14-18 13-9.5C9-6.5-10-6.5-14-9.5Z', '#c98a48') + P('M-10-14C-7-18 3-18.5 7-16.5 2-16.5-5-16-10-14Z', '#e6b272') + C(-4, -12, 1, '#7a4a28') + C(4, -13, 1, '#7a4a28') + C(8, -10.5, 1, '#7a4a28')),
  mugcoffee: mug('#8a5836', E(-3, -10, 6, 1.5, '#c79468') + L('M-6-17q-2-3 0-5.5M2-17q-2-3 0-5.5', '#b9b2a6', 1.5, 'opacity=".7"')), mugtea: mug('#c4702c', L('M-6-17q-2-3 0-5.5M2-17q-2-3 0-5.5', '#b9b2a6', 1.5, 'opacity=".7"') + L('M-8-8V2', '#cfc6b5', 0.9) + R(-10.5, 2, 5, 6, 0.8, '#7dbf57')),
  skewers: G(-6, -6, 1.45, FOOD.skewer) + G(6, 7, 1.45, FOOD.skewer),
  bruschetta: [[-8, -7], [8, 9]].map(([x, y]) => G(x, y, 1.25, FOOD.baguette.replace('rotate(-20)', 'rotate(-12)') + many(9, 5.6, (a, b, i) => R(a * 1.45 - 1.6, b * 0.6 - 1.8, 3.3, 3.3, 0.8, pick(['#d83a2b', '#f0634d', '#e54b38'], i), i * 40)) + mint(0, 0, 0.75))).join(''),
  mousse: C(0, 0, 20, '#8f5a41') + L('M-14 6C-20-10 0-20 12-10 20 4 8 16-4 13-14 8-8-7 2-6 9-4 7 6 0 5', '#ad775a', 3.4) + many(12, 17, (x, y, i) => R(x - 2.2, y - 0.8, 4.4, 1.6, 0.7, pick(['#4a2a1e', '#5f3828'], i), i * 63)) + mint(0, 0, 1.3),
  sprinkles: L('M-15 4C-17-10-4-18 8-14', '#8a5540', 2.4, 'opacity=".7"') + many(44, 22, (x, y, i) => R(x - 1.7, y - 0.6, 3.4, 1.3, 0.6, pick(['#2f1912', '#9a6349', '#3d221a', '#b98363'], i), i * 63)),
  board: S('M-22-12Q-22-16-18-16H18Q22-16 22-12V12Q22 16 18 16H-18Q-22 16-22 12Z', '#b98352') + L('M-18-9H18M-18 0H18M-18 9H18', '#a5713f', 0.8) + G(-10, -4, 0.9, FOOD.ham) + G(9, -5, 0.85, FOOD.cheese) + G(-7, 9, 0.45, FOOD.olive) + G(8, 9, 0.5, FOOD.grapes),
  chocostraw: [[-10, -7, -20], [9, -9, 25], [-8, 10, 10], [11, 8, -25], [0, 0, 0]].map(([x, y, r]) => G(x, y, 1.25, S('M0 7C-4 5-7 0-5.5-3.5-3.5-6 3.5-6 5.5-3.5 7 0 4 5 0 7Z', '#e23b44') + P('M0 7C-4 5-6.3 1.5-6 -1Q-3 1-1-.5T6-1C6.3 1.5 4 5 0 7Z', '#532e21') + P('M-4.5-4.5Q0-2 4.5-4.5 2-7 0-6-2-7-4.5-4.5Z', '#5dae4d') + L('M-3.5 2Q-2.5 4-1 5', '#94624c', 0.8), r)).join(''),
  bakedbanana: [-8, 0, 8].map((y, i) => G(0, y, 1.45, L('M-10-2C-5 2 5 2 10-2', '#000', 5, 'opacity=".16" transform="translate(0 1.2)"') + L('M-10-2C-5 2 5 2 10-2', '#e2a03c', 5) + L('M-9.5-2.3C-5 1.2 5 1.2 9.5-2.3', '#f9d684', 2.2) + many(6, 6, (x) => C(x, 0.2 - Math.abs(x) * 0.15, 0.6, '#9c5626')), i * 3 - 16)).join(''),
  icecream: [[-8, 4, '#f2d58c', '#dcb765'], [8.5, 4, '#f9e6b4', '#e6cb8a'], [0, -7.5, '#8a5a40', '#6b4230']].map(([x, y, f, d]) => G(x, y, 1, S('M-10.5 3C-11.5-13 11.5-13 10.5 3 11.5 6 8.5 8 6 6.4 4 9 .5 8.6-1 6.6-3.5 9-6.5 8-7 6.2-10 7-11.5 5-10.5 3Z', f) + L('M-8.6 4.2Q-6 6-3.6 4.4T2 4.6 8.6 3.8', d, 1.3) + L('M-6.6-3.4C-5-6.4-2.4-7.6.4-7.6', '#fff', 1.7, 'opacity=".55"'))).join('')
    + G(11, -9, 0.68, slice(0, 0, 8, '#efcd66', '#fdf0bd', () => C(0, 0, 1.4, '#c9a24f'))) + mint(-2, -16, 0.8),
  caprese: Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5; return G(Math.cos(a) * 13, Math.sin(a) * 13, 1, i % 2 ? SC(0, 0, 6.8, '#efe3c8') + C(0, 0, 6, '#fffaf0') + E(-1.6, -2, 2.4, 1.2, '#fff') : SC(0, 0, 6.8, '#d83a2b') + C(0, 0, 5.7, '#f0634d') + [0, 120, 240].map((r) => G(0, 0, 1, E(0, -2.9, 1.7, 1.2, '#fba08a'), r)).join(''), i * 36); }).join('') + mint(0, 1, 1.35),
  avocadotoast: G(-1, 1, 1.75, FOOD.toast) + P('M-14 15.5V-3C-17-6-15-12-10-12H9C14-12 15.5-6 12.5-3V15.5Z', '#a4c558') + L('M-9-1C-6-6 2-7 7-3M-8 6C-4 9 3 10 8 6', '#cbe08c', 2) + G(-1, 3, 0.86, FOOD.egg) + many(7, 11, (x, y) => C(x, y + 3, 0.6, '#5c7f35')),
  ricottatoast: G(-1, 1, 1.75, FOOD.toast) + P(blob(12.4, 11.6, 5, 0.08), '#fffaf0', 'transform="translate(-1 3)"') + L('M-9-1C-6-5 1-6 6-3', '#e9dfca', 1.6) + G(-1, 3, 1.12, FOOD.tomato) + mint(0, 2, 0.75),
  custard: SC(0, 0, 18, '#b8661f') + C(0, 0, 15.5, '#f0b550') + C(0, -0.5, 11, '#a85717') + E(-4, -4, 4, 2, '#d68a42', -30),
  onigiri: S('M0-19C4-19 18 5 18 12C18 17 12 18 0 18S-18 17-18 12C-18 5-4-19 0-19Z', '#f8f2e4') + many(16, 12, (x, y, i) => E(x, y + 1, 1.4, 0.7, '#e2d5bc', i * 61)) + P('M-10 3H10V18H-10Z', '#233528') + L('M-8 7H8M-8 12H8', '#334c3a', 0.9),
  sushi: [[-10, -8, '#f0845a', '#fbc0a0'], [10, -8, '#d93f46', '#f79a9d']].map(([x, y, a, b]) => G(x, y, 1, S('M-8-4H8Q10-4 10 0T8 4H-8Q-10 4-10 0T-8-4Z', '#f7f0e0') + P('M-9-4.5C-4-6.5 4-6.5 9-4.5C10-2 10 2 9 3.5C4 5-4 5-9 3.5Z', a) + L('M-5-3-3 2M0-3.5 2 2.5M5-3 6.5 2', b, 1))).join('')
    + [[-8, 9, '#f0845a'], [8, 9, '#58a64c']].map(([x, y, c]) => G(x, y, 1, SC(0, 0, 7.2, '#24382a') + C(0, 0, 5.7, '#f8f2e4') + C(0, 0, 2.7, c))).join(''),
  dango: [-7, 7].map((x) => G(x, 0, 1, L('M0 19V-18', '#cfa56b', 1.8) + SC(0, -10, 5.6, '#f2a4b0') + SC(0, 0, 5.6, '#faf4e6') + SC(0, 10, 5.6, '#7cb85c') + C(-1.8, -11.5, 1.5, '#ffd4dc') + C(-1.8, -1.5, 1.5, '#ffffff') + C(-1.8, 8.5, 1.5, '#b2df94'), -14)).join(''),
  mochi: [[-9, -6, '#faf4e6', '#ffffff'], [9, -5, '#f7bfd0', '#ffe3ec'], [0, 8, '#8ec46a', '#c3e6a8']].map(([x, y, a, b]) => G(x, y, 1, SC(0, 0, 8.5, a) + E(-2.5, -2.8, 3, 1.6, b, -25))).join(''),
  gyoza: [[-8, -7, -25], [8, -4, 15], [-1, 8, -5]].map(([x, y, r]) => G(x, y, 1, S('M-11 2C-9-6 9-6 11 2 7 6-7 6-11 2Z', '#f3deb0') + P('M-8 1C-5-3 5-3 8 1 4 4-4 4-8 1Z', '#c97e38') + L('M-9 0Q-6-3-3-1T3-1 9 0', '#fff2d0', 1.1), r)).join(''),
  katsu: S('M-17 0C-17-9-8-13 0-13S17-9 17 0 9 13 0 13-17 9-17 0Z', '#c97b2c') + P('M-15-1C-14-8-7-11 0-11S14-8 15-1 8 11 0 11-15 7-15-1Z', '#e49f46') + L('M-9-10V10M-3-11V11M3-11V11M9-10V10', '#8f4d18', 1.4) + many(14, 13, (x, y) => C(x, y, 0.7, '#f8d288')),
  omurice: S('M-19 0C-18-11-8-13 0-13S18-11 19 0 10 13 0 13-18 11-19 0Z', '#f7c544') + L('M-14-4C-8-9 6-9 13-4', '#fde79c', 2) + L('M-13 2-8-4-3 3 3-4 8 3 13-3', '#d83a2b', 2.4),
  paoqueijo: [[-9, -7], [9, -6], [-7, 8], [8, 8]].map(([x, y]) => SC(x, y, 7.6, '#e6b86a') + C(x - 1, y - 1, 6.2, '#f5d48d') + E(x - 2, y - 2.4, 2.4, 1.3, '#fff0c4', -25) + L(`M${x - 3} ${y + 1}q3-2 6 0`, '#c78c38', 1)).join(''),
  coxinha: [[-8, 1, -20], [8, 0, 22]].map(([x, y, r]) => G(x, y, 1, S('M0-14C5-5 10 2 9 9 8 14-8 14-9 9-10 2-5-5 0-14Z', '#cf8432') + P('M0-11C4-4 7.5 2 7 8 6 11-6 11-7 8-7.5 2-4-4 0-11Z', '#e6a34a') + many(8, 6, (a, b) => C(a, b + 3, 0.65, '#f9d48b')), r)).join(''),
  pastel: G(0, 0, 1, S('M-18-11H18V11H-18Z', '#d6923c') + R(-15, -8, 30, 16, 2, '#f2bd62') + L('M-17-9H17M-17 9H17M-16-10V10M16-10V10', '#b87224', 1.2) + E(-5, -2, 5, 3, '#fbe09a', -15) + E(6, 2, 4, 2.5, '#fbe09a', 10), -14),
  feijoada: C(0, 0, 19, '#3d252b') + many(18, 16, (x, y, i) => E(x, y, 2.4, 1.6, pick(['#593840', '#2b181d'], i), i * 47)) + G(-7, -4, 0.65, FOOD.bacon) + G(8, 6, 0.72, FOOD.orange),
  pie: SC(0, 0, 21, '#c9883c') + C(0, 0, 17.5, '#d96932') + [-10, -3, 4, 11].map((t) => L(`M${t}-16V16M-16 ${t}H16`, '#eab362', 2.4)).join('') + C(0, 0, 19.5, 'none', 'stroke="#dca04e" stroke-width="3"'),
  donut: SC(0, 0, 19, '#d69044') + C(0, 0, 16.5, '#f29cb5') + C(0, 0, 7, '#f5efe6') + many(16, 13, (x, y, i) => Math.hypot(x, y) > 8.5 ? R(x - 1.5, y - 0.6, 3, 1.2, 0.6, pick(['#fff5c4', '#72c4f0', '#8bd672', '#ffffff'], i), i * 50) : ''),
  cookies: [[-9, -6], [9, -5], [0, 9]].map(([x, y]) => SC(x, y, 8.2, '#d89b52') + C(x, y, 7, '#e8b36d') + [[-3, -2], [2.5, -1], [-1, 3], [3, 2.5]].map(([a, b]) => C(x + a, y + b, 1.1, '#5a3322')).join('')).join(''),
  castella: [-7, 7].map((y) => G(0, y, 1, S('M-17-5H17V5H-17Z', '#f6d474') + P('M-17-5H17V-2H-17Z', '#a85a24') + P('M-17 3H17V5H-17Z', '#c97e38'), -10)).join(''),
  cheesecake: SC(0, 0, 19, '#e09a3c') + C(0, 0, 17, '#fae4a2') + E(-4, -5, 6, 3, '#fff7d6', -25),
  shortcake: SC(0, 0, 20, '#fffaf0') + C(0, 0, 18.5, '#fffdf7') + Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; return G(Math.cos(a) * 11, Math.sin(a) * 11, 0.52, FOOD.strawberry); }).join('') + mint(0, 0, 0.9),
  quindim: SC(0, 0, 17, '#e09218') + C(0, 0, 14.5, '#f9bc2c') + C(0, 0, 10, '#ffd44c') + E(-4, -4, 4, 2, '#fff0a4', -30),
  beijinho: [[-9, -6], [9, -5], [0, 8]].map(([x, y]) => SC(x, y, 7.6, '#f2ebd9') + C(x, y, 6.4, '#fffdf6') + C(x, y - 0.5, 1.3, '#6b3f28')).join(''),
  pacoca: [[-9, -6, -15], [9, -5, 18], [0, 8, -6]].map(([x, y, r]) => G(x, y, 1, S('M-6-7H6V7H-6Z', '#c98a4b') + P('M-5-6H5V6H-5Z', '#ddb07a') + many(8, 5, (a, b) => C(a, b, 0.7, '#9e622c')), r)).join(''),
  romeujulieta: G(-8, 0, 1.15, FOOD.freshcheese) + G(9, 1, 1.2, FOOD.guava),
  sake: G(-7, 2, 1, S('M-5-14H5L8 12Q8 16 0 16T-8 12Z', '#e9e2d4') + R(-7.5, -2, 15, 4, 1, '#3b5e8c') + E(0, -14, 5, 2, '#f7f3eb')) + G(10, 7, 1, SC(0, 0, 8.5, '#f4f0e8') + C(0, 0, 6.5, '#ecebd8') + C(0, 0, 4, 'none', 'stroke="#3b5e8c" stroke-width="1.3"'))
};

/* ---------- louça ---------- */
const disc = '<circle class="dp-rim" cx="32" cy="32" r="31"/>';
const VESSEL = {
  plate: `${disc}<circle class="dp-well" cx="32" cy="32" r="24.5"/>`,
  tray: `${disc}`
};
const bowl = (fill, glaze) => C(32, 33.2, 29.5, '#000', 'opacity=".16"') + C(32, 32, 30, glaze) + C(32, 32, 27.6, '#000', 'opacity=".12"') + C(32, 32.5, 25.5, fill) + L('M9.5 24A24 24 0 0 1 24 9.6', '#fff', 1.5, 'opacity=".45"');
const greens = many(17, 21, (x, y, i) => G(32 + x, 32.5 + y, 1.05, P(leafShape, pick(['#4f9a4a', '#8fcb68', '#5fae52', '#a5d67c'], i)) + L('M0-4.5V6', pick(['#7fc074', '#c6e8a6'], i), 0.7), i * 77));
const soup = (fill, glaze) => R(-0.5, 25, 65, 14, 6, glaze) + G(32, 32, 0.92, G(-32, -32, 1, bowl(fill, glaze)));
const GLAZES = ['#6f8fa8', '#c9775c', '#7f9a7a', '#8d7fa8', '#c9a45c'];
const GLASS_D = 'M20 12H44L41 52Q40.7 55 38 55H26Q23.3 55 23 52Z';
/** Copo alto de lado: cor do líquido, tipo (gelo ou cremoso) e guarnição na borda. */
const glass = (liq, creamy, garnish) => {
  const [a, b] = Array.isArray(liq) ? liq : [liq, liq];
  return E(32, 55.5, 11, 2, '#000', 0, 'opacity=".25"') + L('M35 32 39.5 5', creamy ? '#f3f0ea' : '#e4604e', 2.2) + P('M20.6 19H43.4L41 51.5Q40.7 54 38 54H26Q23.3 54 23 51.5Z', a)
    + (a === b ? '' : P('M21.8 35Q27 31.5 32 35T42.2 35L41 51.5Q40.7 54 38 54H26Q23.3 54 23 51.5Z', b))
    + (creamy ? P('M20.3 20C19 15 24 13.5 26 15.5 28 12 36 12 38 15.5 41 13.5 45 15.5 43.7 20 38 22.5 26 22.5 20.3 20Z', '#fdf4e6') + P('M22 21.5C27 23 37 23 42 21.5 38 24.5 26 24.5 22 21.5Z', '#000', 'opacity=".08"') : R(24.5, 22, 7, 7, 1.5, '#fff', 14, 'opacity=".42"') + R(33, 27, 6.5, 6.5, 1.5, '#fff', -18, 'opacity=".34"') + R(26, 34, 6.5, 6.5, 1.5, '#fff', -8, 'opacity=".26"'))
    + `<path class="dp-glass" d="${GLASS_D}"/>` + L('M24.2 24 26 49', '#fff', 1.5, 'opacity=".45"') + G(43, 15, 0.72, garnish);
};
const goblet = (liq, garnish) => E(32, 57, 9, 1.8, '#000', 0, 'opacity=".25"') + P('M18.5 21H45.5C45.5 32 40 38 32 38S18.5 32 18.5 21Z', liq) + R(25, 23, 6.5, 6.5, 1.5, '#fff', 14, 'opacity=".35"') + G(35.5, 27, 0.42, FOOD.orange) + `<path class="dp-glass" d="M19 10H45C47.5 28 42 38 32 38S16.5 28 19 10ZM32 38V55M24 56H40"/>` + G(45, 13, 0.7, garnish);
const tumbler = (liq, garnish) => E(32, 52, 14, 2.2, '#000', 0, 'opacity=".25"') + P('M17.3 25H46.7L44.5 48Q44.2 51 41 51H23Q19.8 51 19.5 48Z', liq) + R(21.5, 26, 9, 9, 2, '#fff', 12, 'opacity=".5"') + R(33, 29, 8.5, 8.5, 2, '#fff', -16, 'opacity=".4"') + G(29, 42, 0.55, FOOD.lemon) + '<path class="dp-glass" d="M16 15H48L44.8 48.5Q44.5 52 41 52H23Q19.5 52 19.2 48.5Z"/>' + G(46, 17, 0.78, garnish);

const one = { orange: citrus('#ee8a1d', '#fde2ae', '#f9a732')(0, 0, 10), lemon: citrus('#6faf3b', '#eef6cd', '#b3d765')(0, 0, 10), strawberry: G(0, 1, 1.25, S('M0 7C-4 5-7 0-5.5-3.5-3.5-6 3.5-6 5.5-3.5 7 0 4 5 0 7Z', '#e23b44') + P('M-4.5-4.5Q0-2 4.5-4.5 2-7 0-6-2-7-4.5-4.5Z', '#5dae4d')), mint: G(-1, 0, 1.5, mint(0, 1)), banana: slice(0, 0, 8.5, '#efcd66', '#fdf0bd', () => C(0, 0, 1.5, '#d8b868')), peach: slice(0, 0, 9, '#e86f58', '#fcc894', () => C(0, 0, 2.2, '#b5563c')) };
const LIQUID = { orange: '#f9a028', lemon: '#dfe9a0', mint: '#cfe6a8', leaf: '#74ad45', strawberry: '#e0567c', berries: '#c23c6b', banana: '#f3dc9a', mango: '#fbb12f', pineapple: '#fbc93e', avocado: '#b3cc72', chocolate: '#8a5a40', coffee: ['#d9b48c', '#7d4d30'], tea: '#c0304c', milk: '#fbf6ec', watermelon: '#ef5f62', grapes: '#7c4a9c', wine: '#9c2747', apple: '#e8c35a', melon: '#f28e52', carrot: '#f2892f', beet: '#a52a5c', matcha: '#7cb552', peach: '#f8a578', tomato: '#d94836', coconut: '#f7f2e8', sake: '#f3f1e2' };

/* ---------- o que desenhar para cada alimento e cada nome ---------- */
const FOOD_IDS = {
  poultry: 'frango_peito', drumstick: 'frango_coxa', pork: 'lombo_suino costela_suina', meat: 'alcatra carne_seca picanha', mince: 'patinho blend', beefcubes: 'acem', bacon: 'bacon calabresa', ham: 'presunto peito_peru',
  salmon: 'salmao', fish: 'tilapia sardinha cavala peixe_branco katsuobushi', sashimi: 'atum_fresco', tuna: 'atum', shrimp: 'camarao', squid: 'lula', crab: 'caranguejo lagosta', shell: 'marisco',
  egg: 'ovo', whites: 'clara', milk: 'leite leite_desnatado bebida_aveia leite_condensado creme_leite',
  cream: 'iogurte iogurte_grego cottage requeijao ricota sorvete cream_cheese', oats: 'aveia', granola: 'granola', berries: 'acai frutas_vermelhas', shavings: 'chia cacau', freshcheese: 'queijo_minas mussarela queijo_coalho', cheese: 'parmesao',
  tofu: 'tofu', aburaage: 'tofu_frito', butter: 'manteiga',
  powder: 'whey farinha_arroz polvilho agar', farofa: 'farinha_rosca fuba', beans: 'feijao feijao_fradinho feijao_verde', blackbeans: 'feijao_preto', azuki: 'feijao_azuki', chickpea: 'grao_bico', lentil: 'lentilha', pea: 'ervilha', greenbeans: 'vagem',
  rice: 'arroz arroz_japones', brownrice: 'arroz_integral', quinoa: 'quinoa',
  pasta: 'macarrao', wholepasta: 'macarrao_integral', udon: 'udon', baguette: 'pao_frances pao_hamburguer', toast: 'pao_integral pao_forma', flatbread: 'tapioca tortilha', corn: 'milho milho_canjica', couscous: 'cuscuz', popcorn: 'pipoca',
  potato: 'batata', cassava: 'mandioca', sweetpotato: 'batata_doce', leaf: 'alface rucula espinafre couve repolho', tomato: 'tomate', sauce: 'molho_tomate', onion: 'cebola', garlic: 'alho', carrot: 'cenoura', pumpkincubes: 'abobora', beet: 'beterraba',
  radish: 'nabo', scallion: 'alho_poro', bamboo: 'broto_bambu', nori: 'nori',
  broccoli: 'brocolis', cucumber: 'pepino', zucchini: 'abobrinha', pepper: 'pimentao', mushroom: 'cogumelo', olive: 'azeitona', herb: 'ervas', ginger: 'gengibre', banana: 'banana', apple: 'maca', strawberry: 'morango', melon: 'mamao melao', mango: 'manga',
  pineapple: 'abacaxi', watermelon: 'melancia', grapes: 'uva uva_passa', orange: 'laranja suco_laranja', lemon: 'limao', peach: 'pessego', plum: 'ameixa', avocado: 'abacate', coconut: 'leite_coco coco_ralado',
  peanutbutter: 'pasta_amendoim', nuts: 'castanhas castanha_portuguesa amendoim castanha_caju', honey: 'mel', chocolate: 'chocolate_amargo chocolate_leite', guava: 'goiabada',
  miso: 'misso', matcha: 'matcha', sake: 'saque',
  coffee: 'cafe', tea: 'cha', mint: 'cachaca', wine: 'vinho'
};
const ART_OF = Object.fromEntries(Object.entries(FOOD_IDS).flatMap(([art, ids]) => ids.split(' ').map((id) => [id, art])));

/** Nome manda mais que ingrediente: [regra, louça, alimentos fixos ('' usa os ingredientes), cor do fundo]. */
const RULES = [
  [/onigiri/, 'big', 'onigiri'], [/sushi|kappamaki|tekkamaki|futomaki/, 'big', 'sushi'], [/dango/, 'big', 'dango'], [/sopa doce.*azuki|oshiruko/, 'bowl', 'azuki cream', '#4e2730'], [/mochi/, 'big', 'mochi'],
  [/guioza|gyoza/, 'big', 'gyoza'], [/tonkatsu|katsu ao alho/, 'big', 'katsu'], [/omurice/, 'big', 'omurice'], [/p[aã]o de queijo/, 'big', 'paoqueijo'], [/coxinha/, 'big', 'coxinha'], [/pastel/, 'big', 'pastel'],
  [/feijoada/, 'bowl', 'feijoada', '#342026'], [/cheesecake/, 'big', 'cheesecake'], [/shortcake/, 'big', 'shortcake'], [/castella/, 'big', 'castella'],
  [/donut/, 'big', 'donut'], [/biscoito|cookie|senbei/, 'big', 'cookies'], [/quindim/, 'big', 'quindim'], [/beijinho/, 'big', 'beijinho'], [/pa[cç]oca/, 'big', 'pacoca'], [/romeu e julieta/, 'big', 'romeujulieta'],
  [/torta|empad[aã]o|zwiebelkuchen/, 'big', 'pie'], [/saqu[eê]|mata-orochi|kuchikamizake/, 'big', 'sake'],
  [/pudim de chia/, 'bowl', 'strawberry shavings', '#8a6250'], [/pudim|purin/, 'big', 'custard'],
  [/gratinado/, 'big', 'gratin'], [/hambagu/, 'plate', 'mince sauce'], [/rabanada|french toast|torrada de mel/, 'plate', 'toast honey'],
  [/pizza/, 'big', 'pizza'], [/hamb.*(gr[aã]o|lentilha|vegg|veget)/, 'big', 'veggieburger'], [/hamb.*frango/, 'big', 'chickenburger'], [/burg.*bacon/, 'big', 'baconburger'], [/x-|hamb[uú]rg|burger/, 'big', 'burger'],
  [/taco/, 'big', 'taco'], [/wrap|burrito/, 'big', 'wrap'], [/misto quente/, 'big', 'toastie'], [/sandu.*atum/, 'big', 'tunasandwich'], [/sandu.*peru/, 'big', 'turkeysandwich'], [/sandu[ií]che|bauru/, 'big', 'sandwich'],
  [/tapioca/, 'big', 'tapioca'], [/crepioca.*queijo/, 'big', 'cheesecrepe'], [/crepioca|crepe/, 'big', 'crepioca'], [/omelete.*clara/, 'big', 'whiteomelet'], [/omelete/, 'big', 'omelet'], [/panqueca/, 'big', 'pancakes'],
  [/bolo de caneca/, 'big', 'mugcake'], [/\bbolo\b/, 'big', 'cake'], [/lasanha/, 'big', 'lasagna'], [/escondidinho/, 'big', 'gratin'], [/t[aá]bua/, 'big', 'board'], [/morango.*chocolate/, 'big', 'chocostraw'], [/banana assada/, 'big', 'bakedbanana'],
  [/chocolate quente/, 'big', 'mugcoffee'], [/caf[eé] gelado/, 'glass', 'coffee'], [/ch[aá] gelado/, 'glass', 'tea lemon'], [/^ch[aá]\b/, 'big', 'mugtea'], [/^caf[eé]\b(?!.*(p[aã]o|torrada))/, 'big', 'mugcoffee'],
  [/milkshake/, 'glass+', 'chocolate'], [/smoothie.*match[aá]/, 'glass+', 'matcha'], [/leite quente/, 'glass+', 'milk'], [/leite batido.*morango|prel[uú]dio/, 'glass+', 'strawberry'], [/leite batido.*mel[aã]o/, 'glass+', 'melon'], [/batida.*coco/, 'glass+', 'coconut'], [/vitamina|smoothie/, 'glass+', ''],
  [/caipirinha.*morango/, 'tumbler', 'strawberry'], [/caipirinha/, 'tumbler', 'lemon'], [/mojito/, 'glass', 'mint lemon'], [/limonada/, 'glass', 'lemon'], [/[aá]gua saborizada/, 'glass', 'mint orange', '#c4e4ea'], [/sangria/, 'goblet', 'wine orange'],
  [/suco verde/, 'glass', 'leaf lemon'], [/suco.*tomate/, 'glass', 'tomato lemon'], [/suco dourado/, 'glass', 'mango'], [/suco.*vegetais/, 'glass', 'carrot leaf'], [/n[eé]ctar.*p[eê]ssego/, 'glass', 'peach'], [/suco/, 'glass', ''],
  [/missoshiru/, 'soup', 'tofu scallion nori', '#c9954c'], [/sukiyaki/, 'soup', 'meat tofu mushroom', '#7a3f28'], [/nabe.*frutos/, 'soup', 'shrimp fish tofu', '#d8a45c'], [/nabe.*cogumelo/, 'soup', 'mushroom poultry tofu', '#b88848'],
  [/caldo.*bolinho|suiton/, 'soup', 'poultry carrot radish', '#d9b468'], [/ensopado.*peixe/, 'soup', 'fish egg scallion', '#d8ae64'], [/vaca atolada/, 'soup', 'beefcubes cassava herb', '#9c4e30'], [/caldo de mandioca/, 'soup', 'cassava meat herb', '#ebd494'],
  [/caldo verde/, 'soup', 'greens bacon', '#c5cf83'], [/creme de ab/, 'soup', 'swirl herb', '#ee9438'], [/creme de er/, 'soup', 'swirl pea', '#8dbb52'], [/canja/, 'soup', 'shredded rice carrot', '#f1cf72'], [/sopa de feij/, 'soup', 'penne beans herb', '#8d4a32'], [/sopa de lent/, 'soup', 'lentil carrot herb', '#b57a3c'], [/sopa|caldo|creme de/, 'soup', '', '#e8ae52'],
  [/yakiudon/, 'nest', 'udon pork leaf'], [/kitsune udon/, 'bowl', 'udon aburaage scallion', '#c89448'], [/tsukimi udon|lua cheia/, 'bowl', 'udon egg nori', '#c89448'], [/tempura udon/, 'bowl', 'udon shrimp scallion', '#c89448'], [/curry udon/, 'bowl', 'udon pork scallion', '#cf8f35'], [/udon/, 'bowl', 'udon scallion', '#c89448'],
  [/strogonoff/, 'plate', 'stroganoff rice potato'], [/p[aã]o de curry/, 'plate', 'baguette butter'], [/curry.*gr[aã]o/, 'bowl', 'chickpea coconut herb', '#eab043'], [/curry/, 'bowl', 'rice potato carrot', '#d8922c'], [/moqueca.*camar/, 'bowl', 'shrimp pepper herb', '#e88a2e'], [/moqueca/, 'bowl', 'fish pepper herb', '#f0a03c'], [/bob[oó]|vatap[aá]/, 'bowl', 'shrimp cassava herb', '#e8922c'], [/carne de panela/, 'bowl', 'beefcubes potato carrot', '#b8713f'], [/tropeiro/, 'plate', 'farofa beans bacon'], [/xadrez/, 'plate', 'shredded pepper rice'],
  [/kaisendon|tigela do pescador/, 'bowl', 'salmon sashimi shrimp', '#f3ead6'], [/katsudon/, 'bowl', 'pork egg rice', '#e5c68a'], [/oyakodon/, 'bowl', 'poultry egg scallion', '#e8ca8e'], [/tamagodon/, 'bowl', 'egg scallion rice', '#edd69a'], [/tendon/, 'bowl', 'shrimp pumpkincubes rice', '#f0dfc2'],
  [/anmitsu/, 'bowl', 'azuki strawberry peach', '#f0dfc2'], [/arroz doce/, 'bowl', 'rice cinnamon', '#f7eed8'], [/canjica/, 'bowl', 'corn nuts cinnamon', '#f5e8cc'], [/curau/, 'bowl', 'corn cinnamon', '#f4cc48'], [/cocada/, 'bowl', 'coconut', '#f7edd6'],
  [/a[cç]a[ií]/, 'bowl', 'banana granola', '#54264f'], [/mousse.*lim[aã]o/, 'bowl', 'lemon cream', '#e9f2c4'], [/mousse/, 'bowl', 'mousse', '#7a4a34'], [/brigadeiro/, 'bowl', 'sprinkles', '#5f3526'], [/sorvete.*match/, 'bowl', 'matcha', '#d2e6b8'], [/nice cream|sorvete/, 'bowl', 'icecream', '#bcd6dc'],
  [/overnight/, 'bowl', 'mango shavings', '#f1e4c8'], [/mingau/, 'bowl', 'banana cinnamon', '#ecd9b0'], [/iogurte com mel/, 'bowl', 'nuts honey', '#fdf9ef'], [/iogurte|cottage/, 'bowl', '', '#fdf9ef'], [/salada de frutas com aveia/, 'bowl', 'oats apple banana', '#fbd9a6'], [/salada de frutas|bowl de frutas/, 'bowl', '', '#f6e3b8'], [/pipoca/, 'bowl', 'heap', '#f3d58a'],
  [/patinho mo[ií]do/, 'plate', 'mince brownrice carrot'], [/^salada caesar/, 'bowl', 'poultry cheese toast', '#6fb04f'], [/caprese/, 'big', 'caprese'], [/poke/, 'bowl', 'salmon avocado cucumber', '#f3ead6'], [/bowl de quinoa/, 'bowl', 'chickpea tomato leaf', '#e2c890'], [/^salada/, 'bowl', '', '#6fb04f'],
  [/torrada.*abacate|avocado toast/, 'big', 'avocadotoast'], [/torrada.*(ricota|cottage)/, 'big', 'ricottatoast'],
  [/guacamole/, 'plate', 'guacamole chips'], [/homus/, 'plate', 'hummus sticks'], [/bruschetta/, 'big', 'bruschetta'], [/espetinho/, 'big', 'skewers'], [/passarinho/, 'plate', 'drumstick drumstick lemon'], [/r[uú]stica/, 'plate', 'potato potato herb'],
  [/ovos cozidos/, 'plate', 'boiledegg apple'], [/ovos mexidos/, 'plate', 'scramble toast'], [/pur[eê] de ab/, 'plate', 'salmon pumpkin broccoli'], [/espaguete de abob/, 'plate', 'poultry zucchini tomato'], [/bolonhesa/, 'nest', 'wholepasta ragu'], [/ao sugo/, 'nest', 'pasta sauce'], [/carbonara/, 'nest', 'pasta bacon'], [/ao alho/, 'nest', 'pasta garlic'], [/talharim|macarr[aã]o.*camar/, 'nest', 'pasta shrimp'], [/penne/, 'nest', 'penne poultry broccoli'],
  [/espaguete|macarr|talharim/, 'plate', ''], [/risoto.*cogu/, 'nest', 'rice mushroom'], [/risoto/, 'nest', 'rice cheese'], [/mix de cast/, 'bowl', 'nuts apple', '#d9b784'], [/com pasta de amendoim/, 'plate', 'bananas peanutbutter'], [/p[aã]o franc.*caf/, 'plate', 'baguette coffee freshcheese'],
  [/baguete|p[aã]ozinho|p[aã]o doce|p[aã]o de curry|anpan/, 'plate', 'baguette butter'], [/sashimi.*atum/, 'plate', 'sashimi radish'], [/sashimi.*salm/, 'plate', 'salmon radish'], [/sashimi.*lula/, 'plate', 'squid radish'], [/sashimi|carpaccio/, 'plate', 'fish radish']
];
Object.assign(FOOD, {
  greens: many(12, 9, (x, y, i) => L(`M${n1(x - 2.5)} ${n1(y)}q2.5-2.5 5 0`, pick(['#3f8a45', '#5aa852'], i), 1.5)), swirl: L('M-9 2C-8-8 8-8 8 0S-4 8-4 1 3-3 3 1', '#fff6e2', 2),
  stroganoff: S(blob(11.6, 10.4, 5, 0.09), '#e9a468') + many(6, 7.2, (x, y, i) => P(blob(3, 2.1, i), pick(['#f8d9b0', '#f3c998'], i), `transform="translate(${n1(x)} ${n1(y)})"`)) + G(5, -4, 0.42, FOOD.mushroom), heap: FOOD.popcorn
});
/** Temperos e gorduras não contam a história do prato. */
const DULL = new Set(['garlic', 'onion', 'herb', 'butter', 'olive', 'ginger', 'lemon', 'milk', 'honey', 'powder', 'shavings']);

const drawings = { ...FOOD, ...BIG };
/** Existe desenho para esta chave? (usado nos testes) */
export const hasArt = (key) => key === 'plate' || !!drawings[key];

const hash = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const scenes = new Map();
function sceneOf(dish) {
  if (!dish) return { vessel: 'plate', keys: ['plate'], seed: 0 };
  const id = `${dish.id}|${dish.name}|${(dish.ingredients || []).map((i) => i.foodId || i.name).join()}`;
  let scene = scenes.get(id);
  if (scene) return scene;
  const name = String(dish.name || '').toLowerCase();
  const [, vessel = 'plate', fixed = '', base = ''] = RULES.find(([re]) => re.test(name)) || [];
  let keys = fixed ? fixed.split(' ') : [];
  if (!keys.length) {
    const arts = [...new Set((dish.ingredients || []).map((ing) => ART_OF[resolveIngredient(ing)?.foodId]).filter(Boolean))];
    const strong = arts.filter((a) => !DULL.has(a) && !(vessel === 'bowl' && base === '#fdf9ef' && a === 'cream'));
    keys = (strong.length ? strong : arts).slice(0, 3);
  }
  if (!keys.length) keys = ['plate'];
  scene = { vessel, keys, base, seed: hash(dish.id || name) };
  if (scenes.size > 600) scenes.clear();
  scenes.set(id, scene);
  return scene;
}

/** Nomes das figuras do prato, da mais importante para a menos (1 a 3). */
export const dishArt = (dish) => sceneOf(dish).keys;

/** Posições de 1, 2 ou 3 porções, giradas um pouco conforme o prato para variar. */
function arrange(keys, seed, dist, scales) {
  const n = keys.length;
  if (n === 1) return G(32, 32, scales[0], drawings[keys[0]] || '');
  const turn = [-90, -65, -115, -40, 90][seed % 5] + (n === 2 ? 75 : 0);
  return keys.map((k, i) => {
    const a = ((turn + (i * 360) / n) * Math.PI) / 180;
    return G(32 + Math.cos(a) * dist, 32 + Math.sin(a) * dist, scales[n - 1], drawings[k] || '');
  }).join('');
}

function draw({ vessel, keys, base, seed }) {
  const [a, b] = keys;
  if (a === 'plate') return VESSEL.plate + '<path class="dp-hint" d="M26 22V29M29 22V29M32 22V29M26 29Q26 32 29 32T32 29M29 32V43M38 43V22Q34 25 35 33H38"/>';
  if (BIG[a] && vessel === 'big') return VESSEL.plate + G(32, 32, /pizza|board|gratin|pancakes|cake$/.test(a) ? 1.04 : 1.12, BIG[a]);
  if (vessel === 'nest') return VESSEL.plate + G(32, 32, 1.9, FOOD[a]) + (keys[2] ? G(24, 28, 1.05, FOOD[b]) + G(41, 37, 1.05, FOOD[keys[2]]) : G(32, 31, 1.25, FOOD[b]));
  if (vessel === 'bowl') return bowl(base, GLAZES[seed % 5]) + (base === '#6fb04f' ? greens : '') + (a === 'heap' ? G(32, 32, 2.15, FOOD.popcorn) : BIG[a] ? G(32, 33, 0.95, BIG[a]) : arrange(keys, seed, keys.length === 3 ? 12.4 : 11, [1.6, 1.3, 1.1]));
  if (vessel === 'soup') return soup(base, GLAZES[seed % 5]) + (a === 'swirl' ? G(31, 32, 1.5, FOOD.swirl) + G(35, 30, 0.85, FOOD[b]) : arrange(keys, seed, 10, [1.3, 1, 0.88]));
  if (/glass|tumbler|goblet/.test(vessel)) {
    const gar = vessel === 'glass+' && b !== 'pineapple' ? a : b || a; const garnish = one[gar] || FOOD[gar] || ''; const liq = base || LIQUID[a] || '#f3dc9a';
    return VESSEL.tray + (vessel === 'tumbler' ? tumbler(liq || '#dfe9b0', garnish || one.lemon) : vessel === 'goblet' ? goblet(liq, garnish) : glass(liq, vessel === 'glass+', /coffee/.test(gar) ? '' : garnish) + (/mint/.test(a + b) ? mint(30, 32, 0.8) + mint(34, 44, 0.8) : ''));
  }
  return VESSEL.plate + arrange(keys, seed, keys.length === 3 ? 13.4 : 12.8, [2, 1.52, 1.34]);
}

export const dishPhoto = (id) => {
  const url = state.diet?.dishPhotos?.[id];
  return typeof url === 'string' ? safeImageUrl(url) : '';
};

const svgs = new WeakMap();

/* Fotos do catálogo que já carregaram. O app.js põe .is-loaded no evento load, mas o morph.js remove
   classes que não estão no template: no render seguinte a foto voltava a opacity 0 e o Cardápio
   ficava só com a ilustração. Quem já carregou entra no template com a classe. */
const loadedPhotos = new Set();
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('load', (e) => {
    const t = e.target;
    if (t?.tagName === 'IMG' && t.classList?.contains('dish-real-photo')) loadedPhotos.add(t.getAttribute('src'));
  }, true);
}

/**
 * Miniatura redonda (ou banner de card) do prato.
 * Prioridade: 1) foto do usuário, 2) foto real do catálogo (lazy online), 3) ilustração SVG offline.
 */
export function dishThumb(dish, size = 56, { variant = 'circle' } = {}) {
  const userPhoto = dish && dishPhoto(dish.id);
  const importedPhoto = !userPhoto && dish?.photoUrl ? safeImageUrl(dish.photoUrl) : '';
  const cls = variant === 'card' ? 'dish-thumb is-card' : 'dish-thumb';
  if (userPhoto || importedPhoto) {
    return `<span class="${cls} is-photo" style="--dt:${size}px" aria-hidden="true"><img src="${userPhoto || importedPhoto}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  const scene = sceneOf(dish);
  if (!svgs.has(scene)) svgs.set(scene, `<svg viewBox="0 0 64 64" focusable="false">${draw(scene)}</svg>`);
  const catalogPhoto = dish ? resolveCatalogDishPhoto(dish) : '';
  if (!catalogPhoto) {
    return `<span class="${cls}" style="--dt:${size}px" aria-hidden="true">${svgs.get(scene)}</span>`;
  }
  const photoLayer = `<img class="dish-real-photo${loadedPhotos.has(catalogPhoto) ? ' is-loaded' : ''}" src="${catalogPhoto}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  return `<span class="${cls} has-hybrid-photo" style="--dt:${size}px" aria-hidden="true">${svgs.get(scene)}${photoLayer}</span>`;
}
