import { state, saveState, persistRawState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  todayISO,
  todayDayPT,
  isoDaysAgo,
  diffDaysFromToday,
  fmtShortDate,
  fmtDurationShort,
  fmtMinutesHours,
  plural,
  toast,
  toastUndo,
  parseLinesToSub,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, confirmModal, openActionSheet } from '../ui.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { applyTaskSync, syncLabel } from '../services/sync.js';
import { icon } from '../icons.js';
import { renderSwipeRow } from '../services/swipe.js';
import {
  LOC_META,
  STUDY_MODES,
  getWorkoutModalityLabel,
  isTaskActiveToday,
  resolveItemRoutineAssignment,
  getTodayDynamicItems,
  getRoutedItemsForRoutine
} from '../services/sessionBuilders.js';

/* -------------------- HELPER: SCORE DE CONSISTÊNCIA DIÁRIO -------------------- */
function calcDayScore(dateIso) {
  const h = state.tracker.history?.[dateIso];
  if (!h) return 0;
  let pts = 0;
  if ((h.water || 0) >= 6) pts += 20;
  else if ((h.water || 0) >= 3) pts += 10;
  if ((h.routines || 0) >= 2) pts += 25;
  else if ((h.routines || 0) >= 1) pts += 12;
  const totalMeds = h.medsTotal || state.healthGroups.reduce((s, g) => s + g.items.length, 0);
  if (totalMeds > 0 && (h.meds || 0) >= totalMeds) pts += 15;
  else if ((h.meds || 0) > 0) pts += 8;
  if ((h.meals || 0) >= 3) pts += 15;
  else if ((h.meals || 0) > 0) pts += 7;
  if (h.workout) pts += 15;
  if (h.study) pts += 10;
  return Math.min(100, pts);
}

function calcCurrentStreak() {
  let streak = 0;
  let offset = calcDayScore(todayISO()) >= 25 ? 0 : 1;
  while (offset < 90 && calcDayScore(isoDaysAgo(offset)) >= 25) {
    streak++;
    offset++;
  }
  return streak;
}

/* -------------------- HELPERS: TAREFAS AVULSAS / RECORRENTES (FORA DA ROTINA) -------------------- */
function isStandaloneTaskDoneToday(task, today) {
  if (!task) return false;
  if (task.recurrence === 'daily' || task.recurrence === 'weekdays') {
    return task.completedDate === today;
  }
  return !!task.done;
}

function isStandaloneTaskActiveToday(task, dayKey, today) {
  if (!task) return false;
  const rec = task.recurrence || 'once';
  if (rec === 'daily') return true;
  if (rec === 'weekdays') return Array.isArray(task.days) && task.days.includes(dayKey);
  if (rec === 'today') return task.onlyDate === today;
  // 'once': fica ativa até concluir; se concluída hoje, aparece no olhinho
  if (!task.done) return true;
  return task.completedDate === today;
}

function standaloneRecurrenceLabel(task) {
  const rec = task.recurrence || 'once';
  if (rec === 'daily') return 'Todos os dias';
  if (rec === 'weekdays') return (task.days && task.days.length) ? task.days.join('/') : 'Semanal';
  if (rec === 'today') return 'Só hoje';
  return 'Avulsa';
}

function renderStandaloneTaskRow(task, doneToday) {
  const recLbl = standaloneRecurrenceLabel(task);
  const metaParts = [
    `<span class="primary">${esc(recLbl)}</span>`,
    task.tag ? `<span>${esc(task.tag)}</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return renderSwipeRow({
    id: task.id,
    cls: doneToday ? 'is-done' : '',
    surfaceAttrs: `data-action="standalone-task-toggle" data-id="${esc(task.id)}" role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${doneToday ? 'on' : ''}" aria-hidden="true">${doneToday ? '✓' : ''}</span>`,
    titleHtml: esc(task.title),
    metaHtml: metaParts,
    showMoreAlways: true,
    rightSwipe: {
      label: doneToday ? 'Desfazer' : 'Feito',
      ico: 'check',
      tone: 'accent',
      action: 'standalone-task-toggle',
      attrs: { id: task.id }
    },
    leftActions: [
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'standalone-task-edit', attrs: { id: task.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'standalone-task-del', attrs: { id: task.id } }
    ]
  });
}

function renderDynamicTaskRow(it, isDone = false) {
  const isNavItem = it.kind === 'study' || it.kind === 'news';
  const isSessionBtn = it.kind === 'workout';
  const actionName = it.kind === 'med'
    ? 'med-toggle'
    : it.kind === 'maint'
      ? 'radar-toggle'
      : it.kind === 'meal'
        ? 'meal-toggle'
        : it.kind === 'hobby'
          ? 'hobby-log-min'
          : it.kind === 'study'
            ? 'switch-tab'
            : it.kind === 'news'
              ? 'routine-sub'
              : it.action;

  const attrsObj = it.kind === 'med'
    ? { gid: it.gid, id: it.refId }
    : it.kind === 'maint' || it.kind === 'meal'
      ? { id: it.refId }
      : it.kind === 'hobby'
        ? { id: it.refId, min: '15' }
        : it.kind === 'study'
          ? { tab: '03' }
          : it.kind === 'news'
            ? { sub: 'noticias' }
            : {};

  const attrStr = Object.entries(attrsObj)
    .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
    .join(' ');

  return renderSwipeRow({
    id: `${isDone ? 'done_' : ''}${it.itemKey}`,
    cls: isDone ? 'is-done' : '',
    surfaceAttrs: `data-action="${esc(actionName)}" ${attrStr} role="button" tabindex="0"`,
    leadingHtml: isDone
      ? `<span class="chk on" aria-hidden="true">✓</span>`
      : (isSessionBtn
          ? `<span class="chk" aria-hidden="true">${icon('play', 11)}</span>`
          : (isNavItem
              ? `<span class="chk" aria-hidden="true">${icon(it.kind === 'news' ? 'globe' : 'book', 11)}</span>`
              : `<span class="chk" aria-hidden="true"></span>`)),
    titleHtml: esc(it.title),
    metaHtml: `<span class="${it.warn && !isDone ? 'amber' : 'primary'}">${esc(it.tag)}</span>${it.meta ? `<span class="meta-sep">·</span><span>${esc(it.meta)}</span>` : ''}`,
    trailingHtml: (!isDone && it.actionLabel) ? `<span class="tiny mono primary">${esc(it.actionLabel)}</span>` : '',
    rightSwipe: {
      label: isDone ? 'Reabrir' : (isNavItem ? 'Abrir' : (isSessionBtn ? 'Iniciar' : 'Feito')),
      ico: isNavItem ? 'chevronRight' : (isSessionBtn && !isDone ? 'play' : 'check'),
      tone: 'accent',
      action: actionName,
      attrs: attrsObj
    },
    showDesktopMore: false
  });
}

/* -------------------- PAINEL DE TAREFAS (COM ALERTAS ESTILO DIGIMON, SEM ÁGUA/SONO/TREINO/DIETA) -------------------- */
function getEligibleDynamicTasks(dayKey, today) {
  // Inclui tudo (mesmo se estiver em rotina), mas EXCLUI água, sono, treino e dieta (já estão no widget Hoje)
  return getTodayDynamicItems(dayKey, today).filter(
    it => it.kind !== 'workout' && it.kind !== 'meal'
  );
}

