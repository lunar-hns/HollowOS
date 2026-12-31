/**
 * Motor puro de perfis estilo The Sims + Rune Factory: Guardians of Azuma.
 * Compartilhado por Eu, Relações (cada pessoa) e Pets (cada animal). Sem DOM nem state.
 */

export const MAX_PINNED_BADGES = 4;

export const COVER_THEMES = [
  { id: 'azuma', label: 'Azuma', bg: 'linear-gradient(145deg, #0d2b36 0%, #164956 52%, #091822 100%)', accent: '#40eac4' },
  { id: 'sakura', label: 'Sakura', bg: 'linear-gradient(145deg, #3c142a 0%, #74284e 52%, #1d0914 100%)', accent: '#f472b6' },
  { id: 'amber', label: 'Outono', bg: 'linear-gradient(145deg, #36200b 0%, #6d4115 52%, #1a0f05 100%)', accent: '#fbbf24' },
  { id: 'violet', label: 'Crepúsculo', bg: 'linear-gradient(145deg, #24133e 0%, #4e2782 52%, #130922 100%)', accent: '#c084fc' },
  { id: 'forest', label: 'Bosque', bg: 'linear-gradient(145deg, #0c2c1f 0%, #1b5b3e 52%, #071811 100%)', accent: '#4ade80' },
  { id: 'ocean', label: 'Oceano', bg: 'linear-gradient(145deg, #0c2340 0%, #154d7a 52%, #071324 100%)', accent: '#38bdf8' },
  { id: 'ruby', label: 'Rubi', bg: 'linear-gradient(145deg, #3c101b 0%, #781d34 52%, #1c070c 100%)', accent: '#fb7185' },
  { id: 'obsidian', label: 'Obsidiana', bg: 'linear-gradient(145deg, #171922 0%, #2b3040 52%, #0d0f15 100%)', accent: '#94a3b8' },
  { id: 'coral', label: 'Coral', bg: 'linear-gradient(145deg, #431814 0%, #863128 52%, #220b09 100%)', accent: '#fb923c' },
  { id: 'lavender', label: 'Lavanda', bg: 'linear-gradient(145deg, #271b47 0%, #52398e 52%, #150e28 100%)', accent: '#a78bfa' },
  { id: 'mint', label: 'Menta', bg: 'linear-gradient(145deg, #082e2a 0%, #126158 52%, #041917 100%)', accent: '#2dd4bf' },
  { id: 'indigo', label: 'Índigo', bg: 'linear-gradient(145deg, #151b45 0%, #28358a 52%, #0a0d24 100%)', accent: '#818cf8' },
  { id: 'crimson', label: 'Vinho', bg: 'linear-gradient(145deg, #330b1c 0%, #661738 52%, #1a050e 100%)', accent: '#f43f5e' },
  { id: 'honey', label: 'Girassol', bg: 'linear-gradient(145deg, #362908 0%, #6e5210 52%, #1c1504 100%)', accent: '#facc15' },
  { id: 'jade', label: 'Esmeralda', bg: 'linear-gradient(145deg, #072d22 0%, #115e46 52%, #031711 100%)', accent: '#34d399' },
  { id: 'sky', label: 'Celeste', bg: 'linear-gradient(145deg, #0c263f 0%, #174c7d 52%, #061422 100%)', accent: '#60a5fa' },
  { id: 'magenta', label: 'Fúcsia', bg: 'linear-gradient(145deg, #381038 0%, #721f72 52%, #1d081d 100%)', accent: '#e879f9' },
  { id: 'terracotta', label: 'Terracota', bg: 'linear-gradient(145deg, #3b1c12 0%, #753723 52%, #1e0e09 100%)', accent: '#f59e0b' },
  { id: 'ice', label: 'Gelo Ártico', bg: 'linear-gradient(145deg, #112432 0%, #224a66 52%, #09131a 100%)', accent: '#67e8f9' },
  { id: 'charcoal', label: 'Grafite', bg: 'linear-gradient(145deg, #18181b 0%, #32323a 52%, #0b0b0e 100%)', accent: '#eab308' }
];

