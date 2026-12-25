import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  todayISO,
  diffDaysFromToday,
  nowHHMM,
  toast,
  toastUndo,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { reflectSyncToTasks } from '../services/sync.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import { renderBioimpedancePanel } from './dieta.js';
import { vidaEdit, editOnly } from './vidaShell.js';

const RADAR_CATEGORIES = ['Todos', 'Beleza', 'Casa', 'Pets', 'Geral'];
const RADAR_ITEM_CATEGORIES = ['Beleza', 'Casa', 'Pets', 'Geral'];

/* -------------------- RENDER: SAÚDE (APPLE REMINDERS + SWIPE) -------------------- */
export function renderSaudeSection() {
  return `
    <section class="panel">
      <div class="between mb-3">
        <div class="sec-title">Saúde</div>
        ${vidaEdit() ? '<button type="button" class="btn btn-xs btn-primary" data-action="hg-add">+ Grupo</button>' : ''}
      </div>

      <div class="col" style="gap:16px">
        ${state.healthGroups.map(group => `
          <div class="col" style="gap:6px">
            <div class="between">
              <div class="notes-group-head" style="padding:0">
                <span>${esc(group.name)}</span>
                <span class="dim" style="margin-left:6px">${group.items.filter(i => i.taken).length}/${group.items.length}</span>
              </div>
              ${vidaEdit() ? `
              <div class="row" style="gap:2px">
                <button type="button" class="btn btn-xs btn-ghost" data-action="med-add" data-gid="${esc(group.id)}">+ Item</button>
                <button type="button" class="btn btn-icon" data-action="hg-edit" data-id="${esc(group.id)}" aria-label="Renomear grupo ${esc(group.name)}">${icon('edit', 13)}</button>
                <button type="button" class="btn btn-icon danger" data-action="hg-del" data-id="${esc(group.id)}" aria-label="Excluir grupo ${esc(group.name)}">${icon('trash', 13)}</button>
              </div>` : ''}
            </div>

            <div class="list-stack">
              ${group.items.map(item => {
                const metaParts = [
                  item.dose ? esc(item.dose) : '',
                  item.timeHint ? esc(item.timeHint) : '',
                  item.takenAt ? `<span class="primary">✓ ${esc(item.takenAt)}</span>` : ''
                ].filter(Boolean).join('<span class="meta-sep">·</span>');

                return renderSwipeRow({
                  id: item.id,
                  cls: item.taken ? 'is-done' : '',
                  surfaceAttrs: `data-action="med-toggle" data-gid="${esc(group.id)}" data-id="${esc(item.id)}" role="button" tabindex="0"`,
                  leadingHtml: `<span class="chk ${item.taken ? 'on' : ''}" aria-hidden="true">${item.taken ? '✓' : ''}</span>`,
                  titleHtml: esc(item.name),
                  metaHtml: metaParts,
                  rightSwipe: {
                    label: item.taken ? 'Desfazer' : 'Feito',
                    ico: 'check',
                    tone: 'accent',
                    action: 'med-toggle',
                    attrs: { gid: group.id, id: item.id }
                  },
                  leftActions: editOnly([
                    { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'med-edit', attrs: { gid: group.id, id: item.id } },
                    { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'med-del', attrs: { gid: group.id, id: item.id } }
                  ]),
                  showMoreAlways: vidaEdit()
                });
              }).join('') || `<p class="tiny dim" style="padding:4px 2px">${vidaEdit() ? 'Sem itens. Use “+ Item”.' : 'Sem itens neste grupo.'}</p>`}
            </div>
          </div>
        `).join('')}
      </div>
    </section>
    ${renderBioimpedancePanel()}
  `;
}

