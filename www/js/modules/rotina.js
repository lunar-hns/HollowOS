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
import { isMusicPlaying } from '../services/musicPlayer.js';
import { haptic } from '../services/permissions.js';
import { applyTaskSync, autocuidadoTurnItems, isAutocuidadoTargetDone, syncLabel, toggleAutocuidadoItem } from '../services/sync.js';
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
import { getPendingCheckins, skipCheckin, reopenCheckins, WEEK_RHYTHMS, MOOD_LABELS } from '../services/checkins.js';
import { isStandaloneTaskActiveToday, isStandaloneTaskDoneToday, taskWhen } from '../services/standaloneTasks.js';
import { addWaterMl, byUrgency, dayItems, minutesOf, moduleItemAction, moduleItems, scoreOf, urgency, waterProgress } from '../services/dayPlan.js';
import { addDays } from '../services/lifeModel.js';
import { habitsOn, toggleHabit } from '../services/habits.js';
import { areaById, areaOf, areaStats } from '../services/areas.js';
import { dayMeals } from '../services/dietModel.js';
import { dishThumb } from '../services/dishArt.js';
import { isHidden } from '../services/registry.js';
import { resolveHomeIconColor } from '../services/iconThemes.js';
import { getActiveTheme } from '../services/themes.js';
import {
  ROUTINE_MODELS,
  LIVE_ROUTINE_MODEL,
  buildRoutine,
  modelMinutes,
  parseStep,
  stepIdeas,
  beautyIdeasForRoutine,
  routineShiftOf,
  isRoutineEssential,
  routineWeekCount,
  isRoutineRequiredToday,
  routineScheduleSummary
} from '../services/models/rotinas.js';
import { AUTO_SLOT_PRESETS, collectSlotPendingItems, describeSlotConfig, matchesShift } from '../services/lifeActions.js';
import { currentTurn, shiftMatches, TURN_LABELS } from '../services/models/autocuidado.js';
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
function getPendingTasksCount() {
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

/** Tarefas de hoje que dá para passar para amanhã (as que se repetem já voltam sozinhas). */
const deferrable = (today) => (state.standaloneTasks || []).filter((t) => !['daily', 'weekdays'].includes(t.recurrence)
  && isStandaloneTaskActiveToday(t, todayDayPT(), today) && !isStandaloneTaskDoneToday(t, today));

const LATE = 'Passou da hora';
const PENDING_SHIFTS = [
  ['now', 'Turno atual'],
  ['manha', 'Manhã'],
  ['noite', 'Noite'],
  ['all', 'Tudo']
];

/** Tudo que falta para os 100%, respeitando estritamente o turno selecionado no modo Pendências. */
function openDayLeftModal() {
  const today = todayISO();
  const now = new Date();
  const items = dayItems(today);
  const rawFilter = state.ui.pendingShiftFilter || 'now';
  const shiftFilter = PENDING_SHIFTS.some(([k]) => k === rawFilter) ? rawFilter : 'now';
  const activeShift = shiftFilter === 'now' ? currentTurn(now.getHours()) : shiftFilter;
  const allLeft = byUrgency(items.filter((i) => !i.done), now);
  const left = shiftFilter === 'all'
    ? allLeft
    : shiftFilter === 'now'
      ? allLeft.filter((i) => !i.shift || shiftMatches(i.shift, activeShift) !== false)
      : allLeft.filter((i) => matchesShift(i, activeShift, true, now));
  const hiddenByShift = allLeft.length - left.length;
  const nLater = deferrable(today).length;
  const late = left.filter((i) => urgency(i, now).late);
  const rest = left.filter((i) => !late.includes(i));
  // Grupos na ordem de sempre (rotinas, tarefas, remédios…); dentro de cada um, o que tem hora vem antes.
  const names = [...new Set(items.map((i) => i.group))].filter((g) => rest.some((i) => i.group === g));
  const groups = [...(late.length ? [[LATE, late]] : []), ...names.map((g) => [g, rest.filter((i) => i.group === g)])];
  const meta = (i, name) => {
    const text = [name === LATE ? i.group : '', i.sub].filter(Boolean).join(' · ');
    return text ? `<span class="tiny muted">${esc(text)}</span>` : '';
  };
  const shiftName = activeShift === 'manha' ? 'da manhã' : (activeShift === 'noite' ? 'da noite' : 'de hoje');
  const stats = areaStats(items);
  const coreBarIds = ['habitos', 'corpo', 'comida', 'casa'];
  const extraBarIds = ['tarefas', 'foco', 'lazer'].filter((id) => stats[id]?.total > 0);
  const barIds = [...coreBarIds, ...extraBarIds];
  const barsHtml = `
    <div class="orb-bars orb-bars-modal mb-3" role="region" aria-label="Completude por área">
      ${barIds.map((id) => {
        const a = areaById(id);
        const st = stats[id] || { total: 0, done: 0, pct: 0 };
        const barAttrs = id === 'corpo'
          ? 'data-action="switch-tab" data-tab="09"'
          : id === 'comida'
            ? 'data-action="switch-tab" data-tab="02"'
            : id === 'foco'
              ? 'data-action="switch-tab" data-tab="03"'
              : id === 'casa'
                ? 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="casa"'
                : id === 'lazer'
                  ? 'data-action="switch-tab" data-tab="07"'
                  : 'data-action="home-area" data-id="tarefas"';
        return `
          <button type="button" class="orb-bar-item day-left-nav" data-nav="1" data-tone="${a.tone}" ${barAttrs}>
            <div class="between">
              <span class="orb-bar-lbl"><i aria-hidden="true"></i>${esc(a.label)}</span>
              <span class="tiny mono">${st.total ? `<strong>${st.done}</strong><span class="muted">/${st.total}</span>` : '<span class="dim">—</span>'}</span>
            </div>
            <div class="orb-bar-track"><i style="width:${st.pct}%"></i></div>
          </button>`;
      }).join('')}
    </div>`;
  openModal(`Pendências · ${scoreOf(items)}%`, `
    ${barsHtml}
    <div class="fill-chips mb-3" role="tablist" aria-label="Filtrar pendências por turno">
      ${PENDING_SHIFTS.map(([id, lbl]) => {
        const active = shiftFilter === id;
        const caption = id === 'now' ? `${lbl} (${currentTurn(now.getHours()) === 'manha' ? 'Manhã' : 'Noite'})` : lbl;
        return `<button type="button" role="tab" aria-selected="${active}" class="fill-chip ${active ? 'on' : ''}" data-action="pending-shift-set" data-shift="${id}">${esc(caption)}</button>`;
      }).join('')}
    </div>
    ${left.length
      ? `<p class="small muted mb-3">${left.length === 1 ? 'Falta 1 item' : `Faltam ${left.length} itens`} ${shiftFilter === 'all' ? 'para fechar o dia' : shiftName}.${hiddenByShift > 0 ? ` (${hiddenByShift} de outro turno)` : ''}</p>`
      : `<p class="small mb-3">${allLeft.length ? `Nada pendente ${shiftName}.` : 'Tudo de hoje está feito.'}</p>`}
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

/** Saudação discreta com foto de perfil na Home (abaixo da logo do HollowOS). */
export function renderTopGreeting() {
  const userName = String(state.profile?.name || '').trim();
  const streak = calcCurrentStreak();
  const initial = userName ? userName.charAt(0).toUpperCase() : '';
  const avatarHtml = state.profile?.avatarUrl
    ? `<img src="${esc(state.profile.avatarUrl)}" alt="" class="user-avatar-sm">`
    : initial
      ? `<span class="user-avatar-initials" aria-hidden="true">${esc(initial)}</span>`
      : `<span class="user-avatar-initials is-mark" aria-hidden="true">${icon('user', 14)}</span>`;
  return `
    <div class="home-greet-wrap">
      ${avatarHtml}
      <div class="home-greet-row">
        <span class="home-greet-title trunc-1">${userName ? `Olá, ${esc(userName)}` : 'Olá'}</span>
        ${streak > 0 ? `<span class="badge badge-cyan home-streak-pill" title="Sequência atual">${streak}d</span>` : ''}
      </div>
    </div>`;
}

/** Slot dinâmico de check-ins: mostra um por vez e some completamente da Home quando vazio ou oculto. */
function renderCheckinSlot(today, { asSlide = false } = {}) {
  if (state.ui?.hideCheckins) return '';
  const queue = getPendingCheckins(state, today);
  if (!queue.length) return '';
  const cur = queue[0];
  const stepMeta = queue.length > 1 ? `1 de ${queue.length}` : '';
  const toneMap = { smart: 'amber', energy: 'amber', mood: 'pink', week_review: 'emerald', week_rhythm: 'sky', week_weight: 'emerald', periodic: 'violet' };
  const tone = toneMap[cur.kind] || 'emerald';

  let body = '';
  if (cur.kind === 'smart') {
    body = `
      <p class="tiny muted mb-2">${esc(cur.sub)}</p>
      <div class="checkin-actions">
        <button type="button" class="btn btn-sm btn-primary flex-1" data-action="toggle-low-battery">Ativar Modo Lite</button>
        <button type="button" class="btn btn-sm btn-ghost" data-action="checkin-skip" data-id="${esc(cur.id)}" data-scope="${esc(cur.scope)}">Manter normal</button>
      </div>`;
  } else if (cur.kind === 'energy') {
    body = `
      <div class="checkin-energy-row">
        <span class="tiny muted">Toque no nível atual</span>
        ${renderScale('energy', cur.value || 0, 'Energia')}
      </div>`;
  } else if (cur.kind === 'mood') {
    body = `
      <div class="checkin-pills cols-5" role="group" aria-label="Humor hoje">
        ${MOOD_LABELS.map((lbl, idx) => `
          <button type="button" class="checkin-pill" data-action="wl-set" data-field="mood" data-v="${idx + 1}">${lbl}</button>
        `).join('')}
      </div>`;
  } else if (cur.kind === 'week_review') {
    const st = cur.stats || {};
    const chips = [
      st.moodAvg != null ? `Humor ${st.moodAvg.toFixed(1).replace('.', ',')}/5` : '',
      st.lifeTotal ? `Vida ${st.lifeFilled}/${st.lifeTotal}` : '',
      st.routines ? `${st.routines} ${st.routines === 1 ? 'rotina' : 'rotinas'}` : '',
      st.workouts ? `${st.workouts} ${st.workouts === 1 ? 'treino' : 'treinos'}` : '',
      st.studyDays ? `${st.studyDays}d estudo` : ''
    ].filter(Boolean);
    body = `
      ${cur.sub ? `<p class="tiny muted mb-2">${esc(cur.sub)}</p>` : ''}
      ${chips.length ? `<div class="checkin-week-stats mb-2">${chips.map((c) => `<span class="checkin-week-stat mono">${esc(c)}</span>`).join('')}</div>` : ''}
      <div class="checkin-actions">
        <button type="button" class="btn btn-sm btn-primary flex-1" data-action="checkin-open-review">${icon('sparkles', 13)} Fazer revisão da semana</button>
      </div>`;
  } else if (cur.kind === 'week_rhythm') {
    body = `
      <div class="checkin-pills cols-4" role="group" aria-label="Ritmo da semana">
        ${WEEK_RHYTHMS.map((r) => `
          <button type="button" class="checkin-pill" data-action="checkin-rhythm" data-week="${esc(cur.week)}" data-val="${esc(r.id)}">${esc(r.label)}</button>
        `).join('')}
      </div>`;
  } else if (cur.kind === 'week_weight') {
    const valAttr = cur.lastWeight ? `value="${String(cur.lastWeight)}"` : '';
    body = `
      <div class="checkin-weight-row">
        <input type="number" step="0.1" min="20" max="350" class="input" id="ck-weight-input" placeholder="Ex.: 72.5" ${valAttr} aria-label="Peso em kg">
        <span class="tiny mono muted">kg</span>
        <button type="button" class="btn btn-sm btn-primary" data-action="checkin-weight-save">Salvar</button>
      </div>`;
  } else if (cur.kind === 'periodic') {
    body = `
      <div class="between" style="gap:10px">
        <span class="tiny muted">${esc(cur.sub)}</span>
        <button type="button" class="btn btn-sm btn-primary" data-action="checkin-periodic-done" data-source="${esc(cur.source)}" data-ref="${esc(cur.refId)}" data-id="${esc(cur.id)}">${icon('check', 13)} Feito</button>
      </div>`;
  }

  const cls = asSlide ? 'panel now-deck-card is-widget is-kind-checkin checkin-slot' : 'panel checkin-slot';
  return `
    <section class="${cls}" data-tone="${tone}" aria-label="Check-in rápido">
      <div class="between mb-2" style="gap:8px">
        <div class="row" style="gap:6px;min-width:0">
          <span class="checkin-tag mono">${esc(cur.badge)}</span>
          ${stepMeta ? `<span class="tiny mono dim">${stepMeta}</span>` : ''}
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          ${cur.kind !== 'smart' ? `<button type="button" class="btn btn-xs btn-ghost checkin-skip-btn" data-action="checkin-skip" data-id="${esc(cur.id)}" data-scope="${esc(cur.scope)}">Pular</button>` : ''}
          <button type="button" class="btn btn-xs btn-ghost checkin-hide-btn" data-action="checkins-hide" title="Ocultar check-ins da tela inicial" aria-label="Ocultar check-ins">${icon('eyeOff', 13)}</button>
        </div>
      </div>
      <div class="checkin-title mb-2">${esc(cur.title)}</div>
      ${body}
    </section>`;
}

let nowDeckIdx = 0;
let nowDeckTimer = null;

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

/** Monta os slides compactos do carrossel do "Agora" com personalidade visual por tipo. */
export function buildNowDeckSlides(today = todayISO()) {
  const dayKey = todayDayPT();
  const tasks = (state.standaloneTasks || []).filter((t) => isStandaloneTaskActiveToday(t, dayKey, today) && !isStandaloneTaskDoneToday(t, today));
  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const near = tasks.filter((t) => !t.time || minutesOf(t.time) <= nowMin + 45).sort((a, b) => (minutesOf(a.time) ?? 1440) - (minutesOf(b.time) ?? 1440));
  const slides = [];

  // 1. Check-ins como Widget dentro do carrossel (mantém .checkin-slot no próprio slide)
  const checkinSlide = renderCheckinSlot(today, { asSlide: true });
  if (checkinSlide) slides.push(checkinSlide);

  // 2. Widget de Rotinas Essenciais com ÍCONES circulares clicáveis
  const essentialToday = (state.routines || []).filter((r) => isRoutineEssential(r) && isRoutineRequiredToday(r, dayKey, today));
  const essDone = essentialToday.filter((r) => routineDone(r)).length;
  if (essentialToday.length) {
    const circ = 2 * Math.PI * 16;
    const iconsHtml = essentialToday.map((r) => {
      const steps = routineSteps(r);
      const dSteps = steps.filter((s) => s.done).length;
      const isDone = steps.length > 0 && dSteps === steps.length;
      const pct = steps.length ? dSteps / steps.length : (isDone ? 1 : 0);
      const offset = (circ * (1 - pct)).toFixed(1);
      const meta = r.scheduleMode === 'weekly'
        ? `${routineWeekCount(r, today)}/${Math.max(1, Math.min(7, Number(r.weeklyTarget) || 3))}`
        : '';
      return `
        <button type="button" class="now-rt-ico-btn ${isDone ? 'is-done' : ''}" data-action="session-start-routine" data-id="${esc(r.id)}" title="${esc(r.name)}" aria-label="${esc(r.name)}${isDone ? ' (concluída)' : ''}">
          <span class="now-rt-ring">
            <svg viewBox="0 0 38 38" aria-hidden="true">
              <circle class="now-rt-track" cx="19" cy="19" r="16"></circle>
              <circle class="now-rt-arc" cx="19" cy="19" r="16" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset}"></circle>
            </svg>
            <span class="now-rt-sym">${isDone ? '✓' : icon(getRoutineShiftIcon(r), 14)}</span>
          </span>
          <span class="now-rt-lbl trunc-1">${esc(r.name.split(' ')[0])}</span>
          ${meta ? `<span class="now-rt-meta mono">${meta}</span>` : ''}
        </button>`;
    }).join('');
    slides.push(`
      <article class="panel now-deck-card is-widget is-kind-routines" data-tone="amber" aria-label="Rotinas essenciais">
        <div class="now-rt-head">
          <span class="now-kind-pill">Rotinas essenciais</span>
          <span class="tiny mono muted">${essDone}/${essentialToday.length} feitas</span>
        </div>
        <div class="now-rt-strip">${iconsHtml}</div>
      </article>`);
  }

  // 3. Widget de Dieta
  const meals = dayMeals(state, dayKey);
  if (meals.length) {
    const doneMeals = meals.filter((entry) => entry.meal?.done).length;
    const nextEntry = meals.find((entry) => !entry.meal?.done) || meals[meals.length - 1];
    const nextMeal = nextEntry?.meal || null;
    const dish = nextEntry?.dish || null;
    const mealPct = Math.round((doneMeals / meals.length) * 100);
    const leadingHtml = dish && !nextEntry.free
      ? `<span class="now-diet-thumb">${dishThumb(dish, 44, { variant: 'card' })}</span>`
      : `<span class="now-ico" aria-hidden="true">${icon('utensils', 18)}</span>`;
    const subText = nextEntry?.free
      ? 'Refeição livre'
      : (dish ? dish.name : (nextMeal?.time || 'Progresso do dia'));
    slides.push(`
      <article class="panel now-deck-card is-widget is-kind-diet" data-tone="lime" aria-label="Dieta">
        ${leadingHtml}
        <span class="now-body">
          <span class="now-kind-pill">Dieta · ${doneMeals}/${meals.length}</span>
          <strong class="small now-title trunc-1">${esc(nextMeal ? nextMeal.name : 'Refeições de hoje')}</strong>
          <span class="tiny muted trunc-1">${esc(subText)}</span>
          <div class="now-mini-prog"><i style="width:${mealPct}%"></i></div>
        </span>
        <span class="now-actions">
          ${nextMeal && !nextMeal.done
            ? `<button type="button" class="btn btn-sm btn-primary" data-action="meal-toggle" data-id="${esc(nextMeal.id)}">Já comi</button>`
            : `<button type="button" class="btn btn-sm btn-ghost" data-action="switch-tab" data-tab="02">Ver dieta</button>`}
        </span>
      </article>`);
  }

  // 4. Widget de Pessoas ("Conversar com")
  const people = state.vida?.people || [];
  const todayMD = today.slice(5);
  const duePerson = people.find((p) => {
    const lastTalk = p.lastContact || '';
    if (lastTalk === today) return false;
    const isBirthday = p.birthday && String(p.birthday).slice(5) === todayMD;
    if (isBirthday) return true;
    const every = Number(p.everyDays) || 0;
    if (every <= 0) return false;
    if (!lastTalk) return true;
    const diffMs = new Date(`${today}T12:00:00Z`).getTime() - new Date(`${lastTalk}T12:00:00Z`).getTime();
    return Math.floor(diffMs / 86400000) >= every;
  });
  if (duePerson) {
    const isBirthday = duePerson.birthday && String(duePerson.birthday).slice(5) === todayMD;
    const lastTalk = duePerson.lastContact || '';
    const diffDays = lastTalk
      ? Math.max(0, Math.floor((new Date(`${today}T12:00:00Z`).getTime() - new Date(`${lastTalk}T12:00:00Z`).getTime()) / 86400000))
      : null;
    const statusText = isBirthday ? 'Aniversário hoje 🎉' : (diffDays === null ? 'Ainda não conversaram' : `há ${diffDays} ${diffDays === 1 ? 'dia' : 'dias'}`);
    slides.push(`
      <article class="panel now-deck-card is-widget is-kind-people" data-tone="pink" aria-label="Conversar com">
        <span class="now-ico" aria-hidden="true">${icon('users', 18)}</span>
        <span class="now-body">
          <span class="now-kind-pill">Conversar com</span>
          <strong class="small now-title trunc-1">${esc(duePerson.name)}</strong>
          <span class="tiny muted trunc-1">${esc(statusText)}</span>
        </span>
        <span class="now-actions">
          <button type="button" class="btn btn-sm btn-primary" data-action="relacoes-talk" data-pid="${esc(duePerson.id)}">Falei hoje</button>
        </span>
      </article>`);
  }

  // 5. Widget dedicado de Tarefa (.now-card) — SOMENTE se houver tarefa avulsa aberta
  if (near.length) {
    const t = near[0];
    const tAction = t.time
      ? ['clock', 'Feito', `data-action="standalone-task-toggle" data-id="${esc(t.id)}"`]
      : ['target', 'Só 5 min', `data-action="session-start-task-focus" data-id="${esc(t.id)}" data-title="${esc(t.title)}" data-min="5"`];
    slides.push(`
      <section class="panel now-card is-widget is-kind-task" data-tone="emerald" aria-label="Tarefa">
        <span class="now-ico" aria-hidden="true">${icon(tAction[0], 18)}</span>
        <span class="now-body">
          <span class="now-kind-pill">Tarefa</span>
          <strong class="small now-title trunc-1">${esc(t.title)}</strong>
          <span class="tiny muted trunc-1">${esc(t.time ? `Horário · ${t.time}` : 'Comece com 5 minutos')}</span>
        </span>
        <span class="now-actions">
          <button type="button" class="btn btn-sm btn-primary" ${tAction[2]}>${tAction[1]}</button>
        </span>
      </section>`);
  }

  // 6. Widget de Projeto rastreado ativo
  const trackedProj = (state.projects || []).find((p) => p.status === 'Ativo' && !!p.tracked);
  if (trackedProj) {
    let nextTask = null;
    for (const ms of (trackedProj.milestones || [])) {
      const found = (ms.tasks || []).find((t) => !t.done);
      if (found) { nextTask = { ...found, mid: ms.id }; break; }
    }
    slides.push(`
      <article class="panel now-deck-card is-widget is-kind-project" data-tone="sky" aria-label="Projeto">
        <span class="now-ico" aria-hidden="true">${icon('layers', 18)}</span>
        <span class="now-body">
          <span class="now-kind-pill">Projeto</span>
          <strong class="small now-title trunc-1">${esc(trackedProj.name)}</strong>
          <span class="tiny muted trunc-1">${esc(nextTask ? nextTask.text : 'Sem próxima ação')}</span>
        </span>
        <span class="now-actions">
          ${nextTask
            ? `<button type="button" class="btn btn-sm btn-primary" data-action="ptask-toggle" data-pid="${esc(trackedProj.id)}" data-mid="${esc(nextTask.mid)}" data-tid="${esc(nextTask.id)}">Feito</button>`
            : `<button type="button" class="btn btn-sm btn-ghost" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="projetos">Abrir</button>`}
        </span>
      </article>`);
  }

  // 7. Widget de Biblioteca rastreada
  const trackedMedia = (state.vida?.mediaItems || []).find((m) => !!m.tracked && m.status !== 'Concluído');
  if (trackedMedia) {
    const prog = Number(trackedMedia.progress) || 0;
    const tot = Number(trackedMedia.total) || 0;
    const mPct = tot > 0 ? Math.min(100, Math.round((prog / tot) * 100)) : 0;
    slides.push(`
      <article class="panel now-deck-card is-widget is-kind-library" data-tone="violet" aria-label="Biblioteca">
        <span class="now-ico" aria-hidden="true">${icon('book', 18)}</span>
        <span class="now-body">
          <span class="now-kind-pill">${esc(trackedMedia.type || 'Biblioteca')}</span>
          <strong class="small now-title trunc-1">${esc(trackedMedia.title)}</strong>
          <span class="tiny muted trunc-1">${prog}${tot ? `/${tot}` : ''} ${esc(trackedMedia.unit || '')}</span>
          ${tot > 0 ? `<div class="now-mini-prog"><i style="width:${mPct}%"></i></div>` : ''}
        </span>
        <span class="now-actions">
          <button type="button" class="btn btn-sm btn-primary" data-action="media-step" data-id="${esc(trackedMedia.id)}" data-delta="1">+1</button>
        </span>
      </article>`);
  }

  // 8. Widget de Pet com cuidados pendentes hoje
  const petDue = (state.radar || []).find((r) => r.category === 'Pets' && !(r.history || []).includes(today));
  if (petDue) {
    slides.push(`
      <article class="panel now-deck-card is-widget is-kind-pet" data-tone="amber" aria-label="Pet">
        <span class="now-ico" aria-hidden="true">${icon('heart', 18)}</span>
        <span class="now-body">
          <span class="now-kind-pill">Pet</span>
          <strong class="small now-title trunc-1">${esc(petDue.name)}</strong>
          <span class="tiny muted trunc-1">Cuidado pendente hoje</span>
        </span>
        <span class="now-actions">
          <button type="button" class="btn btn-sm btn-primary" data-action="radar-toggle" data-id="${esc(petDue.id)}">Feito</button>
        </span>
      </article>`);
  }

  // 9. Mini-widget: Hidratação
  const wp = waterProgress();
  slides.push(`
    <article class="panel now-deck-card is-widget is-kind-water" data-tone="cyan" aria-label="Hidratação">
      <span class="now-ico" aria-hidden="true">${icon('droplet', 18)}</span>
      <span class="now-body">
        <span class="now-kind-pill">Hidratação</span>
        <strong class="small now-title trunc-1">Beber água</strong>
        <span class="tiny muted trunc-1">${esc(wp.label)}</span>
        <div class="now-mini-prog"><i style="width:${wp.pct}%"></i></div>
      </span>
      <span class="now-actions">
        <button type="button" class="btn btn-sm btn-primary" data-action="water-quick-inc">+250 ml</button>
      </span>
    </article>`);

  // 10. Mini-widget: Foco / Pomodoro
  const focusMin = Number(state.pomodoro?.focusMin) || 25;
  slides.push(`
    <article class="panel now-deck-card is-widget is-kind-focus" data-tone="violet" aria-label="Foco">
      <span class="now-ico" aria-hidden="true">${icon('clock', 18)}</span>
      <span class="now-body">
        <span class="now-kind-pill">Foco</span>
        <strong class="small now-title trunc-1">Pomodoro · ${focusMin} min</strong>
        <span class="tiny muted trunc-1">Sessão rápida de foco</span>
      </span>
      <span class="now-actions">
        <button type="button" class="btn btn-sm btn-primary" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="pomodoro">Abrir</button>
      </span>
    </article>`);

  // 11. Mini-widget: Sono
  const sleep = Number(state.tracker?.sleepHours) || 0;
  const sleepGoal = Number(state.tracker?.sleepGoal) || 8;
  const sleepPct = Math.min(100, Math.round((sleep / Math.max(1, sleepGoal)) * 100));
  slides.push(`
    <article class="panel now-deck-card is-widget is-kind-sleep" data-tone="indigo" aria-label="Sono">
      <span class="now-ico" aria-hidden="true">${icon('moon', 18)}</span>
      <span class="now-body">
        <span class="now-kind-pill">Sono</span>
        <strong class="small now-title trunc-1">Sono de hoje</strong>
        <span class="tiny muted trunc-1">${sleep > 0 ? `${sleep}h / ${sleepGoal}h` : 'Ainda não registrado'}</span>
        ${sleep > 0 ? `<div class="now-mini-prog"><i style="width:${sleepPct}%"></i></div>` : ''}
      </span>
      <span class="now-actions">
        <button type="button" class="btn btn-sm btn-primary" data-action="sleep-log-open">${sleep > 0 ? 'Editar' : 'Anotar'}</button>
      </span>
    </article>`);

  // 12. Mini-widget: Agenda
  const nextEv = (state.vida?.events || []).filter((e) => !e.done && e.date && e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  slides.push(`
    <article class="panel now-deck-card is-widget is-kind-agenda" data-tone="emerald" aria-label="Agenda">
      <span class="now-ico" aria-hidden="true">${icon('calendar', 18)}</span>
      <span class="now-body">
        <span class="now-kind-pill">Agenda</span>
        <strong class="small now-title trunc-1">${esc(nextEv ? nextEv.title : 'Dia livre na agenda')}</strong>
        <span class="tiny muted trunc-1">${esc(nextEv ? nextEv.date : `${tasks.length} tarefa(s) hoje`)}</span>
      </span>
      <span class="now-actions">
        <button type="button" class="btn btn-sm btn-primary" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="agenda">Abrir</button>
      </span>
    </article>`);

  return slides;
}

/** Carrossel horizontal de mini-widgets em estilo Smart Stack (pilha empilhada abaixo, sem bolinhas nem barra superior). */
function renderNowCard(today) {
  const slides = buildNowDeckSlides(today);
  if (!slides.length) return '';
  const safeIdx = Math.min(nowDeckIdx, slides.length - 1);
  const multi = slides.length > 1;
  return `
    <div class="now-deck-wrap ${multi ? 'has-multi' : ''} ${homeEnterClass()}" id="now-deck-wrap">
      <div class="now-deck" id="now-deck" role="region" aria-label="Widgets rápidos">
        ${slides.join('')}
      </div>
      ${multi ? `
        <button type="button" class="now-deck-stack" id="now-deck-next" data-action="now-deck-next" aria-label="Próximo widget (${safeIdx + 1} de ${slides.length})">
          <span class="now-deck-stack-l1" aria-hidden="true"></span>
          <span class="now-deck-stack-l2" aria-hidden="true"></span>
        </button>` : ''}
    </div>`;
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

/* -------------------- RENDER: WIDGET PRINCIPAL — A BOLA + AUTO-COMPLETAR RÁPIDO (GIRÁVEL) -------------------- */
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Áreas que aparecem como mini-barras ao lado da Bola: as 4 primeiras com algo para hoje. */
const HERO_AREA_ORDER = ['corpo', 'comida', 'habitos', 'tarefas', 'rotinas', 'casa', 'foco', 'lazer'];
/** Itens no verso da Bola: 2 linhas de 2, para as duas faces terem a mesma altura (sem salto ao girar). */
const ORB_QUICK_MAX = 4;
/** Entrada suave dos cartões só na primeira vez que a Home aparece na sessão (o morph mantém os nós depois). */
let homeEnterUntil = 0;
function homeEnterClass() {
  if (!homeEnterUntil) homeEnterUntil = Date.now() + 900;
  return Date.now() < homeEnterUntil ? 'home-enter' : '';
}

function renderTodayStrip(today, items) {
  const left = items.filter((i) => !i.done).length;
  const scoreToday = scoreOf(items);
  const full = scoreToday === 100;
  celebrateOnce(today, scoreToday);

  const quickMode = !!state.ui.orbQuickMode;
  const hasCheckins = getPendingCheckins(state, today).length > 0;
  const now = new Date();
  const activeShift = currentTurn(now.getHours());

  // Itens de auto-completamento rápido (1 toque direto sem abrir outra tela)
  const quickItems = byUrgency(
    items.filter((i) => !i.done && !i.nav && (!i.shift || shiftMatches(i.shift, activeShift) !== false)),
    now
  ).slice(0, ORB_QUICK_MAX);
  const nextItem = quickItems[0] || byUrgency(items.filter((i) => !i.done), now)[0] || null;

  // Anel único e calmo ("A Bola"): termômetro visual do dia
  const r = 56;
  const circ = 2 * Math.PI * r;
  const offset = (circ * (1 - scoreToday / 100)).toFixed(2);

  const stats = areaStats(items);
  const heroAreas = HERO_AREA_ORDER.filter((id) => stats[id]?.total > 0).slice(0, 4);
  const kicker = `${todayDayPT()} · ${Number(today.slice(8, 10))} ${MONTHS_SHORT[Number(today.slice(5, 7)) - 1] || ''}`;
  const headline = left ? (left === 1 ? 'Falta 1 item' : `Faltam ${left} itens`) : 'Dia fechado';
  const enter = homeEnterClass();

  const isClassic = state.ui.navMode === 'tabs';
  const playing = isMusicPlaying();
  const showCheckinPill = !hasCheckins && !state.ui?.hideCheckins;

  return `
    ${isClassic
      ? `<div class="classic-user-bar"><button type="button" class="classic-user-chip" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="eu" aria-label="Abrir perfil">${renderTopGreeting()}</button></div>`
      : `<div class="minimal-home-head between">
          ${renderTopGreeting()}
          <div class="minimal-home-acts">
            <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="open-ai-assistant" aria-label="Assistente IA" title="Assistente IA">${icon('sparkles', 16)}</button>
            <button type="button" id="top-music-btn" class="btn btn-ghost btn-sm top-act-btn music-pill-btn ${playing ? 'is-playing' : ''}" data-action="open-music-modal" aria-label="Som e música" title="Som & Música">
              <span class="music-ico-idle" aria-hidden="true">${icon('music', 16)}</span>
              <span id="top-music-eq" class="eq-bars ${playing ? 'playing primary' : ''}" aria-hidden="true"><span></span><span></span><span></span></span>
            </button>
            <button type="button" class="btn btn-ghost btn-sm top-act-btn" data-action="open-drive-modal" aria-label="Configurações" title="Configurações">${icon('settings', 16)}</button>
          </div>
        </div>`}
    <section class="panel panel-hero gh-widget orb-hero ${full ? 'is-full' : ''} ${enter}" id="orb-hero-card">
      <div class="orb-viewport">
        <div class="orb-carousel-track ${quickMode ? 'is-quick' : ''}" id="orb-track">
          <div class="orb-slide orb-slide-main" aria-hidden="${quickMode ? 'true' : 'false'}">
            <button
              type="button"
              class="gh-rings-wrap orb-btn"
              data-action="day-left-open"
              ${quickMode ? 'tabindex="-1"' : ''}
              aria-label="Dia em ${scoreToday}%. ${left ? `${left === 1 ? 'Falta 1 item' : `Faltam ${left} itens`}` : 'Tudo feito'}. Toque para ver barras por área e o que falta"
            >
              <svg class="gh-rings-svg" viewBox="0 0 128 128" aria-hidden="true">
                <circle class="gh-ring-bg" cx="64" cy="64" r="${r}"></circle>
                <circle
                  class="gh-ring-fg"
                  cx="64"
                  cy="64"
                  r="${r}"
                  stroke="var(--accent)"
                  stroke-dasharray="${circ.toFixed(2)}"
                  stroke-dashoffset="${offset}"
                ></circle>
              </svg>
              <div class="gh-rings-center">
                <span class="gh-score-val">${scoreToday}%</span>
                <span class="gh-score-sub">${left ? `${left === 1 ? 'FALTA' : 'FALTAM'} ${left}` : 'FEITO'}</span>
              </div>
            </button>
            <button type="button" class="orb-info" data-action="day-left-open" ${quickMode ? 'tabindex="-1"' : ''} aria-label="Ver pendências por área">
              <span class="orb-info-kicker mono">${esc(kicker)}</span>
              <strong class="orb-info-title">${esc(headline)}</strong>
              <span class="orb-info-next trunc-1">${nextItem ? `Próximo · ${esc(nextItem.title)}` : (full ? 'Tudo de hoje está feito ✓' : 'Nada urgente agora')}</span>
              ${heroAreas.length ? `
                <span class="orb-mini-bars" aria-hidden="true">
                  ${heroAreas.map((id) => {
                    const a = areaById(id);
                    const st = stats[id];
                    return `
                      <span class="orb-mini-bar" data-tone="${a.tone}">
                        <span class="orb-mini-lbl"><span class="trunc-1">${esc(a.label)}</span><b class="mono">${st.done}/${st.total}</b></span>
                        <span class="orb-mini-track"><i style="transform:scaleX(${(st.pct / 100).toFixed(3)})"></i></span>
                      </span>`;
                  }).join('')}
                </span>` : ''}
            </button>
          </div>
          <div class="orb-slide orb-slide-quick" aria-hidden="${!quickMode ? 'true' : 'false'}">
            <div class="orb-quick-face" role="region" aria-label="Completar rápido">
              <div class="orb-quick-head">
                <span class="orb-info-kicker mono">Completar rápido</span>
                <button type="button" class="orb-quick-more" data-action="day-left-open" ${!quickMode ? 'tabindex="-1"' : ''}>
                  <span>${left ? `Ver ${left}` : 'Resumo'}</span>${icon('chevronRight', 12)}
                </button>
              </div>
              ${quickItems.length ? `
                <div class="orb-quick-grid">
                  ${quickItems.map((it) => `
                    <button type="button" class="orb-quick-chip" ${it.attrs} ${!quickMode ? 'tabindex="-1"' : ''}>
                      <span class="orb-quick-ico" aria-hidden="true">${icon(it.ico, 13)}</span>
                      <span class="orb-quick-lbl trunc-1">${esc(it.title)}</span>
                      <span class="orb-quick-chk" aria-hidden="true">${icon('check', 12)}</span>
                    </button>`).join('')}
                </div>` : `
                <div class="orb-quick-empty">
                  <span class="small primary bold">Tudo em dia agora ✓</span>
                  <span class="tiny muted">${scoreToday}% concluído</span>
                </div>`}
            </div>
          </div>
        </div>
      </div>

      <div class="orb-foot">
        <button type="button" class="orb-dots" data-action="orb-flip" aria-label="${quickMode ? 'Voltar para a Bola' : 'Mostrar completar rápido'}">
          <i class="${!quickMode ? 'on' : ''}"></i>
          <i class="${quickMode ? 'on' : ''}"></i>
        </button>
        <div class="orb-foot-pills">
          ${state.ui.lowBattery ? `
            <button type="button" class="orb-pill is-lite" data-action="toggle-low-battery" aria-pressed="true">
              <span>Lite</span>
            </button>` : ''}
          ${showCheckinPill ? `
            <button type="button" class="orb-pill" data-action="checkins-reopen" title="Reabrir check-ins de hoje">
              <span>Check-ins</span>
            </button>` : ''}
        </div>
      </div>
    </section>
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

/* -------------------- PAINEL DO DIA: HOME MINIMALISTA (HUB DE ACESSO + CONTEXTO ATUAL) -------------------- */
const ROWS_SHOWN = 4;
let rowsExpanded = false;
const HOME_INLINE_AREAS = new Set(['tarefas']);

/** Área contextual aberta na Home: apenas Tarefas expande embaixo; clicar de novo minimiza. */
function openArea() {
  const today = todayISO();
  if (state.ui.homeArea === '__none__' && state.ui.homeAreaDate === today) return null;
  return areaById('tarefas');
}

const RING = 2 * Math.PI * 19;
/** Botão circular minimalista da Home: ícone + rótulo; marcador discreto só quando há pendência ativa. */
function renderHomeSessionTile({ slotId = '', label, ico, tone, pending = 0, pct = 0, active = false, attrs = '', pressed = null }) {
  const hasPending = pending > 0;
  const ringPct = hasPending && pct > 0 ? pct : 0;
  const badge = hasPending ? `<span class="area-badge mono" aria-hidden="true">${pending > 9 ? '9+' : pending}</span>` : '';
  const pressedAttr = pressed !== null ? `aria-pressed="${!!pressed}"` : '';
  const theme = slotId && state.ui.iconColors?.[slotId] ? getActiveTheme() : null;
  const custom = theme ? resolveHomeIconColor(slotId, state.ui.iconColors, theme.mode === 'light', theme.card || theme.panel) : null;
  const styleAttr = custom ? `style="--tone:${custom.tone};--tone-ink:${custom.ink}"` : '';
  return `
    <button
      type="button"
      class="area-tile ${active ? 'active' : ''} ${hasPending ? 'has-pending' : ''}"
      ${slotId ? `data-slot="${slotId}"` : ''}
      data-tone="${tone}"
      ${styleAttr}
      ${attrs}
      ${pressedAttr}
      aria-label="${esc(label)}${hasPending ? `: ${pending === 1 ? '1 pendência' : `${pending} pendências`}` : ''}"
    >
      <span class="area-ring">
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"></circle>${ringPct ? `<circle class="fg" cx="22" cy="22" r="19" stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="${(RING * (1 - ringPct / 100)).toFixed(1)}"></circle>` : ''}</svg>
        ${icon(ico, 17)}
        ${badge}
      </span>
      <span class="area-name">${esc(label)}</span>
    </button>`;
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

/** Convites da Home (não contam no dia): próxima ação de projeto com sino e itens da estante com sino. */
function areaInvites(area) {
  if (area.id !== 'tarefas') return [];
  const projRows = (state.projects || []).filter((p) => p.status === 'Ativo' && p.tracked).flatMap((p) => {
    for (const ms of p.milestones || []) {
      const task = (ms.tasks || []).find((t) => !t.done);
      if (task) return [renderProjectActionRow({ pid: p.id, mid: ms.id, projectName: p.name, task })];
    }
    return [];
  });
  const mediaRows = (state.vida?.mediaItems || []).filter((m) => m.tracked && m.status !== 'Concluído').map(renderTrackedMediaRow);
  return [...projRows, ...mediaRows];
}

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
  const now = new Date();
  const activeShift = currentTurn(now.getHours());
  const stats = areaStats(items);

  // Contadores condicionais por sessão (respeitando turno atual em autocuidado/corpo)
  const corpoItems = items.filter((i) => areaOf(i) === 'corpo' && i.kind !== 'workout' && matchesShift(i, activeShift, true, now));
  const corpoPending = corpoItems.filter((i) => !i.done).length;
  const corpoSum = corpoItems.reduce((n, i) => n + (i.done ? 1 : Math.max(0, Math.min(1, Number(i.part) || 0))), 0);
  const corpoPct = corpoItems.length ? Math.round((corpoSum / corpoItems.length) * 100) : 0;

  const workoutItems = items.filter((i) => i.kind === 'workout');
  const treinoPending = workoutItems.filter((i) => !i.done).length;

  const dietaPending = stats.comida?.left || 0;
  const dietaPct = stats.comida?.pct || 0;

  const estudosItems = items.filter((i) => i.kind === 'study' || i.mod === 'estudos');
  const estudosPending = estudosItems.filter((i) => !i.done).length;
  const projetosPending = (state.projects || []).filter((p) => p.status === 'Ativo' && p.tracked && (p.milestones || []).some((m) => (m.tasks || []).some((t) => !t.done))).length;
  const bibPending = items.filter((i) => i.mod === 'biblioteca' && !i.done).length;

  const tarefasPending = (stats.tarefas?.left || 0) + (stats.habitos?.left || 0);
  const tarefasTotal = (stats.tarefas?.total || 0) + (stats.habitos?.total || 0);
  const tarefasPct = tarefasTotal ? Math.round((((stats.tarefas?.sum || 0) + (stats.habitos?.sum || 0)) / tarefasTotal) * 100) : 0;

  const orgItems = items.filter((i) => areaOf(i) === 'casa' || i.mod === 'viagens');
  const orgPending = orgItems.filter((i) => !i.done).length;
  const orgPct = orgItems.length ? Math.round((orgItems.filter((i) => i.done).length / orgItems.length) * 100) : 0;

  const euItems = items.filter((i) => ['eu', 'carreira', 'relacoes', 'pet'].includes(i.mod));
  const euPending = euItems.filter((i) => !i.done).length;
  const euPct = euItems.length ? Math.round((euItems.filter((i) => i.done).length / euItems.length) * 100) : 0;

  const extrasPending = items.filter((i) => (i.kind === 'news' || i.mod === 'conquistas') && !i.done).length;

  const area = openArea();
  let areaBodyHtml = '';
  if (area) {
    const mine = items.filter((i) => areaOf(i) === area.id && matchesShift(i, activeShift, true, now));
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

    const openMine = byUrgency(mine.filter((i) => !i.done), now);
    const pendingRows = [...openMine.map(rowOf), ...areaInvites(area)];
    const fold = pendingRows.length > ROWS_SHOWN + 1;
    const body = (fold && !rowsExpanded ? pendingRows.slice(0, ROWS_SHOWN) : pendingRows).join('')
      + (showDone ? mine.filter((i) => i.done).map(rowOf).join('') : '');
    const more = fold ? `<button type="button" class="btn btn-ghost" data-action="tasks-more" aria-expanded="${rowsExpanded}">${rowsExpanded ? 'Ver menos' : `Ver mais ${pendingRows.length - ROWS_SHOWN}`}</button>` : '';

    const habitsList = area.id === 'tarefas' && !isHidden('bemestar') ? habitsOn(today) : [];
    const habitsHtml = habitsList.length ? `
      <div class="habit-chips is-grid" id="hoje-habits-card">
        ${habitsList.map((h) => `
          <button type="button" class="habit-chip ${h.done ? 'on' : ''}" data-action="habit-toggle" data-id="${esc(h.id)}" aria-pressed="${h.done}">
            <span class="habit-chip-ico">${icon(h.done ? 'check' : h.ico, 18)}</span><span>${esc(h.label)}</span>
          </button>`).join('')}
      </div>` : '';

    const allTasksOpenCount = area.id === 'tarefas'
      ? collectSlotPendingItems({ areas: ['tarefas'], shift: 'any', maxItems: 50, includeUndated: true, includeExtras: true }, today, todayDayPT()).length
      : 0;
    const allTasksBtn = area.id === 'tarefas' && allTasksOpenCount > 0
      ? `<button type="button" class="btn btn-sm btn-primary rt-all-tasks-btn" data-action="session-start-all-tasks">${icon('play', 13)} Fazer todas as tarefas</button>`
      : '';

    const add = area.id === 'tarefas'
      ? `${!isHidden('bemestar') ? '<button type="button" class="btn btn-xs btn-ghost" data-action="habit-edit">Hábitos</button>' : ''}<button type="button" class="btn btn-xs" data-action="standalone-task-add">+ Tarefa</button>`
      : '';
    const eye = nDone
      ? `<button type="button" class="btn btn-icon ${showDone ? 'btn-cyan' : ''}" data-action="tasks-toggle-completed" aria-pressed="${showDone}" aria-label="${showDone ? 'Esconder feitos' : 'Ver feitos'}">${icon(showDone ? 'eye' : 'eyeOff', 15)}</button>` : '';

    // Links limpos dos módulos sem precisar de botão "Vida+"
    const extraLinks = area.id === 'tarefas'
      ? [...area.links, { id: 'bemestar', label: 'Bem-estar', ico: 'activity', attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="bemestar"' }]
      : area.id === 'lazer'
        ? [
            ...area.links,
            { id: 'carreira', label: 'Carreira', ico: 'briefcase', attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="carreira"' },
            { id: 'conquistas', label: 'Conquistas', ico: 'trophy', attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="conquistas"' },
            { id: 'dados', label: 'Dados', ico: 'layers', attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="dados"' }
          ]
        : area.links;
    const links = extraLinks.filter((l) => !isHidden(l.id));
    const areaTitle = area.id === 'lazer' ? 'Pessoas' : area.label;

    areaBodyHtml = `
      <div class="area-body is-minimal" data-tone="${area.tone}" data-area="${area.id}">
        <div class="between" style="gap:8px"><strong class="area-title">${esc(areaTitle)}</strong><div class="row" style="gap:6px">${eye}${add}</div></div>
        ${allTasksBtn}
        ${habitsHtml}
        ${body ? `<div class="list-stack">${body}</div>${more}` : (!habitsHtml ? `<p class="small muted area-empty">${mine.length ? 'Tudo feito por hoje.' : state.ui.lowBattery ? 'Hoje pode ficar para depois.' : 'Nada pendente por aqui.'}</p>` : '')}
        ${area.id === 'tarefas' ? renderOtherTasks(today) : ''}
        ${links.length ? `<div class="area-links ${links.length === 4 ? 'is-sym-4' : links.length === 3 ? 'is-sym-3' : ''}">${links.map((l) => `<button type="button" class="area-link" ${l.attrs}>${icon(l.ico, 13)}<span>${esc(l.label)}</span></button>`).join('')}</div>` : ''}
      </div>`;
  }

  const isClassic = state.ui.navMode === 'tabs';
  if (isClassic) {
    const tasksOpen = area?.id === 'tarefas';
    return `
      <section class="panel day-panel" id="hoje-tasks-card" aria-label="Vida e dia">
        <div class="area-grid cols-3" role="group" aria-label="Vida e Dia">
          ${renderHomeSessionTile({ slotId: 'organizacao', label: 'Organização', ico: 'archive', tone: 'gold', pending: orgPending, pct: orgPct, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="organizacao"' })}
          ${renderHomeSessionTile({ slotId: 'eu', label: 'Eu', ico: 'user', tone: 'pink', pending: euPending, pct: euPct, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="eu"' })}
          ${renderHomeSessionTile({ slotId: 'ferramentas', label: 'Ferramentas', ico: 'sparkles', tone: 'cyan', pending: extrasPending, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="extras"' })}
        </div>
      </section>
      <section class="panel classic-tasks-panel" aria-label="Tarefas">
        <button type="button" class="between classic-tasks-head" data-action="home-area" data-id="tarefas" aria-expanded="${tasksOpen}">
          <span class="row" style="gap:8px;min-width:0">
            <span class="hub-tile-ico" data-tone="emerald">${icon('check', 15)}</span>
            <strong class="small">Tarefas</strong>
            ${tarefasPending > 0 ? `<span class="badge badge-cyan">${tarefasPending}</span>` : '<span class="tiny muted">em dia</span>'}
          </span>
          <span class="dim">${icon(tasksOpen ? 'chevronDown' : 'chevronRight', 16)}</span>
        </button>
        ${tasksOpen ? areaBodyHtml : ''}
      </section>`;
  }

  return `
    <section class="panel day-panel ${homeEnterClass()}" id="hoje-tasks-card" aria-label="Sessões e contexto de hoje">
      <div class="area-grid" role="group" aria-label="Sessões">
        ${renderHomeSessionTile({ slotId: 'corpo', label: 'Corpo', ico: 'heart', tone: 'rose', pending: corpoPending, pct: corpoPct, attrs: 'data-action="switch-tab" data-tab="09"' })}
        ${renderHomeSessionTile({ slotId: 'treino', label: 'Treino', ico: 'dumbbell', tone: 'orange', pending: treinoPending, attrs: 'data-action="switch-tab" data-tab="04"' })}
        ${renderHomeSessionTile({ slotId: 'dieta', label: 'Dieta', ico: 'utensils', tone: 'lime', pending: dietaPending, pct: dietaPct, attrs: 'data-action="switch-tab" data-tab="02"' })}
        ${renderHomeSessionTile({ slotId: 'mente', label: 'Mente', ico: 'compass', tone: 'teal', attrs: 'data-action="switch-tab" data-tab="08"' })}
        ${renderHomeSessionTile({ slotId: 'estudos', label: 'Estudos', ico: 'graduation', tone: 'sky', pending: estudosPending, attrs: 'data-action="switch-tab" data-tab="03"' })}
        ${renderHomeSessionTile({ slotId: 'projetos', label: 'Projetos', ico: 'folder', tone: 'indigo', pending: projetosPending, attrs: 'data-action="switch-tab" data-tab="06"' })}
        ${renderHomeSessionTile({ slotId: 'cadernos', label: 'Cadernos', ico: 'notebook', tone: 'amber', attrs: 'data-action="switch-tab" data-tab="05"' })}
        ${renderHomeSessionTile({ slotId: 'biblioteca', label: 'Biblioteca', ico: 'book', tone: 'violet', pending: bibPending, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="biblioteca"' })}
        ${renderHomeSessionTile({ slotId: 'tarefas', label: 'Tarefas', ico: 'check', tone: 'emerald', pending: tarefasPending, pct: tarefasPct, active: area?.id === 'tarefas', pressed: area?.id === 'tarefas', attrs: 'data-action="home-area" data-id="tarefas"' })}
        ${renderHomeSessionTile({ slotId: 'eu', label: 'Eu', ico: 'user', tone: 'pink', pending: euPending, pct: euPct, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="eu"' })}
        ${renderHomeSessionTile({ slotId: 'organizacao', label: 'Organização', ico: 'archive', tone: 'gold', pending: orgPending, pct: orgPct, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="organizacao"' })}
        ${renderHomeSessionTile({ slotId: 'ferramentas', label: 'Ferramentas', ico: 'sparkles', tone: 'cyan', pending: extrasPending, attrs: 'data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="extras"' })}
      </div>
      ${areaBodyHtml}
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
  ['autocuidado', 'Autocuidado', 'Autocuidado'],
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
  if (syncType === 'autocuidado_step' || syncType === 'autocuidado_care' || syncType === 'autocuidado_turn') return 'autocuidado';
  return KIND_IDS.has(syncType) ? syncType : 'link';
}

function existingAutocuidadoTargetValue(existing) {
  if (!existing) return '';
  if (existing.syncType === 'autocuidado_turn') return `turn::${existing.syncTargetId || 'manha'}`;
  if (existing.syncType === 'autocuidado_step') return `step::${existing.syncTargetId || ''}`;
  if (existing.syncType === 'autocuidado_care') return `care::${existing.syncTargetId || ''}`;
  return '';
}

function buildAutocuidadoTargetOptions(selected = '') {
  const ac = state.mods?.autocuidado || {};
  const steps = Array.isArray(ac.steps) ? ac.steps : [];
  const cares = Array.isArray(ac.cares) ? ac.cares : [];
  const opts = [
    `<option value="">Escolha o item de autocuidado</option>`,
    `<option value="turn::manha" ${selected === 'turn::manha' ? 'selected' : ''}>Bloco: Autocuidado da Manhã</option>`,
    `<option value="turn::noite" ${selected === 'turn::noite' ? 'selected' : ''}>Bloco: Autocuidado da Noite</option>`
  ];
  steps.forEach((s) => {
    if (s.turn === 'ambos') {
      const mVal = `step::${s.id}@manha`;
      const nVal = `step::${s.id}@noite`;
      opts.push(`<option value="${esc(mVal)}" ${selected === mVal ? 'selected' : ''}>Passo (Manhã): ${esc(s.name)}</option>`);
      opts.push(`<option value="${esc(nVal)}" ${selected === nVal ? 'selected' : ''}>Passo (Noite): ${esc(s.name)}</option>`);
    } else {
      const valStr = `step::${s.id}`;
      const tLbl = TURN_LABELS[s.turn] || 'Manhã';
      opts.push(`<option value="${esc(valStr)}" ${selected === valStr ? 'selected' : ''}>Passo (${esc(tLbl)}): ${esc(s.name)}</option>`);
    }
  });
  cares.forEach((c) => {
    const valStr = `care::${c.id}`;
    const tLbl = c.turn && c.turn !== 'qualquer' ? ` · ${TURN_LABELS[c.turn] || c.turn}` : '';
    opts.push(`<option value="${esc(valStr)}" ${selected === valStr ? 'selected' : ''}>Cuidado: ${esc(c.name)}${esc(tLbl)}</option>`);
  });
  return opts.join('');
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
    syncTargetId: kind === 'autocuidado' ? existingAutocuidadoTargetValue(existing) : (existing?.syncTargetId || ''),
    preTasks: Array.isArray(existing?.preTasks) ? existing.preTasks.map((x) => ({ ...x })) : [],
    subTasks: Array.isArray(existing?.subTasks) ? existing.subTasks.map((x) => ({ ...x })) : [],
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

        <div>
          <span class="label">Micro-passos (opcional)</span>
          <div class="col" style="gap:6px">
            ${draft.subTasks.length ? `
              <div class="col" style="gap:4px">
                ${draft.subTasks.map((st, idx) => `
                  <div class="rt-micro-edit-row">
                    <span class="tiny mono dim">${idx + 1}.</span>
                    <span class="small flex-1 trunc-1">${esc(st.text)}</span>
                    <button type="button" class="btn btn-icon rt-mini-act danger" data-action="ri-sub-del" data-idx="${idx}" aria-label="Remover micro-passo">${icon('x', 13)}</button>
                  </div>`).join('')}
              </div>` : ''}
            <div class="rt-quick">
              <input class="input" id="ri-sub-inp" maxlength="120" autocomplete="off" enterkeyhint="done" placeholder="Ex: Separar a roupa, pegar a garrafa" aria-label="Adicionar micro-passo">
              <button type="button" class="btn btn-icon btn-ghost" data-action="ri-sub-add" aria-label="Adicionar micro-passo">${icon('plus', 15)}</button>
            </div>
          </div>
        </div>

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

            ${draft.kind === 'autocuidado' ? `
              <select class="select" id="ri-sync-target" data-action="ri-sync-change" aria-label="Qual item de autocuidado">
                ${buildAutocuidadoTargetOptions(draft.syncTargetId)}
              </select>
              ${String(draft.syncTargetId || '').startsWith('turn::') ? (() => {
                const acItems = autocuidadoTurnItems(String(draft.syncTargetId).slice(6));
                return acItems.length
                  ? `<div class="card col" style="gap:4px;padding:10px 12px">
                      <span class="tiny mono primary">CUIDADOS INCLUÍDOS (${acItems.length})</span>
                      ${acItems.map((it) => `<div class="row" style="gap:6px"><span class="tiny muted">•</span><span class="small">${esc(it.name)}</span>${it.meta ? `<span class="tiny muted">· ${esc(it.meta)}</span>` : ''}</div>`).join('')}
                    </div>`
                  : `<p class="tiny muted">Nenhum cuidado configurado ainda neste turno em Autocuidado.</p>`;
              })() : ''}` : ''}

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
      <div class="mb-3">
        <span class="label">Importância</span>
        <div class="fill-chips" data-tone="amber">
          <button type="button" class="fill-chip ${isRoutineEssential(routine) ? 'on' : ''}" data-action="routine-set-essential" data-id="${esc(routine.id)}" data-ess="1" aria-pressed="${isRoutineEssential(routine)}">Essencial</button>
          <button type="button" class="fill-chip ${!isRoutineEssential(routine) ? 'on' : ''}" data-action="routine-set-essential" data-id="${esc(routine.id)}" data-ess="0" aria-pressed="${!isRoutineEssential(routine)}">Opcional</button>
        </div>
      </div>
      <div class="mb-3">
        <span class="label">Frequência</span>
        <div class="fill-chips" data-tone="amber">
          ${[['daily', 'Todo dia'], ['days', 'Dias fixos'], ['weekly', 'X vezes/sem']].map(([id, lbl]) => {
            const on = (routine.scheduleMode || 'daily') === id;
            return `<button type="button" class="fill-chip ${on ? 'on' : ''}" data-action="routine-set-sched-mode" data-id="${esc(routine.id)}" data-mode="${id}" aria-pressed="${on}">${lbl}</button>`;
          }).join('')}
        </div>
        ${(routine.scheduleMode || 'daily') === 'days' ? `
          <div class="task-days mt-2">
            ${DAYS_PT.map((d) => {
              const on = Array.isArray(routine.scheduleDays) && routine.scheduleDays.includes(d);
              return `<button type="button" class="task-day ${on ? 'on' : ''}" data-action="routine-toggle-sched-day" data-id="${esc(routine.id)}" data-day="${d}" aria-pressed="${on}">${d}</button>`;
            }).join('')}
          </div>` : ''}
        ${(routine.scheduleMode || 'daily') === 'weekly' ? `
          <div class="between mt-2" style="gap:8px">
            <span class="small muted">Meta por semana</span>
            <div class="row" style="gap:4px">
              ${[1, 2, 3, 4, 5, 6, 7].map((n) => {
                const cur = Math.max(1, Math.min(7, Number(routine.weeklyTarget) || 3));
                return `<button type="button" class="btn btn-xs ${cur === n ? 'btn-primary' : 'btn-ghost'}" data-action="routine-set-weekly-target" data-id="${esc(routine.id)}" data-target="${n}" aria-pressed="${cur === n}">${n}×</button>`;
              }).join('')}
            </div>
          </div>` : ''}
      </div>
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
    if (e.target.id === 'ri-sub-inp') { e.preventDefault(); document.querySelector('[data-action="ri-sub-add"]')?.click(); }
    if (e.target.id === 'rcfg-name') e.target.blur();
    if (e.target.id === 'ri-title') document.querySelector('[data-action="routine-item-save"]')?.click();
  });
  // Giro da Bola: o trilho segue o dedo (borracha nas pontas) e solta com transição; vira se passou de
  // ~22% da largura ou se foi um peteleco rápido.
  let orbSwipe = null;
  document.addEventListener('touchstart', (e) => {
    const viewport = e.touches.length === 1 ? e.target.closest?.('#orb-hero-card .orb-viewport') : null;
    if (!viewport) { orbSwipe = null; return; }
    const t = e.touches[0];
    orbSwipe = { x: t.clientX, y: t.clientY, t: performance.now(), w: viewport.clientWidth || 320, quick: !!state.ui.orbQuickMode, dragging: false, lastX: t.clientX, lastT: performance.now(), v: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!orbSwipe || !e.touches?.[0]) return;
    const t = e.touches[0];
    const dx = t.clientX - orbSwipe.x;
    const dy = t.clientY - orbSwipe.y;
    if (!orbSwipe.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { orbSwipe = null; return; } // rolagem vertical: solta
      if (Math.abs(dx) <= 8) return;
      orbSwipe.dragging = true;
    }
    const now = performance.now();
    orbSwipe.v = (t.clientX - orbSwipe.lastX) / Math.max(1, now - orbSwipe.lastT);
    orbSwipe.lastX = t.clientX;
    orbSwipe.lastT = now;
    const track = document.getElementById('orb-track');
    if (!track) return;
    const basePx = orbSwipe.quick ? -orbSwipe.w : 0;
    const outward = (!orbSwipe.quick && dx > 0) || (orbSwipe.quick && dx < 0);
    const moved = outward ? dx * 0.25 : Math.max(-orbSwipe.w, Math.min(orbSwipe.w, dx));
    track.classList.add('is-dragging');
    track.style.transform = `translate3d(${(basePx + moved).toFixed(1)}px, 0, 0)`;
  }, { passive: true });
  const endOrbSwipe = (e) => {
    if (!orbSwipe) return;
    const swipe = orbSwipe;
    orbSwipe = null;
    const track = document.getElementById('orb-track');
    if (track) {
      track.classList.remove('is-dragging');
      track.style.transform = '';
    }
    if (!swipe.dragging || e.type === 'touchcancel') return;
    const touch = e.changedTouches?.[0];
    const dx = touch ? touch.clientX - swipe.x : 0;
    const flick = Math.abs(swipe.v) > 0.35 && Math.abs(dx) > 24;
    if (Math.abs(dx) < swipe.w * 0.22 && !flick) return;
    if ((dx < 0 && !swipe.quick) || (dx > 0 && swipe.quick)) {
      document.querySelector('#orb-hero-card [data-action="orb-flip"]')?.click();
    }
  };
  document.addEventListener('touchend', endOrbSwipe, { passive: true });
  document.addEventListener('touchcancel', endOrbSwipe, { passive: true });
}

const NOW_DECK_AUTO_MS = 6500;
/** Depois de um toque no Smart Stack, a auto-rotação espera este tempo antes de voltar. */
const NOW_DECK_IDLE_MS = 15000;
let nowDeckPausedUntil = 0;
/** O morph remove atributos que não estão no template (ex.: data-bound), então a marca fica fora do DOM. */
const boundDecks = new WeakSet();
/** Última contagem de cada selo da grade, para animar só quando muda. */
const lastBadgeCounts = new Map();

function stopNowDeckTimer() {
  if (nowDeckTimer) {
    clearInterval(nowDeckTimer);
    nowDeckTimer = null;
  }
}

function shouldAnimateHome() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-animations') === 'off') return false;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function shouldAutoRotateDeck() {
  if (!shouldAnimateHome()) return false;
  // Testes automatizados podem ligar com window.__hollowDeckAutoRotate para cobrir a rotação.
  if (typeof navigator !== 'undefined' && navigator.webdriver && !window.__hollowDeckAutoRotate) return false;
  return true;
}

function updateNowDeckChrome(deck, idx) {
  const slides = deck.querySelectorAll(':scope > section, :scope > article');
  const total = slides.length;
  if (!total) return;
  const safe = Math.max(0, Math.min(idx, total - 1));
  const nextBtn = document.getElementById('now-deck-next');
  if (nextBtn) {
    nextBtn.setAttribute('aria-label', `Próximo widget (${safe + 1} de ${total})`);
  }
}

function scrollNowDeckTo(deck, idx, smooth = true) {
  const slides = deck.querySelectorAll(':scope > section, :scope > article');
  const total = slides.length;
  if (!total) return;
  const safe = ((idx % total) + total) % total;
  nowDeckIdx = safe;
  const target = slides[safe];
  const left = target ? target.offsetLeft : 0;
  if (typeof deck.scrollTo === 'function') {
    deck.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  } else {
    deck.scrollLeft = left;
  }
  updateNowDeckChrome(deck, safe);
}

const pauseNowDeck = () => { nowDeckPausedUntil = Date.now() + NOW_DECK_IDLE_MS; };

/** Selos da grade: um "pulo" curto só quando a contagem muda (nunca na primeira pintura nem em loop). */
function bumpChangedBadges() {
  const reduce = !shouldAnimateHome();
  document.querySelectorAll('#hoje-tasks-card .area-tile[data-slot]').forEach((tile) => {
    const slot = tile.dataset.slot;
    const badge = tile.querySelector('.area-badge');
    const count = badge ? badge.textContent.trim() : '';
    const prev = lastBadgeCounts.get(slot);
    lastBadgeCounts.set(slot, count);
    if (reduce || prev === undefined || prev === count || !badge) return;
    badge.classList.remove('is-bump');
    void badge.offsetWidth; // reinicia a animação se mudar duas vezes seguidas
    badge.classList.add('is-bump');
    badge.addEventListener('animationend', () => badge.classList.remove('is-bump'), { once: true });
  });
}

/** Sincroniza o Smart Stack (índice, auto-rotação que pausa no toque) e os selos da grade após cada render. */
export function mountHomeCarousels() {
  stopNowDeckTimer();
  const deck = document.getElementById('now-deck');
  if (document.getElementById('hoje-tasks-card')) bumpChangedBadges();
  if (!deck) return;
  const wrap = document.getElementById('now-deck-wrap');
  const slides = deck.querySelectorAll(':scope > section, :scope > article');
  const total = slides.length;
  if (nowDeckIdx >= total) nowDeckIdx = 0;
  if (slides[nowDeckIdx] && Math.abs(deck.scrollLeft - slides[nowDeckIdx].offsetLeft) > 2) {
    deck.scrollLeft = slides[nowDeckIdx].offsetLeft;
  }
  updateNowDeckChrome(deck, nowDeckIdx);
  deck.querySelectorAll('img.dish-real-photo').forEach((img) => {
    if (img.complete && img.naturalWidth > 0) img.classList.add('is-loaded');
  });

  if (!boundDecks.has(deck)) {
    boundDecks.add(deck);
    let raf = 0;
    deck.addEventListener('scroll', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const list = deck.querySelectorAll(':scope > section, :scope > article');
        const step = list[1] ? Math.max(1, list[1].offsetLeft - list[0].offsetLeft) : Math.max(1, deck.clientWidth || 1);
        const idx = Math.max(0, Math.min(list.length - 1, Math.round(deck.scrollLeft / step)));
        nowDeckIdx = idx;
        updateNowDeckChrome(deck, idx);
      });
    }, { passive: true });
    if (wrap) {
      wrap.addEventListener('pointerdown', pauseNowDeck, { passive: true });
      wrap.addEventListener('touchstart', pauseNowDeck, { passive: true });
      wrap.addEventListener('focusin', pauseNowDeck);
    }
  }

  if (total > 1 && shouldAutoRotateDeck()) {
    nowDeckTimer = setInterval(() => {
      if (Date.now() < nowDeckPausedUntil || document.hidden) return;
      const curDeck = document.getElementById('now-deck');
      if (!curDeck) { stopNowDeckTimer(); return; }
      if (curDeck.closest('#now-deck-wrap')?.matches(':hover')) return;
      scrollNowDeckTo(curDeck, nowDeckIdx + 1, true);
    }, NOW_DECK_AUTO_MS);
  }
}

/** Seleciona a rotina ativa na tela dedicada de Rotinas. */
function activeRoutineForScreen(today) {
  const list = state.routines || [];
  if (!list.length) return null;
  const picked = list.find((r) => r.id === state.ui.activeRoutineId);
  if (picked) return picked;
  return routineForNow(today) || list[0];
}

/**
 * Mini-player fixo no rodapé (acessível no polegar): mostra o passo atual da rotina do turno
 * e um botão direto para iniciar o fluxo guiado. Tocar no corpo abre a Tela da Rotina.
 */
export function renderRoutineDock(activeSession = null) {
  const dock = document.getElementById('routine-dock');
  if (!dock) return;
  const hide = (activeSession?.active)
    || state.activeTab !== '01'
    || (state.subTabs?.routine && state.subTabs.routine !== 'hoje')
    || !!(state.ui.routineScreenOpen || state.ui.openRoutineDetailId || state.ui.routineItemEditor);
  if (hide) {
    dock.classList.add('hidden');
    document.body.classList.remove('has-routine-dock');
    return;
  }

  const today = todayISO();
  const rt = routineForNow(today) || (state.routines || [])[0] || null;
  if (!rt) {
    dock.innerHTML = `
      <button type="button" class="rt-dock-main" data-action="routine-screen-open">
        <span class="rt-dock-ico" aria-hidden="true">${icon('sun', 16)}</span>
        <span class="rt-dock-txt">
          <span class="rt-dock-kicker mono">ROTINAS</span>
          <strong class="rt-dock-title trunc-1">Criar sua primeira rotina guiada</strong>
        </span>
      </button>
      <button type="button" class="rt-dock-play" data-action="routine-screen-open" aria-label="Abrir rotinas">${icon('plus', 15)}</button>`;
    dock.classList.remove('hidden');
    document.body.classList.add('has-routine-dock');
    return;
  }

  const steps = routineSteps(rt);
  const doneCount = steps.filter((t) => t.done).length;
  const allDone = routineDone(rt);
  const next = steps.find((t) => !t.done);
  const ico = allDone ? 'check' : getRoutineShiftIcon(rt);
  const kicker = `${rt.name}${steps.length ? ` · ${doneCount}/${steps.length}` : ''}${state.ui.lowBattery ? ' · Lite' : ''}`;
  const subtitle = allDone
    ? 'Rotina do turno concluída'
    : (next ? next.title : 'Toque para acompanhar passos');

  dock.innerHTML = `
    <button type="button" class="rt-dock-main" data-action="routine-screen-open" data-id="${esc(rt.id)}" aria-label="Abrir tela da rotina ${esc(rt.name)}">
      <span class="rt-dock-ico ${allDone ? 'is-done' : ''}" aria-hidden="true">${icon(ico, 16)}</span>
      <span class="rt-dock-txt">
        <span class="rt-dock-kicker mono trunc-1">${esc(kicker)}</span>
        <strong class="rt-dock-title trunc-1">${esc(subtitle)}</strong>
      </span>
    </button>
    ${!allDone && steps.length
      ? `<button type="button" class="rt-dock-play" data-action="session-start-routine" data-id="${esc(rt.id)}" aria-label="Iniciar ${esc(rt.name)}">${icon('play', 14)}<span>Iniciar</span></button>`
      : `<button type="button" class="rt-dock-play is-ghost" data-action="routine-screen-open" data-id="${esc(rt.id)}" aria-label="Ver rotinas"><span>Ver</span>${icon('chevronRight', 14)}</button>`}
  `;
  dock.classList.remove('hidden');
  document.body.classList.add('has-routine-dock');
}

/** Tela limpa da Rotina: modo leitura/execução por padrão; lápis libera edição, drag-and-drop e Beleza/Autocuidado. */
function renderRoutineScreen(today) {
  const routines = state.routines || [];
  const editing = !!state.ui.routineEditMode;
  const lite = !!state.ui.lowBattery;
  const rt = activeRoutineForScreen(today);
  const steps = rt ? (editing ? rt.tasks : routineSteps(rt)) : [];
  const doneCount = steps.filter((t) => t.done).length;
  const mins = Math.round(steps.filter((t) => !t.done).reduce((n, t) => n + (Number(t.durationSec) || 0), 0) / 60);
  const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;
  const shiftLabel = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' }[routineShiftOf(rt)] || 'Turno';
  const beautyIdeas = rt ? beautyIdeasForRoutine(rt, 5) : [];
  const lifeLeft = collectSlotPendingItems({ areas: [], shift: 'any', maxItems: 25, includeUndated: true, includeExtras: true }, today, todayDayPT()).length;

  return `
    <div class="hub-nav-bar rt-screen-nav" role="navigation" aria-label="Navegação de Rotinas">
      <button type="button" class="hub-back-btn" data-action="routine-screen-close" aria-label="Voltar para Hoje">${icon('chevronLeft', 16)}<span>Hoje</span></button>
      <div class="row" style="gap:6px;margin-left:auto">
        <button
          type="button"
          class="btn btn-xs lite-glow-btn ${lite ? 'active' : ''}"
          data-action="toggle-low-battery"
          aria-pressed="${lite}"
          title="Alternar entre rotina completa e Modo Lite"
        >${lite ? 'Modo Lite ✓' : 'Completa'}</button>
        <button
          type="button"
          class="btn btn-icon edit-pencil-btn ${editing ? 'active' : ''}"
          data-action="routine-toggle-edit"
          aria-pressed="${editing}"
          aria-label="${editing ? 'Sair do modo edição' : 'Editar rotina'}"
          title="Editar passos e reordenar"
        >${icon('edit', 15)}</button>
      </div>
    </div>

    <section class="panel panel-hero rt-screen-hero" data-tone="amber">
      <div class="between mb-2" style="gap:8px">
        <div class="sec-title">Rotinas</div>
        ${editing || !routines.length ? '<button type="button" class="btn btn-xs" data-action="routine-models">+ Nova rotina</button>' : ''}
      </div>

      ${routines.length ? `
        <div class="rt-tabs-row" role="tablist" aria-label="Suas rotinas">
          ${routines.map((r) => {
            const active = rt && r.id === rt.id;
            const rDone = routineDone(r);
            return `
              <button
                type="button"
                role="tab"
                aria-selected="${active}"
                class="rt-tab-pill ${active ? 'active' : ''} ${rDone ? 'is-done' : ''}"
                data-action="routine-select"
                data-id="${esc(r.id)}"
              >${icon(rDone ? 'check' : getRoutineShiftIcon(r), 13)}<span>${esc(r.name)}</span></button>`;
          }).join('')}
        </div>` : ''}

      ${rt ? `
        <div class="rt-active-head mt-3">
          <div class="col" style="gap:2px;min-width:0;flex:1">
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <strong class="rt-active-name trunc-1">${esc(rt.name)}</strong>
              <span class="badge ${isRoutineEssential(rt) ? 'badge-amber' : 'badge-muted'} rt-ess-badge">${esc(routineScheduleSummary(rt, today))}</span>
              ${rt.reminderTime ? `<span class="tiny mono muted">${esc(rt.reminderTime)}</span>` : ''}
            </div>
            <span class="tiny mono muted">${doneCount}/${steps.length} feitos${mins ? ` · ${mins} min restantes` : ''}${lite ? ' · Modo Lite' : ''}</span>
          </div>
          ${!editing && steps.length ? `
            <button type="button" class="btn btn-sm btn-primary rt-row-play" data-action="session-start-routine" data-id="${esc(rt.id)}" aria-label="Iniciar ${esc(rt.name)}">
              ${icon('play', 14)}<span>Iniciar</span>
            </button>` : ''}
          ${editing ? `
            <button type="button" class="btn btn-xs btn-ghost" data-action="routine-open-detail" data-id="${esc(rt.id)}" aria-label="Ajustes da rotina">${icon('sliders', 14)} Ajustes</button>` : ''}
        </div>
        <div class="rt-progress-line mt-2 mb-3" aria-hidden="true"><i style="width:${pct}%"></i></div>

        ${editing ? `
          <div class="rt-quick mb-2">
            <input class="input" id="rt-quick" data-rid="${esc(rt.id)}" maxlength="120" autocomplete="off" enterkeyhint="done" placeholder="Novo passo. Ex: skincare 3 min" aria-label="Novo passo">
            <button type="button" class="btn btn-icon btn-primary" data-action="routine-quick-add" aria-label="Adicionar passo">${icon('plus', 16)}</button>
          </div>
          <div class="row-wrap mb-3" style="gap:6px">
            <button type="button" class="btn btn-xs btn-cyan" data-action="task-add" data-rid="${esc(rt.id)}">${icon('sparkles', 12)} + Passo ligado ao app</button>
            <span class="tiny muted" style="align-self:center">Arraste pelo ícone ⠿ para reordenar</span>
          </div>` : ''}

        <div class="list-stack ${editing ? 'rt-edit-list' : 'rt-clean-list'}" data-rid="${esc(rt.id)}">
          ${steps.length ? steps.map((task, idx) => {
            const dur = fmtDurationShort(task.durationSec);
            const acItems = task.syncType === 'autocuidado_turn'
              ? autocuidadoTurnItems(task.syncTargetId === 'noite' ? 'noite' : 'manha', today)
              : [];
            const microList = [
              ...(task.preTasks || []).map((x) => ({ ...x, _kind: 'preTasks' })),
              ...(task.subTasks || []).map((x) => ({ ...x, _kind: 'subTasks' }))
            ];
            if (!editing) {
              const acMeta = acItems.length ? `${acItems.filter((x) => x.done).length}/${acItems.length} cuidados` : '';
              const microMeta = microList.length ? `${microList.filter((x) => x.done).length}/${microList.length} passos` : '';
              const metaStr = [dur, acMeta, microMeta, task.essential ? 'Lite' : ''].filter(Boolean).join(' · ');
              const hasSub = acItems.length > 0 || microList.length > 0;
              return `
                <div class="rt-step-group ${hasSub ? 'has-sub' : ''}">
                  <button
                    type="button"
                    class="rt-step-clean ${task.done ? 'is-done' : ''}"
                    data-action="task-toggle"
                    data-rid="${esc(rt.id)}"
                    data-tid="${esc(task.id)}"
                    aria-pressed="${!!task.done}"
                  >
                    <span class="chk ${task.done ? 'on' : ''}" aria-hidden="true">${task.done ? '✓' : ''}</span>
                    <span class="rt-step-clean-body">
                      <strong class="small trunc-1">${esc(task.title)}</strong>
                      ${metaStr ? `<span class="tiny mono muted">${metaStr}</span>` : ''}
                    </span>
                    <span class="rt-step-num mono dim">${idx + 1}</span>
                  </button>
                  ${hasSub ? `
                    <div class="rt-sublist">
                      ${acItems.map((it) => `
                        <button
                          type="button"
                          class="rt-sub-row ${it.done ? 'is-done' : ''}"
                          data-action="rt-ac-toggle"
                          data-kind="${esc(it.kind)}"
                          data-id="${esc(it.id)}"
                          data-turn="${esc(it.turn)}"
                          aria-pressed="${!!it.done}"
                        >
                          <span class="chk ${it.done ? 'on' : ''}" aria-hidden="true">${it.done ? '✓' : ''}</span>
                          <span class="small trunc-1 flex-1">${esc(it.name)}</span>
                          ${it.meta ? `<span class="tiny muted trunc-1">${esc(it.meta)}</span>` : ''}
                        </button>`).join('')}
                      ${microList.map((m) => `
                        <button
                          type="button"
                          class="rt-sub-row ${m.done ? 'is-done' : ''}"
                          data-action="rt-sub-toggle"
                          data-rid="${esc(rt.id)}"
                          data-tid="${esc(task.id)}"
                          data-kind="${esc(m._kind)}"
                          data-sid="${esc(m.id)}"
                          aria-pressed="${!!m.done}"
                        >
                          <span class="chk ${m.done ? 'on' : ''}" aria-hidden="true">${m.done ? '✓' : ''}</span>
                          <span class="small trunc-1 flex-1">${esc(m.text)}</span>
                        </button>`).join('')}
                    </div>` : ''}
                </div>`;
            }
            const editMeta = [
              dur || 'sem tempo',
              acItems.length ? `${acItems.length} cuidados` : '',
              microList.length ? `${microList.length} ${microList.length === 1 ? 'micro-passo' : 'micro-passos'}` : '',
              task.essential ? 'Lite' : ''
            ].filter(Boolean).join(' · ');
            return `
              <div class="rt-step-edit" data-tid="${esc(task.id)}" data-idx="${idx}">
                <button type="button" class="rt-drag-handle" aria-label="Arrastar para reordenar ${esc(task.title)}" title="Arraste para reordenar">
                  <span class="rt-grip-dots" aria-hidden="true">⋮⋮</span>
                </button>
                <button type="button" class="rt-step-edit-main" data-action="routine-item-edit" data-rid="${esc(rt.id)}" data-tid="${esc(task.id)}">
                  <strong class="small trunc-1">${esc(task.title)}</strong>
                  <span class="tiny mono muted">${editMeta}</span>
                </button>
                <div class="rt-step-edit-acts">
                  ${idx > 0 ? `<button type="button" class="btn btn-icon rt-mini-act" data-action="task-move" data-rid="${esc(rt.id)}" data-tid="${esc(task.id)}" data-dir="-1" aria-label="Subir passo">${icon('chevronUp', 14)}</button>` : ''}
                  ${idx < steps.length - 1 ? `<button type="button" class="btn btn-icon rt-mini-act" data-action="task-move" data-rid="${esc(rt.id)}" data-tid="${esc(task.id)}" data-dir="1" aria-label="Descer passo">${icon('chevronDown', 14)}</button>` : ''}
                  <button type="button" class="btn btn-icon danger rt-mini-act" data-action="task-del" data-rid="${esc(rt.id)}" data-tid="${esc(task.id)}" aria-label="Apagar passo">${icon('trash', 14)}</button>
                </div>
              </div>`;
          }).join('') : `<p class="small muted">${lite ? 'Nenhum passo marcado como Lite nesta rotina.' : 'Nenhum passo nesta rotina ainda.'}</p>`}
        </div>

        ${editing && beautyIdeas.length ? `
          <div class="rt-beauty-box mt-3" data-tone="rose">
            <div class="between mb-2">
              <span class="tiny mono bold">${icon('sparkles', 12)} Beleza & Autocuidado · ${shiftLabel}</span>
              <span class="tiny muted">1 toque</span>
            </div>
            <div class="rt-ideas">
              ${beautyIdeas.map(([title, min, essential]) => `
                <button
                  type="button"
                  class="area-link rt-beauty-chip"
                  data-action="routine-beauty-add"
                  data-id="${esc(rt.id)}"
                  data-title="${esc(title)}"
                  data-min="${min}"
                  data-essential="${essential ? '1' : '0'}"
                >${icon('plus', 12)}<span>${esc(title)}</span>${essential ? '<span class="rt-lite-dot mono">Lite</span>' : ''}</button>`).join('')}
            </div>
          </div>` : ''}
      ` : '<p class="small muted mt-2">Crie sua primeira rotina para guiar o dia passo a passo.</p>'}
    </section>

    ${lifeLeft ? `
      <section class="panel" data-tone="emerald">
        <button type="button" class="rt-day-hero" data-action="session-start-dayrun">
          <span class="rt-day-hero-ico">${icon('sparkles', 16)}</span>
          <span class="col flex-1" style="gap:1px;min-width:0">
            <strong class="small trunc-1">Resolver o dia</strong>
            <span class="tiny muted trunc-1">${lifeLeft === 1 ? '1 pendência aberta no app' : `${lifeLeft} pendências abertas no app`} · guiar passo a passo</span>
          </span>
          <span class="tiny mono primary bold">${icon('play', 12)}</span>
        </button>
      </section>` : ''}
  `;
}

/* WeakSet e não data-atributo: o morph.js apaga atributos fora do template e cada render religaria o arraste. */
const dragBoundLists = new WeakSet();

/** Reordenação por toque / arraste (pointer + touch) nos passos da rotina no modo lápis. */
export function bindRoutineTouchDrag(container, render) {
  const list = container?.querySelector('.rt-edit-list');
  if (!list || dragBoundLists.has(list)) return;
  dragBoundLists.add(list);
  const rid = list.dataset.rid;

  let draggingEl = null;
  let dragTid = '';
  let startY = 0;

  const finishDrag = () => {
    if (!draggingEl) return;
    const rt = findRoutine(rid);
    const orderedIds = [...list.querySelectorAll('.rt-step-edit')].map((el) => el.dataset.tid);
    draggingEl.classList.remove('is-dragging');
    draggingEl.style.transform = '';
    draggingEl = null;
    dragTid = '';
    if (rt && orderedIds.length === rt.tasks.length) {
      const byId = new Map(rt.tasks.map((t) => [t.id, t]));
      const next = orderedIds.map((id) => byId.get(id)).filter(Boolean);
      const changed = next.some((t, i) => t.id !== rt.tasks[i]?.id);
      if (changed && next.length === rt.tasks.length) {
        rt.tasks = next;
        saveState();
        haptic('light');
        playSfx('pop');
        render();
      }
    }
  };

  const moveAt = (clientY) => {
    if (!draggingEl) return;
    const dy = clientY - startY;
    draggingEl.style.transform = `translateY(${Math.max(-36, Math.min(36, dy))}px)`;
    const siblings = [...list.querySelectorAll('.rt-step-edit:not(.is-dragging)')];
    for (const sib of siblings) {
      const rect = sib.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (clientY < mid) {
        if (sib !== draggingEl.nextElementSibling) {
          list.insertBefore(draggingEl, sib);
          startY = clientY;
          draggingEl.style.transform = '';
        }
        return;
      }
    }
    if (list.lastElementChild !== draggingEl) {
      list.appendChild(draggingEl);
      startY = clientY;
      draggingEl.style.transform = '';
    }
  };

  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.rt-drag-handle');
    if (!handle) return;
    const row = handle.closest('.rt-step-edit');
    if (!row) return;
    e.preventDefault();
    draggingEl = row;
    dragTid = row.dataset.tid || '';
    startY = e.clientY;
    row.classList.add('is-dragging');
    handle.setPointerCapture?.(e.pointerId);
    haptic('light');
  });

  list.addEventListener('pointermove', (e) => {
    if (!draggingEl || !dragTid) return;
    e.preventDefault();
    moveAt(e.clientY);
  });

  list.addEventListener('pointerup', finishDrag);
  list.addEventListener('pointercancel', finishDrag);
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
  if (state.ui.routineScreenOpen) {
    return renderRoutineScreen(today);
  }
  const items = dayItems(today);
  return renderTodayStrip(today, items) + renderNowCard(today) + renderDayPanel(today, items) + renderFillCard();
}

/* -------------------- EVENTOS -------------------- */
const findRoutine = (id) => state.routines.find(item => item.id === id);

const CLICK_ACTIONS = {
  ...FILL_ACTIONS,
  'day-left-open': () => openDayLeftModal(),
  'pending-shift-set': (el) => {
    state.ui.pendingShiftFilter = el.dataset.shift || 'now';
    haptic('light');
    playSfx('tap_soft');
    saveState({ notify: false });
    openDayLeftModal();
  },
  'orb-flip': (_, render) => {
    state.ui.orbQuickMode = !state.ui.orbQuickMode;
    haptic('light');
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'now-deck-next': () => {
    pauseNowDeck();
    const deck = document.getElementById('now-deck');
    if (deck) scrollNowDeckTo(deck, nowDeckIdx + 1, true);
  },
  'routine-set-essential': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    rt.essential = el.dataset.ess === '1';
    haptic('light');
    saveState();
    render();
  },
  'routine-set-sched-mode': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    rt.scheduleMode = el.dataset.mode || 'daily';
    if (rt.scheduleMode === 'days' && (!Array.isArray(rt.scheduleDays) || !rt.scheduleDays.length)) {
      rt.scheduleDays = ['Seg', 'Qua', 'Sex'];
    }
    if (rt.scheduleMode === 'weekly' && !Number(rt.weeklyTarget)) {
      rt.weeklyTarget = 3;
    }
    haptic('light');
    saveState();
    render();
  },
  'routine-toggle-sched-day': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    const day = el.dataset.day;
    const cur = Array.isArray(rt.scheduleDays) ? rt.scheduleDays : [];
    rt.scheduleDays = cur.includes(day)
      ? cur.filter((d) => d !== day)
      : DAYS_PT.filter((d) => d === day || cur.includes(d));
    haptic('light');
    saveState();
    render();
  },
  'routine-set-weekly-target': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt) return;
    rt.weeklyTarget = Math.max(1, Math.min(7, Number(el.dataset.target) || 3));
    haptic('light');
    saveState();
    render();
  },
  'checkin-skip': (el, render) => {
    skipCheckin(state, el.dataset.id, el.dataset.scope, todayISO());
    haptic('light');
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'checkins-reopen': (_, render) => {
    state.ui.hideCheckins = false;
    reopenCheckins(state, todayISO());
    haptic('light');
    playSfx('click');
    saveState({ notify: false });
    render();
  },
  'checkins-hide': (_, render) => {
    state.ui.hideCheckins = true;
    haptic('light');
    playSfx('tap_soft');
    saveState();
    render();
    toastUndo('Check-ins ocultados. Reative em Aparência.', () => {
      state.ui.hideCheckins = false;
      saveState();
      render();
    });
  },
  'checkin-open-review': (_, render) => {
    state.activeTab = '07';
    state.subTabs.vida = 'dados';
    state.ui.vidaReturnTo = 'home';
    state.ui.routineScreenOpen = false;
    haptic('light');
    playSfx('panel_open');
    saveState({ notify: false });
    render();
    const det = document.getElementById('dados-revisao-details');
    if (det) det.open = true;
    document.getElementById('dados-revisao-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'checkin-rhythm': (el, render) => {
    const week = el.dataset.week;
    const val = el.dataset.val;
    if (!week || !val) return;
    if (!state.vida.weeklyPulse || typeof state.vida.weeklyPulse !== 'object') state.vida.weeklyPulse = {};
    state.vida.weeklyPulse[week] = val;
    haptic('light');
    playSfx('check');
    saveState();
    render();
  },
  'checkin-periodic-done': (el, render) => {
    const today = todayISO();
    const { source, ref } = el.dataset;
    if (source === 'radar') {
      const item = (state.radar || []).find((r) => r.id === ref);
      if (item) {
        item.history = Array.isArray(item.history) ? item.history : [];
        if (item.history.at(-1) !== today) item.history.push(today);
      }
    } else {
      const item = (state.mods?.autocuidado?.cares || []).find((c) => c.id === ref);
      if (item) {
        item.history = Array.isArray(item.history) ? item.history : [];
        if (item.history.at(-1) !== today) item.history.push(today);
      }
    }
    haptic('success');
    playSfx('check');
    saveState();
    render();
  },
  'routine-screen-open': (el, render) => {
    if (el.dataset.id) {
      state.ui.activeRoutineId = el.dataset.id;
      state.ui.routineManualPickDate = todayISO();
    }
    state.activeTab = '01';
    state.ui.routineScreenOpen = true;
    state.ui.openRoutineDetailId = '';
    state.ui.routineItemEditor = null;
    haptic('light');
    playSfx('panel_open');
    saveState({ notify: false });
    render();
  },
  'routine-screen-close': (_, render) => {
    state.ui.routineScreenOpen = false;
    state.ui.routineEditMode = false;
    playSfx('tap_soft');
    saveState({ notify: false });
    render();
  },
  'routine-toggle-edit': (_, render) => {
    state.ui.routineEditMode = !state.ui.routineEditMode;
    haptic('light');
    playSfx(state.ui.routineEditMode ? 'toggle_on' : 'toggle_off');
    saveState({ notify: false });
    render();
  },
  'routine-beauty-add': (el, render) => {
    const rt = findRoutine(el.dataset.id);
    if (!rt || !el.dataset.title) return;
    rt.tasks.push({
      id: uid('t'),
      title: el.dataset.title,
      durationSec: (Number(el.dataset.min) || 0) * 60,
      essential: el.dataset.essential === '1',
      done: false,
      days: [],
      onlyDate: '',
      syncType: '',
      syncTargetId: '',
      preTasks: [],
      subTasks: []
    });
    settleRoutine(rt);
    haptic('light');
    playSfx('pop');
    saveState();
    render();
    toast(`Adicionado: ${el.dataset.title}`, 'emerald');
  },
  'home-area': (el, render) => {
    const id = HOME_INLINE_AREAS.has(el.dataset.id) ? el.dataset.id : 'tarefas';
    const today = todayISO();
    const curId = openArea()?.id || '';
    rowsExpanded = false;
    if (el.closest?.('#modal-body')) {
      Object.assign(state.ui, { homeArea: id, homeAreaDate: today });
    } else if (curId === id) {
      Object.assign(state.ui, { homeArea: '__none__', homeAreaDate: today });
    } else {
      Object.assign(state.ui, { homeArea: id, homeAreaDate: today });
    }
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
  'ri-sub-add': (_, render) => {
    const draft = ensureRoutineItemDraft();
    const inp = document.getElementById('ri-sub-inp');
    const text = (inp?.value || '').trim();
    if (!draft || !text) { inp?.focus(); return; }
    syncRoutineItemDraftInputs();
    draft.subTasks.push({ id: uid('s'), text, done: false });
    if (inp) inp.value = '';
    playSfx('pop');
    render();
    document.getElementById('ri-sub-inp')?.focus({ preventScroll: true });
  },
  'ri-sub-del': (el, render) => {
    const draft = ensureRoutineItemDraft();
    const idx = Number(el.dataset.idx);
    if (!draft || !Number.isInteger(idx) || idx < 0 || idx >= draft.subTasks.length) return;
    syncRoutineItemDraftInputs();
    draft.subTasks.splice(idx, 1);
    playSfx('tap_soft');
    render();
  },
  'rt-ac-toggle': (el, render) => {
    const done = toggleAutocuidadoItem(el.dataset.kind || 'step', el.dataset.id || '', el.dataset.turn || 'manha', todayISO());
    haptic(done ? 'light' : 'soft');
    playSfx(done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'rt-sub-toggle': (el, render) => {
    const rt = findRoutine(el.dataset.rid);
    const task = rt?.tasks?.find((t) => t.id === el.dataset.tid);
    const kind = el.dataset.kind === 'preTasks' ? 'preTasks' : 'subTasks';
    const sub = task?.[kind]?.find((x) => x.id === el.dataset.sid);
    if (!sub) return;
    sub.done = !sub.done;
    haptic('light');
    playSfx(sub.done ? 'check' : 'uncheck');
    saveState();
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
    const pendingSub = (document.getElementById('ri-sub-inp')?.value || '').trim();
    if (pendingSub) draft.subTasks.push({ id: uid('s'), text: pendingSub, done: false });
    const rt = findRoutine(draft.rid);
    if (!rt) return;
    const defaultTitle = STEP_KINDS.find(([k]) => k === draft.kind)?.[2] || '';
    const title = draft.title.trim() || defaultTitle;
    if (!title) return toast('Escreva o nome do passo.', 'amber');

    const linked = draft.kind === 'link' ? rt.tasks.find(t => t.id === draft.tid) : null;
    const targetKinds = new Set(['health', 'meal', 'habit', 'project_sprint', 'subroutine']);
    let syncType = linked
      ? linked.syncType
      : (draft.kind === 'normal' ? '' : (draft.kind === 'workout' ? 'workout_item' : draft.kind));
    let syncTargetId = linked ? (linked.syncTargetId || '') : (targetKinds.has(draft.kind) ? (draft.syncTargetId || '') : '');
    let syncTurn = '';
    if (draft.kind === 'autocuidado') {
      const raw = String(draft.syncTargetId || '');
      if (raw.startsWith('turn::')) {
        syncType = 'autocuidado_turn';
        syncTargetId = raw.slice(6) === 'noite' ? 'noite' : 'manha';
      } else if (raw.startsWith('step::')) {
        syncType = 'autocuidado_step';
        syncTargetId = raw.slice(6);
        const at = syncTargetId.lastIndexOf('@');
        if (at > 0) syncTurn = syncTargetId.slice(at + 1);
      } else if (raw.startsWith('care::')) {
        syncType = 'autocuidado_care';
        syncTargetId = raw.slice(6);
      } else {
        return toast('Escolha qual item de autocuidado vincular.', 'amber');
      }
    }
    const payload = {
      title,
      durationSec: Math.max(0, Number(draft.durationMin) || 0) * 60,
      essential: !!draft.essential,
      days: draft.allDays ? [] : [...draft.days],
      onlyDate: draft.onlyDate,
      syncType,
      syncTargetId,
      syncTurn,
      workoutMode: draft.kind === 'workout' ? draft.workoutMode : '',
      workoutByDay: draft.kind === 'workout' && draft.workoutMode === 'fixed' ? { ...draft.workoutByDay } : {},
      preTasks: draft.preTasks.map((x) => ({ id: x.id || uid('p'), text: x.text, done: !!x.done })),
      subTasks: draft.subTasks.map((x) => ({ id: x.id || uid('s'), text: x.text, done: !!x.done }))
    };
    const isAcSync = syncType === 'autocuidado_step' || syncType === 'autocuidado_care' || syncType === 'autocuidado_turn';
    if (isAcSync) {
      payload.done = isAutocuidadoTargetDone(syncType, syncTargetId, syncTurn, todayISO());
    }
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
        done: false,
        ...payload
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
    addWaterMl((Number(el.dataset.delta) || 0) * 500, state.tracker);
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
      const goalBlocks = Math.max(1, Math.round((Number(state.tracker.waterGoalMl) || 3000) / 500));
      entry.water = (entry.water || 0) >= goalBlocks ? 0 : Math.min(goalBlocks, (entry.water || 0) + 3);
      entry.waterMl = entry.water * 500;
      if (date === todayISO()) {
        state.tracker.waterMl = entry.waterMl;
        state.tracker.waterBlocks = entry.water;
      }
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

export function handleRotinaChange(act, el, render) {
  if (act === 'ri-sync-change') {
    const draft = ensureRoutineItemDraft();
    if (!draft) return false;
    syncRoutineItemDraftInputs();
    draft.syncTargetId = el.value || '';
    render();
    return true;
  }
  return false;
}
