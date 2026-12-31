import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_FRAMES,
  COVER_THEMES,
  MAX_PINNED_BADGES,
  PROFILE_PATTERNS,
  TRAIT_CATALOG,
  affinityMeta,
  avatarFrameClass,
  buildCustomProfileGradient,
  buildProfilePatternUri,
  mapsQueryUrl,
  normalizePhoneDigits,
  normalizeProfile,
  profileThemeStyle,
  resolveProfileTheme,
  sortedBadges,
  togglePinBadge,
  whatsappUrl
} from '../../www/js/services/models/profileKit.js';
import {
  TEAM_CATALOG,
  fallbackBadgeArt,
  findTeam,
  resolveBadgeArt
} from '../../www/js/services/models/badgeArt.js';
import { renderResumePreviewHtml } from '../../www/js/services/models/resumeBuilder.js';

test('profileKit: normaliza perfil vazio com padrões seguros e mantém badges/favoritos', () => {
  const p = normalizeProfile({
    coverBg: 'sakura',
    frame: 'gold',
    affinity: 14,
    badges: [
      { id: 'b1', label: 'Autismo (TEA)', category: 'neuro', tone: 'sky', pinned: true },
      { id: 'b2', label: '', pinned: false },
      { id: 'b3', label: 'Flamengo', category: 'team', tone: 'rose', teamId: 'flamengo', image: 'https://example.com/badge.png', pinned: false }
    ],
    favorites: { love: ['Café', ''], like: ['Chuva'], dislike: ['Barulho'] }
  });
  assert.equal(p.coverBg, 'sakura');
  assert.equal(p.frame, 'gold');
  assert.equal(avatarFrameClass(p), 'pk-frame-gold');
  assert.ok(AVATAR_FRAMES.length >= 6);
  assert.ok(profileThemeStyle(p).includes('--pk-accent:#f472b6'));
  assert.equal(p.affinity, 10, 'limita afinidade a 10');
  assert.deepEqual(p.badges.map((b) => b.label), ['Autismo (TEA)', 'Flamengo']);
  assert.equal(p.badges[1].teamId, 'flamengo');
  assert.equal(p.badges[1].image, 'https://example.com/badge.png');
  assert.deepEqual(p.favorites, { love: ['Café'], like: ['Chuva'], dislike: ['Barulho'] });
});

test('profileKit: fixar badges respeita o limite máximo e ordena fixadas primeiro', () => {
  let badges = ['A', 'B', 'C', 'D', 'E'].map((label, i) => ({ id: `b${i}`, label, pinned: i < MAX_PINNED_BADGES }));
  const over = togglePinBadge(badges, 'b4');
  assert.equal(over.limited, true);
  assert.equal(over.badges.find((b) => b.id === 'b4').pinned, false);

  const unpin = togglePinBadge(badges, 'b0');
  assert.equal(unpin.limited, false);
  const pinE = togglePinBadge(unpin.badges, 'b4');
  assert.equal(pinE.limited, false);
  badges = sortedBadges(pinE.badges);
  assert.equal(badges.slice(0, MAX_PINNED_BADGES).every((b) => b.pinned), true);
  assert.equal(badges.at(-1).id, 'b0');
});

test('profileKit: telefone, WhatsApp, mapa e afinidade estilo Rune Factory', () => {
  assert.equal(normalizePhoneDigits('(11) 98888-7777'), '5511988887777');
  assert.equal(normalizePhoneDigits('+351 912 345 678'), '351912345678');
  assert.equal(normalizePhoneDigits('123'), '');
  assert.equal(whatsappUrl('(41) 99999-1234'), 'https://wa.me/5541999991234');
  assert.equal(whatsappUrl('abc'), '');
  assert.ok(mapsQueryUrl('Curitiba, PR').includes('Curitiba'));
  assert.deepEqual(affinityMeta(6), { level: 6, max: 10, hearts: 3, label: 'Muito próximo' });
});

test('badgeArt: catálogo de times embutidos e resolução de arte para badges', () => {
  assert.ok(TEAM_CATALOG.length >= 30, 'inclui escudos embutidos do Brasil e do mundo');
  const fla = findTeam('flamengo');
  assert.ok(fla && fla.image.startsWith('data:image/svg+xml;utf8,'));
  assert.equal(findTeam('São Paulo')?.id, 'sao-paulo');

  // Prioridade: imagem customizada > escudo de time > arte embutida > fallback com iniciais
  assert.equal(
    resolveBadgeArt({ label: 'Flamengo', teamId: 'flamengo', image: 'https://cdn.example/crest.png' }),
    'https://cdn.example/crest.png'
  );
  assert.equal(resolveBadgeArt({ label: 'Flamengo', teamId: 'flamengo' }), fla.image);
  const tdahArt = resolveBadgeArt({ label: 'TDAH', tone: 'sky' });
  assert.ok(tdahArt.startsWith('data:image/svg+xml;utf8,'));
  const customFallback = resolveBadgeArt({ label: 'RPG de Mesa', tone: 'violet' });
  assert.equal(customFallback, fallbackBadgeArt('RPG de Mesa', 'violet'));
});

