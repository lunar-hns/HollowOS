/** Vida › Viagens: a próxima em destaque, a lista por estado e uma página por viagem. Contrato em docs/MODULOS.md. */
import { state, saveState } from '../../state.js';
import { esc, fmtShortDate, money, plural, safeCopy, safeHref, toastUndo, todayISO, uid } from '../../utils.js';
import { closeModal, openModal } from '../../ui.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { addDays, countdownLabel, daysBetween, eventDate } from '../../services/lifeModel.js';
import { modData, modView } from '../../services/registry.js';
import {
  COST_CATS, PACK_CATS, PACK_MODELS, TRIP_STATES, expiringDocs, groupTrips, linesToItems, looksLikeLink, nextTrip,
  packCatOf, packGroups, packMissing, planDays, planShift, progress, tripBudget, tripCountdown, tripEnd,
  tripStage, tripsAgenda, tripsToday, wishPlaces
} from '../../services/models/viagens.js';
import { addBtn, adds, byId, empty, field, input, num, openForm, select, suggest, val } from '../formKit.js';
import { renderVidaHeader } from '../vidaShell.js';

const DEFAULTS = { trips: [], toMoney: true };
const view = () => modView('viagens', DEFAULTS);
const data = () => modData('viagens', DEFAULTS);
const entries = () => state.vida.money?.entries || [];
const openTrip = () => data().trips.find((t) => t.id === state.ui.openTripId) || null;
/** Lista de uma viagem, criada na primeira vez que é usada. */
const listOf = (t, key) => (Array.isArray(t[key]) ? t[key] : (t[key] = []));

/* ---------- peças de página usadas também por Relações ---------- */

/** Bloco que abre e fecha; `open` é só o estado inicial. `off`: ainda vazio, só aparece pelo botão de `adds`. */
export const block = (id, title, summary, body, open = false, off = false) => `
  <details class="vida-details vj-block ${off ? 'fk-off' : ''}" id="${esc(id)}" ${open ? 'open' : ''}>
    <summary><span class="small bold">${title}</span><span class="tiny muted vj-sum">${summary}</span></summary>
    <div class="col vj-body">${body}</div>
  </details>`;

/** Campo de uma linha que adiciona com Enter ou no botão. */
export const quickAdd = (action, kind, placeholder) => `
  <div class="row" style="gap:6px">
    <input class="input flex-1" id="qa-${kind}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off" enterkeyhint="done" data-enter-action="${action}" data-kind="${kind}">
    <button type="button" class="btn vj-add" data-action="${action}" data-kind="${kind}" aria-label="Adicionar">${icon('plus', 16)}</button>
  </div>`;

/** Lê e limpa o campo de quickAdd. */
export function takeQuick(kind) {
  const text = val(`qa-${kind}`);
  if (text) byId(`qa-${kind}`).value = '';
  return text;
}

/** Linha com caixa de marcar à esquerda; tocar no texto abre para editar. */
export const checkRow = ({ item, attrs, toggle, edit, meta = '', trailing = '' }) => `
  <div class="vj-row">
    <button type="button" class="vj-check" data-action="${toggle}" ${attrs} aria-pressed="${!!item.done}" aria-label="Marcar ${esc(item.title)}"><span class="chk ${item.done ? 'on' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span></button>
    <button type="button" class="vj-main" data-action="${edit}" ${attrs}>
      <span class="small ${item.done ? 'strike' : ''}">${esc(item.title)}</span>
      ${meta ? `<span class="tiny muted">${meta}</span>` : ''}
    </button>
    ${trailing}
  </div>`;

/** Troca de página dentro do módulo: grava onde está e volta ao topo. */
export function goTo(key, id, render) {
  state.ui[key] = id;
  playSfx('click');
  saveState({ notify: false });
  render();
  window.scrollTo({ top: 0 });
}

/* ---------- textos ---------- */
const weekday = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
const dayLabel = (iso) => `${weekday(iso)}, ${fmtShortDate(iso)}`;
const datesLabel = (t) => {
  if (!t.start) return 'Sem data';
  const total = daysBetween(t.start, tripEnd(t)) + 1;
  return total > 1 ? `${fmtShortDate(t.start)} a ${fmtShortDate(tripEnd(t))} · ${total} dias` : dayLabel(t.start);
};
const ratio = (list) => { const p = progress(list); return `${p.done}/${p.total}`; };

