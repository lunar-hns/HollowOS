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
import { closeModal, openModal } from '../ui.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { applyTaskSync, syncLabel } from '../services/sync.js';
import { icon } from '../icons.js';
import { renderSwipeRow } from '../services/swipe.js';
import {
  getWorkoutModalityLabel,
  routineDone,
  routineSteps,
  settleRoutine,
  getTodayDynamicItems
} from '../services/sessionBuilders.js';
import { calcCurrentStreak } from './dados.js';
import { renderScale } from './bemestar.js';
import { LEVELS, suggestNow, wellnessDay } from '../services/wellness.js';
import { isStandaloneTaskActiveToday, isStandaloneTaskDoneToday, taskWhen } from '../services/standaloneTasks.js';
import { byUrgency, dayItems, minutesOf, moduleItemAction, moduleItems, scoreOf, urgency } from '../services/dayPlan.js';
import { addDays } from '../services/lifeModel.js';
import { habitsOn, toggleHabit } from '../services/habits.js';
import { AREAS, areaById, areaOf, areaStats } from '../services/areas.js';
import { dayMeals } from '../services/dietModel.js';
import { dishThumb } from '../services/dishArt.js';
import { isHidden } from '../services/registry.js';
import { ROUTINE_MODELS, LIVE_ROUTINE_MODEL, buildRoutine, modelMinutes, parseStep, stepIdeas } from '../services/models/rotinas.js';
import { AUTO_SLOT_PRESETS, collectSlotPendingItems, describeSlotConfig } from '../services/lifeActions.js';
import { FILL_ACTIONS, renderFillCard } from './preencher.js';
import { openSleepModal, openHojeMealsModal, openStandaloneTaskModal, openRoutineModal, openMoodModal, openQuickActionsModal } from './rotinaModais.js';

