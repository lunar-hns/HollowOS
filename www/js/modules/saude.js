/** Remédios (state.healthGroups) e cuidados com intervalo (state.radar): listas, formulários e marcações. */
import { state, saveState } from '../state.js';
import { uid, esc, todayISO, nowHHMM, plural, dispatchAction } from '../utils.js';
import { reflectSyncToTasks } from '../services/sync.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import { careInfo, logDose, newStock, stockInfo } from '../services/models/saude.js';
import { countdownLabel } from '../services/lifeModel.js';
import { addBtn, byId, empty, field, input, num, openForm, select, val } from './formKit.js';

const CARE_CATEGORIES = ['Beleza', 'Casa', 'Pets', 'Geral'];
const dec = (n) => String(n).replace('.', ',');

/** Botão de marcar com alvo de toque grande; o resto da linha abre para editar. */
const checkBtn = (attrs, on, name) => `<button type="button" class="sd-check" ${attrs} aria-pressed="${on}" aria-label="${esc(name)}"><span class="chk ${on ? 'on' : ''}" aria-hidden="true">${on ? '✓' : ''}</span></button>`;

/* -------------------- RENDER: REMÉDIOS E VITAMINAS -------------------- */
function medRow(group, item, today) {
  const stock = stockInfo(item, today);
  const attrs = { gid: group.id, id: item.id };
  const data = `data-gid="${esc(group.id)}" data-id="${esc(item.id)}"`;
  const left = stock && (stock.left ? `${stock.left === 1 ? 'resta' : 'restam'} ${dec(stock.left)}${stock.low ? `, ${stock.days ? `dá para ${plural(stock.days, 'dia', 'dias')}` : 'não dá para uma vez'}` : ''}` : 'acabou');
  return renderSwipeRow({
    id: item.id,
    cls: item.taken ? 'is-done' : '',
    surfaceAttrs: `data-action="med-edit" ${data} role="button" tabindex="0"`,
    titleHtml: esc(item.name),
    metaHtml: [
      item.timeHint ? esc(item.timeHint) : '',
      item.dose ? esc(item.dose) : '',
      item.takenAt ? `<span class="primary">✓ ${esc(item.takenAt)}</span>` : '',
      stock ? `<span class="${stock.low ? 'amber' : ''}">${left}</span>` : ''
    ].filter(Boolean).join('<span class="meta-sep">·</span>'),
    trailingHtml: checkBtn(`data-action="med-toggle" ${data}`, !!item.taken, `Tomei ${item.name}`),
    rightSwipe: { label: item.taken ? 'Desfazer' : 'Feito', ico: 'check', tone: 'accent', action: 'med-toggle', attrs }
  });
}

export function renderSaudeSection() {
  const today = todayISO();
  const groups = state.healthGroups;
  return `
    <section class="panel" id="sd-meds">
      <div class="between mb-3"><div class="sec-title">Remédios de hoje</div>${groups.length ? addBtn('med-add', 'Remédio') : ''}</div>
      <div class="col" style="gap:12px">
        ${groups.map((g) => `
          <div class="col" style="gap:4px">
            <button type="button" class="sd-group" data-action="hg-edit" data-id="${esc(g.id)}" aria-label="Editar grupo ${esc(g.name)}">
              <span class="label mb-0 trunc-1">${esc(g.name)}</span>
              <span class="tiny mono muted">${g.items.length ? `${g.items.filter((i) => i.taken).length}/${g.items.length}` : 'vazio'}</span>
            </button>
            ${g.items.length ? `<div class="list-stack">${g.items.map((i) => medRow(g, i, today)).join('')}</div>` : ''}
          </div>`).join('') || empty('Nenhum remédio ou vitamina', 'O que você cadastrar aqui aparece no seu dia.', 'med-add', 'Remédio')}
      </div>
    </section>`;
}

/* -------------------- RENDER: CUIDADOS COM INTERVALO -------------------- */
function careRow(entry, info) {
  const status = info.done ? '<span class="primary">Feito hoje</span>'
    : info.never ? 'Ainda não feito'
      : info.left < 0 ? `<span class="amber">Passou ${plural(-info.left, 'dia', 'dias')}</span>`
        : info.left === 0 ? '<span class="amber">É hoje</span>' : `De novo ${countdownLabel(info.left)}`;
  return renderSwipeRow({
    id: entry.id,
    cls: info.done ? 'is-done' : '',
    surfaceAttrs: `data-action="radar-edit" data-id="${esc(entry.id)}" role="button" tabindex="0"`,
    titleHtml: esc(entry.name),
    metaHtml: [status, entry.intervalDays === 1 ? 'todo dia' : `a cada ${Number(entry.intervalDays)} dias`, esc(entry.category || '')].filter(Boolean).join('<span class="meta-sep">·</span>'),
    trailingHtml: checkBtn(`data-action="radar-toggle" data-id="${esc(entry.id)}"`, info.done, `Fiz ${entry.name}`),
    rightSwipe: { label: info.done ? 'Desfazer' : 'Feito', ico: 'check', tone: 'accent', action: 'radar-toggle', attrs: { id: entry.id } }
  });
}

