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
  { id: 'obsidian', label: 'Obsidiana', bg: 'linear-gradient(145deg, #171922 0%, #2b3040 52%, #0d0f15 100%)', accent: '#94a3b8' }
];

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
  neuro: {
    label: 'Acessibilidade & Neurodivergência',
    tone: 'sky',
    ico: 'sparkles',
    items: [
      'Autismo (TEA)', 'TDAH', 'PCD', 'Altas Habilidades',
      'Dislexia', 'Sensibilidade sensorial', 'Baixa visão', 'Libras / Surdez'
    ]
  },
  sims: {
    label: 'Traços (The Sims)',
    tone: 'violet',
    ico: 'star',
    items: [
      'Criativo', 'Introvertido', 'Extrovertido', 'Curioso',
      'Geek', 'Amante de música', 'Gastrônomo', 'Caseiro',
      'Aventureiro', 'Leitor', 'Noturno', 'Empático',
      'Perfeccionista', 'Protetor', 'Cozinheiro', 'Artista'
    ]
  },
  pet: {
    label: 'Traços de Pet',
    tone: 'amber',
    ico: 'paw',
    items: [
      'Brincalhão', 'Carinhoso', 'Calmo', 'Protetor',
      'Comilão', 'Curioso', 'Medo de fogos', 'Sociável',
      'Independente', 'Dorminhoco', 'Vocal', 'PCD / Cuidado especial'
    ]
  },
  identity: {
    label: 'Identidade & Paixões',
    tone: 'emerald',
    ico: 'flag',
    items: [
      'Gamer', 'Otaku', 'Cinéfilo',
      'Café', 'Chá', 'Vegano', 'Vegetariano'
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
  return {
    coverBg: COVER_THEMES.some((t) => t.id === p.coverBg) ? p.coverBg : (fallback.coverBg || 'azuma'),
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

/** CSS custom properties para aplicar o tema personalizado de um perfil em cards, listas e páginas. */
export function profileThemeStyle(profile, fallbackBg = 'azuma') {
  const theme = coverThemeOf(profile?.coverBg || fallbackBg);
  return `--pk-accent:${theme.accent};--pk-bg:${theme.bg}`;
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
