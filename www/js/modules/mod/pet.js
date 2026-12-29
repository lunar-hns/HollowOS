/** Vida › Pet: um ou vários animais, com cuidados do dia, saúde, peso, gastos, diário e ficha. */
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
import { byId, empty, field, input, num, openForm, select, val } from '../formKit.js';
import { fillChips, moreAdd, openRadarForm } from '../saude.js';
import { caresOf, lateCares, renderEuHubBar, renderVidaHeader, vidaEdit } from '../vidaShell.js';
import { normalizeProfile, profileThemeStyle } from '../../services/models/profileKit.js';
import { createProfileHandlers, renderProfileHero, renderProfileMuralAndQa, renderProfileTraitsAndFavs } from '../profileKitUi.js';
import { appendTo, checkBtn, daysField, feedback, readDays, renderCareRow, toggleRadar } from './autocuidado.js';

const ID = 'pet';
const DEFAULTS = { pets: [] };
const LISTS = { cares: [], health: [], weights: [], diary: [], log: {} };
const NEXT_IN = [['1 mês', 1], ['3 meses', 3], ['6 meses', 6], ['1 ano', 12]];

const pets = () => modView(ID, DEFAULTS).pets.map((p) => ({ ...LISTS, ...p }));
const pick = (list) => list.find((p) => p.id === state.ui.petId) || list[0];
/** O animal aberto, como referência viva e com as listas garantidas. Só dentro de ações. */
function current() {
  const p = pick(modData(ID, DEFAULTS).pets);
  if (p) Object.keys(LISTS).forEach((k) => { if (!p[k]) p[k] = structuredClone(LISTS[k]); });
  return p;
}
const kg = (n) => `${String(Math.round(Number(n) * 100) / 100).replace('.', ',')} kg`;

function moneyEntries() {
  const m = state.vida.money;
  if (!m || typeof m !== 'object' || !Array.isArray(m.entries)) state.vida.money = { ...(m && typeof m === 'object' ? m : {}), budget: Number(m?.budget) || 0, entries: [] };
  return state.vida.money.entries;
}

/* ---------- página ---------- */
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

const avatar = (p, size) => {
  const src = safeImageUrl(p.photo);
  return `<span class="pet-photo" style="width:${size}px;height:${size}px">${src ? `<img src="${src}" alt="">` : icon('paw', Math.round(size / 2.6))}</span>`;
};