/** Endereço vira busca no mapa; link vira link. */
const placeHref = (text) => {
  if (!text) return '';
  return (looksLikeLink(text) && safeHref(text)) || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;
};
const placeLink = (text, name) => (text ? `<a class="btn btn-icon vj-ico" href="${esc(placeHref(text))}" target="_blank" rel="noopener noreferrer" aria-label="${looksLikeLink(text) ? 'Abrir o link' : 'Ver no mapa'}: ${esc(name)}">${icon(looksLikeLink(text) ? 'external' : 'mapPin', 16)}</a>` : '');

const planRow = (i, tripId = '') => checkRow({
  item: i, attrs: `data-kind="plan" data-id="${esc(i.id)}" ${tripId ? `data-trip="${esc(tripId)}"` : ''}`, toggle: 'viagens-check', edit: 'viagens-plan',
  meta: i.time ? esc(i.time) : '', trailing: placeLink(i.where, i.title)
});

/* ---------- lista ---------- */
function countdownHtml(t, today) {
  const c = tripCountdown(t, today);
  if (c.day) return `<b class="vj-num">Dia ${c.day}</b><span class="tiny muted">de ${c.total}</span>`;
  if (c.days === 1) return '<b class="vj-num">Amanhã</b>';
  return `<b class="vj-num">${c.days}</b><span class="tiny muted">dias</span>`;
}

function heroCard(t, today) {
  const todo = (t.todo || []).filter((i) => !i.done).length;
  const bits = [todo ? `Falta resolver ${todo}` : '', t.pack?.length ? `Mala ${ratio(t.pack)}` : ''].filter(Boolean);
  const now = (t.plan || []).filter((i) => i.date === today);
  return `
    <div class="vj-hero mb-3">
      <button type="button" class="vj-hero-main" data-action="viagens-open" data-id="${esc(t.id)}">
        <span class="vj-hero-text">
          <span class="vj-hero-title">${esc(t.title)}</span>
          <span class="tiny muted">${datesLabel(t)}</span>
          ${bits.length ? `<span class="tiny">${bits.join(' · ')}</span>` : ''}
        </span>
        <span class="vj-count">${countdownHtml(t, today)}</span>
      </button>
      ${now.length ? `<div class="vj-hero-day"><span class="label mb-0">Hoje</span>${planDays({ plan: now })[0].items.map((i) => planRow(i, t.id)).join('')}</div>` : ''}
    </div>`;
}

const tripRow = (t, today) => `
  <button type="button" class="diet-pick-row" data-action="viagens-open" data-id="${esc(t.id)}">
    <span class="flex-1">
      <span class="small bold trunc-1" style="display:block">${esc(t.title)}</span>
      <span class="tiny muted trunc-1" style="display:block">${[t.start ? datesLabel(t) : '', esc(t.place || '')].filter(Boolean).join(' · ') || 'Sem data'}</span>
    </span>
    ${t.start && t.start > today && t.status !== 'sonho' ? `<span class="tiny mono muted">${countdownLabel(daysBetween(today, t.start))}</span>` : ''}
    <span class="dim">${icon('chevronRight', 14)}</span>
  </button>`;

