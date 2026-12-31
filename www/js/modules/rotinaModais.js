/**
 * Modais da Rotina: sono, refeições do dia, tarefa avulsa e editar rotina.
 */
import { state, saveState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  todayISO,
  toast
} from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { icon } from '../icons.js';
import { wellnessDay } from '../services/wellness.js';
import { addDays } from '../services/lifeModel.js';
import { parseTask, taskWhen } from '../services/standaloneTasks.js';
import { removeWithUndo } from './formKit.js';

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
  const today = todayISO();
  const goal = Math.max(4, Math.min(12, Number(state.tracker.sleepGoal) || 8));
  const logged = Math.max(0, Math.min(24, Number(state.tracker.sleepHours) || 0));
  // Sem registro hoje, começa pela última noite anotada.
  const last = Object.entries(state.tracker.history || {}).filter(([d, h]) => d < today && Number(h?.sleep) > 0).sort((x, y) => y[0].localeCompare(x[0]))[0];
  let cur = logged || Number(last?.[1].sleep) || 7.5;
  const fmtSleep = (h) => `${String(Number(h).toFixed(1)).replace(/\.0$/, '').replace('.', ',')}h`;
  const goalNow = () => Math.max(4, Math.min(12, Number(document.getElementById('slp-goal')?.value) || goal));

  openModal(
    'Quanto você dormiu?',
    `
      <div class="fill-chips slp-chips" data-tone="violet">
        ${[5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((h) => `<button type="button" class="fill-chip ${logged === h ? 'on' : ''}" data-slp-preset="${h}">${fmtSleep(h)}</button>`).join('')}
      </div>
      <div class="between mt-3" style="gap:8px">
        <button type="button" class="btn btn-icon" id="slp-dec" aria-label="Meia hora a menos">−</button>
        <strong class="mono" id="slp-val" style="font-size:24px">${fmtSleep(cur)}</strong>
        <button type="button" class="btn btn-icon" id="slp-inc" aria-label="Meia hora a mais">+</button>
      </div>
      <details class="vida-details mt-3">
        <summary><span class="small muted">Meta por noite</span><span class="tiny muted">${fmtSleep(goal)}</span></summary>
        <input class="input" type="number" inputmode="decimal" step="0.5" min="4" max="12" id="slp-goal" value="${goal}" aria-label="Meta de horas por noite">
      </details>
    `,
    `
      ${logged > 0 ? '<button type="button" class="btn btn-ghost" id="slp-clear">Limpar</button>' : ''}
      <button type="button" class="btn btn-primary" id="slp-save">Salvar ${fmtSleep(cur)}</button>
    `,
    { noAutoFocus: true }
  );

  const store = (hours) => {
    Object.assign(state.tracker, { sleepHours: hours, sleepGoal: goalNow() });
    haptic(hours ? 'success' : 'light');
    playSfx(hours ? 'check' : 'uncheck');
    saveState();
    closeModal();
    render();
    toast(hours ? `Sono anotado: ${fmtSleep(hours)}` : 'Registro de sono limpo.', hours ? 'emerald' : '');
  };
  const step = (delta) => {
    cur = Math.max(0.5, Math.min(16, Math.round((cur + delta) * 2) / 2));
    document.getElementById('slp-val').textContent = fmtSleep(cur);
    document.getElementById('slp-save').textContent = `Salvar ${fmtSleep(cur)}`;
    haptic('light');
  };
  document.getElementById('slp-dec').onclick = () => step(-0.5);
  document.getElementById('slp-inc').onclick = () => step(0.5);
  document.querySelectorAll('[data-slp-preset]').forEach((btn) => { btn.onclick = () => store(Number(btn.dataset.slpPreset)); });
  document.getElementById('slp-save').onclick = () => store(cur);
  const clear = document.getElementById('slp-clear');
  if (clear) clear.onclick = () => store(0);
}
/* -------------------- MODAL: REFEIÇÕES DE HOJE -------------------- */
export function openHojeMealsModal(render) {
  const meals = state.diet?.meals || [];
  openModal(
    'Refeições de hoje',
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
            <span class="tiny mono ${m.done ? 'primary bold' : 'dim'}">${m.done ? 'Feito' : 'Marcar'}</span>
          </button>
        `).join('') || `<p class="tiny muted">Nenhuma refeição configurada.</p>`}
      </div>
    `,
    `<button type="button" class="btn btn-sm btn-ghost" data-action="switch-tab" data-tab="02" id="hoje-meals-diet">Abrir Dieta</button>`,
    { noAutoFocus: true }
  );

  document.getElementById('hoje-meals-diet')?.addEventListener('click', () => closeModal());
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
/* -------------------- MODAL: TAREFA EM UM CAMPO SÓ -------------------- */
const TASK_TAGS = ['Pessoal', 'Trabalho', 'Casa', 'Saúde', 'Pets', 'Geral'];

/** Um campo basta: "dentista sexta 15h" já escolhe dia e hora. Os botões servem para conferir ou corrigir no toque. */
export function openStandaloneTaskModal(task = null, render = () => {}) {
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const body = () => document.getElementById('modal-body');
  const titleEl = () => document.getElementById('fst-title');
  const pick = (t) => ({ recurrence: t.recurrence || 'once', days: [...(t.days || [])], onlyDate: t.onlyDate || '', time: t.time || '' });
  let when = pick(task || {});
  let manual = !!task; // depois de um toque nos botões, o texto não muda mais a escolha
  let picking = false;

  const mode = () => {
    if (when.recurrence === 'daily' || when.recurrence === 'weekdays') return 'repete';
    if (when.recurrence !== 'today') return picking ? 'dia' : 'livre';
    if (picking) return 'dia';
    return when.onlyDate === today ? 'hoje' : when.onlyDate === tomorrow ? 'amanha' : 'dia';
  };

  const whenHtml = () => {
    const m = mode();
    const chip = (id, label) => `<button type="button" class="fill-chip ${m === id ? 'on' : ''}" data-when="${id}" aria-pressed="${m === id}">${label}</button>`;
    return `
      <div class="fill-chips">${chip('livre', 'Sem dia')}${chip('hoje', 'Hoje')}${chip('amanha', 'Amanhã')}${chip('dia', m === 'dia' && when.onlyDate ? taskWhen({ ...when, time: '' }, today) : 'Outro dia')}${chip('repete', 'Repetir')}</div>
      ${m === 'dia' ? `<input class="input" type="date" id="fst-date" value="${esc(when.onlyDate)}" aria-label="Dia">` : ''}
      ${m === 'repete' ? `<div class="task-days">${DAYS_PT.map((d) => { const on = when.recurrence === 'daily' || when.days.includes(d); return `<button type="button" class="task-day ${on ? 'on' : ''}" data-day="${d}" aria-pressed="${on}">${d}</button>`; }).join('')}</div>` : ''}
      ${m === 'livre' && !when.time ? '' : `<label class="task-time"><span class="small muted">Hora (opcional)</span><input class="input" type="time" id="fst-time" value="${esc(when.time)}"></label>`}`;
  };

  const paint = () => {
    const box = document.getElementById('fst-when');
    if (box) box.innerHTML = whenHtml();
  };

  /** Antes da primeira correção no toque, o que já foi entendido sai do texto. */
  const settle = () => {
    if (manual) return;
    manual = true;
    const got = parseTask(titleEl().value, today, nowMin());
    if (got.found) titleEl().value = got.title;
  };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

  openModal(
    task ? 'Editar tarefa' : 'Nova tarefa',
    `
      <div class="field">
        <input class="input" id="fst-title" aria-label="O que precisa fazer?" maxlength="200" autocomplete="off" enterkeyhint="done" value="${esc(task ? task.title : '')}" placeholder="${task ? 'O que precisa fazer?' : 'Ex: dentista sexta 15h'}">
      </div>
      <p class="tiny muted mb-2" id="fst-ok" role="status" hidden></p>
      <div id="fst-when" class="task-when" data-tone="emerald">${whenHtml()}</div>
      <details class="vida-details mt-3">
        <summary><span class="small muted">Etiqueta</span><span class="tiny muted" id="fst-tag-now">${esc(task?.tag || 'Pessoal')}</span></summary>
        <div class="fill-chips" data-tone="emerald">${TASK_TAGS.map((t) => `<button type="button" class="fill-chip ${(task?.tag || 'Pessoal') === t ? 'on' : ''}" data-tag="${t}" aria-pressed="${(task?.tag || 'Pessoal') === t}">${t}</button>`).join('')}</div>
      </details>
    `,
    `
      ${task ? '<button type="button" class="btn btn-ghost" id="fst-del">Apagar</button>' : '<button type="button" class="btn" id="fst-more">Salvar e outra</button>'}
      <button type="button" class="btn btn-primary" id="fst-save">Salvar</button>
    `
  );

  /** `again`: guarda e já deixa o campo pronto para a próxima, com o teclado aberto. */
  const save = (again = false) => {
    const typed = titleEl().value.trim();
    if (!typed) { toast('Escreva o que precisa fazer.', 'amber'); titleEl().focus(); return; }
    const got = manual ? null : parseTask(typed, today, nowMin());
    const w = got?.found ? pick(got) : when;
    if (w.recurrence === 'today' && !w.onlyDate) { toast('Escolha o dia.', 'amber'); return; }
    if (w.recurrence === 'weekdays' && !w.days.length) { toast('Escolha pelo menos um dia da semana.', 'amber'); return; }
    const payload = { title: got?.found ? got.title : typed, tag: document.querySelector('#modal-body [data-tag].on')?.dataset.tag || 'Pessoal', ...w };
    state.standaloneTasks = state.standaloneTasks || [];
    if (task) Object.assign(task, payload);
    else state.standaloneTasks.unshift({ id: uid('st'), done: false, completedDate: '', ...payload });

    haptic('light');
    playSfx('pop');
    saveState();
    if (!again) closeModal();
    render();
    if (again) {
      titleEl().value = '';
      when = pick({});
      manual = false;
      picking = false;
      paint();
      titleEl().focus();
    }
    const label = taskWhen(w, today);
    if (again) {
      const ok = document.getElementById('fst-ok');
      ok.hidden = false;
      ok.textContent = `Guardada: ${payload.title}${label ? ` · ${label}` : ''}`;
      return;
    }
    toast(task ? 'Tarefa salva.' : `Tarefa criada${label ? `: ${label}` : ''}.`, 'emerald');
  };

  body().onclick = (e) => {
    const el = e.target.closest('[data-when], [data-day], [data-tag]');
    if (!el) return;
    haptic('light');
    playSfx('click');
    if (el.dataset.tag) {
      document.querySelectorAll('#modal-body [data-tag]').forEach((b) => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', String(b === el)); });
      document.getElementById('fst-tag-now').textContent = el.dataset.tag;
      return;
    }
    if (el.dataset.day) {
      settle();
      const cur = when.recurrence === 'daily' ? DAYS_PT : when.days;
      const days = DAYS_PT.filter((d) => (d === el.dataset.day ? !cur.includes(d) : cur.includes(d)));
      Object.assign(when, days.length === 7 ? { recurrence: 'daily', days: [] } : { recurrence: 'weekdays', days });
      paint();
      return;
    }
    const to = el.dataset.when;
    // "Sem dia" desfaz a leitura: o texto fica como foi escrito.
    if (to === 'livre') manual = true; else settle();
    picking = to === 'dia';
    if (to === 'livre') when = pick({});
    else if (to === 'repete') { if (mode() !== 'repete') Object.assign(when, { recurrence: 'daily', days: [], onlyDate: '' }); }
    else Object.assign(when, { recurrence: 'today', days: [], onlyDate: to === 'hoje' ? today : to === 'amanha' ? tomorrow : when.onlyDate });
    paint();
    if (to === 'dia' && !when.onlyDate) document.getElementById('fst-date')?.focus();
  };
  body().onchange = (e) => {
    if (e.target.id !== 'fst-date' && e.target.id !== 'fst-time') return;
    settle();
    if (e.target.id === 'fst-time') when.time = e.target.value;
    else { Object.assign(when, { recurrence: 'today', days: [], onlyDate: e.target.value }); paint(); }
  };
  titleEl().oninput = () => {
    if (manual) return;
    const next = pick(parseTask(titleEl().value, today, nowMin()));
    if (JSON.stringify(next) === JSON.stringify(when)) return;
    when = next;
    paint();
  };
  titleEl().onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } };
  document.getElementById('fst-save').onclick = () => save();
  const more = document.getElementById('fst-more');
  if (more) more.onclick = () => save(true);
  const del = document.getElementById('fst-del');
  if (del) del.onclick = () => { closeModal(); removeWithUndo(state.standaloneTasks, task, render); };
}
/* -------------------- MODAIS DE TAREFA & ROTINA -------------------- */

