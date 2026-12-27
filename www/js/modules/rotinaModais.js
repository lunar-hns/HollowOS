/**
 * Modais da Rotina: sono, refeições do dia, tarefa avulsa e editar rotina.
 */
import { state, saveState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  todayISO,
  todayDayPT,
  fmtShortDate,
  toast
} from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { icon } from '../icons.js';
import { wellnessDay } from '../services/wellness.js';

/* -------------------- ATALHOS DO BOTÃO + NA TELA INICIAL -------------------- */
const QUICK_ACTIONS = [
  { id: 'tarefa', action: 'standalone-task-add', label: 'Nova tarefa', ico: 'check', tone: 'accent' },
  { id: 'sono', action: 'sleep-log-open', label: 'Registrar sono', ico: 'moon', tone: 'violet' },
  { id: 'agua', action: 'water-quick-inc', label: '+500 ml de água', ico: 'droplet', tone: 'cyan' },
  { id: 'nota', action: 'diary-add', label: 'Nova nota', ico: 'notebook', tone: 'rose' },
  { id: 'gastei', action: 'dinheiro-novo', label: 'Gastei', ico: 'wallet', tone: 'amber', dataset: { type: 'saida' } },
  { id: 'recebi', action: 'dinheiro-novo', label: 'Recebi', ico: 'barChart', tone: 'accent', dataset: { type: 'entrada' } },
  { id: 'humor', action: 'quick-mood', label: 'Humor', ico: 'heart', tone: 'rose' },
  { id: 'foco', action: 'study-open-session', label: 'Sessão de foco', ico: 'play', tone: 'accent' },
  { id: 'mercado', action: 'shop-add', label: 'Item de mercado', ico: 'bag', tone: 'violet' },
  { id: 'evento', action: 'ev-add', label: 'Novo evento', ico: 'calendar', tone: 'cyan' },
  { id: 'peso', action: 'saude-measure', label: 'Peso', ico: 'activity', tone: 'amber' }
];
const QUICK_MAX = 4;
const QUICK_DEFAULT = ['tarefa', 'sono', 'agua', 'nota'];

function quickIds() {
  const saved = state.ui.quickActions;
  if (!Array.isArray(saved)) return QUICK_DEFAULT;
  return saved.filter((id) => QUICK_ACTIONS.some((a) => a.id === id)).slice(0, QUICK_MAX);
}

/** Itens do botão + na tela inicial: os escolhidos pela pessoa e, por último, a porta para trocar. */
export function homeQuickActions() {
  return [
    ...quickIds().map((id) => QUICK_ACTIONS.find((a) => a.id === id)),
    { action: 'fill-open', label: 'Preencher aos poucos', ico: 'sparkles', tone: 'violet' },
    { action: 'quick-edit', label: 'Trocar atalhos', ico: 'edit', tone: 'accent' }
  ];
}

export function openQuickActionsModal(render = () => {}) {
  const picked = quickIds();
  openModal('Atalhos do botão +', `
    <p class="small muted mb-3">Até ${QUICK_MAX}, na ordem em que você tocar.</p>
    <div class="quick-grid">
      ${QUICK_ACTIONS.map((a) => {
        const pos = picked.indexOf(a.id) + 1;
        return `
        <button type="button" class="quick-opt ${pos ? 'on' : ''}" data-quick="${a.id}" aria-pressed="${pos > 0}">
          ${icon(a.ico, 16)}<span class="flex-1">${a.label}</span>${pos ? `<span class="mono tiny">${pos}</span>` : ''}
        </button>`;
      }).join('')}
    </div>`,
  '<button type="button" class="btn btn-primary" data-action="close-modal">Pronto</button>', { noAutoFocus: true, preserveScroll: true });
  document.querySelectorAll('#modal-body [data-quick]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.quick;
      const cur = quickIds();
      if (!cur.includes(id) && cur.length >= QUICK_MAX) { toast(`Tire um para colocar outro (até ${QUICK_MAX}).`, 'amber'); return; }
      state.ui.quickActions = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      haptic('light');
      playSfx('click');
      saveState();
      render();
      openQuickActionsModal(render);
      document.querySelector(`#modal-body [data-quick="${id}"]`)?.focus({ preventScroll: true });
    };
  });
}

