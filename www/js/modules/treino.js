import { logError } from '../services/logger.js';
import { state, saveState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  safeHref,
  todayISO,
  todayDayPT,
  fmtTimer,
  plural,
  fmtShortDate,
  isoDaysAgo,
  toast,
  toastUndo,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal, openActionSheet } from '../ui.js';
import { icon } from '../icons.js';
import { restTimer, startRest, adjustRest, stopRest } from '../services/timer.js';
import { startCustomSession } from '../services/session.js';
import {
  DEMO_KEYS,
  renderExerciseDemoBlock,
  renderExerciseThumb,
  getDemoMeta,
  upgradeExerciseGifInDom,
  hydrateVisibleExerciseGifs
} from '../services/exerciseDemos.js';
import { EXERCISE_POOL, getDefaultPoolEntryForName, searchExerciseMediaOnline } from '../services/exercisePool.js';
import { playSfx } from '../services/sound.js';
import { plain } from '../services/dietModel.js';
import { getTodayScheduledWorkout } from '../services/sessionBuilders.js';
import { haptic } from '../services/permissions.js';
import { renderBodyStreakWidget } from './dados.js';
import {
  PLAN_GROUP, PLAN_TEMPLATES, allSeries, applyPlan, commonRest, dropAutoLoad, entryLabel, exerciseLoadLabel, exerciseSeries,
  fmtKg, isTimed, logLoad, parseKg, parseReps, planSplits, recentRecords, removeLoad, renameLoads, repeatLastLoad, scheduledDays,
  weekProgress, weekVolume
} from '../services/models/evolucao.js';

const POOL_GROUPS = [
  'Todos', 'Peitoral', 'Costas', 'Ombro', 'Bíceps', 'Tríceps',
  'Quadríceps', 'Posterior', 'Panturrilha', 'Core', 'Alongamento'
];

/* Paletas luminosas alinhadas ao visual Calm da aba Mente */
const GROUP_PALETTES = [
  { id: 'emerald', label: 'Esmeralda', glow: '#3ee8c0', ring: '#2dd4bf', bg: 'rgba(62, 232, 192, 0.16)' },
  { id: 'violet', label: 'Violeta', glow: '#c084fc', ring: '#a855f7', bg: 'rgba(192, 132, 252, 0.16)' },
  { id: 'cyan', label: 'Ciano', glow: '#38bdf8', ring: '#60a5fa', bg: 'rgba(56, 189, 248, 0.16)' },
  { id: 'amber', label: 'Âmbar', glow: '#fbbf24', ring: '#f59e0b', bg: 'rgba(251, 191, 36, 0.15)' },
  { id: 'rose', label: 'Rosa', glow: '#fb7185', ring: '#f43f5e', bg: 'rgba(251, 113, 133, 0.15)' }
];

const DEFAULT_GROUP_META = {
  academia: { label: 'Academia', subtitle: 'Hipertrofia & força', ico: 'dumbbell', tone: 'emerald' },
  casa: { label: 'Sem Equipamento', subtitle: 'Peso corporal', ico: 'home', tone: 'violet' },
  praca: { label: 'Calistênicos', subtitle: 'Barras e paralelas', ico: 'trees', tone: 'cyan' },
  alongamento: { label: 'Alongamento', subtitle: 'Mobilidade & relaxamento', ico: 'activity', tone: 'amber' }
};

function getPaletteByTone(tone, idx = 0) {
  const exact = GROUP_PALETTES.find(p => p.id === tone);
  if (exact) return exact;
  return GROUP_PALETTES[idx % GROUP_PALETTES.length];
}

function getWorkoutGroups() {
  const locs = state.workout?.locations || {};
  const builtInOrder = ['academia', 'casa', 'praca', 'alongamento'];
  const orderedKeys = [...builtInOrder, ...Object.keys(locs).filter(k => !builtInOrder.includes(k))];
  const groups = [];

  orderedKeys.forEach((locKey, idx) => {
    const loc = locs[locKey];
    if (!loc) return;
    const def = DEFAULT_GROUP_META[locKey];
    const splits = Array.isArray(loc.splits) ? loc.splits : [];
    const totalExercises = splits.reduce((sum, s) => sum + (s.exercises?.length || 0), 0);
    groups.push({
      id: locKey,
      kind: 'location',
      label: loc.label || def?.label || locKey,
      subtitle: loc.subtitle || def?.subtitle || `${plural(splits.length, 'treino', 'treinos')}`,
      ico: loc.icon || def?.ico || 'dumbbell',
      palette: getPaletteByTone(loc.coverTone || def?.tone, idx),
      splitsCount: splits.length,
      totalExercises,
      isBuiltIn: builtInOrder.includes(locKey)
    });
  });

  return groups;
}

function getSplitPalette(split, idx = 0) {
  if (split?.coverTone) return getPaletteByTone(split.coverTone, idx);
  const n = String(split?.name || '').toLowerCase();
  if (/perna|quadr|glút|infer/.test(n)) return getPaletteByTone('amber', idx);
  if (/costa|bícep|puxar|pull/.test(n)) return getPaletteByTone('cyan', idx);
  if (/core|cardio|circuito/.test(n)) return getPaletteByTone('rose', idx);
  if (/ombro|braç|mobil/.test(n)) return getPaletteByTone('violet', idx);
  return GROUP_PALETTES[idx % GROUP_PALETTES.length];
}

function getSplitByLocAndId(locKey, splitId) {
  const splits = state.workout?.locations?.[locKey]?.splits || [];
  return splits.find(s => s.id === splitId) || null;
}

function getOpenWorkoutContext() {
  if (state.ui.workoutView === 'exercises') return { view: 'exercises', locKey: '', split: null };
  if (state.ui.workoutView === 'contents') return { view: 'contents', locKey: '', split: null };
  const openLoc = state.ui.openWorkoutLoc || '';
  const openSplitId = state.ui.openWorkoutSplitId || '';
  if (openLoc && openSplitId) {
    const split = getSplitByLocAndId(openLoc, openSplitId);
    if (split) return { view: 'split', locKey: openLoc, split };
  }
  const openGroup = state.ui.openWorkoutGroupId || '';
  if (openGroup && state.workout?.locations?.[openGroup]) {
    return { view: 'group', locKey: openGroup, split: null };
  }
  return { view: 'hub', locKey: '', split: null };
}

function resolvePoolItem(poolItem) {
  const override = state.workout?.poolMediaOverrides?.[poolItem.id];
  const custom = state.workout?.poolCustomMeta?.[poolItem.id];
  return {
    ...poolItem,
    ...(custom || {}),
    ...(override ? { mediaUrl: override } : {})
  };
}

function resolveNameEn(item) {
  if (item?.nameEn) return item.nameEn;
  const pool = getDefaultPoolEntryForName(item?.name, item?.fdbId);
  return pool?.nameEn || '';
}

function resolveAltNames(item) {
  const pool = getDefaultPoolEntryForName(item?.name, item?.fdbId);
  const en = item?.nameEn || pool?.nameEn || '';
  const aliases = (pool?.aliases || []).filter(
    a => a.toLowerCase() !== String(item?.name || '').toLowerCase() && a.toLowerCase() !== en.toLowerCase()
  );
  return [en, ...aliases.slice(0, 1)].filter(Boolean).join(' · ');
}

function inferMuscleGroup(name) {
  const n = String(name || '').toLowerCase();
  if (/supino|peito|crucifixo|cross|flexão|paralela|dip|chest|bench/.test(n)) return 'Peitoral';
  if (/puxada|pulley frente|remada|barra fixa|pull-up|chin-up|serrote|row|lat/.test(n)) return 'Costas';
  if (/ombro|desenvolv|elevação|face pull|pike|shoulder|raise/.test(n)) return 'Ombro';
  if (/rosca|bíceps|curl|bicep/.test(n)) return 'Bíceps';
  if (/tríceps|testa|francês|corda|tricep|pushdown/.test(n)) return 'Tríceps';
  if (/agach|leg press|extensora|afundo|avanço|búlgaro|pistol|squat|lunge/.test(n)) return 'Quadríceps';
  if (/flexora|stiff|glúteo|pélvica|ponte|posterior|hamstring|deadlift/.test(n)) return 'Posterior';
  if (/panturrilha|calf/.test(n)) return 'Panturrilha';
  if (/prancha|abdom|core|hanging|escalador|plank/.test(n)) return 'Core';
  return 'Geral';
}

function isExerciseDoneToday(exId) {
  const today = todayISO();
  return !!state.tracker?.workoutExDone?.[today]?.[exId];
}

function shortRepsLabel(reps) {
  const raw = String(reps || 'livre').trim();
  if (/falha|no reps/i.test(raw)) return 'falha';
  return raw;
}

function shortGroupLabel(group) {
  return String(group || '').replace(/\s*\([^)]*\)/g, '').trim();
}

function findSplitAndExercise(exId) {
  const ctx = getOpenWorkoutContext();
  if (ctx?.split) {
    const found = ctx.split.exercises.find(x => x.id === exId);
    if (found) return { locKey: ctx.locKey, split: ctx.split, ex: found };
  }
  const sched = getTodayScheduledWorkout();
  if (sched?.split) {
    const found = sched.split.exercises.find(x => x.id === exId);
    if (found) return { locKey: sched.loc, split: sched.split, ex: found };
  }
  for (const k of Object.keys(state.workout.locations || {})) {
    const splits = state.workout.locations?.[k]?.splits || [];
    for (const sp of splits) {
      const found = sp.exercises.find(x => x.id === exId);
      if (found) return { locKey: k, split: sp, ex: found };
    }
  }
  return { locKey: 'academia', split: null, ex: null };
}

/** Último treino guiado: quem sai no meio e toca em Treinar volta para onde parou. */
let lastFlow = { day: '', id: '', steps: [] };

function launchDirectSplit(locKey, split) {
  if (!split || !split.exercises.length) return toast('Este treino não tem exercícios ainda.', 'amber');
  const today = todayISO();
  const flow = lastFlow.day === today && lastFlow.id === split.id ? lastFlow.steps : [];
  const steps = split.exercises.map(ex => {
    const en = resolveNameEn(ex);
    return {
      id: ex.id,
      kind: 'exercise',
      badge: split.name,
      title: ex.name,
      rawName: ex.name,
      subtitle: [en, `${ex.sets}× ${shortRepsLabel(ex.reps)}`, ex.restSec ? `${ex.restSec}s` : ''].filter(Boolean).join(' · '),
      note: ex.note,
      load: ex.load,
      demoKey: ex.demoKey,
      mediaUrl: ex.mediaUrl,
      demoItem: ex,
      durationSec: 0
    };
  });
  const done = split.exercises.map(ex => isExerciseDoneToday(ex.id) || flow.some(s => s.id === ex.id && s.result === 'done'));
  const startIdx = done.indexOf(false);
  // Tudo feito e tocou de novo: é para refazer do começo.
  const resume = startIdx >= 0 && done.includes(true);
  if (resume) steps.forEach((s, i) => { if (done[i]) s.result = 'done'; });
  lastFlow = { day: today, id: split.id, steps };
  startCustomSession({ mode: 'workout', refId: split.id, title: split.name, steps, startIdx: resume ? startIdx : 0 });
  if (resume) toast('Continuando de onde parou.');
}

