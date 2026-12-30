/** Vida › Casa: limpeza de hoje, mercado com despensa e o resto da casa em blocos fechados. Contrato em docs/MODULOS.md. */
import { state, saveState } from '../../state.js';
import { DAYS_PT, compressImageFileToDataUrl, esc, fmtShortDate, money, plural, safeImageUrl, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { modData, modView } from '../../services/registry.js';
import { countdownLabel, daysBetween } from '../../services/lifeModel.js';
import { careState, caresToday, sortCares } from '../../services/models/autocuidado.js';
import {
  BILL_KINDS, BILL_UNITS, CASA_DEFAULTS, CHORE_MODELS, LEVELS, MAINT_IDEAS, PLACES, addToPantry, billSummary, casaAgenda,
  cycleLevel, dietShopping, expiringSoon, foodName, freqLabel, fullShopping, maintDue, maintToday, marketIdeas, marketList, modelChores, norm, splitChores, splitNames,
  tenMinutes, toggleBought, toggleChore, toggleMaint
} from '../../services/models/casa.js';
import { addBtn, byId, field, input, num, openForm, select, val } from '../formKit.js';
import { fillChips, moreAdd, openRadarForm } from '../saude.js';
import { caresOf, lateCares, renderVidaHeader } from '../vidaShell.js';
import { toggleRadar } from './autocuidado.js';

const ROOMS = ['Cozinha', 'Banheiro', 'Quarto', 'Sala', 'Lavanderia', 'Área externa'];
const FREQS = { dia: 'Todo dia', cada: 'A cada alguns dias', semana: 'Dias da semana', mes: 'Uma vez por mês' };
const MINUTES = [2, 5, 10, 20, 40];
const DESTINY = ['Doar', 'Vender', 'Jogar fora'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const view = () => modView('casa', CASA_DEFAULTS);
const data = () => modData('casa', CASA_DEFAULTS);
const find = (key, el) => data()[key].find((x) => x.id === el.dataset.id);
const keyOf = (label, map) => Object.keys(map).find((k) => map[k] === label);

/** Garantias moram nos Documentos (mesmo dado nas duas telas, e a agenda de lá já avisa). */
const isWarranty = (d) => d.type === 'Garantia';
const warranties = () => (state.vida.documents || []).filter(isWarranty).sort((a, b) => (a.expires || '9').localeCompare(b.expires || '9'));

/** Escolha do "Só 10 minutos": vale só enquanto a tela está aberta. */
let quick = { day: '', ids: [] };

/** Compra da despensa e da Dieta juntas: a página, a tela inicial e a Vida usam esta mesma conta. */
const allShopping = (d, today) => fullShopping(d.pantry, dietShopping(state, today), today);

/* ==================== PEÇAS ==================== */
const check = (action, id, on, label) => `
  <button type="button" class="casa-check" data-action="${action}" data-id="${esc(id)}" aria-pressed="${!!on}" aria-label="${esc(label)}"><span class="chk ${on ? 'on' : ''}" aria-hidden="true">${on ? '✓' : ''}</span></button>`;

/** Linha padrão: marcar à esquerda (se houver), tocar no meio edita, algo à direita. */
const row = ({ edit, id, title, sub = '', left = '', right = '', done = false }) => `
  <div class="card casa-row ${left ? 'has-check' : ''}">
    ${left}
    <button type="button" class="casa-main" data-action="${edit}" data-id="${esc(id)}">
      <span class="small ${done ? 'strike' : ''}">${esc(title)}</span>
      ${sub ? `<span class="tiny muted">${sub}</span>` : ''}
    </button>
    ${right}
  </div>`;

const block = (id, title, summary, body, warn = false) => `
  <details class="vida-details" id="casa-b-${id}">
    <summary><span class="label mb-0">${title}</span><span class="tiny casa-sum ${warn ? 'amber' : 'muted'}">${summary}</span></summary>
    <div class="col casa-body">${body}</div>
  </details>`;

const quickAdd = (id, action, placeholder) => `
  <div class="row casa-add">
    <input class="input flex-1" id="${id}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off" enterkeyhint="done" data-enter-action="${action}">
    <button type="button" class="btn" data-action="${action}" aria-label="Adicionar">${icon('plus', 16)}</button>
  </div>`;

const stack = (rows) => (rows.length ? `<div class="list-stack">${rows.join('')}</div>` : '');
const dots = (...parts) => parts.filter(Boolean).join(' · ');
const chips = (list) => `<div class="row-wrap">${list.join('')}</div>`;
const chip = (action, label, attrs = '') => `<button type="button" class="btn btn-ghost" data-action="${action}" ${attrs}>${esc(label)}</button>`;
const roomList = (d) => {
  const rooms = [...new Set([...d.chores, ...d.measures].map((x) => x.room).filter(Boolean).concat(ROOMS))];
  return `<datalist id="cs-rooms">${rooms.map((r) => `<option value="${esc(r)}"></option>`).join('')}</datalist>`;
};

/* ==================== LIMPEZA ==================== */
function choreRow({ t, due, late, done, owner }, today) {
  const turn = t.who === '*' ? (owner ? `vez de ${owner.name}` : 'sua vez') : owner?.name;
  const when = due > today && !done ? countdownLabel(daysBetween(today, due)) : '';
  const sub = dots(esc(t.room || ''), esc(turn || ''), when && freqLabel(t), when, when ? '' : `${Number(t.min) || 5} min`, late && !done ? `<span class="amber">${late === 1 ? 'desde ontem' : `há ${late} dias`}</span>` : '');
  return row({ edit: 'casa-chore-edit', id: t.id, title: t.title, sub, done, left: check('casa-chore-toggle', t.id, done, `${t.title}: feito hoje`) });
}

/** Cuidado antigo da casa (state.radar): na tela inicial ele já é um item próprio, por isso fica fora de today(). */
function careRow(c, today) {
  const { done, left } = careState(c, today);
  const sub = dots(c.intervalDays === 1 ? 'todo dia' : `a cada ${Number(c.intervalDays)} dias`, done || !left ? '' : left < 0 ? `<span class="amber">${left === -1 ? 'desde ontem' : `há ${-left} dias`}</span>` : countdownLabel(left));
  return row({ edit: 'casa-care-edit', id: c.id, title: c.name, sub, done, left: check('casa-care', c.id, done, `${c.name}: feito hoje`) });
}

const modelChips = () => chips(CHORE_MODELS.map((m, i) => chip('casa-chore-model', m.name, `data-idx="${i}"`)));

function renderChores(d, today) {
  const all = splitChores(d, today);
  const { mine, others, next } = all;
  const cares = sortCares(caresOf('casa'), today);
  const caresNow = caresToday(cares, today);
  const caresNext = cares.filter((c) => !caresNow.includes(c));
  const done = mine.filter((r) => r.done).length + caresNow.filter((c) => careState(c, today).done).length;
  const total = mine.length + caresNow.length;
  const careRows = (l) => stack(l.map((c) => careRow(c, today)));
  const coming = [...next.map((r) => [r.t.title, r.due]), ...caresNext.map((c) => [c.name, careState(c, today).next])].sort((a, b) => a[1].localeCompare(b[1]));
  const picked = quick.day === today ? [...mine, ...next].filter((r) => quick.ids.includes(r.t.id)) : [];
  const canPick = mine.some((r) => !r.done) && tenMinutes(all).length;
  const list = (rows) => stack(rows.map((r) => choreRow(r, today)));
  return `
    <div class="col mb-3">
      <div class="between">
        <strong class="small">Limpeza de hoje${total ? ` <span class="mono muted">${done}/${total}</span>` : ''}</strong>
        ${addBtn('casa-chore-add', 'Tarefa')}
      </div>
      ${!d.chores.length ? `${careRows(caresNow)}<p class="tiny muted">Comece por um modelo e ajuste depois.</p>${modelChips()}` : picked.length ? `
        ${list(picked)}
        <button type="button" class="btn btn-ghost" data-action="casa-quick-off">Ver todas</button>` : `
        ${total ? list(mine) + careRows(caresNow) : '<p class="tiny muted">Nada para hoje.</p>'}
        ${canPick ? `<button type="button" class="btn btn-ghost" data-action="casa-quick">${icon('clock', 14)} Só 10 minutos</button>` : ''}
        ${others.length ? `<span class="tiny muted">Com os outros</span>${list(others)}` : ''}`}
      ${d.chores.length || caresNext.length ? block('next', 'Próximas tarefas', coming.length ? `${esc(coming[0][0])} ${countdownLabel(daysBetween(today, coming[0][1]))}` : 'nenhuma', `
        ${list(next)}${careRows(caresNext)}
        ${d.chores.length ? `<span class="tiny muted">Juntar um modelo</span>${modelChips()}` : ''}`) : ''}
    </div>`;
}

/** Tarefas prontas que ainda não estão na lista, para escolher em vez de escrever. */
function choreIdeas(d) {
  const used = new Set([...d.chores.map((t) => t.title), ...(state.radar || []).map((r) => r.name)].map(norm));
  const all = CHORE_MODELS.flatMap((m) => m.items).filter(([title]) => !used.has(norm(title)) && used.add(norm(title)));
  return all.slice(0, 10).map(([title, room, freq, every, min]) => [title, { 'cs-t': title, 'cs-f': FREQS[freq], 'cs-n': every || 7, 'cs-m': `${min} min`, 'cs-r': room }]);
}

function openChoreForm(item, render) {
  const d = data();
  const names = d.residents.map((r) => r.name);
  const who = item?.who === '*' ? 'Revezar' : d.residents.find((r) => r.id === item?.who)?.name || 'Eu';
  const minutes = [...new Set([...MINUTES, Number(item?.min) || 5])].sort((a, b) => a - b).map((m) => `${m} min`);
  openForm({
    title: item ? 'Editar tarefa' : 'Nova tarefa',
    body: `
      ${field('Tarefa', input('cs-t', item?.title, 'maxlength="60" placeholder="Ex: Varrer a sala"'))}
      ${item ? '' : fillChips(choreIdeas(d))}
      <div class="din-2">
        ${field('Repete', select('cs-f', Object.values(FREQS), FREQS[item?.freq] || FREQS.cada))}
        ${field('Leva', select('cs-m', minutes, `${Number(item?.min) || 5} min`))}
      </div>
      <div id="cs-every">${field('De quantos em quantos dias', input('cs-n', item?.every || 7, 'type="number" min="1" max="365" inputmode="numeric"'))}</div>
      <div id="cs-days" class="field"><span class="label">Dias</span>
        <div class="habit-days">${DAYS_PT.map((x) => `<label><input type="checkbox" value="${x}" ${item?.days?.includes(x) ? 'checked' : ''}><span>${x}</span></label>`).join('')}</div></div>
      ${field('Cômodo (opcional)', input('cs-r', item?.room, 'list="cs-rooms" maxlength="30" placeholder="Ex: Cozinha"') + roomList(d), !names.length)}
      ${names.length ? field('Quem faz (opcional)', select('cs-w', ['Eu', ...names, 'Revezar'], who), true) : ''}`,
    list: d.chores, item, make: { last: '', turn: 0, start: todayISO() }, render,
    read: () => {
      if (!val('cs-t')) return 'Dê um nome para a tarefa.';
      const freq = keyOf(val('cs-f'), FREQS);
      const days = [...document.querySelectorAll('#cs-days input:checked')].map((x) => x.value);
      if (freq === 'semana' && !days.length) return 'Escolha pelo menos um dia.';
      const out = { title: val('cs-t'), freq, every: Math.max(1, Math.round(num('cs-n'))) || 1, days: freq === 'semana' ? days : [], min: parseInt(val('cs-m'), 10) || 5, room: val('cs-r') };
      if (names.length) out.who = val('cs-w') === 'Revezar' ? '*' : d.residents.find((r) => r.name === val('cs-w'))?.id || '';
      return out;
    }
  });
  const sync = () => {
    byId('cs-every').classList.toggle('hidden', val('cs-f') !== FREQS.cada);
    byId('cs-days').classList.toggle('hidden', val('cs-f') !== FREQS.semana);
  };
  byId('cs-f').onchange = sync;
  sync();
}

/* ==================== MERCADO E DESPENSA ==================== */
function expiryLabel(p, today) {
  if (!p.expires || p.level === 'acabou') return '';
  const left = daysBetween(today, p.expires);
  const text = left < 0 ? `venceu ${countdownLabel(left)}` : left <= 7 ? `vence ${countdownLabel(left)}` : `vence ${fmtShortDate(p.expires)}`;
  return left <= 7 ? `<span class="amber">${text}</span>` : text;
}

function renderMarket(d, today) {
  const { todo, bought, dietTodo, dietBought, left } = allShopping(d, today);
  const going = d.marketDay === today;
  const old = marketList(state.vida.lists, d.keepLists);
  const soon = expiringSoon(d.pantry, today);
  const buyRow = (p, done) => row({
    edit: 'casa-item-edit', id: p.id, title: p.title, done,
    left: check('casa-buy', p.id, done, `${p.title}: comprado`),
    right: amounts.get(foodName(p.title)) ? `<span class="tiny mono muted">${esc(amounts.get(foodName(p.title)))}</span>` : p.level === 'acabando' ? '<span class="tiny muted">acabando</span>' : ''
  });
  const pantryRow = (p) => row({
    edit: 'casa-item-edit', id: p.id, title: p.title, sub: expiryLabel(p, today),
    right: `<button type="button" class="btn casa-level is-${p.level}" data-action="casa-level" data-id="${esc(p.id)}" aria-label="${esc(p.title)}: ${LEVELS[p.level]}. Tocar para mudar">${LEVELS[p.level]}</button>`
  });
  const amounts = new Map(dietShopping(state, today).map((x) => [foodName(x.name), x.label]));
  const inPantry = new Set(d.pantry.filter((p) => p.level === 'tem').map((p) => foodName(p.title)));
  const dietRow = (x) => `
    <button type="button" class="card casa-row has-check casa-diet" data-action="${x.key ? 'shop-auto-toggle' : 'shop-man-toggle'}" data-name="${esc(x.key)}" data-id="${esc(x.id)}" aria-pressed="${x.done}">
      <span class="casa-check"><span class="chk ${x.done ? 'on' : ''}" aria-hidden="true">${x.done ? '✓' : ''}</span></span>
      <span class="casa-main"><span class="small ${x.done ? 'strike' : ''}">${esc(x.name)}</span>${inPantry.has(foodName(x.name)) && !x.done ? '<span class="tiny muted">tem na despensa</span>' : ''}</span>
      ${x.label ? `<span class="tiny mono muted">${esc(x.label)}</span>` : ''}
    </button>`;
  const places = PLACES.map((place) => [place, d.pantry.filter((p) => p.place === place).sort((a, b) => (a.expires || '9').localeCompare(b.expires || '9') || a.title.localeCompare(b.title))]).filter(([, l]) => l.length);
  return `
    <div class="col mb-3">
      <div class="between">
        <strong class="small">Mercado${left ? ` <span class="mono muted">${left}</span>` : ''}</strong>
        ${left || going ? `<button type="button" class="btn ${going ? 'btn-cyan' : 'btn-ghost'}" data-action="casa-market-day" aria-pressed="${going}">${going ? 'Vou hoje ✓' : 'Vou ao mercado hoje'}</button>` : ''}
      </div>
      ${old ? `
        <div class="card col">
          <span class="small">A lista "${esc(old.name)}" tem ${plural(old.items.length, 'item', 'itens')}.</span>
          ${chips([`<button type="button" class="btn" data-action="casa-list-move" data-id="${esc(old.id)}">Mover para cá</button>`, chip('casa-list-keep', 'Deixar lá', `data-id="${esc(old.id)}"`)])}
        </div>` : ''}
      ${quickAdd('casa-buy-in', 'casa-buy-add', 'O que falta comprar?')}
      <div class="vc-strip" role="group" aria-label="Pôr na lista">${marketIdeas(d.pantry, today, 8, dietTodo.map((x) => x.name)).map((name) => chip('casa-buy-one', `+ ${name}`, `data-name="${esc(name)}"`)).join('')}</div>
      ${stack([...todo.map((p) => buyRow(p, false)), ...bought.map((p) => buyRow(p, true))])}
      ${dietTodo.length + dietBought.length ? block('diet', 'Da Dieta', dietTodo.length ? `${dietBought.length ? `${dietBought.length}/${dietTodo.length + dietBought.length}` : plural(dietTodo.length, 'item', 'itens')}` : 'tudo comprado', stack([...dietTodo, ...dietBought].map(dietRow))) : ''}
      ${block('pantry', 'Despensa', soon.length ? `${plural(soon.length, 'item', 'itens')} para usar logo` : d.pantry.length ? plural(d.pantry.length, 'item', 'itens') : 'vazia', `
        ${quickAdd('casa-have-in', 'casa-have-add', 'O que já tem em casa?')}
        ${places.map(([place, l]) => `<span class="tiny muted">${place}</span>${stack(l.map(pantryRow))}`).join('')}`, soon.length > 0)}
    </div>`;
}

function openItemForm(item, render) {
  openForm({
    title: 'Editar item',
    body: `
      ${field('Item', input('cs-t', item.title, 'maxlength="60"'))}
      <div class="din-2">
        ${field('Onde fica', select('cs-p', PLACES, item.place))}
        ${field('Quanto tem', select('cs-l', Object.values(LEVELS), LEVELS[item.level]))}
      </div>
      ${field('Validade (opcional)', input('cs-e', item.expires, 'type="date"'), true)}`,
    list: data().pantry, item, render,
    read: () => {
      if (!val('cs-t')) return 'Dê um nome para o item.';
      const level = keyOf(val('cs-l'), LEVELS);
      return { title: val('cs-t'), place: val('cs-p'), level, expires: val('cs-e'), bought: level === item.level ? item.bought || '' : '' };
    }
  });
}

/** Lê o campo, guarda e devolve o foco para continuar digitando. */
function addNames(inputId, level, render) {
  const names = splitNames(val(inputId));
  if (!names.length) return byId(inputId)?.focus();
  const res = addToPantry(data().pantry, names, level, () => uid('ps'));
  if (!res.added && !res.changed) toast(names.length === 1 ? 'Esse já está aqui.' : 'Esses já estão aqui.');
  byId(inputId).value = '';
  haptic('light');
  playSfx('pop');
  saveState();
  render();
  byId(inputId)?.focus();
}

/* ==================== BLOCOS ==================== */
function renderMaint(d, today) {
  if (!d.maint.length) return '';
  const list = d.maint.map((m) => ({ m, due: maintDue(m, today) })).sort((a, b) => a.due.localeCompare(b.due));
  const late = list.filter((x) => x.due <= today).length;
  const summary = late ? `${late} para fazer` : `${esc(list[0].m.title)} ${fmtShortDate(list[0].due)}`;
  return block('maint', 'Manutenção', summary, `
    ${stack(list.map(({ m, due }) => {
      const left = daysBetween(today, due);
      const done = m.last === today;
      const when = left <= 0 ? `<span class="amber">${left ? `venceu ${countdownLabel(left)}` : 'hoje'}</span>` : `próxima ${left < 60 ? countdownLabel(left) : `em ${fmtShortDate(due)}/${due.slice(2, 4)}`}`;
      return row({ edit: 'casa-maint-edit', id: m.id, title: m.title, sub: dots(when, m.last ? `última ${fmtShortDate(m.last)}/${m.last.slice(2, 4)}` : ''), left: check('casa-maint-toggle', m.id, done, `${m.title}: feito hoje`) });
    }))}
    <div>${chip('casa-maint-add', '+ Manutenção')}</div>`, late > 0);
}

function openMaintForm(item, render) {
  const ideas = MAINT_IDEAS.filter(([title]) => !data().maint.some((m) => norm(m.title) === norm(title)));
  openForm({
    title: item ? 'Editar manutenção' : 'Nova manutenção',
    body: `
      ${field('O que', input('cs-t', item?.title, 'maxlength="60" placeholder="Ex: Trocar filtro de água"'))}
      ${item ? '' : fillChips(ideas.map(([title, months]) => [title, { 'cs-t': title, 'cs-n': months, 'cs-u': 'meses' }]))}
      <div class="din-2">
        ${field('A cada', input('cs-n', item?.every || 6, 'type="number" min="1" max="999" inputmode="numeric"'))}
        ${field('Período', select('cs-u', ['meses', 'dias'], item?.unit))}
      </div>
      ${field('Última vez (opcional)', input('cs-d', item?.last, `type="date" max="${todayISO()}"`), true)}`,
    list: data().maint, item, make: { start: todayISO() }, render,
    read: () => (val('cs-t') ? { title: val('cs-t'), every: Math.max(1, Math.round(num('cs-n'))), unit: val('cs-u'), last: val('cs-d') } : 'Diga o que precisa de manutenção.')
  });
}

function renderWarranties(today) {
  const list = warranties();
  if (!list.length) return '';
  const soon = list.filter((w) => w.expires && w.expires >= today && daysBetween(today, w.expires) <= 30).length;
  return block('warranty', 'Garantias e manuais', soon ? `${soon} ${soon === 1 ? 'vence' : 'vencem'} em 30 dias` : plural(list.length, 'item', 'itens'), `
    ${stack(list.map((w) => {
      const left = w.expires ? daysBetween(today, w.expires) : null;
      const when = left == null ? 'sem validade' : left < 0 ? 'garantia encerrada' : left <= 30 ? `<span class="amber">vence ${countdownLabel(left)}</span>` : `até ${fmtShortDate(w.expires)}/${w.expires.slice(0, 4)}`;
      const img = safeImageUrl(w.photo);
      return row({ edit: 'casa-warranty-edit', id: w.id, title: w.name, sub: dots(when, esc(w.place || ''), esc(w.notes || '')), right: img ? `<img class="casa-thumb" src="${img}" alt="">` : '' });
    }))}
    <div>${chip('casa-warranty-add', '+ Garantia')}</div>`, soon > 0);
}

function openWarrantyForm(item, render) {
  if (!Array.isArray(state.vida.documents)) state.vida.documents = [];
  let photo = item?.photo || '';
  openForm({
    title: item ? 'Editar garantia' : 'Nova garantia ou manual',
    body: `
      ${field('Produto', input('cs-t', item?.name, 'maxlength="60" placeholder="Ex: Garantia da geladeira"'))}
      <div class="din-2">
        ${field('Vence em (opcional)', input('cs-d', item?.expires, 'type="date"'))}
        ${field('Onde está (opcional)', input('cs-p', item?.place, 'maxlength="60" placeholder="Ex: gaveta"'))}
      </div>
      ${field('Nota (opcional)', input('cs-o', item?.notes, 'maxlength="200" placeholder="Ex: loja, assistência"'))}
      <div class="field mb-0"><span class="label">Foto da nota ou manual (opcional)</span>
        <img class="casa-photo hidden" id="cs-img" alt="Foto guardada">
        <div class="row-wrap">
          <label class="btn btn-ghost">${icon('camera', 14)} Escolher foto<input type="file" accept="image/*" class="hidden" id="cs-file"></label>
          <button type="button" class="btn btn-ghost" id="cs-img-del">Remover foto</button>
        </div></div>`,
    list: state.vida.documents, item, make: { type: 'Garantia' }, render,
    read: () => (val('cs-t') ? { name: val('cs-t'), expires: val('cs-d'), place: val('cs-p'), notes: val('cs-o'), photo } : 'Informe o produto.')
  });
  const show = () => {
    const src = safeImageUrl(photo);
    byId('cs-img').classList.toggle('hidden', !src);
    byId('cs-img-del').classList.toggle('hidden', !src);
    if (src) byId('cs-img').src = src;
  };
  byId('cs-file').onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageFileToDataUrl(file, 900, 0.72, { aspect: 'free', title: 'Ajustar foto' })
      .then((url) => { if (byId('cs-img')) { photo = url; show(); } })
      .catch((err) => { if (!err?.cancelled) toast('Não foi possível ler esta imagem.', 'rose'); });
  };
  byId('cs-img-del').onclick = () => { photo = ''; show(); };
  show();
}

const monthName = (month, today) => `${MONTHS[Number(month.slice(5, 7)) - 1]}${month.slice(0, 4) === today.slice(0, 4) ? '' : `/${month.slice(2, 4)}`}`;

function renderBills(d, today) {
  const list = billSummary(d.bills);
  if (!list.length) return '';
  const month = list.map((k) => k.last.month).sort().pop();
  const total = list.reduce((n, k) => n + (k.last.month === month ? k.last.value : 0), 0);
  return block('bills', 'Consumo', `${monthName(month, today)} ${money(total)}`, `
    ${list.map((k) => `
      <div class="card col">
        <div class="between"><span class="small">${k.kind}</span><strong class="small mono">${money(k.last.value)}</strong></div>
        ${k.prev || k.used ? `<span class="tiny muted">${dots(
          k.prev ? (k.diff ? `${money(Math.abs(k.diff))} ${k.diff > 0 ? 'a mais' : 'a menos'} que em ${monthName(k.prev.month, today)}` : `igual a ${monthName(k.prev.month, today)}`) : '',
          k.used ? `uso de ${String(k.used).replace('.', ',')} ${BILL_UNITS[k.kind] || ''}` : '')}</span>` : ''}
        <div class="casa-months">${k.list.slice(0, 12).map((b) => `
          <button type="button" class="btn btn-ghost" data-action="casa-bill-edit" data-id="${esc(b.id)}" aria-label="Editar ${k.kind} de ${monthName(b.month, today)}">${monthName(b.month, today)} ${Math.round(b.value)}</button>`).join('')}</div>
      </div>`).join('')}
    <div>${chip('casa-bill-add', '+ Conta do mês')}</div>`);
}

function openBillForm(item, render) {
  const { bills } = data();
  const month = todayISO().slice(0, 7);
  const next = BILL_KINDS.find((k) => !bills.some((b) => b.kind === k && b.month === month));
  openForm({
    title: item ? 'Editar conta do mês' : 'Conta do mês',
    body: `
      <div class="din-2">
        ${field('Conta', select('cs-k', BILL_KINDS, item?.kind || next))}
        ${field('Mês', input('cs-mo', item?.month || month, 'type="month"'))}
      </div>
      <div class="din-2">
        ${field('Valor (R$)', input('cs-v', item?.value || '', 'type="number" step="0.01" min="0" inputmode="decimal" placeholder="0,00"'), true)}
        ${field('Medidor (opcional)', input('cs-rd', item?.reading || '', 'type="number" step="any" min="0" inputmode="decimal" placeholder="Número lido"'), true)}
      </div>`,
    list: bills, item, make: {}, render,
    read: () => {
      const out = { kind: val('cs-k'), month: val('cs-mo'), value: num('cs-v'), reading: num('cs-rd'), title: `${val('cs-k')} ${val('cs-mo').slice(5, 7)}/${val('cs-mo').slice(2, 4)}` };
      if (!/^\d{4}-\d{2}$/.test(out.month)) return 'Escolha o mês.';
      if (!out.value) return 'Informe o valor.';
      if (bills.some((b) => b !== item && b.kind === out.kind && b.month === out.month)) return 'Esse mês já está anotado. Toque nele para mudar.';
      return out;
    }
  });
}

const dial = (phone) => String(phone || '').replace(/[^\d+*#]/g, '').replace(/#/g, '%23');

function renderContacts(d) {
  if (!d.contacts.length) return '';
  return block('contacts', 'Contatos úteis', String(d.contacts.length), `
    ${stack(d.contacts.map((c) => row({
      edit: 'casa-contact-edit', id: c.id, title: c.name, sub: dots(esc(c.what || ''), esc(c.phone)),
      right: `<a class="btn btn-ghost casa-call" href="tel:${dial(c.phone)}" aria-label="Ligar para ${esc(c.name)}">Ligar</a>`
    })))}
    <div>${chip('casa-contact-add', '+ Contato')}</div>`);
}

function openContactForm(item, render) {
  openForm({
    title: item ? 'Editar contato' : 'Novo contato',
    body: `
      ${field('Nome', input('cs-t', item?.name, 'maxlength="60" placeholder="Ex: João"'))}
      ${field('Telefone', input('cs-ph', item?.phone, 'type="tel" maxlength="25" autocomplete="off"'))}
      ${field('Serviço (opcional)', input('cs-s', item?.what, 'maxlength="40" placeholder="Ex: encanador"'), true)}`,
    list: data().contacts, item, make: {}, render,
    read: () => (!val('cs-t') ? 'Informe o nome.' : !dial(val('cs-ph')) ? 'Informe o telefone.' : { name: val('cs-t'), phone: val('cs-ph'), what: val('cs-s') })
  });
}

const cm = (n) => String(n).replace('.', ',');

function renderMeasures(d) {
  if (!d.measures.length) return '';
  return block('measures', 'Medidas', String(d.measures.length), `
    ${stack(d.measures.map((m) => row({ edit: 'casa-measure-edit', id: m.id, title: m.title, sub: dots([['L', m.w], ['A', m.h], ['P', m.d]].filter(([, n]) => n).map(([l, n]) => `${l} ${cm(n)}`).join(' × ') + ' cm', esc(m.room || '')) })))}
    <div>${chip('casa-measure-add', '+ Medida')}</div>`);
}

function openMeasureForm(item, render) {
  const size = (id, value) => input(id, value || '', 'type="number" step="any" min="0" inputmode="decimal"');
  openForm({
    title: item ? 'Editar medida' : 'Nova medida',
    body: `
      ${field('O que é', input('cs-t', item?.title, 'maxlength="60" placeholder="Ex: Janela da sala"'))}
      <div class="casa-3">
        ${field('Largura cm', size('cs-w', item?.w))}
        ${field('Altura cm', size('cs-h', item?.h))}
        ${field('Fundo cm', size('cs-d', item?.d))}
      </div>
      ${field('Cômodo (opcional)', input('cs-r', item?.room, 'list="cs-rooms" maxlength="30"') + roomList(data()), true)}`,
    list: data().measures, item, make: {}, render,
    read: () => {
      const out = { title: val('cs-t'), w: num('cs-w'), h: num('cs-h'), d: num('cs-d'), room: val('cs-r') };
      if (!out.title) return 'Diga o que foi medido.';
      return out.w || out.h || out.d ? out : 'Informe pelo menos uma medida.';
    }
  });
}

function renderLetgo(d) {
  if (!d.letgo.length) return '';
  const list = [...d.letgo].sort((a, b) => !!a.done - !!b.done);
  const open = list.filter((x) => !x.done).length;
  return block('letgo', 'Desapego', open ? `${open} para sair` : 'tudo saiu', `
    ${stack(list.map((x) => row({
      edit: 'casa-letgo-edit', id: x.id, title: x.title, done: x.done, left: check('casa-letgo-toggle', x.id, x.done, `${x.title}: já saiu de casa`),
      sub: dots(x.dest, x.dest === 'Vender' && x.price ? money(x.price) : '', x.done ? 'já saiu' : '')
    })))}
    <div>${chip('casa-letgo-add', '+ Item')}</div>`);
}

function openLetgoForm(item, render) {
  openForm({
    title: item ? 'Editar desapego' : 'Novo desapego',
    body: `
      ${field('Item', input('cs-t', item?.title, 'maxlength="60" placeholder="Ex: Cadeira antiga"'))}
      <div class="din-2">
        ${field('Destino', select('cs-ds', DESTINY, item?.dest), true)}
        ${field('Preço (opcional)', input('cs-v', item?.price || '', 'type="number" step="0.01" min="0" inputmode="decimal"'), true)}
      </div>`,
    list: data().letgo, item, make: { done: false }, render,
    read: () => (val('cs-t') ? { title: val('cs-t'), dest: val('cs-ds'), price: num('cs-v') } : 'Informe o item.')
  });
}

function renderResidents(d) {
  if (!d.residents.length) return '';
  return block('people', 'Moradores', `você e mais ${d.residents.length}`, `
    ${quickAdd('casa-person-in', 'casa-person-add', 'Quem mais mora aqui?')}
    ${stack(d.residents.map((r) => {
      const n = d.chores.filter((t) => t.who === r.id).length;
      return row({ edit: 'casa-person-edit', id: r.id, title: r.name, sub: n ? plural(n, 'tarefa', 'tarefas') : '' });
    }))}
    <span class="tiny muted">Em cada tarefa, escolha quem faz ou "Revezar".</span>`);
}

const nameTaken = (name, item) => ['eu', 'revezar'].includes(norm(name)) || data().residents.some((r) => r !== item && norm(r.name) === norm(name));

function openPersonForm(item, render) {
  openForm({
    title: item ? 'Editar morador' : 'Quem mais mora aqui?',
    body: field('Nome', input('cs-t', item?.name, 'maxlength="30"'), true),
    list: data().residents, item, make: {}, render,
    read: () => (!val('cs-t') ? 'Informe o nome.' : nameTaken(val('cs-t'), item) ? 'Esse nome já está em uso.' : { name: val('cs-t') })
  });
}

/* ==================== MÓDULO ==================== */
function render() {
  const d = view();
  const today = todayISO();
  const extra = [
    ['casa-maint-add', 'Manutenção', renderMaint(d, today)], ['casa-warranty-add', 'Garantia', renderWarranties(today)],
    ['casa-bill-add', 'Conta de consumo', renderBills(d, today)], ['casa-contact-add', 'Contato', renderContacts(d)],
    ['casa-measure-add', 'Medida', renderMeasures(d)], ['casa-letgo-add', 'Desapego', renderLetgo(d)], ['casa-person-new', 'Morador', renderResidents(d)]
  ];
  return `
    <section class="panel casa">
      ${renderVidaHeader('casa', { pencil: false })}
      ${renderChores(d, today)}
      ${renderMarket(d, today)}
      ${extra.map(([, , html]) => html).join('')}
      ${moreAdd('casa-mais', extra.filter(([, , html]) => !html).map(([action, name]) => [action, name]))}
    </section>`;
}

function today(iso) {
  const d = view();
  const out = [];
  const { mine } = splitChores(d, iso);
  if (mine.length) {
    const n = mine.filter((r) => r.done).length;
    out.push({ id: 'limpeza', title: 'Limpeza de hoje', sub: `${n}/${mine.length}`, ico: 'sparkles', done: n === mine.length, part: n / mine.length, open: true });
  }
  const { left, got } = allShopping(d, iso);
  const total = left + got;
  if (d.marketDay === iso && total) {
    out.push({ id: 'compras', title: `Compras: ${left || total}`, sub: `${got}/${total}`, ico: 'bag', done: !left, part: got / total, open: true });
  }
  const maint = maintToday(d.maint, iso);
  if (maint.length === 1) out.push({ id: maint[0].id, title: maint[0].title, sub: 'Manutenção', done: maint[0].last === iso, open: false });
  else if (maint.length) {
    const n = maint.filter((m) => m.last === iso).length;
    out.push({ id: 'manutencao', title: 'Manutenção da casa', sub: `${n}/${maint.length}`, done: n === maint.length, part: n / maint.length, open: true });
  }
  return out;
}

function status() {
  const d = view();
  const iso = todayISO();
  const { mine } = splitChores(d, iso);
  const buy = allShopping(d, iso).left;
  const cares = caresToday(caresOf('casa'), iso);
  const total = mine.length + cares.length;
  const done = mine.filter((r) => r.done).length + cares.filter((c) => careState(c, iso).done).length;
  return {
    text: done < total ? `${done} de ${total} hoje` : buy ? `${buy} para comprar` : total ? 'Limpeza feita' : 'Limpeza e mercado',
    badge: d.maint.filter((m) => maintDue(m, iso) < iso).length + lateCares('casa')
  };
}

/** Marcar algo: som, vibração, salvar e desenhar de novo. */
function marked(on, rerender) {
  haptic('light');
  playSfx(on ? 'check' : 'uncheck');
  saveState();
  rerender();
}

/** Abre o formulário do item tocado. */
const editor = (key, open) => (el, rerender) => { const item = find(key, el); if (item) open(item, rerender); };

export const casaModule = {
  id: 'casa',
  label: 'Casa',
  ico: 'home',
  render,
  status,
  today,
  toggle: (id, iso) => { const m = data().maint.find((x) => x.id === id); if (m) toggleMaint(m, iso); },
  agenda: (iso, days) => casaAgenda(view(), iso, days),
  actions: {
    'casa-chore-add': (_, rerender) => openChoreForm(null, rerender),
    'casa-chore-edit': editor('chores', openChoreForm),
    'casa-chore-toggle': (el, rerender) => {
      const t = find('chores', el);
      if (!t) return;
      const iso = todayISO();
      const on = toggleChore(t, iso);
      if (on && quick.ids.length && data().chores.filter((x) => quick.ids.includes(x.id)).every((x) => x.last === iso)) {
        quick = { day: '', ids: [] };
        toast('Pronto, 10 minutos bem usados.', 'emerald');
      }
      marked(on, rerender);
    },
    'casa-care': (el, rerender) => toggleRadar(el.dataset.id, rerender),
    'casa-care-edit': (el, rerender) => { const c = (state.radar || []).find((x) => x.id === el.dataset.id); if (c) openRadarForm(c, rerender); },
    'casa-chore-model': (el, rerender) => {
      const model = CHORE_MODELS[Number(el.dataset.idx)];
      if (!model) return;
      const d = data();
      // O radar antigo (Cuidados) também pode ter tarefa de casa: não cria outra igual.
      const added = modelChores(model, [...d.chores.map((t) => t.title), ...(state.radar || []).map((r) => r.name)], todayISO()).map((t) => ({ id: uid('ch'), ...t }));
      if (!added.length) return toast('Você já tem todas as tarefas desse modelo.');
      d.chores.push(...added);
      marked(true, rerender);
      const ids = new Set(added.map((t) => t.id));
      toastUndo(plural(added.length, 'tarefa adicionada', 'tarefas adicionadas'), () => {
        const cur = data();
        cur.chores = cur.chores.filter((t) => !ids.has(t.id));
        saveState();
        rerender();
      });
    },
    'casa-quick': (_, rerender) => {
      const iso = todayISO();
      quick = { day: iso, ids: tenMinutes(splitChores(view(), iso)).map((r) => r.t.id) };
      playSfx('click');
      rerender();
    },
    'casa-quick-off': (_, rerender) => { quick = { day: '', ids: [] }; playSfx('click'); rerender(); },

    'casa-buy-add': (_, rerender) => addNames('casa-buy-in', 'acabou', rerender),
    'casa-have-add': (_, rerender) => addNames('casa-have-in', 'tem', rerender),
    'casa-buy-one': (el, rerender) => {
      const { name } = el.dataset;
      const res = addToPantry(data().pantry, [name], 'acabou', () => uid('ps'));
      marked(true, rerender);
      toastUndo(`${name} na lista`, () => { res.undo(); saveState(); rerender(); });
    },
    'casa-buy': (el, rerender) => {
      const p = find('pantry', el);
      if (!p) return;
      const iso = todayISO();
      const on = toggleBought(p, iso);
      // O mesmo item na lista da Dieta acompanha a marca.
      dietShopping(state, iso).filter((x) => foodName(x.name) === foodName(p.title)).forEach((x) => {
        if (x.id) state.diet.shoppingManual.find((m) => m.id === x.id).done = on;
        else if (on) state.diet.shoppingAutoDone[x.key] = iso;
        else delete state.diet.shoppingAutoDone[x.key];
      });
      marked(on, rerender);
    },
    'casa-level': (el, rerender) => { const p = find('pantry', el); if (p) { cycleLevel(p); marked(p.level === 'tem', rerender); } },
    'casa-item-edit': editor('pantry', openItemForm),
    'casa-market-day': (_, rerender) => {
      const d = data();
      d.marketDay = d.marketDay === todayISO() ? '' : todayISO();
      marked(!!d.marketDay, rerender);
    },
    'casa-list-move': (el, rerender) => {
      const { lists } = state.vida;
      const idx = lists.findIndex((l) => l.id === el.dataset.id);
      if (idx < 0) return;
      const [list] = lists.splice(idx, 1);
      const names = (done) => list.items.filter((i) => !!i.done === done).map((i) => i.text);
      const buy = addToPantry(data().pantry, names(false), 'acabou', () => uid('ps'));
      const have = addToPantry(data().pantry, names(true), 'tem', () => uid('ps'));
      marked(true, rerender);
      toastUndo(`"${list.name}" agora fica aqui`, () => {
        have.undo();
        buy.undo();
        state.vida.lists.splice(Math.min(idx, state.vida.lists.length), 0, list);
        saveState();
        rerender();
      });
    },
    'casa-list-keep': (el, rerender) => { data().keepLists.push(el.dataset.id); saveState(); rerender(); },

    'casa-maint-add': (_, rerender) => openMaintForm(null, rerender),
    'casa-maint-edit': editor('maint', openMaintForm),
    'casa-maint-toggle': (el, rerender) => { const m = find('maint', el); if (m) marked(toggleMaint(m, todayISO()), rerender); },

    'casa-warranty-add': (_, rerender) => openWarrantyForm(null, rerender),
    'casa-warranty-edit': (el, rerender) => { const w = warranties().find((x) => x.id === el.dataset.id); if (w) openWarrantyForm(w, rerender); },

    'casa-bill-add': (_, rerender) => openBillForm(null, rerender),
    'casa-bill-edit': editor('bills', openBillForm),

    'casa-contact-add': (_, rerender) => openContactForm(null, rerender),
    'casa-contact-edit': editor('contacts', openContactForm),

    'casa-measure-add': (_, rerender) => openMeasureForm(null, rerender),
    'casa-measure-edit': editor('measures', openMeasureForm),

    'casa-letgo-add': (_, rerender) => openLetgoForm(null, rerender),
    'casa-letgo-edit': editor('letgo', openLetgoForm),
    'casa-letgo-toggle': (el, rerender) => { const x = find('letgo', el); if (x) { x.done = !x.done; marked(x.done, rerender); } },

    'casa-person-new': (_, rerender) => openPersonForm(null, rerender),
    'casa-person-add': (_, rerender) => {
      const name = val('casa-person-in');
      if (!name) return byId('casa-person-in')?.focus();
      if (nameTaken(name)) return toast('Esse nome já está em uso.', 'amber');
      data().residents.push({ id: uid('mr'), name: name.slice(0, 30) });
      byId('casa-person-in').value = '';
      marked(true, rerender);
      byId('casa-person-in')?.focus();
    },
    'casa-person-edit': editor('residents', openPersonForm)
  }
};