function renderList() {
  const today = todayISO();
  const { trips } = view();
  const hero = nextTrip(trips, today);
  const groups = groupTrips(trips.filter((t) => t !== hero), today);
  const order = ['marcada', 'planejando', 'sonho'].map((id) => groups.find((g) => g.id === id)).filter((g) => g.trips.length);
  const went = groups.find((g) => g.id === 'fui').trips;
  // Viagens que a pessoa já tinha anotado em Eventos: aparecem aqui, mas continuam morando lá.
  const events = (state.vida.events || []).filter((e) => [e.occasion, e.type].includes('Viagem') && e.status !== 'Feito' && (!e.date || eventDate(e, today) >= today));
  return `
    <section class="panel" id="vj-list">
      ${renderVidaHeader('viagens', { pencil: false, actions: addBtn('viagens-add', 'Viagem') })}
      ${hero ? heroCard(hero, today) : ''}
      ${order.map((g) => `
        <div class="col mb-3" style="gap:6px">
          <span class="label mb-0">${g.plural}</span>
          <div class="list-stack">${g.trips.map((t) => tripRow(t, today)).join('')}</div>
        </div>`).join('')}
      ${events.length ? `
        <div class="col mb-3" style="gap:6px">
          <span class="label mb-0">Em Eventos</span>
          <div class="list-stack">${events.map((e) => `
            <button type="button" class="diet-pick-row" data-action="ev-open" data-id="${esc(e.id)}">
              <span class="small flex-1 trunc-1">${esc(e.title)}</span>
              <span class="tiny muted">${e.date ? fmtShortDate(eventDate(e, today)) : 'Sem data'}</span>
            </button>`).join('')}</div>
        </div>` : ''}
      ${went.length ? block('vj-went', 'Já fui', plural(went.length, 'viagem', 'viagens'), `<div class="list-stack">${went.map((t) => tripRow(t, today)).join('')}</div>`) : ''}
      ${!trips.length && !events.length ? empty('Nenhuma viagem ainda', 'Pode ser só um lugar que você sonha conhecer.') : ''}
    </section>`;
}

/* ---------- página da viagem ---------- */
const TODO_IDEAS = ['Comprar passagem', 'Reservar hospedagem', 'Avisar no trabalho', 'Ver seguro', 'Conferir documentos'];

function todoBlock(t, today) {
  const list = t.todo || [];
  const docs = expiringDocs(t, state.vida.documents, today);
  const left = list.filter((i) => !i.done).length;
  const stage = tripStage(t, today);
  // Sugestões só no começo do planejamento: na véspera atrapalham.
  const early = !['fui', 'sonho'].includes(stage) && (!t.start || daysBetween(today, t.start) > 7);
  const dream = stage === 'sonho' && !list.length;
  const ideas = TODO_IDEAS.filter((x) => !list.some((i) => i.title === x));
  return block(`vj-todo-${t.id}`, 'Falta resolver', left ? plural(left, 'item', 'itens') : list.length ? 'Tudo certo' : '', `
    ${docs.map((d) => `<button type="button" class="vj-note" data-action="vida-sub" data-sub="documentos">${esc(d.name)} vence em ${fmtShortDate(d.expires)}, antes da volta</button>`).join('')}
    ${list.length ? `<div>${[...list].sort((a, b) => !!a.done - !!b.done).map((i) => checkRow({ item: i, attrs: `data-kind="todo" data-id="${esc(i.id)}"`, toggle: 'viagens-check', edit: 'viagens-todo' })).join('')}</div>` : ''}
    ${quickAdd('viagens-quick', 'todo', 'Ex: comprar passagem')}
    ${early && list.length < 4 && ideas.length ? `<div class="fk-sug" role="group" aria-label="Sugestões">${ideas.map((x) => `<button type="button" class="fk-chip" data-action="viagens-idea" data-title="${esc(x)}">+ ${x}</button>`).join('')}</div>` : ''}`,
  !dream && stage !== 'fui' && (left > 0 || !list.length || docs.length > 0), dream);
}

function planBlock(t, today, open) {
  const days = planDays(t);
  const count = (t.plan || []).filter((i) => i.date).length;
  // Com todos os dias na tela, cada um já tem o seu "+".
  const allDays = t.start && daysBetween(t.start, tripEnd(t)) + 1 <= 10;
  return block(`vj-plan-${t.id}`, 'Roteiro', count ? plural(count, 'plano', 'planos') : '', `
    ${days.map((d) => `
      <div class="vj-day ${d.date === today ? 'is-today' : ''}">
        <div class="vj-day-head">
          <span class="tiny bold">${d.date === today ? 'Hoje, ' : ''}${dayLabel(d.date)}</span>
          <button type="button" class="btn btn-icon vj-ico" data-action="viagens-plan" data-date="${d.date}" aria-label="Adicionar em ${dayLabel(d.date)}">${icon('plus', 15)}</button>
        </div>
        ${d.bookings.map((b) => `<button type="button" class="vj-booked" data-action="viagens-book" data-id="${esc(b.id)}">${icon('calendar', 13)}<span class="small flex-1">${esc(b.title)}</span><span class="tiny muted">${esc(b.time || '')}</span></button>`).join('')}
        ${d.items.map((i) => planRow(i)).join('')}
      </div>`).join('') || (t.start ? '' : '<p class="tiny muted">Coloque a data da viagem para montar os dias.</p>')}
    ${allDays ? '' : t.start ? `<button type="button" class="btn btn-sm" data-action="viagens-plan" data-date="${today > t.start && today <= tripEnd(t) ? today : t.start}">+ Plano</button>` : '<button type="button" class="btn btn-sm" data-action="viagens-edit">Definir as datas</button>'}`, open, !t.start && !days.length);
}

