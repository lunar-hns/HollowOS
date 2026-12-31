import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

/*
 * Contraste mínimo WCAG AA (4.5:1; 3:1 para texto grande) de todo texto visível, em todos
 * os temas embutidos, percorrendo todas as abas e sub-abas. Fundos semitransparentes são
 * compostos sobre o fundo do tema; texto sobre imagem/gradiente fica de fora.
 */
let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const THEMES = ['dark-default', 'midnight', 'ember', 'amethyst', 'rose-dark', 'forest', 'black', 'petal', 'light-default', 'paper', 'latte', 'meu-escuro', 'meu-claro'];
/** Temas criados pela pessoa, com bordas e textos apagados que sozinhos não dariam para ler. */
const CUSTOM = [
  { id: 'meu-escuro', name: 'Meu escuro', mode: 'dark', bg: '#0e0910', panel: '#18101c', card: '#221728', cardHi: '#4a3357', mutedBg: '#4a3357', border: '#4a3357', borderHi: '#4a3357', text: '#f6effa', muted: '#7c7488', dim: '#5c5468', primary: '#ff8fb8', primaryFg: '#ffffff' },
  { id: 'meu-claro', name: 'Meu claro', mode: 'light', bg: '#f3f5ef', panel: '#fafcf8', card: '#ffffff', cardHi: '#cfd8c5', mutedBg: '#cfd8c5', border: '#cfd8c5', borderHi: '#cfd8c5', text: '#182117', muted: '#8a9184', dim: '#a5aba0', primary: '#14532d', primaryFg: '#ffffff' }
];

for (const themeId of THEMES) {
  test(`contraste AA em todas as telas: tema ${themeId}`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 900 }, reducedMotion: 'reduce' });
    const { page } = await openApp(ctx, server.url);
    const failures = await page.evaluate(async ([tid, custom]) => {
    const S = await import('./js/state.js');
    const T = await import('./js/services/themes.js');
    const app = await import(document.querySelector('script[type=module]').getAttribute('src'));
    const st = document.createElement('style'); st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.appendChild(st);
    S.state.ui.customThemes = custom;
    S.state.ui.themeMode = 'manual'; S.state.ui.themeId = tid; S.state.ui.surface = 'solid'; T.applyThemePreferences();
    await new Promise((r) => setTimeout(r, 400));
    const parse = (c) => {
      const cs = c.match(/color\(srgb ([^)]+)\)/);
      if (cs) { const p = cs[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p[3] ?? 1 }; }
      const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
    const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const pageBg = parse(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgb(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)})`)) || { r: 0, g: 0, b: 0, a: 1 };
    const bgOf = (el) => {
      const chain = [];
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
      let bg = pageBg;
      for (const n of chain.reverse()) {
        const st = getComputedStyle(n);
        // Texto sobre imagem/gradiente: fundo não mensurável com segurança, fica de fora.
        if (n !== document.body && n !== document.documentElement && st.backgroundImage !== 'none') return null;
        const c = parse(st.backgroundColor); if (c && c.a > 0) bg = over(c, bg);
      }
      return bg;
    };
    const opacityOf = (el) => { let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
    const found = new Map();
    const scan = (where) => {
      for (const el of document.querySelectorAll('#app-main *, .topbar *, #mobile-nav *')) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim().length > 1);
        if (!own) continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue;
        const op = opacityOf(el); if (op < 0.05) continue;
        const bg = bgOf(el); if (!bg) continue; const fgRaw = parse(cs.color); if (!fgRaw) continue;
        const fg = over({ ...fgRaw, a: fgRaw.a * op }, bg);
        const k = ratio(fg, bg);
        const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700;
        const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
        if (k >= need) continue;
        const cls = (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : el.tagName.toLowerCase());
        const key = cls;
        const prev = found.get(key);
        if (!prev || k < prev.ratio) found.set(key, { cls, ratio: Math.round(k * 100) / 100, need, text: el.textContent.trim().slice(0, 40), where, count: (prev?.count || 0) + 1, fg: cs.color, op: Math.round(op * 100) / 100 });
        else prev.count++;
      }
    };
    const main = document.getElementById('app-main');
    for (const tab of ['01', '02', '03', '04', '05', '06', '07', '08', '09']) {
      S.state.activeTab = tab; app.render(); await new Promise((r) => setTimeout(r, 60)); scan(tab);
      const done = new Set();
      for (let g = 0; g < 40; g++) {
        const next = [...main.querySelectorAll('[data-action$="-sub"]')].find((b) => !done.has(b.dataset.action + b.dataset.sub));
        if (!next) break; done.add(next.dataset.action + next.dataset.sub); next.click();
        await new Promise((r) => setTimeout(r, 20));
        if (S.state.activeTab !== tab) { S.state.activeTab = tab; app.render(); continue; }
        await new Promise((r) => setTimeout(r, 60));
        scan(`${tab}:${next.dataset.sub}`);
      }
    }
    return [...found.values()].sort((a, b) => a.ratio - b.ratio);
  }, [themeId, CUSTOM]);
    await ctx.close();
    assert.deepEqual(failures.map((f) => `${f.cls} "${f.text}" ${f.ratio}:1 (mín ${f.need}) em ${f.where}`), []);
  });
}