export const PROFILE_PATTERNS = [
  { id: 'none', label: 'Limpo' },
  { id: 'paws', label: 'Patinhas' },
  { id: 'bones', label: 'Ossinhos & Patinhas' },
  { id: 'hearts', label: 'Corações' },
  { id: 'stars', label: 'Estrelinhas & Brilhos' },
  { id: 'clouds', label: 'Nuvens fofas' },
  { id: 'leaves', label: 'Folhinhas' },
  { id: 'sakura', label: 'Sakura / Flores' },
  { id: 'waves', label: 'Ondinhas' },
  { id: 'dots', label: 'Confete / Bolinhas' },
  { id: 'music', label: 'Notas musicais' },
  { id: 'pixel', label: 'Gamepad / Estrelas' }
];

/**
 * Gera SVG tile vetorial em alta resolução (data URI) para padrões fofos de capa e fundo.
 * Devolve `'none'` quando patternId é `'none'` ou inválido.
 */
export function buildProfilePatternUri(patternId = 'none', accentHex = '#40eac4') {
  const id = String(patternId || 'none').trim();
  if (!id || id === 'none' || !PROFILE_PATTERNS.some((p) => p.id === id)) return 'none';
  const c = /^#[0-9a-f]{6}$/i.test(String(accentHex || '').trim()) ? String(accentHex).trim() : '#40eac4';
  const tiles = {
    paws: `<g fill="${c}" fill-opacity="0.22"><g transform="translate(18 20) rotate(-14)"><ellipse cx="0" cy="4" rx="5.5" ry="4.6"/><circle cx="-5.5" cy="-2.2" r="2.2"/><circle cx="-1.8" cy="-4.8" r="2.2"/><circle cx="2.2" cy="-4.6" r="2.2"/><circle cx="5.8" cy="-1.8" r="2.2"/></g><g transform="translate(68 64) rotate(18)"><ellipse cx="0" cy="4" rx="5.2" ry="4.4"/><circle cx="-5.2" cy="-2" r="2.1"/><circle cx="-1.6" cy="-4.6" r="2.1"/><circle cx="2.2" cy="-4.4" r="2.1"/><circle cx="5.4" cy="-1.6" r="2.1"/></g></g>`,
    bones: `<g fill="${c}" fill-opacity="0.22"><g transform="translate(22 22) rotate(-20)"><rect x="-8" y="-2.5" width="16" height="5" rx="2"/><circle cx="-8.5" cy="-2.8" r="3"/><circle cx="-8.5" cy="2.8" r="3"/><circle cx="8.5" cy="-2.8" r="3"/><circle cx="8.5" cy="2.8" r="3"/></g><g transform="translate(70 66) rotate(16)"><ellipse cx="0" cy="4" rx="4.8" ry="4"/><circle cx="-4.8" cy="-1.8" r="1.9"/><circle cx="-1.4" cy="-4.2" r="1.9"/><circle cx="2" cy="-4" r="1.9"/><circle cx="5" cy="-1.4" r="1.9"/></g><g transform="translate(68 20) rotate(12)"><circle cx="0" cy="0" r="1.6"/></g></g>`,
    hearts: `<g fill="${c}" fill-opacity="0.22"><path transform="translate(14 14) scale(0.95)" d="M10 18s-7-4.4-8.8-8.7C-.1 6.2 2.2 3 5.4 3c1.9 0 3.5 1 4.6 2.5C11.1 4 12.7 3 14.6 3c3.2 0 5.5 3.2 4.2 6.3C17 13.6 10 18 10 18z"/><path transform="translate(56 54) rotate(14) scale(0.75)" d="M10 18s-7-4.4-8.8-8.7C-.1 6.2 2.2 3 5.4 3c1.9 0 3.5 1 4.6 2.5C11.1 4 12.7 3 14.6 3c3.2 0 5.5 3.2 4.2 6.3C17 13.6 10 18 10 18z"/></g>`,
    stars: `<g fill="${c}" fill-opacity="0.24"><path d="M22 10l2.2 6.2L30 18.4l-5.8 2.2L22 26.8l-2.2-6.2L14 18.4l5.8-2.2z"/><path d="M70 54l1.8 4.8L76.6 60.6l-4.8 1.8L70 67.2l-1.8-4.8L63.4 60.6l4.8-1.8z"/><circle cx="64" cy="20" r="2.2"/><circle cx="24" cy="68" r="1.8"/><path d="M48 34l1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1z"/></g>`,
    clouds: `<g fill="${c}" fill-opacity="0.20"><path d="M14 30h22a6 6 0 0 0 0-12 7 7 0 0 0-13.2-2.2A5.5 5.5 0 0 0 14 30z"/><path d="M54 70h20a5.5 5.5 0 0 0 0-11 6.5 6.5 0 0 0-12.2-2A5 5 0 0 0 54 70z"/></g>`,
    leaves: `<g fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-opacity="0.24"><path d="M16 32c2-12 12-18 20-16-2 12-12 18-20 16z" fill="${c}" fill-opacity="0.12"/><path d="M16 32c6-6 12-10 18-14"/><path d="M58 72c1-10 10-16 18-14-1 10-10 16-18 14z" fill="${c}" fill-opacity="0.12"/><path d="M58 72c5-5 10-8 16-12"/></g>`,
    sakura: `<g fill="${c}" fill-opacity="0.22"><g transform="translate(24 24)"><ellipse cx="0" cy="-7" rx="3.5" ry="5.5"/><ellipse cx="6.6" cy="-2.2" rx="3.5" ry="5.5" transform="rotate(72 6.6 -2.2)"/><ellipse cx="4.1" cy="5.7" rx="3.5" ry="5.5" transform="rotate(144 4.1 5.7)"/><ellipse cx="-4.1" cy="5.7" rx="3.5" ry="5.5" transform="rotate(216 -4.1 5.7)"/><ellipse cx="-6.6" cy="-2.2" rx="3.5" ry="5.5" transform="rotate(288 -6.6 -2.2)"/><circle cx="0" cy="0" r="2.2" fill-opacity="0.35"/></g><g transform="translate(68 64) scale(0.8) rotate(22)"><ellipse cx="0" cy="-7" rx="3.5" ry="5.5"/><ellipse cx="6.6" cy="-2.2" rx="3.5" ry="5.5" transform="rotate(72 6.6 -2.2)"/><ellipse cx="4.1" cy="5.7" rx="3.5" ry="5.5" transform="rotate(144 4.1 5.7)"/><ellipse cx="-4.1" cy="5.7" rx="3.5" ry="5.5" transform="rotate(216 -4.1 5.7)"/><ellipse cx="-6.6" cy="-2.2" rx="3.5" ry="5.5" transform="rotate(288 -6.6 -2.2)"/><circle cx="0" cy="0" r="2.2" fill-opacity="0.35"/></g></g>`,
    waves: `<g fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-opacity="0.22"><path d="M-8 24c12-10 24 10 36 0s24 10 36 0 24 10 36 0"/><path d="M-8 56c12-10 24 10 36 0s24 10 36 0 24 10 36 0"/><path d="M-8 88c12-10 24 10 36 0s24 10 36 0 24 10 36 0"/></g>`,
    dots: `<g fill="${c}" fill-opacity="0.24"><circle cx="18" cy="18" r="3.4"/><circle cx="66" cy="24" r="2.4"/><circle cx="42" cy="48" r="4"/><circle cx="20" cy="70" r="2.2"/><circle cx="72" cy="68" r="3.2"/><rect x="44" y="14" width="5" height="5" rx="1.2" transform="rotate(24 46.5 16.5)"/></g>`,
    music: `<g fill="${c}" fill-opacity="0.22"><path d="M24 16v15a4 4 0 1 1-2-3.5V14l12-3v13a4 4 0 1 1-2-3.5v-7.5z"/><g transform="translate(52 46) scale(0.9)"><path d="M12 10v14a3.6 3.6 0 1 1-2-3.2V8l10-2.6v12a3.6 3.6 0 1 1-2-3.2V8.2z"/></g></g>`,
    pixel: `<g fill="${c}" fill-opacity="0.22"><path d="M16 24h6v-6h4v6h6v4h-6v6h-4v-6h-6z"/><path d="M62 56h12v4h-12zm4-4h4v12h-4z"/><rect x="64" y="18" width="5" height="5"/><rect x="69" y="23" width="5" height="5"/><rect x="20" y="62" width="6" height="6"/><rect x="26" y="62" width="6" height="6"/></g>`
  };
  const body = tiles[id];
  if (!body) return 'none';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">${body}</svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export const AVATAR_FRAMES = [
  { id: 'accent', label: 'Tema' },
  { id: 'clean', label: 'Limpa' },
  { id: 'double', label: 'Dupla' },
  { id: 'glow', label: 'Brilho' },
  { id: 'gold', label: 'Dourada' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'dashed', label: 'Costura' },
  { id: 'rainbow', label: 'Prism' }
];

