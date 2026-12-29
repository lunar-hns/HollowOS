/**
 * UI compartilhada de Perfis (The Sims + Rune Factory: Guardians of Azuma).
 * Usada em Eu, Relações (cada pessoa) e Pets (cada animal).
 */
import { saveState } from '../state.js';
import { compressImageFileToDataUrl, esc, safeImageUrl, toast, toastUndo, todayISO, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import {
  BADGE_TONES, COVER_THEMES, DEFAULT_QA_PROMPTS, MAX_PINNED_BADGES, TRAIT_CATALOG,
  affinityMeta, coverThemeOf, mapsQueryUrl, normalizeProfile, sortedBadges, togglePinBadge, whatsappUrl
} from '../services/models/profileKit.js';
import { byId, field, input, suggest, val } from './formKit.js';

const MAX_MURAL = 24;

/** Renderiza o cabeçalho rico de perfil: capa personalizada, avatar, nome, badges fixadas e ações rápidas. */
export function renderProfileHero({
  name,
  subtitle = '',
  profile,
  kind = 'eu',
  fallbackIcon = 'user',
  editAction = '',
  extraActionsHtml = '',
  showAffinity = false,
  affinityAction = ''
}) {
  const p = normalizeProfile(profile);
  const theme = coverThemeOf(p.coverBg);
  const coverSrc = safeImageUrl(p.coverImage);
  const avatarSrc = safeImageUrl(p.avatar);
  const pinned = sortedBadges(p.badges).filter((b) => b.pinned).slice(0, MAX_PINNED_BADGES);
  const wa = kind === 'person' ? whatsappUrl(p.phone) : '';
  const telDigits = String(p.phone || '').replace(/[^\d+]/g, '');
  const maps = p.location ? mapsQueryUrl(p.location) : '';
  const aff = showAffinity ? affinityMeta(p.affinity) : null;

  return `
    <div class="pk-hero mb-3" style="--pk-accent:${theme.accent}">
      <div class="pk-cover" style="background:${theme.bg}">
        ${coverSrc ? `<img src="${esc(coverSrc)}" alt="" class="pk-cover-img"><span class="pk-cover-scrim" aria-hidden="true"></span>` : ''}
        ${editAction ? `<button type="button" class="pk-cover-edit" data-action="${esc(editAction)}" aria-label="Personalizar perfil">${icon('edit', 13)} <span>Perfil</span></button>` : ''}
      </div>

      <div class="pk-body">
        <div class="pk-avatar-row">
          <div class="pk-avatar">
            ${avatarSrc ? `<img src="${esc(avatarSrc)}" alt="">` : icon(fallbackIcon, 28)}
          </div>
          <div class="pk-quick-acts">
            ${wa ? `<a class="btn btn-xs btn-primary pk-wa-btn" href="${esc(wa)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir WhatsApp de ${esc(name)}">${icon('message', 13)} WhatsApp</a>` : ''}
            ${kind === 'person' && telDigits ? `<a class="btn btn-xs btn-ghost" href="tel:${esc(telDigits)}" aria-label="Ligar para ${esc(name)}">${icon('phone', 13)}</a>` : ''}
            ${extraActionsHtml}
          </div>
        </div>

        <div class="pk-identity">
          <strong class="pk-name">${esc(name || 'Sem nome')}</strong>
          ${subtitle || p.headline ? `<div class="tiny muted pk-sub">${esc(p.headline || subtitle)}</div>` : ''}
          ${p.location ? `
            <div class="pk-meta-line">
              ${maps
                ? `<a class="pk-loc-link" href="${esc(maps)}" target="_blank" rel="noopener noreferrer">${icon('mapPin', 12)} <span>${esc(p.location)}</span></a>`
                : `<span class="tiny muted">${icon('mapPin', 12)} ${esc(p.location)}</span>`}
            </div>` : ''}
        </div>

        ${aff ? `
          <button type="button" class="pk-affinity" data-action="${esc(affinityAction)}" aria-label="Vínculo nível ${aff.level} de ${aff.max}: ${aff.label}. Toque para aumentar">
            <span class="pk-hearts" aria-hidden="true">
              ${Array.from({ length: 5 }, (_, i) => `<span class="pk-heart ${i < aff.hearts ? 'on' : ''}">${icon(i < aff.hearts ? 'heartFill' : 'heart', 12)}</span>`).join('')}
            </span>
            <span class="tiny mono">Nv.${aff.level}</span>
            <span class="tiny muted">${esc(aff.label)}</span>
          </button>` : ''}

        ${pinned.length ? `
          <div class="pk-pinned" aria-label="Badges fixadas">
            ${pinned.map((b) => `<span class="pk-badge is-pinned" data-tone="${esc(b.tone)}">${icon(b.ico || 'star', 11)}<span>${esc(b.label)}</span></span>`).join('')}
          </div>` : ''}
      </div>
    </div>`;
}

/** Seção de traços, badges fixáveis (The Sims + PCD/TEA + Time) e gostos (Rune Factory). */
export function renderProfileTraitsAndFavs({ profile, prefix, showFavorites = true }) {
  const p = normalizeProfile(profile);
  const badges = sortedBadges(p.badges);
  const fav = p.favorites;
  const hasFav = fav.love.length || fav.like.length || fav.dislike.length;

  return `
    <div class="card col mb-3 pk-card">
      <div class="between">
        <span class="small bold">Traços & Badges</span>
        <button type="button" class="btn btn-xs btn-ghost" data-action="${prefix}-badge-add">+ Badge</button>
      </div>
      ${badges.length ? `
        <div class="pk-badges-grid">
          ${badges.map((b) => `
            <div class="pk-badge-pill" data-tone="${esc(b.tone)}">
              <button type="button" class="pk-badge-hit" data-action="${prefix}-badge-pin" data-id="${esc(b.id)}" aria-pressed="${!!b.pinned}" title="${b.pinned ? 'Desafixar do topo' : 'Fixar no topo'}">
                ${icon(b.ico || 'star', 12)}
                <span>${esc(b.label)}</span>
                ${b.pinned ? `<span class="pk-pin-dot" aria-label="Fixada">${icon('pin', 10)}</span>` : ''}
              </button>
              <button type="button" class="pk-badge-del" data-action="${prefix}-badge-del" data-id="${esc(b.id)}" aria-label="Remover ${esc(b.label)}">✕</button>
            </div>`).join('')}
        </div>
        <span class="tiny dim">Toque numa badge para fixar no topo do perfil (até ${MAX_PINNED_BADGES}).</span>`
        : `<p class="tiny muted">Adicione traços estilo The Sims, time do coração, PCD, Autismo (TEA), TDAH ou badges próprias.</p>`}
    </div>

    ${showFavorites ? `
      <div class="card col mb-3 pk-card">
        <div class="between">
          <span class="small bold">Favoritos</span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="${prefix}-fav-edit">${hasFav ? 'Editar' : '+ Definir'}</button>
        </div>
        ${hasFav ? `
          <div class="pk-fav-rows">
            ${fav.love.length ? `<div class="pk-fav-line"><span class="pk-fav-tag is-love">Ama</span><span class="tiny">${fav.love.map(esc).join(' · ')}</span></div>` : ''}
            ${fav.like.length ? `<div class="pk-fav-line"><span class="pk-fav-tag is-like">Gosta</span><span class="tiny">${fav.like.map(esc).join(' · ')}</span></div>` : ''}
            ${fav.dislike.length ? `<div class="pk-fav-line"><span class="pk-fav-tag is-dislike">Evita</span><span class="tiny muted">${fav.dislike.map(esc).join(' · ')}</span></div>` : ''}
          </div>`
          : `<p class="tiny muted">O que ama, gosta e não gosta (comidas, presentes, assuntos).</p>`}
      </div>` : ''}`;
}

/** Seção de perguntas específicas + mural de fotos personalizado. */
export function renderProfileMuralAndQa({ profile, prefix, includePhotos = true }) {
  const p = normalizeProfile(profile);
  const qaHtml = `
    <details class="vida-details" id="${prefix}-qa-box" ${p.qa.length ? '' : ''}>
      <summary><span class="label mb-0">Perguntas do perfil</span><span class="tiny muted">${p.qa.length ? `${p.qa.length} ${p.qa.length === 1 ? 'resposta' : 'respostas'}` : 'personalizar'}</span></summary>
      <div class="col mt-2 mb-3" style="gap:8px">
        ${p.qa.map((item) => `
          <button type="button" class="card pk-qa-row" data-action="${prefix}-qa-edit" data-id="${esc(item.id)}">
            <span class="tiny muted">${esc(item.q)}</span>
            <span class="small">${esc(item.a || 'Toque para responder')}</span>
          </button>`).join('')}
        <button type="button" class="btn btn-sm btn-ghost" data-action="${prefix}-qa-add">+ Pergunta</button>
      </div>
    </details>`;

  if (!includePhotos) return qaHtml;
  const muralHtml = `
    <details class="vida-details" id="${prefix}-mural-box">
      <summary><span class="label mb-0">Mural de fotos</span><span class="tiny muted">${p.mural.length ? `${p.mural.length} ${p.mural.length === 1 ? 'foto' : 'fotos'}` : 'vazio'}</span></summary>
      <div class="col mt-2 mb-3" style="gap:8px">
        ${p.mural.length ? `
          <div class="eu-wall">
            ${p.mural.map((m) => `
              <button type="button" data-action="${prefix}-mural-open" data-id="${esc(m.id)}" aria-label="Abrir foto ${esc(m.caption || '')}">
                <img src="${esc(safeImageUrl(m.src))}" alt="" loading="lazy">
                ${m.caption ? `<span class="tiny trunc-1">${esc(m.caption)}</span>` : ''}
              </button>`).join('')}
          </div>` : ''}
        <label class="btn btn-sm btn-ghost eu-wide" style="cursor:pointer">${icon('image', 13)} + Foto no mural<input type="file" accept="image/*" class="eu-file" data-action="${prefix}-mural-add"></label>
      </div>
    </details>`;
  return qaHtml + muralHtml;
}

/* ==================== MODAIS COMPARTILHADOS ==================== */
/** Modal de personalização do cabeçalho (capa, foto, frase, onde mora, telefone + contatos, vínculo). */
export function openProfileLookModal({ title = 'Personalizar perfil', kind = 'eu', profile, onSave, render }) {
  const cur = normalizeProfile(profile);
  let coverBg = cur.coverBg;
  let coverImage = cur.coverImage;
  let avatar = cur.avatar;
  const canPickContact = kind === 'person' && typeof navigator !== 'undefined' && !!navigator.contacts?.select;

  openModal(
    title,
    `
      <div class="col" style="gap:12px">
        <div class="pk-edit-prev" id="pk-prev-cover" style="background:${coverThemeOf(coverBg).bg}">
          <img id="pk-prev-cover-img" class="pk-cover-img" alt="" ${safeImageUrl(coverImage) ? `src="${esc(safeImageUrl(coverImage))}"` : 'hidden'}>
          <div class="pk-edit-av" id="pk-prev-av">
            ${safeImageUrl(avatar) ? `<img src="${esc(safeImageUrl(avatar))}" alt="">` : icon(kind === 'pet' ? 'paw' : 'user', 24)}
          </div>
        </div>

        <div class="row-wrap" style="gap:6px">
          <label class="btn btn-xs btn-cyan" style="cursor:pointer">${icon('image', 12)} Foto perfil<input type="file" accept="image/*" class="hidden" id="pk-av-file"></label>
          <button type="button" class="btn btn-xs btn-ghost" id="pk-av-clear" ${avatar ? '' : 'hidden'}>Tirar foto</button>
          <label class="btn btn-xs btn-ghost" style="cursor:pointer">${icon('image', 12)} Fundo<input type="file" accept="image/*" class="hidden" id="pk-cv-file"></label>
          <button type="button" class="btn btn-xs btn-ghost" id="pk-cv-clear" ${coverImage ? '' : 'hidden'}>Tirar fundo</button>
        </div>

        <div>
          <span class="label">Tema do fundo</span>
          <div class="pk-theme-grid">
            ${COVER_THEMES.map((t) => `<button type="button" class="nb-swatch-btn ${!coverImage && coverBg === t.id ? 'active' : ''}" style="background:${t.bg}" data-pk-bg="${t.id}" aria-label="${t.label}"></button>`).join('')}
          </div>
        </div>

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

        ${kind !== 'eu' ? `
          <div class="field mb-0">
            <div class="between mb-1"><label class="label mb-0" for="pk-aff">Vínculo (Rune Factory)</label><span class="tiny mono primary" id="pk-aff-lbl">Nv.${cur.affinity} · ${esc(affinityMeta(cur.affinity).label)}</span></div>
            <input type="range" id="pk-aff" min="0" max="10" value="${cur.affinity}" style="width:100%">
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
    if (cov) cov.style.background = coverThemeOf(coverBg).bg;
    if (cImg) {
      const s = safeImageUrl(coverImage);
      if (s) cImg.src = s;
      cImg.hidden = !s;
    }
    const avEl = byId('pk-prev-av');
    if (avEl) {
      const s = safeImageUrl(avatar);
      avEl.innerHTML = s ? `<img src="${esc(s)}" alt="">` : icon(kind === 'pet' ? 'paw' : 'user', 24);
    }
    if (byId('pk-av-clear')) byId('pk-av-clear').hidden = !avatar;
    if (byId('pk-cv-clear')) byId('pk-cv-clear').hidden = !coverImage;
    document.querySelectorAll('[data-pk-bg]').forEach((b) => b.classList.toggle('active', !coverImage && b.dataset.pkBg === coverBg));
  };

  document.querySelectorAll('[data-pk-bg]').forEach((b) => {
    b.onclick = () => { coverBg = b.dataset.pkBg; coverImage = ''; paint(); };
  });
  byId('pk-av-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 360, 0.84).then((u) => { avatar = u; paint(); }).catch(() => toast('Não consegui abrir esta foto.', 'rose'));
  };
  byId('pk-cv-file').onchange = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    compressImageFileToDataUrl(f, 900, 0.82).then((u) => { coverImage = u; paint(); }).catch(() => toast('Não consegui abrir esta imagem.', 'rose'));
  };
  byId('pk-av-clear').onclick = () => { avatar = ''; paint(); };
  byId('pk-cv-clear').onclick = () => { coverImage = ''; paint(); };

  const affInp = byId('pk-aff');
  if (affInp) {
    affInp.oninput = () => {
      const m = affinityMeta(affInp.value);
      byId('pk-aff-lbl').textContent = `Nv.${m.level} · ${m.label}`;
    };
  }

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
      headline: val('pk-headline'),
      location: kind !== 'pet' ? val('pk-location') : cur.location,
      phone: kind === 'person' ? val('pk-phone') : cur.phone,
      affinity: affInp ? Number(affInp.value) || 0 : cur.affinity
    };
    onSave(next);
    haptic('success');
    playSfx('task_complete');
    saveState();
    closeModal();
    render();
  };
}

