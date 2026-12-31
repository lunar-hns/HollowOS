/**
 * Artes bordadas (estilo patch/medalha de escoteiro) para todas as características
 * (Personalidade, Hobbies, Estilo & Sabores, Neuro & PCD, Signos, Pets) e escudos de times.
 * Gera data URIs SVG leves 100% offline com textura de tecido, borda overlock (merrowed)
 * e pontos de costura internos. Sem DOM nem state.
 */

const svgUri = (body, vb = '0 0 48 48') =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`)}`;

const normKey = (s = '') => String(s || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const escXml = (s = '') => String(s || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/**
 * Gera um patch circular bordado autêntico:
 * - Fundo em tecido com trama diagonal sutil (twill)
 * - Borda merrowed (overlock grossa) com cor de linha combinando
 * - Costura tracejada interna delicada
 * - Ícone centralizado com sombra sutil de linha bordada
 */
function embroideredPatch(bg1, bg2, rim, fgSvg) {
  return svgUri(`
    <defs>
      <radialGradient id="b" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </radialGradient>
      <pattern id="tw" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="4" stroke="#ffffff" stroke-opacity="0.11" stroke-width="1"/>
        <line x1="2" y1="0" x2="2" y2="4" stroke="#000000" stroke-opacity="0.12" stroke-width="0.9"/>
      </pattern>
    </defs>
    <circle cx="24" cy="24" r="22.5" fill="url(#b)"/>
    <circle cx="24" cy="24" r="22.5" fill="url(#tw)"/>
    <circle cx="24" cy="24" r="21.4" fill="none" stroke="${rim}" stroke-width="3.2"/>
    <circle cx="24" cy="24" r="21.4" fill="none" stroke="rgba(0,0,0,0.22)" stroke-width="3.2" stroke-dasharray="1.8 2.4"/>
    <circle cx="24" cy="24" r="18" fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="1" stroke-dasharray="2.4 2.2" stroke-linecap="round"/>
    <g transform="translate(0.7, 0.9)" opacity="0.32">${fgSvg}</g>
    <g>${fgSvg}</g>
  `);
}

/** Atalho para patch bordado com glifo tipográfico/símbolo nítido (ideal para signos e ícones simples). */
const glyphPatch = (bg1, bg2, rim, glyph, color = '#fff7ed', size = 21) =>
  embroideredPatch(
    bg1,
    bg2,
    rim,
    `<text x="24" y="${24 + Math.round(size * 0.34)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${size}" font-weight="800" fill="${color}">${escXml(glyph)}</text>`
  );

/**
 * Escudo esportivo estilizado com acabamento de patch bordado circular.
 */
function buildTeamCrest({ c1, c2, c3 = '#ffffff', pattern = 'vstripes', abbr = '', star = '' }) {
  const uid = normKey(abbr || c1).replace(/\s+/g, '') || 'tm';
  let fillLayer = `<rect x="8" y="7" width="32" height="34" fill="${c1}"/>`;
  if (pattern === 'vstripes') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="34" fill="${c1}"/>
      <rect x="14" y="7" width="6" height="34" fill="${c2}"/>
      <rect x="28" y="7" width="6" height="34" fill="${c2}"/>`;
  } else if (pattern === 'hstripes') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="34" fill="${c1}"/>
      <rect x="8" y="14" width="32" height="6" fill="${c2}"/>
      <rect x="8" y="27" width="32" height="6" fill="${c2}"/>`;
  } else if (pattern === 'sash') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="34" fill="${c1}"/>
      <polygon points="8,33 32,7 40,7 40,15 16,41 8,41" fill="${c2}"/>`;
  } else if (pattern === 'tricolor-h') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="11" fill="${c1}"/>
      <rect x="8" y="18" width="32" height="11" fill="${c2}"/>
      <rect x="8" y="29" width="32" height="12" fill="${c3}"/>`;
  } else if (pattern === 'tricolor-v') {
    fillLayer = `
      <rect x="8" y="7" width="11" height="34" fill="${c1}"/>
      <rect x="19" y="7" width="10" height="34" fill="${c2}"/>
      <rect x="29" y="7" width="11" height="34" fill="${c3}"/>`;
  } else if (pattern === 'half') {
    fillLayer = `
      <rect x="8" y="7" width="16" height="34" fill="${c1}"/>
      <rect x="24" y="7" width="16" height="34" fill="${c2}"/>`;
  } else if (pattern === 'band') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="34" fill="${c1}"/>
      <rect x="8" y="18" width="32" height="11" fill="${c2}"/>`;
  } else if (pattern === 'circle') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="34" fill="${c1}"/>
      <circle cx="24" cy="24" r="10.5" fill="${c2}" stroke="${c3}" stroke-width="1.8"/>`;
  } else if (pattern === 'diamond') {
    fillLayer = `
      <rect x="8" y="7" width="32" height="34" fill="${c1}"/>
      <polygon points="24,11 36,24 24,37 12,24" fill="${c2}"/>
      <circle cx="24" cy="24" r="5.5" fill="${c3}"/>`;
  }

  const starEl = star
    ? `<polygon points="24,9.5 25.4,13 29.2,13.3 26.3,15.7 27.2,19.4 24,17.3 20.8,19.4 21.7,15.7 18.8,13.3 22.6,13" fill="${star}"/>`
    : '';
  const labelPill = abbr
    ? `<rect x="11" y="19" width="26" height="11.5" rx="4.5" fill="rgba(5,8,12,0.78)"/>
       <text x="24" y="27.4" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${abbr.length > 3 ? '7.6' : '9'}" font-weight="800" letter-spacing="0.4" fill="#ffffff">${escXml(abbr)}</text>`
    : '';

  const shieldPath = 'M24 7.5 L37.5 12 V23.5 C37.5 31.2 32 37 24 40.5 C16 37 10.5 31.2 10.5 23.5 V12 Z';
  return embroideredPatch(
    '#242b38',
    '#10131a',
    '#e2e8f0',
    `<defs><clipPath id="sc_${uid}"><path d="${shieldPath}"/></clipPath></defs>
     <g clip-path="url(#sc_${uid})">${fillLayer}</g>
     ${starEl}
     ${labelPill}
     <path d="${shieldPath}" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="1.6"/>`
  );
}

