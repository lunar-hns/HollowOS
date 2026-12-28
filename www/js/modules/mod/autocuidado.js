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
import { isAutocuidadoTargetDone, reflectAutocuidadoToRoutines, reflectSyncToTasks } from '../../services/sync.js';
import { settleRoutine } from '../../services/sessionBuilders.js';
import { addDays, countdownLabel, daysBetween } from '../../services/lifeModel.js';
import {
  HAIR, TURN_LABELS, TURN_MODELS, activeOn, careGap, careState, caresToday, currentTurn, isStepDone, lastDone, moveStep, nextCare,
  normalizeCareTurn, normalizeStepTurn, productExpires, skinSummary, sortCares, stepAppliesToTurn, stepLogKey, toggleCare, turnProgress, withLast
} from '../../services/models/autocuidado.js';
import { field, input, num, openForm, select, val } from '../formKit.js';
import { fillChips, moreAdd, openRadarForm } from '../saude.js';
import { caresOf, lateCares, renderVidaHeader } from '../vidaShell.js';

const ID = 'autocuidado';
const DEFAULTS = { steps: [], log: {}, skin: {}, cares: [], products: [] };
const view = () => modView(ID, DEFAULTS);
const data = () => modData(ID, DEFAULTS);

const TURNS = { manha: { label: 'Manhã / Dia', of: 'da manhã', ico: 'sun' }, noite: { label: 'Noite', of: 'da noite', ico: 'moon' } };
const STEP_TURN_OPTS = [
  ['manha', 'Manhã'],
  ['dia', 'Dia'],
  ['noite', 'Noite'],
  ['ambos', 'Manhã e Noite']
];
const CARE_TURN_OPTS = [
  ['qualquer', 'Qualquer hora'],
  ['manha', 'Manhã'],
  ['dia', 'Dia'],
  ['noite', 'Noite'],
  ['ambos', 'Manhã e Noite']
];
const SKIN = ['Bem', 'Seca', 'Oleosa', 'Irritada'];
const STEP_IDEAS = ['Escovar os dentes', 'Lavar o rosto', 'Hidratante', 'Protetor solar', 'Fio dental', 'Creme nas mãos', 'Protetor labial', 'Banho'];
const HAIR_EVERY = [2, 7, 14, 30];
const IDEAS = [['Unhas', 10], ['Barba', 3], ['Sobrancelha', 20], ['Depilação', 25], ['Corte de cabelo', 40]];
const WASH = HAIR[0];

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const isWash = (c) => /lavar.*cabelo/.test(norm(c.name));
const allCares = () => [...view().cares, ...caresOf(ID)];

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

/** Encontra qual rotina já está vinculada a um passo/cuidado por ID. */
function linkedRoutineFor(syncType, targetId) {
  for (const rt of (state.routines || [])) {
    const task = (rt.tasks || []).find((t) => t.syncType === syncType && (
      t.syncTargetId === targetId
      || (syncType === 'autocuidado_step' && String(t.syncTargetId || '').split('@')[0] === targetId)
    ));
    if (task) return { routine: rt, task };
  }
  return null;
}

/** Cria, move ou remove o vínculo por ID de um passo/cuidado de Autocuidado em uma Rotina. */
function setRoutineLink({ syncType, targetId, syncTurn = '', title, routineId }) {
  const today = todayISO();
  const baseId = String(targetId || '').split('@')[0];
  (state.routines || []).forEach((rt) => {
    const before = rt.tasks.length;
    rt.tasks = rt.tasks.filter((t) => {
      if (t.syncType !== syncType) return true;
      const matches = t.syncTargetId === targetId
        || (syncType === 'autocuidado_step' && !syncTurn && String(t.syncTargetId || '').split('@')[0] === baseId);
      if (!matches) return true;
      if (rt.id === routineId) {
        t.title = title;
        t.syncTargetId = targetId;
        t.syncTurn = syncTurn;
        t.done = isAutocuidadoTargetDone(syncType, targetId, syncTurn, today);
        return true;
      }
      return false;
    });
    if (rt.tasks.length !== before) settleRoutine(rt, today);
  });

  if (!routineId) return;
  const targetRt = (state.routines || []).find((r) => r.id === routineId);
  if (!targetRt) return;
  const already = targetRt.tasks.some((t) => t.syncType === syncType && t.syncTargetId === targetId);
  if (!already) {
    targetRt.tasks.push({
      id: uid('t'),
      title,
      durationSec: 120,
      essential: false,
      done: isAutocuidadoTargetDone(syncType, targetId, syncTurn, today),
      days: [],
      onlyDate: '',
      syncType,
      syncTargetId: targetId,
      syncTurn,
      preTasks: [],
      subTasks: []
    });
  }
  settleRoutine(targetRt, today);
}

