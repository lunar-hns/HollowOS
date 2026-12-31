/**
 * UI compartilhada de Perfis (Eu, Relações e Pets):
 * tema personalizado (sem capa estilo LinkedIn), avatar centralizado, tipo de relação,
 * medalhas de escoteiro (somente ícone; toque para inspecionar), favoritos, perguntas e mural estético.
 * Respeita modo visualização padrão + modo edição ativado pelo lápis.
 */
import { saveState } from '../state.js';
import { compressImageFileToDataUrl, compressImageFilesToDataUrls, esc, fmtFullDateBR, safeImageUrl, toast, toastUndo, todayISO, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import {
  AVATAR_FRAMES, BADGE_TONES, COVER_THEMES, DEFAULT_QA_PROMPTS, MAX_PINNED_BADGES, PROFILE_PATTERNS, TRAIT_CATALOG,
  avatarFrameClass, buildProfilePatternUri, mapsQueryUrl, normalizeProfile, profileThemeStyle, resolveProfileTheme, sortedBadges, togglePinBadge, whatsappUrl
} from '../services/models/profileKit.js';
import { TEAM_CATALOG, resolveBadgeArt } from '../services/models/badgeArt.js';
import { byId, field, input, suggest, val } from './formKit.js';
import { vidaEdit } from './vidaShell.js';

const MAX_MURAL = 24;
const RELATION_SUGGESTIONS = ['Família', 'Amizade', 'Amor', 'Trabalho', 'Colega', 'Vizinho'];
const CATEGORY_LABELS = {
  team: 'Time do coração',
  neuro: 'Neuro & PCD',
  sims: 'Personalidade',
  hobbies: 'Hobbies & Arte',
  lifestyle: 'Estilo & Sabores',
  zodiac: 'Signo',
  pet: 'Traço de Pet',
  identity: 'Paixão & Identidade',
  custom: 'Medalha personalizada'
};

/** Renderiza uma medalha de escoteiro (somente ícone circular com costura); tocar abre detalhes. */
function renderScoutMedal(b, prefix, { showPin = false, editable = false } = {}) {
  const art = resolveBadgeArt(b, safeImageUrl);
  const btn = `
    <button
      type="button"
      class="pk-medal ${b.pinned ? 'is-pinned' : ''}"
      data-tone="${esc(b.tone)}"
      data-action="${prefix}-badge-view"
      data-id="${esc(b.id)}"
      aria-label="${esc(b.label)}"
      title="${esc(b.label)}"
    >
      <span class="pk-medal-stitch" aria-hidden="true">
        <img class="pk-medal-img" src="${esc(art)}" alt="" loading="lazy">
      </span>
      ${showPin && b.pinned ? `<span class="pk-medal-star" aria-hidden="true">★</span>` : ''}
    </button>`;
  if (!editable) return btn;
  return `
    <span class="pk-medal-wrap">
      ${btn}
      <button type="button" class="pk-medal-del" data-action="${prefix}-badge-del" data-id="${esc(b.id)}" aria-label="Remover ${esc(b.label)}">✕</button>
    </span>`;
}

/** Renderiza medalhas minúsculas (somente ícone) para a seleção de perfis (lista de Relações). */
export function renderMiniMedals(badges = [], max = 4) {
  const list = sortedBadges(badges).slice(0, max);
  if (!list.length) return '';
  return `<span class="pk-mini-medals" aria-label="Medalhas">${list.map((b) => {
    const art = resolveBadgeArt(b, safeImageUrl);
    return `<span class="pk-medal-mini" data-tone="${esc(b.tone)}" title="${esc(b.label)}"><img src="${esc(art)}" alt="" loading="lazy"></span>`;
  }).join('')}</span>`;
}

/**
 * Renderiza o cartão principal do perfil com tema personalizado único (sem capa estilo LinkedIn):
 * avatar centralizado com anel do tema, nome, tipo de relação, medalhas de escoteiro e ações rápidas.
 */
export function renderProfileHero({
  name,
  subtitle = '',
  relationLabel = '',
  profile,
  kind = 'eu',
  fallbackIcon = 'user',
  prefix = '',
  editAction = '',
  editing = false,
  cornerActionsHtml = '',
  extraActionsHtml = ''
}) {
  const p = normalizeProfile(profile);
  const bgSrc = safeImageUrl(p.coverImage);
  const avatarSrc = safeImageUrl(p.avatar);
  const allBadges = sortedBadges(p.badges);
  const pinned = allBadges.filter((b) => b.pinned);
  const heroMedals = (pinned.length ? pinned : allBadges).slice(0, MAX_PINNED_BADGES);
  const wa = kind === 'person' ? whatsappUrl(p.phone) : '';
  const telDigits = String(p.phone || '').replace(/[^\d+]/g, '');
  const maps = p.location ? mapsQueryUrl(p.location) : '';
  const subText = p.headline && p.headline !== relationLabel ? p.headline : (subtitle && subtitle !== relationLabel ? subtitle : '');
  const acts = [
    wa ? `<a class="btn btn-xs btn-primary pk-wa-btn" href="${esc(wa)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir WhatsApp de ${esc(name)}">${icon('message', 13)} WhatsApp</a>` : '',
    kind === 'person' && telDigits ? `<a class="btn btn-xs btn-ghost" href="tel:${esc(telDigits)}" aria-label="Ligar para ${esc(name)}">${icon('phone', 13)}</a>` : '',
    extraActionsHtml
  ].filter(Boolean).join('');

  const hasCorner = (editing && editAction) || Boolean(cornerActionsHtml);
  return `
    <div class="pk-hero is-themed mb-3" style="${profileThemeStyle(p)}">
      ${bgSrc ? `<img src="${esc(bgSrc)}" alt="" class="pk-theme-photo"><span class="pk-theme-veil" aria-hidden="true"></span>` : ''}
      ${hasCorner ? `<div class="pk-hero-corner">${cornerActionsHtml}${editing && editAction ? `<button type="button" class="pk-theme-edit" data-action="${esc(editAction)}" aria-label="Personalizar tema e perfil">${icon('sparkles', 12)} <span>Tema & moldura</span></button>` : ''}</div>` : ''}

      <div class="pk-themed-body">
        <div class="pk-hero-row">
          <div class="pk-avatar ${avatarFrameClass(p)}">
            ${avatarSrc ? `<img src="${esc(avatarSrc)}" alt="">` : icon(fallbackIcon, 34)}
          </div>

          <div class="pk-identity">
            <div class="pk-name-row">
              <strong class="pk-name">${esc(name || 'Sem nome')}</strong>
              ${relationLabel ? `<span class="pk-relation-pill">${esc(relationLabel)}</span>` : ''}
            </div>
            ${subText ? `<div class="tiny pk-sub">${esc(subText)}</div>` : ''}
            ${p.location ? `
              <div class="pk-meta-line">
                ${maps
                  ? `<a class="pk-loc-link" href="${esc(maps)}" target="_blank" rel="noopener noreferrer">${icon('mapPin', 12)} <span>${esc(p.location)}</span></a>`
                  : `<span class="tiny muted">${icon('mapPin', 12)} ${esc(p.location)}</span>`}
              </div>` : ''}
            ${heroMedals.length ? `
              <div class="pk-medals-sash" role="group" aria-label="Medalhas do perfil">
                ${heroMedals.map((b) => renderScoutMedal(b, prefix)).join('')}
              </div>` : ''}
          </div>
        </div>

        ${acts ? `<div class="pk-quick-acts">${acts}</div>` : ''}
      </div>
    </div>`;
}

/**
 * Medalhas de escoteiro (coleção) e Favoritos.
 * Em modo visualização: oculta blocos vazios e botões de edição; mostra apenas a vitrine limpa.
 * Em modo edição (lápis): exibe controles para adicionar, fixar/inspecionar e remover.
 */
export function renderProfileTraitsAndFavs({ profile, prefix, showFavorites = true, editing = false }) {
  const p = normalizeProfile(profile);
  const badges = sortedBadges(p.badges);
  const fav = p.favorites;
  const hasFav = fav.love.length || fav.like.length || fav.dislike.length;
  // Em visualização, se todas as medalhas (<= 4) já estão em destaque no topo, não duplica o bloco.
  const showBadgeCard = editing || badges.length > MAX_PINNED_BADGES;

  const badgeHtml = showBadgeCard ? `
    <div class="card col mb-3 pk-card">
      <div class="between">
        <span class="small bold">Medalhas</span>
        ${editing ? `<button type="button" class="btn btn-xs btn-ghost" data-action="${prefix}-badge-add">+ Medalha</button>` : `<span class="tiny muted">${badges.length}</span>`}
      </div>
      ${badges.length ? `
        <div class="pk-medals-grid" role="group" aria-label="Coleção de medalhas">
          ${badges.map((b) => renderScoutMedal(b, prefix, { showPin: editing, editable: editing })).join('')}
        </div>
        ${editing ? `<span class="tiny dim">Toque numa medalha para ver detalhes ou fixar no topo (até ${MAX_PINNED_BADGES}).</span>` : ''}`
        : `<p class="tiny muted">Adicione medalhas de escoteiro: escudos de times, TEA, TDAH, PCD, traços ou imagens próprias.</p>`}
    </div>` : '';

  const favHtml = showFavorites && (editing || hasFav) ? `
    <div class="card col mb-3 pk-card">
      <div class="between">
        <span class="small bold">Favoritos</span>
        ${editing ? `<button type="button" class="btn btn-xs btn-ghost" data-action="${prefix}-fav-edit">${hasFav ? 'Editar' : '+ Definir'}</button>` : ''}
      </div>
      ${hasFav ? `
        <div class="pk-tastes-board">
          ${fav.love.length ? `
            <div class="pk-taste-box is-love">
              <div class="pk-taste-head">${icon('heartFill', 12)} <span>Ama</span></div>
              <div class="pk-taste-chips">${fav.love.map((x) => `<span class="pk-taste-chip">${esc(x)}</span>`).join('')}</div>
            </div>` : ''}
          ${fav.like.length ? `
            <div class="pk-taste-box is-like">
              <div class="pk-taste-head">${icon('star', 12)} <span>Gosta</span></div>
              <div class="pk-taste-chips">${fav.like.map((x) => `<span class="pk-taste-chip">${esc(x)}</span>`).join('')}</div>
            </div>` : ''}
          ${fav.dislike.length ? `
            <div class="pk-taste-box is-dislike">
              <div class="pk-taste-head">${icon('x', 12)} <span>Odeia / Evita</span></div>
              <div class="pk-taste-chips">${fav.dislike.map((x) => `<span class="pk-taste-chip">${esc(x)}</span>`).join('')}</div>
            </div>` : ''}
        </div>`
        : `<p class="tiny muted">O que ama, gosta e prefere evitar.</p>`}
    </div>` : '';

  return badgeHtml + favHtml;
}

/** Classe de grade estética para murais conforme quantidade de fotos. */
export function muralGridClass(count) {
  if (count <= 1) return 'eu-wall is-one';
  if (count === 2) return 'eu-wall is-two';
  return 'eu-wall is-mosaic';
}

/**
 * Seção de mural de fotos estético + perguntas do perfil.
 * Em visualização: exibe mural direto na tela (se tiver fotos) e perguntas preenchidas, sem botões de edição.
 * Em edição: permite adicionar fotos, editar legendas/perguntas e remover.
 */
export function renderProfileMuralAndQa({ profile, prefix, includePhotos = true, editing = false }) {
  const p = normalizeProfile(profile);

  const muralHtml = includePhotos && (editing || p.mural.length > 0) ? `
    <div class="card col mb-3 pk-card pk-mural-card" id="${prefix}-mural-box">
      <div class="between">
        <span class="small bold">Mural</span>
        ${editing
          ? `<label class="btn btn-xs btn-ghost" style="cursor:pointer">${icon('image', 12)} + Fotos<input type="file" accept="image/*" multiple class="eu-file" data-action="${prefix}-mural-add"></label>`
          : `<span class="tiny muted">${p.mural.length} ${p.mural.length === 1 ? 'foto' : 'fotos'}</span>`}
      </div>
      ${p.mural.length ? `
        <div class="${muralGridClass(p.mural.length)}">
          ${p.mural.map((m) => `
            <button type="button" class="eu-wall-tile" data-action="${prefix}-mural-open" data-id="${esc(m.id)}" aria-label="Abrir foto ${esc(m.caption || '')}">
              <img src="${esc(safeImageUrl(m.src))}" alt="" loading="lazy">
              ${m.caption ? `<span class="eu-wall-cap"><span class="trunc-1">${esc(m.caption)}</span></span>` : ''}
            </button>`).join('')}
        </div>`
        : `<p class="tiny muted">Guarde memórias e fotos especiais neste mural.</p>`}
    </div>` : '';

  const qaHtml = (editing || p.qa.length > 0) ? `
    <div class="card col mb-3 pk-card" id="${prefix}-qa-box">
      <div class="between">
        <span class="small bold">Sobre</span>
        ${editing ? `<button type="button" class="btn btn-xs btn-ghost" data-action="${prefix}-qa-add">+ Pergunta</button>` : ''}
      </div>
      ${p.qa.length ? `
        <div class="col" style="gap:8px">
          ${p.qa.map((item) => (editing
            ? `<button type="button" class="pk-qa-item is-editable" data-action="${prefix}-qa-edit" data-id="${esc(item.id)}">
                <span class="tiny muted">${esc(item.q)}</span>
                <span class="small">${esc(item.a || 'Toque para responder')}</span>
              </button>`
            : `<div class="pk-qa-item">
                <span class="tiny muted">${esc(item.q)}</span>
                <span class="small">${esc(item.a || '—')}</span>
              </div>`)).join('')}
        </div>`
        : `<p class="tiny muted">Adicione perguntas e respostas personalizadas para este perfil.</p>`}
    </div>` : '';

  return muralHtml + qaHtml;
}

/* ==================== MODAIS COMPARTILHADOS ==================== */
/** Modal de inspeção de uma medalha de escoteiro (revela nome e categoria ao tocar). */
export function openBadgeViewModal({ badge, profile, editing = false, onSave, render }) {
  const cur = normalizeProfile(profile);
  const art = resolveBadgeArt(badge, safeImageUrl);
  const catLabel = CATEGORY_LABELS[badge.category] || CATEGORY_LABELS.custom;
  openModal(
    'Medalha',
    `
      <div class="pk-medal-sheet" data-tone="${esc(badge.tone)}">
        <div class="pk-medal is-lg ${badge.pinned ? 'is-pinned' : ''}" data-tone="${esc(badge.tone)}">
          <span class="pk-medal-stitch">
            <img class="pk-medal-img" src="${esc(art)}" alt="">
          </span>
        </div>
        <strong class="pk-medal-sheet-title">${esc(badge.label)}</strong>
        <span class="tiny muted">${esc(catLabel)}${badge.pinned ? ' · Fixada no topo' : ''}</span>
      </div>
    `,
    editing
      ? `<button type="button" class="btn btn-ghost" id="pk-mv-del">Remover</button>
         <button type="button" class="btn btn-primary" id="pk-mv-pin">${badge.pinned ? 'Desafixar' : 'Fixar no topo'}</button>`
      : `<button type="button" class="btn btn-primary w-full" data-action="close-modal">Fechar</button>`,
    { noAutoFocus: true }
  );
  if (editing) {
    byId('pk-mv-pin').onclick = () => {
      const res = togglePinBadge(cur.badges, badge.id);
      if (res.limited) return toast(`Você pode fixar até ${MAX_PINNED_BADGES} medalhas no topo.`, 'amber');
      cur.badges = res.badges;
      onSave(cur);
      haptic('light');
      playSfx('click');
      saveState();
      closeModal();
      render();
    };
    byId('pk-mv-del').onclick = () => {
      const idx = cur.badges.findIndex((b) => b.id === badge.id);
      if (idx < 0) return;
      const [removed] = cur.badges.splice(idx, 1);
      onSave(cur);
      playSfx('uncheck');
      saveState();
      closeModal();
      render();
      toastUndo(`Medalha "${removed.label}" removida.`, () => {
        cur.badges.splice(Math.min(idx, cur.badges.length), 0, removed);
        onSave(cur);
        saveState();
        render();
      });
    };
  }
}

/** Modal de personalização do tema do perfil (tema visual, foto, tipo de relação, frase, onde mora, telefone + contatos). */
export function openProfileLookModal({ title = 'Tema e perfil', kind = 'eu', profile, relation = '', onRelationSave = null, onSave, render }) {
  const cur = normalizeProfile(profile);
  let coverBg = cur.coverBg;
  let coverPattern = cur.coverPattern || 'none';
  let customBg = cur.customBg || '#13404a';
  let customAccent = cur.customAccent || '#40eac4';
  let coverImage = cur.coverImage;
  let avatar = cur.avatar;
  let frame = cur.frame || 'accent';
  const canPickContact = kind === 'person' && typeof navigator !== 'undefined' && !!navigator.contacts?.select;
  const orderedPatterns = kind === 'pet'
    ? [...PROFILE_PATTERNS.filter((x) => x.id === 'paws' || x.id === 'bones'), ...PROFILE_PATTERNS.filter((x) => x.id !== 'paws' && x.id !== 'bones')]
    : PROFILE_PATTERNS;

  openModal(
    title,
    `
      <div class="col" style="gap:12px">
        <div class="pk-edit-prev is-themed" id="pk-prev-cover" style="${profileThemeStyle({ coverBg, coverPattern, customBg, customAccent })}">
          <img id="pk-prev-cover-img" class="pk-theme-photo" alt="" ${safeImageUrl(coverImage) ? `src="${esc(safeImageUrl(coverImage))}"` : 'hidden'}>
          <span class="pk-theme-veil" aria-hidden="true"></span>
          <div class="pk-edit-av ${avatarFrameClass({ frame })}" id="pk-prev-av">
            ${safeImageUrl(avatar) ? `<img src="${esc(safeImageUrl(avatar))}" alt="">` : icon(kind === 'pet' ? 'paw' : 'user', 26)}
          </div>
        </div>

        <div class="row-wrap" style="gap:6px">
          <label class="btn btn-xs btn-cyan" style="cursor:pointer">${icon('image', 12)} Foto do perfil<input type="file" accept="image/*" class="hidden" id="pk-av-file"></label>
          <button type="button" class="btn btn-xs btn-ghost" id="pk-av-clear" ${avatar ? '' : 'hidden'}>Tirar foto</button>
          <label class="btn btn-xs btn-ghost" style="cursor:pointer">${icon('image', 12)} Fundo atmosférico<input type="file" accept="image/*" class="hidden" id="pk-cv-file"></label>
          <button type="button" class="btn btn-xs btn-ghost" id="pk-cv-clear" ${coverImage ? '' : 'hidden'}>Tirar fundo</button>
        </div>

        <div>
          <span class="label">Moldura da foto</span>
          <div class="fill-chips" id="pk-frames-row">
            ${AVATAR_FRAMES.map((f) => `<button type="button" class="fill-chip ${frame === f.id ? 'on' : ''}" data-pk-frame="${f.id}">${esc(f.label)}</button>`).join('')}
          </div>
        </div>

        <div>
          <div class="between mb-1">
            <span class="label mb-0">Tema do perfil (${COVER_THEMES.length})</span>
            <button type="button" class="tiny pk-custom-link ${coverBg === 'custom' ? 'active' : ''}" id="pk-use-custom">Cor livre</button>
          </div>
          <div class="pk-theme-grid is-scroll">
            ${COVER_THEMES.map((t) => `
              <button type="button" class="pk-theme-swatch ${coverBg === t.id ? 'active' : ''}" data-pk-bg="${t.id}" aria-label="${t.label}">
                <span class="pk-theme-dot" style="background:${t.bg};border-color:${t.accent}"><i style="background:${t.accent}"></i></span>
                <span class="tiny trunc-1">${t.label}</span>
              </button>`).join('')}
          </div>
          <div class="pk-custom-colors mt-2">
            <label class="pk-color-pick">
              <span class="wp-orb-swatch" style="background:${esc(customBg)}"><input type="color" id="pk-custom-bg" value="${esc(customBg)}" aria-label="Cor do fundo"></span>
              <span class="tiny muted">Fundo livre</span>
            </label>
            <label class="pk-color-pick">
              <span class="wp-orb-swatch" style="background:${esc(customAccent)}"><input type="color" id="pk-custom-acc" value="${esc(customAccent)}" aria-label="Cor de destaque"></span>
              <span class="tiny muted">Destaque</span>
            </label>
          </div>
        </div>

        <div>
          <span class="label">Padrão / Wallpaper fofo</span>
          <div class="pk-pattern-grid" id="pk-patterns-row">
            ${orderedPatterns.map((pt) => {
              const patUri = buildProfilePatternUri(pt.id, resolveProfileTheme({ coverBg, customBg, customAccent }).accent);
              return `<button type="button" class="pk-pattern-chip ${coverPattern === pt.id ? 'active' : ''}" data-pk-pat="${pt.id}" aria-pressed="${coverPattern === pt.id}">
                <span class="pk-pattern-swatch" style="--pk-pat-prev:${patUri};--pk-bg:${resolveProfileTheme({ coverBg, customBg, customAccent }).bg}"></span>
                <span class="tiny trunc-1">${esc(pt.label)}</span>
              </button>`;
            }).join('')}
          </div>
        </div>

        ${kind === 'person' && onRelationSave
          ? field('Tipo de relação', input('pk-rel', relation, 'maxlength="40" placeholder="Ex: Família, Amizade, Amor"') + suggest('pk-rel', RELATION_SUGGESTIONS))
          : ''}

        ${field('Frase ou título (opcional)', input('pk-headline', cur.headline, 'maxlength="100" placeholder="Ex: Apaixonado por música e jogos"'))}
        ${kind !== 'pet' ? field('Onde mora (opcional)', input('pk-location', cur.location, 'maxlength="100" placeholder="Ex: Curitiba, PR"')) : ''}

        ${kind === 'person' ? `
          <div class="field mb-0">
            <div class="between mb-1">
              <label class="label mb-0" for="pk-phone">Telefone / WhatsApp (opcional)</label>
              ${canPickContact ? `<button type="button" class="btn btn-xs btn-cyan" id="pk-pick-contact">${icon('users', 12)} Pegar dos contatos</button>` : ''}
            </div>
            ${input('pk-phone', cur.phone, 'type="tel" maxlength="30" placeholder="(11) 99999-9999"')}
          </div>` : ''}
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
     <button type="button" class="btn btn-primary" id="pk-save">Salvar</button>`,
    { noAutoFocus: true }
  );

  const paint = () => {
    const cov = byId('pk-prev-cover');
    const cImg = byId('pk-prev-cover-img');
    const th = resolveProfileTheme({ coverBg, customBg, customAccent });
    const pat = buildProfilePatternUri(coverPattern, th.accent);
    if (cov) {
      cov.style.setProperty('--pk-bg', th.bg);
      cov.style.setProperty('--pk-accent', th.accent);
      cov.style.setProperty('--pk-pattern', pat);
    }
    document.querySelectorAll('[data-pk-pat]').forEach((b) => {
      const on = b.dataset.pkPat === coverPattern;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      const sw = b.querySelector('.pk-pattern-swatch');
      if (sw) {
        sw.style.setProperty('--pk-pat-prev', buildProfilePatternUri(b.dataset.pkPat, th.accent));
        sw.style.setProperty('--pk-bg', th.bg);
      }
    });
    if (cImg) {
      const s = safeImageUrl(coverImage);
      if (s) cImg.src = s;
      cImg.hidden = !s;
    }
    const avEl = byId('pk-prev-av');
    if (avEl) {
      const s = safeImageUrl(avatar);
      avEl.className = `pk-edit-av ${avatarFrameClass({ frame })}`;
      avEl.innerHTML = s ? `<img src="${esc(s)}" alt="">` : icon(kind === 'pet' ? 'paw' : 'user', 26);
    }
    if (byId('pk-av-clear')) byId('pk-av-clear').hidden = !avatar;
    if (byId('pk-cv-clear')) byId('pk-cv-clear').hidden = !coverImage;
    document.querySelectorAll('[data-pk-bg]').forEach((b) => b.classList.toggle('active', b.dataset.pkBg === coverBg));
    byId('pk-use-custom')?.classList.toggle('active', coverBg === 'custom');
    document.querySelectorAll('[data-pk-frame]').forEach((b) => b.classList.toggle('on', b.dataset.pkFrame === frame));
    const bgOrb = byId('pk-custom-bg')?.parentElement;
    if (bgOrb) bgOrb.style.background = customBg;
    const accOrb = byId('pk-custom-acc')?.parentElement;
    if (accOrb) accOrb.style.background = customAccent;
  };

  document.querySelectorAll('[data-pk-bg]').forEach((b) => {
    b.onclick = () => { coverBg = b.dataset.pkBg; paint(); };
  });
  document.querySelectorAll('[data-pk-pat]').forEach((b) => {
    b.onclick = () => { coverPattern = b.dataset.pkPat; paint(); };
  });
  byId('pk-use-custom').onclick = () => { coverBg = 'custom'; paint(); };
  byId('pk-custom-bg').oninput = (e) => { customBg = e.target.value; coverBg = 'custom'; paint(); };
  byId('pk-custom-acc').oninput = (e) => { customAccent = e.target.value; coverBg = 'custom'; paint(); };
  document.querySelectorAll('[data-pk-frame]').forEach((b) => {
    b.onclick = () => { frame = b.dataset.pkFrame; paint(); };
  });
  byId('pk-av-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 360, 0.84, { aspect: '1:1', previewMode: 'avatar', title: 'Ajustar foto de perfil' })
      .then((u) => { avatar = u; paint(); })
      .catch((err) => { if (!err?.cancelled) toast('Não consegui abrir esta foto.', 'rose'); });
  };
  byId('pk-cv-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 900, 0.82, { aspect: '16:9', previewMode: 'cover', title: 'Ajustar capa' })
      .then((u) => { coverImage = u; paint(); })
      .catch((err) => { if (!err?.cancelled) toast('Não consegui abrir esta imagem.', 'rose'); });
  };
  byId('pk-av-clear').onclick = () => { avatar = ''; paint(); };
  byId('pk-cv-clear').onclick = () => { coverImage = ''; paint(); };

  const pickBtn = byId('pk-pick-contact');
  if (pickBtn) {
    pickBtn.onclick = async () => {
      try {
        const picked = await navigator.contacts.select(['name', 'tel', 'address'], { multiple: false });
        const c = picked?.[0];
        if (!c) return;
        if (c.tel?.[0] && byId('pk-phone')) byId('pk-phone').value = c.tel[0];
        const addr = c.address?.[0]?.city || c.address?.[0]?.addressLine?.[0] || '';
        if (addr && byId('pk-location') && !byId('pk-location').value.trim()) byId('pk-location').value = addr;
        toast('Contato preenchido!', 'emerald');
      } catch (err) {
        toast('Não foi possível acessar os contatos neste aparelho.', 'amber');
      }
    };
  }

  byId('pk-save').onclick = () => {
    const next = {
      ...cur,
      coverBg,
      coverPattern,
      customBg: coverBg === 'custom' ? customBg : cur.customBg,
      customAccent: coverBg === 'custom' ? customAccent : cur.customAccent,
      coverImage,
      avatar,
      frame,
      headline: val('pk-headline'),
      location: kind !== 'pet' ? val('pk-location') : cur.location,
      phone: kind === 'person' ? val('pk-phone') : cur.phone
    };
    if (kind === 'person' && onRelationSave) onRelationSave(val('pk-rel'));
    onSave(next);
    haptic('success');
    playSfx('task_complete');
    saveState();
    closeModal();
    render();
  };
}

/** Modal visual em abas com multi-seleção para escolher medalhas bordadas. */
export function openAddBadgeModal({ kind = 'eu', profile, onSave, render }) {
  const cur = normalizeProfile(profile);
  const tabs = kind === 'pet'
    ? [['all', 'Todas'], ['pet', 'Pet'], ['sims', 'Personalidade'], ['neuro', 'Neuro/PCD'], ['create', 'Criar']]
    : [['all', 'Todas'], ['sims', 'Personalidade'], ['hobbies', 'Hobbies'], ['lifestyle', 'Estilo'], ['neuro', 'Neuro/PCD'], ['zodiac', 'Signos'], ['teams', 'Times'], ['create', 'Criar']];
  let activeTab = tabs[0][0];
  let query = '';
  let chosenTone = 'violet';
  let customImage = '';

  const selectedMap = new Map(cur.badges.map((b) => [b.label.toLowerCase(), { ...b }]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  const buildAllCatalogItems = () => {
    const list = [];
    for (const [tk] of tabs) {
      if (tk === 'create' || tk === 'all') continue;
      if (tk === 'teams') {
        TEAM_CATALOG.forEach((t) => list.push({ label: t.name, category: 'team', tone: t.tone, ico: 'flag', teamId: t.id, art: t.image }));
      } else {
        const g = TRAIT_CATALOG[tk];
        if (!g) continue;
        g.items.forEach((lbl) => list.push({ label: lbl, category: tk, tone: g.tone, ico: g.ico, teamId: '', art: resolveBadgeArt({ label: lbl, tone: g.tone }, safeImageUrl) }));
      }
    }
    return list;
  };
  const allItems = buildAllCatalogItems();

  const renderGridHtml = () => {
    const q = norm(query);
    if (activeTab === 'create' && !q) {
      return `
        <div class="card col" style="gap:8px">
          <div class="row" style="gap:8px;align-items:center">
            <img id="pk-b-prev" class="pk-badge-prev" src="${esc(resolveBadgeArt({ label: '★', tone: chosenTone, image: customImage }, safeImageUrl))}" alt="">
            <div class="flex-1">${input('pk-b-lbl', '', 'maxlength="36" placeholder="Ex: Meu time, Banda, Curso..."')}</div>
          </div>
          <div class="row-wrap" style="gap:6px">
            <label class="btn btn-xs btn-cyan" style="cursor:pointer">${icon('image', 12)} Imagem<input type="file" accept="image/*" class="hidden" id="pk-b-file"></label>
            <button type="button" class="btn btn-xs btn-ghost" id="pk-b-img-clear" ${customImage ? '' : 'hidden'}>Limpar</button>
          </div>
          ${input('pk-b-url', '', 'type="url" placeholder="Ou URL de imagem (https://...)"')}
          <div class="fill-chips" id="pk-b-tones">
            ${BADGE_TONES.map(([id, lbl]) => `<button type="button" class="fill-chip ${id === chosenTone ? 'on' : ''}" data-pk-tone="${id}">${lbl}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-sm btn-primary" id="pk-b-custom-add">Adicionar à seleção</button>
        </div>`;
    }
    const renderPickBtn = (it) => {
      const on = selectedMap.has(it.label.toLowerCase());
      return `
        <button type="button" class="pk-badge-pick ${on ? 'active' : ''}" data-pk-pick-lbl="${esc(it.label)}" data-cat="${esc(it.category)}" data-tone="${esc(it.tone)}" data-ico="${esc(it.ico)}" data-team="${esc(it.teamId)}" aria-pressed="${on}">
          <span class="pk-badge-pick-art">
            <img src="${esc(it.art)}" alt="" loading="lazy">
            ${on ? `<span class="pk-badge-pick-chk" aria-hidden="true">${icon('check', 10)}</span>` : ''}
          </span>
          <span class="pk-badge-pick-lbl">${esc(it.label)}</span>
        </button>`;
    };
    if (activeTab === 'all' && !q) {
      const sections = tabs
        .filter(([tk]) => tk !== 'all' && tk !== 'create')
        .map(([tk, lbl]) => {
          const secItems = allItems.filter((it) => (tk === 'teams' ? it.category === 'team' : it.category === tk));
          if (!secItems.length) return '';
          return `
            <div class="pk-badge-sec">
              <div class="between pk-badge-sec-head">
                <span class="label mb-0">${esc(lbl)}</span>
                <span class="tiny dim mono">${secItems.length}</span>
              </div>
              <div class="pk-badge-picker-grid is-all">
                ${secItems.map(renderPickBtn).join('')}
              </div>
            </div>`;
        })
        .join('');
      return `<div class="pk-badge-all-scroll">${sections}</div>`;
    }
    const items = q
      ? allItems.filter((it) => norm(it.label).includes(q))
      : allItems.filter((it) => (activeTab === 'teams' ? it.category === 'team' : it.category === activeTab));
    if (!items.length) return '<p class="tiny muted" style="text-align:center;padding:18px 0">Nenhuma medalha encontrada.</p>';
    return `<div class="pk-badge-picker-grid">${items.map(renderPickBtn).join('')}</div>`;
  };

  const syncFooter = () => {
    const btn = byId('pk-b-save-all');
    if (btn) btn.textContent = `Salvar medalhas (${selectedMap.size})`;
  };

  const bindGrid = () => {
    document.querySelectorAll('[data-pk-pick-lbl]').forEach((btn) => {
      btn.onclick = () => {
        const label = btn.dataset.pkPickLbl;
        const key = label.toLowerCase();
        if (selectedMap.has(key)) {
          selectedMap.delete(key);
          btn.classList.remove('active');
          btn.setAttribute('aria-pressed', 'false');
          btn.querySelector('.pk-badge-pick-chk')?.remove();
        } else {
          selectedMap.set(key, {
            id: uid('bd'),
            label,
            category: btn.dataset.cat,
            tone: btn.dataset.tone,
            ico: btn.dataset.ico,
            image: '',
            teamId: btn.dataset.team || '',
            pinned: false
          });
          btn.classList.add('active');
          btn.setAttribute('aria-pressed', 'true');
          btn.querySelector('.pk-badge-pick-art')?.insertAdjacentHTML('beforeend', `<span class="pk-badge-pick-chk" aria-hidden="true">${icon('check', 10)}</span>`);
        }
        playSfx('click');
        haptic('light');
        syncFooter();
      };
    });

    if (activeTab === 'create' && !norm(query)) {
      const paintPrev = () => {
        const prev = byId('pk-b-prev');
        const clr = byId('pk-b-img-clear');
        const img = customImage || safeImageUrl(val('pk-b-url'));
        if (prev) prev.src = resolveBadgeArt({ label: val('pk-b-lbl') || '★', tone: chosenTone, image: img }, safeImageUrl);
        if (clr) clr.hidden = !customImage && !val('pk-b-url');
      };
      document.querySelectorAll('[data-pk-tone]').forEach((btn) => {
        btn.onclick = () => {
          chosenTone = btn.dataset.pkTone;
          document.querySelectorAll('[data-pk-tone]').forEach((x) => x.classList.toggle('on', x.dataset.pkTone === chosenTone));
          paintPrev();
        };
      });
      if (byId('pk-b-lbl')) byId('pk-b-lbl').oninput = paintPrev;
      if (byId('pk-b-url')) byId('pk-b-url').oninput = paintPrev;
      if (byId('pk-b-file')) {
        byId('pk-b-file').onchange = (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          compressImageFileToDataUrl(f, 160, 0.85, { aspect: '1:1', round: true, title: 'Ajustar ícone da medalha' })
            .then((u) => { customImage = u; paintPrev(); })
            .catch((err) => { if (!err?.cancelled) toast('Não consegui abrir esta imagem.', 'rose'); });
        };
      }
      if (byId('pk-b-img-clear')) {
        byId('pk-b-img-clear').onclick = () => { customImage = ''; if (byId('pk-b-url')) byId('pk-b-url').value = ''; paintPrev(); };
      }
      if (byId('pk-b-custom-add')) {
        byId('pk-b-custom-add').onclick = () => {
          const clean = val('pk-b-lbl');
          if (!clean) return toast('Escreva o nome da medalha.', 'amber');
          const rawUrl = val('pk-b-url');
          const safeUrl = rawUrl ? safeImageUrl(rawUrl) : '';
          if (rawUrl && !safeUrl) return toast('Cole uma URL válida começando com https://', 'amber');
          selectedMap.set(clean.toLowerCase(), {
            id: uid('bd'),
            label: clean,
            category: 'custom',
            tone: chosenTone,
            ico: 'flag',
            image: customImage || safeUrl,
            teamId: '',
            pinned: false
          });
          customImage = '';
          if (byId('pk-b-lbl')) byId('pk-b-lbl').value = '';
          if (byId('pk-b-url')) byId('pk-b-url').value = '';
          paintPrev();
          syncFooter();
          playSfx('pop');
          toast(`"${clean}" adicionada à seleção!`, 'emerald');
        };
      }
    }
  };

  openModal(
    'Escolher medalhas',
    `
      <div class="col" style="gap:10px">
        <input class="input" id="pk-badge-q" type="search" placeholder="Buscar medalha, signo ou time..." autocomplete="off">
        <div class="pk-badge-tabs" role="tablist" aria-label="Categorias de medalhas">
          ${tabs.map(([tid, lbl]) => `<button type="button" role="tab" aria-selected="${tid === activeTab}" class="pk-badge-tab ${tid === activeTab ? 'active' : ''}" data-pk-btab="${tid}">${esc(lbl)}</button>`).join('')}
        </div>
        <div id="pk-badge-stage">${renderGridHtml()}</div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
     <button type="button" class="btn btn-primary" id="pk-b-save-all">Salvar medalhas (${selectedMap.size})</button>`,
    { noAutoFocus: true }
  );

  const repaintStage = () => {
    const stage = byId('pk-badge-stage');
    if (stage) stage.innerHTML = renderGridHtml();
    document.querySelectorAll('[data-pk-btab]').forEach((b) => {
      const on = b.dataset.pkBtab === activeTab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    bindGrid();
  };

  document.querySelectorAll('[data-pk-btab]').forEach((b) => {
    b.onclick = () => { activeTab = b.dataset.pkBtab; query = ''; if (byId('pk-badge-q')) byId('pk-badge-q').value = ''; repaintStage(); };
  });
  byId('pk-badge-q').oninput = (e) => { query = e.target.value; repaintStage(); };
  byId('pk-b-save-all').onclick = () => {
    const nextList = [...selectedMap.values()];
    let pinnedCount = nextList.filter((b) => b.pinned).length;
    for (const b of nextList) {
      if (pinnedCount >= MAX_PINNED_BADGES) break;
      if (!b.pinned) { b.pinned = true; pinnedCount++; }
    }
    cur.badges = nextList;
    onSave(cur);
    playSfx('task_complete');
    haptic('success');
    saveState();
    closeModal();
    render();
  };
  bindGrid();
}

/** Modal de Favoritos (Ama / Gosta / Não gosta). */
export function openFavoritesModal({ profile, onSave, render }) {
  const cur = normalizeProfile(profile);
  const draft = {
    love: [...cur.favorites.love],
    like: [...cur.favorites.like],
    dislike: [...cur.favorites.dislike]
  };
  const sections = [
    ['love', 'Ama', 'is-love', 'heartFill', 'Ex: Café, Lamen, Gatos'],
    ['like', 'Gosta', 'is-like', 'star', 'Ex: Chuva, Livros, Passear'],
    ['dislike', 'Odeia / Evita', 'is-dislike', 'x', 'Ex: Barulho alto, Coentro']
  ];
  const draw = () => {
    openModal(
      'Favoritos',
      `
        <div class="pk-tastes-board">
          ${sections.map(([key, label, cls, ico, ph]) => `
            <div class="pk-taste-box ${cls}">
              <div class="pk-taste-head">${icon(ico, 12)} <span>${label}</span></div>
              <div class="pk-taste-chips mb-2">
                ${draft[key].map((item, idx) => `
                  <button type="button" class="pk-taste-chip" data-pk-rm="${key}" data-idx="${idx}" aria-label="Remover ${esc(item)}">${esc(item)} ×</button>
                `).join('') || '<span class="tiny muted">Nenhum ainda</span>'}
              </div>
              <div class="row" style="gap:6px">
                <input class="input flex-1" id="pk-f-inp-${key}" placeholder="${ph}" autocomplete="off">
                <button type="button" class="btn btn-sm btn-ghost" data-pk-add="${key}">+</button>
              </div>
            </div>
          `).join('')}
        </div>
      `,
      `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
       <button type="button" class="btn btn-primary" id="pk-f-save">Salvar</button>`,
      { noAutoFocus: true }
    );
    const addItems = (key) => {
      const inp = byId(`pk-f-inp-${key}`);
      const parts = String(inp?.value || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!parts.length) return;
      for (const p of parts) {
        if (!draft[key].some((x) => x.toLowerCase() === p.toLowerCase())) draft[key].push(p);
      }
      draw();
    };
    document.querySelectorAll('[data-pk-add]').forEach((b) => {
      b.onclick = () => addItems(b.dataset.pkAdd);
    });
    document.querySelectorAll('[data-pk-rm]').forEach((b) => {
      b.onclick = () => {
        draft[b.dataset.pkRm].splice(Number(b.dataset.idx), 1);
        draw();
      };
    });
    sections.forEach(([key]) => {
      byId(`pk-f-inp-${key}`)?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addItems(key);
        }
      });
    });
    byId('pk-f-save').onclick = () => {
      sections.forEach(([key]) => {
        const inp = byId(`pk-f-inp-${key}`);
        const parts = String(inp?.value || '').split(',').map((x) => x.trim()).filter(Boolean);
        for (const p of parts) {
          if (!draft[key].some((x) => x.toLowerCase() === p.toLowerCase())) draft[key].push(p);
        }
      });
      cur.favorites = { love: draft.love, like: draft.like, dislike: draft.dislike };
      onSave(cur);
      playSfx('pop');
      saveState();
      closeModal();
      render();
    };
  };
  draw();
}

/** Modal para criar ou editar uma Pergunta & Resposta específica do perfil. */
export function openQaModal({ kind = 'eu', profile, item = null, onSave, render }) {
  const cur = normalizeProfile(profile);
  const prompts = DEFAULT_QA_PROMPTS[kind] || DEFAULT_QA_PROMPTS.eu;
  openModal(
    item ? 'Editar pergunta' : 'Pergunta do perfil',
    `
      ${field('Pergunta', input('pk-q', item?.q || '', 'maxlength="100" placeholder="Escolha ou escreva"') + (item ? '' : suggest('pk-q', prompts)))}
      ${field('Resposta', `<textarea class="textarea" id="pk-a" maxlength="600">${esc(item?.a || '')}</textarea>`, true)}
    `,
    `${item ? '<button type="button" class="btn btn-ghost" id="pk-q-del">Apagar</button>' : ''}
     <button type="button" class="btn btn-primary" id="pk-q-save">Salvar</button>`
  );
  if (item) {
    byId('pk-q-del').onclick = () => {
      const idx = cur.qa.findIndex((x) => x.id === item.id);
      if (idx < 0) return;
      const [removed] = cur.qa.splice(idx, 1);
      onSave(cur);
      saveState();
      closeModal();
      render();
      toastUndo('Pergunta removida.', () => { cur.qa.splice(idx, 0, removed); onSave(cur); saveState(); render(); });
    };
  }
  byId('pk-q-save').onclick = () => {
    const q = val('pk-q');
    if (!q) return toast('Escreva a pergunta.', 'amber');
    const a = val('pk-a');
    if (item) {
      const target = cur.qa.find((x) => x.id === item.id);
      if (target) Object.assign(target, { q, a });
    } else {
      cur.qa.push({ id: uid('qa'), q, a });
    }
    onSave(cur);
    playSfx('pop');
    saveState();
    closeModal();
    render();
  };
}

/** Modal de foto do mural: visualização limpa no modo padrão; edição de legenda e exclusão no modo edição. */
export function openMuralPhotoModal({ profile, item, editing = false, onSave, render }) {
  const cur = normalizeProfile(profile);
  const src = esc(safeImageUrl(item.src));
  if (!editing) {
    openModal(
      item.caption || 'Foto do mural',
      `<div class="pk-lightbox">
        <img class="eu-photo" src="${src}" alt="">
        ${item.caption ? `<p class="small pk-lightbox-cap">${esc(item.caption)}</p>` : ''}
        ${item.addedOn ? `<span class="tiny muted">${fmtFullDateBR(item.addedOn)}</span>` : ''}
      </div>`,
      '<button type="button" class="btn btn-primary w-full" data-action="close-modal">Fechar</button>',
      { noAutoFocus: true }
    );
    return;
  }
  openModal(
    'Editar foto do mural',
    `<img class="eu-photo mb-3" src="${src}" alt="">${field('Legenda (opcional)', input('pk-m-cap', item.caption || '', 'maxlength="80"'), true)}`,
    `<button type="button" class="btn btn-ghost" id="pk-m-del">Apagar</button>
     <button type="button" class="btn btn-primary" id="pk-m-save">Salvar</button>`,
    { noAutoFocus: true }
  );
  byId('pk-m-del').onclick = () => {
    const idx = cur.mural.findIndex((x) => x.id === item.id);
    if (idx < 0) return;
    const [removed] = cur.mural.splice(idx, 1);
    onSave(cur);
    saveState();
    closeModal();
    render();
    toastUndo('Foto removida.', () => { cur.mural.splice(idx, 0, removed); onSave(cur); saveState(); render(); });
  };
  byId('pk-m-save').onclick = () => {
    const target = cur.mural.find((x) => x.id === item.id);
    if (target) target.caption = val('pk-m-cap');
    onSave(cur);
    saveState();
    closeModal();
    render();
  };
}

/** Cria mapa pronto de actions/changes para plugar ProfileKit em qualquer módulo (Eu, Relações, Pets). */
export function createProfileHandlers({ prefix, kind, getProfile, setProfile, getRelation = null, setRelation = null }) {
  const actions = {
    [`${prefix}-look`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      openProfileLookModal({
        title: kind === 'pet' ? 'Tema e perfil do pet' : kind === 'person' ? 'Tema e perfil' : 'Tema e meu perfil',
        kind,
        profile: p,
        relation: getRelation ? getRelation() : '',
        onRelationSave: setRelation,
        onSave: setProfile,
        render
      });
    },
    [`${prefix}-badge-add`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      openAddBadgeModal({ kind, profile: p, onSave: setProfile, render });
    },
    [`${prefix}-badge-view`]: (el, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const badge = cur.badges.find((b) => b.id === el.dataset.id);
      if (badge) openBadgeViewModal({ badge, profile: cur, editing: vidaEdit(), onSave: setProfile, render });
    },
    [`${prefix}-badge-pin`]: (el, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const res = togglePinBadge(cur.badges, el.dataset.id);
      if (res.limited) return toast(`Você pode fixar até ${MAX_PINNED_BADGES} medalhas no topo.`, 'amber');
      cur.badges = res.badges;
      setProfile(cur);
      haptic('light');
      playSfx('click');
      saveState();
      render();
    },
    [`${prefix}-badge-del`]: (el, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const idx = cur.badges.findIndex((b) => b.id === el.dataset.id);
      if (idx < 0) return;
      const [removed] = cur.badges.splice(idx, 1);
      setProfile(cur);
      playSfx('uncheck');
      saveState();
      render();
      toastUndo(`Medalha "${removed.label}" removida.`, () => {
        const fresh = normalizeProfile(getProfile() || cur);
        fresh.badges.splice(Math.min(idx, fresh.badges.length), 0, removed);
        setProfile(fresh);
        saveState();
        render();
      });
    },
    [`${prefix}-fav-edit`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      openFavoritesModal({ profile: p, onSave: setProfile, render });
    },
    [`${prefix}-qa-add`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      openQaModal({ kind, profile: p, onSave: setProfile, render });
    },
    [`${prefix}-qa-edit`]: (el, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const item = cur.qa.find((x) => x.id === el.dataset.id);
      if (item) openQaModal({ kind, profile: cur, item, onSave: setProfile, render });
    },
    [`${prefix}-mural-open`]: (el, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const item = cur.mural.find((x) => x.id === el.dataset.id);
      if (item) openMuralPhotoModal({ profile: cur, item, editing: vidaEdit(), onSave: setProfile, render });
    }
  };

  const changes = {
    [`${prefix}-mural-add`]: async (el, render) => {
      const files = Array.from(el.files || []);
      el.value = '';
      if (!files.length) return;
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const left = MAX_MURAL - cur.mural.length;
      if (left <= 0) return toast(`O mural guarda até ${MAX_MURAL} fotos.`, 'amber');
      const batch = files.slice(0, left);
      try {
        const urls = batch.length === 1
          ? [await compressImageFileToDataUrl(batch[0], 900, 0.8, { aspect: 'free', title: 'Ajustar foto do mural' })]
          : await compressImageFilesToDataUrls(batch, 900, 0.8, { aspect: 'free', title: 'Ajustar fotos do mural' });
        const added = [];
        for (const raw of urls) {
          const src = safeImageUrl(raw);
          if (!src) continue;
          const photo = { id: uid('mf'), src, caption: '', addedOn: todayISO() };
          cur.mural.unshift(photo);
          added.push(photo);
        }
        if (!added.length) throw new Error('formato');
        setProfile(cur);
        saveState();
        render();
        if (added.length === 1) {
          openMuralPhotoModal({ profile: cur, item: added[0], editing: true, onSave: setProfile, render });
        } else {
          toast(`${added.length} fotos adicionadas ao mural!`, 'emerald');
        }
      } catch (err) {
        if (!err?.cancelled) toast('Não consegui abrir essas fotos.', 'amber');
      }
    }
  };

  return { actions, changes };
}