/* -------------------- MODAL: HUMOR DE AGORA -------------------- */
export function openMoodModal() {
  const { mood } = wellnessDay(state, todayISO());
  openModal('Seu humor agora', `
    <div class="list-stack">
      ${['Ótimo', 'Bom', 'Neutro', 'Baixo', 'Péssimo'].map((name, i) => `
        <button type="button" class="quick-opt ${mood === 5 - i ? 'on' : ''}" data-action="wl-set" data-field="mood" data-v="${5 - i}" aria-pressed="${mood === 5 - i}">${name}</button>`).join('')}
    </div>`, '', { noAutoFocus: true });
  document.querySelectorAll('#modal-body [data-field="mood"]').forEach((el) => { el.onclick = () => setTimeout(closeModal, 0); });
}

/* -------------------- MODAL: REGISTRAR SONO DO DIA -------------------- */
export function openSleepModal(render = () => {}) {
  const goal = Math.max(4, Math.min(12, Number(state.tracker.sleepGoal) || 8));
  let cur = Math.max(0, Math.min(24, Number(state.tracker.sleepHours) || 0));
  if (cur === 0) cur = 7.5;

  const fmtSleep = (h) => `${String(Number(h).toFixed(1)).replace(/\.0$/, '')}h`;
  const presets = [5, 6, 7, 7.5, 8, 9];

  openModal(
    'Sono de Hoje',
    `
      <div class="col" style="gap:12px">
        <div class="sleep-hero-box">
          <div class="tiny mono dim">HORAS DORMIDAS</div>
          <div class="row" style="justify-content:center;gap:14px;margin:8px 0">
            <button type="button" class="btn btn-sm btn-ghost" id="slp-dec" aria-label="Diminuir 30 min">−0,5h</button>
            <strong class="mono primary" id="slp-val" style="font-size:32px;min-width:86px;text-align:center">${fmtSleep(cur)}</strong>
            <button type="button" class="btn btn-sm btn-ghost" id="slp-inc" aria-label="Aumentar 30 min">+0,5h</button>
          </div>
          <div class="tiny muted" id="slp-status">Meta: ${fmtSleep(goal)}</div>
        </div>

        <div>
          <div class="label mb-1">Atalhos rápidos</div>
          <div class="row-wrap" style="gap:6px">
            ${presets.map(h => `
              <button type="button" class="btn btn-xs ${cur === h ? 'btn-cyan' : 'btn-ghost'}" data-slp-preset="${h}">${fmtSleep(h)}</button>
            `).join('')}
          </div>
        </div>

        <div class="field mb-0">
          <label class="label">Meta diária de sono (horas)</label>
          <input class="input" type="number" step="0.5" min="4" max="12" id="slp-goal" value="${goal}">
        </div>
      </div>
    `,
    `
      ${Number(state.tracker.sleepHours) > 0 ? `<button type="button" class="btn btn-xs btn-ghost" id="slp-clear">Zerar</button>` : ''}
      <button type="button" class="btn btn-primary" id="slp-save">Salvar Sono</button>
    `,
    { noAutoFocus: true }
  );

  const syncUi = () => {
    const valEl = document.getElementById('slp-val');
    const stEl = document.getElementById('slp-status');
    const gNow = Math.max(4, Math.min(12, Number(document.getElementById('slp-goal')?.value) || goal));
    if (valEl) valEl.textContent = fmtSleep(cur);
    if (stEl) {
      const pct = Math.min(100, Math.round((cur / gNow) * 100));
      stEl.textContent = cur >= gNow
        ? `Meta atingida ✓ (${pct}%)`
        : `${pct}% da meta de ${fmtSleep(gNow)}`;
    }
    document.querySelectorAll('[data-slp-preset]').forEach(b => {
      const on = Number(b.dataset.slpPreset) === cur;
      b.classList.toggle('btn-cyan', on);
      b.classList.toggle('btn-ghost', !on);
    });
  };

  syncUi();

  document.getElementById('slp-dec').onclick = () => {
    cur = Math.max(0.5, Math.round((cur - 0.5) * 2) / 2);
    haptic('light');
    syncUi();
  };
  document.getElementById('slp-inc').onclick = () => {
    cur = Math.min(16, Math.round((cur + 0.5) * 2) / 2);
    haptic('light');
    syncUi();
  };
  document.querySelectorAll('[data-slp-preset]').forEach(btn => {
    btn.onclick = () => {
      cur = Number(btn.dataset.slpPreset) || 7.5;
      haptic('light');
      syncUi();
    };
  });
  document.getElementById('slp-goal')?.addEventListener('input', syncUi);

  const clrBtn = document.getElementById('slp-clear');
  if (clrBtn) {
    clrBtn.onclick = () => {
      state.tracker.sleepHours = 0;
      saveState();
      closeModal();
      render();
      toast('Registro de sono limpo.', '');
    };
  }

  document.getElementById('slp-save').onclick = () => {
    const gNow = Math.max(4, Math.min(12, Number(document.getElementById('slp-goal')?.value) || 8));
    state.tracker.sleepHours = cur;
    state.tracker.sleepGoal = gNow;
    haptic('success');
    playSfx('check');
    saveState();
    closeModal();
    render();
    toast(`Sono registrado: ${fmtSleep(cur)}`, 'emerald');
  };
}
export function openHojeMealsModal(render) {
  const meals = state.diet?.meals || [];
  openModal(
    'Refeições de Hoje',
    `
      <div class="col" style="gap:8px">
        ${meals.map(m => `
          <button
            type="button"
            class="session-routine-hero-btn ${m.done ? 'is-done' : ''}"
            style="${m.done ? 'opacity:0.72;border-color:var(--accent-line)' : ''}"
            data-hoje-meal="${esc(m.id)}"
          >
            <span class="chk ${m.done ? 'on' : ''}" aria-hidden="true">${m.done ? '✓' : ''}</span>
            <span class="col flex-1" style="gap:1px;min-width:0;text-align:left">
              <strong class="small trunc-1 ${m.done ? 'strike' : ''}">${esc(m.name)}</strong>
              <span class="tiny dim">${esc(m.time || '')}</span>
            </span>
            <span class="tiny mono ${m.done ? 'primary bold' : 'dim'}">${m.done ? 'Concluído ✓' : 'Marcar'}</span>
          </button>
        `).join('') || `<p class="tiny muted">Nenhuma refeição configurada.</p>`}
      </div>
    `,
    `<button type="button" class="btn btn-sm btn-ghost" data-action="switch-tab" data-tab="02" onclick="document.getElementById('modal-backdrop')?.classList.add('hidden')">Abrir Dieta ↗</button>`,
    { noAutoFocus: true }
  );

  document.querySelectorAll('[data-hoje-meal]').forEach(btn => {
    btn.onclick = () => {
      const meal = (state.diet?.meals || []).find(x => x.id === btn.dataset.hojeMeal);
      if (!meal) return;
      meal.done = !meal.done;
      haptic(meal.done ? 'success' : 'light');
      playSfx(meal.done ? 'task_complete' : 'toggle_off');
      saveState();
      render();
      openHojeMealsModal(render);
    };
  });
}
/* -------------------- MODAL: ENCAIXAR ITEM EM ROTINA (SEMPRE / DIAS / SÓ HOJE) -------------------- */
/* -------------------- MODAL: TAREFA FORA DA ROTINA (COM RECORRÊNCIA) -------------------- */
export function openStandaloneTaskModal(task = null, render = () => {}) {
  const rec = task?.recurrence || 'once';
  const curDays = Array.isArray(task?.days) ? task.days : [];
  const todayDay = todayDayPT();
  const tags = ['Pessoal', 'Trabalho', 'Casa', 'Saúde', 'Pets', 'Geral'];

  openModal(
    task ? 'Editar Tarefa' : 'Nova Tarefa',
    `
      <div class="field">
        <label class="label">O que precisa fazer?</label>
        <input class="input" id="fst-title" value="${esc(task ? task.title : '')}" placeholder="Ex: Pagar boleto, Regar plantas, Ligar para clínica">
      </div>
      <div class="grid-2">
        <div class="field mb-0">
          <label class="label">Recorrência</label>
          <select class="select" id="fst-rec">
            <option value="once" ${rec === 'once' ? 'selected' : ''}>Até concluir (avulsa)</option>
            <option value="today" ${rec === 'today' ? 'selected' : ''}>Só hoje (${fmtShortDate(todayISO())})</option>
            <option value="daily" ${rec === 'daily' ? 'selected' : ''}>Todos os dias</option>
            <option value="weekdays" ${rec === 'weekdays' ? 'selected' : ''}>Dias da semana</option>
          </select>
        </div>
        <div class="field mb-0">
          <label class="label">Tag</label>
          <select class="select" id="fst-tag">
            ${tags.map(tg => `<option value="${tg}" ${(task?.tag || 'Pessoal') === tg ? 'selected' : ''}>${tg}</option>`).join('')}
          </select>
        </div>
      </div>
      <div id="fst-days-box" class="col mt-3 ${rec === 'weekdays' ? '' : 'hidden'}" style="gap:6px">
        <label class="label mb-0">Repetir nestes dias</label>
        <div class="row-wrap">
          ${DAYS_PT.map(d => `
            <label class="btn btn-xs btn-ghost" style="cursor:pointer;gap:5px">
              <input type="checkbox" class="fst-day-chk" value="${d}" ${(curDays.length ? curDays.includes(d) : d === todayDay) ? 'checked' : ''}>
              ${d}
            </label>
          `).join('')}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fst-save">Salvar</button>
    `
  );

  const recSel = document.getElementById('fst-rec');
  const daysBox = document.getElementById('fst-days-box');
  if (recSel && daysBox) {
    recSel.onchange = () => daysBox.classList.toggle('hidden', recSel.value !== 'weekdays');
  }

  const save = () => {
    const title = document.getElementById('fst-title').value.trim();
    if (!title) return toast('Informe o título da tarefa.', 'amber');
    const recurrence = document.getElementById('fst-rec').value;
    const tag = document.getElementById('fst-tag').value;
    const days = recurrence === 'weekdays'
      ? Array.from(document.querySelectorAll('.fst-day-chk:checked')).map(c => c.value)
      : [];
    if (recurrence === 'weekdays' && !days.length) {
      return toast('Escolha pelo menos um dia da semana.', 'amber');
    }

    const payload = {
      title,
      tag,
      recurrence,
      days,
      onlyDate: recurrence === 'today' ? todayISO() : ''
    };

    state.standaloneTasks = state.standaloneTasks || [];
    if (task) {
      Object.assign(task, payload);
    } else {
      state.standaloneTasks.unshift({
        id: uid('st'),
        done: false,
        completedDate: '',
        ...payload
      });
    }

    haptic('light');
    playSfx('pop');
    saveState();
    closeModal();
    render();
    toast(task ? 'Tarefa atualizada!' : 'Tarefa adicionada!', 'emerald');
  };

  document.getElementById('fst-save').onclick = save;
  document.getElementById('fst-title').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') save();
  });
}
/* -------------------- MODAIS DE TAREFA & ROTINA -------------------- */

export function openRoutineModal(routine, render) {
  openModal(
    routine ? 'Editar Rotina' : 'Nova Rotina',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="fr-nm" value="${esc(routine ? routine.name : '')}" placeholder="Ex: Manhã, Skincare, Pós-Trabalho">
      </div>
      <div class="field mb-0">
        <label class="label">Horário de notificação (opcional)</label>
        <input class="input" type="time" id="fr-time" value="${esc(routine ? (routine.reminderTime || '') : '')}">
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
    const reminderTime = document.getElementById('fr-time').value.trim();

    if (routine) {
      routine.name = name;
      routine.reminderTime = reminderTime;
    } else {
      const id = uid('rt');
      state.routines.push({ id, name, reminderTime, completedDate: null, tasks: [] });
      state.ui.activeRoutineId = id;
    }

    saveState();
    closeModal();
    render();
  };
}