export function renderTrackerSection() {
  const today = todayISO();
  const cats = ['Todos', ...CARE_CATEGORIES.filter((c) => state.radar.some((r) => r.category === c))];
  const filter = cats.includes(state.ui.radarFilter) ? state.ui.radarFilter : 'Todos';
  const rows = state.radar.filter((r) => filter === 'Todos' || r.category === filter)
    .map((entry) => ({ entry, info: careInfo(entry, today) }))
    .sort((a, b) => a.info.left - b.info.left);
  const now = rows.filter(({ info }) => info.done || info.left <= 1);
  const later = rows.filter((r) => !now.includes(r));
  const list = (l) => `<div class="list-stack">${l.map(({ entry, info }) => careRow(entry, info)).join('')}</div>`;
  return `
    <section class="panel" id="sd-care">
      <div class="between mb-3"><div class="sec-title">Cuidados</div>${state.radar.length ? addBtn('radar-add', 'Cuidado') : ''}</div>
      ${cats.length > 2 ? `
        <div class="notes-tags-strip mb-3">
          ${cats.map((c) => `<button type="button" class="notes-tag-pill ${filter === c ? 'active' : ''}" data-action="radar-filter" data-cat="${c}" aria-pressed="${filter === c}">${c}</button>`).join('')}
        </div>` : ''}
      ${rows.length ? '' : empty('Nenhum cuidado', 'Trocar o lençol, cortar o cabelo, limpar o filtro.', 'radar-add', 'Cuidado')}
      ${now.length ? list(now) : rows.length ? '<p class="small muted">Tudo em dia.</p>' : ''}
      ${later.length ? `
        <details class="vida-details mt-2" id="sd-care-later">
          <summary><span class="label mb-0">Em dia</span><span class="tiny muted sd-block-sum">${later.length} · próximo ${countdownLabel(later[0].info.left)}</span></summary>
          ${list(later)}
        </details>` : ''}
    </section>`;
}

/* -------------------- VÍNCULO COM ROTINAS -------------------- */
function linkItemToRoutine(routineId, { syncType, syncTargetId, title, durationSec, essential }) {
  if (!routineId) return;
  const routine = state.routines.find(item => item.id === routineId);
  if (!routine) return;

  const alreadyLinked = routine.tasks.some(
    task => task.syncType === syncType && task.syncTargetId === syncTargetId
  );
  if (alreadyLinked) return;

  routine.tasks.push({
    id: uid('t'),
    title,
    durationSec,
    essential,
    done: false,
    syncType,
    syncTargetId,
    preTasks: [],
    subTasks: []
  });
}

const routineField = (id) => (state.routines.length ? field('Pôr numa rotina (opcional)', `
  <select class="select" id="${id}"><option value="">Não</option>${state.routines.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>`, true) : '');

/* -------------------- FORMULÁRIOS -------------------- */
function openHealthGroupForm(group, render) {
  openForm({
    title: 'Editar grupo',
    body: field('Nome', input('fg-nm', group.name), true),
    list: state.healthGroups, item: group, render,
    read: () => (val('fg-nm') ? { name: val('fg-nm') } : 'Dê um nome para o grupo.')
  });
}