function packBlock(t, open) {
  const pack = t.pack || [];
  const p = progress(pack);
  return block(`vj-pack-${t.id}`, 'Mala', p.total ? `${p.done}/${p.total}` : '', `
    ${p.total ? `<div class="prog"><i style="width:${Math.round((p.done / p.total) * 100)}%"></i></div>` : ''}
    ${packGroups(pack).map((g) => `
      <div>
        <div class="label mb-0">${g.cat}</div>
        <div class="vj-pack">${g.items.map((i) => `
          <button type="button" class="vj-pack-item" data-action="viagens-check" data-kind="pack" data-id="${esc(i.id)}" aria-pressed="${!!i.done}">
            <span class="chk ${i.done ? 'on' : ''}" aria-hidden="true">${i.done ? '✓' : ''}</span><span class="small ${i.done ? 'strike' : ''}">${esc(i.title)}</span>
          </button>`).join('')}</div>
      </div>`).join('')}
    ${quickAdd('viagens-quick', 'pack', 'Adicionar à mala')}
    <div class="row-wrap">
      ${PACK_MODELS.map((m) => `<button type="button" class="btn btn-sm btn-ghost" data-action="viagens-pack-model" data-id="${m.id}">+ ${m.label}</button>`).join('')}
      ${p.total ? '<button type="button" class="btn btn-sm btn-ghost" data-action="viagens-pack-edit">Editar lista</button>' : ''}
    </div>`, open, !p.total);
}

function bookBlock(t) {
  const list = [...(t.bookings || [])].sort((a, b) => `${a.date || '9'}${a.time || ''}`.localeCompare(`${b.date || '9'}${b.time || ''}`));
  return block(`vj-book-${t.id}`, 'Reservas', list.length ? String(list.length) : '', `
    ${list.map((b) => `
      <div class="vj-row">
        <button type="button" class="vj-main" data-action="viagens-book" data-id="${esc(b.id)}">
          <span class="small bold">${esc(b.title)}</span>
          <span class="tiny muted">${b.date ? `${dayLabel(b.date)}${b.time ? ` às ${esc(b.time)}` : ''}` : 'Sem data'}</span>
          ${b.where && !looksLikeLink(b.where) ? `<span class="tiny muted">${esc(b.where)}</span>` : ''}
        </button>
        ${b.code ? `<button type="button" class="btn btn-sm btn-ghost vj-code" data-action="viagens-copy" data-code="${esc(b.code)}" aria-label="Copiar o código ${esc(b.code)}">${icon('copy', 13)}<span class="trunc-1">${esc(b.code)}</span></button>` : ''}
        ${placeLink(b.where, b.title)}
      </div>`).join('')}
    <button type="button" class="btn btn-sm" data-action="viagens-book">+ Reserva</button>`, false, !list.length);
}