function renderToday(p, today, editing = false) {
  const prog = petProgress(p, today);
  if (!p.cares.length) {
    return `
      <div class="label">Hoje</div>
      <div class="row-wrap mb-3">
        <button type="button" class="btn btn-sm btn-primary" data-action="pet-model">Usar cuidados prontos</button>
        <button type="button" class="btn btn-sm btn-ghost" data-action="pet-care-add">+ Cuidado</button>
      </div>`;
  }
  return `
    <div class="between mb-2"><div class="label mb-0">Hoje · ${prog.done}/${prog.total}</div>${editing ? '<button type="button" class="btn btn-sm btn-ghost" data-action="pet-care-add">+ Cuidado</button>' : ''}</div>
    <div class="list-stack mb-3">
      ${p.cares.map((c) => {
        const times = Math.max(1, Number(c.times) || 1);
        const n = careCount(p, c, today);
        const how = [times > 1 ? `${n} de ${times} vezes` : '', c.days?.length ? esc(c.days.join(', ')) : ''].filter(Boolean).join(' · ');
        return `
          <div class="card ac-row">
            <button type="button" class="habit-row-main" data-action="pet-care-edit" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">
              <span style="min-width:0"><span class="small bold ac-name">${esc(c.name)}</span>${how ? `<span class="tiny muted">${how}</span>` : ''}</span>
            </button>
            ${activeOn(c, today) ? checkBtn(`data-action="pet-care" data-id="${esc(c.id)}"`, n >= times, times > 1 ? `${c.name}: ${n} de ${times}` : `${c.name} feito`, n ? String(n) : '') : '<span class="tiny dim">folga</span>'}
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

/** Cuidados de state.radar, que valem para todos os animais: { due (hoje, à vista), next (fechados) }. */
function renderShared(today) {
  const list = sortCares(caresOf(ID), today);
  const now = caresToday(list, today);
  const later = list.filter((c) => !now.includes(c));
  const rows = (l) => `<div class="list-stack">${l.map((c) => renderCareRow(c, today, ID)).join('')}</div>`;
  return {
    due: now.length ? `<div class="label">Para todos</div><div class="mb-3">${rows(now)}</div>` : '',
    next: later.length ? details('old', 'Próximos cuidados', `${esc(later[0].name)} ${countdownLabel(careState(later[0], today).left)}`, rows(later)) : ''
  };
}

function render() {
  const today = todayISO();
  const all = pets();
  const p = pick(all);
  const shared = renderShared(today);
  if (!p) {
    return `<section class="panel">${renderVidaHeader(ID, { pencil: false, discreetBack: true })}${renderEuHubBar(ID)}${empty('Nenhum pet por aqui', 'Só o nome já basta.', 'pet-add', 'Pet')}<div class="mt-3">${shared.due}${shared.next}</div></section>`;
  }
  const editing = vidaEdit();
  const weight = sortWeights(p).pop();
  const health = renderHealth(p, today);
  const prof = normalizeProfile(p.profile, { avatar: p.photo || '', coverBg: 'amber', headline: [petAge(p.birth, today), weight ? kg(weight.kg) : '', p.species || ''].filter(Boolean).join(' · ') });
  const blocks = [
    ['pet-health-add', 'Vacina, remédio ou consulta', health.block], ['pet-weight-add', 'Peso', renderWeight(p)],
    ['pet-money-add', 'Gasto', renderSpending(p, all.length === 1, today)], ['pet-diary-add', 'Diário', renderDiary(p)], ['pet-sheet-edit', 'Ficha', renderSheet(p)]
  ];
  return `
    <section class="panel pk-themed-page" style="${profileThemeStyle(prof, 'amber')}">
      ${renderVidaHeader(ID, { pencil: true, discreetBack: true, actions: editing ? '<button type="button" class="btn btn-xs btn-ghost" data-action="pet-add">+ Pet</button>' : '' })}
      ${renderEuHubBar(ID)}
      ${all.length > 1 ? `
        <div class="pet-chips mb-3" role="group" aria-label="Escolher animal">
          ${all.map((x) => {
            const g = petProgress(x, today);
            return `<button type="button" class="pet-chip pk-themed-chip ${x.id === p.id ? 'on' : ''}" style="${profileThemeStyle(x.profile, 'amber')}" data-action="pet-pick" data-id="${esc(x.id)}" aria-pressed="${x.id === p.id}">${avatar(x, 28)}<span class="trunc-1">${esc(x.name)}</span>${g.total ? `<span class="tiny mono">${g.done}/${g.total}</span>` : ''}</button>`;
          }).join('')}
        </div>` : ''}
      ${renderProfileHero({
        name: p.name,
        subtitle: [petAge(p.birth, today), weight ? kg(weight.kg) : ''].filter(Boolean).join(' · ') || p.species || '',
        profile: prof,
        kind: 'pet',
        fallbackIcon: 'paw',
        prefix: 'pet-pk',
        editAction: 'pet-pk-look',
        editing,
        extraActionsHtml: editing ? `<button type="button" class="btn btn-xs btn-ghost pet-card" data-action="pet-edit" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">${icon('sliders', 13)} Dados</button>` : ''
      })}
      ${renderProfileTraitsAndFavs({ profile: prof, prefix: 'pet-pk', showFavorites: true, editing })}
      ${health.top}
      ${renderToday(p, today, editing)}
      ${shared.due}
      ${renderProfileMuralAndQa({ profile: prof, prefix: 'pet-pk', includePhotos: true, editing })}
      ${blocks.map(([, , html]) => html).join('')}
      ${shared.next}
      ${editing ? moreAdd('pet-mais', blocks.filter(([, , html]) => !html).map(([action, name]) => [action, name])) : ''}
    </section>`;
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
    if (!e.target.files?.[0]) return;
    compressImageFileToDataUrl(e.target.files[0], size, 0.8)
      .then((x) => { if (!safeImageUrl(x)) throw new Error('formato'); url = x; if (byId('pet-img')) show(); })
      .catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
  };
  byId('pet-img-del').onclick = () => { url = ''; show(); };
  return () => url;
}

function openPetForm(item, render) {
  const list = modData(ID, DEFAULTS).pets;
  let photo = () => '';
  openForm({
    title: item ? 'Editar pet' : 'Novo pet',
    body: `
      ${field('Nome', input('pet-n', item?.name, 'maxlength="40"'))}
      ${field('Animal', select('pet-s', SPECIES, item?.species))}
      ${field('Nascimento, mesmo aproximado (opcional)', input('pet-b', item?.birth, `type="date" max="${todayISO()}"`))}
      ${photoField}`,
    list: item ? list : appendTo(list, (x) => { state.ui.petId = x.id; }),
    item, make: structuredClone(LISTS), render,
    read: () => (val('pet-n') ? { name: val('pet-n'), species: val('pet-s'), birth: val('pet-b'), photo: photo() } : 'Informe o nome.')
  });
  photo = bindPhoto(item?.photo, 480);
}

function openCareForm(p, item, render) {
  openForm({
    title: item ? 'Editar cuidado' : `Cuidado de ${p.name}`,
    body: `
      ${field('Cuidado', input('pet-n', item?.name, 'maxlength="60" placeholder="Ex: Remédio do coração"'))}
      ${item ? '' : fillChips([...(CARE_MODELS[p.species] || CARE_MODELS.Outro), ['Remédio', 1], ['Escovar os dentes', 1], ['Escovar o pelo', 1]].filter(([n]) => !p.cares.some((c) => c.name === n)).map(([n, times]) => [n, { 'pet-n': n, 'pet-t': String(times) }]))}
      ${field('Quantas vezes por dia', select('pet-t', ['1', '2', '3', '4'], String(item?.times || 1)))}
      ${daysField(item?.days)}`,
    list: item ? p.cares : appendTo(p.cares), item, make: {}, render,
    read: () => (val('pet-n') ? { name: val('pet-n'), times: Number(val('pet-t')) || 1, days: readDays() } : 'Dê um nome para o cuidado.')
  });
}

function openHealthForm(p, item, render) {
  openForm({
    title: item ? 'Editar registro' : `Saúde de ${p.name}`,
    body: `
      ${field('Tipo', select('pet-ty', HEALTH_TYPES, item?.type))}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'))}
      ${field('Nome ou detalhe (opcional)', input('pet-n', item?.name, 'maxlength="60" placeholder="Ex: V10, raiva"'))}
      ${field('Próxima (opcional)', input('pet-x', item?.next, 'type="date"'))}
      <div class="row-wrap" role="group" aria-label="Próxima daqui a">${NEXT_IN.map(([l, m]) => `<button type="button" class="btn btn-sm btn-ghost" data-action="pet-next" data-m="${m}">${l}</button>`).join('')}</div>`,
    list: p.health, item, make: {}, render,
    read: () => {
      const date = val('pet-d') || todayISO();
      if (val('pet-x') && val('pet-x') <= date) return 'A próxima precisa ser depois da data.';
      return { type: val('pet-ty'), name: val('pet-n'), date, next: val('pet-x') };
    }
  });
}

function openWeightForm(p, item, render) {
  openForm({
    title: item ? 'Editar peso' : `Peso de ${p.name}`,
    body: `
      ${field('Peso (kg)', input('pet-k', item?.kg || '', `type="number" step="0.01" min="0" inputmode="decimal" placeholder="${sortWeights(p).pop()?.kg || ''}"`))}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'), true)}`,
    list: p.weights, item, make: {}, render,
    read: () => (num('pet-k') ? { kg: num('pet-k'), date: val('pet-d') || todayISO(), label: kg(num('pet-k')) } : 'Informe o peso.')
  });
}