export const BADGE_TONES = [
  ['emerald', 'Esmeralda'],
  ['sky', 'Azul'],
  ['violet', 'Violeta'],
  ['rose', 'Rosa'],
  ['amber', 'Âmbar'],
  ['pink', 'Sakura'],
  ['lime', 'Lima'],
  ['slate', 'Neutro']
];

export const TRAIT_CATALOG = {
  sims: {
    label: 'Personalidade',
    tone: 'violet',
    ico: 'star',
    items: [
      'Criativo', 'Introvertido', 'Extrovertido', 'Ambivertido',
      'Curioso', 'Empático', 'Perfeccionista', 'Protetor',
      'Caseiro', 'Aventureiro', 'Noturno', 'Matutino',
      'Sonhador', 'Calmo', 'Intenso', 'Bem-humorado',
      'Organizado', 'Leal', 'Romântico', 'Independente'
    ]
  },
  hobbies: {
    label: 'Hobbies & Arte',
    tone: 'sky',
    ico: 'sparkles',
    items: [
      'Gamer', 'Geek', 'Otaku', 'Leitor',
      'Cinéfilo', 'Séries', 'Amante de música', 'Toca instrumento',
      'Artista', 'Fotografia', 'Escrita', 'Cozinheiro',
      'Gastrônomo', 'Artesanato', 'Jardinagem', 'Viajante'
    ]
  },
  lifestyle: {
    label: 'Estilo & Sabores',
    tone: 'emerald',
    ico: 'flag',
    items: [
      'Café', 'Chá', 'Matcha', 'Doces',
      'Picante', 'Vegano', 'Vegetariano', 'Fitness',
      'Corrida', 'Yoga', 'Ciclismo', 'Natureza',
      'Praia', 'Montanha'
    ]
  },
  neuro: {
    label: 'Neuro & PCD',
    tone: 'pink',
    ico: 'heart',
    items: [
      'Autismo (TEA)', 'TDAH', 'PCD', 'Altas Habilidades',
      'Dislexia', 'Sensibilidade sensorial', 'Baixa visão', 'Libras / Surdez',
      'Ansiedade', 'Dor crônica'
    ]
  },
  zodiac: {
    label: 'Signos',
    tone: 'amber',
    ico: 'moon',
    items: [
      'Áries', 'Touro', 'Gêmeos', 'Câncer',
      'Leão', 'Virgem', 'Libra', 'Escorpião',
      'Sagitário', 'Capricórnio', 'Aquário', 'Peixes'
    ]
  },
  pet: {
    label: 'Traços de Pet',
    tone: 'amber',
    ico: 'paw',
    items: [
      'Brincalhão', 'Carinhoso', 'Calmo', 'Protetor',
      'Comilão', 'Curioso', 'Medo de fogos', 'Sociável',
      'Independente', 'Dorminhoco', 'Vocal', 'Energético',
      'Tímido', 'Ciumento', 'Ama passear', 'PCD / Cuidado especial'
    ]
  }
};