/* -------------------- RENDER: MANUTENÇÃO PERIÓDICA (APPLE REMINDERS + SWIPE) -------------------- */
export function renderTrackerSection() {
  const today = todayISO();
  const filtered = state.radar.filter(
    item => state.ui.radarFilter === 'Todos' || item.category === state.ui.radarFilter
  );

  return `
    <section class="panel">
      <div class="between mb-3">
        <div class="sec-title">Manutenção</div>
        ${vidaEdit() ? '<button type="button" class="btn btn-xs btn-primary" data-action="radar-add">+ Item</button>' : ''}
      </div>

      <div class="notes-tags-strip mb-3">
        ${RADAR_CATEGORIES.map(category => `
          <button
            type="button"
            class="notes-tag-pill ${state.ui.radarFilter === category ? 'active' : ''}"
            data-action="radar-filter"
            data-cat="${category}"
          >${category}</button>
        `).join('')}
      </div>

      <div class="list-stack">
        ${filtered.map(item => {
          const last = item.history?.length ? item.history[item.history.length - 1] : null;
          const days = diffDaysFromToday(last);
          const doneToday = last === today;
          const isLate = !doneToday && days >= item.intervalDays;
          const isSoon = !doneToday && !isLate && days >= item.intervalDays - 1;
          const statusTone = doneToday ? 'primary' : (isLate ? 'danger' : (isSoon ? 'amber' : 'dim'));
          const statusLabel = doneToday ? 'Feito hoje' : (isLate ? 'Atrasado' : (isSoon ? 'Próximo' : 'Em dia'));
          const lastText = !last ? 'Nunca' : (doneToday ? 'Hoje' : (days === 1 ? 'Ontem' : `Há ${days}d`));

          return renderSwipeRow({
            id: item.id,
            cls: doneToday ? 'is-done' : '',
            surfaceAttrs: `data-action="radar-toggle" data-id="${esc(item.id)}" role="button" tabindex="0"`,
            leadingHtml: `<span class="chk ${doneToday ? 'on' : ''}" aria-hidden="true">${doneToday ? '✓' : ''}</span>`,
            titleHtml: esc(item.name),
            metaHtml: `<span class="${statusTone}">${statusLabel}</span><span class="meta-sep">·</span><span>${esc(item.category)}</span><span class="meta-sep">·</span><span>a cada ${item.intervalDays}d</span>`,
            trailingHtml: `<span class="tiny mono ${statusTone}">${lastText}</span>`,
            rightSwipe: {
              label: doneToday ? 'Desfazer' : 'Feito',
              ico: 'check',
              tone: 'accent',
              action: 'radar-toggle',
              attrs: { id: item.id }
            },
            leftActions: editOnly([
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'radar-edit', attrs: { id: item.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'radar-del', attrs: { id: item.id } }
            ]),
            showMoreAlways: vidaEdit()
          });
        }).join('') || `<p class="tiny muted">Nenhum item neste filtro.</p>`}
      </div>
    </section>
  `;
}

export const renderRadarSection = renderTrackerSection;

/* -------------------- MODAIS & VÍNCULO COM ROTINAS -------------------- */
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

function routineSelectOptions() {
  return state.routines
    .map(routine => `<option value="${esc(routine.id)}">${esc(routine.name)}</option>`)
    .join('');
}

function openHealthGroupModal(group, render) {
  openModal(
    group ? 'Editar Grupo' : 'Novo Grupo',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="fg-nm" value="${esc(group ? group.name : '')}">
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fg-save">Salvar</button>`
  );

  document.getElementById('fg-save').onclick = () => {
    const name = document.getElementById('fg-nm').value.trim();
    if (!name) return;

    if (group) group.name = name;
    else state.healthGroups.push({ id: uid('hg'), name, items: [] });

    saveState();
    closeModal();
    render();
  };
}

function openHealthItemModal(group, item, render) {
  openModal(
    item ? 'Editar Item de Saúde' : 'Novo Item de Saúde',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="fm-nm" value="${esc(item ? item.name : '')}">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Dose</label>
          <input class="input" id="fm-ds" value="${esc(item ? item.dose : '')}">
        </div>
        <div class="field">
          <label class="label">Horário sugerido</label>
          <input class="input" id="fm-hr" inputmode="numeric" placeholder="08:00" value="${esc(item ? item.timeHint : '')}">
          <div class="tiny muted mt-1">Use HH:MM (ex.: 08:00) para receber lembrete.</div>
        </div>
      </div>
      <div class="field">
        <label class="label">Vincular à rotina (opcional)</label>
        <select class="select" id="fm-rt">
          <option value="">— Não vincular —</option>
          ${routineSelectOptions()}
        </select>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fm-save">Salvar</button>`
  );

  document.getElementById('fm-save').onclick = () => {
    const name = document.getElementById('fm-nm').value.trim();
    if (!name) return;

    const dose = document.getElementById('fm-ds').value.trim();
    const timeHint = document.getElementById('fm-hr').value.trim();
    const targetId = item ? item.id : uid('m');

    if (item) {
      item.name = name;
      item.dose = dose;
      item.timeHint = timeHint;
    } else {
      group.items.push({ id: targetId, name, dose, timeHint, taken: false, takenAt: null });
    }

    linkItemToRoutine(document.getElementById('fm-rt').value, {
      syncType: 'health',
      syncTargetId: targetId,
      title: `Tomar ${name}`,
      durationSec: 60,
      essential: true
    });

    saveState();
    closeModal();
    render();
    toast('Salvo!', 'emerald');
  };
}