function renderCareAlertsStrip(pendingDynamic, nextProjectActions) {
  const medsPending = pendingDynamic.filter(i => i.kind === 'med');
  const maintPending = pendingDynamic.filter(i => i.kind === 'maint');
  const studyPending = pendingDynamic.filter(i => i.kind === 'study' || i.kind === 'hobby');
  const newsPending = pendingDynamic.filter(i => i.kind === 'news');

  const bubbles = [];
  if (medsPending.length) {
    bubbles.push({
      ico: 'heart',
      label: 'Saúde',
      count: medsPending.length,
      tone: 'rose',
      attrs: `data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="cuidados"`
    });
  }
  if (maintPending.length) {
    bubbles.push({
      ico: 'shield',
      label: 'Cuidados',
      count: maintPending.length,
      tone: 'amber',
      attrs: `data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="cuidados"`
    });
  }
  if (studyPending.length) {
    bubbles.push({
      ico: 'book',
      label: 'Estudo',
      count: studyPending.length,
      tone: 'cyan',
      attrs: `data-action="switch-tab" data-tab="03"`
    });
  }
  if (newsPending.length) {
    bubbles.push({
      ico: 'globe',
      label: 'Notícias',
      count: newsPending.length,
      tone: 'violet',
      attrs: `data-action="routine-sub" data-sub="noticias"`
    });
  }
  if (nextProjectActions.length) {
    bubbles.push({
      ico: 'folder',
      label: 'Projetos',
      count: nextProjectActions.length,
      tone: 'accent',
      attrs: `data-action="switch-tab" data-tab="06"`
    });
  }

  if (!bubbles.length) return '';

  return `
    <div class="care-alerts-strip" role="region" aria-label="Avisos pendentes">
      ${bubbles.map(b => `
        <button type="button" class="care-bubble tone-${b.tone}" ${b.attrs} title="${esc(b.label)} (${b.count})">
          <span class="care-bubble-ico">${icon(b.ico, 14)}</span>
          <span class="care-bubble-cnt">${b.count}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function renderOutOfRoutineRadar(today) {
  const dayKey = todayDayPT();
  const allDynamic = getEligibleDynamicTasks(dayKey, today);
  const showDone = !!state.ui.showCompletedTasksToday;

  // Tarefas avulsas / recorrentes
  const activeStandalone = (state.standaloneTasks || []).filter(t => isStandaloneTaskActiveToday(t, dayKey, today));
  const pendingStandalone = activeStandalone.filter(t => !isStandaloneTaskDoneToday(t, today));
  const doneStandalone = activeStandalone.filter(t => isStandaloneTaskDoneToday(t, today));

  const filteredPending = allDynamic.filter(it => !it.done);
  const unroutedDone = allDynamic.filter(it => !!it.done);

  // Próximas ações de projetos rastreados pelo sino (opt-in)
  const nextProjectActions = [];
  const doneProjectActionsToday = [];
  (state.projects || []).filter(p => p.status === 'Ativo' && !!p.tracked).forEach(p => {
    let addedNext = false;
    for (const ms of (p.milestones || [])) {
      for (const t of (ms.tasks || [])) {
        if (!t.done && !addedNext) {
          nextProjectActions.push({ pid: p.id, mid: ms.id, projectName: p.name, task: t });
          addedNext = true;
        } else if (t.done && t.completedDate === today) {
          doneProjectActionsToday.push({ pid: p.id, mid: ms.id, projectName: p.name, task: t });
        }
      }
    }
  });

  // Itens da Estante rastreados pelo sino (opt-in)
  const trackedMedia = (state.vida?.mediaItems || []).filter(m => !!m.tracked && m.status !== 'Concluído');

  const totalItems = pendingStandalone.length + filteredPending.length + nextProjectActions.length + trackedMedia.length;
  const doneCount = doneStandalone.length + unroutedDone.length + doneProjectActionsToday.length;

  const collapsed = !!state.ui.hojeTasksCollapsed;
  const eyeBtn = (doneCount > 0 || showDone) ? `
    <button
      type="button"
      class="btn btn-icon ${showDone ? 'btn-cyan' : ''}"
      data-action="tasks-toggle-completed"
      aria-pressed="${showDone}"
      aria-label="${showDone ? 'Ocultar concluídas' : 'Ver concluídas'}"
      title="${showDone ? 'Ocultar concluídas' : 'Ver concluídas'}"
    >${icon(showDone ? 'eye' : 'eyeOff', 14)}</button>
  ` : '';

  const allDone = totalItems === 0;
  const careStripHtml = renderCareAlertsStrip(filteredPending, nextProjectActions);

  if (allDone && !showDone) {
    return `
      <section class="panel compact-module-card is-all-done" id="hoje-tasks-card">
        <div class="compact-mod-head">
          <div class="row flex-1" style="gap:9px;min-width:0">
            <span class="compact-mod-ico">${icon('check', 15)}</span>
            <strong class="small">Tarefas</strong>
            <span class="done-pill">Concluído ✓</span>
          </div>
          <div class="row" style="gap:4px;flex-shrink:0">
            ${eyeBtn}
            <button type="button" class="btn btn-icon" data-action="standalone-task-add" aria-label="Nova tarefa" title="Nova tarefa">${icon('plus', 15)}</button>
          </div>
        </div>
      </section>
    `;
  }

  return `
    <section class="panel compact-module-card ${allDone ? 'is-all-done' : ''}" id="hoje-tasks-card">
      <div class="compact-mod-head">
        <button
          type="button"
          class="compact-mod-toggle flex-1"
          data-action="compact-tasks-toggle"
          aria-expanded="${!collapsed}"
        >
          <span class="compact-mod-ico">${icon('check', 15)}</span>
          <div class="compact-mod-info">
            <div class="row" style="gap:6px;min-width:0">
              <strong class="small">Tarefas</strong>
              ${allDone ? `<span class="done-pill">Concluído ✓</span>` : ''}
            </div>
          </div>
          ${!allDone ? `<span class="pending-badge">${totalItems}</span>` : ''}
          <span class="dim compact-mod-chev" aria-hidden="true">${icon(collapsed ? 'chevronDown' : 'chevronUp', 15)}</span>
        </button>
        <div class="row" style="gap:4px;flex-shrink:0">
          ${eyeBtn}
          <button type="button" class="btn btn-icon" data-action="standalone-task-add" aria-label="Nova tarefa" title="Nova tarefa">${icon('plus', 15)}</button>
        </div>
      </div>

      ${careStripHtml}

      ${!collapsed ? `
        <div class="mt-2">
          ${totalItems ? `
            <div class="list-stack">
              ${pendingStandalone.map(t => renderStandaloneTaskRow(t, false)).join('')}
              ${filteredPending.map(it => renderDynamicTaskRow(it, false)).join('')}

              ${nextProjectActions.map(pa => renderSwipeRow({
                id: pa.task.id,
                surfaceAttrs: `data-action="ptask-toggle" data-pid="${esc(pa.pid)}" data-mid="${esc(pa.mid)}" data-tid="${esc(pa.task.id)}" role="button" tabindex="0"`,
                leadingHtml: `<span class="chk" aria-hidden="true"></span>`,
                titleHtml: esc(pa.task.text),
                metaHtml: `<span class="primary">Projeto</span><span class="meta-sep">·</span><span>${esc(pa.projectName)}</span>`,
                rightSwipe: {
                  label: 'Feito',
                  ico: 'check',
                  tone: 'accent',
                  action: 'ptask-toggle',
                  attrs: { pid: pa.pid, mid: pa.mid, tid: pa.task.id }
                },
                leftActions: [{
                  label: 'Silenciar',
                  ico: 'bell',
                  tone: 'neutral',
                  action: 'prj-toggle-track',
                  attrs: { id: pa.pid }
                }]
              })).join('')}

              ${trackedMedia.map(m => renderSwipeRow({
                id: `tr_media_${m.id}`,
                surfaceAttrs: `data-action="media-sheet" data-id="${esc(m.id)}" role="button" tabindex="0"`,
                leadingHtml: `<span class="chk" aria-hidden="true">${icon('bell', 11)}</span>`,
                titleHtml: esc(m.title),
                metaHtml: `<span class="primary">${esc(m.type || 'Estante')}</span><span class="meta-sep">·</span><span>${m.progress || 0}${m.total ? `/${m.total}` : ''} ${esc(m.unit || '')}</span>`,
                trailingHtml: `<button type="button" class="btn btn-xs btn-cyan" data-action="media-step" data-id="${esc(m.id)}" data-delta="1">+1</button>`,
                rightSwipe: {
                  label: '+1',
                  ico: 'plus',
                  tone: 'accent',
                  action: 'media-step',
                  attrs: { id: m.id, delta: '1' }
                },
                leftActions: [{
                  label: 'Silenciar',
                  ico: 'bell',
                  tone: 'neutral',
                  action: 'media-toggle-track',
                  attrs: { id: m.id }
                }]
              })).join('')}
            </div>
          ` : ''}

          ${showDone ? `
            <div class="mt-3" style="padding-top:10px;border-top:1px solid var(--border-soft)">
              <div class="notes-group-head mb-2">
                <span>Concluídas hoje</span>
                <span class="mono dim">${doneCount}</span>
              </div>
              ${doneCount ? `
                <div class="list-stack">
                  ${doneStandalone.map(t => renderStandaloneTaskRow(t, true)).join('')}
                  ${unroutedDone.map(it => renderDynamicTaskRow(it, true)).join('')}
                  ${doneProjectActionsToday.map(pa => renderSwipeRow({
                    id: `done_pa_${pa.task.id}`,
                    cls: 'is-done',
                    surfaceAttrs: `data-action="ptask-toggle" data-pid="${esc(pa.pid)}" data-mid="${esc(pa.mid)}" data-tid="${esc(pa.task.id)}" role="button" tabindex="0"`,
                    leadingHtml: `<span class="chk on" aria-hidden="true">✓</span>`,
                    titleHtml: esc(pa.task.text),
                    metaHtml: `<span class="primary">Projeto</span><span class="meta-sep">·</span><span>${esc(pa.projectName)}</span>`,
                    rightSwipe: {
                      label: 'Reabrir',
                      ico: 'check',
                      tone: 'accent',
                      action: 'ptask-toggle',
                      attrs: { pid: pa.pid, mid: pa.mid, tid: pa.task.id }
                    },
                    showDesktopMore: false
                  })).join('')}
                </div>
              ` : ''}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </section>
  `;
}

/* -------------------- HELPER: CONTADOR DE TAREFAS PENDENTES (BADGE DA ABA TAREFAS) -------------------- */
export function getPendingTasksCount() {
  const today = todayISO();
  const dayKey = todayDayPT();
  const activeStandalone = (state.standaloneTasks || []).filter(t => isStandaloneTaskActiveToday(t, dayKey, today));
  const pendingStandalone = activeStandalone.filter(t => !isStandaloneTaskDoneToday(t, today)).length;
  const allDynamic = getEligibleDynamicTasks(dayKey, today).filter(it => !it.done).length;
  let projCount = 0;
  (state.projects || []).filter(p => p.status === 'Ativo' && !!p.tracked).forEach(p => {
    for (const ms of (p.milestones || [])) {
      if ((ms.tasks || []).some(t => !t.done)) {
        projCount++;
        return;
      }
    }
  });
  const trackedMedia = (state.vida?.mediaItems || []).filter(m => !!m.tracked && m.status !== 'Concluído').length;
  return pendingStandalone + allDynamic + projCount + trackedMedia;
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

/* -------------------- RENDER: WIDGET PRINCIPAL ESTILO GOOGLE HEALTH (HOJE) -------------------- */
function renderTodayStrip(today) {
  const waterBlocks = Math.max(0, Math.min(6, Number(state.tracker.waterBlocks) || 0));
  const sleepHours = Math.max(0, Number(state.tracker.sleepHours) || 0);
  const sleepGoal = Math.max(4, Math.min(12, Number(state.tracker.sleepGoal) || 8));
  const meals = state.diet?.meals || [];
  const doneMeals = meals.filter(m => m.done).length;
  const totalMeals = meals.length;
  const workoutDone = state.tracker.workoutDoneDate === today;
  const scoreToday = calcDayScore(today);
  const streak = calcCurrentStreak();
  const userName = String(state.profile?.name || '').trim();

  const waterFull = waterBlocks >= 6;
  const waterPct = Math.round((waterBlocks / 6) * 100);
  const sleepOk = sleepHours >= sleepGoal;
  const sleepPct = Math.min(100, Math.round((sleepHours / sleepGoal) * 100));
  const sleepText = sleepHours > 0 ? `${String(sleepHours.toFixed(1)).replace(/\.0$/, '')}h` : '—';
  const mealsAll = totalMeals > 0 && doneMeals >= totalMeals;
  const mealsPct = totalMeals ? Math.round((doneMeals / totalMeals) * 100) : 0;

  // 3 anéis concêntricos estilo Google Health (Água, Dieta, Sono/Treino)
  const r1 = 54; const c1 = 2 * Math.PI * r1;
  const r2 = 42; const c2 = 2 * Math.PI * r2;
  const r3 = 30; const c3 = 2 * Math.PI * r3;
  const thirdPct = workoutDone ? 100 : sleepPct;

  const off1 = (c1 * (1 - waterPct / 100)).toFixed(2);
  const off2 = (c2 * (1 - mealsPct / 100)).toFixed(2);
  const off3 = (c3 * (1 - thirdPct / 100)).toFixed(2);

  return `
    <section class="panel panel-hero gh-widget">
      <div class="between" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          ${state.profile?.avatarUrl
            ? `<img src="${esc(state.profile.avatarUrl)}" alt="" class="user-avatar-sm">`
            : ''}
          <div class="sec-title trunc-1">${userName ? `Olá, ${esc(userName)}` : 'Hoje'}</div>
          ${streak > 0 ? `<span class="badge badge-cyan">${streak}d</span>` : ''}
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="open-session-picker">${icon('play', 12)} Iniciar</button>
      </div>

      <div class="gh-body">
        <button
          type="button"
          class="gh-rings-wrap"
          style="background:none;border:none;padding:0;cursor:pointer"
          data-action="goto-tab-sub"
          data-tab="07"
          data-mod="vida"
          data-sub="dados"
          aria-label="Progresso diário ${scoreToday}%"
        >
          <svg class="gh-rings-svg" viewBox="0 0 128 128" aria-hidden="true">
            <circle class="gh-ring-bg" cx="64" cy="64" r="${r1}"></circle>
            <circle class="gh-ring-fg" cx="64" cy="64" r="${r1}" stroke="#38bdf8" stroke-dasharray="${c1.toFixed(2)}" stroke-dashoffset="${off1}"></circle>

            <circle class="gh-ring-bg" cx="64" cy="64" r="${r2}"></circle>
            <circle class="gh-ring-fg" cx="64" cy="64" r="${r2}" stroke="#3ee8c0" stroke-dasharray="${c2.toFixed(2)}" stroke-dashoffset="${off2}"></circle>

            <circle class="gh-ring-bg" cx="64" cy="64" r="${r3}"></circle>
            <circle class="gh-ring-fg" cx="64" cy="64" r="${r3}" stroke="#c084fc" stroke-dasharray="${c3.toFixed(2)}" stroke-dashoffset="${off3}"></circle>
          </svg>
          <div class="gh-rings-center">
            <span class="gh-score-val">${scoreToday}%</span>
            <span class="gh-score-sub">DIA</span>
          </div>
        </button>

        <div class="gh-metrics">
          <button type="button" class="gh-metric-btn ${waterFull ? 'is-done' : ''}" data-action="water-quick-inc" aria-label="Água +500ml">
            <span class="gh-metric-head"><i class="gh-dot" style="background:#38bdf8"></i>Água</span>
            <span class="gh-metric-val">${waterFull ? '3.0L ✓' : `${(waterBlocks * 0.5).toFixed(1)}/3L`}</span>
          </button>

          <button type="button" class="gh-metric-btn ${mealsAll ? 'is-done' : ''}" data-action="hoje-meals-modal" aria-label="Concluir refeições">
            <span class="gh-metric-head"><i class="gh-dot" style="background:#3ee8c0"></i>Dieta</span>
            <span class="gh-metric-val">${mealsAll ? `${doneMeals}/${totalMeals} ✓` : `${doneMeals}/${totalMeals}`}</span>
          </button>

          <button type="button" class="gh-metric-btn ${sleepOk ? 'is-done' : ''}" data-action="sleep-log-open" aria-label="Sono">
            <span class="gh-metric-head"><i class="gh-dot" style="background:#c084fc"></i>Sono</span>
            <span class="gh-metric-val">${sleepOk ? `${sleepText} ✓` : `${sleepText}/${sleepGoal}h`}</span>
          </button>

          <button type="button" class="gh-metric-btn ${workoutDone ? 'is-done' : ''}" data-action="switch-tab" data-tab="04" aria-label="Treino">
            <span class="gh-metric-head"><i class="gh-dot" style="background:#fbbf24"></i>Treino</span>
            <span class="gh-metric-val">${workoutDone ? 'Feito ✓' : 'Pendente'}</span>
          </button>
        </div>
      </div>
    </section>
  `;
}

function openHojeMealsModal(render) {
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

/* -------------------- RENDER: TRACKER SEMANAL APRIMORADO -------------------- */
function getWeekdayShort(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()] || '';
}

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

function renderWeeklyTracker({ embedded = false } = {}) {
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const scores = last7.map(calcDayScore);
  const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / 7);
  const streak = calcCurrentStreak();

  const tableHtml = `
      <div style="overflow-x:auto">
        <table class="tracker-table">
          <thead>
            <tr>
              <th>Hábito</th>
              ${last7.map((date, idx) => {
                const isToday = idx === 6;
                return `<th class="${isToday ? 'primary' : ''}"><div>${getWeekdayShort(date)}</div><div class="tiny dim">${fmtShortDate(date)}</div></th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${renderTrackerRow('Água', last7, h => {
              const ok = (h.water || 0) >= 6;
              const part = (h.water || 0) > 0 && !ok;
              return { field: 'water', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'meta batida' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Sono', last7, h => {
              const goal = Math.max(4, Number(state.tracker.sleepGoal) || 8);
              const hrs = Number(h.sleep) || 0;
              const ok = hrs >= Math.min(goal, 7);
              const part = hrs > 0 && !ok;
              return { field: 'sleep', cls: ok ? 'on' : (part ? 'part' : ''), symbol: hrs > 0 ? `${Math.round(hrs)}h` : '', aria: hrs > 0 ? `${hrs}h` : 'vazio' };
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
            <tr>
              <td class="primary bold">Score</td>
              ${scores.map(sc => `
                <td>
                  <div class="tracker-score-pill ${sc >= 70 ? 'hi' : (sc >= 35 ? 'mid' : '')}">${sc}%</div>
                </td>
              `).join('')}
            </tr>
          </tbody>
        </table>
      </div>
  `;

  if (embedded) return tableHtml;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="flex-wrap:wrap;gap:8px">
        <div class="sec-title">Hábitos</div>
        <div class="row" style="gap:6px">
          <span class="badge badge-cyan">${avgScore}%</span>
          <span class="badge">${streak}d</span>
        </div>
      </div>
      ${tableHtml}
    </section>
  `;
}

/* -------------------- RENDER: ESTATÍSTICAS COMPLETAS NO INÍCIO -------------------- */
function renderStatisticsView() {
  const last14 = Array.from({ length: 14 }, (_, i) => isoDaysAgo(13 - i));
  const last30 = Array.from({ length: 30 }, (_, i) => isoDaysAgo(29 - i));
  const scores14 = last14.map(d => ({ date: d, day: getWeekdayShort(d), score: calcDayScore(d) }));
  const avg7 = Math.round(scores14.slice(-7).reduce((s, x) => s + x.score, 0) / 7);
  const avg30 = Math.round(last30.reduce((s, d) => s + calcDayScore(d), 0) / 30);
  const streak = calcCurrentStreak();

  const workouts30 = last30.filter(d => state.tracker.history?.[d]?.workout).length;
  const studyDays30 = last30.filter(d => state.tracker.history?.[d]?.study).length;
  const waterAvgL = (last7Sum(last30.slice(-7), h => (h.water || 0) * 0.5) / 7).toFixed(1);
  const sleepDays = last30.slice(-7).map(d => Number(state.tracker.history?.[d]?.sleep) || 0).filter(v => v > 0);
  const sleepAvgH = sleepDays.length ? (sleepDays.reduce((a, b) => a + b, 0) / sleepDays.length).toFixed(1) : '—';

  // Cursos & Hobbies
  let totalLessons = 0, doneLessons = 0, masteredSubs = 0;
  (state.courses || []).forEach(c => (c.subjects || []).forEach(s => {
    const t = Number(s.totalLessons) || 0;
    const d = Math.min(t, Number(s.completedLessons) || 0);
    totalLessons += t; doneLessons += d;
    if (t > 0 && d >= t) masteredSubs++;
  }));
  const hobbyMinTotal = (state.hobbies || []).reduce((s, h) => s + (Number(h.totalMinutes) || 0), 0);

  // Cadernos & Humor (30 dias)
  const moodCounts = { Inspirado: 0, Bem: 0, Neutro: 0, Cansado: 0, Ansioso: 0 };
  const moodColors = { Inspirado: 'var(--primary)', Bem: '#58d68d', Neutro: 'var(--muted)', Cansado: 'var(--warn)', Ansioso: 'var(--danger)' };
  const diary30 = (state.diary || []).filter(e => last30.includes(e.date));
  diary30.forEach(e => { if (moodCounts[e.mood] !== undefined) moodCounts[e.mood]++; });
  const maxMood = Math.max(1, ...Object.values(moodCounts));

  // Projetos & Manutenção
  const activeProjects = (state.projects || []).filter(p => p.status === 'Ativo');
  let pTasksTotal = 0, pTasksDone = 0;
  activeProjects.forEach(p => (p.milestones || []).forEach(m => (m.tasks || []).forEach(t => {
    pTasksTotal++; if (t.done) pTasksDone++;
  })));
  const pPct = pTasksTotal ? Math.round((pTasksDone / pTasksTotal) * 100) : 0;
  const today = todayISO();
  const maintOk = (state.radar || []).filter(r => {
    const last = r.history?.length ? r.history[r.history.length - 1] : null;
    return last === today || diffDaysFromToday(last) < r.intervalDays;
  }).length;
  const maintTotal = (state.radar || []).length;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div class="sec-title">Dados</div>
        <span class="badge badge-cyan">🔥 ${streak} ${streak === 1 ? 'dia' : 'dias'}</span>
      </div>

      <div class="grid-4 mb-3">
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">MÉDIA 7D</span>
          <strong class="mono primary" style="font-size:22px">${avg7}%</strong>
          <span class="tiny dim">30d: ${avg30}%</span>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">TREINOS (30D)</span>
          <strong class="mono" style="font-size:22px">${workouts30}</strong>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">ESTUDOS (30D)</span>
          <strong class="mono" style="font-size:22px">${studyDays30}</strong>
        </div>
        <div class="card col" style="gap:4px">
          <span class="tiny mono muted">SONO (7D)</span>
          <strong class="mono primary" style="font-size:22px">${sleepAvgH === '—' ? '—' : `${sleepAvgH}h`}</strong>
          <span class="tiny dim">água: ${waterAvgL}L</span>
        </div>
      </div>

      <!-- GRÁFICO DE BARRAS DOS ÚLTIMOS 14 DIAS -->
      <div class="card col" style="gap:10px">
        <span class="tiny mono bold muted">CONSISTÊNCIA (14 DIAS)</span>
        <div class="stat-bars">
          ${scores14.map((item, idx) => `
            <div class="stat-bar-col" title="${fmtShortDate(item.date)} (${item.day}): ${item.score}%">
              <div class="stat-bar-track">
                <div class="stat-bar-fill ${item.score >= 70 ? 'hi' : (item.score >= 35 ? 'mid' : '')}" style="height:${Math.max(4, item.score)}%"></div>
              </div>
              <span class="tiny mono ${idx === 13 ? 'primary bold' : 'dim'}" style="font-size:9px">${item.day.slice(0, 1)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="sec-title mb-2">Estudos, Hobbies & Projetos</div>
        <div class="col" style="gap:8px">
          <div class="card col" style="gap:5px">
            <div class="between">
              <span class="small bold">Cursos & Aulas</span>
              <span class="tiny mono primary">${doneLessons}/${totalLessons}</span>
            </div>
            <div class="prog"><i style="width:${totalLessons ? Math.round((doneLessons / totalLessons) * 100) : 0}%"></i></div>
            <span class="tiny dim">${masteredSubs} dominadas · ${fmtMinutesHours(hobbyMinTotal)} hobbies</span>
          </div>

          <div class="card col" style="gap:5px">
            <div class="between">
              <span class="small bold">Projetos (${activeProjects.length})</span>
              <span class="tiny mono primary">${pPct}%</span>
            </div>
            <div class="prog"><i style="width:${pPct}%"></i></div>
            <span class="tiny dim">${pTasksDone}/${pTasksTotal} etapas</span>
          </div>

          <div class="card between">
            <div class="small bold">Manutenção</div>
            <span class="badge ${maintOk === maintTotal ? 'badge-emerald' : 'badge-amber'}">${maintOk}/${maintTotal}</span>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="sec-title mb-2">Humor (${diary30.length})</div>
        <div class="col" style="gap:8px">
          ${Object.entries(moodCounts).map(([mood, count]) => `
            <div class="col" style="gap:3px">
              <div class="between tiny">
                <span>${mood}</span>
                <span class="mono muted">${count}</span>
              </div>
              <div class="prog" style="height:6px;border-radius:3px">
                <i style="width:${Math.round((count / maxMood) * 100)}%;background:${moodColors[mood]}"></i>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `;
}

function last7Sum(dates, fn) {
  return dates.reduce((acc, d) => acc + fn(state.tracker.history?.[d] || {}), 0);
}

/* -------------------- RENDER: ROTINAS DINÂMICAS & ITENS ENCAIXADOS -------------------- */
function renderTaskCard(routineId, task, taskIdx = 0, totalTasks = 1) {
  const expanded = !!state.ui.expandedTasks[task.id];
  const syncText = syncLabel(task);
  const preTasks = task.preTasks || [];
  const subTasks = task.subTasks || [];
  const childCount = preTasks.length + subTasks.length;
  const durLabel = fmtDurationShort(task.durationSec);
  const isSubroutine = task.syncType === 'subroutine' && task.syncTargetId;
  const nestedRoutine = isSubroutine ? state.routines.find(r => r.id === task.syncTargetId) : null;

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
      <span class="chk ${item.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
      ${isPre ? '<span class="amber tiny mono">pré</span>' : ''}
      <span class="${item.done ? 'strike' : ''} trunc-1">${esc(item.text)}</span>
    </button>
  `;

  const metaParts = [];
  if (durLabel) metaParts.push(`<span>${durLabel}</span>`);
  if (task.essential) metaParts.push('<span class="primary">Lite</span>');
  if (task.syncType === 'workout_item') {
    const dayKey = todayDayPT();
    if (task.workoutMode === 'fixed' && task.workoutByDay?.[dayKey]) {
      const [lKey, spId] = String(task.workoutByDay[dayKey]).split('::');
      const sp = (state.workout?.locations?.[lKey]?.splits || []).find(s => s.id === spId);
      metaParts.push(`<span class="primary">${esc(sp ? sp.name.split('—')[0].trim() : 'Treino')}</span>`);
    } else {
      metaParts.push(`<span class="primary">Escolher na hora</span>`);
    }
  } else if (syncText) {
    metaParts.push(`<span class="${isSubroutine ? 'primary' : 'muted'}">${esc(syncText)}</span>`);
  }
  if (task.onlyDate) metaParts.push('<span class="amber">Só hoje</span>');
  else if (Array.isArray(task.days) && task.days.length) metaParts.push(`<span class="primary">${esc(task.days.join('/'))}</span>`);

  // Progressive Disclosure: máx. [Checkbox] + [Título + 1 meta] + [1 ação principal OU botão ⋮ discreto]
  const trailParts = [];
  if (nestedRoutine) {
    trailParts.push(`<button type="button" class="btn btn-xs btn-cyan" style="padding:2px 8px;min-height:26px" data-action="routine-select" data-id="${esc(nestedRoutine.id)}">Abrir</button>`);
  } else if (childCount > 0) {
    trailParts.push(`<button type="button" class="btn btn-xs btn-ghost" style="padding:2px 8px;min-height:26px" data-action="task-expand" data-tid="${esc(task.id)}">${expanded ? 'Ocultar' : plural(childCount, 'passo', 'passos')}</button>`);
  }

  const leftActions = [
    { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'task-edit', attrs: { rid: routineId, tid: task.id } },
    ...(taskIdx > 0 ? [{ label: 'Subir', ico: 'chevronLeft', tone: 'neutral', action: 'task-move', attrs: { rid: routineId, tid: task.id, dir: '-1' } }] : []),
    ...(taskIdx < totalTasks - 1 ? [{ label: 'Descer', ico: 'chevronRight', tone: 'neutral', action: 'task-move', attrs: { rid: routineId, tid: task.id, dir: '1' } }] : []),
    { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'task-del', attrs: { rid: routineId, tid: task.id } }
  ];

  const rowHtml = renderSwipeRow({
    id: task.id,
    cls: task.done ? 'is-done' : '',
    surfaceAttrs: `data-action="task-toggle" data-rid="${esc(routineId)}" data-tid="${esc(task.id)}" role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${task.done ? 'on' : ''}" aria-hidden="true">${task.done ? '✓' : ''}</span>`,
    titleHtml: esc(task.title),
    metaHtml: metaParts.join('<span class="meta-sep">·</span>'),
    trailingHtml: trailParts.join(''),
    showMoreAlways: trailParts.length === 0,
    rightSwipe: {
      label: task.done ? 'Desfazer' : 'Feito',
      ico: 'check',
      tone: 'accent',
      action: 'task-toggle',
      attrs: { rid: routineId, tid: task.id }
    },
    leftActions
  });

  if (!expanded) return rowHtml;
  return `
    <div class="col" style="gap:4px">
      ${rowHtml}
      <div class="sub-list" style="margin-top:0;padding-left:28px">
        ${preTasks.map(item => subRow(item, 'preTasks', true)).join('')}
        ${subTasks.map(item => subRow(item, 'subTasks', false)).join('')}
      </div>
    </div>
  `;
}

function renderRoutedDynamicCard(it, editMode = false) {
  const isSessionBtn = it.kind === 'workout' || it.kind === 'study';
  const actionName = it.kind === 'med'
    ? 'med-toggle'
    : it.kind === 'maint'
      ? 'radar-toggle'
      : it.kind === 'meal'
        ? 'meal-toggle'
        : it.kind === 'hobby'
          ? 'hobby-log-min'
          : it.action;

  const attrsObj = it.kind === 'med'
    ? { gid: it.gid, id: it.refId }
    : it.kind === 'maint' || it.kind === 'meal'
      ? { id: it.refId }
      : it.kind === 'hobby'
        ? { id: it.refId, min: '15' }
        : {};

  const attrStr = Object.entries(attrsObj)
    .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
    .join(' ');

  return renderSwipeRow({
    id: it.itemKey,
    cls: it.done ? 'is-done' : '',
    surfaceAttrs: `data-action="${esc(actionName)}" ${attrStr} role="button" tabindex="0"`,
    leadingHtml: isSessionBtn
      ? `<span class="chk ${it.done ? 'on' : ''}" aria-hidden="true">${it.done ? '✓' : icon('play', 11)}</span>`
      : `<span class="chk ${it.done ? 'on' : ''}" aria-hidden="true">${it.done ? '✓' : ''}</span>`,
    titleHtml: esc(it.title),
    metaHtml: `<span class="primary">${esc(it.tag)}</span>${it.meta ? `<span class="meta-sep">·</span><span>${esc(it.meta)}</span>` : ''}`,
    trailingHtml: editMode
      ? `<button type="button" class="btn btn-xs btn-ghost" data-action="route-item-open" data-key="${esc(it.itemKey)}" data-label="${esc(it.tag + ': ' + it.title)}">Mover ⇄</button>`
      : '',
    rightSwipe: {
      label: isSessionBtn ? 'Iniciar' : (it.done ? 'Desfazer' : 'Feito'),
      ico: isSessionBtn ? 'play' : 'check',
      tone: 'accent',
      action: actionName,
      attrs: attrsObj
    },
    leftActions: [{
      label: 'Mover',
      ico: 'layers',
      tone: 'neutral',
      action: 'route-item-open',
      attrs: { key: it.itemKey, label: `${it.tag}: ${it.title}` }
    }]
  });
}

function resolveShiftRoutine(today) {
  const list = state.routines || [];
  if (!list.length) return null;
  // Se o usuário escolheu manualmente hoje, respeita a escolha
  if (state.ui.routineManualPickDate === today && state.ui.activeRoutineId) {
    const manual = list.find(r => r.id === state.ui.activeRoutineId);
    if (manual) return manual;
  }
  const hour = new Date().getHours();
  const preferredRegex = hour >= 5 && hour < 12
    ? /manh|acordar/i
    : (hour >= 12 && hour < 18 ? /tarde|foco|trabalho/i : /noite|dormir/i);
  const byShift = list.find(r => preferredRegex.test(r.name) && r.completedDate !== today);
  if (byShift) return byShift;
  const firstPending = list.find(r => r.completedDate !== today);
  return firstPending || list.find(r => r.id === state.ui.activeRoutineId) || list[0];
}

const ROUTINE_ICONS = ['sun', 'moon', 'target', 'dumbbell', 'coffee', 'book', 'flame', 'sparkles', 'activity', 'layers'];
const ROUTINE_BREAK_PRESETS = [
  { sec: 0, label: 'Sem pausa' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '1 min' },
  { sec: 120, label: '2 min' },
  { sec: 300, label: '5 min' }
];

function getRoutineShiftIcon(routineOrName = '') {
  if (routineOrName && typeof routineOrName === 'object') {
    if (routineOrName.icon && ROUTINE_ICONS.includes(routineOrName.icon)) return routineOrName.icon;
    routineOrName = routineOrName.name || '';
  }
  const n = String(routineOrName).toLowerCase();
  if (/manh|acord/i.test(n)) return 'sun';
  if (/noit|dorm/i.test(n)) return 'moon';
  if (/foco|trab|estud/i.test(n)) return 'target';
  if (/trein|corp/i.test(n)) return 'dumbbell';
  return 'layers';
}

function renderCompactRoutineCard(today) {
  const dayKey = todayDayPT();
  const list = state.routines || [];
  const sectionCollapsed = !!state.ui.hojeRoutinesCollapsed;
  const openId = !sectionCollapsed && state.ui.hojeRoutineExpanded ? (state.ui.activeRoutineId || '') : '';
  const openRoutine = openId ? list.find(r => r.id === openId) : null;

  let drawerHtml = '';
  if (openRoutine) {
    const activeTodayTasks = openRoutine.tasks.filter(t => isTaskActiveToday(t, dayKey, today));
    const visibleTasks = state.ui.lowBattery
      ? activeTodayTasks.filter(task => task.essential)
      : activeTodayTasks;
    const doneCount = visibleTasks.filter(t => t.done).length;
    const totalShown = visibleTasks.length;
    const routineDone = openRoutine.completedDate === today || (totalShown > 0 && doneCount >= totalShown);

    drawerHtml = `
      <div class="routine-open-drawer">
        <div class="between" style="gap:8px">
          <div class="row" style="gap:6px;min-width:0">
            <strong class="small trunc-1">${esc(openRoutine.name)}</strong>
            ${routineDone
              ? `<span class="done-pill">Concluído ✓</span>`
              : `<span class="badge">${doneCount}/${totalShown}</span>`}
          </div>
          <div class="row" style="gap:5px;flex-shrink:0">
            <button type="button" class="btn btn-icon" data-action="routine-open-detail" data-id="${esc(openRoutine.id)}" aria-label="Configurar rotina" title="Configurar rotina">${icon('sliders', 14)}</button>
            <button type="button" class="btn btn-xs btn-primary" data-action="session-start-routine" data-id="${esc(openRoutine.id)}">${icon('play', 11)} Iniciar</button>
          </div>
        </div>

        <div class="list-stack">
          ${visibleTasks.map((task, idx) => renderTaskCard(openRoutine.id, task, idx, visibleTasks.length)).join('')}
          ${!totalShown ? `<p class="tiny muted">Nenhum item nesta rotina hoje.</p>` : ''}
        </div>
      </div>
    `;
  }

  return `
    <section class="panel routine-icons-panel" id="hoje-routine-card">
      <div class="between" style="gap:8px">
        <button
          type="button"
          class="row flex-1"
          style="background:none;border:none;color:inherit;padding:0;cursor:pointer;gap:7px;min-width:0"
          data-action="rotinas-section-toggle"
          aria-expanded="${!sectionCollapsed}"
        >
          <span class="sec-title">Rotinas</span>
          <span class="dim">${icon(sectionCollapsed ? 'chevronDown' : 'chevronUp', 15)}</span>
        </button>

        <div class="row" style="gap:6px;flex-shrink:0">
          <button
            type="button"
            class="btn btn-xs lite-glow-btn ${state.ui.lowBattery ? 'active' : ''}"
            data-action="toggle-low-battery"
            aria-pressed="${!!state.ui.lowBattery}"
            title="Modo Lite"
          >Lite</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="routine-add">+ Rotina</button>
        </div>
      </div>

      ${!sectionCollapsed ? `
        <div class="routine-icon-strip" role="tablist" aria-label="Suas rotinas">
          ${list.map(rt => {
            const rTasks = rt.tasks.filter(t => isTaskActiveToday(t, dayKey, today));
            const vis = state.ui.lowBattery ? rTasks.filter(t => t.essential) : rTasks;
            const rTotal = vis.length;
            const rDone = vis.filter(t => t.done).length;
            const rPct = rTotal ? Math.round((rDone / rTotal) * 100) : (rt.completedDate === today ? 100 : 0);
            const isDone = rt.completedDate === today || (rTotal > 0 && rDone >= rTotal);
            const isOpen = openRoutine && openRoutine.id === rt.id;
            const icoName = getRoutineShiftIcon(rt);

            return `
              <button
                type="button"
                role="tab"
                aria-selected="${!!isOpen}"
                class="rt-pill-card ${isOpen ? 'active' : ''} ${isDone ? 'is-done' : ''}"
                data-action="routine-icon-tap"
                data-id="${esc(rt.id)}"
              >
                <div class="rt-pill-top">
                  <span class="rt-pill-ico">${icon(isDone ? 'check' : icoName, 18)}</span>
                  <span class="rt-pill-cnt">${isDone ? '✓' : `${rDone}/${rTotal}`}</span>
                </div>
                <div class="rt-pill-name">${esc(rt.name)}</div>
                <div class="rt-pill-bar"><i style="width:${rPct}%"></i></div>
              </button>
            `;
          }).join('')}
        </div>

        ${drawerHtml}
      ` : ''}
    </section>
  `;
}

function renderCompactHabitsCard(today) {
  const expanded = !!state.ui.hojeHabitsExpanded;
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const h = state.tracker.history?.[today] || {};
  const scoreToday = calcDayScore(today);
  const streak = calcCurrentStreak();
  const sleepGoal = Math.max(4, Number(state.tracker.sleepGoal) || 8);

  const dots = [
    { label: 'Água', on: (h.water || 0) >= 6, part: (h.water || 0) > 0 && (h.water || 0) < 6 },
    { label: 'Sono', on: (Number(h.sleep) || 0) >= Math.min(sleepGoal, 7), part: (Number(h.sleep) || 0) > 0 && (Number(h.sleep) || 0) < Math.min(sleepGoal, 7) },
    { label: 'Rotina', on: (h.routines || 0) >= 2, part: (h.routines || 0) === 1 },
    { label: 'Saúde', on: totalMeds > 0 && (h.meds || 0) >= totalMeds, part: (h.meds || 0) > 0 && (h.meds || 0) < totalMeds },
    { label: 'Dieta', on: (h.meals || 0) >= 4, part: (h.meals || 0) > 0 && (h.meals || 0) < 4 },
    { label: 'Treino', on: !!h.workout, part: false },
    { label: 'Estudo', on: !!h.study, part: false }
  ];

  const habitsAllDone = scoreToday >= 100 || dots.every(d => d.on);

  return `
    <section class="panel compact-module-card ${habitsAllDone ? 'is-all-done' : ''}" id="hoje-habits-card">
      <div class="compact-mod-head">
        <button
          type="button"
          class="compact-mod-toggle flex-1"
          data-action="compact-habits-toggle"
          aria-expanded="${expanded}"
        >
          <span class="compact-mod-ico">${icon(habitsAllDone ? 'check' : 'barChart', 15)}</span>
          <div class="compact-mod-info">
            <div class="row" style="gap:6px;min-width:0">
              <strong class="small">Hábitos</strong>
              ${habitsAllDone
                ? `<span class="done-pill">Concluído ✓</span>`
                : `<span class="badge badge-cyan">${scoreToday}%</span>`}
              ${streak > 0 ? `<span class="tiny mono dim">${streak}d</span>` : ''}
            </div>
          </div>
          <div class="habit-mini-dots" aria-hidden="true">
            ${dots.map(d => `<span class="habit-mini-dot ${d.on ? 'on' : (d.part ? 'part' : '')}" title="${d.label}"></span>`).join('')}
          </div>
          <span class="dim compact-mod-chev" aria-hidden="true">${icon(expanded ? 'chevronUp' : 'chevronDown', 15)}</span>
        </button>
      </div>

      ${expanded ? `
        <div class="mt-3" style="padding-top:10px;border-top:1px solid var(--border-subtle)">
          ${renderWeeklyTracker({ embedded: true })}
        </div>
      ` : ''}
    </section>
  `;
}

function renderHojeNoticiasButton() {
  const count = (state.news?.todayBrief?.feedItems || []).length;
  return `
    <button
      type="button"
      class="panel compact-module-card compact-nav-card"
      data-action="routine-sub"
      data-sub="noticias"
    >
      <div class="compact-mod-head">
        <div class="row flex-1" style="gap:9px;min-width:0">
          <span class="compact-mod-ico">${icon('globe', 15)}</span>
          <strong class="small">Notícias</strong>
          ${count ? `<span class="badge">${count}</span>` : ''}
        </div>
        <span class="dim" aria-hidden="true">${icon('chevronRight', 15)}</span>
      </div>
    </button>
  `;
}

function renderRoutinesSection(today) {
  const dayKey = todayDayPT();
  const activeRoutine = resolveShiftRoutine(today);
  const isDone = activeRoutine && activeRoutine.completedDate === today;

  const activeTodayTasks = activeRoutine
    ? activeRoutine.tasks.filter(t => isTaskActiveToday(t, dayKey, today))
    : [];
  const visibleTasks = state.ui.lowBattery
    ? activeTodayTasks.filter(task => task.essential)
    : activeTodayTasks;
  const routedItems = activeRoutine ? getRoutedItemsForRoutine(activeRoutine.id, dayKey, today) : [];

  const totalShown = visibleTasks.length + routedItems.length;
  const doneShown = visibleTasks.filter(t => t.done).length + routedItems.filter(r => r.done).length;
  const pct = totalShown ? Math.round((doneShown / totalShown) * 100) : 0;

  const statusText = [
    activeRoutine?.reminderTime || '',
    isDone ? 'Concluído ✓' : (totalShown ? `${pct}% · ${plural(totalShown - doneShown, 'restante', 'restantes')}` : 'Vazio')
  ].filter(Boolean).join(' · ');

  return `
    <section class="panel panel-hero page-hoje-deck" id="routines-panel">
      <div class="between mb-2">
        <div class="row" style="gap:8px;min-width:0">
          <div class="sec-title">Rotinas</div>
          <span class="badge badge-cyan" id="routine-hdr-badge">${dayKey} · ${doneShown}/${totalShown}</span>
        </div>
        <div class="row" style="gap:4px">
          <button
            type="button"
            class="btn btn-xs ${state.ui.lowBattery ? 'btn-amber' : 'btn-ghost'}"
            data-action="toggle-low-battery"
            aria-pressed="${state.ui.lowBattery}"
            title="Mostra apenas as tarefas essenciais"
          >Lite${state.ui.lowBattery ? ' ON' : ''}</button>
          <button type="button" class="btn btn-xs btn-cyan" data-action="routine-add">+ Rotina</button>
        </div>
      </div>

      <!-- Seletor de Rotinas -->
      <div class="routine-card-strip mb-3" role="tablist" aria-label="Períodos de rotina">
        ${state.routines.map(routine => {
          const rTasks = routine.tasks.filter(t => isTaskActiveToday(t, dayKey, today));
          const rRouted = getRoutedItemsForRoutine(routine.id, dayKey, today);
          const rTotal = rTasks.length + rRouted.length;
          const rDoneCount = rTasks.filter(t => t.done).length + rRouted.filter(x => x.done).length;
          const rPct = rTotal ? Math.round((rDoneCount / rTotal) * 100) : (routine.completedDate === today ? 100 : 0);
          const isAct = activeRoutine && routine.id === activeRoutine.id;
          const rDone = routine.completedDate === today || (rTotal > 0 && rDoneCount === rTotal);
          const shiftIco = getRoutineShiftIcon(routine.name);

          return `
            <button
              type="button"
              role="tab"
              aria-selected="${isAct}"
              class="routine-card-tab ${isAct ? 'active' : ''} ${rDone ? 'completed' : ''}"
              data-action="routine-select"
              data-id="${esc(routine.id)}"
            >
              <div class="routine-card-top">
                <span class="routine-card-ico">${icon(shiftIco, 13)}</span>
                <span class="routine-card-count">${rDone ? '✓' : `${rDoneCount}/${rTotal}`}</span>
              </div>
              <div class="routine-card-name">${esc(routine.name)}</div>
              <div class="routine-card-bar"><i style="width:${rPct}%"></i></div>
            </button>
          `;
        }).join('')}
      </div>

      ${activeRoutine ? `
        <div class="routine-compact-bar mb-3">
          <div style="min-width:0;flex:1">
            <strong class="routine-banner-title">${esc(activeRoutine.name)}</strong>
            <div class="routine-banner-status ${isDone ? 'primary' : ''}" id="routine-banner-status">${esc(statusText)}</div>
          </div>
          <div class="row" style="gap:5px;flex-shrink:0">
            <button type="button" class="btn btn-xs btn-cyan" data-action="task-add" data-rid="${esc(activeRoutine.id)}">+ Passo</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="session-start-routine" data-id="${esc(activeRoutine.id)}" title="Executar em modo guiado">${icon('play', 11)} Guiar</button>
            <button type="button" class="btn btn-icon" data-action="routine-menu" data-id="${esc(activeRoutine.id)}" aria-label="Mais opções do turno" title="Opções do turno">${icon('moreVert', 16)}</button>
          </div>
        </div>

        <div class="list-stack routine-timeline">
          ${visibleTasks.map((task, idx) => renderTaskCard(activeRoutine.id, task, idx, visibleTasks.length)).join('')}
          ${routedItems.map(it => renderRoutedDynamicCard(it, false)).join('')}
          ${!totalShown ? `
            <div class="empty-state-box" style="padding:16px 12px">
              <div class="small muted">Nenhuma etapa neste turno hoje.</div>
              <button type="button" class="btn btn-xs btn-cyan mt-2" data-action="task-add" data-rid="${esc(activeRoutine.id)}">+ Passo</button>
            </div>
          ` : ''}
        </div>
      ` : `
        <div class="col" style="gap:8px;align-items:flex-start">
          <p class="small muted">Crie sua primeira rotina para começar.</p>
          <button type="button" class="btn btn-sm btn-primary" data-action="routine-add">+ Nova Rotina</button>
        </div>
      `}
    </section>
  `;
}

function renderUnifiedWeeklySchedule() {
  const todayDay = todayDayPT();
  const workoutSched = state.workout?.weekSchedule || {};
  const studySched = state.studyWeekSchedule || {};
  const courses = state.courses || [];
  const combos = state.diet?.combos || [];
  const hobbies = state.hobbies || [];

  const resolveWorkoutText = (day) => {
    const entry = workoutSched[day];
    if (!entry || !entry.loc || entry.loc === 'off') return { text: 'Descanso', active: false };
    const splits = state.workout?.locations?.[entry.loc]?.splits || [];
    const sp = splits.find(s => s.id === entry.splitId) || splits[0];
    if (!sp) return { text: 'Descanso', active: false };
    return { text: `${getWorkoutModalityLabel(entry.loc)} · ${sp.name.split('—')[0].trim()}`, active: true };
  };

  const resolveStudyText = (day) => {
    const entry = studySched[day];
    if (entry?.courseId === 'off' || entry?.mode === 'off') return { text: 'Livre', active: false };
    const crs = courses.find(c => c.id === entry?.courseId) || courses[0];
    return crs ? { text: crs.name, active: true } : { text: 'Foco livre', active: false };
  };

  const resolveDietText = (day) => {
    const plan = state.diet?.weekPlan?.[day] || {};
    const count = ['cafe', 'almoco', 'lanche', 'jantar'].filter(k => plan[k]).length;
    const lunch = plan.almoco ? combos.find(c => c.id === plan.almoco) : null;
    if (!count) return { text: 'Livre', active: false };
    return {
      text: lunch ? `${count}/4 · ${lunch.name.split('+')[0].trim()}` : `${count}/4 refeições`,
      active: true
    };
  };

  const flexibleHobbies = hobbies.filter(hb => hb.scheduleMode !== 'fixed');

  return `
    <section class="panel">
      <div class="between mb-3">
        <div class="sec-title">Agenda</div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="04" data-mod="workout" data-sub="agenda">Treino ↗</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="03" data-mod="studies" data-sub="agenda">Estudos ↗</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="02" data-mod="diet" data-sub="week">Dieta ↗</button>
        </div>
      </div>

      <div class="grid-7">
        ${DAYS_PT.map(day => {
          const w = resolveWorkoutText(day);
          const s = resolveStudyText(day);
          const d = resolveDietText(day);
          const fixedHbs = hobbies.filter(hb => hb.scheduleMode === 'fixed' && Array.isArray(hb.scheduleDays) && hb.scheduleDays.includes(day));
          const isToday = day === todayDay;

          return `
            <div class="day-col" style="${isToday ? 'border-color:var(--primary)' : ''}">
              <h4>${day}${isToday ? ' · Hoje' : ''}</h4>

              <button type="button" class="sub-row" style="padding:5px 6px;flex-direction:column;align-items:flex-start;gap:2px" data-action="goto-tab-sub" data-tab="04" data-mod="workout" data-sub="agenda" title="Configurar semana de Treino">
                <span class="slot-lbl" style="margin:0">Treino</span>
                <span class="tiny ${w.active ? 'primary bold' : 'dim'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(w.text)}</span>
              </button>

              <button type="button" class="sub-row" style="padding:5px 6px;flex-direction:column;align-items:flex-start;gap:2px" data-action="goto-tab-sub" data-tab="03" data-mod="studies" data-sub="agenda" title="Configurar semana de Estudos">
                <span class="slot-lbl" style="margin:0">Estudos</span>
                <span class="tiny ${s.active ? 'bold' : 'dim'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(s.text)}</span>
                ${fixedHbs.length ? `<span class="tiny primary" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">+ ${esc(fixedHbs.map(h => h.name).join(', '))}</span>` : ''}
              </button>

              <button type="button" class="sub-row" style="padding:5px 6px;flex-direction:column;align-items:flex-start;gap:2px" data-action="goto-tab-sub" data-tab="02" data-mod="diet" data-sub="week" title="Configurar semana de Dieta">
                <span class="slot-lbl" style="margin:0">Dieta</span>
                <span class="tiny ${d.active ? '' : 'dim'}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(d.text)}</span>
              </button>
            </div>
          `;
        }).join('')}
      </div>

      ${flexibleHobbies.length ? `
        <div class="between mt-3" style="padding-top:10px;border-top:1px solid var(--border-soft);flex-wrap:wrap;gap:6px">
          <span class="tiny mono muted">SEM DIA FIXO (FLEXÍVEL NA SEMANA):</span>
          <div class="row-wrap">
            ${flexibleHobbies.map(hb => `
              <button type="button" class="badge" style="cursor:pointer" data-action="goto-tab-sub" data-tab="03" data-mod="studies" data-sub="acervo">
                ${esc(hb.name)} · ${hb.weeklyGoal || 1}×/sem
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

/* -------------------- TELA INTERNA DA ROTINA: CONFIGURAÇÃO UNIFICADA POR DIA DA SEMANA -------------------- */
function buildWorkoutOptionsForSelect(currentVal) {
  const mods = Array.isArray(state.workout?.modalities) && state.workout.modalities.length
    ? state.workout.modalities.filter(m => m.kind !== 'stretch')
    : [{ id: 'academia', name: 'Academia' }];
  const opts = [`<option value="off" ${currentVal === 'off' ? 'selected' : ''}>Descanso (Off)</option>`];
  mods.forEach(mod => {
    const splits = state.workout?.locations?.[mod.id]?.splits || [];
    splits.forEach(sp => {
      const val = `${mod.id}::${sp.id}`;
      opts.push(`<option value="${esc(val)}" ${currentVal === val ? 'selected' : ''}>${esc(mod.name)} · ${esc(sp.name)}</option>`);
    });
  });
  return opts.join('');
}

function buildAllWorkoutSelectOptions(selectedVal = '') {
  const locs = state.workout?.locations || {};
  const keys = Object.keys(locs);
  const opts = [`<option value="" ${!selectedVal ? 'selected' : ''}>— Sem treino neste dia —</option>`];
  keys.forEach(locKey => {
    const loc = locs[locKey];
    const lbl = loc?.label || getWorkoutModalityLabel(locKey);
    (loc?.splits || []).forEach(sp => {
      const val = `${locKey}::${sp.id}`;
      opts.push(`<option value="${esc(val)}" ${selectedVal === val ? 'selected' : ''}>${esc(lbl)} · ${esc(sp.name)}</option>`);
    });
  });
  return opts.join('');
}

let routineItemDraft = null;

function ensureRoutineItemDraft() {
  const ed = state.ui.routineItemEditor;
  if (!ed) return null;
  if (routineItemDraft && routineItemDraft.rid === ed.rid && routineItemDraft.tid === (ed.tid || '')) {
    return routineItemDraft;
  }
  const rt = findRoutine(ed.rid);
  const existing = ed.tid ? rt?.tasks?.find(t => t.id === ed.tid) : null;
  routineItemDraft = {
    rid: ed.rid,
    tid: existing?.id || '',
    title: existing?.title || '',
    durationMin: existing?.durationSec ? Math.round(existing.durationSec / 60) : 0,
    essential: !!existing?.essential,
    allDays: !Array.isArray(existing?.days) || existing.days.length === 0,
    days: Array.isArray(existing?.days) && existing.days.length ? [...existing.days] : [...DAYS_PT],
    kind: existing?.syncType === 'workout_item'
      ? 'workout'
      : (existing?.syncType === 'health' ? 'health' : (existing?.syncType === 'meal' ? 'meal' : 'normal')),
    workoutMode: existing?.workoutMode || 'pick', // 'pick' (Escolher na hora) | 'fixed' (Treino fixo por dia)
    workoutByDay: { ...(existing?.workoutByDay || {}) },
    syncTargetId: existing?.syncTargetId || ''
  };
  return routineItemDraft;
}

function syncRoutineItemDraftInputs() {
  if (!routineItemDraft) return;
  const t = document.getElementById('ri-title');
  if (t) routineItemDraft.title = t.value;
  const d = document.getElementById('ri-dur');
  if (d) routineItemDraft.durationMin = Math.max(0, Number(d.value) || 0);
  const st = document.getElementById('ri-sync-target');
  if (st) routineItemDraft.syncTargetId = st.value || '';
  document.querySelectorAll('.ri-wday-sel').forEach(sel => {
    const day = sel.dataset.day;
    if (day) routineItemDraft.workoutByDay[day] = sel.value || '';
  });
}

function renderRoutineItemEditorScreen() {
  const draft = ensureRoutineItemDraft();
  if (!draft) return '';
  const rt = findRoutine(draft.rid);
  const activeDays = draft.allDays ? DAYS_PT : draft.days;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="routine-item-cancel" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title trunc-1">${draft.tid ? 'Editar Item' : 'Adicionar Item'}${rt ? ` · ${esc(rt.name)}` : ''}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="routine-item-save">Salvar</button>
      </div>

      <div class="col" style="gap:14px">
        <div class="field mb-0">
          <label class="label">Nome do item</label>
          <input class="input" id="ri-title" value="${esc(draft.title)}" placeholder="Ex: Tomar água, Meditar, Treino do dia...">
        </div>

        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Duração (min)</label>
            <input class="input" type="number" min="0" max="240" id="ri-dur" value="${esc(draft.durationMin)}" placeholder="0 = sem timer">
          </div>
          <div class="field mb-0">
            <label class="label">Modo Lite</label>
            <button
              type="button"
              class="btn ${draft.essential ? 'btn-amber' : 'btn-ghost'}"
              style="width:100%;justify-content:center"
              data-action="ri-toggle-essential"
            >${draft.essential ? 'Essencial (Lite ON)' : 'Opcional'}</button>
          </div>
        </div>

        <div class="col" style="gap:8px">
          <div class="between">
            <label class="label mb-0">Repetição na semana</label>
            <button type="button" class="btn btn-xs ${draft.allDays ? 'btn-cyan' : 'btn-ghost'}" data-action="ri-toggle-alldays">
              ${draft.allDays ? 'Todos os dias ✓' : 'Dias específicos'}
            </button>
          </div>
          ${!draft.allDays ? `
            <div class="row-wrap" style="gap:6px">
              ${DAYS_PT.map(d => {
                const on = draft.days.includes(d);
                return `<button type="button" class="notes-tag-pill ${on ? 'active' : ''}" data-action="ri-toggle-day" data-day="${d}">${d}</button>`;
              }).join('')}
            </div>
          ` : ''}
        </div>

        <div class="col" style="gap:8px">
          <label class="label mb-0">Tipo de atividade</label>
          <div class="notes-tags-strip">
            ${[
              ['normal', 'Normal'],
              ['workout', 'Treino'],
              ['health', 'Saúde'],
              ['meal', 'Refeição']
            ].map(([k, lbl]) => `
              <button type="button" class="notes-tag-pill ${draft.kind === k ? 'active' : ''}" data-action="ri-pick-kind" data-kind="${k}">${lbl}</button>
            `).join('')}
          </div>
        </div>

        ${draft.kind === 'workout' ? `
          <div class="card col" style="gap:10px">
            <label class="label mb-0">Como escolher o treino?</label>
            <div class="grid-2" style="gap:8px">
              <button
                type="button"
                class="btn ${draft.workoutMode === 'pick' ? 'btn-primary' : 'btn-ghost'}"
                style="justify-content:center"
                data-action="ri-workout-mode"
                data-mode="pick"
              >Escolher na hora</button>
              <button
                type="button"
                class="btn ${draft.workoutMode === 'fixed' ? 'btn-primary' : 'btn-ghost'}"
                style="justify-content:center"
                data-action="ri-workout-mode"
                data-mode="fixed"
              >Treino fixo por dia</button>
            </div>

            ${draft.workoutMode === 'fixed' ? `
              <div class="col" style="gap:8px">
                ${activeDays.map(day => `
                  <div class="between" style="gap:8px">
                    <span class="small bold" style="min-width:38px">${day}</span>
                    <select class="select flex-1 ri-wday-sel" data-day="${day}">
                      ${buildAllWorkoutSelectOptions(draft.workoutByDay[day] || '')}
                    </select>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${draft.kind === 'health' ? `
          <div class="field mb-0">
            <label class="label">Vincular cuidado / medicação</label>
            <select class="select" id="ri-sync-target">
              <option value="">Nenhum vínculo específico</option>
              ${(state.healthGroups || []).flatMap(g => (g.items || []).map(it =>
                `<option value="${esc(it.id)}" ${draft.syncTargetId === it.id ? 'selected' : ''}>${esc(g.title)} · ${esc(it.name)}</option>`
              )).join('')}
            </select>
          </div>
        ` : ''}

        ${draft.kind === 'meal' ? `
          <div class="field mb-0">
            <label class="label">Vincular refeição</label>
            <select class="select" id="ri-sync-target">
              <option value="">Nenhuma refeição específica</option>
              ${(state.diet?.meals || []).map(m =>
                `<option value="${esc(m.id)}" ${draft.syncTargetId === m.id ? 'selected' : ''}>${esc(m.name)} (${esc(m.time || '')})</option>`
              ).join('')}
            </select>
          </div>
        ` : ''}

        <div class="row mt-2" style="gap:8px">
          <button type="button" class="btn btn-ghost flex-1" data-action="routine-item-cancel">Cancelar</button>
          <button type="button" class="btn btn-primary flex-1" data-action="routine-item-save">Salvar item</button>
        </div>
      </div>
    </section>
  `;
}

function renderRoutineDetailScreen(routine) {
  const curIco = getRoutineShiftIcon(routine);
  const curBreak = Number(routine.breakSec) || 0;

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="routine-close-detail" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title trunc-1">${esc(routine.name)}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="session-start-routine" data-id="${esc(routine.id)}">${icon('play', 12)} Iniciar</button>
      </div>

      <div class="col" style="gap:12px">
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Nome</label>
            <input class="input" id="rcfg-name" value="${esc(routine.name)}" placeholder="Ex: Manhã, Noite">
          </div>
          <div class="field mb-0">
            <label class="label">Lembrete</label>
            <input class="input" type="time" id="rcfg-time" value="${esc(routine.reminderTime || '')}">
          </div>
        </div>

        <div class="col" style="gap:6px">
          <label class="label mb-0">Ícone</label>
          <div class="icon-picker-grid">
            ${ROUTINE_ICONS.map(ic => `
              <button type="button" class="icon-pick-btn ${curIco === ic ? 'active' : ''}" data-action="routine-set-icon" data-id="${esc(routine.id)}" data-ico="${ic}" aria-label="${ic}">${icon(ic, 18)}</button>
            `).join('')}
          </div>
        </div>

        <div class="col" style="gap:6px">
          <label class="label mb-0">Pausa entre passos (no timer)</label>
          <div class="notes-tags-strip">
            ${ROUTINE_BREAK_PRESETS.map(p => `
              <button type="button" class="notes-tag-pill ${curBreak === p.sec ? 'active' : ''}" data-action="routine-set-break" data-id="${esc(routine.id)}" data-sec="${p.sec}">${p.label}</button>
            `).join('')}
          </div>
        </div>

        <div class="between" style="gap:8px">
          <button type="button" class="btn btn-sm btn-primary" data-action="routine-cfg-save" data-id="${esc(routine.id)}">Salvar configurações</button>
          <button type="button" class="btn btn-xs btn-rose" data-action="routine-del" data-id="${esc(routine.id)}">Excluir rotina</button>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="sec-title">Itens (${routine.tasks.length})</div>
        <button type="button" class="btn btn-xs btn-primary" data-action="routine-item-new" data-rid="${esc(routine.id)}">+ Adicionar item</button>
      </div>

      <div class="list-stack">
        ${routine.tasks.map((task, idx) => {
          const dayInfo = task.onlyDate
            ? 'Só hoje'
            : (Array.isArray(task.days) && task.days.length ? task.days.join('/') : 'Diária');
          const dur = fmtDurationShort(task.durationSec);
          const kindTag = task.syncType === 'workout_item'
            ? (task.workoutMode === 'fixed' ? 'Treino fixo' : 'Treino')
            : '';
          const meta = [kindTag, dayInfo, dur, task.essential ? 'Lite' : ''].filter(Boolean).join(' · ');
          const leftActions = [
            { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'routine-item-edit', attrs: { rid: routine.id, tid: task.id } },
            ...(idx > 0 ? [{ label: 'Subir', ico: 'chevronLeft', tone: 'neutral', action: 'task-move', attrs: { rid: routine.id, tid: task.id, dir: '-1' } }] : []),
            ...(idx < routine.tasks.length - 1 ? [{ label: 'Descer', ico: 'chevronRight', tone: 'neutral', action: 'task-move', attrs: { rid: routine.id, tid: task.id, dir: '1' } }] : []),
            { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'task-del', attrs: { rid: routine.id, tid: task.id } }
          ];
          return renderSwipeRow({
            id: `cfg_${task.id}`,
            surfaceAttrs: `data-action="routine-item-edit" data-rid="${esc(routine.id)}" data-tid="${esc(task.id)}" role="button" tabindex="0"`,
            titleHtml: esc(task.title),
            metaHtml: esc(meta),
            showMoreAlways: true,
            leftActions
          });
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Sem itens nesta rotina</div>
          </div>
        `}
      </div>
    </section>
  `;
}

export function renderDadosSection() {
  return renderStatisticsView() + renderWeeklyTracker();
}

export function renderBodyStreakWidget(kind = 'workout') {
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const checkDay = (dateIso) => {
    const h = state.tracker.history?.[dateIso] || {};
    if (kind === 'workout') return !!h.workout || (dateIso === todayISO() && state.tracker.workoutDoneDate === dateIso);
    if (kind === 'diet') {
      if (dateIso === todayISO()) {
        const meals = state.diet?.meals || [];
        const done = meals.filter(m => m.done).length;
        return done >= Math.min(3, meals.length || 3);
      }
      return (h.meals || 0) >= 3;
    }
    if (kind === 'mind') return !!h.mind || (h.routines || 0) >= 1;
    return calcDayScore(dateIso) >= 25;
  };

  let streak = 0;
  let offset = checkDay(todayISO()) ? 0 : 1;
  while (offset < 90 && checkDay(isoDaysAgo(offset))) {
    streak++;
    offset++;
  }

  return `
    <div class="body-streak-card" aria-label="Sequência dos últimos 7 dias">
      <div class="row" style="gap:6px;flex-shrink:0">
        <span class="tiny mono muted">Sequência</span>
        <strong class="tiny mono ${streak > 0 ? 'primary' : 'dim'}">${streak}d</strong>
      </div>
      <div class="body-streak-days">
        ${last7.map((d, idx) => {
          const on = checkDay(d);
          const isToday = idx === 6;
          return `
            <div class="body-streak-day" title="${fmtShortDate(d)}">
              <span class="body-streak-dot ${on ? 'on' : ''} ${isToday ? 'today' : ''}">${on ? '✓' : ''}</span>
              <span class="body-streak-lbl">${getWeekdayShort(d).slice(0, 1)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function renderTrackerAndRoutines(view = 'hoje') {
  const today = todayISO();
  if (view === 'stats') {
    return renderDadosSection();
  }
  if (view === 'habitos') {
    return renderWeeklyTracker() + renderStatisticsView();
  }
  if (state.ui.routineItemEditor) {
    return renderRoutineItemEditorScreen();
  }
  if (state.ui.openRoutineDetailId) {
    const rt = state.routines.find(r => r.id === state.ui.openRoutineDetailId);
    if (rt) return renderRoutineDetailScreen(rt);
    state.ui.openRoutineDetailId = '';
  }
  if (view === 'rotinas') {
    return renderRoutinesSection(today);
  }
  return renderTodayStrip(today) + renderCompactRoutineCard(today) + renderOutOfRoutineRadar(today) + renderHojeNoticiasButton();
}

/* -------------------- MODAL: ENCAIXAR ITEM EM ROTINA (SEMPRE / DIAS / SÓ HOJE) -------------------- */
function openRouteItemModal(itemKey, label, render) {
  const today = todayISO();
  const todayDay = todayDayPT();
  const current = resolveItemRoutineAssignment(itemKey, todayDay, today);
  const routines = state.routines || [];
  const rules = (state.routineRouting?.rules || []).filter(r => r.itemKey === itemKey);

  openModal(
    `Encaixar na Rotina — ${label}`,
    `
      <div class="col">
        <div class="field mb-0">
          <label class="label">Rotina</label>
          <select class="select" id="rt-pick-routine">
            <option value="none">— Fora da rotina (mostrar aviso no topo) —</option>
            ${routines.map(r => `<option value="${esc(r.id)}" ${current.routineId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
          </select>
        </div>

        <div class="field mb-0">
          <label class="label">Quando aplicar esta regra?</label>
          <select class="select" id="rt-pick-scope">
            <option value="today">Somente hoje (${fmtShortDate(today)} · ${todayDay})</option>
            <option value="always" ${current.source === 'always' ? 'selected' : ''}>Sempre nessa rotina (todos os dias)</option>
            <option value="weekday" ${current.source === 'weekday' ? 'selected' : ''}>Em dias específicos da semana</option>
          </select>
        </div>

        <div id="rt-days-wrap" class="${current.source === 'weekday' ? 'col' : 'hidden'}" style="gap:6px">
          <label class="label mb-0">Escolha os dias da semana</label>
          <div class="row-wrap">
            ${DAYS_PT.map(d => `
              <label class="btn btn-xs btn-ghost" style="cursor:pointer;gap:5px">
                <input type="checkbox" class="rt-day-chk" value="${d}" ${d === todayDay ? 'checked' : ''}>
                ${d}
              </label>
            `).join('')}
          </div>
        </div>

        ${rules.length ? `
          <div class="card col mt-2" style="gap:5px">
            <div class="tiny mono muted bold">REGRAS SALVAS PARA ESTE ITEM</div>
            ${rules.map(rule => {
              const rName = routines.find(r => r.id === rule.routineId)?.name || 'Rotina';
              return `
                <div class="between tiny">
                  <span><strong>${esc(rName)}</strong> · ${rule.mode === 'always' ? 'Sempre' : rule.days.join(', ')}</span>
                  <button type="button" class="btn btn-xs btn-rose" data-del-rule="${esc(rule.id)}">Remover</button>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="rt-save-btn">Aplicar</button>
    `
  );

  const scopeSel = document.getElementById('rt-pick-scope');
  const daysWrap = document.getElementById('rt-days-wrap');
  if (scopeSel && daysWrap) {
    scopeSel.onchange = () => {
      daysWrap.classList.toggle('hidden', scopeSel.value !== 'weekday');
      daysWrap.classList.toggle('col', scopeSel.value === 'weekday');
    };
  }

  document.querySelectorAll('[data-del-rule]').forEach(btn => {
    btn.onclick = () => {
      state.routineRouting.rules = (state.routineRouting.rules || []).filter(r => r.id !== btn.dataset.delRule);
      saveState();
      render();
      openRouteItemModal(itemKey, label, render);
    };
  });

  document.getElementById('rt-save-btn').onclick = () => {
    const routineId = document.getElementById('rt-pick-routine').value;
    const scope = document.getElementById('rt-pick-scope').value;
    if (!state.routineRouting) state.routineRouting = { rules: [], todayOverrides: { date: '', map: {} } };

    if (scope === 'today') {
      if (state.routineRouting.todayOverrides.date !== today) {
        state.routineRouting.todayOverrides = { date: today, map: {} };
      }
      state.routineRouting.todayOverrides.map[itemKey] = routineId;
    } else if (scope === 'always') {
      state.routineRouting.rules = state.routineRouting.rules.filter(r => !(r.itemKey === itemKey && r.mode === 'always'));
      if (routineId !== 'none') {
        state.routineRouting.rules.push({ id: uid('rr'), itemKey, routineId, mode: 'always', days: [] });
      }
      if (state.routineRouting.todayOverrides.date === today) {
        delete state.routineRouting.todayOverrides.map[itemKey];
      }
    } else if (scope === 'weekday') {
      const pickedDays = Array.from(document.querySelectorAll('.rt-day-chk:checked')).map(c => c.value);
      if (!pickedDays.length) return toast('Selecione pelo menos um dia da semana.', 'amber');
      // Remove dias conflitantes deste item em outras regras weekday
      state.routineRouting.rules.forEach(r => {
        if (r.itemKey === itemKey && r.mode === 'weekday') {
          r.days = (r.days || []).filter(d => !pickedDays.includes(d));
        }
      });
      state.routineRouting.rules = state.routineRouting.rules.filter(r => r.mode !== 'weekday' || (r.days && r.days.length > 0));
      if (routineId !== 'none') {
        state.routineRouting.rules.push({ id: uid('rr'), itemKey, routineId, mode: 'weekday', days: pickedDays });
      }
      if (state.routineRouting.todayOverrides.date === today) {
        delete state.routineRouting.todayOverrides.map[itemKey];
      }
    }

    playSfx('pop');
    saveState();
    closeModal();
    render();
    toast('Encaixe da rotina atualizado!', 'emerald');
  };
}

function openRoutingHubModal(render) {
  const dayKey = todayDayPT();
  const today = todayISO();
  const all = getTodayDynamicItems(dayKey, today);
  const routines = state.routines || [];

  openModal(
    'Encaixar Itens do Dia nas Rotinas',
    `
      <div class="col">
        ${all.map(it => {
          const rName = it.assignment.routineId
            ? (routines.find(r => r.id === it.assignment.routineId)?.name || 'Rotina')
            : 'Fora (aviso no topo)';
          return `
            <div class="card between" style="padding:8px 10px">
              <div>
                <div class="small bold">${esc(it.title)}</div>
                <div class="tiny muted">${esc(it.tag)} · <strong class="${it.assignment.routineId ? 'primary' : ''}">${esc(rName)}</strong>${it.assignment.scopeLabel ? ` (${esc(it.assignment.scopeLabel)})` : ''}</div>
              </div>
              <button type="button" class="btn btn-xs btn-cyan" data-hub-route="${esc(it.itemKey)}" data-hub-lbl="${esc(it.tag + ': ' + it.title)}">Configurar</button>
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhum item dinâmico hoje.</p>`}
      </div>
    `,
    `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
  );

  document.querySelectorAll('[data-hub-route]').forEach(btn => {
    btn.onclick = () => openRouteItemModal(btn.dataset.hubRoute, btn.dataset.hubLbl, render);
  });
}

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
export function openTaskModal(routineId, taskId = null, render = () => {}) {
  const routine = state.routines.find(item => item.id === routineId);
  if (!routine) return;

  const task = taskId ? routine.tasks.find(item => item.id === taskId) : null;
  const currentSync = task?.syncType ? `${task.syncType}|${task.syncTargetId || ''}` : '';
  const otherRoutines = state.routines.filter(r => r.id !== routineId);
  const curDays = Array.isArray(task?.days) ? task.days : [];
  const curFreqMode = task?.onlyDate ? 'today' : (curDays.length ? 'days' : 'always');

  const syncOptions = [
    `<option value="">— Nenhum vínculo —</option>`,
    `<option value="water|" ${currentSync === 'water|' ? 'selected' : ''}>Somar água (+500ml)</option>`,
    ...otherRoutines.map(r =>
      `<option value="subroutine|${esc(r.id)}" ${currentSync === `subroutine|${r.id}` ? 'selected' : ''}>Sub-rotina: ${esc(r.name)}</option>`
    ),
    ...state.healthGroups.flatMap(group =>
      group.items.map(med =>
        `<option value="health|${esc(med.id)}" ${currentSync === `health|${med.id}` ? 'selected' : ''}>Saúde: ${esc(med.name)}</option>`
      )
    ),
    ...state.radar.map(entry =>
      `<option value="radar|${esc(entry.id)}" ${currentSync === `radar|${entry.id}` ? 'selected' : ''}>Manutenção: ${esc(entry.name)}</option>`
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
          <label class="label">Sincronizar / Sub-rotina</label>
          <select class="select" id="f-t-sync">${syncOptions}</select>
        </div>
      </div>
      <div class="field">
        <label class="label">Frequência desta tarefa</label>
        <select class="select" id="f-t-freq">
          <option value="always" ${curFreqMode === 'always' ? 'selected' : ''}>Fixa (todos os dias)</option>
          <option value="days" ${curFreqMode === 'days' ? 'selected' : ''}>Apenas em dias específicos da semana</option>
          <option value="today" ${curFreqMode === 'today' ? 'selected' : ''}>Somente hoje (${fmtShortDate(todayISO())})</option>
        </select>
        <div id="f-t-days-box" class="row-wrap mt-2 ${curFreqMode === 'days' ? '' : 'hidden'}">
          ${DAYS_PT.map(d => `
            <label class="btn btn-xs btn-ghost" style="cursor:pointer;gap:4px">
              <input type="checkbox" class="ft-day-chk" value="${d}" ${curDays.includes(d) ? 'checked' : ''}> ${d}
            </label>
          `).join('')}
        </div>
      </div>
      <div class="field">
        <label class="row small" style="cursor:pointer">
          <input type="checkbox" id="f-t-ess" ${task?.essential ? 'checked' : ''}>
          Essencial (aparece no Modo Lite)
        </label>
      </div>
      <div class="field">
        <label class="label">Pré-tarefas (uma por linha)</label>
        <textarea class="textarea" id="f-t-pre">${esc(task ? (task.preTasks || []).map(x => x.text).join('\n') : '')}</textarea>
      </div>
      <div class="field mb-0">
        <label class="label">Subtarefas (uma por linha)</label>
        <textarea class="textarea" id="f-t-sub">${esc(task ? (task.subTasks || []).map(x => x.text).join('\n') : '')}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="f-save">Salvar</button>
    `
  );

  const freqSel = document.getElementById('f-t-freq');
  const daysBox = document.getElementById('f-t-days-box');
  if (freqSel && daysBox) {
    freqSel.onchange = () => daysBox.classList.toggle('hidden', freqSel.value !== 'days');
  }

  document.getElementById('f-save').onclick = () => {
    const title = document.getElementById('f-t-title').value.trim();
    if (!title) return toast('Informe o título.', 'amber');

    const [syncType, syncTargetId] = (document.getElementById('f-t-sync').value || '|').split('|');
    const freqMode = document.getElementById('f-t-freq').value;
    const days = freqMode === 'days'
      ? Array.from(document.querySelectorAll('.ft-day-chk:checked')).map(c => c.value)
      : [];
    const onlyDate = freqMode === 'today' ? todayISO() : '';

    const payload = {
      title,
      durationSec: Math.max(0, Number(document.getElementById('f-t-sec').value) || 0),
      essential: document.getElementById('f-t-ess').checked,
      days,
      onlyDate,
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

function openAddSubroutineModal(routineId, render) {
  const routine = state.routines.find(r => r.id === routineId);
  const others = state.routines.filter(r => r.id !== routineId);
  if (!routine) return;

  openModal(
    `Inserir Sessão ou Sub-rotina em "${routine.name}"`,
    `
      <div class="field mb-0">
        <label class="label">Escolha o que inserir</label>
        <select class="select" id="fsr-target">
          <optgroup label="Sessões Automáticas do Dia">
            <option value="session_body_mind|">Sessão Corpo & Mente (sua ordem + treino de hoje)</option>
            <option value="session_study|">Sessão de Foco & Estudos (curso/matéria de hoje)</option>
            <option value="session_news|">Briefing Diário de Notícias (leitura 5m)</option>
            <option value="session_journal|">Escrita nos Cadernos (foco 10m)</option>
            <option value="session_kitchen|">Modo Cozinha (abrir receitas & multi-timer)</option>
          </optgroup>
          ${others.length ? `
            <optgroup label="Outra Rotina (Sub-rotina)">
              ${others.map(r => `<option value="subroutine|${esc(r.id)}">Rotina: ${esc(r.name)} (${r.tasks.length} tarefas)</option>`).join('')}
            </optgroup>
          ` : ''}
        </select>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fsr-add-go">Inserir na Rotina</button>
    `
  );

  document.getElementById('fsr-add-go').onclick = () => {
    const [syncType, targetId] = (document.getElementById('fsr-target').value || '|').split('|');
    let title = 'Sessão';
    if (syncType === 'session_body_mind') title = 'Sessão Corpo & Mente (Automática do dia)';
    else if (syncType === 'session_study') title = 'Sessão de Foco & Estudos (Automática do dia)';
    else if (syncType === 'session_news') title = 'Briefing Diário de Notícias';
    else if (syncType === 'session_journal') title = 'Escrita nos Cadernos';
    else if (syncType === 'session_kitchen') title = 'Preparar refeição no Modo Cozinha';
    else if (syncType === 'subroutine') {
      const target = state.routines.find(r => r.id === targetId);
      if (!target) return;
      title = `Executar: ${target.name}`;
    }

    routine.tasks.push({
      id: uid('t'),
      title,
      durationSec: 0,
      essential: true,
      done: false,
      days: [],
      onlyDate: '',
      syncType,
      syncTargetId: targetId || '',
      preTasks: [],
      subTasks: []
    });
    saveState();
    playSfx('pop');
    closeModal();
    render();
    toast(`"${title}" inserido em ${routine.name}!`, 'emerald');
  };
}

function openRoutineModal(routine, render) {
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

/* -------------------- EVENTOS -------------------- */
const findRoutine = (id) => state.routines.find(item => item.id === id);

const CLICK_ACTIONS = {
  'compact-tasks-toggle': (_, render) => {
    state.ui.hojeTasksCollapsed = !state.ui.hojeTasksCollapsed;
    haptic('light');
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'compact-routine-toggle': (_, render) => {
    state.ui.hojeRoutineExpanded = !state.ui.hojeRoutineExpanded;
    haptic('light');
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'compact-habits-toggle': (_, render) => {
    state.ui.hojeHabitsExpanded = !state.ui.hojeHabitsExpanded;
    haptic('light');
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'sleep-log-open': (_, render) => openSleepModal(render),
  'tasks-toggle-completed': (_, render) => {
    state.ui.showCompletedTasksToday = !state.ui.showCompletedTasksToday;
    haptic('light');
    playSfx('click');
    saveState();
    render();
  },
  'standalone-task-add': (_, render) => openStandaloneTaskModal(null, render),
  'standalone-task-edit': (el, render) => {
    const task = (state.standaloneTasks || []).find(t => t.id === el.dataset.id);
    if (task) openStandaloneTaskModal(task, render);
  },
  'standalone-task-toggle': (el, render) => {
    const task = (state.standaloneTasks || []).find(t => t.id === el.dataset.id);
    if (!task) return;
    const today = todayISO();
    const wasDone = isStandaloneTaskDoneToday(task, today);
    const nextDone = !wasDone;
    task.done = nextDone;
    task.completedDate = nextDone ? today : '';
    const allClear = nextDone && getPendingTasksCount() === 0;
    haptic(nextDone ? 'success' : 'light');
    playSfx(allClear ? 'complete' : (nextDone ? 'check' : 'uncheck'));
    saveState();
    render();
    if (allClear) toast('Todas as tarefas concluídas! ✓', 'emerald');
  },
  'standalone-task-del': (el, render) => {
    state.standaloneTasks = state.standaloneTasks || [];
    const idx = state.standaloneTasks.findIndex(t => t.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.standaloneTasks.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removida`, () => {
      state.standaloneTasks.splice(Math.min(idx, state.standaloneTasks.length), 0, removed);
      saveState();
      render();
    });
  },
  'hoje-meals-modal': (_, render) => {
    playSfx('panel_open');
    openHojeMealsModal(render);
  },
  'rotinas-section-toggle': (_, render) => {
    state.ui.hojeRoutinesCollapsed = !state.ui.hojeRoutinesCollapsed;
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'routine-icon-tap': (el, render) => {
    const id = el.dataset.id;
    if (!id) return;
    const isSameOpen = !!state.ui.hojeRoutineExpanded && state.ui.activeRoutineId === id;
    if (isSameOpen) {
      state.ui.hojeRoutineExpanded = false;
    } else {
      state.ui.activeRoutineId = id;
      state.ui.routineManualPickDate = todayISO();
      state.ui.hojeRoutineExpanded = true;
    }
    haptic('light');
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'routine-set-icon': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    rt.icon = el.dataset.ico || 'layers';
    playSfx('tap_soft');
    saveState();
    render();
  },
  'routine-set-break': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    rt.breakSec = Math.max(0, Number(el.dataset.sec) || 0);
    playSfx('tap_soft');
    saveState();
    render();
  },
  'routine-cfg-save': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    const name = document.getElementById('rcfg-name')?.value.trim();
    if (!name) return toast('Informe o nome da rotina.', 'amber');
    rt.name = name;
    rt.reminderTime = document.getElementById('rcfg-time')?.value || '';
    playSfx('task_complete');
    haptic('success');
    saveState();
    render();
    toast('Rotina salva!', 'emerald');
  },
  'routine-item-new': (el, render) => {
    routineItemDraft = null;
    state.ui.routineItemEditor = { rid: el.dataset.rid, tid: '' };
    playSfx('panel_open');
    render();
  },
  'routine-item-edit': (el, render) => {
    routineItemDraft = null;
    state.ui.routineItemEditor = { rid: el.dataset.rid, tid: el.dataset.tid || '' };
    playSfx('panel_open');
    render();
  },
  'routine-item-cancel': (_, render) => {
    routineItemDraft = null;
    state.ui.routineItemEditor = null;
    playSfx('panel_close');
    render();
  },
  'ri-toggle-essential': (_, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    draft.essential = !draft.essential;
    playSfx(draft.essential ? 'toggle_on' : 'toggle_off');
    render();
  },
  'ri-toggle-alldays': (_, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    draft.allDays = !draft.allDays;
    if (!draft.allDays && !draft.days.length) draft.days = [todayDayPT()];
    playSfx('tap_soft');
    render();
  },
  'ri-toggle-day': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    const d = el.dataset.day;
    if (!d) return;
    if (draft.days.includes(d)) {
      if (draft.days.length > 1) draft.days = draft.days.filter(x => x !== d);
    } else {
      draft.days.push(d);
    }
    playSfx('tap_soft');
    render();
  },
  'ri-pick-kind': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    draft.kind = el.dataset.kind || 'normal';
    playSfx('tap_soft');
    render();
  },
  'ri-workout-mode': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    draft.workoutMode = el.dataset.mode === 'fixed' ? 'fixed' : 'pick';
    playSfx('tap_soft');
    render();
  },
  'routine-item-save': (_, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    const rt = findRoutine(draft.rid);
    if (!rt) return;
    const title = draft.title.trim() || (draft.kind === 'workout' ? 'Treino do dia' : '');
    if (!title) return toast('Informe o nome do item.', 'amber');

    const payload = {
      title,
      durationSec: Math.max(0, Number(draft.durationMin) || 0) * 60,
      essential: !!draft.essential,
      days: draft.allDays ? [] : [...draft.days],
      onlyDate: '',
      syncType: draft.kind === 'workout'
        ? 'workout_item'
        : (draft.kind === 'health' ? 'health' : (draft.kind === 'meal' ? 'meal' : '')),
      syncTargetId: (draft.kind === 'health' || draft.kind === 'meal') ? (draft.syncTargetId || '') : '',
      workoutMode: draft.kind === 'workout' ? draft.workoutMode : '',
      workoutByDay: draft.kind === 'workout' && draft.workoutMode === 'fixed' ? { ...draft.workoutByDay } : {}
    };

    if (draft.tid) {
      const existing = rt.tasks.find(t => t.id === draft.tid);
      if (existing) Object.assign(existing, payload);
    } else {
      rt.tasks.push({
        id: uid('t'),
        ...payload,
        done: false,
        preTasks: [],
        subTasks: []
      });
    }

    routineItemDraft = null;
    state.ui.routineItemEditor = null;
    playSfx('task_complete');
    haptic('success');
    saveState();
    render();
    toast('Item salvo na rotina!', 'emerald');
  },
  'set-water': (el, render) => {
    const idx = Number(el.dataset.idx);
    state.tracker.waterBlocks = state.tracker.waterBlocks === idx ? idx - 1 : idx;
    playSfx('water');
    saveState();
    render();
  },
  'water-step': (el, render) => {
    state.tracker.waterBlocks = Math.max(0, Math.min(6, state.tracker.waterBlocks + Number(el.dataset.delta)));
    playSfx('water');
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
    } else if (field === 'sleep') {
      const prev = Number(entry.sleep) || 0;
      entry.sleep = prev >= 8 ? 0 : (prev >= 6 ? 8 : 6);
      if (date === todayISO()) state.tracker.sleepHours = entry.sleep;
    } else if (field === 'meals') {
      entry.meals = (entry.meals || 0) >= 4 ? 0 : (entry.meals || 0) + 2;
    } else {
      entry[field] = (entry[field] || 0) >= 2 ? 0 : (entry[field] || 0) + 1;
    }

    state.tracker.history[date] = entry;
    playSfx('click');
    persistRawState();
    render();
  },
  'toggle-low-battery': (_, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    playSfx('click');
    saveState();
    render();
  },
  'routine-menu': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    const isDone = rt.completedDate === todayISO();
    openActionSheet({
      title: rt.name,
      actions: [
        { label: isDone ? 'Iniciar rotina' : 'Marcar concluída', iconHtml: icon(isDone ? 'play' : 'check', 15), tone: 'accent', action: isDone ? 'session-start-routine' : 'routine-toggle-complete', attrs: { id: rt.id } },
        { label: 'Configurar rotina', iconHtml: icon('sliders', 15), onClick: () => { state.ui.openRoutineDetailId = rt.id; render(); } },
        { label: 'Adicionar item', iconHtml: icon('plus', 15), onClick: () => { routineItemDraft = null; state.ui.routineItemEditor = { rid: rt.id, tid: '' }; render(); } },
        { label: 'Nova rotina', iconHtml: icon('plus', 15), onClick: () => openRoutineModal(null, render) }
      ]
    });
  },
  'routine-toggle-edit': (_, render) => {
    state.ui.routineEditMode = !state.ui.routineEditMode;
    playSfx('click');
    render();
  },
  'routine-open-detail': (el, render) => {
    state.ui.openRoutineDetailId = el.dataset.id || '';
    if (!state.ui.routineDetailDay) state.ui.routineDetailDay = todayDayPT();
    haptic('light');
    playSfx('click');
    render();
  },
  'routine-close-detail': (_, render) => {
    state.ui.openRoutineDetailId = '';
    playSfx('click');
    render();
  },
  'routine-detail-day': (el, render) => {
    state.ui.routineDetailDay = el.dataset.day || 'Todos';
    playSfx('click');
    render();
  },
  'task-toggle-day': (el, render) => {
    const task = findRoutine(el.dataset.rid)?.tasks.find(item => item.id === el.dataset.tid);
    const day = el.dataset.day;
    if (!task || !day || !DAYS_PT.includes(day)) return;
    task.onlyDate = '';
    if (!Array.isArray(task.days) || task.days.length === 0) {
      // Estava em "todos os dias" -> desativa apenas este dia
      task.days = DAYS_PT.filter(d => d !== day);
    } else if (task.days.includes(day)) {
      task.days = task.days.filter(d => d !== day);
      // Se desmarcou todos os 7 dias, mantém array vazio só se quiser desativar? Melhor manter pelo menos vazio = nenhum? Não: vazio = todos os dias; então se restou 0, reativa ou avisa!
      if (!task.days.length) {
        task.days = DAYS_PT.filter(d => d !== day);
        toast('Uma tarefa precisa ter pelo menos 1 dia ativo (ou exclua-a).', 'amber');
        return;
      }
    } else {
      task.days = [...task.days, day];
      if (task.days.length >= DAYS_PT.length) task.days = [];
    }
    haptic('light');
    playSfx('click');
    saveState();
    render();
  },
  'routine-select': (el, render) => {
    state.ui.activeRoutineId = el.dataset.id;
    state.ui.routineManualPickDate = todayISO();
    haptic('light');
    playSfx('click');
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
      if (isTaskActiveToday(task)) {
        task.done = markDone;
        applyTaskSync(task, markDone);
      }
    });

    playSfx(markDone ? 'complete' : 'uncheck');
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
      if (state.ui.openRoutineDetailId === el.dataset.id) {
        state.ui.openRoutineDetailId = '';
      }
      saveState();
      render();
    });
  },
  'task-toggle': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    const task = routine?.tasks.find(item => item.id === el.dataset.tid);
    if (!task) return;
    task.done = !task.done;
    applyTaskSync(task, task.done);
    haptic(task.done ? 'success' : 'light');
    playSfx(task.done ? 'check' : 'uncheck');
    const today = todayISO();
    const dayKey = todayDayPT();
    const activeTasks = routine.tasks.filter(t => isTaskActiveToday(t, dayKey, today));
    const visTasks = state.ui.lowBattery ? activeTasks.filter(t => t.essential) : activeTasks;
    const routed = getRoutedItemsForRoutine(routine.id, dayKey, today);
    const total = visTasks.length + routed.length;
    const done = visTasks.filter(t => t.done).length + routed.filter(r => r.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    const wasRoutineDone = routine.completedDate === today;
    const nowRoutineDone = total > 0 && done >= total;
    if (nowRoutineDone && !wasRoutineDone) {
      routine.completedDate = today;
      playSfx('complete');
      saveState();
      toast(`${routine.name} concluída! ✓`, 'emerald');
    } else if (!nowRoutineDone && wasRoutineDone) {
      routine.completedDate = null;
      saveState();
    } else {
      saveState();
    }

    // Atualiza apenas o elemento e contadores locais (sem re-renderizar a tela inteira via innerHTML)
    const row = el.closest('.swipe-row') || el.closest('.task-item');
    const chk = el.classList.contains('chk') ? el : row?.querySelector('.chk');
    if (chk) {
      chk.classList.toggle('on', task.done);
      chk.textContent = task.done ? '✓' : '';
    }
    if (row) {
      row.classList.toggle('done', task.done);
      row.classList.toggle('is-done', task.done);
    }

    if (task.syncType || el.closest('#hoje-routine-card') || nowRoutineDone !== wasRoutineDone) {
      render();
      return;
    }

    const hdrBadge = document.getElementById('routine-hdr-badge');
    if (hdrBadge) hdrBadge.textContent = `${dayKey} · ${done}/${total}`;

    const bannerStatus = document.getElementById('routine-banner-status');
    if (bannerStatus) {
      const isDone = routine.completedDate === today;
      bannerStatus.textContent = [
        routine.reminderTime || '',
        isDone ? 'Concluído ✓' : `${pct}% · ${plural(total - done, 'restante', 'restantes')}`
      ].filter(Boolean).join(' · ');
    }

    const cardTab = document.querySelector(`.routine-card-tab[data-id="${CSS.escape(routine.id)}"]`);
    if (cardTab) {
      const cnt = cardTab.querySelector('.routine-card-count');
      if (cnt) cnt.textContent = (total > 0 && done === total) ? '✓' : `${done}/${total}`;
      const bar = cardTab.querySelector('.routine-card-bar > i');
      if (bar) bar.style.width = `${pct}%`;
    }
  },
  'task-expand': (el, render) => {
    state.ui.expandedTasks[el.dataset.tid] = !state.ui.expandedTasks[el.dataset.tid];
    render();
  },
  'task-add': (el, render) => {
    routineItemDraft = null;
    state.ui.routineItemEditor = { rid: el.dataset.rid, tid: '' };
    playSfx('panel_open');
    render();
  },
  'task-edit': (el, render) => {
    routineItemDraft = null;
    state.ui.routineItemEditor = { rid: el.dataset.rid, tid: el.dataset.tid || '' };
    playSfx('panel_open');
    render();
  },
  'task-del': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    if (!routine) return;
    const idx = routine.tasks.findIndex(item => item.id === el.dataset.tid);
    if (idx < 0) return;
    const [removed] = routine.tasks.splice(idx, 1);
    saveState();
    render();
    toastUndo(`Tarefa "${removed.title}" removida.`, () => {
      routine.tasks.splice(Math.min(idx, routine.tasks.length), 0, removed);
      saveState();
      render();
      toast('Tarefa restaurada!', 'emerald');
    });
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
    playSfx(subItem.done ? 'check' : 'uncheck');
    saveState();
    render();
  }
};

export function handleRotinaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