function openHealthItemForm(group, item, render) {
  const today = todayISO();
  const stock = stockInfo(item, today);
  const groups = state.healthGroups;
  const id = item?.id || uid('m');
  openForm({
    title: item ? 'Editar remédio ou vitamina' : 'Novo remédio ou vitamina',
    body: `
      ${field('Nome', input('fm-nm', item?.name))}
      <div class="grid-2">
        ${field('Dose (opcional)', input('fm-ds', item?.dose, 'placeholder="Como está na receita"'))}
        ${field('Hora do lembrete', input('fm-hr', item?.timeHint, 'placeholder="08:00 (opcional)"'))}
      </div>
      <div class="field"><label class="label" for="fm-gr">Grupo</label>
        <select class="select" id="fm-gr">
          ${groups.map((g) => `<option value="${esc(g.id)}" ${g === group ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
          <option value="">+ Novo grupo</option>
        </select>
        <input class="input mt-2 ${groups.length ? 'hidden' : ''}" id="fm-gn" placeholder="Nome do grupo. Ex: Manhã" aria-label="Nome do novo grupo">
      </div>
      <div class="grid-2">
        ${field('Tenho em casa', input('fm-st', stock ? stock.left : '', 'type="number" min="0" step="any" inputmode="decimal" placeholder="Opcional"'))}
        ${field('Baixa por vez', input('fm-pr', item?.stock?.per ?? '', 'type="number" min="0" step="any" inputmode="decimal" placeholder="1"'))}
      </div>
      ${routineField('fm-rt')}`,
    list: item ? group.items : [], item, render, // item novo entra pelo read(), no grupo escolhido
    read: () => {
      const name = val('fm-nm');
      if (!name) return 'Informe o nome.';
      let target = groups.find((g) => g.id === val('fm-gr'));
      if (!target) {
        target = { id: uid('hg'), name: val('fm-gn') || 'Meus remédios', items: [] };
        groups.push(target);
      }
      const data = { name, dose: val('fm-ds'), timeHint: val('fm-hr'), stock: val('fm-st') === '' ? null : newStock(num('fm-st'), num('fm-pr'), !!item?.taken, today) };
      linkItemToRoutine(val('fm-rt'), { syncType: 'health', syncTargetId: id, title: `Tomar ${name}`, durationSec: 60, essential: true });
      if (!item) target.items.push({ id, ...data, taken: false, takenAt: null });
      else if (target !== group) {
        group.items.splice(group.items.indexOf(item), 1);
        target.items.push(item);
      }
      return data;
    }
  });
  byId('fm-gr').onchange = () => { byId('fm-gn').classList.toggle('hidden', !!val('fm-gr')); if (!val('fm-gr')) byId('fm-gn').focus(); };
}

function openRadarForm(entry, render) {
  const id = entry?.id || uid('rad');
  openForm({
    title: entry ? 'Editar cuidado' : 'Novo cuidado',
    body: `
      ${field('O que fazer', input('frd-nm', entry?.name, 'placeholder="Ex: Trocar o lençol"'))}
      <div class="grid-2">
        ${field('A cada quantos dias', input('frd-int', entry?.intervalDays || 7, 'type="number" min="1" inputmode="numeric"'))}
        ${field('Categoria', select('frd-cat', CARE_CATEGORIES, entry?.category || 'Geral'))}
      </div>
      ${routineField('frd-rt')}`,
    list: entry ? state.radar : [], item: entry, render,
    read: () => {
      const name = val('frd-nm');
      if (!name) return 'Diga o que é para fazer.';
      const data = { name, category: val('frd-cat'), intervalDays: Math.max(1, Math.round(num('frd-int')) || 7) };
      if (!entry) state.radar.push({ id, ...data, history: [] });
      linkItemToRoutine(val('frd-rt'), { syncType: 'radar', syncTargetId: id, title: name, durationSec: 300, essential: false });
      return data;
    }
  });
}

/* -------------------- EVENTOS -------------------- */
const findHealthGroup = (id) => state.healthGroups.find((group) => group.id === id);

const CLICK_ACTIONS = {
  'hg-edit': (el, render) => { const g = findHealthGroup(el.dataset.id); if (g) openHealthGroupForm(g, render); },
  'med-toggle': (el, render) => {
    const item = findHealthGroup(el.dataset.gid)?.items.find(entry => entry.id === el.dataset.id);
    if (!item) return;
    item.taken = !item.taken;
    item.takenAt = item.taken ? nowHHMM() : null;
    logDose(item, todayISO(), item.taken);
    reflectSyncToTasks('health', item.id, item.taken);
    haptic(item.taken ? 'success' : 'light');
    playSfx(item.taken ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'med-add': (_, render) => openHealthItemForm(null, null, render),
  'hg-add': (_, render) => openHealthItemForm(null, null, render), // atalho do botão + (app.js)
  'med-edit': (el, render) => {
    const group = findHealthGroup(el.dataset.gid);
    const item = group?.items.find(entry => entry.id === el.dataset.id);
    if (item) openHealthItemForm(group, item, render);
  },
  'radar-filter': (el, render) => {
    state.ui.radarFilter = el.dataset.cat;
    render();
  },
  'radar-toggle': (el, render) => {
    const entry = state.radar.find(item => item.id === el.dataset.id);
    if (!entry) return;
    if (!Array.isArray(entry.history)) entry.history = [];
    const today = todayISO();
    const doneToday = entry.history.at(-1) === today;
    if (doneToday) entry.history.pop();
    else entry.history.push(today);
    reflectSyncToTasks('radar', entry.id, !doneToday);
    haptic(!doneToday ? 'success' : 'light');
    playSfx(!doneToday ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'radar-add': (_, render) => openRadarForm(null, render),
  'radar-edit': (el, render) => { const r = state.radar.find((x) => x.id === el.dataset.id); if (r) openRadarForm(r, render); }
};

export function handleSaudeClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