function openMoneyForm(p, item, render) {
  openForm({
    title: item ? 'Editar gasto' : `Gasto com ${p.name}`,
    body: `
      ${field('Valor (R$)', input('pet-a', item?.amount || '', 'type="number" step="0.01" min="0" inputmode="decimal" placeholder="0,00"'))}
      ${field('Descrição (opcional)', input('pet-l', item?.label, 'maxlength="80" placeholder="Ex: Ração"'))}
      ${item ? '' : fillChips(['Ração', 'Veterinário', 'Remédio', 'Banho e tosa', 'Brinquedo'].map((n) => [n, { 'pet-l': n }]))}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'), true)}`,
    list: moneyEntries(), item, make: { type: 'saida', category: 'Pets', petId: p.id }, render,
    read: () => (num('pet-a') ? { amount: num('pet-a'), date: val('pet-d') || todayISO(), label: val('pet-l') || `Gasto com ${p.name}` } : 'Informe o valor.')
  });
}

function openDiaryForm(p, item, render) {
  let photo = () => '';
  openForm({
    title: item ? 'Editar registro' : `Diário de ${p.name}`,
    body: `
      ${field('O que aconteceu', `<textarea class="textarea" id="pet-tx" maxlength="1000">${esc(item?.text || '')}</textarea>`)}
      ${field('Data', input('pet-d', item?.date || todayISO(), 'type="date"'))}
      ${photoField}`,
    list: p.diary, item, make: { label: 'Registro' }, render,
    read: () => (val('pet-tx') || photo() ? { text: val('pet-tx'), date: val('pet-d') || todayISO(), photo: photo() } : 'Escreva algo ou escolha uma foto.')
  });
  photo = bindPhoto(item?.photo, 900);
}