/** Modal para adicionar Traço / Badge (catálogo The Sims, PCD/TEA/TDAH, Time ou personalizado). */
export function openAddBadgeModal({ kind = 'eu', profile, onSave, render }) {
  const cur = normalizeProfile(profile);
  const groups = kind === 'pet'
    ? ['pet', 'neuro', 'identity']
    : ['neuro', 'sims', 'identity'];
  const existing = new Set(cur.badges.map((b) => b.label.toLowerCase()));
  let chosenTone = 'violet';

  openModal(
    'Adicionar traço ou badge',
    `
      <div class="col" style="gap:12px">
        ${groups.map((gk) => {
          const g = TRAIT_CATALOG[gk];
          return `
            <div>
              <span class="label">${esc(g.label)}</span>
              <div class="fill-chips">
                ${g.items.map((lbl) => {
                  const has = existing.has(lbl.toLowerCase());
                  return `<button type="button" class="fill-chip ${has ? 'on' : ''}" data-pk-preset="${esc(lbl)}" data-cat="${gk}" data-tone="${g.tone}" data-ico="${g.ico}" ${has ? 'disabled' : ''}>${esc(lbl)}</button>`;
                }).join('')}
              </div>
            </div>`;
        }).join('')}

        <div class="card col" style="gap:8px">
          <span class="label mb-0">Badge personalizada (time, signo, frase...)</span>
          ${input('pk-b-lbl', '', 'maxlength="36" placeholder="Ex: Flamengo, INTJ, Mãe de pet"')}
          <div class="fill-chips" id="pk-b-tones">
            ${BADGE_TONES.map(([id, lbl]) => `<button type="button" class="fill-chip ${id === chosenTone ? 'on' : ''}" data-pk-tone="${id}">${lbl}</button>`).join('')}
          </div>
          <label class="row" style="gap:8px;cursor:pointer">
            <input type="checkbox" id="pk-b-pin" ${cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES ? 'checked' : ''}>
            <span class="small">Fixar no topo do perfil</span>
          </label>
          <button type="button" class="btn btn-sm btn-primary" id="pk-b-custom-add">Adicionar personalizada</button>
        </div>
      </div>
    `,
    '<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>',
    { noAutoFocus: true }
  );

  const pushBadge = (label, category, tone, ico, pin) => {
    const clean = String(label || '').trim();
    if (!clean) return toast('Escreva o texto da badge.', 'amber');
    if (cur.badges.some((b) => b.label.toLowerCase() === clean.toLowerCase())) return toast('Essa badge já está no perfil.', 'amber');
    const canPin = pin && cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES;
    cur.badges.push({ id: uid('bd'), label: clean, category, tone, ico, pinned: canPin });
    onSave(cur);
    playSfx('pop');
    haptic('light');
    saveState();
    closeModal();
    render();
  };

  document.querySelectorAll('[data-pk-preset]').forEach((btn) => {
    btn.onclick = () => pushBadge(btn.dataset.pkPreset, btn.dataset.cat, btn.dataset.tone, btn.dataset.ico, cur.badges.filter((b) => b.pinned).length < MAX_PINNED_BADGES);
  });
  document.querySelectorAll('[data-pk-tone]').forEach((btn) => {
    btn.onclick = () => {
      chosenTone = btn.dataset.pkTone;
      document.querySelectorAll('[data-pk-tone]').forEach((x) => x.classList.toggle('on', x.dataset.pkTone === chosenTone));
    };
  });
  byId('pk-b-custom-add').onclick = () => pushBadge(val('pk-b-lbl'), 'custom', chosenTone, 'flag', !!byId('pk-b-pin')?.checked);
}