/* -------------------- MODAL: REBUSCAR OUTRO GIF FLUIDO ONLINE -------------------- */
export function openRefetchMediaModal(itemLabel, currentQuery, onSelectUrl) {
  openModal(
    `Trocar GIF — ${itemLabel}`,
    `
      <div class="col">
        <div class="row">
          <input class="input flex-1" id="rfm-q" value="${esc(currentQuery || itemLabel)}" placeholder="Ex: bench press, squat, lat pulldown">
          <button type="button" class="btn btn-sm btn-primary" id="rfm-go">Buscar</button>
        </div>
        <div id="rfm-list" class="grid-2 mt-2">
          <p class="tiny muted">Buscando GIFs fluidos...</p>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

  const runSearch = async () => {
    const q = document.getElementById('rfm-q')?.value.trim() || itemLabel;
    const listEl = document.getElementById('rfm-list');
    if (!listEl) return;
    listEl.innerHTML = `<p class="tiny muted">Buscando para "${esc(q)}"...</p>`;

    const candidates = await searchExerciseMediaOnline(q);
    if (!document.getElementById('rfm-list')) return;

    if (!candidates.length) {
      listEl.innerHTML = `<p class="tiny amber">Nenhum GIF encontrado para "${esc(q)}". Tente um termo em inglês (ex: "bench press", "squat", "lat pulldown").</p>`;
      return;
    }

    listEl.innerHTML = candidates.map((cand, idx) => `
      <div class="card col" style="gap:6px;padding:8px">
        <div class="demo-frame compact ${cand.isGif ? 'is-fluid-gif' : ''}" style="min-height:92px">
          <img src="${esc(cand.url)}" alt="${esc(cand.title)}" class="demo-img" style="max-height:110px" loading="lazy" onerror="this.style.opacity='0.2'">
        </div>
        <div class="tiny bold trunc-1" style="text-transform:capitalize">${esc(cand.title)}</div>
        <div class="between">
          <span class="tiny mono ${cand.isGif ? 'primary' : 'dim'}">${esc(cand.source)}</span>
          <button type="button" class="btn btn-xs btn-primary" data-pick-media="${idx}">Usar</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-pick-media]').forEach(btn => {
      btn.onclick = () => {
        const chosen = candidates[Number(btn.dataset.pickMedia)];
        if (!chosen) return;
        onSelectUrl(chosen.url);
        closeModal();
        toast('GIF atualizado!', 'emerald');
      };
    });
  };

  document.getElementById('rfm-go').onclick = runSearch;
  document.getElementById('rfm-q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch();
  });
  runSearch();
}

/* -------------------- AUTO-CRIAR EXERCÍCIO (BUSCA A DEMONSTRAÇÃO ONLINE) -------------------- */
async function autoCreateExerciseInSplit(name, split, locKey, render) {
  const cleanName = String(name || '').trim();
  if (!cleanName || !split) return;

  toast(`Montando "${cleanName}"...`, '');
  let mediaUrl = '';
  let nameEn = '';
  const group = inferMuscleGroup(cleanName);
  const note = 'Execute com controle na fase excêntrica e postura firme.';

  try {
    const mediaResults = await searchExerciseMediaOnline(cleanName);
    if (mediaResults.length) {
      mediaUrl = mediaResults[0].url;
      nameEn = mediaResults[0].title || '';
    }
  } catch (err) { logError('treino.js:290', err); }

  split.exercises.push({
    id: uid('ex'),
    name: cleanName,
    nameEn,
    group,
    sets: 3,
    reps: locKey === 'academia' ? 'No Reps (até falha)' : '10-15',
    restSec: locKey === 'academia' ? 0 : 75,
    note,
    load: '',
    demoKey: '',
    fdbId: '',
    mediaUrl,
    history: []
  });

  state.ui.poolSearch = '';
  saveState();
  render();
  toast(mediaUrl ? `"${cleanName}" criado com GIF fluido!` : `"${cleanName}" criado!`, 'emerald');
}

