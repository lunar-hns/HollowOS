import { state, saveState, persistRawState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  todayISO,
  todayDayPT,
  fmtDurationShort,
  plural,
  toast,
  toastUndo,
  dispatchAction
} from '../utils.js';
import { confirmModal, closeModal, openActionSheet, openModal } from '../ui.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { applyTaskSync, syncLabel } from '../services/sync.js';
import { icon } from '../icons.js';
import { renderSwipeRow } from '../services/swipe.js';
import {
  getWorkoutModalityLabel,
  isTaskActiveToday,
  getTodayDynamicItems,
  getRoutedItemsForRoutine
} from '../services/sessionBuilders.js';
import { calcCurrentStreak, renderWeeklyTracker, renderStatisticsView, renderDadosSection } from './dados.js';
import { renderScale } from './bemestar.js';
import { LEVELS, suggestNow, wellnessDay } from '../services/wellness.js';
import { isStandaloneTaskActiveToday, isStandaloneTaskDoneToday } from '../services/standaloneTasks.js';
import { byUrgency, dayItems, moduleItemAction, moduleItems, scoreOf, urgency } from '../services/dayPlan.js';
import { habitsOn, toggleHabit } from '../services/habits.js';
import { AREAS, areaById, areaOf, areaStats } from '../services/areas.js';
import { dayMeals } from '../services/dietModel.js';
import { dishThumb } from '../services/dishArt.js';
import { isHidden } from '../services/registry.js';
import { ROUTINE_MODELS, buildRoutine, modelMinutes } from '../services/models/rotinas.js';
import { FILL_ACTIONS, renderFillCard } from './preencher.js';
import { openSleepModal, openHojeMealsModal, openStandaloneTaskModal, openRoutineModal, openMoodModal, openQuickActionsModal } from './rotinaModais.js';

/* -------------------- HELPERS: TAREFAS AVULSAS / RECORRENTES (FORA DA ROTINA) -------------------- */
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

/** Linha de um item vindo de um módulo: com `open`, o toque leva à página; sem, marca na hora. */
function renderModuleRow(it) {
  const { action, attrs } = moduleItemAction(it);
  const attrStr = Object.entries(attrs).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ');
  return renderSwipeRow({
    id: `mod_${it.mod}_${it.id}`,
    cls: it.done ? 'is-done' : '',
    surfaceAttrs: `data-action="${action}" ${attrStr} role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${it.done ? 'on' : ''}" aria-hidden="true">${it.done ? '✓' : (it.open ? icon(it.ico, 11) : '')}</span>`,
    titleHtml: esc(it.title),
    metaHtml: `<span class="primary">${esc(it.label)}</span>${it.sub ? `<span class="meta-sep">·</span><span>${esc(it.sub)}</span>` : ''}`,
    rightSwipe: { label: it.open ? 'Abrir' : (it.done ? 'Desfazer' : 'Feito'), ico: it.open ? 'chevronRight' : 'check', tone: 'accent', action, attrs },
    showDesktopMore: false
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
    it => it.kind !== 'workout' && it.kind !== 'meal' && !(it.kind === 'news' && isHidden('noticias'))
      && !((it.kind === 'med' || it.kind === 'maint') && isHidden('saude'))
  );
}

const renderProjectActionRow = (pa) => renderSwipeRow({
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
});

const renderTrackedMediaRow = (m) => renderSwipeRow({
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
});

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
  return pendingStandalone + allDynamic + moduleItems(today).filter(i => !i.done).length + projCount + trackedMedia;
}

/** Métrica do dia: ícone, valor e barra de progresso. */
function metric({ ico, label, val, pct, color, attrs }) {
  return `
    <button type="button" class="gh-metric-btn ${pct >= 100 ? 'is-done' : ''}" style="--m:${color}" ${attrs}>
      <span class="gh-metric-head"><span class="gh-metric-ico">${icon(pct >= 100 ? 'check' : ico, 13)}</span>${label}</span>
      <span class="gh-metric-val">${esc(val)}</span>
      <span class="gh-metric-bar"><i style="width:${Math.min(100, pct)}%"></i></span>
    </button>`;
}

