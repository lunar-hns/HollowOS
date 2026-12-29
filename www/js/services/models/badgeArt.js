/**
 * Artes ilustradas embutidas para Badges (Neurodivergência/PCD, Traços The Sims, Pet, Paixões)
 * e catálogo de Escudos de Times já embutidos (Brasil + Mundo).
 * Gera data URIs SVG leves e 100% offline para renderizar em <img>. Sem DOM nem state.
 */

const svgUri = (body, vb = '0 0 36 36') =>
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
 * Gera escudo esportivo estilizado (SVG) com cores oficiais, padrão (faixas, listras, diagonal, cruz, etc.) e monograma.
 */
function buildTeamCrest({ c1, c2, c3 = '#ffffff', pattern = 'vstripes', abbr = '', star = '' }) {
  const uid = normKey(abbr || c1).replace(/\s+/g, '') || 'tm';
  let fillLayer = `<rect x="4" y="3" width="28" height="30" fill="${c1}"/>`;
  if (pattern === 'vstripes') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <rect x="9.5" y="3" width="5.5" height="30" fill="${c2}"/>
      <rect x="21" y="3" width="5.5" height="30" fill="${c2}"/>`;
  } else if (pattern === 'hstripes') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <rect x="4" y="9" width="28" height="5.5" fill="${c2}"/>
      <rect x="4" y="20" width="28" height="5.5" fill="${c2}"/>`;
  } else if (pattern === 'sash') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <polygon points="4,26 26,3 33,3 33,10 11,33 4,33" fill="${c2}"/>`;
  } else if (pattern === 'tricolor-h') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="10" fill="${c1}"/>
      <rect x="4" y="13" width="28" height="9" fill="${c2}"/>
      <rect x="4" y="22" width="28" height="11" fill="${c3}"/>`;
  } else if (pattern === 'tricolor-v') {
    fillLayer = `
      <rect x="4" y="3" width="9.5" height="30" fill="${c1}"/>
      <rect x="13.5" y="3" width="9" height="30" fill="${c2}"/>
      <rect x="22.5" y="3" width="9.5" height="30" fill="${c3}"/>`;
  } else if (pattern === 'half') {
    fillLayer = `
      <rect x="4" y="3" width="14" height="30" fill="${c1}"/>
      <rect x="18" y="3" width="14" height="30" fill="${c2}"/>`;
  } else if (pattern === 'cross') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <rect x="15" y="3" width="6" height="30" fill="${c2}"/>
      <rect x="4" y="13.5" width="28" height="6" fill="${c2}"/>`;
  } else if (pattern === 'band') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <rect x="4" y="12.5" width="28" height="9.5" fill="${c2}"/>`;
  } else if (pattern === 'circle') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <circle cx="18" cy="17.5" r="9.5" fill="${c2}" stroke="${c3}" stroke-width="1.6"/>`;
  } else if (pattern === 'diamond') {
    fillLayer = `
      <rect x="4" y="3" width="28" height="30" fill="${c1}"/>
      <polygon points="18,6 30,17.5 18,29 6,17.5" fill="${c2}"/>
      <circle cx="18" cy="17.5" r="5" fill="${c3}"/>`;
  }

  const starEl = star
    ? `<polygon points="18,6.2 19.2,9.2 22.4,9.4 19.9,11.4 20.7,14.5 18,12.7 15.3,14.5 16.1,11.4 13.6,9.4 16.8,9.2" fill="${star}"/>`
    : '';
  const textFill = pattern === 'circle' || pattern === 'diamond' ? c1 : c3;
  const labelPill = abbr
    ? `<rect x="7" y="13.2" width="22" height="10.4" rx="4" fill="rgba(5,8,12,0.72)"/>
       <text x="18" y="20.7" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${abbr.length > 3 ? '6.6' : '7.8'}" font-weight="800" letter-spacing="0.4" fill="${textFill === c1 && c1 === '#0a0a0a' ? '#ffffff' : '#ffffff'}">${escXml(abbr)}</text>`
    : '';

  const shieldPath = 'M18 3.2 L30.5 7.4 V17.8 C30.5 24.8 25.4 30 18 33 C10.6 30 5.5 24.8 5.5 17.8 V7.4 Z';
  return svgUri(`
    <defs><clipPath id="sc_${uid}"><path d="${shieldPath}"/></clipPath></defs>
    <g clip-path="url(#sc_${uid})">${fillLayer}</g>
    ${starEl}
    ${labelPill}
    <path d="${shieldPath}" fill="none" stroke="rgba(255,255,255,0.88)" stroke-width="1.6"/>
  `);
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