/* -------------------- RENDER: CARD DE EXERCÍCIO (COM DRAG & DROP NO MODO LÁPIS) -------------------- */
function renderVisualExerciseCard(ex, idx, total, editMode = false) {
  const done = isExerciseDoneToday(ex.id);
  const altLabel = resolveAltNames(ex);
  const shortGrp = shortGroupLabel(ex.group);
  const metaParts = [
    `<span class="primary bold">${ex.sets}× ${esc(shortRepsLabel(ex.reps))}</span>`,
    shortGrp ? `<span>${esc(shortGrp)}</span>` : '',
    ex.restSec ? `<span>${ex.restSec}s</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return `
    <article class="ex-visual-card ${done ? 'is-done' : ''} ${editMode ? 'is-editing' : ''}" data-ex-id="${esc(ex.id)}" ${editMode ? 'draggable="true"' : ''}>
      <button
        type="button"
        class="ex-thumb-btn"
        data-action="ex-demo"
        data-id="${esc(ex.id)}"
        aria-label="Ver demonstração ampliada de ${esc(ex.name)}"
      >
        ${renderExerciseThumb(ex)}
      </button>

      <div class="ex-visual-body">
        <div class="ex-visual-head">
          ${!editMode ? `
            <button
              type="button"
              class="chk ${done ? 'on' : ''}"
              data-action="ex-check-today"
              data-id="${esc(ex.id)}"
              aria-label="Marcar ${esc(ex.name)}"
              aria-pressed="${done}"
            >${done ? '✓' : ''}</button>
          ` : `<span class="tiny mono dim" style="padding:0 2px" title="Arraste para reordenar">⋮⋮</span>`}
          <button type="button" class="ex-title-btn" data-action="ex-demo" data-id="${esc(ex.id)}">
            <span class="ex-name-pt">${esc(ex.name)}</span>
            ${altLabel ? `<span class="ex-name-en">${esc(altLabel)}</span>` : ''}
          </button>
        </div>

        <div class="ex-visual-foot">
          <div class="ex-meta-line">${metaParts}</div>
          <div class="row" style="gap:3px;flex-shrink:0">
            ${editMode ? `
              <button type="button" class="btn btn-icon ex-more-btn" data-action="ex-move" data-id="${esc(ex.id)}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Subir">${icon('chevronUp', 13)}</button>
              <button type="button" class="btn btn-icon ex-more-btn" data-action="ex-move" data-id="${esc(ex.id)}" data-dir="1" ${idx === total - 1 ? 'disabled' : ''} aria-label="Descer">${icon('chevronDown', 13)}</button>
              <button type="button" class="btn btn-icon ex-more-btn" data-action="ex-edit" data-id="${esc(ex.id)}" aria-label="Editar">${icon('edit', 13)}</button>
              <button type="button" class="btn btn-icon ex-more-btn danger" data-action="ex-del" data-id="${esc(ex.id)}" aria-label="Apagar">${icon('trash', 13)}</button>
            ` : `
              <button
                type="button"
                class="btn btn-xs btn-ghost ex-load-pill"
                data-action="ex-log"
                data-id="${esc(ex.id)}"
                aria-label="Registrar carga de ${esc(ex.name)}"
              ><span data-load-of="${esc(ex.id)}">${esc(exerciseLoadLabel(state.workout, ex) || '+kg')}</span></button>
            `}
          </div>
        </div>
      </div>
    </article>
  `;
}

/* ==================== META DA SEMANA, EVOLUÇÃO E MODELOS ==================== */
function renderWeekGoal() {
  const { done, goal } = weekProgress(state.workout, state.tracker, todayISO());
  return `
    <button type="button" class="treino-goal" data-action="workout-goal" aria-label="${plural(done, 'treino', 'treinos')} na semana, meta de ${goal}. Mudar meta">
      <span class="treino-goal-dots" aria-hidden="true">${Array.from({ length: goal }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</span>
      <span class="tiny"><b class="mono">${done}/${goal}</b> na semana</span>
    </button>`;
}

function openGoalModal(render) {
  const { goal } = weekProgress(state.workout, state.tracker, todayISO());
  const auto = !Number(state.workout.weekGoal);
  const days = scheduledDays(state.workout);
  openModal('Meta da semana', `
    <div class="label">Treinos por semana</div>
    <div class="treino-opts">
      ${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" class="btn ${goal === n ? 'btn-primary' : 'btn-ghost'}" data-goal="${n}" aria-pressed="${goal === n}">${n}</button>`).join('')}
    </div>
    ${days ? `<button type="button" class="btn btn-sm ${auto ? 'btn-cyan' : 'btn-ghost'} mt-3" data-goal="0" aria-pressed="${auto}">Seguir a agenda (${days})</button>` : ''}
  `, '', { noAutoFocus: true });
  document.querySelectorAll('[data-goal]').forEach((btn) => {
    btn.onclick = () => {
      state.workout.weekGoal = Number(btn.dataset.goal);
      haptic('light');
      saveState();
      closeModal();
      render();
    };
  });
}

/** Linha simples de um exercício. Sem carga (peso do corpo), a linha é das repetições. */
function loadLine(entries, { w = 64, h = 24, big = false } = {}) {
  const list = entries.slice(big ? -30 : -12);
  if (list.length < 2) return '';
  const metric = list.some((e) => e.kg) ? 'kg' : 'reps';
  const vals = list.map((e) => e[metric]);
  const min = Math.min(...vals);
  const span = Math.max(...vals) - min;
  const pad = big ? 10 : 4;
  const pts = vals.map((v, i) => [pad + (i / (vals.length - 1)) * (w - pad * 2), span ? h - pad - ((v - min) / span) * (h - pad * 2) : h / 2].map((n) => Math.round(n * 10) / 10));
  const [lx, ly] = pts.at(-1);
  return `
    <svg class="treino-line ${big ? 'is-big' : ''}" viewBox="0 0 ${w} ${h}" ${big ? 'role="img" aria-label="Evolução da carga"' : 'aria-hidden="true"'}>
      <polyline points="${pts.map((p) => p.join(',')).join(' ')}" />
      <circle cx="${lx}" cy="${ly}" r="${big ? 4 : 2.5}" />
      ${big ? pts.map(([x, y], i) => `<circle class="hit" cx="${x}" cy="${y}" r="10"><title>${fmtShortDate(list[i].date)}: ${esc(entryLabel(list[i]))}</title></circle>`).join('') : ''}
    </svg>`;
}

const evoRow = (s) => `
  <button type="button" class="diet-pick-row" data-action="workout-evo-open" data-name="${esc(s.name)}">
    <span class="flex-1" style="min-width:0">
      <span class="small bold trunc-1" style="display:block">${esc(s.name)}</span>
      <span class="tiny muted">Última ${esc(entryLabel(s.last))}</span>
      <span class="tiny muted" style="display:block">Melhor ${esc(entryLabel(s.best))}</span>
    </span>
    ${loadLine(s.entries)}
  </button>`;

/** O Treino é redesenhado por inteiro: sem lembrar, a Evolução fechava sozinha a cada toque. */
let evoOpen = false;

function renderEvolution() {
  const all = allSeries(state.workout);
  if (!all.length) {
    return `
      <details class="vida-details mt-3" id="treino-evo" ${evoOpen ? 'open' : ''}>
        <summary><span class="label mb-0">Evolução</span><span class="tiny muted">sem cargas ainda</span></summary>
        <p class="small muted">Toque em +kg em um exercício para começar.</p>
      </details>`;
  }
  const { now, prev } = weekVolume(state.workout, todayISO());
  const records = recentRecords(state.workout, isoDaysAgo(30));
  const vol = (v) => (v.kg ? fmtKg(v.kg) : v.sets ? plural(v.sets, 'série', 'séries') : 'Nada ainda');
  const box = (label, v) => `
    <div class="card col" style="gap:2px;padding:10px 12px">
      <span class="tiny muted">${label}</span>
      <strong class="mono small">${vol(v)}</strong>
      ${v.kg ? `<span class="tiny muted">${plural(v.sets, 'série', 'séries')}</span>` : ''}
    </div>`;
  return `
    <details class="vida-details mt-3" id="treino-evo" ${evoOpen ? 'open' : ''}>
      <summary><span class="label mb-0">Evolução</span><span class="tiny muted">${records.length ? `${plural(records.length, 'recorde', 'recordes')} em 30 dias` : plural(all.length, 'exercício', 'exercícios')}</span></summary>
      <div class="hub-grid mb-3">${box('Esta semana', now)}${box('Semana passada', prev)}</div>
      ${records.length ? `
        <div class="label">Recordes</div>
        <div class="col mb-3" style="gap:2px">
          ${records.slice(0, 3).map((r) => `
            <button type="button" class="treino-rec" data-action="workout-evo-open" data-name="${esc(r.name)}">
              <span class="primary" aria-hidden="true">${icon('star', 13)}</span>
              <span class="small flex-1 trunc-1">${esc(r.name)}</span>
              <span class="tiny mono">${esc(entryLabel(r.best))}</span>
            </button>`).join('')}
        </div>` : ''}
      <div class="label">Por exercício</div>
      <div class="list-stack">${all.slice(0, 5).map(evoRow).join('')}</div>
      ${all.length > 5 ? `<button type="button" class="btn btn-sm btn-ghost mt-2" style="width:100%" data-action="workout-evo-all">Ver todos (${all.length})</button>` : ''}
    </details>`;
}

function openEvolutionModal(name, render) {
  const s = exerciseSeries(state.workout, name);
  if (!s.entries.length) return closeModal();
  openModal(s.name, `
    <div class="hub-grid mb-2">
      <div class="card col" style="gap:2px;padding:10px 12px"><span class="tiny muted">Melhor</span><strong class="mono small">${esc(entryLabel(s.best))}</strong><span class="tiny muted">${fmtShortDate(s.best.date)}</span></div>
      <div class="card col" style="gap:2px;padding:10px 12px"><span class="tiny muted">Última</span><strong class="mono small">${esc(entryLabel(s.last))}</strong><span class="tiny muted">${fmtShortDate(s.last.date)}</span></div>
    </div>
    ${loadLine(s.entries, { w: 320, h: 96, big: true })}
    <div class="col mt-2" style="gap:0">
      ${s.entries.slice(-8).reverse().map((e) => `
        <div class="between treino-evo-row">
          <span class="tiny muted">${fmtShortDate(e.date)}</span>
          <span class="small mono flex-1">${esc(entryLabel(e))}${e.sets > 1 ? ` · ${e.sets} séries` : ''}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-evo-del="${esc(e.date)}" aria-label="Apagar registro de ${fmtShortDate(e.date)}">Apagar</button>
        </div>`).join('')}
    </div>
  `, '<button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>', { noAutoFocus: true });
  document.querySelectorAll('[data-evo-del]').forEach((btn) => {
    btn.onclick = () => {
      const undo = removeLoad(state.workout, s.name, btn.dataset.evoDel);
      haptic('warning');
      saveState();
      render();
      closeModal();
      toastUndo('Registro apagado', () => { undo(); saveState(); render(); });
    };
  });
}

const planDays = (tpl) => tpl.days.join(', ');

function openPlansModal() {
  const current = state.workout.locations?.[PLAN_GROUP]?.label;
  openModal('Modelos de plano', `
    <div class="list-stack">
      ${PLAN_TEMPLATES.map((t) => `
        <button type="button" class="diet-pick-row" data-action="workout-plan-preview" data-id="${t.id}">
          <span class="flex-1" style="min-width:0">
            <span class="small bold" style="display:block">${esc(t.name)}</span>
            <span class="tiny muted">${t.days.length}x por semana · ${esc(t.hint)}</span>
          </span>
          ${current === t.name ? '<span class="badge badge-cyan">Em uso</span>' : `<span class="dim">${icon('chevronRight', 14)}</span>`}
        </button>`).join('')}
    </div>
  `, '<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>', { noAutoFocus: true });
}

function openPlanPreview(tpl) {
  const splits = planSplits(tpl, EXERCISE_POOL.map(resolvePoolItem), uid);
  const current = state.workout.locations?.[PLAN_GROUP];
  openModal(tpl.name, `
    <div class="small mb-2">${planDays(tpl)}</div>
    <div class="col" style="gap:8px">
      ${splits.map((sp, i) => `
        <div class="card col" style="gap:4px;padding:10px 12px">
          <div class="between"><strong class="small">${esc(sp.name)}</strong><span class="tiny mono muted">${tpl.days[i] || ''}</span></div>
          <span class="tiny muted">${sp.exercises.map((e) => esc(e.name)).join(', ')}</span>
        </div>`).join('')}
    </div>
    <p class="tiny muted mt-3 mb-0">${current ? `Substitui o plano "${esc(current.label)}" e` : 'Substitui'} os dias da agenda. Seus outros treinos continuam guardados.</p>
  `, `
    <button type="button" class="btn btn-ghost" data-action="workout-plans">Voltar</button>
    <button type="button" class="btn btn-primary" data-action="workout-plan-apply" data-id="${tpl.id}">Usar este plano</button>
  `, { noAutoFocus: true, preserveScroll: false });
}

/** Tempo de descanso de todos os exercícios do treino aberto. Cada exercício ainda pode ter o seu. */
function openRestModal(split, render) {
  const cur = commonRest(split.exercises);
  const opts = [[0, 'Livre'], [30, '30 s'], [45, '45 s'], [60, '1 min'], [90, '1:30'], [120, '2 min'], [180, '3 min'], [240, '4 min']];
  openModal('Descanso entre séries', `
    <div class="treino-opts">
      ${opts.map(([s, l]) => `<button type="button" class="btn ${cur === s ? 'btn-primary' : 'btn-ghost'}" data-rest="${s}" aria-pressed="${cur === s}">${l}</button>`).join('')}
    </div>
    <p class="tiny muted mt-3 mb-0">Vale para todos os exercícios deste treino.</p>
  `, '', { noAutoFocus: true });
  document.querySelectorAll('[data-rest]').forEach((btn) => {
    btn.onclick = () => {
      const before = split.exercises.map((e) => [e, e.restSec]);
      split.exercises.forEach((e) => { e.restSec = Number(btn.dataset.rest); });
      haptic('light');
      saveState();
      closeModal();
      render();
      toastUndo(`Descanso: ${btn.textContent}`, () => { before.forEach(([e, r]) => { e.restSec = r; }); saveState(); render(); });
    };
  });
}

/* ==================== NÍVEL 1: HUB DE TREINO (GRUPOS 2x2 + EXERCÍCIOS + CONTEÚDOS + LÁPIS) ==================== */
function renderWorkoutHub() {
  const today = todayISO();
  const workoutDone = state.tracker.workoutDoneDate === today;
  const sched = getTodayScheduledWorkout();
  const groups = getWorkoutGroups();
  const todayPal = !sched.isOff && sched.split ? getSplitPalette(sched.split, 0) : GROUP_PALETTES[3];
  const editMode = !!state.ui.workoutEditMode;

  return `
    <section class="panel panel-hero page-mind-calm page-workout-calm fit-panel">
      <div class="between mb-2">
        <div class="sec-title">Treino</div>
        <div class="row" style="gap:6px">
          ${editMode ? `<button type="button" class="btn btn-xs btn-primary" data-action="workout-group-add">+ Grupo</button>` : renderWeekGoal()}
          <button
            type="button"
            class="btn btn-icon edit-pencil-btn ${editMode ? 'active' : ''}"
            data-action="workout-toggle-edit"
            aria-pressed="${editMode}"
            aria-label="Modo edição"
            title="Editar"
          >${icon('edit', 15)}</button>
        </div>
      </div>

      ${!editMode ? `
        <div
          class="workout-calm-today mb-2"
          style="--orb-glow:${todayPal.glow};--orb-ring:${todayPal.ring};--orb-bg:${todayPal.bg}"
        >
          <div class="workout-calm-today-left">
            <span class="workout-calm-pill">${esc(sched.day)} · ${sched.isOff ? 'DESCANSO' : (workoutDone ? 'FEITO ✓' : 'HOJE')}</span>
            <strong class="workout-calm-today-title trunc-1">${!sched.isOff && sched.split ? esc(sched.split.name.split('—')[0].trim()) : 'Descanso'}</strong>
          </div>
          ${!sched.isOff && sched.split ? `
            <button type="button" class="calm-orb-cta" style="margin:0;padding:7px 14px" data-action="workout-start-today">${icon('play', 11)} Treinar</button>
          ` : `
            <button type="button" class="calm-orb-cta" style="margin:0;padding:7px 14px" data-action="workout-open-group" data-group="alongamento">${icon('activity', 11)} Alongar</button>
          `}
        </div>
      ` : ''}

      <!-- Grade 2×2 estilo Calm: Todos os Grupos de Treinos (incluindo Alongamento) -->
      <div class="workout-group-grid ${groups.length > 4 ? `cols-3 rest-${groups.length % 3}` : ''}" role="region" aria-label="Grupos de treinos">
        ${groups.map(grp => {
          const isTodayGroup = !sched.isOff && sched.loc === grp.id;
          const countLbl = plural(grp.splitsCount, 'treino', 'treinos');

          return `
            <div class="calm-orb-wrap">
              <button
                type="button"
                class="workout-group-card ${isTodayGroup ? 'is-today-orb' : ''}"
                style="--orb-glow:${grp.palette.glow};--orb-ring:${grp.palette.ring};--orb-bg:${grp.palette.bg}"
                data-action="workout-open-group"
                data-group="${esc(grp.id)}"
              >
                ${isTodayGroup ? `<span class="workout-orb-today-tag">HOJE</span>` : ''}
                <div class="workout-group-orb" aria-hidden="true">
                  <span class="calm-orb-ring outer"></span>
                  <span class="calm-orb-ring inner"></span>
                  <span class="workout-group-core" style="color:${grp.palette.ring}">${icon(grp.ico, 22)}</span>
                </div>
                <div class="workout-group-name">${esc(grp.label)}</div>
                <div class="workout-group-count">${esc(countLbl)}</div>
              </button>
              ${editMode ? `
                <div class="calm-orb-tools">
                  <button type="button" class="btn btn-icon" data-action="workout-group-edit" data-group="${esc(grp.id)}" aria-label="Editar grupo">${icon('edit', 13)}</button>
                  ${!grp.isBuiltIn ? `<button type="button" class="btn btn-icon danger" data-action="workout-group-del" data-group="${esc(grp.id)}" aria-label="Apagar grupo">${icon('trash', 13)}</button>` : ''}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>

      <div class="hub-grid is-dock mt-2">
        ${[['workout-open-exercises', 'dumbbell', 'Exercícios', 'emerald'], ['workout-open-schedule', 'calendar', 'Semana', 'sky'],
          ['workout-plans', 'layers', 'Modelos', 'violet'], ['workout-open-contents', 'link', 'Links', 'slate']].map(([act, ico, label, tone]) => `
          <button type="button" class="hub-tile" data-tone="${tone}" data-action="${act}">
            <span class="hub-tile-ico">${icon(ico, 16)}</span>
            <span class="hub-tile-title">${label}</span>
          </button>`).join('')}
      </div>
      ${renderEvolution()}
    </section>
    ${renderBodyStreakWidget('workout')}
  `;
}

/* ==================== NÍVEL 2: DENTRO DE UM GRUPO -> SEUS TREINOS ==================== */
function renderGroupDetailView(locKey) {
  const loc = state.workout?.locations?.[locKey];
  if (!loc) return renderWorkoutHub();

  const def = DEFAULT_GROUP_META[locKey];
  const groupLabel = loc.label || def?.label || locKey;
  const splits = Array.isArray(loc.splits) ? loc.splits : [];
  const sched = getTodayScheduledWorkout();
  const editMode = !!state.ui.workoutEditMode;

  return `
    <section class="panel panel-hero page-mind-calm page-workout-calm">
      <div class="between mb-3" style="gap:8px">
        <div class="row flex-1" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="workout-close-group" aria-label="Voltar para grupos">${icon('chevronLeft', 18)}</button>
          <div class="sec-title trunc-1">${esc(groupLabel)}</div>
        </div>
        <div class="row" style="gap:5px;flex-shrink:0">
          ${editMode ? `<button type="button" class="btn btn-xs btn-primary" data-action="split-add" data-loc="${esc(locKey)}">+ Treino</button>` : ''}
          <button
            type="button"
            class="btn btn-icon edit-pencil-btn ${editMode ? 'active' : ''}"
            data-action="workout-toggle-edit"
            aria-pressed="${editMode}"
            aria-label="Modo edição"
            title="Editar"
          >${icon('edit', 15)}</button>
        </div>
      </div>

      <div class="workout-split-list">
        ${splits.map((split, idx) => {
          const pal = getSplitPalette(split, idx);
          const isToday = !sched.isOff && sched.loc === locKey && sched.split?.id === split.id;
          const parts = String(split.name || '').split('—');
          const shortTitle = parts[0].trim();
          const focusTitle = parts[1]
            ? parts[1].trim()
            : Array.from(new Set((split.exercises || []).map(e => shortGroupLabel(e.group)).filter(Boolean))).slice(0, 3).join(', ');
          const totalEx = (split.exercises || []).length;
          const doneToday = (split.exercises || []).filter(ex => isExerciseDoneToday(ex.id)).length;
          const totalSets = (split.exercises || []).reduce((s, e) => s + (Number(e.sets) || 0), 0);

          return `
            <div
              class="workout-split-orb-card ${isToday ? 'is-today' : ''}"
              style="--orb-glow:${pal.glow};--orb-ring:${pal.ring};--orb-bg:${pal.bg}"
            >
              <button
                type="button"
                class="workout-split-hit"
                data-action="workout-open-card"
                data-loc="${esc(locKey)}"
                data-sid="${esc(split.id)}"
              >
                <div class="workout-split-orb-mini" aria-hidden="true">
                  <span class="workout-split-orb-ring"></span>
                  <span class="workout-split-orb-core" style="color:${pal.ring}">${icon(loc.icon || def?.ico || 'dumbbell', 18)}</span>
                </div>
                <div class="workout-split-info">
                  <div class="row" style="gap:6px;min-width:0">
                    <strong class="workout-split-title trunc-1">${esc(shortTitle)}</strong>
                    ${isToday ? `<span class="badge badge-cyan">HOJE</span>` : ''}
                  </div>
                  <div class="tiny muted trunc-1">${esc(focusTitle || 'Treino')}</div>
                  <div class="tiny mono dim" style="margin-top:2px">
                    ${plural(totalEx, 'exercício', 'exercícios')} · ${totalSets} séries${doneToday > 0 ? ` · <span class="primary">${doneToday}/${totalEx}</span>` : ''}
                  </div>
                </div>
              </button>
              <div class="workout-split-actions">
                ${!editMode ? `
                  <button
                    type="button"
                    class="btn btn-icon workout-split-play"
                    data-action="workout-start-split"
                    data-loc="${esc(locKey)}"
                    data-sid="${esc(split.id)}"
                    aria-label="Começar ${esc(shortTitle)}"
                    title="Começar treino"
                  >${icon('play', 14)}</button>
                ` : `
                  <button
                    type="button"
                    class="btn btn-icon"
                    data-action="split-menu"
                    data-loc="${esc(locKey)}"
                    data-id="${esc(split.id)}"
                    aria-label="Opções do treino"
                  >${icon('moreVert', 15)}</button>
                `}
              </div>
            </div>
          `;
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum treino neste grupo</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="split-add" data-loc="${esc(locKey)}">+ Treino</button>
          </div>
        `}
      </div>
    </section>
  `;
}

/* ==================== NÍVEL 3: DENTRO DE UM TREINO -> EXERCÍCIOS + MODO LÁPIS + DRAG & DROP ==================== */
function renderSplitDetailView(locKey, split) {
  const today = todayISO();
  const workoutDone = state.tracker.workoutDoneDate === today;
  const restActive = restTimer.sec > 0 || !!restTimer.id;
  const exercises = split.exercises || [];
  const exDoneCount = exercises.filter(ex => isExerciseDoneToday(ex.id)).length;
  const pal = getSplitPalette(split, 0);
  const editMode = !!state.ui.workoutEditMode;
  const rest = commonRest(exercises);
  const [title, focus] = String(split.name || '').split(/\s*(?:—|·)\s*/);
  const quickRests = [60, 90, 120].includes(rest) || !rest ? [60, 90, 120] : [rest, ...[60, 90, 120].filter((s) => s !== rest).slice(0, 2)].sort((a, b) => a - b);

  return `
    <section class="panel panel-hero page-mind-calm page-workout-panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row flex-1" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="workout-close-card" aria-label="Voltar para o grupo">${icon('chevronLeft', 18)}</button>
          <div class="treino-title">
            <div class="sec-title trunc-1">${esc(title)}</div>
            ${focus ? `<div class="tiny muted trunc-1">${esc(focus)}</div>` : ''}
          </div>
          <span class="${exercises.length > 0 && exDoneCount >= exercises.length ? 'done-pill' : 'badge'}" id="workout-done-count">${exercises.length > 0 && exDoneCount >= exercises.length ? 'Concluído ✓' : `${exDoneCount}/${exercises.length}`}</span>
        </div>
        <div class="row" style="gap:5px;flex-shrink:0">
          ${editMode ? `
            <button type="button" class="btn btn-xs btn-primary" data-action="open-ex-library">+ Exercício</button>
            <button type="button" class="btn btn-icon" data-action="split-menu" data-loc="${esc(locKey)}" data-id="${esc(split.id)}" aria-label="Opções do treino">${icon('moreVert', 16)}</button>
          ` : `
            <button type="button" class="btn btn-xs btn-primary" data-action="workout-start-open">${icon('play', 11)} Treinar</button>
          `}
          <button
            type="button"
            class="btn btn-icon edit-pencil-btn ${editMode ? 'active' : ''}"
            data-action="workout-toggle-edit"
            aria-pressed="${editMode}"
            aria-label="Modo edição"
            title="Editar"
          >${icon('edit', 15)}</button>
        </div>
      </div>

      ${!editMode ? `
        <div class="workout-rest-unified mb-3 ${restActive ? 'active' : ''}" style="border-color:color-mix(in srgb, ${pal.ring} 28%, var(--border-subtle))">
          <button type="button" class="treino-rest-cfg" data-action="workout-rest-cfg" aria-label="Mudar descanso entre séries">
            <span class="tiny mono dim">DESCANSO</span>
            <strong class="workout-rest-clock ${restActive ? 'primary' : ''}" id="rest-val">${restActive || rest ? fmtTimer(restActive ? restTimer.sec : rest) : 'livre'}</strong>
          </button>
          <div class="row" style="gap:4px">
            ${restActive ? `
              <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="-15">−15s</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="15">+15s</button>
              <button type="button" class="btn btn-xs btn-rose" data-action="rest-stop">Parar</button>
            ` : `
              ${quickRests.map((s) => `<button type="button" class="btn btn-xs ${s === rest ? 'btn-cyan' : 'btn-ghost'}" data-action="rest-start" data-sec="${s}">${s >= 120 && s % 60 === 0 ? `${s / 60}m` : `${s}s`}</button>`).join('')}
              <button type="button" class="btn btn-xs ${workoutDone ? 'btn-cyan' : 'btn-ghost'}" data-action="workout-toggle-today">${workoutDone ? '✓' : 'Concluir'}</button>
            `}
          </div>
        </div>
      ` : ''}

      <div class="ex-visual-list" id="ex-visual-list" data-loc="${esc(locKey)}" data-sid="${esc(split.id)}" data-edit="${editMode ? '1' : '0'}">
        ${exercises.map((ex, idx) => renderVisualExerciseCard(ex, idx, exercises.length, editMode)).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Treino vazio</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="open-ex-library">+ Exercício</button>
          </div>
        `}
      </div>
    </section>
  `;
}

/* ==================== TELA UNIFICADA: EXERCÍCIOS (VISUALIZAÇÃO & EDIÇÃO — TUDO FUNDIDO) ==================== */
function renderUnifiedExercisesItemsHtml() {
  const q = plain(state.ui.exBrowseSearch).trim();
  const grp = state.ui.exBrowseGroup || 'Todos';
  const items = EXERCISE_POOL.map(resolvePoolItem).filter(item => {
    if (grp !== 'Todos' && item.group !== grp) return false;
    if (!q) return true;
    const hay = plain(`${item.name} ${item.nameEn || ''} ${(item.aliases || []).join(' ')} ${item.group}`);
    return hay.includes(q);
  });

  if (!items.length) {
    return `<div class="empty-state-box"><div class="empty-state-title">Nenhum exercício encontrado</div></div>`;
  }

  return items.map(item => `
    <article class="ex-visual-card">
      <button type="button" class="ex-thumb-btn" data-action="pool-demo" data-pid="${esc(item.id)}" aria-label="Ver ${esc(item.name)}">
        ${renderExerciseThumb(item)}
      </button>
      <div class="ex-visual-body">
        <div class="ex-visual-head">
          <button type="button" class="ex-title-btn" data-action="pool-demo" data-pid="${esc(item.id)}">
            <span class="ex-name-pt">${esc(item.name)}</span>
            ${item.nameEn ? `<span class="ex-name-en">${esc(item.nameEn)}</span>` : ''}
          </button>
        </div>
        <div class="ex-visual-foot">
          <div class="ex-meta-line"><span class="primary">${esc(item.group || 'Geral')}</span></div>
          <button type="button" class="btn btn-icon ex-more-btn" data-action="pool-edit-meta" data-pid="${esc(item.id)}" aria-label="Editar exercício">${icon('edit', 13)}</button>
        </div>
      </div>
    </article>
  `).join('');
}

function renderUnifiedExercisesScreen() {
  const grp = state.ui.exBrowseGroup || 'Todos';
  const q = state.ui.exBrowseSearch || '';

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="workout-view-hub" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Exercícios</div>
        </div>
        <span class="tiny mono muted">${EXERCISE_POOL.length}</span>
      </div>

      <input class="input mb-2" id="ex-browse-search" data-action="ex-browse-search" value="${esc(q)}" placeholder="Buscar exercício ou alongamento...">

      <div class="notes-tags-strip mb-3">
        ${POOL_GROUPS.map(g => `
          <button type="button" class="notes-tag-pill ${grp === g ? 'active' : ''}" data-action="ex-browse-group" data-group="${esc(g)}">${esc(g)}</button>
        `).join('')}
      </div>

      <div class="ex-visual-list" id="ex-browse-list">
        ${renderUnifiedExercisesItemsHtml()}
      </div>
    </section>
  `;
}

/* ==================== TELA DE CONTEÚDOS / REFERÊNCIAS (TREINO) ==================== */
function renderWorkoutContentsScreen() {
  const links = state.workout?.contentLinks || [];
  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="workout-view-hub" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Conteúdos</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="workout-link-add">+ Conteúdo</button>
      </div>

      <div class="col" style="gap:8px">
        ${links.map(item => `
          <div class="card between" style="padding:10px 12px;gap:10px">
            <div class="col flex-1" style="gap:2px;min-width:0">
              <strong class="small trunc-1">${esc(item.title)}</strong>
              ${item.tag ? `<span class="tiny dim">${esc(item.tag)}</span>` : ''}
            </div>
            <div class="row" style="gap:4px;flex-shrink:0">
              ${safeHref(item.url) ? `<a class="btn btn-xs btn-cyan" href="${esc(safeHref(item.url))}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>` : ''}
              <button type="button" class="btn btn-icon" data-action="workout-link-edit" data-id="${esc(item.id)}" aria-label="Editar">${icon('edit', 13)}</button>
              <button type="button" class="btn btn-icon danger" data-action="workout-link-del" data-id="${esc(item.id)}" aria-label="Apagar">${icon('trash', 13)}</button>
            </div>
          </div>
        `).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum conteúdo salvo</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="workout-link-add">+ Adicionar referência</button>
          </div>
        `}
      </div>
    </section>
  `;
}

function openWorkoutLinkModal(item, render) {
  openModal(
    item ? 'Editar Conteúdo' : 'Novo Conteúdo',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="wlk-t" value="${esc(item?.title || '')}" placeholder="Ex: Guia de execução, Vídeo de mobilidade..."></div>
      <div class="field"><label class="label">Link (URL)</label><input class="input" id="wlk-u" value="${esc(item?.url || '')}" placeholder="https://..."></div>
      <div class="field mb-0"><label class="label">Categoria (opcional)</label><input class="input" id="wlk-g" value="${esc(item?.tag || '')}" placeholder="Ex: Técnica, Mobilidade, Artigo"></div>
    `,
    `<button type="button" class="btn btn-primary" id="wlk-save">Salvar</button>`
  );
  document.getElementById('wlk-save').onclick = () => {
    const title = document.getElementById('wlk-t').value.trim();
    const url = document.getElementById('wlk-u').value.trim();
    if (!title) return toast('Informe o título.', 'amber');
    const data = { title, url, tag: document.getElementById('wlk-g').value.trim() };
    state.workout.contentLinks = state.workout.contentLinks || [];
    if (item) Object.assign(item, data);
    else state.workout.contentLinks.unshift({ id: uid('wlk'), ...data });
    saveState();
    closeModal();
    render();
    toast('Conteúdo salvo!', 'emerald');
  };
}

function openPoolMetaEditModal(pid, render) {
  const raw = EXERCISE_POOL.find(p => p.id === pid);
  if (!raw) return;
  const item = resolvePoolItem(raw);
  openModal(
    'Editar Exercício',
    `
      <div class="field"><label class="label">Nome</label><input class="input" id="pm-n" value="${esc(item.name || '')}"></div>
      <div class="field"><label class="label">Grupo</label>
        <select class="select" id="pm-g">
          ${POOL_GROUPS.filter(g => g !== 'Todos').map(g => `<option ${item.group === g ? 'selected' : ''}>${g}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label class="label">Observações</label><textarea class="textarea" id="pm-no">${esc(item.note || '')}</textarea></div>
      <button type="button" class="btn btn-xs btn-cyan" id="pm-gif">${icon('refresh', 12)} Trocar GIF</button>
    `,
    `<button type="button" class="btn btn-primary" id="pm-save">Salvar</button>`
  );
  document.getElementById('pm-gif').onclick = () => {
    openRefetchMediaModal(item.name, item.nameEn || item.name, (url) => {
      state.workout.poolMediaOverrides = state.workout.poolMediaOverrides || {};
      state.workout.poolMediaOverrides[pid] = url;
      saveState();
      render();
    });
  };
  document.getElementById('pm-save').onclick = () => {
    const name = document.getElementById('pm-n').value.trim() || raw.name;
    const group = document.getElementById('pm-g').value || raw.group;
    const note = document.getElementById('pm-no').value.trim();
    state.workout.poolCustomMeta = state.workout.poolCustomMeta || {};
    state.workout.poolCustomMeta[pid] = { name, group, note };
    saveState();
    closeModal();
    render();
    toast('Exercício atualizado!', 'emerald');
  };
}

/* ==================== DRAG & DROP DE EXERCÍCIOS (MODO LÁPIS) ==================== */
export function hydrateTreinoView(mainEl, render) {
  const evo = document.getElementById('treino-evo');
  if (evo) evo.ontoggle = () => { evoOpen = evo.open; };
  const list = mainEl?.querySelector?.('#ex-visual-list[data-edit="1"]');
  if (!list || list.dataset.dndReady) return;
  list.dataset.dndReady = '1';

  const locKey = list.dataset.loc;
  const sid = list.dataset.sid;
  const reorder = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    const split = getSplitByLocAndId(locKey, sid);
    if (!split) return;
    const i = split.exercises.findIndex(x => x.id === fromId);
    const j = split.exercises.findIndex(x => x.id === toId);
    if (i < 0 || j < 0) return;
    const [moved] = split.exercises.splice(i, 1);
    split.exercises.splice(j, 0, moved);
    saveState();
    haptic('light');
    playSfx('swipe');
    render();
  };

  let dragId = null;
  list.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.ex-visual-card[data-ex-id]');
    if (!card) return;
    dragId = card.dataset.exId;
    card.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    }
  });
  list.addEventListener('dragover', (e) => {
    const card = e.target.closest('.ex-visual-card[data-ex-id]');
    if (!card || !dragId || card.dataset.exId === dragId) return;
    e.preventDefault();
    list.querySelectorAll('.ex-visual-card.drag-over').forEach(el => el.classList.remove('drag-over'));
    card.classList.add('drag-over');
  });
  list.addEventListener('drop', (e) => {
    const card = e.target.closest('.ex-visual-card[data-ex-id]');
    if (!card || !dragId) return;
    e.preventDefault();
    const targetId = card.dataset.exId;
    list.querySelectorAll('.dragging, .drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
    reorder(dragId, targetId);
    dragId = null;
  });
  list.addEventListener('dragend', () => {
    dragId = null;
    list.querySelectorAll('.dragging, .drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
  });

  // Mobile touch drag & drop (toque longo 280ms)
  let holdTimer = null;
  let touchDragId = null;
  let touchHoverId = null;
  let startX = 0;
  let startY = 0;
  const clearTouch = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    touchDragId = null;
    touchHoverId = null;
    list.querySelectorAll('.dragging, .drag-over').forEach(el => el.classList.remove('dragging', 'drag-over'));
  };
  list.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const card = e.target.closest('.ex-visual-card[data-ex-id]');
    if (!card) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    const id = card.dataset.exId;
    holdTimer = setTimeout(() => {
      touchDragId = id;
      card.classList.add('dragging');
      haptic('medium');
      playSfx('tap_primary');
    }, 280);
  }, { passive: true });
  list.addEventListener('touchmove', (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    if (!touchDragId) {
      if (holdTimer && (Math.abs(t.clientX - startX) > 8 || Math.abs(t.clientY - startY) > 8)) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      return;
    }
    const over = document.elementFromPoint(t.clientX, t.clientY)?.closest?.('.ex-visual-card[data-ex-id]');
    list.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    if (over && over.dataset.exId !== touchDragId) {
      touchHoverId = over.dataset.exId;
      over.classList.add('drag-over');
    } else {
      touchHoverId = null;
    }
  }, { passive: true });
  list.addEventListener('touchend', () => {
    if (touchDragId && touchHoverId && touchDragId !== touchHoverId) {
      reorder(touchDragId, touchHoverId);
    }
    clearTouch();
  }, { passive: true });
  list.addEventListener('touchcancel', clearTouch, { passive: true });
}

/** Troca o plano pelo modelo e devolve o desfazer (null se o modelo não existe). */
export function useWorkoutPlan(id) {
  const tpl = PLAN_TEMPLATES.find((t) => t.id === id);
  return tpl ? applyPlan(state.workout, tpl, EXERCISE_POOL.map(resolvePoolItem), uid) : null;
}

export function renderTreino() {
  const ctx = getOpenWorkoutContext();
  if (ctx.view === 'exercises') return renderUnifiedExercisesScreen();
  if (ctx.view === 'contents') return renderWorkoutContentsScreen();
  if (ctx.view === 'split' && ctx.split) return renderSplitDetailView(ctx.locKey, ctx.split);
  if (ctx.view === 'group' && ctx.locKey) return renderGroupDetailView(ctx.locKey);
  return renderWorkoutHub();
}

/* -------------------- MODAL: AGENDA SEMANAL DE TREINOS -------------------- */
function openWorkoutScheduleModal(render) {
  const locs = state.workout?.locations || {};
  const todayDay = todayDayPT();
  const buildOpts = (curVal) => {
    const out = [`<option value="off" ${curVal === 'off' ? 'selected' : ''}>Descanso (Off)</option>`];
    Object.entries(locs).forEach(([locKey, loc]) => {
      const lbl = loc.label || DEFAULT_GROUP_META[locKey]?.label || locKey;
      (loc.splits || []).forEach(sp => {
        const val = `${locKey}::${sp.id}`;
        out.push(`<option value="${esc(val)}" ${curVal === val ? 'selected' : ''}>${esc(lbl)} · ${esc(sp.name)}</option>`);
      });
    });
    return out.join('');
  };

  openModal(
    'Agenda Semanal de Treinos',
    `
      <div class="col" style="gap:8px">
        ${DAYS_PT.map(day => {
          const entry = state.workout?.weekSchedule?.[day] || { loc: 'off', splitId: '' };
          const curVal = (!entry.loc || entry.loc === 'off') ? 'off' : `${entry.loc}::${entry.splitId || ''}`;
          return `
            <div class="field mb-0">
              <label class="label ${day === todayDay ? 'primary' : ''}">${day}${day === todayDay ? ' · Hoje' : ''}</label>
              <select class="select" data-action="workout-sched-day" data-day="${day}">
                ${buildOpts(curVal)}
              </select>
            </div>
          `;
        }).join('')}
      </div>
    `,
    `<button type="button" class="btn btn-primary" data-action="close-modal">Concluir</button>`,
    { noAutoFocus: true }
  );
}

/* -------------------- MODAL: CRIAR / EDITAR GRUPO DE TREINO -------------------- */
function openGroupModal(locKey, render) {
  const existing = locKey ? state.workout?.locations?.[locKey] : null;
  const def = locKey ? DEFAULT_GROUP_META[locKey] : null;
  const curTone = existing?.coverTone || def?.tone || 'emerald';
  const curIco = existing?.icon || def?.ico || 'dumbbell';
  const iconsList = [
    ['dumbbell', 'Halter'],
    ['home', 'Casa'],
    ['trees', 'Ar livre'],
    ['activity', 'Cardio'],
    ['flame', 'Intenso'],
    ['target', 'Foco']
  ];

  openModal(
    existing ? 'Editar Grupo de Treino' : 'Novo Grupo de Treino',
    `
      <div class="field">
        <label class="label">Nome do Grupo</label>
        <input class="input" id="fgrp-n" value="${esc(existing?.label || def?.label || '')}" placeholder="Ex: Academia, Calistenia, Push/Pull/Legs, Corrida">
      </div>
      <div class="field">
        <label class="label">Subtítulo / Descrição</label>
        <input class="input" id="fgrp-sub" value="${esc(existing?.subtitle || def?.subtitle || '')}" placeholder="Ex: Foco em hipertrofia 4×/semana">
      </div>
      <div class="field">
        <label class="label">Ícone</label>
        <div class="row-wrap" style="gap:6px">
          ${iconsList.map(([id, lbl]) => `
            <button type="button" class="btn btn-xs ${curIco === id ? 'btn-cyan' : 'btn-ghost'}" data-fgrp-ico="${id}">${icon(id, 13)} ${lbl}</button>
          `).join('')}
        </div>
        <input type="hidden" id="fgrp-ico" value="${esc(curIco)}">
      </div>
      <div class="field mb-0">
        <label class="label">Cor da Aura</label>
        <div class="row-wrap" style="gap:6px">
          ${GROUP_PALETTES.map(p => `
            <button type="button" class="btn btn-xs ${curTone === p.id ? 'btn-primary' : 'btn-ghost'}" data-fgrp-tone="${p.id}" style="gap:6px">
              <span style="width:10px;height:10px;border-radius:50%;background:${p.ring};display:inline-block"></span>
              ${p.label}
            </button>
          `).join('')}
        </div>
        <input type="hidden" id="fgrp-tone" value="${esc(curTone)}">
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fgrp-save">Salvar Grupo</button>`
  );

  document.querySelectorAll('[data-fgrp-ico]').forEach(btn => {
    btn.onclick = () => {
      document.getElementById('fgrp-ico').value = btn.dataset.fgrpIco;
      document.querySelectorAll('[data-fgrp-ico]').forEach(b => {
        b.classList.toggle('btn-cyan', b === btn);
        b.classList.toggle('btn-ghost', b !== btn);
      });
    };
  });

  document.querySelectorAll('[data-fgrp-tone]').forEach(btn => {
    btn.onclick = () => {
      document.getElementById('fgrp-tone').value = btn.dataset.fgrpTone;
      document.querySelectorAll('[data-fgrp-tone]').forEach(b => {
        b.classList.toggle('btn-primary', b === btn);
        b.classList.toggle('btn-ghost', b !== btn);
      });
    };
  });

  document.getElementById('fgrp-save').onclick = () => {
    const label = document.getElementById('fgrp-n').value.trim();
    if (!label) return toast('Informe o nome do grupo.', 'amber');
    const subtitle = document.getElementById('fgrp-sub').value.trim();
    const coverTone = document.getElementById('fgrp-tone').value || 'emerald';
    const icoVal = document.getElementById('fgrp-ico').value || 'dumbbell';

    state.workout.locations = state.workout.locations || {};
    if (existing && locKey) {
      existing.label = label;
      existing.subtitle = subtitle;
      existing.coverTone = coverTone;
      existing.icon = icoVal;
    } else {
      const id = uid('grp');
      state.workout.locations[id] = {
        label,
        subtitle,
        rules: '',
        coverTone,
        icon: icoVal,
        splits: []
      };
      state.ui.openWorkoutGroupId = id;
    }
    saveState();
    closeModal();
    render();
    toast(existing ? 'Grupo atualizado!' : 'Grupo criado!', 'emerald');
  };
}

/* -------------------- BIBLIOTECA DE EXERCÍCIOS (COM GIFS FLUIDOS + PT/EN) -------------------- */
function renderInlineCatalogItemsHtml() {
  const groupFilter = state.ui.poolGroupFilter || 'Todos';
  const query = plain(state.ui.poolSearch).trim();

  const list = EXERCISE_POOL.filter(item =>
    item.env !== 'alongamento' &&
    (groupFilter === 'Todos' || item.group === groupFilter) &&
    (!query || plain(`${item.name} ${item.nameEn} ${(item.aliases || []).join(' ')} ${item.group} ${item.enQuery}`).includes(query))
  );

  const autoCreateBtn = query
    ? `
      <div class="card between" style="padding:9px 12px;border-color:var(--primary-line)">
        <div style="min-width:0">
          <div class="small bold primary trunc-1">Criar "${esc(state.ui.poolSearch.trim())}"</div>
          <div class="tiny muted">Busca GIF animado automaticamente.</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="ex-auto-create">${icon('sparkles', 12)} Criar</button>
      </div>
    `
    : '';

  if (!list.length) {
    return autoCreateBtn + `<p class="tiny muted">Nada encontrado. Crie acima ou em Manual.</p>`;
  }

  return (
    autoCreateBtn +
    list.slice(0, 24).map(raw => {
      const item = resolvePoolItem(raw);
      return `
        <div class="ex-lib-row">
          <button type="button" class="ex-lib-thumb-btn" data-action="pool-demo" data-pid="${esc(item.id)}" aria-label="Ver ${esc(item.name)}">
            ${renderExerciseThumb(item)}
          </button>
          <div class="flex-1" style="min-width:0">
            <div class="small bold trunc-1">${esc(item.name)}</div>
            <div class="tiny dim trunc-1">${esc(item.nameEn)}${item.aliases?.[0] ? ` · ${esc(item.aliases[0])}` : ''} · ${esc(item.group)}</div>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-action="ex-pick-from-pool" data-pid="${esc(item.id)}">+ Add</button>
        </div>
      `;
    }).join('')
  );
}

function openExerciseLibraryModal(render) {
  const ctx = getOpenWorkoutContext();
  const activeSplit = ctx?.split || getTodayScheduledWorkout()?.split || state.workout?.locations?.academia?.splits?.[0];
  if (!activeSplit) {
    toast('Crie um treino primeiro.', 'amber');
    return;
  }
  const groupFilter = state.ui.poolGroupFilter || 'Todos';

  openModal(
    `Exercícios · ${activeSplit.name.split('—')[0].trim()}`,
    `
      <div class="col" style="gap:10px">
        <div class="notes-search-wrap">
          <span class="notes-search-ico" aria-hidden="true">${icon('search', 14)}</span>
          <input
            class="input notes-search-inp"
            id="pool-search-inp"
            placeholder="Buscar em PT ou Inglês (ex: Supino, Squat)..."
            value="${esc(state.ui.poolSearch || '')}"
            data-action="pool-search"
          >
        </div>

        <div class="notes-tags-strip">
          ${POOL_GROUPS.map(g => `
            <button type="button" class="notes-tag-pill ${groupFilter === g ? 'active' : ''}" data-action="pool-group" data-group="${g}">${g}</button>
          `).join('')}
        </div>

        <div class="col" id="pool-inline-list" style="gap:7px;max-height:52dvh;overflow-y:auto">
          ${renderInlineCatalogItemsHtml()}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="ex-add">+ Manual</button>
      <button type="button" class="btn btn-primary" data-action="close-modal">Concluir</button>
    `,
    { noAutoFocus: true, preserveScroll: true }
  );

  hydrateVisibleExerciseGifs(document.getElementById('pool-inline-list'));
}

/* -------------------- MODAIS -------------------- */
function openDemoModalWithRefetch(item, onUpdateUrl) {
  const nameEn = resolveNameEn(item);
  openModal(
    nameEn ? `${item.name} · ${nameEn}` : item.name,
    `<div id="demo-modal-slot">${renderExerciseDemoBlock(item, { showRefetch: true, refetchAttrs: `id="demo-refetch-btn"` })}</div>`,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`,
    { noAutoFocus: true }
  );
  upgradeExerciseGifInDom(item, 'demo-modal-slot');
  const btn = document.getElementById('demo-refetch-btn');
  if (btn) {
    btn.onclick = () => {
      openRefetchMediaModal(item.name, nameEn || item.enQuery || item.name, (newUrl) => {
        onUpdateUrl(newUrl);
        openDemoModalWithRefetch({ ...item, mediaUrl: newUrl }, onUpdateUrl);
      });
    };
  }
}

function openSplitModal(locKey, split, render) {
  const targetLoc = locKey || state.ui.openWorkoutGroupId || 'academia';
  const curTone = split?.coverTone || 'emerald';
  openModal(
    split ? 'Editar Treino' : 'Novo Treino',
    `
      <div class="field">
        <label class="label">Nome do Treino</label>
        <input class="input" id="fsp-n" value="${esc(split ? split.name : '')}" placeholder="Ex: Treino A — Peito, Ombro e Tríceps">
      </div>
      <div class="field mb-0">
        <label class="label">Cor da Aura</label>
        <div class="row-wrap" style="gap:6px">
          ${GROUP_PALETTES.map(p => `
            <button type="button" class="btn btn-xs ${curTone === p.id ? 'btn-primary' : 'btn-ghost'}" data-fsp-tone="${p.id}" style="gap:6px">
              <span style="width:10px;height:10px;border-radius:50%;background:${p.ring};display:inline-block"></span>
              ${p.label}
            </button>
          `).join('')}
        </div>
        <input type="hidden" id="fsp-tone" value="${esc(curTone)}">
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fsp-save">Salvar</button>`
  );

  document.querySelectorAll('[data-fsp-tone]').forEach(btn => {
    btn.onclick = () => {
      document.getElementById('fsp-tone').value = btn.dataset.fspTone;
      document.querySelectorAll('[data-fsp-tone]').forEach(b => {
        b.classList.toggle('btn-primary', b === btn);
        b.classList.toggle('btn-ghost', b !== btn);
      });
    };
  });

  document.getElementById('fsp-save').onclick = () => {
    const name = document.getElementById('fsp-n').value.trim();
    if (!name) return;
    const coverTone = document.getElementById('fsp-tone').value || 'emerald';
    if (split) {
      split.name = name;
      split.coverTone = coverTone;
    } else {
      state.workout.locations[targetLoc] = state.workout.locations[targetLoc] || { label: targetLoc, rules: '', splits: [] };
      const id = uid('sp');
      state.workout.locations[targetLoc].splits.push({ id, name, coverTone, exercises: [] });
      state.ui.openWorkoutGroupId = targetLoc;
      state.ui.openWorkoutLoc = targetLoc;
      state.ui.openWorkoutSplitId = id;
    }
    saveState();
    closeModal();
    render();
  };
}

function openExerciseModal(split, exercise, render) {
  const currentDemo = exercise?.demoKey || '';
  const curEn = exercise ? resolveNameEn(exercise) : '';
  openModal(
    exercise ? 'Editar Exercício' : 'Novo Exercício Manual',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome (Português)</label><input class="input" id="fex-n" value="${esc(exercise ? exercise.name : '')}" placeholder="Ex: Supino reto"></div>
        <div class="field"><label class="label">Nome (Inglês)</label><input class="input" id="fex-en" value="${esc(curEn)}" placeholder="Ex: Barbell Bench Press"></div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label">Grupo</label><input class="input" id="fex-g" value="${esc(exercise ? exercise.group : '')}"></div>
        <div class="field"><label class="label">Séries</label><input class="input" type="number" min="1" id="fex-s" value="${esc(exercise ? exercise.sets : 3)}"></div>
        <div class="field"><label class="label">Reps</label><input class="input" id="fex-r" value="${esc(exercise ? exercise.reps : 'No Reps (até falha)')}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Descanso s (0 = livre)</label><input class="input" type="number" min="0" id="fex-d" value="${esc(exercise ? exercise.restSec : 0)}"></div>
        <div class="field"><label class="label">Animação offline</label>
          <select class="select" id="fex-dk">
            <option value="">Automático</option>
            ${DEMO_KEYS.map(k => `<option value="${k}" ${currentDemo === k ? 'selected' : ''}>${esc(getDemoMeta(k).label)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="field"><label class="label">Nota técnica</label><input class="input" id="fex-no" value="${esc(exercise ? exercise.note : '')}"></div>
      <div class="field mb-0">
        <span class="label">Demonstração</span>
        <div class="row" style="gap:8px">
          <button type="button" class="btn btn-sm btn-cyan" id="fex-refetch">${exercise?.mediaUrl ? 'Trocar GIF' : 'Buscar GIF'}</button>
          ${exercise?.mediaUrl ? '<button type="button" class="btn btn-sm btn-ghost" id="fex-nogif">Remover GIF</button>' : ''}
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fex-save">Salvar</button>`
  );

  let mediaUrl = exercise?.mediaUrl || '';
  const noGif = document.getElementById('fex-nogif');
  if (noGif) noGif.onclick = () => { mediaUrl = ''; noGif.textContent = 'GIF removido'; noGif.disabled = true; };
  document.getElementById('fex-refetch').onclick = () => {
    const nm = document.getElementById('fex-en').value.trim() || document.getElementById('fex-n').value.trim() || exercise?.name || 'exercise';
    openRefetchMediaModal(document.getElementById('fex-n').value.trim() || nm, nm, (newUrl) => {
      if (exercise) {
        exercise.mediaUrl = newUrl;
        saveState();
        render();
        openExerciseModal(split, exercise, render);
      } else {
        openExerciseModal(split, { name: document.getElementById('fex-n').value.trim() || nm, nameEn: nm, mediaUrl: newUrl, sets: 3, reps: 'No Reps (até falha)', restSec: 0 }, render);
      }
    });
  };

  document.getElementById('fex-save').onclick = () => {
    const name = document.getElementById('fex-n').value.trim();
    if (!name) return;
    const payload = {
      name,
      nameEn: document.getElementById('fex-en').value.trim(),
      group: document.getElementById('fex-g').value.trim() || inferMuscleGroup(name),
      sets: Math.max(1, Number(document.getElementById('fex-s').value) || 3),
      reps: document.getElementById('fex-r').value.trim(),
      restSec: Math.max(0, Number(document.getElementById('fex-d').value) || 0),
      note: document.getElementById('fex-no').value.trim(),
      demoKey: document.getElementById('fex-dk').value,
      mediaUrl
    };
    if (exercise && exercise.id) {
      const oldName = exercise.name;
      Object.assign(exercise, payload);
      renameLoads(state.workout, oldName, name);
    }
    else split.exercises.push({ id: uid('ex'), load: '', fdbId: '', history: [], ...payload });
    saveState();
    closeModal();
    render();
  };
}

/** Registro rápido: já vem com a última carga; o caminho comum é só tocar em Registrar. */
function openLoadLogModal(exercise, render) {
  const today = todayISO();
  const s = exerciseSeries(state.workout, exercise.name);
  const kg = s.last ? s.last.kg : parseKg(exercise.load);
  const reps = s.last?.reps || parseReps(exercise.reps) || 10;
  const sets = s.last && s.last.sets > 1 ? s.last.sets : Number(exercise.sets) || 3;
  const timed = isTimed(exercise.reps);
  const step = (id, label, value, by) => `
    <div class="between treino-step">
      <label class="small" for="${id}">${label}</label>
      <div class="row" style="gap:6px">
        <button type="button" class="btn btn-ghost" data-step="${id}" data-by="${-by}" aria-label="Menos ${label}">−</button>
        <input class="input mono" id="${id}" type="number" inputmode="decimal" min="0" step="any" value="${value}">
        <button type="button" class="btn btn-ghost" data-step="${id}" data-by="${by}" aria-label="Mais ${label}">+</button>
      </div>
    </div>`;
  openModal(exercise.name, `
    ${step('fl-c', 'Carga (kg)', kg, 2.5)}
    ${step('fl-r', timed ? 'Segundos' : 'Repetições', reps, timed ? 5 : 1)}
    ${step('fl-s', 'Séries', sets, 1)}
    ${s.last ? `<div class="tiny muted mt-2">${s.last.date === today ? 'Hoje' : 'Última'}: ${esc(entryLabel(s.last))} · Melhor: ${esc(entryLabel(s.best))}</div>` : ''}
  `, `<button type="button" class="btn btn-primary" id="fl-save">Registrar</button>`, { noAutoFocus: true });
  document.querySelectorAll('[data-step]').forEach((btn) => {
    btn.onclick = () => {
      const inp = document.getElementById(btn.dataset.step);
      const min = btn.dataset.step === 'fl-c' ? 0 : 1;
      inp.value = Math.max(min, Math.round((Number(inp.value) + Number(btn.dataset.by)) * 100) / 100);
      haptic('light');
    };
  });
  document.getElementById('fl-save').onclick = () => {
    const v = (id) => document.getElementById(id).value;
    const hadBest = s.best;
    const entry = logLoad(state.workout, { name: exercise.name, kg: v('fl-c'), reps: v('fl-r'), sets: v('fl-s'), unit: timed ? 's' : '' }, today);
    if (!entry) return toast('Informe a carga ou as repetições.', 'amber');
    exercise.load = entry.kg ? fmtKg(entry.kg) : '';
    haptic('success');
    saveState();
    closeModal();
    render();
    // A sessão guiada fica por cima da tela e não é redesenhada pelo render.
    document.querySelectorAll('[data-load-of]').forEach((el) => {
      if (el.dataset.loadOf === exercise.id) el.textContent = exerciseLoadLabel(state.workout, exercise);
    });
    const record = hadBest && (entry.kg > hadBest.kg || (entry.kg === hadBest.kg && entry.reps > hadBest.reps));
    toast(record ? `Novo recorde: ${entryLabel(entry)}` : 'Carga registrada', 'emerald');
  };
}

function openStretchRoutineModal(rt, render) {
  openModal(
    rt ? 'Editar Rotina' : 'Nova Rotina de Alongamento',
    `<input class="input" id="fsr-n" value="${esc(rt ? rt.name : '')}" placeholder="Ex: Mobilidade de Ombros">`,
    `<button type="button" class="btn btn-primary" id="fsr-save">Salvar</button>`
  );
  document.getElementById('fsr-save').onclick = () => {
    const name = document.getElementById('fsr-n').value.trim();
    if (!name) return;
    if (rt) rt.name = name;
    else state.workout.stretching.routines.push({ id: uid('str'), name, items: [] });
    saveState();
    closeModal();
    render();
  };
}

function openStretchItemModal(rt, item, render) {
  openModal(
    item ? 'Editar Movimento' : 'Novo Movimento',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome (PT)</label><input class="input" id="fsi-n" value="${esc(item ? item.name : '')}"></div>
        <div class="field"><label class="label">Nome (EN)</label><input class="input" id="fsi-en" value="${esc(item ? resolveNameEn(item) : '')}"></div>
      </div>
      <div class="field"><label class="label">Duração (s)</label><input class="input" type="number" min="5" id="fsi-s" value="${esc(item ? item.durationSec : 45)}"></div>
      <div class="field mb-0"><label class="label">Instrução</label><input class="input" id="fsi-no" value="${esc(item ? item.note : '')}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fsi-save">Salvar</button>`
  );
  document.getElementById('fsi-save').onclick = () => {
    const name = document.getElementById('fsi-n').value.trim();
    if (!name) return;
    const payload = {
      name,
      nameEn: document.getElementById('fsi-en').value.trim(),
      durationSec: Math.max(5, Number(document.getElementById('fsi-s').value) || 45),
      note: document.getElementById('fsi-no').value.trim(),
      demoKey: item?.demoKey || 'stretch'
    };
    if (item) Object.assign(item, payload);
    else rt.items.push({ id: uid('si'), fdbId: '', mediaUrl: '', ...payload });
    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'workout-open-group': (el, render) => {
    const grp = el.dataset.group || 'academia';
    state.ui.openWorkoutGroupId = grp;
    state.ui.openWorkoutLoc = '';
    state.ui.openWorkoutSplitId = '';
    state.ui.workoutView = '';
    haptic('light');
    playSfx('click');
    render();
  },
  'workout-close-group': (_, render) => {
    state.ui.openWorkoutGroupId = '';
    state.ui.openWorkoutLoc = '';
    state.ui.openWorkoutSplitId = '';
    playSfx('click');
    render();
  },
  'workout-group-add': (_, render) => openGroupModal(null, render),
  'workout-group-edit': (el, render) => openGroupModal(el.dataset.group, render),
  'workout-group-del': (el, render) => {
    const grp = el.dataset.group;
    if (!grp || ['academia', 'casa', 'praca', 'alongamento'].includes(grp)) return;
    const removed = state.workout.locations[grp];
    if (!removed) return;
    delete state.workout.locations[grp];
    if (state.ui.openWorkoutGroupId === grp) state.ui.openWorkoutGroupId = '';
    if (state.ui.openWorkoutLoc === grp) {
      state.ui.openWorkoutLoc = '';
      state.ui.openWorkoutSplitId = '';
    }
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.label || 'Grupo'}" removido`, () => { state.workout.locations[grp] = removed; saveState(); render(); });
  },
  'workout-goal': (_, render) => openGoalModal(render),
  'workout-plans': () => openPlansModal(),
  'workout-plan-preview': (el) => {
    const tpl = PLAN_TEMPLATES.find(t => t.id === el.dataset.id);
    if (tpl) openPlanPreview(tpl);
  },
  'workout-plan-apply': (el, render) => {
    const tpl = PLAN_TEMPLATES.find(t => t.id === el.dataset.id);
    const undo = useWorkoutPlan(el.dataset.id);
    if (!undo) return;
    haptic('success');
    playSfx('complete');
    saveState();
    closeModal();
    render();
    toastUndo(`Plano em uso: ${tpl.name}`, () => {
      undo();
      state.ui.openWorkoutGroupId = '';
      state.ui.openWorkoutLoc = '';
      state.ui.openWorkoutSplitId = '';
      saveState();
      render();
    });
  },
  'workout-evo-open': (el, render) => openEvolutionModal(el.dataset.name, render),
  'workout-evo-all': () => {
    openModal('Evolução', `<div class="list-stack">${allSeries(state.workout).map(evoRow).join('')}</div>`,
      '<button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>', { noAutoFocus: true });
  },
  'workout-rest-cfg': (_, render) => {
    const { split } = getOpenWorkoutContext();
    if (split?.exercises?.length) openRestModal(split, render);
  },
  'workout-open-schedule': (_, render) => openWorkoutScheduleModal(render),
  'workout-open-card': (el, render) => {
    const loc = el.dataset.loc || state.ui.openWorkoutGroupId || 'academia';
    state.ui.openWorkoutGroupId = loc;
    state.ui.openWorkoutLoc = loc;
    state.ui.openWorkoutSplitId = el.dataset.sid || '';
    haptic('light');
    playSfx('click');
    render();
  },
  'workout-open-stretch': (_, render) => {
    state.ui.openWorkoutGroupId = 'alongamento';
    state.ui.openWorkoutLoc = 'alongamento';
    state.ui.openWorkoutSplitId = '';
    playSfx('click');
    render();
  },
  'workout-close-card': (_, render) => {
    // Volta do treino para o grupo de treinos!
    if (state.ui.openWorkoutLoc && state.ui.openWorkoutLoc !== 'alongamento') {
      state.ui.openWorkoutGroupId = state.ui.openWorkoutLoc;
    }
    state.ui.openWorkoutLoc = '';
    state.ui.openWorkoutSplitId = '';
    playSfx('click');
    render();
  },
  'workout-start-split': (el) => {
    const locKey = el.dataset.loc || state.ui.openWorkoutGroupId || 'academia';
    const split = getSplitByLocAndId(locKey, el.dataset.sid);
    if (split) launchDirectSplit(locKey, split);
  },
  'workout-start-today': () => {
    const sched = getTodayScheduledWorkout();
    if (!sched.isOff && sched.split) {
      closeModal();
      launchDirectSplit(sched.loc, sched.split);
      return;
    }
    const fallback = state.workout?.locations?.academia?.splits?.[0];
    if (fallback) {
      closeModal();
      launchDirectSplit('academia', fallback);
    } else {
      toast('Nenhum treino cadastrado ainda.', 'amber');
    }
  },
  'workout-run-flow': () => CLICK_ACTIONS['workout-start-today'](),
  'workout-start-open': () => {
    const ctx = getOpenWorkoutContext();
    if (ctx?.split) launchDirectSplit(ctx.locKey, ctx.split);
  },
  'workout-toggle-today': (_, render) => {
    const today = todayISO();
    state.tracker.workoutDoneDate = state.tracker.workoutDoneDate === today ? null : today;
    state.tracker.workoutAutoDate = null; // decisão da pessoa: os exercícios não desfazem
    haptic(state.tracker.workoutDoneDate ? 'success' : 'light');
    playSfx(state.tracker.workoutDoneDate ? 'complete' : 'uncheck');
    saveState();
    render();
  },
  'split-menu': (el, render) => {
    const locKey = el.dataset.loc || state.ui.openWorkoutGroupId || 'academia';
    const split = getSplitByLocAndId(locKey, el.dataset.id);
    if (!split) return;
    openActionSheet({
      title: split.name,
      actions: [
        {
          label: 'Definir como Treino de Hoje',
          iconHtml: icon('calendar', 15),
          tone: 'accent',
          onClick: () => {
            const todayDay = todayDayPT();
            state.workout.weekSchedule = state.workout.weekSchedule || {};
            state.workout.weekSchedule[todayDay] = { loc: locKey, splitId: split.id };
            saveState();
            render();
            toast(`Definido para ${todayDay}!`, 'emerald');
          }
        },
        { label: 'Editar nome e cor', iconHtml: icon('edit', 15), onClick: () => openSplitModal(locKey, split, render) },
        { label: 'Novo exercício manual', iconHtml: icon('plus', 15), onClick: () => openExerciseModal(split, null, render) },
        {
          label: 'Excluir treino',
          iconHtml: icon('trash', 15),
          tone: 'danger',
          onClick: () => {
            const list = state.workout.locations[locKey]?.splits || [];
            const idx = list.findIndex(s => s.id === split.id);
            if (idx < 0) return;
            list.splice(idx, 1);
            state.ui.openWorkoutLoc = '';
            state.ui.openWorkoutSplitId = '';
            haptic('warning');
            saveState();
            render();
            toastUndo(`"${split.name}" removido`, () => { list.splice(Math.min(idx, list.length), 0, split); saveState(); render(); });
          }
        }
      ]
    });
  },
  'split-add': (el, render) => openSplitModal(el?.dataset?.loc || state.ui.openWorkoutGroupId || 'academia', null, render),
  'open-ex-library': (_, render) => openExerciseLibraryModal(render),
  'pool-group': (el, render) => {
    state.ui.poolGroupFilter = el.dataset.group;
    if (document.getElementById('pool-inline-list')) openExerciseLibraryModal(render);
    else render();
  },
  'pool-demo': (el, render) => {
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    if (!raw) return;
    openDemoModalWithRefetch(resolvePoolItem(raw), (newUrl) => {
      state.workout.poolMediaOverrides = state.workout.poolMediaOverrides || {};
      state.workout.poolMediaOverrides[raw.id] = newUrl;
      saveState();
      render();
    });
  },
  'ex-pick-from-pool': (el, render) => {
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    const ctx = getOpenWorkoutContext();
    const split = ctx?.split || getTodayScheduledWorkout()?.split || state.workout?.locations?.academia?.splits?.[0];
    const locKey = ctx?.locKey || 'academia';
    if (!raw || !split) return;
    const item = resolvePoolItem(raw);
    split.exercises.push({
      id: uid('ex'),
      name: item.name,
      nameEn: item.nameEn || '',
      group: item.group || '',
      sets: 3,
      reps: locKey === 'academia' ? 'No Reps (até falha)' : '10-15',
      restSec: locKey === 'academia' ? 0 : 75,
      note: item.note || '',
      load: '',
      demoKey: item.demoKey || '',
      fdbId: item.fdbId || '',
      mediaUrl: item.mediaUrl || '',
      history: []
    });
    haptic('light');
    playSfx('pop');
    saveState();
    render();
    toast(`"${item.name}" adicionado!`, 'emerald');
  },
  'ex-auto-create': (_, render) => {
    const ctx = getOpenWorkoutContext();
    const split = ctx?.split || getTodayScheduledWorkout()?.split || state.workout?.locations?.academia?.splits?.[0];
    autoCreateExerciseInSplit(state.ui.poolSearch, split, ctx?.locKey || 'academia', render);
  },
  'rest-start': (el, render) => { startRest(Number(el.dataset.sec) || 60); render(); },
  'rest-adj': (el) => adjustRest(el.dataset.delta),
  'rest-stop': (_, render) => { stopRest(); render(); },
  'ex-check-today': (el, render) => {
    const { split, ex } = findSplitAndExercise(el.dataset.id);
    if (!ex) return;
    const today = todayISO();
    state.tracker.workoutExDone = state.tracker.workoutExDone || {};
    state.tracker.workoutExDone[today] = state.tracker.workoutExDone[today] || {};
    const next = !state.tracker.workoutExDone[today][ex.id];
    state.tracker.workoutExDone[today][ex.id] = next;
    if (next) repeatLastLoad(state.workout, ex, today);
    else dropAutoLoad(state.workout, ex.name, today);
    // Treino inteiro marcado conta para a meta da semana, sem precisar de "Concluir".
    // Se foi isso que fechou o treino, desmarcar um exercício reabre; "Concluir" e a sessão guiada não são desfeitos.
    const wasDone = state.tracker.workoutDoneDate === today;
    if (next && !wasDone && split?.exercises.every(x => isExerciseDoneToday(x.id))) {
      state.tracker.workoutDoneDate = today;
      state.tracker.workoutAutoDate = today;
    } else if (!next && wasDone && state.tracker.workoutAutoDate === today) {
      state.tracker.workoutDoneDate = null;
      state.tracker.workoutAutoDate = null;
    }
    haptic(next ? 'success' : 'light');
    playSfx(next ? 'check' : 'uncheck');
    saveState();

    const allDone = split?.exercises.every(x => isExerciseDoneToday(x.id));
    if (allDone) stopRest();
    if (next && !allDone && Number(ex.restSec) > 0) {
      startRest(Number(ex.restSec));
      render();
      return;
    }
    if (wasDone !== (state.tracker.workoutDoneDate === today)) return render();

    const card = el.closest('.ex-visual-card');
    const chk = el.classList.contains('chk') ? el : card?.querySelector('.chk');
    if (chk) {
      chk.classList.toggle('on', next);
      chk.setAttribute('aria-pressed', String(next));
      chk.textContent = next ? '✓' : '';
    }
    if (card) card.classList.toggle('is-done', next);

    const cntEl = document.getElementById('workout-done-count');
    if (cntEl && split) {
      const doneCnt = split.exercises.filter(x => isExerciseDoneToday(x.id)).length;
      const allExDone = split.exercises.length > 0 && doneCnt >= split.exercises.length;
      cntEl.className = allExDone ? 'done-pill' : 'badge';
      cntEl.textContent = allExDone ? 'Concluído ✓' : `${doneCnt}/${split.exercises.length}`;
    }
  },
  'ex-menu': (el, render) => {
    const { split, ex } = findSplitAndExercise(el.dataset.id);
    if (!split || !ex) return;
    const idx = split.exercises.findIndex(x => x.id === ex.id);
    const total = split.exercises.length;
    openActionSheet({
      title: ex.name,
      actions: [
        { label: 'Trocar GIF animado', iconHtml: icon('refresh', 15), tone: 'accent', onClick: () => openRefetchMediaModal(ex.name, resolveNameEn(ex) || ex.name, (url) => { ex.mediaUrl = url; saveState(); render(); }) },
        { label: 'Editar exercício', iconHtml: icon('edit', 15), onClick: () => openExerciseModal(split, ex, render) },
        { label: 'Registrar carga', iconHtml: icon('dumbbell', 15), onClick: () => openLoadLogModal(ex, render) },
        ...(idx > 0 ? [{ label: 'Subir na lista', iconHtml: icon('chevronLeft', 15), onClick: () => CLICK_ACTIONS['ex-move']({ dataset: { id: ex.id, dir: '-1' } }, render) }] : []),
        ...(idx < total - 1 ? [{ label: 'Descer na lista', iconHtml: icon('chevronRight', 15), onClick: () => CLICK_ACTIONS['ex-move']({ dataset: { id: ex.id, dir: '1' } }, render) }] : []),
        { label: 'Remover exercício', iconHtml: icon('trash', 15), tone: 'danger', onClick: () => CLICK_ACTIONS['ex-del']({ dataset: { id: ex.id } }, render) }
      ]
    });
  },
  'ex-demo': (el, render) => {
    const { ex } = findSplitAndExercise(el.dataset.id);
    if (ex) openDemoModalWithRefetch(ex, (newUrl) => { ex.mediaUrl = newUrl; saveState(); render(); });
  },
  'ex-add': (_, render) => {
    const ctx = getOpenWorkoutContext();
    const sp = ctx?.split || getTodayScheduledWorkout()?.split || state.workout?.locations?.academia?.splits?.[0];
    if (sp) openExerciseModal(sp, null, render);
  },
  'ex-edit': (el, render) => {
    const { split, ex } = findSplitAndExercise(el.dataset.id);
    if (split && ex) openExerciseModal(split, ex, render);
  },
  'ex-del': (el, render) => {
    const { split, ex } = findSplitAndExercise(el.dataset.id);
    if (!split || !ex) return;
    const idx = split.exercises.findIndex(x => x.id === ex.id);
    if (idx < 0) return;
    const [removed] = split.exercises.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removido.`, () => {
      split.exercises.splice(Math.min(idx, split.exercises.length), 0, removed);
      saveState();
      render();
      toast('Exercício restaurado!', 'emerald');
    });
  },
  'ex-move': (el, render) => {
    const { split } = findSplitAndExercise(el.dataset.id);
    if (!split) return;
    const i = split.exercises.findIndex(x => x.id === el.dataset.id);
    const j = i + Number(el.dataset.dir);
    if (i >= 0 && j >= 0 && j < split.exercises.length) {
      [split.exercises[i], split.exercises[j]] = [split.exercises[j], split.exercises[i]];
      saveState();
      render();
    }
  },
  'ex-log': (el, render) => {
    const { ex } = findSplitAndExercise(el.dataset.id);
    if (ex) openLoadLogModal(ex, render);
  },
  'workout-toggle-edit': (_, render) => {
    state.ui.workoutEditMode = !state.ui.workoutEditMode;
    playSfx(state.ui.workoutEditMode ? 'toggle_on' : 'toggle_off');
    haptic('light');
    render();
  },
  'workout-open-exercises': (_, render) => {
    state.ui.workoutView = 'exercises';
    state.ui.workoutEditMode = false;
    playSfx('tap_soft');
    render();
  },
  'workout-open-contents': (_, render) => {
    state.ui.workoutView = 'contents';
    state.ui.workoutEditMode = false;
    playSfx('tap_soft');
    render();
  },
  'workout-view-hub': (_, render) => {
    state.ui.workoutView = '';
    playSfx('tap_soft');
    render();
  },
  'ex-browse-group': (el, render) => {
    state.ui.exBrowseGroup = el.dataset.group || 'Todos';
    playSfx('tap_soft');
    render();
  },
  'pool-edit-meta': (el, render) => openPoolMetaEditModal(el.dataset.pid, render),
  'workout-link-add': (_, render) => openWorkoutLinkModal(null, render),
  'workout-link-edit': (el, render) => {
    const it = (state.workout?.contentLinks || []).find(x => x.id === el.dataset.id);
    if (it) openWorkoutLinkModal(it, render);
  },
  'workout-link-del': (el, render) => {
    const list = state.workout?.contentLinks || [];
    const idx = list.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = list.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      list.splice(Math.min(idx, list.length), 0, removed);
      saveState();
      render();
    });
  },
  /* --- Alongamento --- */
  'str-toggle-picker': (el, render) => {
    state.ui.stretchPickerRoutineId = state.ui.stretchPickerRoutineId === el.dataset.rid ? '' : el.dataset.rid;
    render();
  },
  'str-pick-from-pool': (el, render) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid);
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    if (!rt || !raw) return;
    const item = resolvePoolItem(raw);
    rt.items.push({ id: uid('si'), name: item.name, nameEn: item.nameEn || '', durationSec: 45, note: item.note || '', demoKey: item.demoKey || 'stretch', fdbId: item.fdbId || '', mediaUrl: item.mediaUrl || '' });
    saveState();
    render();
    toast(`"${item.name}" adicionado!`, 'emerald');
  },
  'str-routine-add': (_, render) => openStretchRoutineModal(null, render),
  'str-routine-edit': (el, render) => openStretchRoutineModal(state.workout.stretching.routines.find(r => r.id === el.dataset.id), render),
  'str-routine-del': (el, render) => {
    const before = state.workout.stretching.routines;
    state.workout.stretching.routines = before.filter(r => r.id !== el.dataset.id);
    saveState();
    render();
    toastUndo('Rotina removida', () => { state.workout.stretching.routines = before; saveState(); render(); });
  },
  'str-routine-run': (el) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.id);
    if (!rt?.items.length) return toast('Adicione movimentos primeiro.', 'amber');
    closeModal();
    startCustomSession({
      mode: 'stretch',
      refId: rt.id,
      title: rt.name,
      steps: rt.items.map(item => ({ id: item.id, kind: 'stretch-item', badge: 'Alongamento', title: item.name, rawName: item.name, note: item.note, demoKey: item.demoKey || 'stretch', mediaUrl: item.mediaUrl || '', demoItem: item, durationSec: Number(item.durationSec) || 45 }))
    });
  },
  'str-item-add': (el, render) => { const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid); if (rt) openStretchItemModal(rt, null, render); },
  'str-item-edit': (el, render) => { const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid); if (rt) openStretchItemModal(rt, rt.items.find(i => i.id === el.dataset.id), render); },
  'str-item-del': (el, render) => { const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid); if (!rt) return; const before = rt.items; rt.items = before.filter(i => i.id !== el.dataset.id); saveState(); render(); toastUndo('Movimento removido', () => { rt.items = before; saveState(); render(); }); },
  'str-item-demo': (el, render) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid);
    const item = rt?.items.find(i => i.id === el.dataset.id);
    if (item) openDemoModalWithRefetch(item, (newUrl) => { item.mediaUrl = newUrl; saveState(); render(); });
  }
};

export function handleTreinoClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleTreinoChange(act, el, render) {
  if (act === 'workout-sched-day') {
    const day = el.dataset.day;
    state.workout.weekSchedule = state.workout.weekSchedule || {};
    if (el.value === 'off') {
      state.workout.weekSchedule[day] = { loc: 'off', splitId: '' };
    } else {
      const [loc, splitId] = el.value.split('::');
      state.workout.weekSchedule[day] = { loc, splitId };
    }
    saveState();
    playSfx('click');
    render();
    return true;
  }
  return false;
}

export function handleTreinoInput(act, el) {
  if (act === 'ex-browse-search') {
    state.ui.exBrowseSearch = el.value;
    const list = document.getElementById('ex-browse-list');
    if (list) {
      list.innerHTML = renderUnifiedExercisesItemsHtml();
      hydrateVisibleExerciseGifs(list);
    }
    return true;
  }
  if (act !== 'pool-search') return false;
  state.ui.poolSearch = el.value;
  const list = document.getElementById('pool-inline-list');
  if (list) {
    list.innerHTML = renderInlineCatalogItemsHtml();
    hydrateVisibleExerciseGifs(list);
  }
  return true;
}