function moneyBlock(t) {
  const b = tripBudget(t, entries());
  const summary = b.planned ? `${money(b.spent)} de ${money(b.planned)}` : b.spent ? money(b.spent) : '';
  return block(`vj-money-${t.id}`, 'Orçamento', summary, `
    ${b.rows.map((r) => `
      <div>
        <div class="between"><span class="tiny">${r.cat}</span><span class="tiny mono ${r.planned && r.spent > r.planned ? 'amber' : 'muted'}">${money(r.spent)}${r.planned ? ` de ${money(r.planned)}` : ''}</span></div>
        ${r.planned ? `<div class="prog ${r.spent > r.planned ? 'amber-bar' : ''}"><i style="width:${Math.min(100, Math.round((r.spent / r.planned) * 100))}%"></i></div>` : ''}
      </div>`).join('')}
    <div class="row-wrap">
      <button type="button" class="btn btn-sm" data-action="viagens-cost">+ Gasto</button>
      <button type="button" class="btn btn-sm btn-ghost" data-action="viagens-budget">${b.planned ? 'Mudar o previsto' : 'Definir o previsto'}</button>
    </div>
    ${b.costs.length ? `<div class="list-stack">${b.costs.map((c) => `
      <button type="button" class="vj-cost" data-action="viagens-cost" data-id="${esc(c.id)}">
        <span class="flex-1"><span class="small">${esc(c.label || c.tripCat)}</span><span class="tiny muted">${fmtShortDate(c.date)}${c.tripId ? ' · em Dinheiro' : ''}</span></span>
        <span class="small mono">${money(c.amount)}</span>
      </button>`).join('')}</div>` : ''}`, false, !b.planned && !b.spent);
}

function wishBlock(t) {
  const list = wishPlaces(t);
  return block(`vj-wish-${t.id}`, 'Lugares que quero ver', list.length ? ratio(list) : '', `
    ${list.length ? `<div>${list.map((i) => planRow(i)).join('')}</div>` : ''}
    ${quickAdd('viagens-quick', 'wish', 'Ex: museu, praia, café')}`, false, !list.length);
}

function renderTrip(t) {
  const today = todayISO();
  const stage = tripStage(t, today);
  const c = t.start ? tripCountdown(t, today) : null;
  const active = c && ['planejando', 'marcada'].includes(stage) && tripEnd(t) >= today;
  const travelling = !!(active && c.day);
  const near = active && !c.day;
  const budget = tripBudget(t, entries());
  const packNow = !!near && c.days <= 3;
  const plan = planBlock(t, today, travelling || (near && c.days <= 7));
  const todo = todoBlock(t, today);
  return `
    <section class="panel" id="vj-trip-${esc(t.id)}">
      <div class="between mb-3 vj-head">
        <button type="button" class="btn btn-icon" data-action="viagens-open" data-id="" aria-label="Voltar para as viagens">${icon('chevronLeft', 18)}</button>
        <div class="sec-title flex-1 vj-title">${esc(t.title)}</div>
        <button type="button" class="btn btn-icon" data-action="viagens-edit" aria-label="Editar viagem">${icon('edit', 15)}</button>
      </div>
      <div class="vj-hero mb-3">
        <div class="vj-hero-main">
          <span class="vj-hero-text">
            <span class="small bold">${datesLabel(t)}</span>
            ${t.place ? `<a class="tiny vj-place" href="${esc(placeHref(t.place))}" target="_blank" rel="noopener noreferrer">${icon('mapPin', 13)}<span>${esc(t.place)}</span></a>` : ''}
          </span>
          ${active ? `<span class="vj-count">${countdownHtml(t, today)}</span>` : ''}
        </div>
        <div class="vj-states" role="group" aria-label="Estado da viagem">
          ${TRIP_STATES.map((s) => `<button type="button" class="seg-btn ${stage === s.id ? 'active' : ''}" data-action="viagens-state" data-id="${s.id}" aria-pressed="${stage === s.id}">${s.label}</button>`).join('')}
        </div>
        ${t.notes ? `<p class="small muted vj-notes">${esc(t.notes)}</p>` : ''}
      </div>
      ${travelling ? plan + todo : todo + plan}
      ${packBlock(t, packNow)}
      ${bookBlock(t)}
      ${moneyBlock(t)}
      ${wishBlock(t)}
      ${adds([
    ...(t.start ? [] : [{ label: 'Datas', action: 'viagens-edit' }]),
    ...(stage === 'sonho' && !t.todo?.length ? [{ label: 'O que resolver', open: `vj-todo-${t.id}` }] : []),
    ...(t.pack?.length || packNow ? [] : [{ label: 'Mala', open: `vj-pack-${t.id}` }]),
    ...(t.bookings?.length ? [] : [{ label: 'Reserva', action: 'viagens-book' }]),
    ...(budget.planned || budget.spent ? [] : [{ label: 'Gastos', open: `vj-money-${t.id}` }]),
    ...(wishPlaces(t).length ? [] : [{ label: 'Lugares para ver', open: `vj-wish-${t.id}` }])
  ])}
    </section>`;
}