function openRadarModal(entry, render) {
  openModal(
    entry ? 'Editar Tracker' : 'Novo Item no Tracker',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="frd-nm" value="${esc(entry ? entry.name : '')}">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Categoria</label>
          <select class="select" id="frd-cat">
            ${RADAR_ITEM_CATEGORIES.map(cat =>
              `<option ${entry?.category === cat ? 'selected' : ''}>${cat}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Intervalo (dias)</label>
          <input class="input" type="number" min="1" id="frd-int" value="${esc(entry ? entry.intervalDays : 7)}">
        </div>
      </div>
      <div class="field">
        <label class="label">Vincular à rotina (opcional)</label>
        <select class="select" id="frd-rt">
          <option value="">— Não vincular —</option>
          ${routineSelectOptions()}
        </select>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="frd-save">Salvar</button>`
  );

  document.getElementById('frd-save').onclick = () => {
    const name = document.getElementById('frd-nm').value.trim();
    if (!name) return;

    const category = document.getElementById('frd-cat').value;
    const intervalDays = Math.max(1, Number(document.getElementById('frd-int').value) || 7);
    const id = entry ? entry.id : uid('rad');

    if (entry) {
      entry.name = name;
      entry.category = category;
      entry.intervalDays = intervalDays;
    } else {
      state.radar.push({ id, name, category, intervalDays, history: [] });
    }

    linkItemToRoutine(document.getElementById('frd-rt').value, {
      syncType: 'radar',
      syncTargetId: id,
      title: name,
      durationSec: 300,
      essential: false
    });

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const findHealthGroup = (id) => state.healthGroups.find(group => group.id === id);

const CLICK_ACTIONS = {
  'care-toggle-edit': (_, render) => {
    state.ui.vidaEditMode = !state.ui.vidaEditMode;
    playSfx('click');
    render();
  },
  'hg-add': (_, render) => openHealthGroupModal(null, render),
  'hg-edit': (el, render) => openHealthGroupModal(findHealthGroup(el.dataset.id), render),
  'hg-del': (el, render) => {
    confirmModal('Excluir Grupo', 'Remover este grupo e itens?', () => {
      state.healthGroups = state.healthGroups.filter(group => group.id !== el.dataset.id);
      saveState();
      render();
    });
  },
  'med-toggle': (el, render) => {
    const item = findHealthGroup(el.dataset.gid)?.items.find(entry => entry.id === el.dataset.id);
    if (!item) return;
    item.taken = !item.taken;
    item.takenAt = item.taken ? nowHHMM() : null;
    reflectSyncToTasks('health', item.id, item.taken);
    haptic(item.taken ? 'success' : 'light');
    playSfx(item.taken ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'med-add': (el, render) => openHealthItemModal(findHealthGroup(el.dataset.gid), null, render),
  'med-edit': (el, render) => {
    const group = findHealthGroup(el.dataset.gid);
    const item = group?.items.find(entry => entry.id === el.dataset.id);
    openHealthItemModal(group, item, render);
  },
  'med-del': (el, render) => {
    const group = findHealthGroup(el.dataset.gid);
    if (!group) return;
    const idx = group.items.findIndex(item => item.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = group.items.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removido`, () => {
      group.items.splice(Math.min(idx, group.items.length), 0, removed);
      saveState();
      render();
    });
  },
  'radar-filter': (el, render) => {
    state.ui.radarFilter = el.dataset.cat;
    render();
  },
  'radar-toggle': (el, render) => {
    const entry = state.radar.find(item => item.id === el.dataset.id);
    if (!entry) return;
    const today = todayISO();
    const doneToday = entry.history?.[entry.history.length - 1] === today;
    if (doneToday) entry.history.pop();
    else entry.history.push(today);
    reflectSyncToTasks('radar', entry.id, !doneToday);
    haptic(!doneToday ? 'success' : 'light');
    playSfx(!doneToday ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'radar-add': (_, render) => openRadarModal(null, render),
  'radar-edit': (el, render) => {
    const entry = state.radar.find(item => item.id === el.dataset.id);
    openRadarModal(entry, render);
  },
  'radar-del': (el, render) => {
    const idx = state.radar.findIndex(item => item.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.radar.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removido`, () => {
      state.radar.splice(Math.min(idx, state.radar.length), 0, removed);
      saveState();
      render();
    });
  }
};

export function handleSaudeClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