export function openRoutineModal(routine, render) {
  let isEssential = routine ? routine.essential !== false : true;
  let scheduleMode = routine?.scheduleMode || 'daily';
  let scheduleDays = Array.isArray(routine?.scheduleDays) ? [...routine.scheduleDays] : ['Seg', 'Qua', 'Sex'];
  let weeklyTarget = Math.max(1, Math.min(7, Number(routine?.weeklyTarget) || 3));

  const renderFreqHtml = () => {
    const modeBtns = [
      ['daily', 'Todo dia'],
      ['days', 'Dias fixos'],
      ['weekly', 'X vezes/sem']
    ].map(([id, lbl]) => `<button type="button" class="fill-chip ${scheduleMode === id ? 'on' : ''}" data-fr-mode="${id}" aria-pressed="${scheduleMode === id}">${lbl}</button>`).join('');
    const daysHtml = scheduleMode === 'days'
      ? `<div class="task-days mt-2">${DAYS_PT.map((d) => {
          const on = scheduleDays.includes(d);
          return `<button type="button" class="task-day ${on ? 'on' : ''}" data-fr-day="${d}" aria-pressed="${on}">${d}</button>`;
        }).join('')}</div>`
      : '';
    const weeklyHtml = scheduleMode === 'weekly'
      ? `<div class="between mt-2" style="gap:8px">
          <span class="small muted">Meta por semana</span>
          <div class="row" style="gap:6px">
            ${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" class="btn btn-xs ${weeklyTarget === n ? 'btn-primary' : 'btn-ghost'}" data-fr-target="${n}" aria-pressed="${weeklyTarget === n}">${n}×</button>`).join('')}
          </div>
        </div>`
      : '';
    return `<div class="fill-chips" data-tone="amber">${modeBtns}</div>${daysHtml}${weeklyHtml}`;
  };

  openModal(
    routine ? 'Editar rotina' : 'Nova rotina',
    `
      <div class="field">
        <input class="input" id="fr-nm" maxlength="60" enterkeyhint="done" value="${esc(routine ? routine.name : '')}" placeholder="Nome. Ex: Depois do trabalho" aria-label="Nome da rotina">
      </div>
      <label class="task-time mb-2"><span class="small muted">Lembrete (opcional)</span><input class="input" type="time" id="fr-time" value="${esc(routine ? (routine.reminderTime || '') : '')}"></label>
      <div class="mt-3">
        <span class="label">Importância</span>
        <div class="fill-chips" data-tone="amber">
          <button type="button" class="fill-chip ${isEssential ? 'on' : ''}" data-fr-ess="1" aria-pressed="${isEssential}">Essencial</button>
          <button type="button" class="fill-chip ${!isEssential ? 'on' : ''}" data-fr-ess="0" aria-pressed="${!isEssential}">Opcional</button>
        </div>
      </div>
      <div class="mt-3">
        <span class="label">Frequência</span>
        <div id="fr-freq">${renderFreqHtml()}</div>
      </div>
    `,
    `
      <button type="button" class="btn btn-primary" id="fr-save">${routine ? 'Salvar' : 'Criar'}</button>
    `
  );

  const body = document.getElementById('modal-body');
  if (body) {
    body.onclick = (e) => {
      const essBtn = e.target.closest('[data-fr-ess]');
      if (essBtn) {
        isEssential = essBtn.dataset.frEss === '1';
        body.querySelectorAll('[data-fr-ess]').forEach((b) => {
          const on = (b.dataset.frEss === '1') === isEssential;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        haptic('light');
        return;
      }
      const modeBtn = e.target.closest('[data-fr-mode]');
      if (modeBtn) {
        scheduleMode = modeBtn.dataset.frMode;
        const freq = document.getElementById('fr-freq');
        if (freq) freq.innerHTML = renderFreqHtml();
        haptic('light');
        return;
      }
      const dayBtn = e.target.closest('[data-fr-day]');
      if (dayBtn) {
        const d = dayBtn.dataset.frDay;
        scheduleDays = scheduleDays.includes(d)
          ? scheduleDays.filter((x) => x !== d)
          : DAYS_PT.filter((x) => x === d || scheduleDays.includes(x));
        const freq = document.getElementById('fr-freq');
        if (freq) freq.innerHTML = renderFreqHtml();
        haptic('light');
        return;
      }
      const targetBtn = e.target.closest('[data-fr-target]');
      if (targetBtn) {
        weeklyTarget = Number(targetBtn.dataset.frTarget) || 3;
        const freq = document.getElementById('fr-freq');
        if (freq) freq.innerHTML = renderFreqHtml();
        haptic('light');
      }
    };
  }

  document.getElementById('fr-nm').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) document.getElementById('fr-save').click(); };
  document.getElementById('fr-save').onclick = () => {
    const name = document.getElementById('fr-nm').value.trim();
    if (!name) { toast('Escreva um nome.', 'amber'); return; }
    const reminderTime = document.getElementById('fr-time').value.trim();
    const meta = {
      essential: isEssential,
      scheduleMode,
      scheduleDays: scheduleMode === 'days' ? scheduleDays : [],
      weeklyTarget
    };

    if (routine) {
      Object.assign(routine, { name, reminderTime, ...meta });
    } else {
      const id = uid('rt');
      state.routines.push({ id, name, reminderTime, completedDate: null, completedDates: [], tasks: [], ...meta });
      // Já abre na tela dos passos: rotina vazia não serve para nada.
      Object.assign(state.ui, { activeRoutineId: id, openRoutineDetailId: id });
    }

    saveState();
    closeModal();
    render();
    if (!routine) document.getElementById('rt-quick')?.focus();
  };
}