/** Emblemas ilustrados embutidos para traços, neurodivergências, pets e paixões. */
const iconBadge = (bg1, bg2, fg) => svgUri(`
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
  <rect x="2" y="2" width="32" height="32" rx="10" fill="url(#g)"/>
  ${fg}
`);

const TRAIT_ART_ENTRIES = [
  // Neurodivergência & Acessibilidade
  ['Autismo (TEA)', iconBadge('#1d4ed8', '#7c3aed', '<defs><linearGradient id="inf" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#38bdf8"/><stop offset="35%" stop-color="#4ade80"/><stop offset="68%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#fb7185"/></linearGradient></defs><path d="M11 18c0-3 2.5-5 5-3.2L20 18l-4 3.2C13.5 23 11 21 11 18zm14 0c0 3-2.5 5-5 3.2L16 18l4-3.2C22.5 13 25 15 25 18z" fill="none" stroke="url(#inf)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['TDAH', iconBadge('#0284c7', '#14b8a6', '<polygon points="20,6 10,20 17.5,20 15.5,30 26,16 18.5,16" fill="#fef08a" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/>')],
  ['PCD', iconBadge('#0369a1', '#2563eb', '<circle cx="18" cy="10.5" r="2.7" fill="#fff"/><path d="M12 15.5h12M18 15.5v5.5m0 0l-4 6m4-6l4 6" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="18" r="11" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>')],
  ['Altas Habilidades', iconBadge('#7c3aed', '#db2777', '<polygon points="18,6 21.5,14.5 30,18 21.5,21.5 18,30 14.5,21.5 6,18 14.5,14.5" fill="#fde047"/>')],
  ['Dislexia', iconBadge('#0f766e', '#0284c7', '<path d="M8 12c3.5-1.5 7-1.5 10 0v14c-3-1.5-6.5-1.5-10 0V12zm20 0c-3.5-1.5-7-1.5-10 0v14c3-1.5 6.5-1.5 10 0V12z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>')],
  ['Sensibilidade sensorial', iconBadge('#4f46e5', '#9333ea', '<circle cx="18" cy="18" r="3.5" fill="#fff"/><path d="M12 12a8.5 8.5 0 0 0 0 12M24 12a8.5 8.5 0 0 1 0 12M8.5 8.5a13.5 13.5 0 0 0 0 19M27.5 8.5a13.5 13.5 0 0 1 0 19" fill="none" stroke="#c4b5fd" stroke-width="2" stroke-linecap="round"/>')],
  ['Baixa visão', iconBadge('#0369a1', '#0d9488', '<path d="M6 18s4.5-7 12-7 12 7 12 7-4.5 7-12 7-12-7-12-7z" fill="none" stroke="#fff" stroke-width="2.3"/><circle cx="18" cy="18" r="3.5" fill="#7dd3fc"/>')],
  ['Libras / Surdez', iconBadge('#2563eb', '#6366f1', '<path d="M11 21c0-5 2-9 7-9s7 4 7 9-3 7-7 7-7-2-7-7z" fill="#fde68a"/><path d="M14 17l4 4 5-6" fill="none" stroke="#1e3a8a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>')],

  // Traços The Sims
  ['Criativo', iconBadge('#9333ea', '#ec4899', '<circle cx="18" cy="18" r="10" fill="#fef3c7"/><circle cx="14" cy="14" r="2.2" fill="#ef4444"/><circle cx="21" cy="13" r="2.2" fill="#3b82f6"/><circle cx="23" cy="19" r="2.2" fill="#22c55e"/><circle cx="14" cy="21" r="2.2" fill="#f59e0b"/>')],
  ['Introvertido', iconBadge('#312e81', '#6d28d9', '<path d="M23 11a8.5 8.5 0 1 0 2 14.5A7 7 0 1 1 23 11z" fill="#fde68a"/><circle cx="24" cy="11" r="1.4" fill="#fff"/>')],
  ['Extrovertido', iconBadge('#ea580c', '#f59e0b', '<circle cx="18" cy="18" r="5.5" fill="#fef08a"/><path d="M18 7v3M18 26v3M7 18h3M26 18h3M10.2 10.2l2.1 2.1M23.7 23.7l2.1 2.1M25.8 10.2l-2.1 2.1M12.3 23.7l-2.1 2.1" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>')],
  ['Curioso', iconBadge('#0891b2', '#6366f1', '<circle cx="16" cy="16" r="6.5" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M21 21l6 6" stroke="#fde047" stroke-width="3" stroke-linecap="round"/>')],
  ['Geek', iconBadge('#4338ca', '#06b6d4', '<rect x="7" y="12" width="22" height="12" rx="6" fill="#0f172a" stroke="#fff" stroke-width="1.8"/><path d="M13 15v6M10 18h6" stroke="#40eac4" stroke-width="2" stroke-linecap="round"/><circle cx="23.5" cy="16.5" r="1.3" fill="#fb7185"/><circle cx="25.5" cy="19.5" r="1.3" fill="#fbbf24"/>')],
  ['Amante de música', iconBadge('#be185d', '#7c3aed', '<path d="M14 25V12l12-2v12" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="11.5" cy="25" r="3" fill="#f9a8d4"/><circle cx="23.5" cy="22" r="3" fill="#f9a8d4"/>')],
  ['Gastrônomo', iconBadge('#c2410c', '#dc2626', '<path d="M11 19h14v7a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3v-7z" fill="#fff"/><path d="M11 18a4 4 0 0 1 1-7.8 5 5 0 0 1 12 0A4 4 0 0 1 25 18z" fill="#fde68a"/>')],
  ['Caseiro', iconBadge('#0f766e', '#10b981', '<path d="M7 18l11-9 11 9v10H7V18z" fill="#fef3c7"/><rect x="15" y="20" width="6" height="8" rx="1.5" fill="#0f766e"/>')],
  ['Aventureiro', iconBadge('#047857', '#0284c7', '<polygon points="6,27 15,12 21,21 25,15 30,27" fill="#ecfdf5"/><polygon points="15,12 18,17 12,17" fill="#6ee7b7"/>')],
  ['Leitor', iconBadge('#1d4ed8', '#0284c7', '<path d="M8 11h8a3 3 0 0 1 2 1 3 3 0 0 1 2-1h8v15h-8a3 3 0 0 0-2 1 3 3 0 0 0-2-1H8V11z" fill="#eff6ff"/><path d="M18 12v15" stroke="#1d4ed8" stroke-width="1.8"/>')],
  ['Noturno', iconBadge('#1e1b4b', '#4338ca', '<path d="M22 10a8 8 0 1 0 3 14.2A6.5 6.5 0 1 1 22 10z" fill="#e0e7ff"/><circle cx="24" cy="11" r="1.3" fill="#fde047"/><circle cx="27" cy="15" r="1" fill="#fde047"/>')],
  ['Empático', iconBadge('#e11d48', '#ec4899', '<path d="M18 28s-9-5.6-9-12a5.2 5.2 0 0 1 9-3.5A5.2 5.2 0 0 1 27 16c0 6.4-9 12-9 12z" fill="#ffe4e6"/>')],
  ['Perfeccionista', iconBadge('#0f766e', '#2563eb', '<circle cx="18" cy="18" r="9.5" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M13.5 18.2l3.1 3.1 6-6.2" fill="none" stroke="#40eac4" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>')],
  ['Protetor', iconBadge('#1d4ed8', '#0f766e', '<path d="M18 7l9.5 3.5v7.5c0 5.5-4 9.5-9.5 11.5C12.5 27.5 8.5 23.5 8.5 18v-7.5L18 7z" fill="#dbeafe"/><path d="M18 11v13" stroke="#1d4ed8" stroke-width="2.2" stroke-linecap="round"/>')],
  ['Cozinheiro', iconBadge('#b45309', '#ea580c', '<circle cx="16" cy="20" r="7" fill="#1f2937" stroke="#fef3c7" stroke-width="2"/><path d="M22 15l7-5" stroke="#fef3c7" stroke-width="2.8" stroke-linecap="round"/><circle cx="16" cy="20" r="2.6" fill="#fbbf24"/>')],
  ['Artista', iconBadge('#7c3aed', '#f43f5e', '<path d="M10 26l4-10 12-8 2 2-8 12-10 4z" fill="#fde68a"/><circle cx="11.5" cy="24.5" r="2.2" fill="#f43f5e"/>')],

  // Traços de Pet
  ['Brincalhão', iconBadge('#d97706', '#f59e0b', '<circle cx="18" cy="18" r="9" fill="#fef08a"/><path d="M11 14c4 3 10 3 14 0M11 22c4-3 10-3 14 0" fill="none" stroke="#b45309" stroke-width="2"/>')],
  ['Carinhoso', iconBadge('#db2777', '#fb7185', '<path d="M18 27s-8-4.8-8-10.5a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3C26 22.2 18 27 18 27z" fill="#fff"/>')],
  ['Calmo', iconBadge('#0284c7', '#38bdf8', '<path d="M11 23h14a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6-1.5A4.2 4.2 0 0 0 11 23z" fill="#f0f9ff"/>')],
  ['Comilão', iconBadge('#ea580c', '#f59e0b', '<path d="M8 20h20l-2.5 7h-15L8 20z" fill="#fef3c7"/><circle cx="14" cy="16.5" r="2.5" fill="#fed7aa"/><circle cx="19" cy="15.5" r="2.5" fill="#fed7aa"/><circle cx="23" cy="17" r="2.2" fill="#fed7aa"/>')],
  ['Medo de fogos', iconBadge('#7c3aed', '#e11d48', '<path d="M18 8l2 5 5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2z" fill="#fde047"/>')],
  ['Sociável', iconBadge('#059669', '#14b8a6', '<circle cx="13" cy="14" r="2.2" fill="#fff"/><circle cx="23" cy="14" r="2.2" fill="#fff"/><circle cx="10" cy="18.5" r="2" fill="#fff"/><circle cx="26" cy="18.5" r="2" fill="#fff"/><ellipse cx="18" cy="22" rx="6" ry="4.5" fill="#d1fae5"/>')],
  ['Independente', iconBadge('#475569', '#1e293b', '<path d="M11 26V13l4 3h6l4-3v13a7 7 0 0 1-14 0z" fill="#e2e8f0"/><circle cx="15" cy="20" r="1.3" fill="#0f172a"/><circle cx="21" cy="20" r="1.3" fill="#0f172a"/>')],
  ['Dorminhoco', iconBadge('#312e81', '#4f46e5', '<text x="18" y="22.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="#fde68a">Zzz</text>')],
  ['Vocal', iconBadge('#0891b2', '#2563eb', '<path d="M9 15h5l7-5v16l-7-5H9v-6z" fill="#fff"/><path d="M25 14a5 5 0 0 1 0 8" fill="none" stroke="#7dd3fc" stroke-width="2.2" stroke-linecap="round"/>')],
  ['PCD / Cuidado especial', iconBadge('#be123c', '#e11d48', '<path d="M18 27s-8-4.8-8-10.5a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3C26 22.2 18 27 18 27z" fill="#ffe4e6"/><path d="M18 14v7M14.5 17.5h7" stroke="#be123c" stroke-width="2.2" stroke-linecap="round"/>')],

  // Identidade & Paixões
  ['Gamer', iconBadge('#4338ca', '#7c3aed', '<rect x="7" y="12" width="22" height="12" rx="6" fill="#0f172a" stroke="#c4b5fd" stroke-width="1.8"/><path d="M13 15v6M10 18h6" stroke="#40eac4" stroke-width="2" stroke-linecap="round"/><circle cx="23.5" cy="16.5" r="1.4" fill="#fb7185"/><circle cx="25.5" cy="19.5" r="1.4" fill="#38bdf8"/>')],
  ['Otaku', iconBadge('#db2777', '#f472b6', '<circle cx="18" cy="18" r="3" fill="#fde047"/><circle cx="18" cy="11" r="4" fill="#fbcfe8"/><circle cx="24.5" cy="15.8" r="4" fill="#fbcfe8"/><circle cx="22" cy="23.5" r="4" fill="#fbcfe8"/><circle cx="14" cy="23.5" r="4" fill="#fbcfe8"/><circle cx="11.5" cy="15.8" r="4" fill="#fbcfe8"/>')],
  ['Cinéfilo', iconBadge('#1e293b', '#475569', '<rect x="8" y="13" width="20" height="14" rx="2.5" fill="#f8fafc"/><path d="M8 13l20-3v4L8 17v-4z" fill="#fbbf24"/>')],
  ['Café', iconBadge('#78350f', '#b45309', '<path d="M10 15h12v7a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5v-7z" fill="#fef3c7"/><path d="M22 17h2.5a2.5 2.5 0 0 1 0 5H22" fill="none" stroke="#fef3c7" stroke-width="2.2"/>')],
  ['Chá', iconBadge('#065f46', '#10b981', '<path d="M9 16h16v5a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-5z" fill="#d1fae5"/><path d="M25 18h2a2 2 0 0 1 0 4h-2" fill="none" stroke="#d1fae5" stroke-width="2"/>')],
  ['Vegano', iconBadge('#15803d', '#22c55e', '<path d="M10 26C10 15 17 9 27 9c0 10-6 17-17 17z" fill="#dcfce7"/><path d="M10 26l11-11" stroke="#15803d" stroke-width="2" stroke-linecap="round"/>')],
  ['Vegetariano', iconBadge('#4d7c0f', '#84cc16', '<path d="M18 27V15M18 19c-5 0-8-3-8-7 5 0 8 3 8 7zm0-3c5 0 8-3 8-7-5 0-8 3-8 7z" fill="#ecfccb" stroke="#365314" stroke-width="1.4" stroke-linejoin="round"/>')]
];

export const BADGE_ART_MAP = Object.fromEntries(TRAIT_ART_ENTRIES.map(([k, v]) => [normKey(k), v]));

const TEAM_BY_ID = Object.fromEntries(TEAM_CATALOG.map((t) => [t.id, t]));
const TEAM_BY_NAME = Object.fromEntries(TEAM_CATALOG.map((t) => [normKey(t.name), t]));

const TONE_PALETTE = {
  emerald: ['#059669', '#14b8a6'],
  sky: ['#0284c7', '#38bdf8'],
  violet: ['#6d28d9', '#a855f7'],
  rose: ['#e11d48', '#fb7185'],
  amber: ['#d97706', '#f59e0b'],
  pink: ['#db2777', '#f472b6'],
  lime: ['#4d7c0f', '#84cc16'],
  slate: ['#334155', '#64748b']
};

/** Emblema ilustrado fallback para badges livres sem imagem personalizada. */
export function fallbackBadgeArt(label = '', tone = 'violet') {
  const [c1, c2] = TONE_PALETTE[tone] || TONE_PALETTE.violet;
  const initials = String(label || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase() || '★';
  return iconBadge(
    c1,
    c2,
    `<text x="18" y="22.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${initials.length > 1 ? '12' : '14'}" font-weight="800" fill="#ffffff">${escXml(initials)}</text>`
  );
}

/** Busca um time embutido pelo ID ou nome. */
export function findTeam(idOrName = '') {
  if (!idOrName) return null;
  return TEAM_BY_ID[String(idOrName)] || TEAM_BY_NAME[normKey(idOrName)] || null;
}

/**
 * Resolve a imagem de exibição de qualquer badge:
 * 1) imagem customizada segura (upload ou URL online),
 * 2) escudo embutido de time (teamId ou nome),
 * 3) arte ilustrada embutida do catálogo,
 * 4) emblema ilustrado com iniciais na cor da badge.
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
