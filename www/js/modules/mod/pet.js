/**
 * Vida › Pet: lista de seleção igual a Relações (cada pet com seu tema próprio),
 * cuidados para todos os pets (alimentar, água, limpeza) + página individual de cada pet
 * com cuidados únicos, saúde, peso, gastos, diário, mural e ficha.
 */
import { state, saveState } from '../../state.js';
import { compressImageFileToDataUrl, esc, fmtFullDateBR, fmtShortDate, money, plural, safeImageUrl, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { icon } from '../../icons.js';
import { modData, modView } from '../../services/registry.js';
import { countdownLabel, daysBetween } from '../../services/lifeModel.js';
import { activeOn, addMonths, careState, caresToday, sortCares } from '../../services/models/autocuidado.js';
import {
  CARE_MODELS, HEALTH_TYPES, SPECIES, careCount, healthTitle, petAge, petBirthday, petPending, petProgress,
  petSpending, repeatHealth, sortWeights, stepCare, weightPoints
} from '../../services/models/pet.js';
import { closeModal, openModal } from '../../ui.js';
import { addBtn, byId, empty, field, input, num, openForm, select, val } from '../formKit.js';
import { fillChips, moreAdd, openRadarForm } from '../saude.js';
import { caresOf, lateCares, renderEuHubBar, renderVidaHeader, vidaEdit } from '../vidaShell.js';
import { avatarFrameClass, normalizeProfile, profileThemeStyle } from '../../services/models/profileKit.js';
import { createProfileHandlers, renderMiniMedals, renderProfileHero, renderProfileMuralAndQa, renderProfileTraitsAndFavs } from '../profileKitUi.js';
import { appendTo, checkBtn, daysField, feedback, readDays, renderCareRow, toggleRadar } from './autocuidado.js';

const ID = 'pet';
const DEFAULTS = { pets: [], sharedCares: [], sharedLog: {} };
const LISTS = { cares: [], health: [], weights: [], diary: [], log: {} };
const NEXT_IN = [['1 mês', 1], ['3 meses', 3], ['6 meses', 6], ['1 ano', 12]];
const SHARED_CARE_PRESETS = [
  ['Alimentar todos', 2],
  ['Trocar água de todos', 1],
  ['Limpar caixinhas / tapetes', 1],
  ['Passeio coletivo', 1]
];

const petModView = () => modView(ID, DEFAULTS);
const petModData = () => {
  const d = modData(ID, DEFAULTS);
  if (!Array.isArray(d.pets)) d.pets = [];
  if (!Array.isArray(d.sharedCares)) d.sharedCares = [];
  if (!d.sharedLog || typeof d.sharedLog !== 'object') d.sharedLog = {};
  return d;
};
const pets = () => petModView().pets.map((p) => ({ ...LISTS, ...p }));
const sharedBagView = () => {
  const v = petModView();
  return { cares: Array.isArray(v.sharedCares) ? v.sharedCares : [], log: v.sharedLog && typeof v.sharedLog === 'object' ? v.sharedLog : {} };
};
const sharedBagLive = () => {
  const d = petModData();
  return {
    get cares() { return d.sharedCares; },
    set cares(v) { d.sharedCares = v; },
    get log() { return d.sharedLog; },
    set log(v) { d.sharedLog = v; }
  };
};
const openPet = (list) => (state.ui.openPetId ? list.find((p) => p.id === state.ui.openPetId) || null : null);
/** O animal aberto, como referência viva e com as listas garantidas. Só dentro de ações. */
function current() {
  const list = petModData().pets;
  const targetId = state.ui.openPetId || state.ui.petId;
  const p = list.find((x) => x.id === targetId) || list[0] || null;
  if (p) Object.keys(LISTS).forEach((k) => { if (!p[k]) p[k] = structuredClone(LISTS[k]); });
  return p;
}
const kg = (n) => `${String(Math.round(Number(n) * 100) / 100).replace('.', ',')} kg`;

function moneyEntries() {
  const m = state.vida.money;
  if (!m || typeof m !== 'object' || !Array.isArray(m.entries)) state.vida.money = { ...(m && typeof m === 'object' ? m : {}), budget: Number(m?.budget) || 0, entries: [] };
  return state.vida.money.entries;
}

/* ---------- peças ---------- */
const details = (id, title, sum, body) => `
  <details class="vida-details" id="pet-${id}">
    <summary><span class="label mb-0">${title}</span><span class="tiny muted ac-sum">${sum}</span></summary>
    <div class="col mt-2 mb-3">${body}</div>
  </details>`;
const ghost = (action, label) => `<div><button type="button" class="btn btn-sm btn-ghost" data-action="${action}">+ ${label}</button></div>`;

/** Linha de histórico: toque abre para editar. */
const row = (action, id, title, meta, trail = '') => `
  <div class="card ac-row">
    <button type="button" class="habit-row-main" data-action="${action}" data-id="${esc(id)}">
      <span style="min-width:0;flex:1"><span class="small bold ac-name">${title}</span>${meta ? `<span class="tiny muted">${meta}</span>` : ''}</span>
      ${trail}
    </button>
  </div>`;

/** Lista de cuidados (serve tanto para "Cuidados para todos" quanto para "Cuidados únicos" de um pet). */
function renderCareList(bag, today, { actionToggle, actionEdit, actionAdd, actionModel, title, modelLabel, editing = true, showEmptyModel = true }) {
  const prog = petProgress(bag, today);
  if (!bag.cares.length) {
    if (!editing) return '';
    if (!showEmptyModel) return '';
    return `
      <div class="between mb-2"><div class="label mb-0">${esc(title)}</div></div>
      <div class="row-wrap mb-3">
        ${actionModel ? `<button type="button" class="btn btn-sm btn-primary" data-action="${actionModel}">${esc(modelLabel)}</button>` : ''}
        <button type="button" class="btn btn-sm btn-ghost" data-action="${actionAdd}">+ Cuidado</button>
      </div>`;
  }
  return `
    <div class="between mb-2">
      <div class="label mb-0">${esc(title)} · ${prog.done}/${prog.total}</div>
      ${editing ? `<button type="button" class="btn btn-xs btn-ghost" data-action="${actionAdd}">+ Cuidado</button>` : ''}
    </div>
    <div class="list-stack mb-3">
      ${bag.cares.map((c) => {
        const times = Math.max(1, Number(c.times) || 1);
        const n = careCount(bag, c, today);
        const how = [times > 1 ? `${n} de ${times} vezes` : '', c.days?.length ? esc(c.days.join(', ')) : ''].filter(Boolean).join(' · ');
        return `
          <div class="card ac-row">
            <button type="button" class="habit-row-main" data-action="${actionEdit}" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">
              <span style="min-width:0"><span class="small bold ac-name">${esc(c.name)}</span>${how ? `<span class="tiny muted">${how}</span>` : ''}</span>
            </button>
            ${activeOn(c, today) ? checkBtn(`data-action="${actionToggle}" data-id="${esc(c.id)}"`, n >= times, times > 1 ? `${c.name}: ${n} de ${times}` : `${c.name} feito`, n ? String(n) : '') : '<span class="tiny dim">folga</span>'}
          </div>`;
      }).join('')}
    </div>`;
}

function renderHealth(p, today) {
  const pending = petPending(p, today);
  const near = pending.filter((x) => daysBetween(today, x.date) <= 7);
  const past = [...p.health].filter((h) => h.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  const when = (d) => (d < today ? `era ${fmtShortDate(d)}` : countdownLabel(daysBetween(today, d)));
  const nextRow = ({ rec, date }) => `
    <div class="card ac-row">
      <button type="button" class="habit-row-main" data-action="pet-health-edit" data-id="${esc(rec.id)}" aria-label="Editar ${esc(healthTitle(rec))}">
        <span style="min-width:0"><span class="small bold ac-name">${esc(healthTitle(rec))}</span><span class="tiny ${date < today ? 'amber' : 'muted'}">${fmtFullDateBR(date)} · ${countdownLabel(daysBetween(today, date))}</span></span>
      </button>
      ${daysBetween(today, date) <= 7 ? `<button type="button" class="btn btn-sm" data-action="pet-health-done" data-id="${esc(rec.id)}" aria-label="${esc(healthTitle(rec))} feito hoje">Fiz hoje</button>` : ''}
    </div>`;
  const list = (l) => `<div class="list-stack">${l.map((h) => row('pet-health-edit', h.id, esc(healthTitle(h)), fmtFullDateBR(h.date))).join('')}</div>`;
  return {
    top: near.length ? `<div class="label">Saúde</div><div class="list-stack mb-3">${near.map(nextRow).join('')}</div>` : '',
    block: !p.health.length ? '' : details('health', 'Saúde', pending.length ? `${esc(healthTitle(pending[0].rec))} ${when(pending[0].date)}` : 'nada marcado', `
      ${pending.length > near.length ? `<div class="list-stack">${pending.filter((x) => !near.includes(x)).map(nextRow).join('')}</div>` : ''}
      ${past.length ? `<div class="label mb-0 mt-2">Já feitos</div>${list(past.slice(0, 6))}` : ''}
      ${past.length > 6 ? `<details class="vida-details"><summary><span class="tiny muted">Mais antigos</span><span class="tiny muted ac-sum">${past.length - 6}</span></summary>${list(past.slice(6))}</details>` : ''}
      ${ghost('pet-health-add', 'Vacina, remédio ou consulta')}`)
  };
}

function renderWeight(p) {
  const list = sortWeights(p);
  if (!list.length) return '';
  const last = list[list.length - 1];
  const W = 300;
  const H = 96;
  let chart = '';
  if (list.length > 1) {
    const pts = weightPoints(list, W, H, 16);
    chart = `
      <svg class="pet-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso de ${kg(list[0].kg)} em ${fmtFullDateBR(list[0].date)} para ${kg(last.kg)} em ${fmtFullDateBR(last.date)}">
        <polyline points="${pts.map((x) => `${x.x},${x.y}`).join(' ')}"/>
        ${pts.map((x, i) => `<circle cx="${x.x}" cy="${x.y}" r="4"><title>${kg(list[i].kg)} · ${fmtFullDateBR(list[i].date)}</title></circle>`).join('')}
      </svg>
      <div class="between tiny muted"><span>${fmtFullDateBR(list[0].date)} · ${kg(list[0].kg)}</span><span>${fmtFullDateBR(last.date)} · ${kg(last.kg)}</span></div>`;
  }
  return details('weight', 'Peso', `${kg(last.kg)} em ${fmtShortDate(last.date)}`, `
    ${chart}
    <div class="list-stack">${[...list].reverse().slice(0, 6).map((x) => row('pet-weight-edit', x.id, kg(x.kg), fmtFullDateBR(x.date))).join('')}</div>
    ${ghost('pet-weight-add', 'Peso')}`);
}

function renderSpending(p, only, today) {
  const s = petSpending(state.vida.money?.entries, p.id, only, today);
  if (!s.list.length) return '';
  return details('money', 'Gastos', s.month ? `${money(s.month)} no mês` : s.year ? `${money(s.year)} no ano` : '', `
    ${s.year ? `<div class="between small"><span>Neste mês <b class="mono">${money(s.month)}</b></span><span>No ano <b class="mono">${money(s.year)}</b></span></div>` : ''}
    <div class="list-stack">${s.list.slice(0, 6).map((e) => row('pet-money-edit', e.id, esc(e.label || 'Gasto'), fmtFullDateBR(e.date), `<span class="small mono">${money(e.amount)}</span>`)).join('')}</div>
    <div class="row-wrap">
      <button type="button" class="btn btn-sm btn-ghost" data-action="pet-money-add">+ Gasto</button>
      ${s.list.length ? '<button type="button" class="btn btn-sm btn-ghost" data-action="vida-sub" data-sub="dinheiro">Ver em Dinheiro</button>' : ''}
    </div>`);
}

function renderDiary(p) {
  const list = [...p.diary].sort((a, b) => b.date.localeCompare(a.date));
  if (!list.length) return '';
  const card = (x) => {
    const src = safeImageUrl(x.photo);
    return `
      <button type="button" class="card pet-note" data-action="pet-diary-edit" data-id="${esc(x.id)}">
        <span class="tiny muted">${fmtFullDateBR(x.date)}</span>
        ${src ? `<img src="${src}" alt="" loading="lazy">` : ''}
        ${x.text ? `<span class="small pet-text">${esc(x.text)}</span>` : ''}
      </button>`;
  };
  return details('diary', 'Diário', list.length, `
    ${list.slice(0, 5).map(card).join('')}
    ${list.length > 5 ? `<details class="vida-details"><summary><span class="tiny muted">Mais antigos</span><span class="tiny muted ac-sum">${list.length - 5}</span></summary><div class="col">${list.slice(5).map(card).join('')}</div></details>` : ''}
    ${ghost('pet-diary-add', 'Registro')}`);
}

function renderSheet(p) {
  const phone = String(p.vetPhone || '').replace(/[^\d+]/g, '');
  const rows = [['Raça', p.breed], ['Nascimento', p.birth ? fmtFullDateBR(p.birth) : ''], ['Castração', p.neutered], ['Temperamento', p.temper], ['Veterinário', p.vet], ['Telefone', p.vetPhone]].filter(([, v]) => v);
  if (!rows.some(([k]) => k !== 'Nascimento')) return '';
  return details('sheet', 'Ficha', esc(p.breed || ''), `
    <dl class="pet-sheet">${rows.map(([k, v]) => `<dt class="tiny muted">${k}</dt><dd class="small">${esc(v)}</dd>`).join('')}</dl>
    <div class="row-wrap">
      <button type="button" class="btn btn-sm btn-ghost" data-action="pet-sheet-edit">Editar ficha</button>
      ${phone ? `<a class="btn btn-sm btn-ghost" href="tel:${esc(phone)}">Ligar para o veterinário</a>` : ''}
    </div>`);
}

/** Cuidados periódicos de state.radar, que valem para todos os animais. */
function renderSharedPeriodic(today) {
  const list = sortCares(caresOf(ID), today);
  const now = caresToday(list, today);
  const later = list.filter((c) => !now.includes(c));
  const rows = (l) => `<div class="list-stack">${l.map((c) => renderCareRow(c, today, ID)).join('')}</div>`;
  return {
    due: now.length ? `<div class="label">Periódicos para todos</div><div class="mb-3">${rows(now)}</div>` : '',
    next: later.length ? details('old', 'Próximos cuidados', `${esc(later[0].name)} ${countdownLabel(careState(later[0], today).left)}`, rows(later)) : ''
  };
}

/* ---------- lista de pets (igual à seleção de Relações) + Cuidados para todos ---------- */
function renderPetRow(p, today) {
  const prof = normalizeProfile(p.profile, { avatar: p.photo || '', coverBg: 'amber' });
  const av = safeImageUrl(prof.avatar || p.photo);
  const prog = petProgress(p, today);
  const age = petAge(p.birth, today);
  const pendingHealth = petPending(p, today).filter((x) => daysBetween(today, x.date) <= 7)[0];
  const meta = [p.species || '', age, prog.total ? `Únicos: ${prog.done}/${prog.total}` : ''].filter(Boolean).join(' · ');
  return `
    <article class="card rel-person pk-select-banner pk-themed-card" style="${profileThemeStyle(prof, 'amber')}">
      <button type="button" class="vj-main rel-person-hit" data-action="pet-open" data-id="${esc(p.id)}">
        <span class="pk-avatar-xs ${avatarFrameClass(prof)}">${av ? `<img src="${esc(av)}" alt="">` : icon('paw', 18)}</span>
        <span class="col flex-1" style="gap:3px;min-width:0">
          <span class="row" style="gap:6px;align-items:center;min-width:0">
            <span class="small bold trunc-1">${esc(p.name)}</span>
            ${renderMiniMedals(prof.badges, 4)}
          </span>
          ${meta ? `<span class="tiny muted trunc-1">${esc(meta)}</span>` : ''}
          ${pendingHealth ? `<span class="tiny amber trunc-1">${esc(healthTitle(pendingHealth.rec))} · ${countdownLabel(daysBetween(today, pendingHealth.date))}</span>` : ''}
        </span>
      </button>
      ${vidaEdit()
        ? `<button type="button" class="btn btn-icon danger" data-action="pet-del" data-id="${esc(p.id)}" aria-label="Apagar ${esc(p.name)}" title="Apagar">${icon('trash', 15)}</button>`
        : `<span class="dim" aria-hidden="true">${icon('chevronRight', 15)}</span>`}
    </article>`;
}

function renderPetList(all, today) {
  const shared = renderSharedPeriodic(today);
  const bag = sharedBagView();
  const sharedProg = petProgress(bag, today);
  const editing = vidaEdit();
  return `
    <section class="panel" id="pet-list">
      ${renderVidaHeader(ID, { pencil: true, discreetBack: true, actions: addBtn('pet-add', 'Pet') })}
      ${renderEuHubBar(ID)}
      ${all.length ? `
        <details class="vida-details pet-shared-bar mb-3" id="pet-shared-details">
          <summary>
            <span class="small bold">Cuidar de todos</span>
            <span class="tiny muted">${sharedProg.total ? `${sharedProg.done}/${sharedProg.total}` : 'Configurar'}</span>
          </summary>
          <div class="mt-2">
            ${renderCareList(bag, today, {
              title: 'Cuidados para todos',
              actionToggle: 'pet-shared-care',
              actionEdit: 'pet-shared-care-edit',
              actionAdd: 'pet-shared-care-add',
              actionModel: all.length > 1 || !bag.cares.length ? 'pet-shared-model' : '',
              modelLabel: 'Alimentar / água para todos',
              editing,
              showEmptyModel: editing && all.length > 1
            })}
            ${shared.due}
          </div>
        </details>
        <div class="col mb-3" style="gap:8px">
          <div class="between">
            <span class="label mb-0">Meus pets (${all.length})</span>
            ${editing && !bag.cares.length && all.length === 1 ? '<button type="button" class="btn btn-xs btn-ghost" data-action="pet-shared-care-add">+ Cuidado para todos</button>' : ''}
          </div>
          ${all.map((x) => renderPetRow(x, today)).join('')}
        </div>
        ${shared.next}` : `${empty('Nenhum pet por aqui', 'Só o nome já basta.', 'pet-add', 'Pet')}<div class="mt-3">${shared.due}${shared.next}</div>`}
    </section>`;
}

/* ---------- página individual do pet (página única imersiva) ---------- */
function renderPetDetail(p, all, today) {
  const editing = vidaEdit();
  const weight = sortWeights(p).pop();
  const health = renderHealth(p, today);
  const prof = normalizeProfile(p.profile, { avatar: p.photo || '', coverBg: 'amber', headline: [petAge(p.birth, today), weight ? kg(weight.kg) : '', p.species || ''].filter(Boolean).join(' · ') });
  const blocks = [
    ['pet-health-add', 'Vacina, remédio ou consulta', health.block], ['pet-weight-add', 'Peso', renderWeight(p)],
    ['pet-money-add', 'Gasto', renderSpending(p, all.length === 1, today)], ['pet-diary-add', 'Diário', renderDiary(p)], ['pet-sheet-edit', 'Ficha', renderSheet(p)]
  ];
  return `
    <section class="panel pk-themed-page" id="pet-detail-${esc(p.id)}" style="${profileThemeStyle(prof, 'amber')}">
      <div class="between mb-2 pk-page-head">
        <div class="row" style="gap:4px;min-width:0">
          <button type="button" class="btn-back-discreet" data-action="pet-open" data-id="" aria-label="Voltar para os pets">${icon('chevronLeft', 16)}</button>
          <span class="pk-page-title">Pets</span>
        </div>
        <div class="row" style="gap:6px;flex-shrink:0">
          ${editing ? `<button type="button" class="btn btn-xs btn-ghost pet-card" data-action="pet-edit" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">${icon('sliders', 13)} Dados</button><button type="button" class="btn btn-xs btn-ghost danger" data-action="pet-del" data-id="${esc(p.id)}" aria-label="Apagar ${esc(p.name)}">${icon('trash', 13)} Apagar</button>` : ''}
          <button type="button" class="btn-back-discreet edit-pencil-btn ${editing ? 'active' : ''}" data-action="vida-toggle-edit" aria-pressed="${editing}" aria-label="Modo edição" title="${editing ? 'Concluir edição' : 'Editar'}">${icon(editing ? 'check' : 'edit', 15)}</button>
        </div>
      </div>
      ${renderProfileHero({
        name: p.name,
        subtitle: [petAge(p.birth, today), weight ? kg(weight.kg) : ''].filter(Boolean).join(' · ') || p.species || '',
        profile: prof,
        kind: 'pet',
        fallbackIcon: 'paw',
        prefix: 'pet-pk',
        editAction: 'pet-pk-look',
        editing
      })}
      ${renderProfileTraitsAndFavs({ profile: prof, prefix: 'pet-pk', showFavorites: true, editing })}
      ${health.top}
      ${renderCareList(p, today, {
        title: 'Cuidados únicos',
        actionToggle: 'pet-care',
        actionEdit: 'pet-care-edit',
        actionAdd: 'pet-care-add',
        actionModel: 'pet-model',
        modelLabel: 'Usar cuidados prontos',
        editing,
        showEmptyModel: editing
      })}
      ${renderProfileMuralAndQa({ profile: prof, prefix: 'pet-pk', includePhotos: true, editing })}
      ${blocks.map(([, , html]) => html).join('')}
      ${editing ? moreAdd('pet-mais', blocks.filter(([, , html]) => !html).map(([action, name]) => [action, name])) : ''}
    </section>`;
}

function render() {
  const today = todayISO();
  const all = pets();
  const opened = openPet(all);
  if (opened) return renderPetDetail(opened, all, today);
  return renderPetList(all, today);
}

/* ---------- formulários ---------- */
const photoField = `<div class="field mb-0"><span class="label">Foto (opcional)</span>
  <div class="row-wrap"><img id="pet-img" class="pet-prev" alt="" hidden>
    <label class="btn btn-sm btn-ghost pet-file">${icon('image', 13)} Escolher foto<input type="file" accept="image/*" id="pet-file" aria-label="Escolher foto"></label>
    <button type="button" class="btn btn-sm btn-ghost" id="pet-img-del" hidden>Remover</button></div></div>`;

/** Liga o campo de foto do formulário aberto; devolve uma função que lê o valor. */
function bindPhoto(initial, size) {
  let url = initial || '';
  const show = () => {
    const src = safeImageUrl(url);
    if (src) byId('pet-img').src = src;
    byId('pet-img').hidden = !src;
    byId('pet-img-del').hidden = !src;
  };
  show();
  byId('pet-file').onchange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    compressImageFileToDataUrl(file, size, 0.8, { aspect: '1:1', previewMode: 'avatar', title: 'Ajustar foto do pet' })
      .then((x) => { if (!safeImageUrl(x)) throw new Error('formato'); url = x; if (byId('pet-img')) show(); })
      .catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
  };
  byId('pet-img-del').onclick = () => { url = ''; show(); };
  return () => url;
}

function openPetForm(item, renderFn) {
  const list = petModData().pets;
  let photo = () => '';
  openForm({
    title: item ? 'Editar pet' : 'Novo pet',
    body: `
      ${field('Nome', input('pet-n', item?.name, 'maxlength="40"'))}
      ${field('Animal', select('pet-s', SPECIES, item?.species))}
      ${field('Nascimento, mesmo aproximado (opcional)', input('pet-b', item?.birth, `type="date" max="${todayISO()}"`))}
      ${photoField}`,
    list: item ? list : appendTo(list, (x) => { state.ui.petId = x.id; state.ui.openPetId = x.id; }),
    item, make: structuredClone(LISTS), render: renderFn,
    onDelete: (removed) => {
      const wasOpen = state.ui.openPetId === removed?.id;
      const wasSelected = state.ui.petId === removed?.id;
      if (wasOpen) {
        state.ui.openPetId = '';
        state.ui.vidaEditMode = false;
      }
      if (wasSelected) {
        const next = list.find((x) => x.id !== removed.id);
        state.ui.petId = next ? next.id : '';
      }
      return () => {
        if (wasOpen) state.ui.openPetId = removed.id;
        if (wasSelected) state.ui.petId = removed.id;
      };
    },
    read: () => (val('pet-n') ? { name: val('pet-n'), species: val('pet-s'), birth: val('pet-b'), photo: photo() } : 'Informe o nome.')
  });
  photo = bindPhoto(item?.photo, 480);
}

function openCareForm(p, item, renderFn) {
  openForm({
    title: item ? 'Editar cuidado único' : `Cuidado único de ${p.name}`,
    body: `
      ${field('Cuidado', input('pet-n', item?.name, 'maxlength="60" placeholder="Ex: Remédio do coração"'))}
      ${item ? '' : fillChips([...(CARE_MODELS[p.species] || CARE_MODELS.Outro), ['Remédio', 1], ['Escovar os dentes', 1], ['Escovar o pelo', 1]].filter(([n]) => !p.cares.some((c) => c.name === n)).map(([n, times]) => [n, { 'pet-n': n, 'pet-t': String(times) }]))}
      ${field('Quantas vezes por dia', select('pet-t', ['1', '2', '3', '4'], String(item?.times || 1)))}
      ${daysField(item?.days)}`,
    list: item ? p.cares : appendTo(p.cares), item, make: {}, render: renderFn,
    read: () => (val('pet-n') ? { name: val('pet-n'), times: Number(val('pet-t')) || 1, days: readDays() } : 'Dê um nome para o cuidado.')
  });
}

function openSharedCareForm(item, renderFn) {
  const bag = sharedBagLive();
  openForm({
    title: item ? 'Editar cuidado para todos' : 'Cuidado para todos os pets',
    body: `
      ${field('Cuidado', input('pet-n', item?.name, 'maxlength="60" placeholder="Ex: Alimentar todos"'))}
      ${item ? '' : fillChips(SHARED_CARE_PRESETS.filter(([n]) => !bag.cares.some((c) => c.name === n)).map(([n, times]) => [n, { 'pet-n': n, 'pet-t': String(times) }]))}
      ${field('Quantas vezes por dia', select('pet-t', ['1', '2', '3', '4'], String(item?.times || 1)))}
      ${daysField(item?.days)}`,
    list: item ? bag.cares : appendTo(bag.cares), item, make: {}, render: renderFn,
    read: () => (val('pet-n') ? { name: val('pet-n'), times: Number(val('pet-t')) || 1, days: readDays() } : 'Dê um nome para o cuidado.')
  });
}

function openHealthForm(p, item, renderFn) {
  openForm({
    title: item ? 'Editar registro' : `Saúde de ${p.name}`,
    body: `
      ${field('Tipo', select('pet-ty', HEALTH_TYPES, item?.type))}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'))}
      ${field('Nome ou detalhe (opcional)', input('pet-n', item?.name, 'maxlength="60" placeholder="Ex: V10, raiva"'))}
      ${field('Próxima (opcional)', input('pet-x', item?.next, 'type="date"'))}
      <div class="row-wrap" role="group" aria-label="Próxima daqui a">${NEXT_IN.map(([l, m]) => `<button type="button" class="btn btn-sm btn-ghost" data-action="pet-next" data-m="${m}">${l}</button>`).join('')}</div>`,
    list: p.health, item, make: {}, render: renderFn,
    read: () => {
      const date = val('pet-d') || todayISO();
      if (val('pet-x') && val('pet-x') <= date) return 'A próxima precisa ser depois da data.';
      return { type: val('pet-ty'), name: val('pet-n'), date, next: val('pet-x') };
    }
  });
}

function openWeightForm(p, item, renderFn) {
  openForm({
    title: item ? 'Editar peso' : `Peso de ${p.name}`,
    body: `
      ${field('Peso (kg)', input('pet-k', item?.kg || '', 'type="number" min="0.05" step="0.05" inputmode="decimal" placeholder="Ex: 4.5"'))}
      ${field('Data', input('pet-d', item?.date || todayISO(), `type="date" max="${todayISO()}"`), true)}`,
    list: p.weights, item, make: {}, render: renderFn,
    read: () => (num('pet-k') > 0 ? { kg: num('pet-k'), date: val('pet-d') || todayISO() } : 'Informe o peso.')
  });
}

function openMoneyForm(p, item, renderFn) {
  openForm({
    title: item ? 'Editar gasto' : `Gasto com ${p.name}`,
    body: `
      ${field('Valor (R$)', input('pet-a', item?.amount || '', 'type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0,00"'))}
      ${field('O que foi (opcional)', input('pet-n', item?.label, 'maxlength="60" placeholder="Ex: Ração, consulta"'))}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'), true)}`,
    list: moneyEntries(), item, make: { type: 'saida', category: 'Pets', petId: p.id }, render: renderFn,
    read: () => (num('pet-a') > 0 ? { amount: num('pet-a'), label: val('pet-n') || `Gasto com ${p.name}`, date: val('pet-d') || todayISO(), petId: p.id } : 'Informe o valor.')
  });
}