const LATE = 'Atrasados';
/** Tudo que falta para os 100%, com um toque para resolver ou abrir. */
function openDayLeftModal() {
  dayLeftOpen = true;
  const today = todayISO();
  const items = dayItems(today);
  const left = byUrgency(items.filter((i) => !i.done));
  const late = left.filter((i) => urgency(i).late);
  const rest = left.filter((i) => !late.includes(i));
  // Grupos na ordem de sempre (rotinas, tarefas, remédios…); dentro de cada um, o que tem hora vem antes.
  const names = [...new Set(items.map((i) => i.group))].filter((g) => rest.some((i) => i.group === g));
  const groups = [...(late.length ? [[LATE, late]] : []), ...names.map((g) => [g, rest.filter((i) => i.group === g)])];
  const meta = (i, name) => {
    const text = [name === LATE ? i.group : '', i.sub].filter(Boolean).join(' · ');
    return text ? `<span class="tiny muted">${esc(text)}</span>` : '';
  };
  openModal(`Hoje: ${scoreOf(items)}%`, `
    ${left.length ? `<p class="small muted mb-3">${left.length === 1 ? 'Falta 1 item' : `Faltam ${left.length} itens`} para fechar o dia.</p>` : '<p class="small mb-3">Tudo de hoje está feito.</p>'}
    ${groups.map(([name, list]) => `
      <div class="day-left-group ${name === LATE ? 'is-late' : ''}"><span>${esc(name)}</span><span>${list.length}</span></div>
      <div class="list-stack">
        ${list.map((i) => `
        <button type="button" class="diet-pick-row day-left-row" ${i.nav ? 'data-nav="1"' : ''} ${i.attrs}>
          <span class="hub-tile-ico">${icon(i.ico, 15)}</span>
          <span class="flex-1" style="min-width:0;text-align:left"><strong class="small trunc-1">${esc(i.title)}</strong>${meta(i, name)}</span>
          <span class="dim">${icon(i.nav ? 'chevronRight' : 'check', 15)}</span>
        </button>`).join('')}
      </div>`).join('')}`,
  `<button type="button" class="btn w-full day-left-nav" data-nav="1" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="dados">Ver histórico</button>`, { noAutoFocus: true, preserveScroll: true, onClose: () => { dayLeftOpen = false; } });
}

/** Itens que abrem outra tela fecham a lista antes; os que marcam na hora a atualizam. */
let dayLeftOpen = false;
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const row = e.target.closest?.('.day-left-row, .day-left-nav');
    if (row?.dataset.nav) closeModal();
    else if (row) setTimeout(() => { if (dayLeftOpen) openDayLeftModal(); }, 0);
  }, true);
}

/** Energia de agora em um toque; com pouca energia, oferece o modo Lite. */
function renderEnergyRow(today) {
  const { energy } = wellnessDay(state, today);
  const low = energy > 0 && energy <= 2;
  return `
    <div class="gh-energy">
      <span class="tiny muted">${energy ? `Energia ${LEVELS[energy - 1].toLowerCase()}` : 'Sua energia agora?'}</span>
      ${low && !state.ui.lowBattery
        ? '<button type="button" class="btn btn-xs btn-primary" data-action="toggle-low-battery">Ligar modo Lite</button>'
        : renderScale('energy', energy, 'Energia')}
    </div>`;
}

let nowSkip = 0;

/** Uma coisa por vez: evita ter que escolher no meio da lista. */
function renderNowCard(today) {
  const dayKey = todayDayPT();
  const rt = resolveShiftRoutine(today);
  const open = rt && rt.completedDate !== today
    ? rt.tasks.filter((t) => isTaskActiveToday(t, dayKey, today) && !t.done && (!state.ui.lowBattery || t.essential))
    : [];
  const tasks = (state.standaloneTasks || []).filter((t) => isStandaloneTaskActiveToday(t, dayKey, today) && !isStandaloneTaskDoneToday(t, today));
  const d = new Date();
  const list = suggestNow(state, d.getHours() * 60 + d.getMinutes(), {
    routine: open.length ? { id: rt.id, name: rt.name, next: open[0].title, left: open.length } : null,
    tasks
  });
  if (!list.length) return '';
  const it = list[nowSkip % list.length];
  const look = {
    med: ['heart', 'Já tomei', `data-action="med-toggle" data-gid="${esc(it.gid)}" data-id="${esc(it.id)}"`],
    routine: ['play', 'Começar', `data-action="session-start-routine" data-id="${esc(it.id)}"`],
    meal: ['utensils', 'Já comi', `data-action="meal-toggle" data-id="${esc(it.id)}"`],
    task: ['target', 'Só 5 min', `data-action="session-start-task-focus" data-id="${esc(it.id)}" data-title="${esc(it.title)}" data-min="5"`],
    water: ['droplet', 'Bebi', 'data-action="water-quick-inc"']
  }[it.kind];
  return `
    <section class="panel now-card" aria-label="Agora">
      <span class="now-ico" aria-hidden="true">${icon(look[0], 18)}</span>
      <span class="now-body">
        <span class="tiny mono primary">AGORA</span>
        <strong class="small now-title">${esc(it.title)}</strong>
        <span class="tiny muted">${esc(it.sub)}</span>
      </span>
      <span class="now-actions">
        <button type="button" class="btn btn-sm btn-primary" ${look[2]}>${look[1]}</button>
        ${list.length > 1 ? '<button type="button" class="btn btn-xs btn-ghost" data-action="now-other">Outra</button>' : ''}
      </span>
    </section>`;
}

