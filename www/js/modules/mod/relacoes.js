/** Vida › Relações: quem pede atenção agora, as pessoas e uma página por pessoa. Contrato em docs/MODULOS.md. */
import { state, saveState } from '../../state.js';
import { compressImageFileToDataUrl, esc, fmtFullDateBR, fmtShortDate, money, plural, safeImageUrl, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { contactOverdue, countdownLabel, daysBetween } from '../../services/lifeModel.js';
import {
  GIFT_STATES, allMoments, guestFood, markTalk, nextGiftDate, nextGiftState, openGifts, peopleAgenda, peopleToday, personDates,
  splitPeople, turningAge, unmarkTalk
} from '../../services/models/relacoes.js';
import { closeModal, openModal } from '../../ui.js';
import { addBtn, adds, byId, empty, field, input, num, openForm, select, suggest, val } from '../formKit.js';
import { renderEuHubBar, renderVidaHeader, vidaEdit } from '../vidaShell.js';
import { avatarFrameClass, normalizeProfile, profileThemeStyle, whatsappUrl } from '../../services/models/profileKit.js';
import { createProfileHandlers, renderMiniMedals, renderProfileHero, renderProfileMuralAndQa, renderProfileTraitsAndFavs } from '../profileKitUi.js';
import { block, checkRow, goTo, quickAdd, takeQuick } from './viagens.js';

const MOMENTS_SHOWN = 30;
const GIFT_LABEL = { ideia: 'Ideia', comprado: 'Comprado', dado: 'Dado' };

/** As pessoas continuam em state.vida.people (mesmos dados da antiga tela Pessoas). */
const people = () => (Array.isArray(state.vida.people) ? state.vida.people : []);
const peopleLive = () => (Array.isArray(state.vida.people) ? state.vida.people : (state.vida.people = []));
const personOf = (el) => people().find((p) => p.id === (el.dataset.pid || state.ui.openPersonId)) || null;
const listOf = (p, key) => (Array.isArray(p[key]) ? p[key] : (p[key] = []));

/* ---------- peças ---------- */
function contactLabel(p, today) {
  // Sem conversa e sem lembrete não há o que dizer: linha a menos.
  if (!p.lastContact && !Number(p.everyDays)) return '';
  const late = contactOverdue(p, today);
  const last = p.lastContact ? daysBetween(p.lastContact, today) : null;
  const text = last == null ? 'Sem conversa registrada' : last <= 0 ? 'Falou hoje' : `Última conversa há ${plural(last, 'dia', 'dias')}`;
  return `<span class="tiny ${late ? 'amber' : 'muted'}">${late ? `Hora de falar${last == null ? '' : ` · ${plural(last, 'dia', 'dias')}`}` : text}</span>`;
}

const talkBtn = (p, today) => {
  const on = p.lastContact === today;
  // No dia do aniversário, a conversa é o parabéns.
  const bday = personDates(p, today).some((d) => !d.id && !d.days);
  const label = bday ? (on ? 'Parabéns ✓' : 'Dei parabéns') : on ? 'Falei ✓' : 'Falei hoje';
  return `<button type="button" class="btn btn-sm rel-talk ${on ? 'btn-cyan' : 'btn-ghost'}" data-action="relacoes-talk" data-pid="${esc(p.id)}" aria-pressed="${on}" aria-label="${bday ? 'Dei parabéns para' : 'Falei hoje com'} ${esc(p.name)}">${label}</button>`;
};

function dateLabel(p, d, today) {
  const age = d.id ? 0 : turningAge(p.birthday, today);
  return `${esc(d.label)} ${countdownLabel(d.days)}${age ? ` · ${plural(age, 'ano', 'anos')}` : ''}`;
}

function roleIconOf(relation = '') {
  const r = String(relation || '').toLowerCase();
  if (/trabalh|coleg|chefe|client/.test(r)) return 'briefcase';
  if (/amor|namorad|espos|parceir|crush/.test(r)) return 'heart';
  if (/fam[ií]li|m[aã]e|pai|irm[aã]|filh|av[oó]|ti[oa]/.test(r)) return 'home';
  return 'users';
}

function personRow({ p, date }, today) {
  const pending = (p.pending || []).filter((i) => !i.done).length;
  const next = date ? null : personDates(p, today)[0];
  const prof = normalizeProfile(p.profile);
  const av = safeImageUrl(prof.avatar);
  const wa = whatsappUrl(prof.phone);
  const isBday = personDates(p, today).some((d) => !d.id && !d.days);
  const trackTalk = Number(p.everyDays) > 0 || isBday;
  const meta = [p.relation === p.name ? '' : esc(p.relation || ''), next ? `${esc(next.label.toLowerCase())} ${countdownLabel(next.days)}` : '', pending ? plural(pending, 'combinado', 'combinados') : ''].filter(Boolean).join(' · ');
  return `
    <article class="card rel-person pk-select-banner pk-themed-card" style="${profileThemeStyle(prof)}">
      <div class="rel-banner-corner">
        ${p.relation ? `<span class="rel-role-ico" title="${esc(p.relation)}" aria-label="${esc(p.relation)}">${icon(roleIconOf(p.relation), 12)}</span>` : ''}
        ${vidaEdit() ? `<button type="button" class="btn btn-icon danger" data-action="relacoes-del" data-pid="${esc(p.id)}" aria-label="Apagar ${esc(p.name)}" title="Apagar">${icon('trash', 14)}</button>` : ''}
        ${wa ? `<a class="btn btn-icon pk-wa-ico" href="${esc(wa)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp de ${esc(p.name)}">${icon('message', 14)}</a>` : ''}
        ${trackTalk ? talkBtn(p, today) : ''}
      </div>
      <button type="button" class="vj-main rel-person-hit" data-action="relacoes-open" data-id="${esc(p.id)}">
        <span class="pk-avatar-xs ${avatarFrameClass(prof)}">${av ? `<img src="${esc(av)}" alt="">` : icon('user', 18)}</span>
        <span class="col flex-1" style="gap:3px;min-width:0;padding-right:52px">
          <span class="row" style="gap:6px;align-items:center;min-width:0">
            <span class="small bold trunc-1">${esc(p.name)}</span>
            ${renderMiniMedals(prof.badges, 4)}
          </span>
          ${meta ? `<span class="tiny muted trunc-1">${meta}</span>` : ''}
          ${date ? `<span class="tiny primary">${dateLabel(p, date, today)}</span>` : ''}
          ${contactLabel(p, today)}
        </span>
      </button>
    </article>`;
}

const giftRow = (g, p, meta = '') => `
  <div class="vj-row">
    <button type="button" class="vj-main" data-action="relacoes-gift" data-pid="${esc(p.id)}" data-id="${esc(g.id)}">
      <span class="small ${g.status === 'dado' ? 'muted' : ''}">${esc(g.title)}</span>
      ${meta || g.price ? `<span class="tiny muted">${[meta, g.price ? money(g.price) : ''].filter(Boolean).join(' · ')}</span>` : ''}
    </button>
    <button type="button" class="btn btn-sm ${g.status === 'ideia' ? 'btn-ghost' : 'btn-cyan'} rel-gift-state" data-action="relacoes-gift-step" data-pid="${esc(p.id)}" data-id="${esc(g.id)}" aria-label="${esc(g.title)}: ${GIFT_LABEL[g.status]}. Mudar">${GIFT_LABEL[g.status]}</button>
  </div>`;

function momentRow({ m, p }, showName) {
  const src = safeImageUrl(m.photo);
  return `
    <button type="button" class="rel-moment" data-action="relacoes-moment" data-pid="${esc(p.id)}" data-id="${esc(m.id)}">
      ${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}
      <span class="flex-1">
        <span class="tiny muted">${showName ? `${esc(p.name)} · ` : ''}${fmtFullDateBR(m.date)}</span>
        ${m.title ? `<span class="small">${esc(m.title)}</span>` : ''}
      </span>
    </button>`;
}

/* ---------- lista ---------- */
function guestsBlock(list) {
  const picked = new Set(state.ui.relGuests || []);
  const guests = list.filter((p) => picked.has(p.id));
  const { rows, none } = guestFood(guests);
  return block('rel-guests', 'Receber gente em casa', guests.length ? plural(guests.length, 'pessoa', 'pessoas') : '', `
    <div class="row-wrap">
      ${[...list].sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<button type="button" class="btn btn-sm rel-guest ${picked.has(p.id) ? 'btn-cyan' : 'btn-ghost'}" data-action="relacoes-guest" data-id="${esc(p.id)}" aria-pressed="${picked.has(p.id)}"><span class="trunc-1">${esc(p.name)}</span></button>`).join('')}
    </div>
    ${guests.length ? `
      <div class="card col">
        ${rows.map((r) => `<div><span class="small bold">${esc(r.food)}</span><span class="tiny muted rel-line">${r.names.map(esc).join(', ')}</span></div>`).join('')}
        ${none.length ? `<div class="tiny muted">Sem restrição anotada: ${none.map(esc).join(', ')}</div>` : ''}
      </div>` : '<p class="tiny muted">Escolha quem vem para ver as restrições alimentares juntas.</p>'}`);
}

function renderList() {
  const today = todayISO();
  const list = people();
  const { near, rest } = splitPeople(list, today);
  const gifts = openGifts(list, today);
  const bought = gifts.filter((x) => x.g.status === 'comprado').length;
  const moments = allMoments(list);
  const group = (title, l) => (l.length ? `
    <div class="col mb-3" style="gap:6px">
      <span class="label mb-0">${title}</span>
      ${l.map((x) => personRow(x, today)).join('')}
    </div>` : '');
  return `
    <section class="panel" id="rel-list">
      ${renderVidaHeader('relacoes', { pencil: true, discreetBack: true, actions: addBtn('relacoes-add', 'Pessoa') })}
      ${renderEuHubBar('relacoes')}
      ${group('Agora', near)}
      ${group(near.length ? 'Outras pessoas' : 'Pessoas', rest)}
      ${list.length ? `
        ${gifts.length ? block('rel-gifts', 'Presentes', [gifts.length > bought ? plural(gifts.length - bought, 'ideia', 'ideias') : '', bought ? plural(bought, 'comprado', 'comprados') : ''].filter(Boolean).join(' · '),
          `<div>${gifts.map(({ g, p, when }) => giftRow(g, p, `${esc(p.name)}${when ? ` · ${esc(when.label.toLowerCase())} ${countdownLabel(when.days)}` : ''}`)).join('')}</div>`) : ''}
        ${moments.length ? block('rel-moments', 'Momentos', String(moments.length), `
          ${moments.slice(0, MOMENTS_SHOWN).map((x) => momentRow(x, true)).join('')}
          ${moments.length > MOMENTS_SHOWN ? '<p class="tiny muted">Os mais antigos ficam na página de cada pessoa.</p>' : ''}`) : ''}
        ${list.some((p) => p.food) ? guestsBlock(list) : ''}` : empty('Ninguém por aqui ainda', 'Comece por quem você não quer esquecer do aniversário.')}
    </section>`;
}

/* ---------- página da pessoa ---------- */
function renderPerson(p) {
  const today = todayISO();
  const id = esc(p.id);
  const dates = personDates(p, today);
  const pending = [...(p.pending || [])].sort((a, b) => !!a.done - !!b.done);
  const left = pending.filter((i) => !i.done).length;
  const gifts = [...(p.gifts || [])].sort((a, b) => GIFT_STATES.indexOf(a.status) - GIFT_STATES.indexOf(b.status));
  const ideas = gifts.filter((g) => g.status !== 'dado').length;
  // Data de presente chegando: o campo de ideia já vem aberto.
  const giftSoon = (nextGiftDate(p, today)?.days ?? 99) <= 14;
  const moments = allMoments([p]);
  const tastes = [['Gosta', p.likes], ['Não gosta', p.dislikes], ['Restrição alimentar', p.food]].filter(([, v]) => v);
  const prof = normalizeProfile(p.profile, { headline: p.relation || '' });
  const editing = vidaEdit();
  const isBday = personDates(p, today).some((d) => !d.id && !d.days);
  const trackTalk = Number(p.everyDays) > 0 || isBday;
  return `
    <section class="panel pk-themed-page" id="rel-person-${id}" style="${profileThemeStyle(prof)}">
      <div class="between mb-2 pk-page-head">
        <div class="row" style="gap:4px;min-width:0">
          <button type="button" class="btn-back-discreet" data-action="relacoes-open" data-id="" aria-label="Voltar para as pessoas">${icon('chevronLeft', 16)}</button>
          <span class="pk-page-title">Relações</span>
        </div>
        <div class="row" style="gap:6px;flex-shrink:0">
          ${editing ? `<button type="button" class="btn btn-xs btn-ghost" data-action="relacoes-edit" aria-label="Editar pessoa">${icon('sliders', 13)} Dados</button><button type="button" class="btn btn-xs btn-ghost danger" data-action="relacoes-del" data-pid="${id}" aria-label="Apagar ${esc(p.name)}">${icon('trash', 13)} Apagar</button>` : ''}
          <button type="button" class="btn-back-discreet edit-pencil-btn ${editing ? 'active' : ''}" data-action="vida-toggle-edit" aria-pressed="${editing}" aria-label="Modo edição" title="${editing ? 'Concluir edição' : 'Editar'}">${icon(editing ? 'check' : 'edit', 15)}</button>
        </div>
      </div>
      ${renderProfileHero({
        name: p.name,
        relationLabel: p.relation || '',
        profile: prof,
        kind: 'person',
        fallbackIcon: 'user',
        prefix: 'rel-pk',
        editAction: 'rel-pk-look',
        editing,
        cornerActionsHtml: trackTalk ? talkBtn(p, today) : ''
      })}
      ${(contactLabel(p, today) || Number(p.everyDays) || p.notes) ? `
      <div class="card col mb-3">
        ${contactLabel(p, today)}
        ${Number(p.everyDays) ? `<span class="tiny muted">Lembrete a cada ${plural(p.everyDays, 'dia', 'dias')}</span>` : ''}
        ${p.notes ? `<p class="small muted rel-notes">${esc(p.notes)}</p>` : ''}
      </div>` : ''}
      ${renderProfileTraitsAndFavs({ profile: prof, prefix: 'rel-pk', showFavorites: true, editing })}
      ${tastes.length ? (editing
        ? `<button type="button" class="card rel-tastes mb-3" data-action="relacoes-tastes">
            ${tastes.map(([k, v]) => `<span><span class="tiny muted">${k}</span><span class="small rel-line">${esc(v)}</span></span>`).join('')}
          </button>`
        : `<div class="card rel-tastes mb-3">
            ${tastes.map(([k, v]) => `<span><span class="tiny muted">${k}</span><span class="small rel-line">${esc(v)}</span></span>`).join('')}
          </div>`) : ''}
      ${renderProfileMuralAndQa({ profile: prof, prefix: 'rel-pk', includePhotos: true, editing })}
      ${block(`rel-pend-${id}`, 'Combinados', left ? plural(left, 'pendente', 'pendentes') : pending.length ? 'Tudo certo' : '', `
        ${pending.length ? `<div>${pending.map((i) => checkRow({ item: i, attrs: `data-id="${esc(i.id)}"`, toggle: 'relacoes-pend-check', edit: 'relacoes-pend' })).join('')}</div>` : ''}
        ${editing || pending.length ? quickAdd('relacoes-quick', 'pending', 'Ex: devolver o livro') : ''}`, left > 0, !pending.length)}
      ${block(`rel-gift-${id}`, 'Presentes', ideas ? plural(ideas, 'guardado', 'guardados') : '', `
        ${gifts.length ? `<div>${gifts.map((g) => giftRow(g, p, g.status === 'dado' && g.givenOn ? `em ${fmtFullDateBR(g.givenOn)}` : '')).join('')}</div>` : ''}
        ${editing || gifts.length || giftSoon ? quickAdd('relacoes-quick', 'gifts', 'Algo que comentou querer') : ''}`, ideas > 0 || giftSoon, !gifts.length && !giftSoon)}
      ${block(`rel-date-${id}`, 'Datas', dates.length ? `${esc(dates[0].label)} ${countdownLabel(dates[0].days)}` : '', `
        ${dates.length ? `<div>${dates.map((d) => `
          <button type="button" class="vj-cost" data-action="${d.id ? 'relacoes-date' : 'relacoes-edit'}" data-id="${esc(d.id)}">
            <span class="flex-1 small">${esc(d.label)}</span>
            <span class="tiny mono muted">${fmtShortDate(d.date)} · ${countdownLabel(d.days)}</span>
          </button>`).join('')}</div>` : ''}
        ${editing ? '<button type="button" class="btn btn-sm" data-action="relacoes-date">+ Data</button>' : ''}`, dates.length > 0 && dates[0].days <= 14, !dates.length)}
      ${block(`rel-mom-${id}`, 'Momentos', moments.length ? String(moments.length) : '', `
        ${moments.map((x) => momentRow(x, false)).join('')}
        ${editing ? '<button type="button" class="btn btn-sm" data-action="relacoes-moment">+ Momento</button>' : ''}`, false, !moments.length)}
      ${editing ? adds([
        ...(pending.length ? [] : [{ label: 'Combinado', open: `rel-pend-${p.id}` }]),
        ...(gifts.length || giftSoon ? [] : [{ label: 'Ideia de presente', open: `rel-gift-${p.id}` }]),
        ...(moments.length ? [] : [{ label: 'Momento', action: 'relacoes-moment' }]),
        ...(dates.length ? [] : [{ label: 'Data', action: 'relacoes-date' }]),
        ...(tastes.length ? [] : [{ label: 'Gostos', action: 'relacoes-tastes' }])
      ]) : ''}
    </section>`;
}

/* ---------- formulários ---------- */
function openPersonForm(item, render) {
  const list = peopleLive();
  const tracking = Number(item?.everyDays) > 0;
  openForm({
    title: item ? 'Editar pessoa' : 'Nova pessoa',
    body: `
      ${field('Nome', input('rel-n', item?.name))}
      ${field('Relação (opcional)', input('rel-r', item?.relation, 'placeholder="Escolha ou escreva"') + suggest('rel-r', ['Família', 'Amizade', 'Amor', 'Trabalho']))}
      ${field('Aniversário (opcional)', input('rel-b', item?.birthday, 'type="date"'))}
      <label class="row vj-tick mb-2" style="gap:8px;cursor:pointer">
        <input type="checkbox" id="rel-track" ${tracking ? 'checked' : ''}>
        <span class="small">Rastrear conversas</span>
      </label>
      <div id="rel-track-box" class="${tracking ? '' : 'hidden'}">
        ${field('Lembrar de falar a cada quantos dias', input('rel-e', item?.everyDays || (tracking ? '' : '15'), 'type="number" min="0" inputmode="numeric" placeholder="15"') + suggest('rel-e', [['7', '1 semana'], ['15', '15 dias'], ['30', '1 mês'], ['90', '3 meses']]))}
      </div>
      ${field('Notas (opcional)', `<textarea class="textarea" id="rel-o">${esc(item?.notes || '')}</textarea>`, true)}`,
    list, item, make: { lastContact: '' }, render,
    onDelete: (removed) => {
      const wasOpen = state.ui.openPersonId === removed?.id;
      if (wasOpen) {
        state.ui.openPersonId = '';
        state.ui.vidaEditMode = false;
      }
      return () => { if (wasOpen) state.ui.openPersonId = removed.id; };
    },
    read: () => {
      if (!val('rel-n')) return 'Informe o nome.';
      const trackOn = Boolean(byId('rel-track')?.checked);
      const every = trackOn ? (num('rel-e') || 15) : 0;
      return { name: val('rel-n'), relation: val('rel-r'), birthday: val('rel-b'), everyDays: every, notes: val('rel-o') };
    }
  });
  const trackChk = byId('rel-track');
  const trackBox = byId('rel-track-box');
  if (trackChk && trackBox) {
    trackChk.onchange = () => {
      const on = trackChk.checked;
      trackBox.classList.toggle('hidden', !on);
      const inp = byId('rel-e');
      if (inp) {
        if (on && !(Number(inp.value) > 0)) inp.value = '15';
        if (!on) inp.value = '0';
      }
    };
  }
}

/** Formulário de um item da pessoa (combinado, presente, data ou momento). */
const itemForm = (p, key, item, render, { title, body, make = {}, read }) => openForm({ title, body, list: listOf(p, key), item, make, render, read });

function openTastesForm(p, render) {
  // Sem `item`, o formulário não oferece apagar; o "unshift" grava os campos na própria pessoa.
  openForm({
    title: 'Gostos',
    body: `
      ${field('Gosta (opcional)', input('rel-l', p.likes))}
      ${field('Não gosta (opcional)', input('rel-d', p.dislikes))}
      ${field('Restrição alimentar (opcional)', input('rel-f', p.food, 'placeholder="Ex: sem lactose, vegetariana"') + suggest('rel-f', ['Sem lactose', 'Sem glúten', 'Vegetariana', 'Vegana', 'Sem frutos do mar']), true)}`,
    list: { unshift: ({ likes, dislikes, food }) => Object.assign(p, { likes, dislikes, food }) }, item: null, make: {}, render,
    read: () => ({ likes: val('rel-l'), dislikes: val('rel-d'), food: val('rel-f') })
  });
}

const openPendForm = (p, item, render) => itemForm(p, 'pending', item, render, {
  title: 'Editar combinado', body: field('O quê', input('rel-t', item.title), true),
  read: () => (val('rel-t') ? { title: val('rel-t') } : 'Escreva o que é.')
});

const setGiftState = (g, status) => { g.status = status; g.givenOn = status === 'dado' ? g.givenOn || todayISO() : ''; };

const openGiftForm = (p, item, render) => itemForm(p, 'gifts', item, render, {
  title: `Presente para ${p.name}`,
  body: `
    ${field('O quê', input('rel-t', item.title))}
    <div class="vj-two">
      ${field('Situação', select('rel-s', Object.values(GIFT_LABEL), GIFT_LABEL[item.status]), true)}
      ${field('Preço (opcional)', input('rel-p', item.price || '', 'type="number" min="0" step="0.01" inputmode="decimal"'), true)}
    </div>`,
  read: () => {
    if (!val('rel-t')) return 'Escreva o que é.';
    setGiftState(item, GIFT_STATES.find((s) => GIFT_LABEL[s] === val('rel-s')) || 'ideia');
    return { title: val('rel-t'), price: num('rel-p') };
  }
});

const openDateForm = (p, item, render) => itemForm(p, 'dates', item, render, {
  title: item ? 'Editar data' : 'Nova data',
  body: `
    ${field('O que é', input('rel-t', item?.title, 'placeholder="Ex: casamento, formatura"'))}
    ${field('Dia (repete todo ano)', input('rel-b', item?.date, 'type="date"'))}
    <label class="row vj-tick"><input type="checkbox" id="rel-g" ${item?.gift ? 'checked' : ''}><span class="small">Costumo dar presente</span></label>`,
  read: () => {
    if (!val('rel-t')) return 'Escreva o que é.';
    return val('rel-b') ? { title: val('rel-t'), date: val('rel-b'), gift: byId('rel-g').checked } : 'Escolha o dia.';
  }
});

function openMomentForm(p, item, render) {
  let photo = item?.photo || '';
  itemForm(p, 'moments', item, render, {
    make: { label: 'Momento' }, // nome no aviso de apagar quando só há foto
    title: item ? 'Momento' : `Momento com ${p.name}`,
    body: `
      <img id="rel-img" class="rel-photo mb-3" alt="Foto do momento" hidden>
      ${field('O que aconteceu', `<textarea class="textarea" id="rel-t">${esc(item?.title || '')}</textarea>`)}
      ${field('Dia', input('rel-b', item?.date || todayISO(), 'type="date"'))}
      <div class="row-wrap">
        <label class="btn btn-sm btn-ghost" style="cursor:pointer">${icon('image', 13)} Foto (opcional)<input type="file" accept="image/*" class="hidden" id="rel-file"></label>
        <button type="button" class="btn btn-sm btn-ghost" id="rel-nophoto" hidden>Remover foto</button>
      </div>`,
    read: () => {
      if (!val('rel-t') && !photo) return 'Escreva algo ou escolha uma foto.';
      const date = val('rel-b') || todayISO();
      // Quem esteve junto também conversou: não precisa marcar "Falei hoje" depois.
      if (!item && date <= todayISO() && date > (p.lastContact || '')) markTalk(p, date);
      return { title: val('rel-t'), date, photo };
    }
  });
  const show = () => {
    const src = safeImageUrl(photo);
    if (src) byId('rel-img').src = src;
    byId('rel-img').hidden = !src;
    byId('rel-nophoto').hidden = !src;
  };
  show();
  byId('rel-file').onchange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    compressImageFileToDataUrl(file, 900, 0.82, { aspect: '1:1', title: 'Ajustar foto' })
      .then((url) => { photo = url; if (byId('rel-img')) show(); })
      .catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
  };
  byId('rel-nophoto').onclick = () => { photo = ''; show(); };
}

/* ---------- módulo ---------- */
const withPerson = (fn) => (el, render) => { const p = personOf(el); if (p) fn(p, el, render); };
const itemOf = (p, key, el) => (p[key] || []).find((i) => i.id === el.dataset.id) || null;

function setTalk(p, on, iso) {
  if (on) markTalk(p, iso);
  else unmarkTalk(p, iso);
}

const REL_PROFILE = createProfileHandlers({
  prefix: 'rel-pk',
  kind: 'person',
  getProfile: () => {
    const p = people().find((x) => x.id === state.ui.openPersonId);
    return p ? normalizeProfile(p.profile) : null;
  },
  setProfile: (next) => {
    const p = peopleLive().find((x) => x.id === state.ui.openPersonId);
    if (p) p.profile = next;
  },
  getRelation: () => {
    const p = people().find((x) => x.id === state.ui.openPersonId);
    return p?.relation || '';
  },
  setRelation: (rel) => {
    const p = peopleLive().find((x) => x.id === state.ui.openPersonId);
    if (p) p.relation = rel;
  }
});

export const relacoesModule = {
  id: 'relacoes',
  label: 'Relações',
  ico: 'users',
  render: () => {
    const p = people().find((x) => x.id === state.ui.openPersonId);
    return p ? renderPerson(p) : renderList();
  },
  status: () => {
    const today = todayISO();
    const list = people();
    const { near } = splitPeople(list, today);
    const late = near.filter((x) => x.late).length;
    const soon = near.find((x) => x.date);
    const text = late ? 'Hora de falar' : soon ? `${soon.p.name} ${countdownLabel(soon.date.days)}` : list.length ? plural(list.length, 'pessoa', 'pessoas') : 'Aniversários e gente';
    return { text, badge: late };
  },
  today: (iso) => peopleToday(people(), iso),
  toggle: (id, iso) => {
    const p = people().find((x) => x.id === id);
    if (p) setTalk(p, p.lastContact !== iso, iso);
  },
  agenda: (iso, days) => peopleAgenda(people(), iso, days),
  actions: {
    ...REL_PROFILE.actions,
    'relacoes-add': (_, render) => openPersonForm(null, render),
    'relacoes-open': (el, render) => { state.ui.vidaEditMode = false; goTo('openPersonId', el.dataset.id || '', render); },
    'relacoes-edit': withPerson((p, el, render) => openPersonForm(p, render)),
    'relacoes-del': withPerson((p, _el, render) => {
      openModal(
        `Apagar ${p.name}?`,
        '<p class="small muted">Esta pessoa e seus combinados, presentes e momentos serão removidos. Você pode desfazer logo em seguida.</p>',
        `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
         <button type="button" class="btn btn-danger" id="rel-del-confirm">Apagar</button>`,
        { noAutoFocus: true }
      );
      byId('rel-del-confirm').onclick = () => {
        const list = peopleLive();
        const idx = list.findIndex((x) => x.id === p.id);
        if (idx < 0) return;
        const [removed] = list.splice(idx, 1);
        if (state.ui.openPersonId === p.id) {
          state.ui.openPersonId = '';
          state.ui.vidaEditMode = false;
        }
        haptic('warning');
        saveState();
        closeModal();
        render();
        toastUndo(`"${removed.name}" apagado`, () => {
          list.splice(Math.min(idx, list.length), 0, removed);
          saveState();
          render();
        });
      };
    }),
    'relacoes-tastes': withPerson((p, el, render) => openTastesForm(p, render)),
    'relacoes-talk': withPerson((p, el, render) => {
      const today = todayISO();
      const on = p.lastContact !== today;
      setTalk(p, on, today);
      haptic(on ? 'success' : 'light');
      playSfx(on ? 'check' : 'uncheck');
      saveState();
      render();
      if (on) toastUndo(`Conversa com ${p.name} registrada`, () => { setTalk(p, false, today); saveState(); render(); });
    }),
    'relacoes-quick': withPerson((p, el, render) => {
      const { kind } = el.dataset;
      const title = takeQuick(kind);
      if (!title) return byId(`qa-${kind}`)?.focus();
      listOf(p, kind).push(kind === 'gifts' ? { id: uid('pres'), title, status: 'ideia', price: 0 } : { id: uid('comb'), title, done: false });
      playSfx('pop');
      saveState();
      render();
      byId(`qa-${kind}`)?.focus({ preventScroll: true });
    }),
    'relacoes-pend': withPerson((p, el, render) => { const i = itemOf(p, 'pending', el); if (i) openPendForm(p, i, render); }),
    'relacoes-pend-check': withPerson((p, el, render) => {
      const i = itemOf(p, 'pending', el);
      if (!i) return;
      i.done = !i.done;
      haptic('light');
      playSfx(i.done ? 'check' : 'uncheck');
      saveState();
      render();
    }),
    'relacoes-gift': withPerson((p, el, render) => { const g = itemOf(p, 'gifts', el); if (g) openGiftForm(p, g, render); }),
    'relacoes-gift-step': withPerson((p, el, render) => {
      const g = itemOf(p, 'gifts', el);
      if (!g) return;
      const prev = { status: g.status, givenOn: g.givenOn || '' };
      setGiftState(g, nextGiftState(g.status));
      haptic('light');
      playSfx(g.status === 'ideia' ? 'uncheck' : 'check');
      saveState();
      render();
      if (g.status === 'dado') toastUndo(`"${g.title}" marcado como dado`, () => { Object.assign(g, prev); saveState(); render(); });
    }),
    'relacoes-date': withPerson((p, el, render) => openDateForm(p, itemOf(p, 'dates', el), render)),
    'relacoes-moment': withPerson((p, el, render) => openMomentForm(p, itemOf(p, 'moments', el), render)),
    'relacoes-guest': (el, render) => {
      const cur = state.ui.relGuests || [];
      state.ui.relGuests = cur.includes(el.dataset.id) ? cur.filter((x) => x !== el.dataset.id) : [...cur, el.dataset.id];
      playSfx('click');
      saveState({ notify: false });
      render();
    }
  },
  changes: {
    ...REL_PROFILE.changes
  }
};