/* ---------- formulários ---------- */
function openTripForm(item, render) {
  const { trips } = data();
  const before = item && { start: item.start, end: item.end };
  openForm({
    title: item ? 'Editar viagem' : 'Nova viagem',
    body: `
      ${field('Nome', input('vj-t', item?.title, 'placeholder="Ex: Lisboa com a Ana"'))}
      <div class="vj-two">
        ${field('Ida (opcional)', input('vj-s', item?.start, 'type="date"'))}
        ${field('Volta (opcional)', input('vj-e', item?.end, 'type="date"'))}
      </div>
      ${field('Lugar (opcional)', input('vj-p', item?.place, 'placeholder="Cidade, país"'))}
      ${field('Anotações (opcional)', `<textarea class="textarea" id="vj-n">${esc(item?.notes || '')}</textarea>`, true)}`,
    list: trips, item, make: {},
    read: () => {
      const start = val('vj-s') || val('vj-e');
      const end = val('vj-e') || start;
      if (!val('vj-t')) return 'Dê um nome para a viagem.';
      if (end < start) return 'A volta precisa ser depois da ida.';
      // Com data, deixa de ser só sonho; uma data que já passou é viagem feita.
      const status = !start ? item?.status || 'sonho' : !item && end < todayISO() ? 'fui' : !item || item.status === 'sonho' ? 'planejando' : item.status;
      const shift = before ? planShift(before, { start, end }) : 0;
      if (shift) (item.plan || []).forEach((i) => { if (i.date) i.date = addDays(i.date, shift); });
      return { title: val('vj-t'), start, end, place: val('vj-p'), notes: val('vj-n'), status };
    },
    render: () => { if (item) render(); else goTo('openTripId', trips[0].id, render); }
  });
}

const whereField = (value) => field('Endereço ou link (opcional)', input('vj-w', value), true);

function openPlanForm(t, item, date, render) {
  openForm({
    title: item ? 'Editar plano' : 'Novo plano',
    body: `
      ${field('O quê', input('vj-t', item?.title))}
      <div class="vj-two">
        ${field('Dia (opcional)', input('vj-d', item ? item.date : date, 'type="date"'))}
        ${field('Hora (opcional)', input('vj-h', item?.time, 'type="time"'))}
      </div>
      ${whereField(item?.where)}`,
    list: listOf(t, 'plan'), item, make: { done: false }, render,
    read: () => (val('vj-t') ? { title: val('vj-t'), date: val('vj-d'), time: val('vj-h'), where: val('vj-w') } : 'Escreva o que é.')
  });
}

function openTodoForm(t, item, render) {
  openForm({
    title: 'Editar item', body: field('O que falta', input('vj-t', item.title), true),
    list: t.todo, item, render,
    read: () => (val('vj-t') ? { title: val('vj-t') } : 'Escreva o que é.')
  });
}

function openBookForm(t, item, render) {
  openForm({
    title: item ? 'Editar reserva' : 'Nova reserva',
    body: `
      ${field('O quê', input('vj-t', item?.title, 'placeholder="Escolha ou escreva"') + (item ? '' : suggest('vj-t', ['Voo de ida', 'Voo de volta', 'Hospedagem', 'Ônibus', 'Carro', 'Passeio'])))}
      <div class="vj-two">
        ${field('Dia (opcional)', input('vj-d', item ? item.date : t.start, 'type="date"'))}
        ${field('Hora (opcional)', input('vj-h', item?.time, 'type="time"'))}
      </div>
      ${field('Código da reserva (opcional)', input('vj-c', item?.code, 'autocapitalize="characters" autocomplete="off"'))}
      ${whereField(item?.where)}`,
    list: listOf(t, 'bookings'), item, make: {}, render,
    read: () => (val('vj-t') ? { title: val('vj-t'), date: val('vj-d'), time: val('vj-h'), code: val('vj-c'), where: val('vj-w') } : 'Escreva o que foi reservado.')
  });
}