/** Modal de Favoritos estilo Rune Factory (Ama / Gosta / Não gosta). */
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

/** Modal de foto do mural (ver grande, editar legenda ou apagar). */
export function openMuralPhotoModal({ profile, item, onSave, render }) {
  const cur = normalizeProfile(profile);
  openModal(
    'Foto do mural',
    `<img class="eu-photo mb-3" src="${esc(safeImageUrl(item.src))}" alt="">${field('Legenda (opcional)', input('pk-m-cap', item.caption || '', 'maxlength="80"'), true)}`,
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
export function createProfileHandlers({ prefix, kind, getProfile, setProfile }) {
  const actions = {
    [`${prefix}-look`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      openProfileLookModal({ title: kind === 'pet' ? 'Perfil do pet' : kind === 'person' ? 'Perfil da pessoa' : 'Meu perfil', kind, profile: p, onSave: setProfile, render });
    },
    [`${prefix}-affinity`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      cur.affinity = cur.affinity >= 10 ? 0 : cur.affinity + 1;
      setProfile(cur);
      haptic('light');
      playSfx('pop');
      saveState();
      render();
    },
    [`${prefix}-badge-add`]: (_, render) => {
      const p = getProfile();
      if (!p) return;
      openAddBadgeModal({ kind, profile: p, onSave: setProfile, render });
    },
    [`${prefix}-badge-pin`]: (el, render) => {
      const p = getProfile();
      if (!p) return;
      const cur = normalizeProfile(p);
      const res = togglePinBadge(cur.badges, el.dataset.id);
      if (res.limited) return toast(`Você pode fixar até ${MAX_PINNED_BADGES} badges no topo.`, 'amber');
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
      toastUndo(`Badge "${removed.label}" removida.`, () => {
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
      if (item) openMuralPhotoModal({ profile: cur, item, onSave: setProfile, render });
    }
  };

  const changes = {
    [`${prefix}-mural-add`]: async (el, render) => {
      const file = el.files?.[0];
      el.value = '';
      const p = getProfile();
      if (!file || !p) return;
      const cur = normalizeProfile(p);
      if (cur.mural.length >= MAX_MURAL) return toast(`O mural guarda até ${MAX_MURAL} fotos.`, 'amber');
      try {
        const src = safeImageUrl(await compressImageFileToDataUrl(file, 900, 0.8));
        if (!src) throw new Error('formato');
        const photo = { id: uid('mp'), src, caption: '', addedOn: todayISO() };
        cur.mural.unshift(photo);
        setProfile(cur);
        saveState();
        render();
        openMuralPhotoModal({ profile: cur, item: photo, onSave: setProfile, render });
      } catch (err) {
        toast('Não consegui abrir esta foto.', 'rose');
      }
    }
  };

  return { actions, changes };
}