function openDiaryForm(p, item, renderFn) {
  let photo = () => '';
  openForm({
    title: item ? 'Editar registro' : `Diário de ${p.name}`,
    body: `
      ${field('O que houve', `<textarea class="textarea" id="pet-t">${esc(item?.text || '')}</textarea>`)}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'))}
      ${photoField}`,
    list: p.diary, item, make: {}, render: renderFn,
    read: () => (val('pet-t') || photo() ? { text: val('pet-t'), date: val('pet-d') || todayISO(), photo: photo() } : 'Escreva algo ou coloque uma foto.')
  });
  photo = bindPhoto(item?.photo, 900);
}

function openSheetForm(p, renderFn) {
  openForm({
    title: `Ficha de ${p.name}`,
    body: `
      ${field('Raça (opcional)', input('pet-r', p.breed, 'maxlength="60"'))}
      ${field('Castração (opcional)', select('pet-c', ['Não informado', 'Sim', 'Ainda não'], p.neutered || 'Não informado'))}
      ${field('Temperamento (opcional)', input('pet-te', p.temper, 'maxlength="120" placeholder="Ex: medo de fogos"'))}
      ${field('Veterinário (opcional)', input('pet-v', p.vet, 'maxlength="80"'))}
      ${field('Telefone do veterinário (opcional)', input('pet-vp', p.vetPhone, 'type="tel" maxlength="30"'), true)}`,
    list: { unshift: (x) => Object.assign(p, x, { id: p.id }) }, render: renderFn,
    read: () => ({ breed: val('pet-r'), neutered: val('pet-c') === 'Não informado' ? '' : val('pet-c'), temper: val('pet-te'), vet: val('pet-v'), vetPhone: val('pet-vp') })
  });
}