function openBudgetForm(t, render) {
  openModal('Quanto você prevê gastar', `<div class="vj-two">${Object.keys(COST_CATS).map((c, i) => field(`${c} (R$)`, input(`vj-b${i}`, t.budget?.[c] || '', 'type="number" min="0" step="any" inputmode="decimal"'))).join('')}</div>`,
    '<button type="button" class="btn btn-primary" id="vj-bsave">Salvar</button>');
  byId('vj-bsave').onclick = () => {
    t.budget = Object.fromEntries(Object.keys(COST_CATS).map((c, i) => [c, num(`vj-b${i}`)]).filter(([, n]) => n));
    saveState();
    closeModal();
    render();
  };
}

/** Carteira de Dinheiro, no mesmo formato que a tela de lá usa. */
function moneyEntries() {
  const m = state.vida.money;
  if (!m || typeof m !== 'object') state.vida.money = { budget: 0, entries: [] };
  else if (!Array.isArray(m.entries)) m.entries = [];
  return state.vida.money.entries;
}

function openCostForm(t, item, render) {
  const mod = data();
  const homeOf = (c) => (c.tripId ? moneyEntries() : listOf(t, 'costs'));
  openForm({
    title: item ? 'Editar gasto' : 'Novo gasto',
    body: `
      <div class="vj-two">
        ${field('Valor (R$)', input('vj-a', item?.amount || '', 'type="number" step="0.01" min="0" inputmode="decimal" placeholder="0,00"'))}
        ${field('Dia', input('vj-d', item?.date || todayISO(), 'type="date"'))}
      </div>
      ${field('Categoria', select('vj-c', Object.keys(COST_CATS), item?.tripCat))}
      ${field('Descrição (opcional)', input('vj-l', item?.label))}
      <label class="row vj-tick"><input type="checkbox" id="vj-m" ${(item ? item.tripId : mod.toMoney) ? 'checked' : ''}><span class="small">Contar também nos gastos do mês, em Dinheiro</span></label>`,
    list: item ? homeOf(item) : { unshift: (c) => homeOf(c).unshift(c) }, item, make: {}, render,
    read: () => {
      if (!num('vj-a')) return 'Informe o valor.';
      const tripCat = val('vj-c');
      const inMoney = byId('vj-m').checked;
      const out = { amount: num('vj-a'), date: val('vj-d') || todayISO(), tripCat, label: val('vj-l') || tripCat };
      if (!item) mod.toMoney = inMoney;
      if (inMoney) Object.assign(out, { type: 'saida', tripId: t.id, category: item?.category && item.tripCat === tripCat ? item.category : COST_CATS[tripCat] });
      // O gasto mora em um lugar só: marcar ou desmarcar muda ele de casa.
      if (item && inMoney !== !!item.tripId) {
        const from = homeOf(item);
        from.splice(from.indexOf(item), 1);
        ['type', 'tripId', 'category'].forEach((k) => { delete item[k]; });
        homeOf(out).unshift(item);
      }
      return out;
    }
  });
}

function openPackForm(t, render) {
  const pack = listOf(t, 'pack');
  const groups = packGroups(pack);
  const lines = (cat) => (groups.find((g) => g.cat === cat)?.items || []).map((i) => i.title).join('\n');
  openModal('Editar mala', `<p class="tiny muted mb-3">Um item por linha.</p>${PACK_CATS.map((cat, i) => field(cat, `<textarea class="textarea" id="vj-k${i}">${esc(lines(cat))}</textarea>`, i === PACK_CATS.length - 1)).join('')}`,
    '<button type="button" class="btn btn-primary" id="vj-ksave">Salvar</button>');
  byId('vj-ksave').onclick = () => {
    t.pack = PACK_CATS.flatMap((cat, i) => linesToItems(val(`vj-k${i}`), pack, (title) => ({ id: uid('mala'), title, done: false })).map((it) => ({ ...it, cat })));
    saveState();
    closeModal();
    render();
    toastUndo('Mala atualizada', () => { t.pack = pack; saveState(); render(); });
  };
}

/* ---------- módulo ---------- */
const withTrip = (fn) => (el, render) => { const t = openTrip(); if (t) fn(t, el, render); };
const inTrip = (t, key, el) => (t[key] || []).find((i) => i.id === el.dataset.id) || null;