function openSheetForm(p, render) {
  openForm({
    title: `Ficha de ${p.name}`,
    body: `
      ${field('Raça (opcional)', input('pet-r', p.breed, 'maxlength="60"'))}
      ${field('Castração (opcional)', select('pet-c', ['Não informado', 'Sim', 'Ainda não'], p.neutered || 'Não informado'))}
      ${field('Temperamento (opcional)', input('pet-te', p.temper, 'maxlength="120" placeholder="Ex: medo de fogos"'))}
      ${field('Veterinário (opcional)', input('pet-v', p.vet, 'maxlength="80"'))}
      ${field('Telefone do veterinário (opcional)', input('pet-vp', p.vetPhone, 'type="tel" maxlength="30"'), true)}`,
    // Sem `item`: a ficha é parte do animal, e apagar o animal fica no cartão dele.
    list: { unshift: (x) => Object.assign(p, x, { id: p.id }) }, render,
    read: () => ({ breed: val('pet-r'), neutered: val('pet-c') === 'Não informado' ? '' : val('pet-c'), temper: val('pet-te'), vet: val('pet-v'), vetPhone: val('pet-vp') })
  });
}

/* ---------- ações ---------- */
const edit = (key, open) => (el, render) => {
  const p = current();
  const item = p?.[key].find((x) => x.id === el.dataset.id);
  if (item) open(p, item, render);
};
const add = (open) => (_, render) => { const p = current(); if (p) open(p, null, render); };