/** Catálogo embutido de escudos de times (Brasil + Mundo). */
export const TEAM_CATALOG = [
  // Brasil
  { id: 'flamengo', name: 'Flamengo', group: 'Brasil', tone: 'rose', abbr: 'CRF', c1: '#c8102e', c2: '#111111', c3: '#ffffff', pattern: 'hstripes' },
  { id: 'palmeiras', name: 'Palmeiras', group: 'Brasil', tone: 'emerald', abbr: 'SEP', c1: '#006437', c2: '#ffffff', c3: '#006437', pattern: 'circle', star: '#fbbf24' },
  { id: 'corinthians', name: 'Corinthians', group: 'Brasil', tone: 'slate', abbr: 'SCCP', c1: '#141414', c2: '#ffffff', c3: '#d92626', pattern: 'half' },
  { id: 'sao-paulo', name: 'São Paulo', group: 'Brasil', tone: 'rose', abbr: 'SPFC', c1: '#d11920', c2: '#ffffff', c3: '#111111', pattern: 'tricolor-h' },
  { id: 'santos', name: 'Santos', group: 'Brasil', tone: 'slate', abbr: 'SFC', c1: '#ffffff', c2: '#141414', c3: '#fbbf24', pattern: 'vstripes', star: '#fbbf24' },
  { id: 'vasco', name: 'Vasco', group: 'Brasil', tone: 'slate', abbr: 'CRVG', c1: '#141414', c2: '#ffffff', c3: '#d92626', pattern: 'sash' },
  { id: 'fluminense', name: 'Fluminense', group: 'Brasil', tone: 'rose', abbr: 'FFC', c1: '#7a1c28', c2: '#ffffff', c3: '#00613c', pattern: 'tricolor-v' },
  { id: 'botafogo', name: 'Botafogo', group: 'Brasil', tone: 'slate', abbr: 'BFR', c1: '#141414', c2: '#2d2d2d', c3: '#ffffff', pattern: 'solid', star: '#ffffff' },
  { id: 'gremio', name: 'Grêmio', group: 'Brasil', tone: 'sky', abbr: 'FBPA', c1: '#0d80bf', c2: '#111111', c3: '#ffffff', pattern: 'tricolor-h' },
  { id: 'internacional', name: 'Internacional', group: 'Brasil', tone: 'rose', abbr: 'SCI', c1: '#d61f26', c2: '#ffffff', c3: '#d61f26', pattern: 'circle' },
  { id: 'atletico-mg', name: 'Atlético-MG', group: 'Brasil', tone: 'slate', abbr: 'CAM', c1: '#111111', c2: '#ffffff', c3: '#fbbf24', pattern: 'vstripes', star: '#fbbf24' },
  { id: 'cruzeiro', name: 'Cruzeiro', group: 'Brasil', tone: 'sky', abbr: 'CEC', c1: '#003da5', c2: '#1d63dc', c3: '#ffffff', pattern: 'circle', star: '#ffffff' },
  { id: 'bahia', name: 'Bahia', group: 'Brasil', tone: 'sky', abbr: 'ECB', c1: '#0056a4', c2: '#ffffff', c3: '#e11d48', pattern: 'tricolor-h' },
  { id: 'fortaleza', name: 'Fortaleza', group: 'Brasil', tone: 'sky', abbr: 'FEC', c1: '#004fa3', c2: '#ffffff', c3: '#dc2626', pattern: 'tricolor-h' },
  { id: 'athletico-pr', name: 'Athletico-PR', group: 'Brasil', tone: 'rose', abbr: 'CAP', c1: '#c8102e', c2: '#111111', c3: '#ffffff', pattern: 'sash' },
  { id: 'sport', name: 'Sport', group: 'Brasil', tone: 'rose', abbr: 'SCR', c1: '#c8102e', c2: '#111111', c3: '#fbbf24', pattern: 'hstripes', star: '#fbbf24' },
  { id: 'vitoria', name: 'Vitória', group: 'Brasil', tone: 'rose', abbr: 'ECV', c1: '#cc1622', c2: '#121212', c3: '#ffffff', pattern: 'hstripes' },
  { id: 'ceara', name: 'Ceará', group: 'Brasil', tone: 'slate', abbr: 'CSC', c1: '#111111', c2: '#ffffff', c3: '#ffffff', pattern: 'vstripes' },
  { id: 'coritiba', name: 'Coritiba', group: 'Brasil', tone: 'emerald', abbr: 'CFC', c1: '#006b3f', c2: '#ffffff', c3: '#006b3f', pattern: 'band' },
  { id: 'goias', name: 'Goiás', group: 'Brasil', tone: 'emerald', abbr: 'GEC', c1: '#006837', c2: '#15803d', c3: '#ffffff', pattern: 'circle' },
  { id: 'bragantino', name: 'Bragantino', group: 'Brasil', tone: 'rose', abbr: 'RBB', c1: '#ffffff', c2: '#d61f26', c3: '#fbbf24', pattern: 'band' },
  { id: 'juventude', name: 'Juventude', group: 'Brasil', tone: 'emerald', abbr: 'ECJ', c1: '#00843d', c2: '#ffffff', c3: '#00843d', pattern: 'vstripes' },
  { id: 'remo', name: 'Remo', group: 'Brasil', tone: 'sky', abbr: 'CR', c1: '#0c2340', c2: '#1d4ed8', c3: '#ffffff', pattern: 'solid' },
  { id: 'paysandu', name: 'Paysandu', group: 'Brasil', tone: 'sky', abbr: 'PSC', c1: '#009fe3', c2: '#ffffff', c3: '#009fe3', pattern: 'vstripes' },
  { id: 'brasil', name: 'Seleção Brasileira', group: 'Brasil', tone: 'amber', abbr: 'BRA', c1: '#009c3b', c2: '#ffdf00', c3: '#002776', pattern: 'diamond' },
  // Mundo
  { id: 'real-madrid', name: 'Real Madrid', group: 'Mundo', tone: 'amber', abbr: 'RMA', c1: '#f8fafc', c2: '#2563eb', c3: '#fbbf24', pattern: 'sash', star: '#fbbf24' },
  { id: 'barcelona', name: 'Barcelona', group: 'Mundo', tone: 'rose', abbr: 'FCB', c1: '#004d98', c2: '#a50044', c3: '#fbbf24', pattern: 'vstripes' },
  { id: 'man-city', name: 'Manchester City', group: 'Mundo', tone: 'sky', abbr: 'MCI', c1: '#6cabdd', c2: '#ffffff', c3: '#1c2c5b', pattern: 'circle' },
  { id: 'liverpool', name: 'Liverpool', group: 'Mundo', tone: 'rose', abbr: 'LFC', c1: '#c8102e', c2: '#00b2a9', c3: '#fbbf24', pattern: 'solid', star: '#fbbf24' },
  { id: 'arsenal', name: 'Arsenal', group: 'Mundo', tone: 'rose', abbr: 'AFC', c1: '#ef0107', c2: '#063672', c3: '#fbbf24', pattern: 'half' },
  { id: 'chelsea', name: 'Chelsea', group: 'Mundo', tone: 'sky', abbr: 'CFC', c1: '#034694', c2: '#ffffff', c3: '#fbbf24', pattern: 'circle' },
  { id: 'psg', name: 'PSG', group: 'Mundo', tone: 'sky', abbr: 'PSG', c1: '#004170', c2: '#da291c', c3: '#ffffff', pattern: 'circle' },
  { id: 'bayern', name: 'Bayern de Munique', group: 'Mundo', tone: 'rose', abbr: 'FCB', c1: '#dc052d', c2: '#0066b2', c3: '#ffffff', pattern: 'circle' },
  { id: 'milan', name: 'Milan', group: 'Mundo', tone: 'rose', abbr: 'ACM', c1: '#fb090b', c2: '#111111', c3: '#ffffff', pattern: 'vstripes' },
  { id: 'inter', name: 'Inter de Milão', group: 'Mundo', tone: 'sky', abbr: 'INT', c1: '#010e80', c2: '#111111', c3: '#fbbf24', pattern: 'vstripes' },
  { id: 'juventus', name: 'Juventus', group: 'Mundo', tone: 'slate', abbr: 'JUV', c1: '#111111', c2: '#ffffff', c3: '#ffffff', pattern: 'vstripes' },
  { id: 'boca', name: 'Boca Juniors', group: 'Mundo', tone: 'amber', abbr: 'CABJ', c1: '#003580', c2: '#f3b229', c3: '#ffffff', pattern: 'band' },
  { id: 'river', name: 'River Plate', group: 'Mundo', tone: 'rose', abbr: 'CARP', c1: '#ffffff', c2: '#e11d48', c3: '#111111', pattern: 'sash' }
].map((t) => ({ ...t, image: buildTeamCrest(t) }));

