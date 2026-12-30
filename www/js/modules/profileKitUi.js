/**
 * UI compartilhada de Perfis (Eu, Relações e Pets):
 * tema personalizado (sem capa estilo LinkedIn), avatar centralizado, tipo de relação,
 * medalhas de escoteiro (somente ícone; toque para inspecionar), favoritos, perguntas e mural estético.
 * Respeita modo visualização padrão + modo edição ativado pelo lápis.
 */
import { saveState } from '../state.js';
import { compressImageFileToDataUrl, esc, fmtFullDateBR, safeImageUrl, toast, toastUndo, todayISO, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import {
  AVATAR_FRAMES, BADGE_TONES, COVER_THEMES, DEFAULT_QA_PROMPTS, MAX_PINNED_BADGES, TRAIT_CATALOG,
  avatarFrameClass, coverThemeOf, mapsQueryUrl, normalizeProfile, profileThemeStyle, sortedBadges, togglePinBadge, whatsappUrl
} from '../services/models/profileKit.js';
import { TEAM_CATALOG, resolveBadgeArt } from '../services/models/badgeArt.js';
import { byId, field, input, suggest, val } from './formKit.js';
import { vidaEdit } from './vidaShell.js';

const MAX_MURAL = 24;
const RELATION_SUGGESTIONS = ['Família', 'Amizade', 'Amor', 'Trabalho', 'Colega', 'Vizinho'];
const CATEGORY_LABELS = {
  team: 'Time do coração',
  neuro: 'Acessibilidade & Neurodivergência',
  sims: 'Traço de personalidade',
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

  return `
    <div class="pk-hero is-themed mb-3" style="${profileThemeStyle(p)}">
      ${bgSrc ? `<img src="${esc(bgSrc)}" alt="" class="pk-theme-photo"><span class="pk-theme-veil" aria-hidden="true"></span>` : ''}
      ${editing && editAction ? `<button type="button" class="pk-theme-edit" data-action="${esc(editAction)}" aria-label="Personalizar tema e perfil">${icon('sparkles', 12)} <span>Tema & moldura</span></button>` : ''}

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
        <div class="pk-fav-rows">
          ${fav.love.length ? `<div class="pk-fav-line"><span class="pk-fav-tag is-love">Ama</span><span class="tiny">${fav.love.map(esc).join(' · ')}</span></div>` : ''}
          ${fav.like.length ? `<div class="pk-fav-line"><span class="pk-fav-tag is-like">Gosta</span><span class="tiny">${fav.like.map(esc).join(' · ')}</span></div>` : ''}
          ${fav.dislike.length ? `<div class="pk-fav-line"><span class="pk-fav-tag is-dislike">Evita</span><span class="tiny muted">${fav.dislike.map(esc).join(' · ')}</span></div>` : ''}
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
          ? `<label class="btn btn-xs btn-ghost" style="cursor:pointer">${icon('image', 12)} + Foto<input type="file" accept="image/*" class="eu-file" data-action="${prefix}-mural-add"></label>`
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
  let coverImage = cur.coverImage;
  let avatar = cur.avatar;
  let frame = cur.frame || 'accent';
  const canPickContact = kind === 'person' && typeof navigator !== 'undefined' && !!navigator.contacts?.select;

  openModal(
    title,
    `
      <div class="col" style="gap:12px">
        <div class="pk-edit-prev is-themed" id="pk-prev-cover" style="${profileThemeStyle({ coverBg })}">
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
          <span class="label">Tema do perfil</span>
          <div class="pk-theme-grid">
            ${COVER_THEMES.map((t) => `
              <button type="button" class="pk-theme-swatch ${coverBg === t.id ? 'active' : ''}" data-pk-bg="${t.id}" aria-label="${t.label}">
                <span class="pk-theme-dot" style="background:${t.bg};border-color:${t.accent}"><i style="background:${t.accent}"></i></span>
                <span class="tiny trunc-1">${t.label}</span>
              </button>`).join('')}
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
    const th = coverThemeOf(coverBg);
    if (cov) {
      cov.style.setProperty('--pk-bg', th.bg);
      cov.style.setProperty('--pk-accent', th.accent);
    }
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
    document.querySelectorAll('[data-pk-frame]').forEach((b) => b.classList.toggle('on', b.dataset.pkFrame === frame));
  };

  document.querySelectorAll('[data-pk-bg]').forEach((b) => {
    b.onclick = () => { coverBg = b.dataset.pkBg; paint(); };
  });
  document.querySelectorAll('[data-pk-frame]').forEach((b) => {
    b.onclick = () => { frame = b.dataset.pkFrame; paint(); };
  });
  byId('pk-av-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 360, 0.84, { aspect: '1:1', title: 'Ajustar foto de perfil' })
      .then((u) => { avatar = u; paint(); })
      .catch((err) => { if (!err?.cancelled) toast('Não consegui abrir esta foto.', 'rose'); });
  };
  byId('pk-cv-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 900, 0.82, { aspect: '16:9', title: 'Ajustar capa' })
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

/** Modal para adicionar Medalha (Traço ilustrado, Escudo de Time embutido ou imagem personalizada). */
export function openAddBadgeModal({ kind = 'eu', profile, onSave, render }) {
  const cur = normalizeProfile(profile);
  const groups = kind === 'pet'
    ? ['pet', 'neuro', 'identity']
    : ['neuro', 'sims', 'identity'];
  const existing = new Set(cur.badges.map((b) => b.label.toLowerCase()));
  let chosenTone = 'violet';
  let customImage = '';

  const renderTeamChips = (query = '') => {
    const q = String(query || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const list = q
      ? TEAM_CATALOG.filter((t) => `${t.name} ${t.abbr} ${t.group}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q))
      : TEAM_CATALOG;
    if (!list.length) return '<span class="tiny muted">Nenhum time encontrado — crie abaixo com imagem.</span>';
    return list.map((t) => {
      const has = existing.has(t.name.toLowerCase());
      return `
        <button type="button" class="fill-chip pk-img-chip ${has ? 'on' : ''}" data-pk-team="${esc(t.id)}" ${has ? 'disabled' : ''}>
          <img class="pk-badge-img" src="${esc(t.image)}" alt="" loading="lazy">
          <span>${esc(t.name)}</span>
        </button>`;
    }).join('');
  };

  openModal(
    'Adicionar medalha',
    `
      <div class="col" style="gap:14px">
        ${kind !== 'pet' ? `
          <div class="card col" style="gap:8px">
            <div class="between">
              <span class="label mb-0">Times do coração (escudos embutidos)</span>
              <span class="tiny dim">${TEAM_CATALOG.length} clubes</span>
            </div>
            <input class="input" id="pk-team-q" type="search" placeholder="Filtrar time (Ex: Flamengo, Palmeiras, Real...)" autocomplete="off">
            <div class="fill-chips pk-teams-scroll" id="pk-teams-list">
              ${renderTeamChips('')}
            </div>
          </div>` : ''}

        ${groups.map((gk) => {
          const g = TRAIT_CATALOG[gk];
          return `
            <div>
              <span class="label">${esc(g.label)}</span>
              <div class="fill-chips">
                ${g.items.map((lbl) => {
                  const has = existing.has(lbl.toLowerCase());
                  const art = resolveBadgeArt({ label: lbl, tone: g.tone }, safeImageUrl);
                  return `
                    <button type="button" class="fill-chip pk-img-chip ${has ? 'on' : ''}" data-pk-preset="${esc(lbl)}" data-cat="${gk}" data-tone="${g.tone}" data-ico="${g.ico}" ${has ? 'disabled' : ''}>
                      <img class="pk-badge-img" src="${esc(art)}" alt="" loading="lazy">
                      <span>${esc(lbl)}</span>
                    </button>`;
                }).join('')}
              </div>
            </div>`;
        }).join('')}

        <div class="card col" style="gap:8px">
          <span class="label mb-0">Medalha personalizada com imagem</span>
          <div class="row" style="gap:8px;align-items:center">
            <img id="pk-b-prev" class="pk-badge-prev" src="${esc(resolveBadgeArt({ label: '★', tone: chosenTone }, safeImageUrl))}" alt="">
            <div class="flex-1">
              ${input('pk-b-lbl', '', 'maxlength="36" placeholder="Ex: Meu time, Signo, Banda, Personagem"')}
            </div>
          </div>
          <div class="row-wrap" style="gap:6px">
            <label class="btn btn-xs btn-cyan" style="cursor:pointer">${icon('image', 12)} Imagem do aparelho<input type="file" accept="image/*" class="hidden" id="pk-b-file"></label>
            <button type="button" class="btn btn-xs btn-ghost" id="pk-b-img-clear" hidden>Limpar imagem</button>
          </div>
          ${input('pk-b-url', '', 'type="url" placeholder="Ou cole URL de imagem online (https://...)"')}
          <div class="fill-chips" id="pk-b-tones">
            ${BADGE_TONES.map(([id, lbl]) => `<button type="button" class="fill-chip ${id === chosenTone ? 'on' : ''}" data-pk-tone="${id}">${lbl}</button>`).join('')}
          </div>
          <label class="row" style="gap:8px;cursor:pointer">
            <input type="checkbox" id="pk-b-pin" ${cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES ? 'checked' : ''}>
            <span class="small">Fixar no topo do perfil</span>
          </label>
          <button type="button" class="btn btn-sm btn-primary" id="pk-b-custom-add">Adicionar medalha</button>
        </div>
      </div>
    `,
    '<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>',
    { noAutoFocus: true }
  );

  const pushBadge = (label, category, tone, ico, pin, extra = {}) => {
    const clean = String(label || '').trim();
    if (!clean) return toast('Escreva o nome da medalha.', 'amber');
    if (cur.badges.some((b) => b.label.toLowerCase() === clean.toLowerCase())) return toast('Essa medalha já está no perfil.', 'amber');
    const canPin = pin && cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES;
    cur.badges.push({
      id: uid('bd'),
      label: clean,
      category,
      tone,
      ico,
      image: String(extra.image || ''),
      teamId: String(extra.teamId || ''),
      pinned: canPin
    });
    onSave(cur);
    playSfx('pop');
    haptic('light');
    saveState();
    closeModal();
    render();
  };

  const bindTeamClicks = () => {
    document.querySelectorAll('[data-pk-team]').forEach((btn) => {
      btn.onclick = () => {
        const tm = TEAM_CATALOG.find((t) => t.id === btn.dataset.pkTeam);
        if (!tm) return;
        pushBadge(tm.name, 'team', tm.tone, 'flag', cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES, { teamId: tm.id });
      };
    });
  };
  bindTeamClicks();

  const teamQ = byId('pk-team-q');
  if (teamQ) {
    teamQ.oninput = () => {
      const box = byId('pk-teams-list');
      if (!box) return;
      box.innerHTML = renderTeamChips(teamQ.value);
      bindTeamClicks();
    };
  }

  document.querySelectorAll('[data-pk-preset]').forEach((btn) => {
    btn.onclick = () => pushBadge(btn.dataset.pkPreset, btn.dataset.cat, btn.dataset.tone, btn.dataset.ico, cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES);
  });

  const paintCustomPrev = () => {
    const prev = byId('pk-b-prev');
    const clr = byId('pk-b-img-clear');
    const urlVal = safeImageUrl(val('pk-b-url'));
    const img = customImage || urlVal;
    if (prev) prev.src = resolveBadgeArt({ label: val('pk-b-lbl') || '★', tone: chosenTone, image: img }, safeImageUrl);
    if (clr) clr.hidden = !customImage && !val('pk-b-url');
  };

  document.querySelectorAll('[data-pk-tone]').forEach((btn) => {
    btn.onclick = () => {
      chosenTone = btn.dataset.pkTone;
      document.querySelectorAll('[data-pk-tone]').forEach((x) => x.classList.toggle('on', x.dataset.pkTone === chosenTone));
      paintCustomPrev();
    };
  });
  byId('pk-b-lbl').oninput = paintCustomPrev;
  byId('pk-b-url').oninput = paintCustomPrev;
  byId('pk-b-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 160, 0.85, { aspect: '1:1', round: true, title: 'Ajustar ícone da medalha' })
      .then((u) => { customImage = u; paintCustomPrev(); })
      .catch((err) => { if (!err?.cancelled) toast('Não consegui abrir esta imagem.', 'rose'); });
  };
  byId('pk-b-img-clear').onclick = () => {
    customImage = '';
    if (byId('pk-b-url')) byId('pk-b-url').value = '';
    paintCustomPrev();
  };
  byId('pk-b-custom-add').onclick = () => {
    const rawUrl = val('pk-b-url');
    const safeUrl = rawUrl ? safeImageUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) return toast('Cole uma URL válida começando com https://', 'amber');
    pushBadge(val('pk-b-lbl'), 'custom', chosenTone, 'flag', !!byId('pk-b-pin')?.checked, { image: customImage || safeUrl });
  };
}

/** Modal de Favoritos (Ama / Gosta / Não gosta). */
export function openFavoritesModal({ profile, onSave, render }) {
  const cur = normalizeProfile(profile);
  const split = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
  openModal(
    'Favoritos',
    `
      ${field('Ama (separado por vírgula)', input('pk-f-love', cur.favorites.love.join(', '), 'placeholder="Ex: Café, Lamen, Gatos"'))}
      ${field('Gosta (separado por vírgula)', input('pk-f-like', cur.favorites.like.join(', '), 'placeholder="Ex: Chuva, Livros, Passear"'))}
      ${field('Não gosta / evita (separado por vírgula)', input('pk-f-dis', cur.favorites.dislike.join(', '), 'placeholder="Ex: Barulho alto, Coentro"'), true)}
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
     <button type="button" class="btn btn-primary" id="pk-f-save">Salvar</button>`
  );
  byId('pk-f-save').onclick = () => {
    cur.favorites = { love: split(val('pk-f-love')), like: split(val('pk-f-like')), dislike: split(val('pk-f-dis')) };
    onSave(cur);
    playSfx('pop');
    saveState();
    closeModal();
    render();
  };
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
      const file = el.files?.[0];
      el.value = '';
      if (!file) return;
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      if (cur.mural.length >= MAX_MURAL) return toast(`O mural guarda até ${MAX_MURAL} fotos.`, 'amber');
      try {
        const src = safeImageUrl(await compressImageFileToDataUrl(file, 900, 0.8, { aspect: 'free', title: 'Ajustar foto do mural' }));
        if (!src) throw new Error('formato');
        const photo = { id: uid('mf'), src, caption: '', addedOn: todayISO() };
        cur.mural.unshift(photo);
        setProfile(cur);
        saveState();
        render();
        openMuralPhotoModal({ profile: cur, item: photo, editing: true, onSave: setProfile, render });
      } catch (err) {
        if (!err?.cancelled) toast('Não consegui abrir esta foto.', 'amber');
      }
    }
  };

  return { actions, changes };
}