const PET_PROFILE = createProfileHandlers({
  prefix: 'pet-pk',
  kind: 'pet',
  getProfile: () => {
    const p = pick(pets());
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
    const shared = caresToday(caresOf(ID), today);
    const badge = lateCares(ID) + all.reduce((n, p) => n + petPending(p, today).filter((x) => x.date < today).length, 0);
    const sum = all.map((p) => petProgress(p, today)).reduce((a, b) => ({ done: a.done + b.done, total: a.total + b.total }), { done: shared.filter((c) => careState(c, today).done).length, total: shared.length });
    return { text: sum.total ? `${sum.done} de ${sum.total} hoje` : all.length ? plural(all.length, 'pet', 'pets') : 'Cadastrar', badge };
  },
  /** Um item por animal; do terceiro em diante, juntos, para nunca passar de 3 linhas. */
  today: (iso) => {
    const all = pets().map((p) => ({ p, ...petProgress(p, iso) })).filter((x) => x.total);
    const groups = all.length > 3 ? [[all[0]], [all[1]], all.slice(2)] : all.map((x) => [x]);
    return groups.map((g) => {
      const done = g.reduce((n, x) => n + x.done, 0);
      const total = g.reduce((n, x) => n + x.total, 0);
      return { id: g.length > 1 ? 'outros' : g[0].p.id, title: g.length > 1 ? `Cuidar de mais ${g.length} pets` : `Cuidar de ${g[0].p.name}`, sub: `${done}/${total}`, done: done === total, part: done / total, open: total > 1 };
    });
  },
  toggle: (id, iso) => {
    const p = modData(ID, DEFAULTS).pets.find((x) => x.id === id);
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
    'pet-add': (_, render) => openPetForm(null, render),
    'pet-edit': (_, render) => { const p = current(); if (p) openPetForm(p, render); },
    'pet-pick': (el, render) => { state.ui.petId = el.dataset.id; state.ui.vidaEditMode = false; feedback(false, render); },
    'pet-model': (_, render) => {
      const p = current();
      if (!p) return;
      const made = (CARE_MODELS[p.species] || CARE_MODELS.Outro).map(([name, times]) => ({ id: uid('pt'), name, times, days: [] }));
      p.cares.push(...made);
      feedback(true, render);
      toastUndo('Cuidados criados. Toque em um para mudar.', () => { p.cares = p.cares.filter((c) => !made.includes(c)); saveState(); render(); });
    },
    'pet-care': (el, render) => {
      const p = current();
      const care = p?.cares.find((c) => c.id === el.dataset.id);
      if (care) return feedback(stepCare(p, care, todayISO()) > 0, render);
      toggleRadar(el.dataset.id, render);
    },
    'pet-care-add': add(openCareForm),
    'pet-care-edit': (el, render) => {
      const old = caresOf(ID).find((r) => r.id === el.dataset.id);
      if (old) return openRadarForm(old, render);
      edit('cares', openCareForm)(el, render);
    },
    'pet-health-add': add(openHealthForm),
    'pet-health-edit': edit('health', openHealthForm),
    'pet-health-done': (el, render) => {
      const p = current();
      const rec = p?.health.find((h) => h.id === el.dataset.id);
      if (!rec) return;
      const today = todayISO();
      // Marcada para o futuro e feita antes: o próprio registro muda de data. O resto vira registro novo.
      const before = { date: rec.date, next: rec.next };
      const fresh = rec.date > today ? null : { id: uid('pt'), ...repeatHealth(rec, today) };
      if (fresh) p.health.push(fresh); else rec.date = today;
      feedback(true, render);
      const next = (fresh || rec).next;
      toastUndo(next ? `Feito. Próxima em ${fmtFullDateBR(next)}` : 'Feito', () => {
        if (fresh) p.health = p.health.filter((h) => h !== fresh); else Object.assign(rec, before);
        saveState();
        render();
      });
    },
    'pet-next': (el) => { byId('pet-x').value = addMonths(val('pet-d') || todayISO(), Number(el.dataset.m)); },
    'pet-weight-add': add(openWeightForm),
    'pet-weight-edit': edit('weights', openWeightForm),
    'pet-money-add': add(openMoneyForm),
    'pet-money-edit': (el, render) => {
      const p = current();
      const e = moneyEntries().find((x) => x.id === el.dataset.id);
      if (p && e) openMoneyForm(p, e, render);
    },
    'pet-diary-add': add(openDiaryForm),
    'pet-diary-edit': edit('diary', openDiaryForm),
    'pet-sheet-edit': (_, render) => { const p = current(); if (p) openSheetForm(p, render); }
  },
  changes: {
    ...PET_PROFILE.changes
  }
};