const TRAIT_ART_ENTRIES = [
  // Neuro & PCD
  ['Autismo (TEA)', embroideredPatch('#3b82f6', '#4c1d95', '#facc15', '<defs><linearGradient id="inf" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#38bdf8"/><stop offset="35%" stop-color="#4ade80"/><stop offset="68%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#fb7185"/></linearGradient></defs><path d="M14 24c0-4 3.4-6.5 6.8-4.2L24 22l3.2-2.2c3.4-2.3 6.8.2 6.8 4.2s-3.4 6.5-6.8 4.2L24 26l-3.2 2.2C17.4 30.5 14 28 14 24z" fill="none" stroke="url(#inf)" stroke-width="4" stroke-linecap="round"/>')],
  ['TDAH', embroideredPatch('#0ea5e9', '#0f766e', '#fde047', '<polygon points="27,10 14,26 23,26 20,38 34,22 25,22" fill="#fef08a" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/>')],
  ['PCD', embroideredPatch('#2563eb', '#1e3a8a', '#93c5fd', '<circle cx="24" cy="14" r="3.4" fill="#fff"/><path d="M16 20h16M24 20v7m0 0l-5.5 8m5.5-8l5.5 8" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['Altas Habilidades', embroideredPatch('#9333ea', '#831843', '#fde047', '<polygon points="24,10 28.5,19.5 38,24 28.5,28.5 24,38 19.5,28.5 10,24 19.5,19.5" fill="#fde047"/>')],
  ['Dislexia', embroideredPatch('#0d9488', '#075985', '#99f6e4', '<path d="M12 16c4.5-2 9-2 12 0v18c-3-2-7.5-2-12 0V16zm24 0c-4.5-2-9-2-12 0v18c3-2 7.5-2 12 0V16z" fill="none" stroke="#f0fdfa" stroke-width="2.6" stroke-linejoin="round"/>')],
  ['Sensibilidade sensorial', embroideredPatch('#6366f1', '#581c87', '#c4b5fd', '<circle cx="24" cy="24" r="4" fill="#fff"/><path d="M17 17a10 10 0 0 0 0 14M31 17a10 10 0 0 1 0 14M13 13a15 15 0 0 0 0 22M35 13a15 15 0 0 1 0 22" fill="none" stroke="#e9d5ff" stroke-width="2.2" stroke-linecap="round"/>')],
  ['Baixa visão', embroideredPatch('#0284c7', '#115e59', '#7dd3fc', '<path d="M10 24s5.5-8.5 14-8.5S38 24 38 24s-5.5 8.5-14 8.5S10 24 10 24z" fill="none" stroke="#fff" stroke-width="2.6"/><circle cx="24" cy="24" r="4.5" fill="#7dd3fc"/>')],
  ['Libras / Surdez', embroideredPatch('#3b82f6', '#312e81', '#fde68a', '<path d="M16 26c0-6 2.5-11 8-11s8 5 8 11-3.5 9-8 9-8-3-8-9z" fill="#fde68a"/><path d="M19 22l4.5 4.5 6-7" fill="none" stroke="#1e3a8a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['Ansiedade', embroideredPatch('#7c3aed', '#3730a3', '#a5b4fc', '<path d="M11 26c3-7 6 7 9 0s6 7 9 0 6 7 8 0" fill="none" stroke="#e0e7ff" stroke-width="3" stroke-linecap="round"/>')],
  ['Dor crônica', embroideredPatch('#be185d', '#881337', '#fda4af', '<path d="M24 36s-11-6.8-11-14a6 6 0 0 1 11-3.5A6 6 0 0 1 35 22c0 7.2-11 14-11 14z" fill="#ffe4e6"/><path d="M24 18v9M19.5 22.5h9" stroke="#be123c" stroke-width="2.6" stroke-linecap="round"/>')],

  // Personalidade (20)
  ['Criativo', embroideredPatch('#a855f7', '#9d174d', '#fde68a', '<circle cx="24" cy="24" r="12" fill="#fef3c7"/><circle cx="19" cy="19" r="2.6" fill="#ef4444"/><circle cx="28" cy="18" r="2.6" fill="#3b82f6"/><circle cx="30" cy="26" r="2.6" fill="#22c55e"/><circle cx="20" cy="29" r="2.6" fill="#f59e0b"/>')],
  ['Introvertido', embroideredPatch('#4338ca', '#1e1b4b', '#c7d2fe', '<path d="M29 15a10 10 0 1 0 3 18 8.2 8.2 0 1 1-3-18z" fill="#fde68a"/>')],
  ['Extrovertido', embroideredPatch('#f97316', '#b45309', '#fef08a', '<circle cx="24" cy="24" r="7" fill="#fef08a"/><path d="M24 10v4M24 34v4M10 24h4M34 24h4M14 14l3 3M31 31l3 3M34 14l-3 3M17 31l-3 3" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>')],
  ['Ambivertido', embroideredPatch('#6366f1', '#b45309', '#fde68a', '<circle cx="24" cy="24" r="11" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M24 13a11 11 0 0 0 0 22z" fill="#fef08a"/>')],
  ['Curioso', embroideredPatch('#06b6d4', '#1e3a8a', '#bae6fd', '<circle cx="21" cy="21" r="8" fill="none" stroke="#fff" stroke-width="3"/><path d="M27 27l8 8" stroke="#fde047" stroke-width="3.6" stroke-linecap="round"/>')],
  ['Empático', embroideredPatch('#f43f5e', '#9d174d', '#fbcfe8', '<path d="M24 36s-11-6.8-11-14a6 6 0 0 1 11-3.5A6 6 0 0 1 35 22c0 7.2-11 14-11 14z" fill="#ffe4e6"/>')],
  ['Perfeccionista', embroideredPatch('#0d9488', '#1d4ed8', '#99f6e4', '<circle cx="24" cy="24" r="12" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M18 24.5l4 4 8-8.5" fill="none" stroke="#5eead4" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['Protetor', embroideredPatch('#2563eb', '#0f766e', '#93c5fd', '<path d="M24 10l12 4.5v9c0 6.5-5 11.5-12 14-7-2.5-12-7.5-12-14v-9L24 10z" fill="#dbeafe"/><path d="M24 16v15" stroke="#1d4ed8" stroke-width="2.6" stroke-linecap="round"/>')],
  ['Caseiro', embroideredPatch('#10b981', '#065f46', '#fde68a', '<path d="M11 24l13-11 13 11v12H11V24z" fill="#fef3c7"/><rect x="20" y="26" width="8" height="10" rx="2" fill="#0f766e"/>')],
  ['Aventureiro', embroideredPatch('#059669', '#0369a1', '#6ee7b7', '<polygon points="9,35 20,16 27,27 32,20 39,35" fill="#ecfdf5"/><polygon points="20,16 24,23 16,23" fill="#6ee7b7"/>')],
  ['Noturno', embroideredPatch('#312e81', '#0f172a', '#fde047', '<path d="M28 14a10 10 0 1 0 4 18 8 8 0 1 1-4-18z" fill="#e0e7ff"/><circle cx="31" cy="15" r="1.8" fill="#fde047"/><circle cx="34" cy="21" r="1.3" fill="#fde047"/>')],
  ['Matutino', embroideredPatch('#fb923c', '#0ea5e9', '#fef08a', '<path d="M10 30h28" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M15 30a9 9 0 0 1 18 0" fill="#fef08a"/>')],
  ['Sonhador', embroideredPatch('#8b5cf6', '#ec4899', '#e9d5ff', '<path d="M15 30a6 6 0 0 1 1-11.9 8 8 0 0 1 15.2-2.2A5.5 5.5 0 0 1 32 30H15z" fill="#f5f3ff"/>')],
  ['Calmo', embroideredPatch('#0ea5e9', '#0f766e', '#bae6fd', '<path d="M12 24c4-5 8 5 12 0s8 5 12 0M12 31c4-5 8 5 12 0s8 5 12 0" fill="none" stroke="#e0f2fe" stroke-width="2.6" stroke-linecap="round"/>')],
  ['Intenso', embroideredPatch('#ef4444', '#7f1d1d', '#fde047', '<path d="M24 10c2 6 9 9 9 17a9 9 0 1 1-18 0c0-5 3-8 5-11 0 4 2 5 4 5 0-4 0-8 0-11z" fill="#fbbf24"/>')],
  ['Bem-humorado', embroideredPatch('#f59e0b', '#d97706', '#fef08a', '<circle cx="24" cy="24" r="12" fill="#fef08a"/><circle cx="19.5" cy="21" r="1.8" fill="#78350f"/><circle cx="28.5" cy="21" r="1.8" fill="#78350f"/><path d="M18 27q6 6 12 0" fill="none" stroke="#78350f" stroke-width="2.4" stroke-linecap="round"/>')],
  ['Organizado', embroideredPatch('#14b8a6', '#1e40af', '#99f6e4', '<rect x="13" y="13" width="22" height="22" rx="4" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M18 20h12M18 25h12M18 30h8" stroke="#5eead4" stroke-width="2.4" stroke-linecap="round"/>')],
  ['Leal', embroideredPatch('#3b82f6', '#1d4ed8', '#fde68a', '<polygon points="24,11 27.8,19.4 37,20.4 30,26.8 32,36 24,31.2 16,36 18,26.8 11,20.4 20.2,19.4" fill="#fde68a"/>')],
  ['Romântico', embroideredPatch('#ec4899', '#9d174d', '#fbcfe8', '<path d="M24 35s-10-6.2-10-12.8a5.5 5.5 0 0 1 10-3.2 5.5 5.5 0 0 1 10 3.2C34 28.8 24 35 24 35z" fill="#fbcfe8"/><circle cx="19" cy="19" r="1.6" fill="#fff"/>')],
  ['Independente', embroideredPatch('#475569', '#0f172a', '#cbd5e1', '<polygon points="24,11 29,24 24,37 19,24" fill="#e2e8f0"/><circle cx="24" cy="24" r="3" fill="#38bdf8"/>')],

  // Hobbies & Arte (16)
  ['Gamer', embroideredPatch('#6366f1', '#312e81', '#5eead4', '<rect x="10" y="17" width="28" height="14" rx="7" fill="#0f172a" stroke="#e2e8f0" stroke-width="2"/><path d="M17 20.5v7M13.5 24h7" stroke="#40eac4" stroke-width="2.4" stroke-linecap="round"/><circle cx="30" cy="22" r="1.7" fill="#fb7185"/><circle cx="33" cy="26" r="1.7" fill="#38bdf8"/>')],
  ['Geek', embroideredPatch('#06b6d4', '#3730a3', '#a5f3fc', '<polygon points="24,10 36,17 36,31 24,38 12,31 12,17" fill="none" stroke="#e0f2fe" stroke-width="2.5"/><text x="24" y="28" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="#fde047">20</text>')],
  ['Otaku', embroideredPatch('#ec4899', '#be185d', '#fbcfe8', '<circle cx="24" cy="24" r="4" fill="#fde047"/><circle cx="24" cy="15" r="5" fill="#fbcfe8"/><circle cx="32.5" cy="21.2" r="5" fill="#fbcfe8"/><circle cx="29.2" cy="31" r="5" fill="#fbcfe8"/><circle cx="18.8" cy="31" r="5" fill="#fbcfe8"/><circle cx="15.5" cy="21.2" r="5" fill="#fbcfe8"/>')],
  ['Leitor', embroideredPatch('#2563eb', '#1e3a8a', '#bfdbfe', '<path d="M11 15h10a3.5 3.5 0 0 1 3 1.5 3.5 3.5 0 0 1 3-1.5h10v19H27a3.5 3.5 0 0 0-3 1.5 3.5 3.5 0 0 0-3-1.5H11V15z" fill="#eff6ff"/><path d="M24 16.5v19" stroke="#1d4ed8" stroke-width="2"/>')],
  ['Cinéfilo', embroideredPatch('#334155', '#0f172a', '#fbbf24', '<rect x="12" y="18" width="24" height="16" rx="3" fill="#f8fafc"/><path d="M12 18l24-4v5l-24 4v-5z" fill="#fbbf24"/>')],
  ['Séries', embroideredPatch('#7c3aed', '#1e1b4b', '#c4b5fd', '<rect x="11" y="14" width="26" height="18" rx="3" fill="#0f172a" stroke="#e2e8f0" stroke-width="2.2"/><polygon points="21,19 29,23 21,27" fill="#a78bfa"/><path d="M18 35h12" stroke="#e2e8f0" stroke-width="2.4" stroke-linecap="round"/>')],
  ['Amante de música', embroideredPatch('#db2777', '#581c87', '#f9a8d4', '<path d="M19 32V16l15-3v15" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15.5" cy="32" r="3.8" fill="#f9a8d4"/><circle cx="30.5" cy="28.5" r="3.8" fill="#f9a8d4"/>')],
  ['Toca instrumento', embroideredPatch('#b45309', '#78350f', '#fde68a', '<circle cx="20" cy="29" r="7" fill="#fbbf24"/><circle cx="20" cy="29" r="2.5" fill="#78350f"/><path d="M25 24l9-10" stroke="#fef3c7" stroke-width="3.2" stroke-linecap="round"/>')],
  ['Artista', embroideredPatch('#9333ea', '#e11d48', '#fde68a', '<path d="M14 34l5-12 14-10 3 3-10 14-12 5z" fill="#fde68a"/><circle cx="16" cy="32" r="2.8" fill="#fb7185"/>')],
  ['Fotografia', embroideredPatch('#0f766e', '#0f172a', '#99f6e4', '<rect x="11" y="17" width="26" height="17" rx="4" fill="#f8fafc"/><circle cx="24" cy="25.5" r="5" fill="#0f172a" stroke="#2dd4bf" stroke-width="2"/><rect x="18" y="13" width="12" height="4" rx="1.5" fill="#f8fafc"/>')],
  ['Escrita', embroideredPatch('#4338ca', '#1e293b', '#e0e7ff', '<path d="M15 33L29 12l4 4L19 35l-6 1 2-3z" fill="#fef3c7"/>')],
  ['Cozinheiro', embroideredPatch('#ea580c', '#9a3412', '#fed7aa', '<circle cx="21" cy="26" r="8.5" fill="#1f2937" stroke="#fef3c7" stroke-width="2.2"/><path d="M28 20l8-6" stroke="#fef3c7" stroke-width="3.2" stroke-linecap="round"/><circle cx="21" cy="26" r="3" fill="#fbbf24"/>')],
  ['Gastrônomo', embroideredPatch('#dc2626', '#7f1d1d', '#fde68a', '<path d="M15 26h18v8a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4v-8z" fill="#fff"/><path d="M15 24a5 5 0 0 1 1.5-9.5 6.5 6.5 0 0 1 15 0A5 5 0 0 1 33 24z" fill="#fde68a"/>')],
  ['Artesanato', embroideredPatch('#db2777', '#0f766e', '#fbcfe8', '<circle cx="24" cy="24" r="10" fill="#fde68a"/><path d="M16 19l16 10M16 29l16-10M24 14v20" stroke="#db2777" stroke-width="1.8" stroke-linecap="round"/>')],
  ['Jardinagem', embroideredPatch('#15803d', '#064e3b', '#86efac', '<path d="M24 36V22" stroke="#86efac" stroke-width="3" stroke-linecap="round"/><path d="M24 25c-7 0-11-4-11-9 7 0 11 4 11 9zm0-3c7 0 11-4 11-9-7 0-11 4-11 9z" fill="#bbf7d0"/>')],
  ['Viajante', embroideredPatch('#0284c7', '#1e3a8a', '#bae6fd', '<path d="M12 27l24-10-10 24-3-10-11-4z" fill="#f0f9ff"/>')],

  // Estilo & Sabores (14)
  ['Café', embroideredPatch('#92400e', '#451a03', '#fde68a', '<path d="M13 20h16v9a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7v-9z" fill="#fef3c7"/><path d="M29 22h3a3.5 3.5 0 0 1 0 7h-3" fill="none" stroke="#fef3c7" stroke-width="2.6"/>')],
  ['Chá', embroideredPatch('#059669', '#064e3b', '#a7f3d0', '<path d="M12 21h20v7a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8v-7z" fill="#d1fae5"/><path d="M32 23h2.5a3 3 0 0 1 0 6H32" fill="none" stroke="#d1fae5" stroke-width="2.4"/>')],
  ['Matcha', embroideredPatch('#65a30d', '#365314', '#ecfccb', '<circle cx="24" cy="24" r="11" fill="#ecfccb"/><circle cx="24" cy="24" r="8" fill="#65a30d"/>')],
  ['Doces', embroideredPatch('#ec4899', '#831843', '#fbcfe8', '<path d="M14 25h20l-2 11H16l-2-11z" fill="#fde68a"/><path d="M13 25a6 6 0 0 1 4-8 6.5 6.5 0 0 1 14 0 6 6 0 0 1 4 8H13z" fill="#fbcfe8"/><circle cx="24" cy="13" r="2.6" fill="#ef4444"/>')],
  ['Picante', embroideredPatch('#dc2626', '#7f1d1d', '#fde047', '<path d="M29 14c1 11-5 20-16 21 3-8 6-14 16-21z" fill="#ef4444" stroke="#fff" stroke-width="1.6"/><path d="M29 14l4-3" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round"/>')],
  ['Vegano', embroideredPatch('#16a34a', '#14532d', '#bbf7d0', '<path d="M13 35c0-15 9-23 22-23 0 13-8 23-22 23z" fill="#dcfce7"/><path d="M13 35l15-15" stroke="#15803d" stroke-width="2.6" stroke-linecap="round"/>')],
  ['Vegetariano', embroideredPatch('#65a30d', '#365314', '#d9f99d', '<path d="M24 36V20M24 25c-6.5 0-10-4-10-9 6.5 0 10 4 10 9zm0-4c6.5 0 10-4 10-9-6.5 0-10 4-10 9z" fill="#ecfccb" stroke="#365314" stroke-width="1.6"/>')],
  ['Fitness', embroideredPatch('#0d9488', '#0f172a', '#5eead4', '<path d="M11 24h26" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/><rect x="12" y="17" width="4.5" height="14" rx="1.8" fill="#5eead4"/><rect x="31.5" y="17" width="4.5" height="14" rx="1.8" fill="#5eead4"/>')],
  ['Corrida', embroideredPatch('#ea580c', '#1e293b', '#fdba74', '<circle cx="29" cy="14" r="3" fill="#fff"/><path d="M16 32l6-8 5 4 6-6M22 24l-5-4-4 3" fill="none" stroke="#fdba74" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['Yoga', embroideredPatch('#8b5cf6', '#312e81', '#ddd6fe', '<circle cx="24" cy="15" r="3.2" fill="#fde68a"/><path d="M13 31c4-4 8-5 11-11 3 6 7 7 11 11-4 2-8 2-11 2s-7 0-11-2z" fill="#ddd6fe"/>')],
  ['Ciclismo', embroideredPatch('#0284c7', '#0c4a6e', '#7dd3fc', '<circle cx="15" cy="29" r="5.5" fill="none" stroke="#fff" stroke-width="2.4"/><circle cx="33" cy="29" r="5.5" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M15 29l6-10h7l5 10M21 19l4 10h8" fill="none" stroke="#7dd3fc" stroke-width="2.2" stroke-linejoin="round"/>')],
  ['Natureza', embroideredPatch('#15803d', '#064e3b', '#86efac', '<polygon points="24,10 12,28 36,28" fill="#bbf7d0"/><rect x="22" y="28" width="4" height="8" rx="1" fill="#fde68a"/>')],
  ['Praia', embroideredPatch('#0ea5e9', '#0369a1', '#fde047', '<path d="M10 31c4-3 8 3 12 0s8 3 12 0 4 2 4 2v4H10v-6z" fill="#bae6fd"/><circle cx="24" cy="18" r="6" fill="#fde047"/>')],
  ['Montanha', embroideredPatch('#475569', '#0f172a', '#e2e8f0', '<polygon points="9,35 21,14 29,26 33,20 39,35" fill="#e2e8f0"/><polygon points="21,14 25,21 17,21" fill="#38bdf8"/>')],

  // Signos (12)
  ['Áries', glyphPatch('#dc2626', '#7f1d1d', '#fca5a5', '♈', '#fef2f2', 22)],
  ['Touro', glyphPatch('#15803d', '#14532d', '#86efac', '♉', '#f0fdf4', 22)],
  ['Gêmeos', glyphPatch('#f59e0b', '#92400e', '#fde68a', '♊', '#fffbeb', 22)],
  ['Câncer', glyphPatch('#0ea5e9', '#0c4a6e', '#7dd3fc', '♋', '#f0f9ff', 22)],
  ['Leão', glyphPatch('#ea580c', '#7c2d12', '#fdba74', '♌', '#fff7ed', 22)],
  ['Virgem', glyphPatch('#4d7c0f', '#1a2e05', '#bef264', '♍', '#f7fee7', 22)],
  ['Libra', glyphPatch('#db2777', '#831843', '#f9a8d4', '♎', '#fdf2f8', 22)],
  ['Escorpião', glyphPatch('#9f1239', '#4c0519', '#fda4af', '♏', '#fff1f2', 22)],
  ['Sagitário', glyphPatch('#7c3aed', '#4c1d95', '#c4b5fd', '♐', '#f5f3ff', 22)],
  ['Capricórnio', glyphPatch('#334155', '#0f172a', '#cbd5e1', '♑', '#f8fafc', 22)],
  ['Aquário', glyphPatch('#0284c7', '#1e3a8a', '#93c5fd', '♒', '#eff6ff', 22)],
  ['Peixes', glyphPatch('#0d9488', '#134e4a', '#5eead4', '♓', '#f0fdfa', 22)],

  // Traços de Pet (16)
  ['Brincalhão', embroideredPatch('#f59e0b', '#b45309', '#fef08a', '<circle cx="24" cy="24" r="11" fill="#fef08a"/><path d="M14 19c5 4 15 4 20 0M14 29c5-4 15-4 20 0" fill="none" stroke="#b45309" stroke-width="2.4"/>')],
  ['Carinhoso', embroideredPatch('#ec4899', '#9d174d', '#fbcfe8', '<path d="M24 35s-10-6.2-10-12.8a5.5 5.5 0 0 1 10-3.2 5.5 5.5 0 0 1 10 3.2C34 28.8 24 35 24 35z" fill="#fff"/>')],
  ['Comilão', embroideredPatch('#ea580c', '#9a3412', '#fed7aa', '<path d="M11 26h26l-3.2 9H14.2L11 26z" fill="#fef3c7"/><circle cx="19" cy="21" r="3.2" fill="#fed7aa"/><circle cx="25" cy="19.5" r="3.2" fill="#fed7aa"/><circle cx="30" cy="22" r="2.8" fill="#fed7aa"/>')],
  ['Medo de fogos', embroideredPatch('#7c3aed', '#be123c', '#fde047', '<polygon points="24,10 27,19 36,16 30,23 38,27 29,28 30,37 24,30 18,37 19,28 10,27 18,23 12,16 21,19" fill="#fde047"/>')],
  ['Sociável', embroideredPatch('#10b981', '#0f766e', '#a7f3d0', '<circle cx="18" cy="19" r="3" fill="#fff"/><circle cx="30" cy="19" r="3" fill="#fff"/><circle cx="14" cy="25" r="2.5" fill="#fff"/><circle cx="34" cy="25" r="2.5" fill="#fff"/><ellipse cx="24" cy="30" rx="7.5" ry="5.5" fill="#d1fae5"/>')],
  ['Dorminhoco', embroideredPatch('#3730a3', '#1e1b4b', '#fde68a', '<text x="24" y="29" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="800" fill="#fde68a">Zzz</text>')],
  ['Vocal', embroideredPatch('#0891b2', '#1e40af', '#7dd3fc', '<path d="M12 20h6l9-7v22l-9-7h-6v-8z" fill="#fff"/><path d="M32 18a7 7 0 0 1 0 12" fill="none" stroke="#7dd3fc" stroke-width="2.6" stroke-linecap="round"/>')],
  ['Energético', embroideredPatch('#f59e0b', '#dc2626', '#fef08a', '<polygon points="26,10 14,26 23,26 20,38 34,22 25,22" fill="#fef08a"/>')],
  ['Tímido', embroideredPatch('#6366f1', '#312e81', '#c7d2fe', '<circle cx="24" cy="25" r="10" fill="#e0e7ff"/><circle cx="20" cy="24" r="1.6" fill="#312e81"/><circle cx="28" cy="24" r="1.6" fill="#312e81"/>')],
  ['Ciumento', embroideredPatch('#be185d', '#4c0519', '#fda4af', '<path d="M24 35s-10-6.2-10-12.8a5.5 5.5 0 0 1 10-3.2 5.5 5.5 0 0 1 10 3.2C34 28.8 24 35 24 35z" fill="#fda4af"/>')],
  ['Ama passear', embroideredPatch('#059669', '#065f46', '#fde68a', '<circle cx="18" cy="19" r="2.8" fill="#fef3c7"/><circle cx="30" cy="19" r="2.8" fill="#fef3c7"/><ellipse cx="24" cy="28" rx="6.5" ry="5" fill="#fef3c7"/><path d="M14 36h20" stroke="#fde68a" stroke-width="2.4" stroke-linecap="round"/>')],
  ['PCD / Cuidado especial', embroideredPatch('#be123c', '#881337', '#fda4af', '<path d="M24 36s-11-6.8-11-14a6 6 0 0 1 11-3.5A6 6 0 0 1 35 22c0 7.2-11 14-11 14z" fill="#ffe4e6"/><path d="M24 18v9M19.5 22.5h9" stroke="#be123c" stroke-width="2.6" stroke-linecap="round"/>')]
];

export const BADGE_ART_MAP = Object.fromEntries(TRAIT_ART_ENTRIES.map(([k, v]) => [normKey(k), v]));

const TEAM_BY_ID = Object.fromEntries(TEAM_CATALOG.map((t) => [t.id, t]));
const TEAM_BY_NAME = Object.fromEntries(TEAM_CATALOG.map((t) => [normKey(t.name), t]));

const TONE_PALETTE = {
  emerald: ['#10b981', '#065f46', '#a7f3d0'],
  sky: ['#0ea5e9', '#1e3a8a', '#bae6fd'],
  violet: ['#8b5cf6', '#4c1d95', '#ddd6fe'],
  rose: ['#f43f5e', '#881337', '#fecdd3'],
  amber: ['#f59e0b', '#92400e', '#fde68a'],
  pink: ['#ec4899', '#831843', '#fbcfe8'],
  lime: ['#84cc16', '#365314', '#d9f99d'],
  slate: ['#64748b', '#1e293b', '#e2e8f0']
};

/** Patch bordado fallback para medalhas livres sem imagem personalizada. */
export function fallbackBadgeArt(label = '', tone = 'violet') {
  const [c1, c2, rim] = TONE_PALETTE[tone] || TONE_PALETTE.violet;
  const initials = String(label || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase() || '★';
  return glyphPatch(c1, c2, rim, initials, '#ffffff', initials.length > 1 ? 15 : 18);
}

/** Busca um time embutido pelo ID ou nome. */
export function findTeam(idOrName = '') {
  if (!idOrName) return null;
  return TEAM_BY_ID[String(idOrName)] || TEAM_BY_NAME[normKey(idOrName)] || null;
}

/**
 * Resolve a imagem de exibição de qualquer medalha:
 * 1) imagem customizada segura (upload ou URL online),
 * 2) escudo bordado de time (teamId ou nome),
 * 3) arte bordada embutida do catálogo,
 * 4) patch bordado com iniciais na cor da medalha.
 */
export function resolveBadgeArt(badge = {}, safeUrlFn = (u) => u) {
  const custom = badge?.image ? safeUrlFn(badge.image) : '';
  if (custom) return custom;
  const team = findTeam(badge?.teamId) || findTeam(badge?.label);
  if (team) return team.image;
  const builtIn = BADGE_ART_MAP[normKey(badge?.label)];
  if (builtIn) return builtIn;
  return fallbackBadgeArt(badge?.label, badge?.tone);
}