export const DEFAULT_QA_PROMPTS = {
  eu: [
    'O que me acalma em dias difíceis',
    'Comida de conforto',
    'Bateria social',
    'Jogo ou obra favorita',
    'Objetivo desta fase'
  ],
  person: [
    'Como a gente se conheceu',
    'Assunto que sempre rende',
    'Presente ou comida que ama',
    'Como prefere ser ajudado',
    'Curiosidade marcante'
  ],
  pet: [
    'Petisco favorito',
    'Brinquedo favorito',
    'Onde ama carinho',
    'O que assusta ou incomoda',
    'Mania engraçada'
  ]
};

export const AFFINITY_LABELS = [
  'Conhecido', 'Simpatia', 'Companhia', 'Amigo', 'Bom amigo',
  'Próximo', 'Muito próximo', 'Confiança', 'Vínculo forte', 'Inseparável', 'Alma gêmea'
];

/** Normaliza o sub-objeto `profile` de Eu, Pessoa ou Pet sem mutar o original. */
export function normalizeProfile(raw = {}, fallback = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const badges = Array.isArray(p.badges)
    ? p.badges.filter((b) => b && String(b.label || '').trim()).map((b) => ({
      id: String(b.id || ''),
      label: String(b.label).trim(),
      category: String(b.category || 'sims'),
      tone: String(b.tone || 'violet'),
      ico: String(b.ico || 'star'),
      image: String(b.image || '').trim(),
      teamId: String(b.teamId || '').trim(),
      pinned: !!b.pinned
    }))
    : [];
  const qa = Array.isArray(p.qa)
    ? p.qa.filter((q) => q && String(q.q || '').trim()).map((q) => ({
      id: String(q.id || ''),
      q: String(q.q).trim(),
      a: String(q.a || '').trim()
    }))
    : [];
  const fav = p.favorites && typeof p.favorites === 'object' ? p.favorites : {};
  const toList = (arr) => (Array.isArray(arr) ? arr.map((x) => String(x || '').trim()).filter(Boolean) : []);
  const mural = Array.isArray(p.mural)
    ? p.mural.filter((m) => m && m.src).map((m) => ({
      id: String(m.id || ''),
      src: String(m.src),
      caption: String(m.caption || '').trim(),
      addedOn: String(m.addedOn || '')
    }))
    : [];
  const aff = Number(p.affinity);
  const validHex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : '');
  const isCustomBg = p.coverBg === 'custom' && validHex(p.customBg);
  return {
    coverBg: isCustomBg ? 'custom' : (COVER_THEMES.some((t) => t.id === p.coverBg) ? p.coverBg : (fallback.coverBg || 'azuma')),
    coverPattern: PROFILE_PATTERNS.some((t) => t.id === p.coverPattern) ? p.coverPattern : (fallback.coverPattern || 'none'),
    customBg: validHex(p.customBg),
    customAccent: validHex(p.customAccent),
    coverImage: String(p.coverImage || ''),
    avatar: String(p.avatar || fallback.avatar || ''),
    frame: AVATAR_FRAMES.some((f) => f.id === p.frame) ? p.frame : (fallback.frame || 'accent'),
    headline: String(p.headline || fallback.headline || '').trim(),
    location: String(p.location || fallback.location || '').trim(),
    phone: String(p.phone || fallback.phone || '').trim(),
    affinity: Number.isFinite(aff) ? Math.max(0, Math.min(10, Math.round(aff))) : (fallback.affinity ?? 0),
    badges,
    qa,
    favorites: {
      love: toList(fav.love),
      like: toList(fav.like),
      dislike: toList(fav.dislike)
    },
    mural
  };
}