/** Som ao fechar o dia: só na passagem para 100% com o app aberto, uma vez por dia. */
let lastScore = null;
let celebratedOn = '';
function celebrateOnce(today, score) {
  const reached = lastScore?.day === today && lastScore.score < 100 && score === 100;
  lastScore = { day: today, score };
  if (!reached || celebratedOn === today) return;
  celebratedOn = today;
  setTimeout(() => playSfx('complete'), 350); // depois do som do próprio item
}

/* -------------------- RENDER: WIDGET PRINCIPAL ESTILO GOOGLE HEALTH (HOJE) -------------------- */
function renderTodayStrip(today, items) {
  const waterBlocks = Math.max(0, Math.min(6, Number(state.tracker.waterBlocks) || 0));
  const sleepHours = Math.max(0, Number(state.tracker.sleepHours) || 0);
  const sleepGoal = Math.max(4, Math.min(12, Number(state.tracker.sleepGoal) || 8));
  const meals = state.diet?.meals || [];
  const doneMeals = meals.filter(m => m.done).length;
  const totalMeals = meals.length;
  const workoutDone = state.tracker.workoutDoneDate === today;
  const left = items.filter((i) => !i.done).length;
  const scoreToday = scoreOf(items);
  const streak = calcCurrentStreak();
  const userName = String(state.profile?.name || '').trim();

  const waterPct = Math.round((waterBlocks / 6) * 100);
  const sleepPct = Math.min(100, Math.round((sleepHours / sleepGoal) * 100));
  const sleepText = sleepHours > 0 ? `${String(sleepHours.toFixed(1)).replace(/\.0$/, '')}h` : '—';
  const mealsPct = totalMeals ? Math.round((doneMeals / totalMeals) * 100) : 0;

  // 3 anéis: o de fora é o dia inteiro (mesmo número do centro); dentro, dieta e água.
  const full = scoreToday === 100;
  celebrateOnce(today, scoreToday);
  const r1 = 59; const c1 = 2 * Math.PI * r1;
  const r2 = 50; const c2 = 2 * Math.PI * r2;
  const r3 = 41; const c3 = 2 * Math.PI * r3;

  const off1 = (c1 * (1 - scoreToday / 100)).toFixed(2);
  const off2 = (c2 * (1 - mealsPct / 100)).toFixed(2);
  const off3 = (c3 * (1 - waterPct / 100)).toFixed(2);

  return `
    <section class="panel panel-hero gh-widget ${full ? 'is-full' : ''}">
      <div class="between" style="gap:8px;flex-wrap:nowrap">
        <div class="row" style="gap:8px;min-width:0;flex-wrap:nowrap">
          ${state.profile?.avatarUrl
            ? `<img src="${esc(state.profile.avatarUrl)}" alt="" class="user-avatar-sm">`
            : ''}
          <div class="sec-title trunc-1">${userName ? `Olá, ${esc(userName)}` : 'Hoje'}</div>
          ${streak > 0 ? `<span class="badge badge-cyan">${streak}d</span>` : ''}
        </div>
        <button type="button" class="btn btn-xs" style="flex-shrink:0" data-action="open-session-picker">${icon('play', 12)} Iniciar</button>
      </div>

      <div class="gh-body">
        <button
          type="button"
          class="gh-rings-wrap"
          style="background:none;border:none;padding:0;cursor:pointer"
          data-action="day-left-open"
          aria-label="Dia em ${scoreToday}%. ${left ? `${left === 1 ? 'Falta 1 item' : `Faltam ${left} itens`}` : 'Tudo feito'}"
        >
          <svg class="gh-rings-svg" viewBox="0 0 128 128" aria-hidden="true">
            <circle class="gh-ring-bg" cx="64" cy="64" r="${r1}"></circle>
            <circle class="gh-ring-fg" cx="64" cy="64" r="${r1}" stroke="${full ? 'var(--accent)' : 'var(--text)'}" stroke-dasharray="${c1.toFixed(2)}" stroke-dashoffset="${off1}"></circle>

            <circle class="gh-ring-bg" cx="64" cy="64" r="${r2}"></circle>
            <circle class="gh-ring-fg" cx="64" cy="64" r="${r2}" stroke="#3ee8c0" stroke-dasharray="${c2.toFixed(2)}" stroke-dashoffset="${off2}"></circle>

            <circle class="gh-ring-bg" cx="64" cy="64" r="${r3}"></circle>
            <circle class="gh-ring-fg" cx="64" cy="64" r="${r3}" stroke="#38bdf8" stroke-dasharray="${c3.toFixed(2)}" stroke-dashoffset="${off3}"></circle>
          </svg>
          <div class="gh-rings-center">
            <span class="gh-score-val">${scoreToday}%</span>
            <span class="gh-score-sub">${left ? `${left === 1 ? 'FALTA' : 'FALTAM'} ${left}` : 'FEITO'}</span>
          </div>
        </button>

        <div class="gh-metrics">
          ${metric({ ico: 'droplet', label: 'Água', val: `${(waterBlocks * 0.5).toFixed(1).replace('.', ',')}/3 L`, pct: waterPct, color: '#38bdf8', attrs: 'data-action="water-quick-inc" aria-label="Água: somar 500 ml"' })}
          ${metric({ ico: 'utensils', label: 'Dieta', val: `${doneMeals}/${totalMeals}`, pct: mealsPct, color: '#3ee8c0', attrs: 'data-action="hoje-meals-modal" aria-label="Refeições de hoje"' })}
          ${metric({ ico: 'moon', label: 'Sono', val: sleepHours > 0 ? `${sleepText.replace('.', ',')}/${sleepGoal}h` : 'Anotar', pct: sleepPct, color: '#c084fc', attrs: 'data-action="sleep-log-open" aria-label="Registrar sono"' })}
          ${metric({ ico: 'dumbbell', label: 'Treino', val: workoutDone ? 'Feito' : 'Abrir', pct: workoutDone ? 100 : 0, color: '#fbbf24', attrs: 'data-action="switch-tab" data-tab="04" aria-label="Treino"' })}
        </div>
      </div>
      ${renderEnergyRow(today)}
    </section>
  `;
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

/* -------------------- PAINEL DO DIA: 8 ÁREAS, UMA ABERTA POR VEZ -------------------- */
const ROWS_SHOWN = 4;
let rowsExpanded = false;

/** Área aberta: a escolhida, ou a primeira com algo pendente (rotina, depois a mais urgente). */
function openArea(items, stats) {
  if (areaById(state.ui.homeArea) && state.ui.homeAreaDate === todayISO()) return areaById(state.ui.homeArea);
  if (stats.rotinas.left) return areaById('rotinas');
  const first = byUrgency(items.filter((i) => !i.done))[0];
  return areaById(first ? areaOf(first) : 'tarefas');
}

const RING = 2 * Math.PI * 19;
function renderAreaTile(area, st, active) {
  const done = st.total > 0 && !st.left;
  const text = done ? 'feito' : st.total ? `${st.done}/${st.total}` : 'livre';
  return `
    <button type="button" class="area-tile ${active ? 'active' : ''} ${done ? 'is-done' : ''} ${st.total ? '' : 'is-free'}" data-tone="${area.tone}" data-action="home-area" data-id="${area.id}" aria-pressed="${active}" aria-label="${area.label}: ${st.total ? `${st.done} de ${st.total} feitos` : 'nada para hoje'}">
      <span class="area-ring">
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"></circle>${st.pct ? `<circle class="fg" cx="22" cy="22" r="19" stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="${(RING * (1 - st.pct / 100)).toFixed(1)}"></circle>` : ''}</svg>
        ${icon(done ? 'check' : area.ico, 17)}
      </span>
      <span class="area-name">${area.label}</span>
      <span class="area-count mono">${text}</span>
    </button>`;
}

/** Rotina em uma linha: progresso, próximo passo e começar. Tocar no nome mostra os passos. */
function renderRoutineRow(rt, today) {
  const dayKey = todayDayPT();
  const tasks = rt.tasks.filter((t) => isTaskActiveToday(t, dayKey, today) && (!state.ui.lowBattery || t.essential));
  const n = tasks.filter((t) => t.done).length;
  const done = rt.completedDate === today || (tasks.length > 0 && n >= tasks.length);
  const open = state.ui.hojeRoutineExpanded && state.ui.activeRoutineId === rt.id;
  const next = tasks.find((t) => !t.done);
  const mins = Math.round(tasks.filter((t) => !t.done).reduce((a, t) => a + (Number(t.durationSec) || 0), 0) / 60);
  const pct = done ? 100 : tasks.length ? Math.round((n / tasks.length) * 100) : 0;
  const tone = { sun: 'amber', moon: 'violet', target: 'sky', dumbbell: 'rose', coffee: 'orange', book: 'sky', flame: 'orange', activity: 'rose' }[getRoutineShiftIcon(rt)] || 'emerald';
  return `
    <div class="rt-row ${open ? 'is-open' : ''} ${done ? 'is-done' : ''}" data-tone="${tone}">
      <div class="rt-row-top">
        <button type="button" class="rt-row-main" data-action="routine-icon-tap" data-id="${esc(rt.id)}" aria-expanded="${!!open}">
          <span class="hub-tile-ico">${icon(done ? 'check' : getRoutineShiftIcon(rt), 17)}</span>
          <span class="rt-row-txt">
            <span class="rt-row-name"><strong class="trunc-1">${esc(rt.name)}</strong><span class="tiny mono muted">${done ? 'feita' : `${n}/${tasks.length}`}${!done && mins ? ` · ${mins} min` : ''}</span></span>
            ${done ? '' : `<span class="tiny muted trunc-1">${next ? esc(next.title) : 'Nada para hoje'}</span>`}
          </span>
        </button>
        ${open ? `<button type="button" class="btn btn-icon" data-action="routine-open-detail" data-id="${esc(rt.id)}" aria-label="Configurar rotina">${icon('sliders', 15)}</button>` : ''}
        ${!done && tasks.length ? `<button type="button" class="rt-row-play" data-action="session-start-routine" data-id="${esc(rt.id)}" aria-label="Começar ${esc(rt.name)}">${icon('play', 15)}</button>` : ''}
      </div>
      <span class="rt-row-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
      ${open ? `<div class="list-stack rt-row-steps">${tasks.map((t, i) => renderTaskCard(rt.id, t, i, tasks.length)).join('') || '<p class="tiny muted">Nenhum passo hoje.</p>'}</div>` : ''}
    </div>`;
}

/** Linha simples para o que não tem cartão próprio: refeição (com a figura do prato), água, sono, treino. */
function renderPlainRow(i) {
  const meal = i.kind === 'meal' ? dayMeals(state, todayDayPT()).find((m) => m.meal.id === i.refId) : null;
  return `
    <button type="button" class="diet-pick-row home-row ${i.done ? 'is-done' : ''}" aria-pressed="${!!i.done}" ${i.attrs}>
      ${meal?.dish && !meal.free ? dishThumb(meal.dish, 42) : `<span class="hub-tile-ico">${icon(i.ico, 15)}</span>`}
      <span class="flex-1" style="min-width:0"><strong class="small trunc-1">${esc(meal?.dish && !meal.free ? meal.dish.name : i.title)}</strong><span class="tiny muted trunc-1">${esc(meal ? `${meal.meal.name}${meal.meal.time ? ` · ${meal.meal.time}` : ''}` : i.sub || i.group)}</span></span>
      ${i.nav && !i.done ? `<span class="dim">${icon('chevronRight', 15)}</span>` : `<span class="chk ${i.done ? 'on' : ''}" aria-hidden="true">${i.done ? '✓' : ''}</span>`}
    </button>`;
}

/** Convites da área (não contam no dia): próxima ação de projeto com sino e itens da estante com sino. */
function areaInvites(area) {
  if (area.id === 'foco') {
    return (state.projects || []).filter((p) => p.status === 'Ativo' && p.tracked).flatMap((p) => {
      for (const ms of p.milestones || []) {
        const task = (ms.tasks || []).find((t) => !t.done);
        if (task) return [renderProjectActionRow({ pid: p.id, mid: ms.id, projectName: p.name, task })];
      }
      return [];
    });
  }
  if (area.id === 'lazer') return (state.vida?.mediaItems || []).filter((m) => m.tracked && m.status !== 'Concluído').map(renderTrackedMediaRow);
  return [];
}

function renderDayPanel(today, items) {
  const stats = areaStats(items);
  const area = openArea(items, stats);
  const mine = items.filter((i) => areaOf(i) === area.id);
  const showDone = !!state.ui.showCompletedTasksToday;
  const nDone = mine.filter((i) => i.done).length;

  const dynamic = getEligibleDynamicTasks(todayDayPT(), today);
  const modules = moduleItems(today);
  const rowOf = (i) => {
    if (i.key.startsWith('task_')) return renderStandaloneTaskRow(state.standaloneTasks.find((t) => `task_${t.id}` === i.key), i.done);
    if (i.mod) return renderModuleRow(modules.find((m) => `${m.mod}_${m.id}` === i.key));
    const dyn = dynamic.find((d) => d.itemKey === i.key);
    return dyn ? renderDynamicTaskRow(dyn, i.done) : renderPlainRow(i);
  };

  let body = '';
  let more = '';
  if (area.id === 'rotinas') {
    const order = byUrgency(state.routines.map((rt) => ({ rt, time: rt.completedDate === today ? '' : rt.reminderTime }))).map((x) => x.rt);
    body = [...order.filter((r) => r.completedDate !== today), ...order.filter((r) => r.completedDate === today)].map((rt) => renderRoutineRow(rt, today)).join('');
  } else if (area.id === 'habitos') {
    const list = habitsOn(today);
    body = list.length ? `<div class="habit-chips is-grid" id="hoje-habits-card">${list.map((h) => `
      <button type="button" class="habit-chip ${h.done ? 'on' : ''}" data-action="habit-toggle" data-id="${esc(h.id)}" aria-pressed="${h.done}">
        <span class="habit-chip-ico">${icon(h.done ? 'check' : h.ico, 18)}</span><span>${esc(h.label)}</span>
      </button>`).join('')}</div>` : '';
  } else {
    const pending = [...byUrgency(mine.filter((i) => !i.done)).map(rowOf), ...areaInvites(area)];
    const fold = pending.length > ROWS_SHOWN + 1;
    body = (fold && !rowsExpanded ? pending.slice(0, ROWS_SHOWN) : pending).join('') + (showDone ? mine.filter((i) => i.done).map(rowOf).join('') : '');
    if (fold) more = `<button type="button" class="btn btn-ghost" data-action="tasks-more" aria-expanded="${rowsExpanded}">${rowsExpanded ? 'Ver menos' : `Ver mais ${pending.length - ROWS_SHOWN}`}</button>`;
  }
  const add = {
    rotinas: `<button type="button" class="btn btn-xs lite-glow-btn ${state.ui.lowBattery ? 'active' : ''}" data-action="toggle-low-battery" aria-pressed="${!!state.ui.lowBattery}">Lite</button><button type="button" class="btn btn-xs" data-action="routine-models">+ Rotina</button>`,
    habitos: '<button type="button" class="btn btn-xs" data-action="habit-edit">+ Hábito</button>',
    tarefas: '<button type="button" class="btn btn-xs" data-action="standalone-task-add">+ Tarefa</button>'
  }[area.id] || '';
  const eye = nDone && !['rotinas', 'habitos'].includes(area.id)
    ? `<button type="button" class="btn btn-icon ${showDone ? 'btn-cyan' : ''}" data-action="tasks-toggle-completed" aria-pressed="${showDone}" aria-label="${showDone ? 'Esconder feitos' : 'Ver feitos'}">${icon(showDone ? 'eye' : 'eyeOff', 15)}</button>` : '';
  const links = area.links.filter((l) => !isHidden(l.id));
  return `
    <section class="panel day-panel" id="hoje-tasks-card" aria-label="Seu dia por área">
      <div class="area-grid">${AREAS.map((a) => renderAreaTile(a, stats[a.id], a.id === area.id)).join('')}</div>
      <div class="area-body" data-tone="${area.tone}" data-area="${area.id}">
        <div class="between" style="gap:8px"><strong class="area-title">${area.label}</strong><div class="row" style="gap:6px">${eye}${add}</div></div>
        ${body ? `<div class="list-stack">${body}</div>${more}` : `<p class="small muted area-empty">${mine.length ? 'Tudo feito por hoje.' : 'Nada para hoje.'}</p>`}
        ${links.length ? `<div class="area-links">${links.map((l) => `<button type="button" class="area-link" ${l.attrs}>${icon(l.ico, 13)}${l.label}</button>`).join('')}</div>` : ''}
      </div>
    </section>`;
}

function openRoutineModels() {
  openModal('Nova rotina', `
    <div class="list-stack">${ROUTINE_MODELS.map((m, i) => `
      <button type="button" class="diet-pick-row" data-action="routine-model" data-idx="${i}">
        <span class="hub-tile-ico">${icon(m.ico, 16)}</span>
        <span class="flex-1" style="min-width:0"><strong class="small">${m.name}</strong><span class="tiny muted" style="display:block">${m.steps.length} passos · ${modelMinutes(m)} min · ${m.time}</span></span>
        <span class="dim">${icon('plus', 15)}</span>
      </button>`).join('')}</div>`,
  '<button type="button" class="btn w-full" data-action="routine-add">Criar do zero</button>', { noAutoFocus: true });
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
    isDone ? 'Concluído' : (totalShown ? `${pct}% · ${plural(totalShown - doneShown, 'restante', 'restantes')}` : 'Vazio')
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
                <span class="routine-card-count">${rDone ? 'Feita' : `${rDoneCount}/${rTotal}`}</span>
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

/* -------------------- TELA INTERNA DA ROTINA: CONFIGURAÇÃO UNIFICADA POR DIA DA SEMANA -------------------- */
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
  const items = dayItems(today);
  return renderTodayStrip(today, items) + renderNowCard(today) + renderDayPanel(today, items) + renderFillCard();
}

/* -------------------- EVENTOS -------------------- */
const findRoutine = (id) => state.routines.find(item => item.id === id);

const CLICK_ACTIONS = {
  ...FILL_ACTIONS,
  'day-left-open': () => openDayLeftModal(),
  'home-area': (el, render) => {
    const { id } = el.dataset;
    rowsExpanded = false;
    Object.assign(state.ui, { homeArea: id, homeAreaDate: todayISO() });
    haptic('light');
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'routine-models': () => openRoutineModels(),
  'routine-model': (el, render) => {
    const model = ROUTINE_MODELS[Number(el.dataset.idx)];
    if (!model) return;
    const rt = buildRoutine(model, uid);
    state.routines.push(rt);
    Object.assign(state.ui, { activeRoutineId: rt.id, hojeRoutineExpanded: true });
    saveState();
    closeModal();
    render();
    toastUndo(`Rotina "${rt.name}" criada.`, () => { state.routines = state.routines.filter((r) => r.id !== rt.id); saveState(); render(); });
  },
  'tasks-more': (_, render) => { rowsExpanded = !rowsExpanded; playSfx('tap_soft'); render(); },
  'quick-mood': () => openMoodModal(),
  'quick-edit': (_, render) => openQuickActionsModal(render),
  'habit-toggle': (el, render) => {
    const on = toggleHabit(el.dataset.id, todayISO());
    haptic('light');
    playSfx(on ? 'check' : 'uncheck');
    saveState();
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
  'now-other': (_, render) => { nowSkip++; playSfx('click'); render(); },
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
    if (allClear) toast('Todas as tarefas concluídas!', 'emerald');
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

    if (date !== todayISO()) delete entry.dayScore; // dia corrigido à mão: volta a contar pelos campos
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
      toast(`${routine.name} concluída!`, 'emerald');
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
        isDone ? 'Concluído' : `${pct}% · ${plural(total - done, 'restante', 'restantes')}`
      ].filter(Boolean).join(' · ');
    }

    const cardTab = document.querySelector(`.routine-card-tab[data-id="${CSS.escape(routine.id)}"]`);
    if (cardTab) {
      const cnt = cardTab.querySelector('.routine-card-count');
      if (cnt) cnt.textContent = (total > 0 && done === total) ? 'Feita' : `${done}/${total}`;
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