/* -------------------- HELPERS: TAREFAS AVULSAS / RECORRENTES (FORA DA ROTINA) -------------------- */
function renderStandaloneTaskRow(task, doneToday) {
  const label = taskWhen(task, todayISO());
  const metaParts = [
    label ? `<span class="primary">${esc(label)}</span>` : '',
    task.tag && task.tag !== 'Pessoal' ? `<span>${esc(task.tag)}</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');
  const repeats = task.recurrence === 'daily' || task.recurrence === 'weekdays';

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
      ...(doneToday || repeats ? [] : [{ label: 'Amanhã', ico: 'chevronRight', tone: 'neutral', action: 'standalone-task-later', attrs: { id: task.id } }]),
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
  cls: pa.task.done ? 'is-done' : '',
  surfaceAttrs: `data-action="ptask-toggle" data-pid="${esc(pa.pid)}" data-mid="${esc(pa.mid)}" data-tid="${esc(pa.task.id)}" role="button" tabindex="0"`,
  leadingHtml: `<span class="chk ${pa.task.done ? 'on' : ''}" aria-hidden="true">${pa.task.done ? '✓' : ''}</span>`,
  titleHtml: esc(pa.task.text),
  metaHtml: `<span class="primary">Projeto</span><span class="meta-sep">·</span><span>${esc(pa.projectName)}</span>`,
  rightSwipe: {
    label: pa.task.done ? 'Reabrir' : 'Feito',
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

/** Tarefas de hoje que dá para passar para amanhã (as que se repetem já voltam sozinhas). */
const deferrable = (today) => (state.standaloneTasks || []).filter((t) => !['daily', 'weekdays'].includes(t.recurrence)
  && isStandaloneTaskActiveToday(t, todayDayPT(), today) && !isStandaloneTaskDoneToday(t, today));

const LATE = 'Passou da hora';
/** Tudo que falta para os 100%, com um toque para resolver ou abrir. */
function openDayLeftModal() {
  const today = todayISO();
  const items = dayItems(today);
  const left = byUrgency(items.filter((i) => !i.done));
  const nLater = deferrable(today).length;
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
  `${nLater ? `<button type="button" class="btn" data-action="tasks-later-all">Adiar ${nLater === 1 ? 'tarefa' : `${nLater} tarefas`}</button>` : ''}<button type="button" class="btn ${nLater ? '' : 'w-full'} day-left-nav" data-nav="1" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="dados">Ver histórico</button>`, { noAutoFocus: true, preserveScroll: true, onClose: () => { dayLeftOpen = false; } });
  dayLeftOpen = true; // depois de abrir: redesenhar a lista também chama o onClose anterior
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
  if (state.ui.lowBattery) return `
    <div class="gh-energy">
      <span class="tiny muted">Modo Lite: hoje conta só o essencial</span>
      <button type="button" class="btn btn-xs" data-action="toggle-low-battery" aria-pressed="true">Desligar</button>
    </div>`;
  return `
    <div class="gh-energy">
      ${low
        ? '<button type="button" class="btn btn-xs btn-primary" data-action="toggle-low-battery">Ligar modo Lite</button>'
        : `<span class="tiny muted">${energy ? `Energia ${LEVELS[energy - 1].toLowerCase()}` : 'Sua energia agora?'}</span>`}
      ${renderScale('energy', energy, 'Energia')}
    </div>`;
}

let nowSkip = 0;

/** Rotina para sugerir agora: só com passo aberto, e a da manhã não volta à tarde (a não ser que a pessoa a tenha aberto). */
function routineForNow(today) {
  const open = (r) => routineSteps(r).some((t) => !t.done);
  const picked = state.ui.routineManualPickDate === today ? state.routines.find((r) => r.id === state.ui.activeRoutineId) : null;
  if (picked && open(picked)) return picked;
  const hour = new Date().getHours();
  const shift = hour >= 5 && hour < 12 ? /manh|acord/i : (hour >= 12 && hour < 18 ? /tarde|foco|trabalh/i : /noite|dormir/i);
  const list = state.routines.filter(open);
  return list.find((r) => shift.test(r.name)) || list.find((r) => hour < 12 || !/manh|acord/i.test(r.name)) || null;
}

/** Uma coisa por vez: evita ter que escolher no meio da lista. */
function renderNowCard(today) {
  const dayKey = todayDayPT();
  const rt = routineForNow(today);
  const open = rt
    ? routineSteps(rt).filter((t) => !t.done)
    : [];
  const tasks = (state.standaloneTasks || []).filter((t) => isStandaloneTaskActiveToday(t, dayKey, today) && !isStandaloneTaskDoneToday(t, today));
  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  // Com hora marcada, a tarefa só aparece perto dela.
  const near = tasks.filter((t) => !t.time || minutesOf(t.time) <= nowMin + 45).sort((a, b) => (minutesOf(a.time) ?? 1440) - (minutesOf(b.time) ?? 1440));
  const list = suggestNow(state, nowMin, {
    routine: open.length ? { id: rt.id, name: rt.name, next: open[0].title, left: open.length } : null,
    tasks: near
  });
  if (!list.length) return '';
  const it = list[nowSkip % list.length];
  const look = {
    med: ['heart', 'Já tomei', `data-action="med-toggle" data-gid="${esc(it.gid)}" data-id="${esc(it.id)}"`],
    routine: ['play', 'Começar', `data-action="session-start-routine" data-id="${esc(it.id)}"`],
    meal: ['utensils', 'Já comi', `data-action="meal-toggle" data-id="${esc(it.id)}"`],
    task: it.time ? ['clock', 'Feito', `data-action="standalone-task-toggle" data-id="${esc(it.id)}"`] : ['target', 'Só 5 min', `data-action="session-start-task-focus" data-id="${esc(it.id)}" data-title="${esc(it.title)}" data-min="5"`],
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
    trailParts.push(`<button type="button" class="btn btn-xs btn-cyan" data-action="routine-select" data-id="${esc(nestedRoutine.id)}">Abrir</button>`);
  } else if (childCount > 0) {
    trailParts.push(`<button type="button" class="btn btn-xs btn-ghost" data-action="task-expand" data-tid="${esc(task.id)}">${expanded ? 'Ocultar' : plural(childCount, 'passo', 'passos')}</button>`);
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

let autoArea = '';
/** Área aberta: a escolhida, ou a primeira com algo pendente (rotina, depois a mais urgente). A automática só troca quando acaba. */
function openArea(items, stats) {
  if (areaById(state.ui.homeArea) && state.ui.homeAreaDate === todayISO()) return areaById(state.ui.homeArea);
  if (!stats[autoArea]?.left) {
    const first = byUrgency(items.filter((i) => !i.done))[0];
    autoArea = stats.rotinas.left ? 'rotinas' : first ? areaOf(first) : 'tarefas';
  }
  return areaById(autoArea);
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
function renderRoutineRow(rt) {
  const tasks = routineSteps(rt);
  const n = tasks.filter((t) => t.done).length;
  const done = routineDone(rt);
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
            <span class="rt-row-name"><strong class="trunc-1">${esc(rt.name)}</strong><span class="tiny mono muted">${done ? 'feita' : tasks.length ? `${n}/${tasks.length}` : ''}${!done && mins ? ` · ${mins} min` : ''}</span></span>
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

/** Ações de projeto com sino concluídas hoje: ficam no olhinho para reabrir. */
const projectDoneToday = (today) => (state.projects || []).filter((p) => p.status === 'Ativo' && p.tracked)
  .flatMap((p) => (p.milestones || []).flatMap((ms) => (ms.tasks || []).filter((t) => t.done && t.completedDate === today)
    .map((task) => renderProjectActionRow({ pid: p.id, mid: ms.id, projectName: p.name, task }))));

/** Tarefas que não são de hoje (outro dia, ou com dia que passou há mais de uma semana): para achar, editar e apagar. */
function renderOtherTasks(today) {
  const order = (t) => t.onlyDate || '9';
  const list = (state.standaloneTasks || []).filter((t) => !t.done && !isStandaloneTaskActiveToday(t, todayDayPT(), today))
    .sort((a, b) => order(a).localeCompare(order(b)));
  return list.length ? `
    <details class="vida-details" id="hoje-other-tasks">
      <summary><span class="small muted">Outros dias</span><span class="tiny mono muted">${list.length}</span></summary>
      <div class="list-stack">${list.map((t) => `
        <button type="button" class="diet-pick-row" data-action="standalone-task-edit" data-id="${esc(t.id)}">
          <span class="flex-1" style="min-width:0"><strong class="small trunc-1">${esc(t.title)}</strong><span class="tiny muted">${esc(taskWhen(t, today))}</span></span>
          <span class="dim">${icon('edit', 15)}</span>
        </button>`).join('')}</div>
    </details>` : '';
}

function renderDayPanel(today, items) {
  const stats = areaStats(items);
  const area = openArea(items, stats);
  const mine = items.filter((i) => areaOf(i) === area.id);
  const showDone = !!state.ui.showCompletedTasksToday;
  const projectsDone = area.id === 'foco' ? projectDoneToday(today) : [];
  const nDone = mine.filter((i) => i.done).length + projectsDone.length;

  const dynamic = getEligibleDynamicTasks(todayDayPT(), today);
  const modules = moduleItems(today);
  const rowOf = (i) => {
    if (i.key.startsWith('task_')) return renderStandaloneTaskRow(state.standaloneTasks.find((t) => `task_${t.id}` === i.key), i.done);
    if (i.mod) return renderModuleRow(modules.find((m) => `${m.mod}_${m.id}` === i.key));
    const dyn = dynamic.find((d) => d.itemKey === i.key);
    return dyn ? renderDynamicTaskRow(dyn, i.done) : renderPlainRow(i);
  };

  let body;
  let more = '';
  if (area.id === 'rotinas') {
    const order = byUrgency(state.routines.map((rt) => ({ rt, time: routineDone(rt) ? '' : rt.reminderTime }))).map((x) => x.rt);
    const rank = (r) => (routineDone(r) ? 2 : routineSteps(r).length ? 0 : 1);
    const lifeLeft = collectSlotPendingItems({ areas: [], shift: 'any', maxItems: 25, includeUndated: true, includeExtras: true }, today, todayDayPT()).length;
    const dayRunBtn = lifeLeft ? `
      <button type="button" class="rt-day-hero" data-action="session-start-dayrun">
        <span class="rt-day-hero-ico">${icon('sparkles', 16)}</span>
        <span class="col flex-1" style="gap:1px;min-width:0">
          <strong class="small trunc-1">Resolver o dia</strong>
          <span class="tiny muted trunc-1">${lifeLeft === 1 ? '1 pendência aberta no app' : `${lifeLeft} pendências abertas no app`} · guiar passo a passo</span>
        </span>
        <span class="tiny mono primary bold">${icon('play', 12)}</span>
      </button>` : '';
    body = [0, 1, 2].flatMap((n) => order.filter((r) => rank(r) === n)).map(renderRoutineRow).join('') + dayRunBtn;
  } else if (area.id === 'habitos') {
    const list = isHidden('bemestar') ? [] : habitsOn(today);
    body = list.length ? `<div class="habit-chips is-grid" id="hoje-habits-card">${list.map((h) => `
      <button type="button" class="habit-chip ${h.done ? 'on' : ''}" data-action="habit-toggle" data-id="${esc(h.id)}" aria-pressed="${h.done}">
        <span class="habit-chip-ico">${icon(h.done ? 'check' : h.ico, 18)}</span><span>${esc(h.label)}</span>
      </button>`).join('')}</div>${state.ui.lowBattery ? '<p class="tiny muted">Hoje hábito é extra: só conta o que você marcar.</p>' : ''}` : '';
  } else {
    const pending = [...byUrgency(mine.filter((i) => !i.done)).map(rowOf), ...areaInvites(area)];
    const fold = pending.length > ROWS_SHOWN + 1;
    body = (fold && !rowsExpanded ? pending.slice(0, ROWS_SHOWN) : pending).join('') + (showDone ? [...mine.filter((i) => i.done).map(rowOf), ...projectsDone].join('') : '');
    if (fold) more = `<button type="button" class="btn btn-ghost" data-action="tasks-more" aria-expanded="${rowsExpanded}">${rowsExpanded ? 'Ver menos' : `Ver mais ${pending.length - ROWS_SHOWN}`}</button>`;
  }
  const add = {
    rotinas: `<button type="button" class="btn btn-xs lite-glow-btn ${state.ui.lowBattery ? 'active' : ''}" data-action="toggle-low-battery" aria-pressed="${!!state.ui.lowBattery}">Lite</button><button type="button" class="btn btn-xs" data-action="routine-models">+ Rotina</button>`,
    habitos: isHidden('bemestar') ? '' : '<button type="button" class="btn btn-xs" data-action="habit-edit">+ Hábito</button>',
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
        ${body ? `<div class="list-stack">${body}</div>${more}` : `<p class="small muted area-empty">${mine.length ? 'Tudo feito por hoje.' : state.ui.lowBattery ? 'Hoje pode ficar para depois.' : 'Nada para hoje.'}</p>`}
        ${area.id === 'tarefas' ? renderOtherTasks(today) : ''}
        ${links.length ? `<div class="area-links">${links.map((l) => `<button type="button" class="area-link" ${l.attrs}>${icon(l.ico, 13)}${l.label}</button>`).join('')}</div>` : ''}
      </div>
    </section>`;
}

function openRoutineModels() {
  openModal('Nova rotina', `
    <div class="list-stack">
      <button type="button" class="rt-day-hero" data-action="routine-model-live">
        <span class="rt-day-hero-ico">${icon('sparkles', 16)}</span>
        <span class="flex-1" style="min-width:0">
          <strong class="small" style="display:block">Resolver o dia (automática)</strong>
          <span class="tiny muted" style="display:block">Puxa sozinha remédios, contas, casa, foco e lazer</span>
        </span>
        <span class="dim">${icon('plus', 15)}</span>
      </button>
      ${ROUTINE_MODELS.map((m, i) => `
      <button type="button" class="diet-pick-row" data-action="routine-model" data-idx="${i}">
        <span class="hub-tile-ico">${icon(m.ico, 16)}</span>
        <span class="flex-1" style="min-width:0"><strong class="small">${m.name}</strong><span class="tiny muted" style="display:block">${m.steps.length} passos · ${modelMinutes(m)} min · ${m.time}</span></span>
        <span class="dim">${icon('plus', 15)}</span>
      </button>`).join('')}
    </div>`,
  '<button type="button" class="btn w-full" data-action="routine-add">Criar do zero</button>', { noAutoFocus: true });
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

const STEP_KINDS = [
  ['normal', 'Comum', ''],
  ['auto_slot', 'Pendências do dia', 'Pendências do dia'],
  ['water', 'Água (+500ml)', 'Beber água'],
  ['health', 'Remédio', 'Tomar remédio'],
  ['meal', 'Refeição', 'Fazer refeição'],
  ['session_kitchen', 'Modo Cozinha', 'Cozinhar refeição'],
  ['workout', 'Treino', 'Treino do dia'],
  ['session_study', 'Estudos / Foco', 'Sessão de estudos'],
  ['flashcards', 'Cartões (revisão)', 'Revisar cartões'],
  ['session_body_mind', 'Mente / Respiração', 'Respirar e acalmar'],
  ['project_sprint', 'Ação de Projeto', 'Avançar no projeto'],
  ['habit', 'Hábito', 'Cumprir hábito'],
  ['sleep', 'Registrar sono', 'Registrar sono'],
  ['energy_mood', 'Energia e humor', 'Check-in de energia'],
  ['session_journal', 'Cadernos', 'Escrever nos Cadernos'],
  ['session_news', 'Notícias', 'Ler notícias do dia'],
  ['subroutine', 'Sub-rotina', 'Rodar sub-rotina']
];
const KIND_IDS = new Set(STEP_KINDS.map(([k]) => k));
const SLOT_AREA_IDS = ['corpo', 'comida', 'tarefas', 'foco', 'casa', 'lazer', 'habitos'];

function syncTypeToDraftKind(syncType) {
  if (!syncType) return 'normal';
  if (syncType === 'workout_item') return 'workout';
  return KIND_IDS.has(syncType) ? syncType : 'link';
}

function ensureRoutineItemDraft() {
  const ed = state.ui.routineItemEditor;
  if (!ed) return null;
  if (routineItemDraft && routineItemDraft.rid === ed.rid && routineItemDraft.tid === (ed.tid || '')) {
    return routineItemDraft;
  }
  const rt = findRoutine(ed.rid);
  const existing = ed.tid ? rt?.tasks?.find(t => t.id === ed.tid) : null;
  const kind = syncTypeToDraftKind(existing?.syncType);
  const slot = existing?.slotConfig || {};
  routineItemDraft = {
    rid: ed.rid,
    tid: existing?.id || '',
    title: existing?.title || '',
    onlyDate: existing?.onlyDate || '',
    linkLabel: kind === 'link' ? (syncLabel(existing) || 'Já ligado') : '',
    durationMin: existing?.durationSec ? Math.round(existing.durationSec / 60) : 0,
    essential: !!existing?.essential,
    allDays: !Array.isArray(existing?.days) || existing.days.length === 0,
    days: Array.isArray(existing?.days) && existing.days.length ? [...existing.days] : [...DAYS_PT],
    kind,
    workoutMode: existing?.workoutMode || 'pick', // 'pick' (Escolher na hora) | 'fixed' (Treino fixo por dia)
    workoutByDay: { ...(existing?.workoutByDay || {}) },
    syncTargetId: existing?.syncTargetId || '',
    slotConfig: {
      areas: Array.isArray(slot.areas) ? [...slot.areas] : [],
      shift: slot.shift || 'any',
      maxItems: Number(slot.maxItems) || 10,
      includeUndated: slot.includeUndated !== false,
      includeExtras: slot.includeExtras !== false
    }
  };
  return routineItemDraft;
}

function syncRoutineItemDraftInputs() {
  if (!routineItemDraft) return;
  const t = document.getElementById('ri-title');
  if (t) routineItemDraft.title = t.value;
  const d = document.getElementById('ri-dur');
  if (d?.value) routineItemDraft.durationMin = Math.max(0, Math.min(240, Math.round(Number(d.value)) || 0));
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
  const activeDays = draft.allDays ? DAYS_PT : draft.days;
  const kinds = [...STEP_KINDS.map(([k, lbl]) => [k, lbl]), ...(draft.linkLabel ? [['link', draft.linkLabel]] : [])];
  const minutes = [...new Set([0, 1, 2, 5, 10, 15, 30, draft.durationMin])].sort((x, y) => x - y);
  const slotPreviewCount = draft.kind === 'auto_slot'
    ? collectSlotPendingItems(draft.slotConfig, todayISO(), todayDayPT()).length
    : 0;
  const otherRoutines = (state.routines || []).filter((r) => r.id !== draft.rid);
  const allHabits = habitsOn(todayISO());
  const activeProjects = (state.projects || []).filter((p) => p.status === 'Ativo');

  return `
    <section class="panel panel-hero" data-tone="amber">
      <div class="row mb-3" style="gap:8px;flex-wrap:nowrap">
        <button type="button" class="btn btn-icon" data-action="routine-item-cancel" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
        <div class="sec-title trunc-1">${draft.tid ? 'Editar passo' : 'Novo passo'}</div>
      </div>

      <div class="col" style="gap:16px">
        <input class="input" id="ri-title" maxlength="120" value="${esc(draft.title)}" placeholder="Ex: Tomar água" aria-label="Nome do passo">

        <div>
          <span class="label">Duração</span>
          <div class="fill-chips step-min">
            ${minutes.map((m) => `<button type="button" class="fill-chip ${draft.durationMin === m ? 'on' : ''}" data-action="ri-min" data-min="${m}" aria-pressed="${draft.durationMin === m}">${m ? `${m} min` : 'Livre'}</button>`).join('')}
            <input class="input" type="number" inputmode="numeric" min="0" max="240" id="ri-dur" value="" placeholder="Outro" aria-label="Outra duração em minutos">
          </div>
        </div>

        <div>
          <span class="label">Dias</span>
          <div class="task-days">
            ${DAYS_PT.map((d) => { const on = activeDays.includes(d); return `<button type="button" class="task-day ${on ? 'on' : ''}" data-action="ri-toggle-day" data-day="${d}" aria-pressed="${on}">${d}</button>`; }).join('')}
          </div>
        </div>

        <button type="button" class="diet-pick-row" data-action="ri-toggle-essential" aria-pressed="${draft.essential}">
          <span class="flex-1" style="min-width:0"><strong class="small">Essencial</strong><span class="tiny muted" style="display:block">Fica também no modo Lite</span></span>
          <span class="chk ${draft.essential ? 'on' : ''}" aria-hidden="true">${draft.essential ? '✓' : ''}</span>
        </button>

        <details class="vida-details" id="ri-more" ${draft.kind === 'normal' ? '' : 'open'}>
          <summary><span class="small muted">Ligar a outra parte do app</span><span class="tiny muted">${esc(kinds.find(([k]) => k === draft.kind)?.[1] || '')}</span></summary>
          <div class="col" style="gap:10px">
            <div class="fill-chips">
              ${kinds.map(([k, lbl]) => `<button type="button" class="fill-chip ${draft.kind === k ? 'on' : ''}" data-action="ri-pick-kind" data-kind="${k}" aria-pressed="${draft.kind === k}">${esc(lbl)}</button>`).join('')}
            </div>

            ${draft.kind === 'auto_slot' ? `
              <div class="card col" style="gap:10px">
                <div class="between">
                  <span class="tiny mono primary">BLOCO AUTOMÁTICO</span>
                  <span class="rt-slot-badge">${slotPreviewCount === 1 ? '1 item agora' : `${slotPreviewCount} itens agora`}</span>
                </div>
                <p class="tiny muted">Ao dar Play na rotina, este passo puxa sozinho tudo o que está pendente nas áreas escolhidas.</p>
                <div>
                  <span class="label">Modelos rápidos</span>
                  <div class="fill-chips">
                    ${AUTO_SLOT_PRESETS.map((p) => `<button type="button" class="fill-chip" data-action="ri-slot-preset" data-preset="${esc(p.id)}">${esc(p.label)}</button>`).join('')}
                  </div>
                </div>
                <div>
                  <span class="label">Áreas (vazio = todas)</span>
                  <div class="fill-chips">
                    ${SLOT_AREA_IDS.map((aid) => {
                      const area = areaById(aid);
                      const on = draft.slotConfig.areas.includes(aid);
                      return `<button type="button" class="fill-chip ${on ? 'on' : ''}" data-action="ri-slot-area" data-area="${aid}" aria-pressed="${on}">${icon(area.ico, 13)}${esc(area.label)}</button>`;
                    }).join('')}
                  </div>
                </div>
                <div>
                  <span class="label">Turno dos horários</span>
                  <div class="fill-chips">
                    ${[['any', 'Qualquer hora'], ['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']].map(([sh, lbl]) => `<button type="button" class="fill-chip ${draft.slotConfig.shift === sh ? 'on' : ''}" data-action="ri-slot-shift" data-shift="${sh}" aria-pressed="${draft.slotConfig.shift === sh}">${lbl}</button>`).join('')}
                  </div>
                </div>
              </div>` : ''}

            ${draft.kind === 'workout' ? `
              <div class="fill-chips">
                ${[['pick', 'Escolher na hora'], ['fixed', 'Fixo por dia']].map(([k, lbl]) => `<button type="button" class="fill-chip ${draft.workoutMode === k ? 'on' : ''}" data-action="ri-workout-mode" data-mode="${k}" aria-pressed="${draft.workoutMode === k}">${lbl}</button>`).join('')}
              </div>
              ${draft.workoutMode === 'fixed' ? activeDays.map((day) => `
                <div class="between" style="gap:8px">
                  <span class="small bold" style="min-width:38px">${day}</span>
                  <select class="select flex-1 ri-wday-sel" data-day="${day}" aria-label="Treino de ${day}">${buildAllWorkoutSelectOptions(draft.workoutByDay[day] || '')}</select>
                </div>`).join('') : ''}` : ''}

            ${draft.kind === 'health' ? `
              <select class="select" id="ri-sync-target" aria-label="Qual remédio">
                <option value="">Escolha o remédio</option>
                ${(state.healthGroups || []).flatMap((g) => (g.items || []).map((it) => `<option value="${esc(it.id)}" ${draft.syncTargetId === it.id ? 'selected' : ''}>${esc(it.name)}${it.timeHint ? ` · ${esc(it.timeHint)}` : ''}</option>`)).join('')}
              </select>` : ''}

            ${draft.kind === 'meal' ? `
              <select class="select" id="ri-sync-target" aria-label="Qual refeição">
                <option value="">Escolha a refeição</option>
                ${(state.diet?.meals || []).map((m) => `<option value="${esc(m.id)}" ${draft.syncTargetId === m.id ? 'selected' : ''}>${esc(m.name)}${m.time ? ` · ${esc(m.time)}` : ''}</option>`).join('')}
              </select>` : ''}

            ${draft.kind === 'habit' ? `
              <select class="select" id="ri-sync-target" aria-label="Qual hábito">
                <option value="">Escolha o hábito</option>
                ${allHabits.map((h) => `<option value="${esc(h.id)}" ${draft.syncTargetId === h.id ? 'selected' : ''}>${esc(h.label)}</option>`).join('')}
              </select>` : ''}

            ${draft.kind === 'project_sprint' ? `
              <select class="select" id="ri-sync-target" aria-label="Qual projeto">
                <option value="">Automático (próximo projeto ativo)</option>
                ${activeProjects.map((p) => `<option value="${esc(p.id)}" ${draft.syncTargetId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
              </select>` : ''}

            ${draft.kind === 'subroutine' ? `
              <select class="select" id="ri-sync-target" aria-label="Qual sub-rotina">
                <option value="">Escolha a sub-rotina</option>
                ${otherRoutines.map((r) => `<option value="${esc(r.id)}" ${draft.syncTargetId === r.id ? 'selected' : ''}>${esc(r.name)} (${r.tasks.length} passos)</option>`).join('')}
              </select>` : ''}
          </div>
        </details>

        <div class="row" style="gap:8px;flex-wrap:nowrap">
          ${draft.tid ? `<button type="button" class="btn btn-ghost" data-action="routine-item-del" data-rid="${esc(draft.rid)}" data-tid="${esc(draft.tid)}">Apagar</button>` : ''}
          <button type="button" class="btn btn-primary flex-1" data-action="routine-item-save">Salvar</button>
        </div>
      </div>
    </section>
  `;
}

function renderRoutineDetailScreen(routine) {
  const curIco = getRoutineShiftIcon(routine);
  const curBreak = Number(routine.breakSec) || 0;
  const mins = Math.round(routine.tasks.reduce((n, t) => n + (Number(t.durationSec) || 0), 0) / 60);
  const ideas = stepIdeas(routine.name, routine.tasks.map((t) => t.title));

  return `
    <section class="panel" data-tone="amber">
      <div class="between mb-3" style="gap:8px;flex-wrap:nowrap">
        <button type="button" class="btn btn-icon" data-action="routine-close-detail" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
        <input class="input rt-name" id="rcfg-name" data-rid="${esc(routine.id)}" maxlength="60" value="${esc(routine.name)}" aria-label="Nome da rotina">
        ${routine.tasks.length ? `<button type="button" class="btn btn-sm btn-primary" data-action="session-start-routine" data-id="${esc(routine.id)}">${icon('play', 12)} Iniciar</button>` : ''}
      </div>

      <div class="rt-quick">
        <input class="input" id="rt-quick" data-rid="${esc(routine.id)}" maxlength="120" autocomplete="off" enterkeyhint="done" placeholder="Novo passo. Ex: café 10 min" aria-label="Novo passo">
        <button type="button" class="btn btn-icon btn-primary" data-action="routine-quick-add" aria-label="Adicionar passo">${icon('plus', 16)}</button>
      </div>
      <div class="row-wrap mt-2 mb-2" style="gap:6px">
        <button type="button" class="btn btn-xs btn-cyan" data-action="task-add" data-rid="${esc(routine.id)}">${icon('sparkles', 12)} + Passo ligado ao app / Pendências</button>
      </div>
      ${ideas.length ? `<div class="rt-ideas">${ideas.map(([title, min]) => `<button type="button" class="area-link" data-action="routine-idea" data-id="${esc(routine.id)}" data-title="${esc(title)}" data-min="${min}">${icon('plus', 12)}${esc(title)}</button>`).join('')}</div>` : ''}

      ${routine.tasks.length ? `<div class="tiny muted mb-2">${plural(routine.tasks.length, 'passo', 'passos')}${mins ? ` · ${mins} min` : ''}</div>` : ''}
      <div class="list-stack">
        ${routine.tasks.map((task, idx) => {
          const dayInfo = task.onlyDate ? 'Só hoje' : (Array.isArray(task.days) && task.days.length ? task.days.join('/') : '');
          const kindTag = task.syncType === 'auto_slot'
            ? `${describeSlotConfig(task.slotConfig)} (${collectSlotPendingItems(task.slotConfig || {}, todayISO(), todayDayPT()).length} agora)`
            : (task.syncType === 'workout_item' ? (task.workoutMode === 'fixed' ? 'Treino fixo' : 'Treino') : syncLabel(task));
          const meta = [fmtDurationShort(task.durationSec), dayInfo, kindTag, task.essential ? 'Lite' : ''].filter(Boolean).join(' · ');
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
        }).join('')}
      </div>
    </section>

    <section class="panel" data-tone="amber">
      <label class="task-time mb-2"><span class="small">Lembrete</span><input class="input" type="time" id="rcfg-time" data-rid="${esc(routine.id)}" value="${esc(routine.reminderTime || '')}"></label>
      <details class="vida-details" id="rt-look">
        <summary><span class="small muted">Ícone e pausa</span><span class="tiny muted">${ROUTINE_BREAK_PRESETS.find((p) => p.sec === curBreak)?.label || ''}</span></summary>
        <div class="col" style="gap:12px">
          <div class="icon-picker-grid">
            ${ROUTINE_ICONS.map((ic) => `
              <button type="button" class="icon-pick-btn ${curIco === ic ? 'active' : ''}" data-action="routine-set-icon" data-id="${esc(routine.id)}" data-ico="${ic}" aria-label="Ícone ${ROUTINE_ICONS.indexOf(ic) + 1}" aria-pressed="${curIco === ic}">${icon(ic, 18)}</button>
            `).join('')}
          </div>
          <div><span class="label">Pausa entre os passos</span>
          <div class="fill-chips">
            ${ROUTINE_BREAK_PRESETS.map((p) => `<button type="button" class="fill-chip ${curBreak === p.sec ? 'on' : ''}" data-action="routine-set-break" data-id="${esc(routine.id)}" data-sec="${p.sec}" aria-pressed="${curBreak === p.sec}">${p.label}</button>`).join('')}
          </div></div>
        </div>
      </details>
      <button type="button" class="btn btn-ghost w-full mt-2" data-action="routine-del" data-id="${esc(routine.id)}">Apagar rotina</button>
    </section>
  `;
}

/** Nome e lembrete da rotina guardam sozinhos: não há botão de salvar nesta tela. */
function keepRoutineFields() {
  const name = document.getElementById('rcfg-name');
  const rt = name && findRoutine(name.dataset.rid);
  if (!rt) return;
  const time = document.getElementById('rcfg-time')?.value || '';
  const text = name.value.trim() || rt.name;
  if (text === rt.name && time === (rt.reminderTime || '')) return;
  Object.assign(rt, { name: text, reminderTime: time });
  saveState();
}

/** Cria um passo; "café 10 min" já vem com a duração. */
function addRoutineStep(rid, text, min = 0) {
  const rt = findRoutine(rid);
  const step = parseStep(text);
  if (!rt || !step.title) return false;
  rt.tasks.push({ id: uid('t'), title: step.title, durationSec: (min || step.min) * 60, essential: false, done: false, days: [], onlyDate: '', syncType: '', syncTargetId: '', preTasks: [], subTasks: [] });
  settleRoutine(rt);
  haptic('light');
  playSfx('pop');
  saveState();
  return true;
}

if (typeof document !== 'undefined') {
  document.addEventListener('change', (e) => { if (e.target.id === 'rcfg-name' || e.target.id === 'rcfg-time') keepRoutineFields(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.id === 'rt-quick') { e.preventDefault(); document.querySelector('[data-action="routine-quick-add"]')?.click(); }
    if (e.target.id === 'rcfg-name') e.target.blur();
    if (e.target.id === 'ri-title') document.querySelector('[data-action="routine-item-save"]')?.click();
  });
}

export function renderTrackerAndRoutines() {
  const today = todayISO();
  if (state.ui.routineItemEditor) {
    return renderRoutineItemEditorScreen();
  }
  if (state.ui.openRoutineDetailId) {
    const rt = state.routines.find(r => r.id === state.ui.openRoutineDetailId);
    if (rt) return renderRoutineDetailScreen(rt);
    state.ui.openRoutineDetailId = '';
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
  'routine-model-live': (_, render) => {
    const rt = buildRoutine(LIVE_ROUTINE_MODEL, uid);
    state.routines.push(rt);
    Object.assign(state.ui, { activeRoutineId: rt.id, hojeRoutineExpanded: true });
    saveState();
    closeModal();
    render();
    toastUndo(`Rotina "${rt.name}" criada.`, () => { state.routines = state.routines.filter((r) => r.id !== rt.id); saveState(); render(); });
  },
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
  'standalone-task-later': (el, render) => {
    const task = (state.standaloneTasks || []).find((t) => t.id === el.dataset.id);
    if (!task) return;
    const before = { recurrence: task.recurrence, onlyDate: task.onlyDate };
    Object.assign(task, { recurrence: 'today', onlyDate: addDays(todayISO(), 1) });
    haptic('light');
    playSfx('swipe');
    saveState();
    render();
    toastUndo('Ficou para amanhã.', () => { Object.assign(task, before); saveState(); render(); });
  },
  'tasks-later-all': (_, render) => {
    const list = deferrable(todayISO());
    if (!list.length) return;
    const before = list.map((t) => ({ recurrence: t.recurrence, onlyDate: t.onlyDate }));
    const onlyDate = addDays(todayISO(), 1);
    list.forEach((t) => Object.assign(t, { recurrence: 'today', onlyDate }));
    const refresh = () => { lastScore = null; saveState(); render(); if (dayLeftOpen) openDayLeftModal(); };
    haptic('light');
    playSfx('swipe');
    refresh();
    toastUndo(list.length === 1 ? 'Ficou para amanhã.' : `${list.length} tarefas ficaram para amanhã.`, () => { list.forEach((t, i) => Object.assign(t, before[i])); refresh(); });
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
  'routine-quick-add': (_, render) => {
    const box = document.getElementById('rt-quick');
    if (!box) return;
    if (!addRoutineStep(box.dataset.rid, box.value)) { box.focus(); return; }
    box.value = '';
    render();
    document.getElementById('rt-quick')?.focus({ preventScroll: true });
  },
  'routine-idea': (el, render) => {
    if (addRoutineStep(el.dataset.id, el.dataset.title, Number(el.dataset.min) || 0)) render();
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
  'ri-min': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    draft.durationMin = Number(el.dataset.min) || 0;
    const other = document.getElementById('ri-dur');
    if (other) other.value = '';
    playSfx('tap_soft');
    render();
  },
  'ri-toggle-day': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    const d = el.dataset.day;
    if (!d) return;
    const cur = draft.allDays ? DAYS_PT : draft.days;
    const days = DAYS_PT.filter((x) => (x === d ? !cur.includes(x) : cur.includes(x)));
    if (!days.length) return toast('Deixe pelo menos um dia.', 'amber');
    Object.assign(draft, { days, allDays: days.length === 7, onlyDate: '' });
    playSfx('tap_soft');
    render();
  },
  'routine-item-del': (el, render) => {
    routineItemDraft = null;
    state.ui.routineItemEditor = null;
    CLICK_ACTIONS['task-del'](el, render);
  },
  'ri-pick-kind': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    const prevDef = STEP_KINDS.find(([k]) => k === draft.kind)?.[2] || '';
    const nextKind = el.dataset.kind || 'normal';
    const nextDef = STEP_KINDS.find(([k]) => k === nextKind)?.[2] || '';
    if ((!draft.title.trim() || draft.title.trim() === prevDef) && nextDef) {
      draft.title = nextDef;
    }
    draft.kind = nextKind;
    playSfx('tap_soft');
    render();
  },
  'ri-slot-preset': (el, render) => {
    const draft = ensureRoutineItemDraft();
    const preset = AUTO_SLOT_PRESETS.find((p) => p.id === el.dataset.preset);
    if (!draft || !preset) return;
    syncRoutineItemDraftInputs();
    draft.slotConfig = { ...preset.config, areas: [...preset.config.areas] };
    draft.title = preset.label;
    playSfx('tap_soft');
    render();
  },
  'ri-slot-area': (el, render) => {
    const draft = ensureRoutineItemDraft();
    const aid = el.dataset.area;
    if (!draft || !aid) return;
    syncRoutineItemDraftInputs();
    const cur = draft.slotConfig.areas || [];
    draft.slotConfig.areas = cur.includes(aid) ? cur.filter((x) => x !== aid) : [...cur, aid];
    playSfx('tap_soft');
    render();
  },
  'ri-slot-shift': (el, render) => {
    const draft = ensureRoutineItemDraft();
    if (!draft) return;
    syncRoutineItemDraftInputs();
    draft.slotConfig.shift = el.dataset.shift || 'any';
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
    const defaultTitle = STEP_KINDS.find(([k]) => k === draft.kind)?.[2] || '';
    const title = draft.title.trim() || defaultTitle;
    if (!title) return toast('Escreva o nome do passo.', 'amber');

    const linked = draft.kind === 'link' ? rt.tasks.find(t => t.id === draft.tid) : null;
    const targetKinds = new Set(['health', 'meal', 'habit', 'project_sprint', 'subroutine']);
    const syncType = linked
      ? linked.syncType
      : (draft.kind === 'normal' ? '' : (draft.kind === 'workout' ? 'workout_item' : draft.kind));
    const payload = {
      title,
      durationSec: Math.max(0, Number(draft.durationMin) || 0) * 60,
      essential: !!draft.essential,
      days: draft.allDays ? [] : [...draft.days],
      onlyDate: draft.onlyDate,
      syncType,
      syncTargetId: linked ? (linked.syncTargetId || '') : (targetKinds.has(draft.kind) ? (draft.syncTargetId || '') : ''),
      workoutMode: draft.kind === 'workout' ? draft.workoutMode : '',
      workoutByDay: draft.kind === 'workout' && draft.workoutMode === 'fixed' ? { ...draft.workoutByDay } : {}
    };
    if (draft.kind === 'auto_slot') {
      payload.slotConfig = {
        areas: [...(draft.slotConfig.areas || [])],
        shift: draft.slotConfig.shift || 'any',
        maxItems: Number(draft.slotConfig.maxItems) || 10,
        includeUndated: draft.slotConfig.includeUndated !== false,
        includeExtras: draft.slotConfig.includeExtras !== false
      };
    }

    if (draft.tid) {
      const existing = rt.tasks.find(t => t.id === draft.tid);
      if (existing) {
        Object.assign(existing, payload);
        if (draft.kind !== 'auto_slot') delete existing.slotConfig;
      }
    } else {
      rt.tasks.push({
        id: uid('t'),
        ...payload,
        done: false,
        preTasks: [],
        subTasks: []
      });
    }

    settleRoutine(rt);
    routineItemDraft = null;
    state.ui.routineItemEditor = null;
    playSfx('task_complete');
    haptic('success');
    saveState();
    render();
    toast('Passo salvo.', 'emerald');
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
  'toggle-low-battery': (el, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    state.routines.forEach((r) => settleRoutine(r));
    lastScore = null; // mudar a conta do dia não é fechar o dia
    // Ligar o Lite pode fechar a rotina: o botão continua debaixo do dedo.
    if (el.closest('.area-body')) Object.assign(state.ui, { homeArea: 'rotinas', homeAreaDate: todayISO() });
    playSfx('click');
    saveState();
    render();
  },
  'routine-open-detail': (el, render) => {
    state.ui.openRoutineDetailId = el.dataset.id || '';
    haptic('light');
    playSfx('click');
    render();
  },
  'routine-close-detail': (_, render) => {
    keepRoutineFields();
    state.ui.openRoutineDetailId = '';
    playSfx('click');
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
  'routine-add': (_, render) => openRoutineModal(null, render),
  'routine-edit': (el, render) => openRoutineModal(findRoutine(el.dataset.id), render),
  'routine-del': (el, render) => {
    const idx = state.routines.findIndex((r) => r.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.routines.splice(idx, 1);
    if (state.ui.activeRoutineId === removed.id) state.ui.activeRoutineId = state.routines[0]?.id || '';
    if (state.ui.openRoutineDetailId === removed.id) state.ui.openRoutineDetailId = '';
    haptic('warning');
    saveState();
    render();
    toastUndo(`Rotina "${removed.name}" apagada.`, () => {
      state.routines.splice(Math.min(idx, state.routines.length), 0, removed);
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
    const closed = settleRoutine(routine);
    saveState();
    if (closed) {
      playSfx('complete');
      toast(`${routine.name} concluída!`, 'emerald');
    }
    render(); // linha, anel da área e % do dia mudam juntos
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
    toastUndo(`Passo "${removed.title}" apagado.`, () => {
      routine.tasks.splice(Math.min(idx, routine.tasks.length), 0, removed);
      saveState();
      render();
    });
  },
  'task-move': (el, render) => {
    const routine = findRoutine(el.dataset.rid);
    if (!routine) return;
    const fromIdx = routine.tasks.findIndex(item => item.id === el.dataset.tid);
    // Na tela inicial a lista só tem os passos de hoje: troca com o vizinho que está à vista.
    const list = el.closest('.rt-row') ? routineSteps(routine) : routine.tasks;
    const neighbor = list[list.findIndex(item => item.id === el.dataset.tid) + Number(el.dataset.dir)];
    const toIdx = routine.tasks.indexOf(neighbor);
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