function routineSelectField(currentRoutineId = '') {
  const routines = state.routines || [];
  if (!routines.length) return '';
  return `
    <div class="field">
      <label class="label" for="ac-rt">Vincular à rotina (opcional)</label>
      <select class="select" id="ac-rt">
        <option value="" ${!currentRoutineId ? 'selected' : ''}>Sem vínculo com rotina</option>
        ${routines.map((r) => `<option value="${esc(r.id)}" ${currentRoutineId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
      </select>
    </div>`;
}

export function renderCareRow(c, today, prefix) {
  const s = careState(c, today);
  const last = lastDone(c);
  const every = Number(c.every ?? c.intervalDays) || 1;
  const how = c.days?.length ? c.days.join(', ') : every === 1 ? 'todo dia' : `a cada ${every} dias`;
  const turn = prefix === ID ? normalizeCareTurn(c.turn) : 'qualquer';
  const turnTag = turn !== 'qualquer' ? ` · ${TURN_LABELS[turn]}` : '';
  const linked = prefix === ID ? linkedRoutineFor('autocuidado_care', c.id) : null;
  const linkTag = linked ? ` · rotina ${linked.routine.name}` : '';
  return `
    <div class="card ac-row">
      <button type="button" class="habit-row-main" data-action="${prefix}-care-edit" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">
        <span style="min-width:0"><span class="small bold ac-name">${esc(c.name)}</span><span class="tiny muted">${esc(how)}${esc(turnTag)}${esc(linkTag)}${last ? ` · última ${fmtShortDate(last)}` : ''}</span></span>
      </button>
      <span class="tiny mono ac-when ${s.due ? 'primary' : 'muted'}">${s.done ? 'feito' : s.due ? 'hoje' : countdownLabel(s.left)}</span>
      ${checkBtn(`data-action="${prefix}-care" data-id="${esc(c.id)}"`, s.done, `${c.name} feito hoje`)}
    </div>`;
}

/** Marca um cuidado próprio ou do radar antigo (neste caso, a tarefa vinculada na rotina acompanha). */
function markCare(care, today) {
  const on = toggleCare(care, today);
  if ((state.radar || []).includes(care)) reflectSyncToTasks('radar', care.id, on);
  reflectAutocuidadoToRoutines(today);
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

/* ---------- página ---------- */
function renderTurn(d, turn, today, open) {
  const t = TURNS[turn];
  const steps = d.steps.filter((s) => stepAppliesToTurn(s, turn));
  const p = turnProgress(d.steps, d.log, turn, today);
  const marked = new Set(d.log[today] || []);
  const sum = !steps.length ? '' : p.total ? `${p.done}/${p.total}` : 'folga hoje';
  return `
    <details class="vida-details card ac-turn" id="ac-turn-${turn}" ${open ? 'open' : ''}>
      <summary><span class="row small bold"><span class="hub-tile-ico">${icon(t.ico, 15)}</span>${t.label}</span><span class="tiny mono muted ac-sum">${sum}</span></summary>
      ${steps.map((s) => {
        const on = isStepDone(s, marked, turn);
        const key = stepLogKey(s, turn);
        const linked = linkedRoutineFor('autocuidado_step', key) || linkedRoutineFor('autocuidado_step', s.id);
        const meta = [
          s.turn === 'ambos' ? 'Manhã e Noite' : (s.turn === 'dia' ? 'Dia' : ''),
          s.days?.length ? s.days.join(', ') : '',
          linked ? `rotina ${linked.routine.name}` : ''
        ].filter(Boolean).join(' · ');
        return `
          <div class="ac-step">
            <button type="button" class="habit-row-main" data-action="autocuidado-step-edit" data-id="${esc(s.id)}" aria-label="Editar ${esc(s.name)}">
              <span style="min-width:0"><span class="small ac-name ${on ? 'muted' : ''}">${esc(s.name)}</span>${meta ? `<span class="tiny muted">${esc(meta)}</span>` : ''}</span>
            </button>
            ${activeOn(s, today) ? checkBtn(`data-action="autocuidado-step" data-id="${esc(s.id)}" data-turn="${turn}"`, on, `${s.name} feito`) : '<span class="tiny dim">folga</span>'}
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
  if (!d.products.length) return '';
  const list = d.products.map((p) => ({ p, exp: productExpires(p) })).sort((a, b) => (a.exp || '9').localeCompare(b.exp || '9'));
  const soon = list.filter((x) => x.exp && daysBetween(today, x.exp) <= 30).length;
  const low = list.filter((x) => x.p.low).length;
  const sum = [soon ? `${soon} para trocar` : '', low ? `${low} acabando` : ''].filter(Boolean).join(' · ') || list.length;
  return `
    <details class="vida-details mt-2" id="ac-products">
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
  const near = caresToday(cares, today);
  // Lista curta fica toda à vista; na comprida, o que não é de hoje espera fechado.
  const later = cares.length > 4 ? cares.filter((c) => !near.includes(c)) : [];
  const shown = cares.filter((c) => !later.includes(c));
  const rows = (l) => `<div class="list-stack">${l.map((c) => renderCareRow(c, today, ID)).join('')}</div>`;
  const hasOwnHair = d.cares.some((c) => c.kind === 'cabelo');
  return `
    <section class="panel">
      ${renderVidaHeader(ID, { pencil: false })}
      <div class="col mb-3">
        ${renderTurn(d, now, today, true)}
        ${renderTurn(d, now === 'manha' ? 'noite' : 'manha', today, false)}
      </div>
      ${d.steps.length ? renderSkin(d, today) : ''}

      <div class="between mb-2"><div class="label mb-0">Cabelo e cuidados</div><button type="button" class="btn btn-sm btn-ghost" data-action="autocuidado-care-add">+ Cuidado</button></div>
      ${shown.length ? rows(shown) : `<p class="small muted">${later.length ? 'Nada para hoje.' : 'O que volta de tempos em tempos.'}</p>`}
      ${later.length ? `
        <details class="vida-details mt-2" id="ac-later">
          <summary><span class="label mb-0">Próximos</span><span class="tiny muted ac-sum">${esc(later[0].name)} ${countdownLabel(careState(later[0], today).left)}</span></summary>
          ${rows(later)}
        </details>` : ''}
      ${renderProducts(d, today)}
      ${moreAdd('ac-mais', [!hasOwnHair && ['autocuidado-hair-model', 'Cronograma do cabelo'], !d.products.length && ['autocuidado-prod-add', 'Produto']].filter(Boolean))}
    </section>`;
}

/* ---------- formulários ---------- */
function openStepForm(item, turn, render) {
  const d = data();
  const curTurn = normalizeStepTurn(item ? item.turn : turn);
  const count = item ? d.steps.filter((s) => s.turn === item.turn).length : 0;
  const pos = item ? d.steps.filter((s) => s.turn === item.turn).indexOf(item) + 1 : 0;
  const linked = item ? linkedRoutineFor('autocuidado_step', item.id) : null;
  let pendingRoutineId = '';
  const listTarget = item
    ? d.steps
    : appendTo(d.steps, (created) => {
      if (pendingRoutineId) {
        const stTurn = created.turn === 'ambos' ? 'manha' : '';
        setRoutineLink({
          syncType: 'autocuidado_step',
          targetId: stTurn ? `${created.id}@${stTurn}` : created.id,
          syncTurn: stTurn,
          title: created.name,
          routineId: pendingRoutineId
        });
      }
    });
  openForm({
    title: item ? 'Editar passo' : `Passo ${TURNS[turn]?.of || 'do dia'}`,
    body: `
      ${field('Passo', input('ac-n', item?.name, 'maxlength="60" placeholder="Ex: Protetor solar"'))}
      <div class="field">
        <label class="label" for="ac-t">Período / Turno</label>
        <select class="select" id="ac-t">
          ${STEP_TURN_OPTS.map(([v, lbl]) => `<option value="${v}" ${curTurn === v ? 'selected' : ''}>${lbl}</option>`).join('')}
        </select>
      </div>
      ${count > 1 ? field('Ordem', select('ac-p', Array.from({ length: count }, (_, i) => `${i + 1}º`), `${pos}º`)) : ''}
      ${item ? '' : fillChips(STEP_IDEAS.filter((n) => !d.steps.some((s) => stepAppliesToTurn(s, turn) && s.name === n)).map((n) => [n, { 'ac-n': n }]))}
      ${daysField(item?.days)}
      ${routineSelectField(linked?.routine?.id || '')}`,
    list: listTarget, item, make: { turn: curTurn }, render,
    read: () => {
      if (!val('ac-n')) return 'Escreva o passo.';
      const to = normalizeStepTurn(val('ac-t'));
      const rtId = val('ac-rt');
      pendingRoutineId = rtId;
      if (item) {
        const changed = to !== item.turn;
        item.turn = to;
        if (changed || count > 1) moveStep(d.steps, item, changed ? 99 : parseInt(val('ac-p'), 10) || pos);
        const stTurn = to === 'ambos' ? (turn === 'noite' ? 'noite' : 'manha') : '';
        setRoutineLink({
          syncType: 'autocuidado_step',
          targetId: stTurn ? `${item.id}@${stTurn}` : item.id,
          syncTurn: stTurn,
          title: val('ac-n'),
          routineId: rtId
        });
      }
      return { name: val('ac-n'), turn: to, days: readDays() };
    }
  });
}

function openCareForm(item, kind, render) {
  const d = data();
  const hair = kind === 'cabelo';
  const curTurn = normalizeCareTurn(item?.turn);
  const linked = item ? linkedRoutineFor('autocuidado_care', item.id) : null;
  let pendingRoutineId = '';
  const listTarget = item
    ? d.cares
    : appendTo(d.cares, (created) => {
      if (pendingRoutineId) {
        setRoutineLink({
          syncType: 'autocuidado_care',
          targetId: created.id,
          title: created.name,
          routineId: pendingRoutineId
        });
      }
    });
  openForm({
    title: item ? 'Editar cuidado' : hair ? 'Cuidado do cabelo' : 'Novo cuidado',
    body: `
      ${hair ? field('Cuidado', select('ac-n', HAIR, item?.name)) : field('Cuidado', input('ac-n', item?.name, 'maxlength="60" placeholder="Ex: Cortar as unhas"'))}
      ${item || hair ? '' : fillChips([...IDEAS, ...HAIR.map((n, i) => [n, HAIR_EVERY[i]])].filter(([n]) => !allCares().some((c) => norm(c.name) === norm(n) || (n === WASH && isWash(c)))).map(([n, every]) => [n, { 'ac-n': n, 'ac-e': every }]))}
      ${field('A cada quantos dias', input('ac-e', item?.every || 7, 'type="number" min="1" inputmode="numeric"'))}
      <div class="field">
        <label class="label" for="ac-ct">Turno (opcional)</label>
        <select class="select" id="ac-ct">
          ${CARE_TURN_OPTS.map(([v, lbl]) => `<option value="${v}" ${curTurn === v ? 'selected' : ''}>${lbl}</option>`).join('')}
        </select>
      </div>
      ${daysField(item?.days, 'Ou em dias da semana (opcional)')}
      ${routineSelectField(linked?.routine?.id || '')}
      ${field('Última vez (opcional)', input('ac-l', item ? lastDone(item) : '', `type="date" max="${todayISO()}"`), true)}`,
    list: listTarget, item, render,
    make: {},
    read: () => {
      const name = val('ac-n');
      if (!name) return 'Dê um nome para o cuidado.';
      const twin = allCares().some((c) => c.id !== item?.id && (norm(c.name) === norm(name) || (name === WASH && isWash(c))));
      if (twin) return 'Esse cuidado já está na lista.';
      const rtId = val('ac-rt');
      pendingRoutineId = rtId;
      if (item) {
        setRoutineLink({
          syncType: 'autocuidado_care',
          targetId: item.id,
          title: name,
          routineId: rtId
        });
      }
      return { name, kind: hair || HAIR.includes(name) ? 'cabelo' : kind, turn: normalizeCareTurn(val('ac-ct')), every: Math.max(1, Math.round(num('ac-e'))), days: [...document.querySelectorAll('#modal-body .habit-days input:checked')].map((x) => x.value), history: withLast(item?.history, val('ac-l')) };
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

function toggleStep(id, iso, turn = '') {
  let on = false;
  setMarks(iso, (set, d) => {
    const step = d.steps.find((s) => s.id === id);
    const key = step ? stepLogKey(step, turn) : id;
    const wasOn = step ? isStepDone(step, set, turn) : set.has(key);
    on = !wasOn;
    if (on) set.add(key);
    else {
      set.delete(key);
      if (key !== id) set.delete(id);
    }
  });
  reflectAutocuidadoToRoutines(iso);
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
  const starts = [0, 2, 9, 16];
  const made = HAIR.map((name, i) => ({ id: uid('ac'), kind: 'cabelo', name, every: HAIR_EVERY[i], days: [], history: [], start: addDays(today, starts[i]) }))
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
    const badge = lateCares(ID);
    if (p.total && p.done < p.total) return { text: `${TURNS[turn].label} ${p.done}/${p.total}`, badge };
    const due = allCares().filter((c) => careState(c, today).due).length;
    if (due) return { text: plural(due, 'cuidado hoje', 'cuidados hoje'), badge };
    return { text: d.steps.length ? 'Em dia' : 'Montar rotina' };
  },
  today: (iso) => {
    const d = view();
    const out = Object.keys(TURNS).flatMap((turn) => {
      const p = turnProgress(d.steps, d.log, turn, iso);
      if (!p.total) return [];
      const when = turn === 'noite' ? 'à noite' : 'manhã';
      return [{ id: turn, shift: turn, ico: TURNS[turn].ico, title: `Cuidado ${TURNS[turn].of}`, sub: [`${p.done}/${p.total}`, when].filter(Boolean).join(' · '), done: p.done === p.total, part: p.done / p.total, open: p.total > 1 }];
    });
    const cares = caresToday(d.cares, iso);
    if (cares.length) {
      const byShift = new Map();
      cares.forEach((c) => {
        const sh = normalizeCareTurn(c.turn);
        const key = sh === 'qualquer' ? '' : sh;
        if (!byShift.has(key)) byShift.set(key, []);
        byShift.get(key).push(c);
      });
      for (const [sh, group] of byShift.entries()) {
        const n = group.filter((c) => lastDone(c) === iso).length;
        const id = sh ? `cuidados_${sh}` : 'cuidados';
        const turnSuffix = sh && sh !== 'ambos' ? TURN_LABELS[sh]?.toLowerCase() : '';
        out.push({
          id,
          shift: sh,
          ico: sh === 'noite' ? 'moon' : sh === 'manha' ? 'sun' : 'sparkles',
          title: group.length === 1 ? group[0].name : (turnSuffix ? `Cuidados (${turnSuffix})` : 'Cabelo e cuidados'),
          sub: [group.length === 1 ? '' : `${n}/${group.length}`, turnSuffix].filter(Boolean).join(' · '),
          done: n === group.length,
          part: n / group.length,
          open: group.length > 1
        });
      }
    }
    return out;
  },
  /** Só itens de um passo marcam na hora; os agrupados abrem a página. */
  toggle: (id, iso) => {
    const d = data();
    if (id === 'cuidados' || String(id).startsWith('cuidados_')) {
      const wantShift = id === 'cuidados' ? '' : String(id).slice('cuidados_'.length);
      const list = caresToday(d.cares, iso).filter((c) => {
        const sh = normalizeCareTurn(c.turn);
        return (sh === 'qualquer' ? '' : sh) === wantShift;
      });
      if (list[0]) markCare(list[0], iso);
      return;
    }
    const [step] = turnProgress(d.steps, d.log, id, iso).list;
    if (step) toggleStep(step.id, iso, id);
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
    'autocuidado-step': (el, render) => feedback(toggleStep(el.dataset.id, todayISO(), el.dataset.turn || ''), render),
    'autocuidado-all': (el, render) => {
      const iso = todayISO();
      const turn = el.dataset.turn === 'noite' ? 'noite' : 'manha';
      setMarks(iso, (set, d) => turnProgress(d.steps, d.log, turn, iso).list.forEach((s) => set.add(stepLogKey(s, turn))));
      reflectAutocuidadoToRoutines(iso);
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
    'autocuidado-hair-model': (_, render) => addHairPlan(render),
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
