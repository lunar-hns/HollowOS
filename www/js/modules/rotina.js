import { state, saveState, persistRawState } from '../state.js';
import {
  uid,
  esc,
  safeHref,
  todayISO,
  isoDaysAgo,
  fmtShortDate,
  fmtDurationShort,
  toast,
  parseLinesToSub,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { safeBeep } from '../services/timer.js';
import { applyTaskSync, syncLabel } from '../services/sync.js';

/* -------------------- RENDER: RESUMO COMPACTO (HOJE) -------------------- */
function renderTodayStrip(today) {
  const waterBlocks = Math.max(0, Math.min(6, Number(state.tracker.waterBlocks) || 0));
  const doneRoutines = state.routines.filter(r => r.completedDate === today).length;
  const totalRoutines = state.routines.length;
  const workoutDone = state.tracker.workoutDoneDate === today;

  return `
    <div class="kpi-strip">
      <div class="kpi-cell">
        <span class="kpi-label">Água</span>
        <span class="kpi-val ${waterBlocks >= 6 ? 'primary' : ''}">${(waterBlocks * 0.5).toFixed(1)}L</span>
        <div class="prog"><i style="width:${Math.round((waterBlocks / 6) * 100)}%"></i></div>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Rotinas</span>
        <span class="kpi-val ${totalRoutines && doneRoutines >= totalRoutines ? 'primary' : ''}">${doneRoutines} de ${totalRoutines}</span>
        <div class="prog"><i style="width:${totalRoutines ? Math.round((doneRoutines / totalRoutines) * 100) : 0}%"></i></div>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Treino</span>
        <span class="kpi-val ${workoutDone ? 'primary' : 'muted'}">${workoutDone ? 'Concluído' : 'Pendente'}</span>
        <div class="prog"><i style="width:${workoutDone ? 100 : 0}%"></i></div>
      </div>
    </div>
  `;
}

/* -------------------- RENDER: TRACKER SEMANAL -------------------- */
function renderTrackerRow(label, last7, getCell) {
  const cells = last7.map(date => {
    const history = state.tracker.history[date] || {};
    const { cls, symbol, field, aria } = getCell(history);
    return `
      <td>
        <button
          type="button"
          class="t-dot ${cls}"
          data-action="tracker-toggle"
          data-date="${date}"
          data-field="${field}"
          aria-label="${esc(label)} em ${fmtShortDate(date)}: ${esc(aria)}"
        >${symbol}</button>
      </td>
    `;
  }).join('');

  return `<tr><td>${label}</td>${cells}</tr>`;
}

function renderWeeklyTracker() {
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));

  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Últimos dias</div>
          <div class="sec-title">Histórico da Semana</div>
          <div class="sec-sub">Toque em qualquer célula para ajustar manualmente.</div>
        </div>
      </div>

      <div style="overflow-x:auto">
        <table class="tracker-table">
          <thead>
            <tr>
              <th>Hábito</th>
              ${last7.map(date => `<th>${fmtShortDate(date)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${renderTrackerRow('Água', last7, h => {
              const ok = (h.water || 0) >= 6;
              const part = (h.water || 0) > 0 && !ok;
              return { field: 'water', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'meta batida' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Rotinas', last7, h => {
              const ok = (h.routines || 0) >= 2;
              const part = (h.routines || 0) > 0 && !ok;
              return { field: 'routines', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'concluídas' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Saúde', last7, h => {
              const ok = totalMeds > 0 && (h.meds || 0) >= totalMeds;
              const part = (h.meds || 0) > 0 && !ok;
              return { field: 'meds', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'feito' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Dieta', last7, h => {
              const ok = (h.meals || 0) >= 4;
              const part = (h.meals || 0) > 0 && !ok;
              return { field: 'meals', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'completa' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Treino', last7, h => ({
              field: 'workout',
              cls: h.workout ? 'on' : '',
              symbol: h.workout ? '✓' : '',
              aria: h.workout ? 'feito' : 'não feito'
            }))}
            ${renderTrackerRow('Estudos', last7, h => ({
              field: 'study',
              cls: h.study ? 'on' : '',
              symbol: h.study ? '✓' : '',
              aria: h.study ? 'feito' : 'não feito'
            }))}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

/* -------------------- RENDER: ROTINAS & TAREFAS -------------------- */
function renderTaskCard(routineId, task) {
  const expanded = !!state.ui.expandedTasks[task.id];
  const syncText = syncLabel(task);
  const preTasks = task.preTasks || [];
  const subTasks = task.subTasks || [];
  const childCount = preTasks.length + subTasks.length;
  const durLabel = fmtDurationShort(task.durationSec);

  const subRow = (item, kind, isPre = false) => `
    <button
      type="button"
      class="sub-row"
      data-action="subtask-toggle"
      data-rid="${esc(routineId)}"
      data-tid="${esc(task.id)}"
      data-kind="${kind}"
      data-sid="${esc(item.id)}"
    >
      <span class="chk ${item.done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
      ${isPre ? '<span class="amber tiny mono">pré</span>' : ''}
      <span class="${item.done ? 'strike' : ''}">${esc(item.text)}</span>
    </button>
  `;

  const metaParts = [];
  if (durLabel) metaParts.push(`<span>${durLabel}</span>`);
  if (task.essential) metaParts.push('<span class="primary">essencial</span>');
  if (syncText) metaParts.push(`<span class="muted">${esc(syncText)}</span>`);

  return `
    <div class="task-item ${task.done ? 'done' : ''}">
      <div class="between" style="align-items:flex-start">
        <div class="row flex-1" style="align-items:flex-start;gap:10px">
          <button
            type="button"
            class="chk ${task.done ? 'on' : ''}"
            style="margin-top:2px"
            data-action="task-toggle"
            data-rid="${esc(routineId)}"
            data-tid="${esc(task.id)}"
            aria-label="Marcar ${esc(task.title)}"
            aria-pressed="${task.done}"
          >${task.done ? '✓' : ''}</button>

          <div class="flex-1">
            <div class="small bold ${task.done ? 'strike' : ''}">${esc(task.title)}</div>
            ${(metaParts.length || childCount > 0) ? `
              <div class="task-meta">
                ${metaParts.join('')}
                ${childCount > 0 ? `
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost"
                    style="padding:1px 6px;border-color:var(--border-soft)"
                    data-action="task-expand"
                    data-tid="${esc(task.id)}"
                  >${expanded ? 'Ocultar passos' : `Ver passos (${childCount})`}</button>
                ` : ''}
              </div>
            ` : ''}
          </div>
        </div>

        <div class="row" style="gap:2px">
          <button type="button" class="btn btn-icon" data-action="task-move" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" data-dir="-1" aria-label="Mover para cima">↑</button>
          <button type="button" class="btn btn-icon" data-action="task-move" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" data-dir="1" aria-label="Mover para baixo">↓</button>
          <button type="button" class="btn btn-icon" data-action="task-edit" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" aria-label="Editar tarefa">✎</button>
          <button type="button" class="btn btn-icon danger" data-action="task-del" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" aria-label="Excluir tarefa">✕</button>
        </div>
      </div>

      ${expanded ? `
        <div class="sub-list">
          ${preTasks.map(item => subRow(item, 'preTasks', true)).join('')}
          ${subTasks.map(item => subRow(item, 'subTasks', false)).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderRoutinesSection(today) {
  const activeRoutine = state.routines.find(r => r.id === state.ui.activeRoutineId) || state.routines[0];
  const isDone = activeRoutine && activeRoutine.completedDate === today;
  const visibleTasks = activeRoutine
    ? (state.ui.lowBattery ? activeRoutine.tasks.filter(task => task.essential) : activeRoutine.tasks)
    : [];

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Execução guiada</div>
          <div class="sec-title">Rotinas</div>
        </div>
        <div class="row-wrap">
          <button
            type="button"
            class="btn btn-sm ${state.ui.lowBattery ? 'btn-amber' : 'btn-ghost'}"
            data-action="toggle-low-battery"
            aria-pressed="${state.ui.lowBattery}"
          >${state.ui.lowBattery ? 'Essenciais: ON' : 'Modo leve'}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="routine-add">+ Rotina</button>
        </div>
      </div>

      <div class="row-wrap mb-4">
        ${state.routines.map(routine => `
          <button
            type="button"
            class="routine-pill ${activeRoutine && routine.id === activeRoutine.id ? 'active' : ''} ${routine.completedDate === today ? 'completed' : ''}"
            data-action="routine-select"
            data-id="${esc(routine.id)}"
          >
            <span>${routine.completedDate === today ? '✓' : '·'}</span>
            <span>${esc(routine.name)}</span>
          </button>
        `).join('')}
      </div>

      ${activeRoutine ? `
        <div class="between mb-3" style="padding-bottom:12px;border-bottom:1px solid var(--border)">
          <div class="row-wrap">
            <strong style="font-family:var(--display);font-size:15px;font-weight:500">${esc(activeRoutine.name)}</strong>
            ${isDone ? `<span class="badge badge-emerald">Concluída</span>` : ''}
          </div>
          <div class="row-wrap">
            <button type="button" class="btn btn-sm btn-primary" data-action="session-start-routine" data-id="${esc(activeRoutine.id)}">▶ Iniciar</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="routine-toggle-complete" data-id="${esc(activeRoutine.id)}">
              ${isDone ? 'Desmarcar' : 'Concluir'}
            </button>
            <button type="button" class="btn btn-icon" data-action="routine-edit" data-id="${esc(activeRoutine.id)}" aria-label="Editar rotina">✎</button>
            <button type="button" class="btn btn-icon danger" data-action="routine-del" data-id="${esc(activeRoutine.id)}" aria-label="Excluir rotina">✕</button>
          </div>
        </div>

        <div class="col">
          ${visibleTasks.map(task => renderTaskCard(activeRoutine.id, task)).join('')
            || `<p class="small muted">Nenhuma tarefa exibida neste filtro.</p>`}
          <button type="button" class="btn btn-ghost mt-1" data-action="task-add" data-rid="${esc(activeRoutine.id)}">+ Adicionar tarefa</button>
        </div>
      ` : `<p class="small muted">Crie sua primeira rotina para começar.</p>`}
    </section>
  `;
}

export function renderTrackerAndRoutines(view = 'hoje') {
  const today = todayISO();
  if (view === 'semana') {
    return renderWeeklyTracker();
  }
  return renderTodayStrip(today) + renderRoutinesSection(today);
}

/* -------------------- MODAIS -------------------- */
export function openTaskModal(routineId, taskId = null, render = () => {}) {
  const routine = state.routines.find(item => item.id === routineId);
  if (!routine) return;

  const task = taskId ? routine.tasks.find(item => item.id === taskId) : null;
  const currentSync = task?.syncType ? `${task.syncType}|${task.syncTargetId || ''}` : '';

  const syncOptions = [
    `<option value="">— Nenhum vínculo —</option>`,
    `<option value="water|" ${currentSync === 'water|' ? 'selected' : ''}>Somar água (+500ml)</option>`,
    ...state.healthGroups.flatMap(group =>
      group.items.map(med =>
        `<option value="health|${esc(med.id)}" ${currentSync === `health|${med.id}` ? 'selected' : ''}>Saúde: ${esc(med.name)}</option>`
      )
    ),
    ...state.radar.map(entry =>
      `<option value="radar|${esc(entry.id)}" ${currentSync === `radar|${entry.id}` ? 'selected' : ''}>Radar: ${esc(entry.name)}</option>`
    ),
    ...state.diet.meals.map(meal =>
      `<option value="meal|${esc(meal.id)}" ${currentSync === `meal|${meal.id}` ? 'selected' : ''}>Refeição: ${esc(meal.name)}</option>`
    )
  ].join('');

  openModal(
    task ? 'Editar Tarefa' : 'Nova Tarefa',
    `
      <div class="field">
        <label class="label">Título</label>
        <input class="input" id="f-t-title" value="${esc(task ? task.title : '')}">
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Duração (segundos)</label>
          <input class="input" type="number" min="0" id="f-t-sec" value="${esc(task ? task.durationSec : 180)}">
        </div>
        <div class="field">
          <label class="label">Sincronizar com</label>
          <select class="select" id="f-t-sync">${syncOptions}</select>
        </div>
      </div>
      <div class="field">
        <label class="row small" style="cursor:pointer">
          <input type="checkbox" id="f-t-ess" ${task?.essential ? 'checked' : ''}>
          Essencial (visível no modo leve)
        </label>
      </div>
      <div class="field">
        <label class="label">Pré-tarefas (uma por linha)</label>
        <textarea class="textarea" id="f-t-pre">${esc(task ? (task.preTasks || []).map(x => x.text).join('\n') : '')}</textarea>
      </div>
      <div class="field">
        <label class="label">Subtarefas (uma por linha)</label>
        <textarea class="textarea" id="f-t-sub">${esc(task ? (task.subTasks || []).map(x => x.text).join('\n') : '')}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="f-save">Salvar</button>
    `
  );

  document.getElementById('f-save').onclick = () => {
    const title = document.getElementById('f-t-title').value.trim();
    if (!title) return toast('Informe o título.', 'amber');

    const [syncType, syncTargetId] = (document.getElementById('f-t-sync').value || '|').split('|');
    const payload = {
      title,
      durationSec: Math.max(0, Number(document.getElementById('f-t-sec').value) || 0),
      essential: document.getElementById('f-t-ess').checked,
      syncType: syncType || '',
      syncTargetId: syncTargetId || '',
      preTasks: parseLinesToSub(document.getElementById('f-t-pre').value, task?.preTasks),
      subTasks: parseLinesToSub(document.getElementById('f-t-sub').value, task?.subTasks)
    };

    if (task) Object.assign(task, payload);
    else routine.tasks.push({ id: uid('t'), done: false, ...payload });

    saveState();
    closeModal();
    render();
    toast('Tarefa salva!', 'emerald');
  };
}

function openRoutineModal(routine, render) {
  openModal(
    routine ? 'Editar Rotina' : 'Nova Rotina',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="fr-nm" value="${esc(routine ? routine.name : '')}" placeholder="Ex: Manhã">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fr-save">Salvar</button>
    `
  );

  document.getElementById('fr-save').onclick = () => {
    const name = document.getElementById('fr-nm').value.trim();
    if (!name) return;

    if (routine) {
      routine.name = name;
    } else {
      const id = uid('rt');
      state.routines.push({ id, name, emoji: '·', completedDate: null, tasks: [] });
      state.ui.activeRoutineId = id;
    }

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const findRoutine = (id) => state.routines.find(item => item.id === id);

const CLICK_ACTIONS = {
  'set-water': (el, render) => {
    const idx = Number(el.dataset.idx);
    state.tracker.waterBlocks = state.tracker.waterBlocks === idx ? idx - 1 : idx;
    safeBeep(520 + idx * 45, 0.08);
    saveState();
    render();
  },
  'water-step': (el, render) => {
    state.tracker.waterBlocks = Math.max(0, Math.min(6, state.tracker.waterBlocks + Number(el.dataset.delta)));
    saveState();
    render();
  },
  'tracker-toggle': (el, render) => {
    const date = el.dataset.date;
    const field = el.dataset.field;
    const entry = state.tracker.history[date] || {
      water: 0, routines: 0, meds: 0, meals: 0, workout: false, study: false
    };

    if (field === 'workout' || field === 'study') {
      entry[field] = !entry[field];
      if (date === todayISO() && field === 'workout') {
        state.tracker.workoutDoneDate = entry[field] ? date : null;
      }
    } else if (field === 'water') {
      entry.water = (entry.water || 0) >= 6 ? 0 : (entry.water || 0) + 3;
      if (entry.water > 6) entry.water = 6;
      if (date === todayISO()) state.tracker.waterBlocks = entry.water;
    } else if (field === 'meals') {
      entry.meals = (entry.meals || 0) >= 4 ? 0 : (entry.meals || 0) + 2;
    } else {
      entry[field] = (entry[field] || 0) >= 2 ? 0 : (entry[field] || 0) + 1;
    }

    state.tracker.history[date] = entry;
    persistRawState();
    render();
  },
  'toggle-low-battery': (_, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    saveState();
    render();
  },
  'routine-select': (el, render) => {
    state.ui.activeRoutineId = el.dataset.id;
    saveState();
    render();
  },
  'routine-toggle-complete': (el, render) => {
    const routine = findRoutine(el.dataset.id);
    if (!routine) return;

    const today = todayISO();
    const markDone = routine.completedDate !== today;
    routine.completedDate = markDone ? today : null;
    routine.tasks.forEach(task => {
      task.done = markDone;
      applyTaskSync(task, markDone);
    });

    saveState();
    render();
    toast(markDone ? 'Rotina concluída!' : 'Rotina desmarcada.', markDone ? 'emerald' : 'amber');
  },
  'routine-add': (_, render) => openRoutineModal(null, render),
  'routine-edit': (el, render) => openRoutineModal(findRoutine(el.dataset.id), render),
  'routine-del': (el, render) => {
    confirmModal('Excluir Rotina', 'Deseja excluir esta rotina e suas tarefas?', () => {
      state.routines = state.routines.filter(item => item.id !== el.dataset.id);
      if (state.ui.activeRoutineId === el.dataset.id) {
        state.ui.activeRoutineId = state.routines[0]?.id || '';
      }
      saveState();
      render();
    });
  },
  'task-toggle': (el, render) => {
    const task = findRoutine(el.dataset.rid)?.tasks.find(item => item.id === el.dataset.tid);
    if (!task) return;
    task.done = !task.done;
    applyTaskSync(task, task.done);
    saveState();
    render();
  },
  'task-expand': (el, render) => {
    state.ui.expandedTasks[el.dataset.tid] = !state.ui.expandedTasks[el.dataset.tid];
    render();
  },
  'task-add': (el, render) => openTaskModal(el.dataset.rid, null, render),
  'task-edit': (el, render) => openTaskModal(el.dataset.rid, el.dataset.tid, render),
  'task-del': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    if (!routine) return;
    routine.tasks = routine.tasks.filter(item => item.id !== el.dataset.tid);
    saveState();
    render();
  },
  'task-move': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    if (!routine) return;
    const fromIdx = routine.tasks.findIndex(item => item.id === el.dataset.tid);
    const toIdx = fromIdx + Number(el.dataset.dir);
    if (fromIdx >= 0 && toIdx >= 0 && toIdx < routine.tasks.length) {
      [routine.tasks[fromIdx], routine.tasks[toIdx]] = [routine.tasks[toIdx], routine.tasks[fromIdx]];
      saveState();
      render();
    }
  },
  'subtask-toggle': (el, render) => {
    const task = findRoutine(el.dataset.rid)?.tasks.find(item => item.id === el.dataset.tid);
    const subItem = task?.[el.dataset.kind]?.find(item => item.id === el.dataset.sid);
    if (!subItem) return;
    subItem.done = !subItem.done;
    saveState();
    render();
  }
};

export function handleRotinaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
