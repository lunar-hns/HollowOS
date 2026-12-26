/**
 * Vida › Autocuidado: rotina da manhã e da noite, cabelo, cuidados com intervalo e produtos.
 * Os cuidados antigos de state.radar (categoria Beleza) aparecem nas mesmas listas, lidos de lá:
 * na tela inicial eles já entram pelo caminho antigo, por isso ficam fora de today().
 */
import { state, saveState } from '../../state.js';
import { DAYS_PT, esc, fmtShortDate, plural, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { modData, modView } from '../../services/registry.js';
import { reflectSyncToTasks } from '../../services/sync.js';
import { addDays, countdownLabel, daysBetween } from '../../services/lifeModel.js';
import {
  HAIR, TURN_MODELS, activeOn, careGap, careState, caresToday, currentTurn, lastDone, moveStep, nextCare,
  productExpires, skinSummary, sortCares, toggleCare, turnProgress, withLast
} from '../../services/models/autocuidado.js';
import { field, input, num, openForm, select, val } from '../formKit.js';
import { renderVidaHeader } from '../vidaShell.js';

const ID = 'autocuidado';
const DEFAULTS = { steps: [], log: {}, skin: {}, cares: [], products: [] };
const view = () => modView(ID, DEFAULTS);
const data = () => modData(ID, DEFAULTS);

const TURNS = { manha: { label: 'Manhã', of: 'da manhã', ico: 'sun' }, noite: { label: 'Noite', of: 'da noite', ico: 'moon' } };
const SKIN = ['Bem', 'Seca', 'Oleosa', 'Irritada'];
const IDEAS = [['Unhas', 10], ['Barba', 3], ['Sobrancelha', 20], ['Depilação', 25], ['Corte de cabelo', 40]];
const WASH = HAIR[0];

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const isHair = (c) => c.kind === 'cabelo' || (!c.kind && /cabelo/.test(norm(c.name)) && !/cort/.test(norm(c.name)));
const isWash = (c) => /lavar.*cabelo/.test(norm(c.name));
const radarOf = (category) => (state.radar || []).filter((r) => r.category === category);
const allCares = () => [...view().cares, ...radarOf('Beleza')];

/* ---------- peças usadas também pelo Pet ---------- */
/** Botão de marcar com área de toque de 44 px. */
export const checkBtn = (attrs, on, label, text = '') => `<button type="button" class="ac-check" ${attrs} aria-pressed="${on}" aria-label="${esc(label)}"><span class="chk ${on ? 'on' : ''}">${on ? '✓' : text}</span></button>`;

export const daysField = (days, label = 'Dias (nenhum marcado = todo dia)') => `<div class="field"><span class="label">${label}</span>
  <div class="habit-days">${DAYS_PT.map((x) => `<label><input type="checkbox" value="${x}" ${days?.includes(x) ? 'checked' : ''}><span>${x}</span></label>`).join('')}</div></div>`;

export const readDays = () => {
  const days = [...document.querySelectorAll('#modal-body .habit-days input:checked')].map((x) => x.value);
  return days.length === 7 ? [] : days;
};

/** Itens novos entram no fim da lista (o openForm insere no começo). */
export const appendTo = (list, after) => ({ unshift: (x) => { list.push(x); after?.(x); } });

export function renderCareRow(c, today, prefix, name = c.name) {
  const s = careState(c, today);
  const last = lastDone(c);
  const every = Number(c.every ?? c.intervalDays) || 1;
  const how = c.days?.length ? c.days.join(', ') : every === 1 ? 'todo dia' : `a cada ${every} dias`;
  return `
    <div class="card ac-row">
      <button type="button" class="habit-row-main" data-action="${prefix}-care-edit" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">
        <span style="min-width:0"><span class="small bold ac-name">${esc(name)}</span><span class="tiny muted">${esc(how)}${last ? ` · última ${fmtShortDate(last)}` : ''}</span></span>
      </button>
      <span class="tiny mono ac-when ${s.due ? 'primary' : 'muted'}">${s.done ? 'feito' : s.due ? 'hoje' : countdownLabel(s.left)}</span>
      ${checkBtn(`data-action="${prefix}-care" data-id="${esc(c.id)}"`, s.done, `${c.name} feito hoje`)}
    </div>`;
}

/** Marca um cuidado próprio ou do radar antigo (neste caso, a tarefa vinculada na rotina acompanha). */
function markCare(care, today) {
  const on = toggleCare(care, today);
  if ((state.radar || []).includes(care)) reflectSyncToTasks('radar', care.id, on);
  return on;
}

export function toggleRadar(id, render) {
  const care = (state.radar || []).find((r) => r.id === id);
  if (care) feedback(markCare(care, todayISO()), render);
}

export function feedback(on, render) {
  haptic(on ? 'success' : 'light');
  playSfx(on ? 'check' : 'uncheck');
  saveState();
  render();
}

export function openRadarForm(item, render) {
  openForm({
    title: 'Editar cuidado',
    body: `
      ${field('Nome', input('ac-n', item.name, 'maxlength="60"'))}
      ${field('A cada quantos dias', input('ac-e', item.intervalDays, 'type="number" min="1" inputmode="numeric"'))}
      ${field('Última vez (opcional)', input('ac-l', lastDone(item), `type="date" max="${todayISO()}"`), true)}`,
    list: state.radar, item, render,
    read: () => (val('ac-n') ? { name: val('ac-n'), intervalDays: Math.max(1, Math.round(num('ac-e'))), history: withLast(item.history, val('ac-l')) } : 'Dê um nome.')
  });
}

/* ---------- página ---------- */
function renderTurn(d, turn, today, open) {
  const t = TURNS[turn];
  const steps = d.steps.filter((s) => s.turn === turn);
  const p = turnProgress(d.steps, d.log, turn, today);
  const marked = d.log[today] || [];
  const sum = !steps.length ? '' : p.total ? `${p.done}/${p.total}` : 'folga hoje';
  return `
    <details class="vida-details card ac-turn" id="ac-turn-${turn}" ${open ? 'open' : ''}>
      <summary><span class="row small bold"><span class="hub-tile-ico">${icon(t.ico, 15)}</span>${t.label}</span><span class="tiny mono muted ac-sum">${sum}</span></summary>
      ${steps.map((s) => {
        const on = marked.includes(s.id);
        return `
          <div class="ac-step">
            <button type="button" class="habit-row-main" data-action="autocuidado-step-edit" data-id="${esc(s.id)}" aria-label="Editar ${esc(s.name)}">
              <span style="min-width:0"><span class="small ac-name ${on ? 'muted' : ''}">${esc(s.name)}</span>${s.days?.length ? `<span class="tiny muted">${esc(s.days.join(', '))}</span>` : ''}</span>
            </button>
            ${activeOn(s, today) ? checkBtn(`data-action="autocuidado-step" data-id="${esc(s.id)}"`, on, `${s.name} feito`) : '<span class="tiny dim">folga</span>'}
          </div>`;
      }).join('')}
      <div class="row-wrap mt-2">
        ${steps.length ? '' : `<button type="button" class="btn btn-sm btn-primary" data-action="autocuidado-model" data-turn="${turn}">Usar 3 passos prontos</button>`}
        <button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-step-add" data-turn="${turn}">+ Passo</button>
        ${p.total > 1 && p.done < p.total ? `<button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-all" data-turn="${turn}">Fiz tudo</button>` : ''}
      </div>
    </details>`;
}

function renderSkin(d, today) {
  const sum = skinSummary(d.skin, today);
  const days = sum.reduce((n, [, x]) => n + x, 0);
  return `
    <div class="mb-3">
      <div class="label">Como está a pele hoje?</div>
      <div class="ac-skin" role="group" aria-label="Pele hoje">
        ${SKIN.map((x) => `<button type="button" class="btn ${d.skin[today] === x ? 'btn-cyan' : ''}" data-action="autocuidado-skin" data-v="${x}" aria-pressed="${d.skin[today] === x}">${x}</button>`).join('')}
      </div>
      ${days >= 3 ? `<div class="tiny muted mt-2">Últimos 30 dias: ${sum.map(([k, n]) => `${esc(k.toLowerCase())} ${n}`).join(' · ')}</div>` : ''}
    </div>`;
}

function renderProducts(d, today) {
  const list = d.products.map((p) => ({ p, exp: productExpires(p) })).sort((a, b) => (a.exp || '9').localeCompare(b.exp || '9'));
  const soon = list.filter((x) => x.exp && daysBetween(today, x.exp) <= 30).length;
  const low = list.filter((x) => x.p.low).length;
  const sum = [soon ? `${soon} para trocar` : '', low ? `${low} acabando` : ''].filter(Boolean).join(' · ') || (list.length || '');
  return `
    <details class="vida-details mt-3" id="ac-products">
      <summary><span class="label mb-0">Produtos</span><span class="tiny muted ac-sum">${sum}</span></summary>
      <div class="list-stack mt-2 mb-2">
        ${list.map(({ p, exp }) => {
          const left = exp ? daysBetween(today, exp) : null;
          return `
            <div class="card ac-row">
              <button type="button" class="habit-row-main" data-action="autocuidado-prod-edit" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">
                <span style="min-width:0"><span class="small bold ac-name">${esc(p.name)}</span><span class="tiny ${left != null && left <= 30 ? 'amber' : 'muted'}">${exp ? `${left < 0 ? 'venceu' : 'vence'} ${fmtShortDate(exp)}/${exp.slice(2, 4)}` : 'sem validade'}</span></span>
              </button>
              <button type="button" class="btn btn-sm ${p.low ? 'btn-cyan' : 'btn-ghost'}" data-action="autocuidado-low" data-id="${esc(p.id)}" aria-pressed="${!!p.low}" aria-label="${esc(p.name)} acabando">Acabando</button>
            </div>`;
        }).join('')}
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-prod-add">+ Produto</button>
    </details>`;
}

function render() {
  const today = todayISO();
  const d = view();
  const now = currentTurn(new Date().getHours());
  const cares = sortCares(allCares(), today);
  const hair = cares.filter(isHair);
  const other = cares.filter((c) => !isHair(c));
  const hasOwnHair = d.cares.some((c) => c.kind === 'cabelo');
  return `
    <section class="panel">
      ${renderVidaHeader(ID, { pencil: false })}
      <div class="col mb-3">
        ${renderTurn(d, now, today, true)}
        ${renderTurn(d, now === 'manha' ? 'noite' : 'manha', today, false)}
      </div>
      ${d.steps.length ? renderSkin(d, today) : ''}

      <div class="between mb-2"><div class="label mb-0">Cabelo</div><button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-hair-add">+ Cabelo</button></div>
      <div class="list-stack">${hair.map((c) => renderCareRow(c, today, ID, c.name.replace(/ o cabelo$/, ''))).join('')}</div>
      ${hasOwnHair ? '' : '<button type="button" class="btn btn-sm btn-ghost mt-2" data-action="autocuidado-hair-model">Montar cronograma pronto</button>'}

      <div class="between mb-2 mt-3"><div class="label mb-0">Outros cuidados</div><button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-care-add">+ Cuidado</button></div>
      <div class="list-stack">${other.map((c) => renderCareRow(c, today, ID)).join('') || '<p class="tiny muted">Unhas, barba, corte: o que volta de tempos em tempos.</p>'}</div>
      ${renderProducts(d, today)}
    </section>`;
}

/* ---------- formulários ---------- */
function openStepForm(item, turn, render) {
  const d = data();
  const count = item ? d.steps.filter((s) => s.turn === item.turn).length : 0;
  const pos = item ? d.steps.filter((s) => s.turn === item.turn).indexOf(item) + 1 : 0;
  openForm({
    title: item ? 'Editar passo' : `Passo ${TURNS[turn].of}`,
    body: `
      ${field('Passo', input('ac-n', item?.name, 'maxlength="60" placeholder="Ex: Protetor solar"'))}
      ${item ? field('Quando', select('ac-t', ['Manhã', 'Noite'], TURNS[item.turn].label)) : ''}
      ${count > 1 ? field('Ordem', select('ac-p', Array.from({ length: count }, (_, i) => `${i + 1}º`), `${pos}º`)) : ''}
      ${daysField(item?.days)}`,
    list: item ? d.steps : appendTo(d.steps), item, make: { turn }, render,
    read: () => {
      if (!val('ac-n')) return 'Escreva o passo.';
      if (item) {
        const to = val('ac-t') === 'Noite' ? 'noite' : 'manha';
        const changed = to !== item.turn;
        item.turn = to;
        if (changed || count > 1) moveStep(d.steps, item, changed ? 99 : parseInt(val('ac-p'), 10) || pos);
      }
      return { name: val('ac-n'), days: readDays() };
    }
  });
}

function openCareForm(item, kind, render) {
  const d = data();
  const hair = kind === 'cabelo';
  openForm({
    title: item ? 'Editar cuidado' : hair ? 'Cuidado do cabelo' : 'Novo cuidado',
    body: `
      ${hair ? field('Cuidado', select('ac-n', HAIR, item?.name)) : field('Cuidado', input('ac-n', item?.name, 'maxlength="60" placeholder="Ex: Cortar as unhas"'))}
      ${item || hair ? '' : `<div class="row-wrap mb-3">${IDEAS.map(([n, e]) => `<button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-idea" data-n="${n}" data-e="${e}">${n}</button>`).join('')}</div>`}
      ${field('A cada quantos dias', input('ac-e', item?.every || 7, 'type="number" min="1" inputmode="numeric"'))}
      ${daysField(item?.days, 'Ou em dias da semana (opcional)')}
      ${field('Última vez (opcional)', input('ac-l', item ? lastDone(item) : '', `type="date" max="${todayISO()}"`), true)}`,
    list: item ? d.cares : appendTo(d.cares), item, make: { kind }, render,
    read: () => {
      const name = val('ac-n');
      if (!name) return 'Dê um nome para o cuidado.';
      const twin = allCares().some((c) => c.id !== item?.id && (norm(c.name) === norm(name) || (name === WASH && isWash(c))));
      if (twin) return 'Esse cuidado já está na lista.';
      return { name, every: Math.max(1, Math.round(num('ac-e'))), days: [...document.querySelectorAll('#modal-body .habit-days input:checked')].map((x) => x.value), history: withLast(item?.history, val('ac-l')) };
    }
  });
}

function openProductForm(item, render) {
  const d = data();
  openForm({
    title: item ? 'Editar produto' : 'Novo produto',
    body: `
      ${field('Produto', input('ac-n', item?.name, 'maxlength="80" placeholder="Ex: Protetor solar"'))}
      ${field('Aberto em (opcional)', input('ac-o', item ? item.opened : todayISO(), 'type="date"'))}
      ${field('Dura quantos meses depois de aberto (opcional)', input('ac-m', item?.months || '', 'type="number" min="0" inputmode="numeric" placeholder="Ex: 12"'))}
      ${field('Validade da embalagem (opcional)', input('ac-x', item?.expires, 'type="date"'), true)}`,
    list: d.products, item, make: { low: false }, render,
    read: () => (val('ac-n') ? { name: val('ac-n'), opened: val('ac-o'), months: Math.round(num('ac-m')), expires: val('ac-x') } : 'Informe o nome do produto.')
  });
}

/* ---------- ações ---------- */
function setMarks(iso, change) {
  const d = data();
  const set = new Set(d.log[iso] || []);
  change(set, d);
  d.log[iso] = [...set];
}

function toggleStep(id, iso) {
  let on = false;
  setMarks(iso, (set) => { on = !set.has(id); if (on) set.add(id); else set.delete(id); });
  return on;
}

function addSteps(turn, render) {
  const d = data();
  const made = TURN_MODELS[turn].map((name) => ({ id: uid('ac'), turn, name, days: [] }));
  d.steps.push(...made);
  feedback(true, render);
  toastUndo('3 passos criados. Toque em um para mudar.', () => { d.steps = d.steps.filter((s) => !made.includes(s)); saveState(); render(); });
}

function addHairPlan(render) {
  const d = data();
  const today = todayISO();
  const plan = [[2, 0], [7, 2], [14, 9], [30, 16]];
  const made = HAIR.map((name, i) => ({ id: uid('ac'), kind: 'cabelo', name, every: plan[i][0], days: [], history: [], start: addDays(today, plan[i][1]) }))
    .filter((c) => c.name !== WASH || !allCares().some(isWash));
  d.cares.push(...made);
  feedback(true, render);
  toastUndo('Cronograma criado', () => { d.cares = d.cares.filter((c) => !made.includes(c)); saveState(); render(); });
}

const ownCare = (id) => data().cares.find((c) => c.id === id);

export const autocuidadoModule = {
  id: ID,
  label: 'Autocuidado',
  ico: 'sparkles',
  render,
  status: () => {
    const today = todayISO();
    const d = view();
    const turn = currentTurn(new Date().getHours());
    const p = turnProgress(d.steps, d.log, turn, today);
    if (p.total && p.done < p.total) return { text: `${TURNS[turn].label} ${p.done}/${p.total}` };
    const due = allCares().filter((c) => careState(c, today).due).length;
    if (due) return { text: plural(due, 'cuidado hoje', 'cuidados hoje') };
    return { text: d.steps.length ? 'Em dia' : 'Montar rotina' };
  },
  today: (iso) => {
    const d = view();
    const out = Object.keys(TURNS).flatMap((turn) => {
      const p = turnProgress(d.steps, d.log, turn, iso);
      if (!p.total) return [];
      const when = turn === 'noite' ? 'à noite' : '';
      return [{ id: turn, ico: TURNS[turn].ico, title: `Cuidado ${TURNS[turn].of}`, sub: [`${p.done}/${p.total}`, when].filter(Boolean).join(' · '), done: p.done === p.total, part: p.done / p.total, open: p.total > 1 }];
    });
    const cares = caresToday(d.cares, iso);
    const n = cares.filter((c) => lastDone(c) === iso).length;
    if (cares.length) out.push({ id: 'cuidados', title: cares.length === 1 ? cares[0].name : 'Cabelo e cuidados', sub: cares.length === 1 ? '' : `${n}/${cares.length}`, done: n === cares.length, part: n / cares.length, open: cares.length > 1 });
    return out;
  },
  /** Só itens de um passo marcam na hora; os agrupados abrem a página. */
  toggle: (id, iso) => {
    const d = data();
    if (id === 'cuidados') { const [c] = caresToday(d.cares, iso); if (c) markCare(c, iso); return; }
    const [step] = turnProgress(d.steps, d.log, id, iso).list;
    if (step) toggleStep(step.id, iso);
  },
  /** Cuidados quase diários ficam só no dia; na agenda entram os espaçados (7 dias ou mais). */
  agenda: (iso) => [
    ...allCares().filter((c) => careGap(c) >= 7).map((c) => ({ id: c.id, date: nextCare(c, iso), title: c.name })).filter((x) => x.date > iso),
    ...view().products.map((p) => ({ id: p.id, date: productExpires(p), title: `${p.name} vence` })).filter((x) => x.date >= iso)
  ],
  actions: {
    'autocuidado-model': (el, render) => addSteps(el.dataset.turn, render),
    'autocuidado-step-add': (el, render) => openStepForm(null, el.dataset.turn, render),
    'autocuidado-step-edit': (el, render) => { const s = data().steps.find((x) => x.id === el.dataset.id); if (s) openStepForm(s, s.turn, render); },
    'autocuidado-step': (el, render) => feedback(toggleStep(el.dataset.id, todayISO()), render),
    'autocuidado-all': (el, render) => {
      const iso = todayISO();
      setMarks(iso, (set, d) => turnProgress(d.steps, d.log, el.dataset.turn, iso).list.forEach((s) => set.add(s.id)));
      feedback(true, render);
    },
    'autocuidado-skin': (el, render) => {
      const { skin } = data();
      const iso = todayISO();
      const on = skin[iso] !== el.dataset.v;
      if (on) skin[iso] = el.dataset.v; else delete skin[iso];
      feedback(on, render);
    },
    'autocuidado-care': (el, render) => {
      const own = ownCare(el.dataset.id);
      if (own) feedback(markCare(own, todayISO()), render);
      else toggleRadar(el.dataset.id, render);
    },
    'autocuidado-care-edit': (el, render) => {
      const own = ownCare(el.dataset.id);
      if (own) return openCareForm(own, own.kind, render);
      const old = (state.radar || []).find((r) => r.id === el.dataset.id);
      if (old) openRadarForm(old, render);
    },
    'autocuidado-care-add': (_, render) => openCareForm(null, 'avulso', render),
    'autocuidado-hair-add': (_, render) => openCareForm(null, 'cabelo', render),
    'autocuidado-hair-model': (_, render) => addHairPlan(render),
    'autocuidado-idea': (el) => {
      document.getElementById('ac-n').value = el.dataset.n;
      document.getElementById('ac-e').value = el.dataset.e;
    },
    'autocuidado-prod-add': (_, render) => openProductForm(null, render),
    'autocuidado-prod-edit': (el, render) => { const p = data().products.find((x) => x.id === el.dataset.id); if (p) openProductForm(p, render); },
    'autocuidado-low': (el, render) => {
      const p = data().products.find((x) => x.id === el.dataset.id);
      if (!p) return;
      p.low = !p.low;
      feedback(p.low, render);
      if (p.low) toast('Marcado como acabando');
    }
  }
};