export function coverThemeOf(id) {
  return COVER_THEMES.find((t) => t.id === id) || COVER_THEMES[0];
}

function shadeHex(hex, factor) {
  const clean = String(hex || '#13404a').replace(/^#/, '');
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

/** Gera um gradiente 3 pontos harmônico a partir de qualquer cor hex escolhida pelo usuário. */
export function buildCustomProfileGradient(bgHex = '#13404a', accentHex = '#40eac4') {
  const base = /^#[0-9a-f]{6}$/i.test(bgHex) ? bgHex : '#13404a';
  const hi = shadeHex(base, 1.38);
  const lo = shadeHex(base, 0.42);
  const acc = /^#[0-9a-f]{6}$/i.test(accentHex) ? accentHex : '#40eac4';
  return {
    id: 'custom',
    label: 'Personalizado',
    bg: `linear-gradient(145deg, ${shadeHex(base, 0.72)} 0%, ${hi} 52%, ${lo} 100%)`,
    accent: acc
  };
}

/** Resolve o tema visual efetivo de um perfil (preset ou cor livre customizada). */
export function resolveProfileTheme(profile, fallbackBg = 'azuma') {
  if (profile?.coverBg === 'custom' && /^#[0-9a-f]{6}$/i.test(profile?.customBg || '')) {
    return buildCustomProfileGradient(profile.customBg, profile.customAccent || '#40eac4');
  }
  return coverThemeOf(profile?.coverBg || fallbackBg);
}

/** CSS custom properties para aplicar o tema personalizado de um perfil em cards, listas e páginas. */
export function profileThemeStyle(profile, fallbackBg = 'azuma') {
  const theme = resolveProfileTheme(profile, fallbackBg);
  const pattern = buildProfilePatternUri(profile?.coverPattern || 'none', theme.accent);
  return `--pk-accent:${theme.accent};--pk-bg:${theme.bg};--pk-pattern:${pattern}`;
}

/** Classe CSS da moldura personalizada do avatar quadrado arredondado. */
export function avatarFrameClass(profile) {
  const id = AVATAR_FRAMES.some((f) => f.id === profile?.frame) ? profile.frame : 'accent';
  return `pk-frame-${id}`;
}

/** Alterna o fixado (pin) de uma badge respeitando o limite máximo de 4 fixadas no topo. */
export function togglePinBadge(badges = [], id, max = MAX_PINNED_BADGES) {
  const list = badges.map((b) => ({ ...b }));
  const target = list.find((b) => b.id === id);
  if (!target) return { badges: list, limited: false };
  if (target.pinned) {
    target.pinned = false;
    return { badges: list, limited: false };
  }
  const pinnedCount = list.filter((b) => b.pinned).length;
  if (pinnedCount >= max) return { badges: list, limited: true };
  target.pinned = true;
  return { badges: list, limited: false };
}

/** Ordena badges colocando as fixadas primeiro. */
export function sortedBadges(badges = []) {
  return [...badges].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
}

/** Metadados do nível de vínculo estilo Rune Factory: Guardians of Azuma (0..10). */
export function affinityMeta(level = 0) {
  const lv = Math.max(0, Math.min(10, Math.round(Number(level) || 0)));
  return { level: lv, max: 10, hearts: Math.ceil(lv / 2), label: AFFINITY_LABELS[lv] || AFFINITY_LABELS[0] };
}

/** Limpa dígitos de telefone para links tel: e WhatsApp (adiciona DDI 55 para números BR de 10-11 dígitos). */
export function normalizePhoneDigits(phone = '') {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  if (!raw.startsWith('+') && (digits.length === 10 || digits.length === 11)) return `55${digits}`;
  return digits;
}

/** Link seguro para abrir conversa no WhatsApp; devolve '' se telefone inválido. */
export function whatsappUrl(phone = '', text = '') {
  const digits = normalizePhoneDigits(phone);
  if (!digits) return '';
  const msg = String(text || '').trim();
  return msg ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` : `https://wa.me/${digits}`;
}

export function mapsQueryUrl(location = '') {
  const q = String(location || '').trim();
  if (!q) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