export const viagensModule = {
  id: 'viagens',
  label: 'Viagens',
  ico: 'plane',
  render: () => {
    const trip = view().trips.find((t) => t.id === state.ui.openTripId);
    return trip ? renderTrip(trip) : renderList();
  },
  status: () => {
    const today = todayISO();
    const { trips } = view();
    const next = nextTrip(trips, today);
    if (next) return { text: tripCountdown(next, today).day ? `Viajando: ${next.title}` : `${next.title} ${countdownLabel(daysBetween(today, next.start))}` };
    return { text: trips.length ? plural(trips.length, 'viagem', 'viagens') : 'Planejar viagem' };
  },
  today: (iso) => tripsToday(view().trips, iso),
  agenda: (iso, days) => tripsAgenda(view().trips, iso, days),
  actions: {
    'viagens-add': (_, render) => openTripForm(null, render),
    'viagens-open': (el, render) => goTo('openTripId', el.dataset.id || '', render),
    'viagens-edit': withTrip((t, el, render) => openTripForm(t, render)),
    'viagens-state': withTrip((t, el, render) => {
      t.status = el.dataset.id;
      haptic('light');
      playSfx('click');
      saveState();
      render();
    }),
    'viagens-quick': withTrip((t, el, render) => {
      const { kind } = el.dataset;
      const title = takeQuick(kind);
      if (!title) return byId(`qa-${kind}`)?.focus();
      const item = { id: uid('vj'), title, done: false };
      if (kind === 'todo') listOf(t, 'todo').push(item);
      else if (kind === 'pack') listOf(t, 'pack').push({ ...item, cat: packCatOf(title) });
      else listOf(t, 'plan').push({ ...item, date: '', time: '', where: '' });
      playSfx('pop');
      saveState();
      render();
      byId(`qa-${kind}`)?.focus({ preventScroll: true });
    }),
    'viagens-idea': withTrip((t, el, render) => {
      const item = { id: uid('vj'), title: el.dataset.title, done: false };
      listOf(t, 'todo').push(item);
      haptic('light');
      playSfx('pop');
      saveState();
      render();
      toastUndo(`"${item.title}" na lista`, () => { t.todo = t.todo.filter((i) => i.id !== item.id); saveState(); render(); });
    }),
    // Também usado no destaque da lista, onde a viagem vem em data-trip.
    'viagens-check': (el, render) => {
      const t = data().trips.find((x) => x.id === (el.dataset.trip || state.ui.openTripId));
      const item = t && inTrip(t, el.dataset.kind, el);
      if (!item) return;
      item.done = !item.done;
      haptic('light');
      playSfx(item.done ? 'check' : 'uncheck');
      saveState();
      render();
    },
    'viagens-todo': withTrip((t, el, render) => { const i = inTrip(t, 'todo', el); if (i) openTodoForm(t, i, render); }),
    'viagens-plan': (el, render) => {
      const t = data().trips.find((x) => x.id === (el.dataset.trip || state.ui.openTripId));
      if (t) openPlanForm(t, inTrip(t, 'plan', el), el.dataset.date || '', render);
    },
    'viagens-book': withTrip((t, el, render) => openBookForm(t, inTrip(t, 'bookings', el), render)),
    'viagens-copy': (el) => safeCopy(el.dataset.code, 'Código copiado'),
    'viagens-budget': withTrip((t, el, render) => openBudgetForm(t, render)),
    'viagens-cost': withTrip((t, el, render) => openCostForm(t, [...(t.costs || []), ...entries()].find((c) => c.id === el.dataset.id) || null, render)),
    'viagens-pack-edit': withTrip((t, el, render) => openPackForm(t, render)),
    'viagens-pack-model': withTrip((t, el, render) => {
      const before = listOf(t, 'pack');
      const add = packMissing(before, el.dataset.id).map((i) => ({ id: uid('mala'), ...i, done: false }));
      t.pack = [...before, ...add];
      playSfx('pop');
      saveState();
      render();
      toastUndo(add.length ? `${plural(add.length, 'item', 'itens')} na mala` : 'Já está tudo na mala', () => { t.pack = before; saveState(); render(); });
    })
  }
};