test('profileKit: 20 temas, cores livres customizadas e medalhas bordadas para todo TRAIT_CATALOG', () => {
  assert.ok(COVER_THEMES.length >= 20, `esperado >= 20 temas, obtido ${COVER_THEMES.length}`);
  const custom = normalizeProfile({ coverBg: 'custom', customBg: '#224466', customAccent: '#ffaa00' });
  assert.equal(custom.coverBg, 'custom');
  const resolved = resolveProfileTheme(custom);
  assert.equal(resolved.accent, '#ffaa00');
  assert.ok(resolved.bg.includes('linear-gradient'));
  assert.equal(buildCustomProfileGradient('#112233', '#445566').accent, '#445566');

  const allTraits = Object.values(TRAIT_CATALOG).flatMap((g) => g.items);
  assert.ok(allTraits.length >= 80, `esperado >= 80 traços, obtido ${allTraits.length}`);
  for (const label of allTraits) {
    const art = resolveBadgeArt({ label, tone: 'violet' });
    assert.ok(art.startsWith('data:image/svg+xml;utf8,'), `arte inválida para ${label}`);
  }
});

test('profileKit: PROFILE_PATTERNS (12 padrões vetoriais SVG), coverPattern e --pk-pattern', () => {
  assert.equal(PROFILE_PATTERNS.length, 12);
  const ids = PROFILE_PATTERNS.map((p) => p.id);
  for (const req of ['none', 'paws', 'bones', 'hearts', 'stars', 'clouds', 'leaves', 'sakura', 'waves', 'dots', 'music', 'pixel']) {
    assert.ok(ids.includes(req), `padrão ausente: ${req}`);
  }
  assert.equal(buildProfilePatternUri('none', '#40eac4'), 'none');
  assert.equal(buildProfilePatternUri('invalido', '#40eac4'), 'none');
  for (const pt of PROFILE_PATTERNS.filter((p) => p.id !== 'none')) {
    const uri = buildProfilePatternUri(pt.id, '#f472b6');
    assert.ok(uri.startsWith('url("data:image/svg+xml;utf8,'), `URI inválida para ${pt.id}`);
    assert.ok(uri.includes('%23f472b6'), `cor accent ausente em ${pt.id}`);
  }
  const p = normalizeProfile({ coverBg: 'sakura', coverPattern: 'paws' });
  assert.equal(p.coverPattern, 'paws');
  assert.equal(normalizeProfile({ coverPattern: 'nao-existe' }).coverPattern, 'none');
  assert.ok(profileThemeStyle(p).includes('--pk-pattern:url("data:image/svg+xml;utf8,'));
});

test('resumeBuilder: renderResumePreviewHtml gera preview nos 3 templates com foto e badges PCD', () => {
  const cv = {
    name: 'Alex Silva',
    headline: 'Dev Front-end',
    location: 'Curitiba, PR',
    email: 'alex@example.com',
    about: 'Construindo interfaces acessíveis.',
    experiences: [{ role: 'Engenheiro UI', company: 'Hollow', period: '2024 – Atual', summary: 'Design system' }],
    education: [{ degree: 'Sistemas', school: 'UFPR', period: '2020 – 2024' }],
    skills: ['JavaScript', 'CSS'],
    projects: [{ name: 'HollowOS', goal: 'PWA pessoal' }],
    wins: [{ title: 'Performance 99', detail: 'Lighthouse' }],
    accessibilityBadges: ['TEA', 'PCD']
  };
  for (const tpl of ['modern', 'minimal', 'editorial']) {
    const html = renderResumePreviewHtml(cv, tpl, { avatarUrl: 'https://example.com/foto.png' });
    assert.ok(html.includes(`class="cv-sheet is-${tpl}"`));
    assert.ok(html.includes('Alex Silva'));
    assert.ok(html.includes('Dev Front-end'));
    assert.ok(html.includes('HollowOS'));
    assert.ok(html.includes('Performance 99'));
    assert.ok(html.includes('TEA'));
    assert.ok(html.includes('https://example.com/foto.png'));
  }
  const safe = renderResumePreviewHtml(cv, 'modern', { avatarUrl: 'javascript:alert(1)' });
  assert.equal(safe.includes('javascript:'), false, 'bloqueia URL de avatar insegura');
});