/* ---------- ações ---------- */
const edit = (key, open) => (el, renderFn) => {
  const p = current();
  const item = p?.[key].find((x) => x.id === el.dataset.id);
  if (item) open(p, item, renderFn);
};
const add = (open) => (_, renderFn) => { const p = current(); if (p) open(p, null, renderFn); };

const PET_PROFILE = createProfileHandlers({
  prefix: 'pet-pk',
  kind: 'pet',
  getProfile: () => {
    const p = openPet(pets()) || pets()[0];
    return p ? normalizeProfile(p.profile, { avatar: p.photo || '', coverBg: 'amber' }) : null;
  },
  setProfile: (next) => {
    const p = current();
    if (!p) return;
    p.profile = next;
    if (next.avatar !== (p.photo || '')) p.photo = next.avatar || '';
  }
});

export const petModule = {
  id: ID,
  label: 'Pet',
  ico: 'paw',
  render,
  status: () => {
    const today = todayISO();
    const all = pets();
    const sharedRadar = caresToday(caresOf(ID), today);
    const sharedDaily = petProgress(sharedBagView(), today);
    const badge = lateCares(ID) + all.reduce((n, p) => n + petPending(p, today).filter((x) => x.date < today).length, 0);
    const init = {
      done: sharedRadar.filter((c) => careState(c, today).done).length + sharedDaily.done,
      total: sharedRadar.length + sharedDaily.total
    };
    const sum = all.map((p) => petProgress(p, today)).reduce((a, b) => ({ done: a.done + b.done, total: a.total + b.total }), init);
    return { text: sum.total ? `${sum.done} de ${sum.total} hoje` : all.length ? plural(all.length, 'pet', 'pets') : 'Cadastrar', badge };
  },
  /** Cuidados para todos (1 item se houver) + itens por animal (máx 3 linhas). */
  today: (iso) => {
    const out = [];
    const shared = petProgress(sharedBagView(), iso);
    if (shared.total) {
      out.push({ id: '__shared__', title: 'Cuidados de todos os pets', sub: `${shared.done}/${shared.total}`, done: shared.done === shared.total, part: shared.done / shared.total, open: shared.total > 1 });
    }
    const all = pets().map((p) => ({ p, ...petProgress(p, iso) })).filter((x) => x.total);
    const groups = all.length > 3 ? [[all[0]], [all[1]], all.slice(2)] : all.map((x) => [x]);
    groups.forEach((g) => {
      const done = g.reduce((n, x) => n + x.done, 0);
      const total = g.reduce((n, x) => n + x.total, 0);
      out.push({ id: g.length > 1 ? 'outros' : g[0].p.id, title: g.length > 1 ? `Cuidar de mais ${g.length} pets` : `Cuidar de ${g[0].p.name}`, sub: `${done}/${total}`, done: done === total, part: done / total, open: total > 1 });
    });
    return out;
  },
  toggle: (id, iso) => {
    if (id === '__shared__') {
      const bag = sharedBagLive();
      const [care] = petProgress(bag, iso).list;
      if (care) stepCare(bag, care, iso);
      return;
    }
    const p = petModData().pets.find((x) => x.id === id);
    const [care] = p ? petProgress(p, iso).list : [];
    if (care) stepCare(p, care, iso);
  },
  agenda: (iso) => pets().flatMap((p) => {
    const b = petBirthday(p, iso);
    return [
      ...petPending(p, iso).map(({ rec, date }) => ({ id: `${p.id}_${rec.id}`, date, title: `${healthTitle(rec)} de ${p.name}`, remind: true })),
      ...(b ? [{ id: `${p.id}_niver`, date: b.date, title: `${p.name} faz ${plural(b.years, 'ano', 'anos')}`, remind: true }] : [])
    ];
  }),
  actions: {
    ...PET_PROFILE.actions,
    'pet-add': (_, renderFn) => openPetForm(null, renderFn),
    'pet-edit': (_, renderFn) => { const p = current(); if (p) openPetForm(p, renderFn); },
    'pet-del': (el, renderFn) => {
      const list = petModData().pets;
      const targetId = el.dataset.id || state.ui.openPetId || state.ui.petId;
      const p = list.find((x) => x.id === targetId);
      if (!p) return;
      openModal(
        `Apagar ${p.name}?`,
        '<p class="small muted">Este pet e seu histórico de cuidados, saúde, peso e diário serão removidos. Você pode desfazer logo em seguida.</p>',
        `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
         <button type="button" class="btn btn-danger" id="pet-del-confirm">Apagar</button>`,
        { noAutoFocus: true }
      );
      byId('pet-del-confirm').onclick = () => {
        const idx = list.findIndex((x) => x.id === p.id);
        if (idx < 0) return;
        const [removed] = list.splice(idx, 1);
        if (state.ui.openPetId === p.id) {
          state.ui.openPetId = '';
          state.ui.vidaEditMode = false;
        }
        if (state.ui.petId === p.id) {
          state.ui.petId = list[0]?.id || '';
        }
        saveState();
        closeModal();
        renderFn();
        toastUndo(`"${removed.name}" apagado`, () => {
          list.splice(Math.min(idx, list.length), 0, removed);
          saveState();
          renderFn();
        });
      };
    },
    'pet-open': (el, renderFn) => {
      const id = el.dataset.id || '';
      state.ui.openPetId = id;
      if (id) state.ui.petId = id;
      state.ui.vidaEditMode = false;
      saveState({ notify: false });
      renderFn();
      window.scrollTo({ top: 0 });
    },
    'pet-pick': (el, renderFn) => {
      state.ui.petId = el.dataset.id;
      state.ui.openPetId = el.dataset.id;
      state.ui.vidaEditMode = false;
      feedback(false, renderFn);
    },
    'pet-shared-model': (_, renderFn) => {
      const bag = sharedBagLive();
      const made = SHARED_CARE_PRESETS.slice(0, 3).map(([name, times]) => ({ id: uid('ps'), name, times, days: [] }));
      bag.cares.push(...made);
      feedback(true, renderFn);
      toastUndo('Cuidados para todos criados.', () => { bag.cares = bag.cares.filter((c) => !made.includes(c)); saveState(); renderFn(); });
    },
    'pet-shared-care': (el, renderFn) => {
      const bag = sharedBagLive();
      const care = bag.cares.find((c) => c.id === el.dataset.id);
      if (care) feedback(stepCare(bag, care, todayISO()) > 0, renderFn);
    },
    'pet-shared-care-add': (_, renderFn) => openSharedCareForm(null, renderFn),
    'pet-shared-care-edit': (el, renderFn) => {
      const care = sharedBagLive().cares.find((c) => c.id === el.dataset.id);
      if (care) openSharedCareForm(care, renderFn);
    },
    'pet-model': (_, renderFn) => {
      const p = current();
      if (!p) return;
      const made = (CARE_MODELS[p.species] || CARE_MODELS.Outro).map(([name, times]) => ({ id: uid('pt'), name, times, days: [] }));
      p.cares.push(...made);
      feedback(true, renderFn);
      toastUndo('Cuidados criados. Toque em um para mudar.', () => { p.cares = p.cares.filter((c) => !made.includes(c)); saveState(); renderFn(); });
    },
    'pet-care': (el, renderFn) => {
      const p = current();
      const care = p?.cares.find((c) => c.id === el.dataset.id);
      if (care) return feedback(stepCare(p, care, todayISO()) > 0, renderFn);
      toggleRadar(el.dataset.id, renderFn);
    },
    'pet-care-add': add(openCareForm),
    'pet-care-edit': (el, renderFn) => {
      const old = caresOf(ID).find((r) => r.id === el.dataset.id);
      if (old) return openRadarForm(old, renderFn);
      edit('cares', openCareForm)(el, renderFn);
    },
    'pet-health-add': add(openHealthForm),
    'pet-health-edit': edit('health', openHealthForm),
    'pet-health-done': (el, renderFn) => {
      const p = current();
      const rec = p?.health.find((h) => h.id === el.dataset.id);
      if (!rec) return;
      const today = todayISO();
      const before = { date: rec.date, next: rec.next };
      const fresh = rec.date > today ? null : { id: uid('pt'), ...repeatHealth(rec, today) };
      if (fresh) p.health.push(fresh); else rec.date = today;
      feedback(true, renderFn);
      const next = (fresh || rec).next;
      toastUndo(next ? `Feito. Próxima em ${fmtFullDateBR(next)}` : 'Feito', () => {
        if (fresh) p.health = p.health.filter((h) => h !== fresh); else Object.assign(rec, before);
        saveState();
        renderFn();
      });
    },
    'pet-next': (el) => { byId('pet-x').value = addMonths(val('pet-d') || todayISO(), Number(el.dataset.m)); },
    'pet-weight-add': add(openWeightForm),
    'pet-weight-edit': edit('weights', openWeightForm),
    'pet-money-add': add(openMoneyForm),
    'pet-money-edit': (el, renderFn) => {
      const p = current();
      const e = moneyEntries().find((x) => x.id === el.dataset.id);
      if (p && e) openMoneyForm(p, e, renderFn);
    },
    'pet-diary-add': add(openDiaryForm),
    'pet-diary-edit': edit('diary', openDiaryForm),
    'pet-sheet-edit': (_, renderFn) => { const p = current(); if (p) openSheetForm(p, renderFn); }
  },
  changes: {
    ...PET_PROFILE.changes
  }
};
