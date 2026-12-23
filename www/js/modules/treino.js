import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, todayDayPT, fmtTimer, fmtDurationShort, plural, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal, openActionSheet } from '../ui.js';
import { icon } from '../icons.js';
import { restTimer, startRest, adjustRest, stopRest } from '../services/timer.js';
import { startCustomSession } from '../services/session.js';
import { DEMO_KEYS, renderExerciseDemoBlock, renderExerciseThumb, getDemoMeta, upgradeExerciseGifInDom } from '../services/exerciseDemos.js';
import { EXERCISE_POOL, getDefaultPoolEntryForName, searchExerciseMediaOnline } from '../services/exercisePool.js';
import { hasGeminiKey, callGeminiAPI } from '../services/ai.js';
import { playSfx } from '../services/sound.js';
import { getTodayScheduledWorkout } from '../services/sessionBuilders.js';
import { haptic } from '../services/permissions.js';

const POOL_GROUPS = [
  'Todos', 'Peitoral', 'Costas', 'Ombro', 'Bíceps', 'Tríceps',
  'Quadríceps', 'Posterior', 'Panturrilha', 'Core'
];

const COVER_THEMES = [
  {
    id: 'emerald',
    bg: 'linear-gradient(135deg, #0b2b26 0%, #10493e 52%, #091d1a 100%)',
    glow: 'radial-gradient(circle at 82% 18%, rgba(64, 234, 196, 0.38), transparent 58%)',
    accent: '#40eac4',
    tag: 'Força'
  },
  {
    id: 'amber',
    bg: 'linear-gradient(135deg, #2b1c0b 0%, #523210 52%, #1d1208 100%)',
    glow: 'radial-gradient(circle at 82% 18%, rgba(245, 158, 11, 0.40), transparent 58%)',
    accent: '#fbbf24',
    tag: 'Pernas'
  },
  {
    id: 'cyan',
    bg: 'linear-gradient(135deg, #0a1e33 0%, #123c66 52%, #081322 100%)',
    glow: 'radial-gradient(circle at 82% 18%, rgba(56, 189, 248, 0.40), transparent 58%)',
    accent: '#38bdf8',
    tag: 'Puxar'
  },
  {
    id: 'violet',
    bg: 'linear-gradient(135deg, #1f1135 0%, #3a1d63 52%, #140b24 100%)',
    glow: 'radial-gradient(circle at 82% 18%, rgba(192, 132, 252, 0.40), transparent 58%)',
    accent: '#c084fc',
    tag: 'Mobilidade'
  },
  {
    id: 'rose',
    bg: 'linear-gradient(135deg, #2d0f1d 0%, #581c36 52%, #1c0912 100%)',
    glow: 'radial-gradient(circle at 82% 18%, rgba(251, 113, 133, 0.40), transparent 58%)',
    accent: '#fb7185',
    tag: 'Treino'
  }
];

function getCoverTheme(split, idx = 0) {
  if (split?.coverTone) {
    const exact = COVER_THEMES.find(t => t.id === split.coverTone);
    if (exact) return exact;
  }
  const n = String(split?.name || '').toLowerCase();
  if (/perna|quadr|glút|infer/.test(n)) return COVER_THEMES[1];
  if (/costa|bícep|puxar|pull/.test(n)) return COVER_THEMES[2];
  if (/along|mobil/.test(n)) return COVER_THEMES[3];
  if (/core|cardio|circuito/.test(n)) return COVER_THEMES[4];
  return COVER_THEMES[idx % COVER_THEMES.length];
}

function getAllWorkoutCards() {
  const cards = [];
  const locs = state.workout?.locations || {};
  const primaryLocs = ['academia'];
  // Inclui outras modalidades só se o usuário adicionou ou se tiver no agendamento de hoje
  const todaySched = getTodayScheduledWorkout();
  if (todaySched?.loc && todaySched.loc !== 'off' && !primaryLocs.includes(todaySched.loc) && locs[todaySched.loc]) {
    primaryLocs.push(todaySched.loc);
  }
  Object.keys(locs).forEach(k => {
    if (!['academia', 'casa', 'praca'].includes(k) && !primaryLocs.includes(k)) {
      primaryLocs.push(k);
    }
  });

  primaryLocs.forEach(locKey => {
    (locs[locKey]?.splits || []).forEach(split => {
      cards.push({ locKey, split });
    });
  });
  return cards;
}

function getSplitByLocAndId(locKey, splitId) {
  const splits = state.workout?.locations?.[locKey]?.splits || [];
  return splits.find(s => s.id === splitId) || null;
}

function getOpenWorkoutContext() {
  const openLoc = state.ui.openWorkoutLoc || '';
  const openSplitId = state.ui.openWorkoutSplitId || '';
  if (!openLoc || !openSplitId) return null;
  if (openLoc === 'alongamento') return { locKey: 'alongamento', split: null };
  const split = getSplitByLocAndId(openLoc, openSplitId);
  return split ? { locKey: openLoc, split } : null;
}

function resolvePoolItem(poolItem) {
  const override = state.workout?.poolMediaOverrides?.[poolItem.id];
  return override ? { ...poolItem, mediaUrl: override } : poolItem;
}

function resolveNameEn(item) {
  if (item?.nameEn) return item.nameEn;
  const pool = getDefaultPoolEntryForName(item?.name, item?.fdbId);
  return pool?.nameEn || '';
}

function resolveAltNames(item) {
  const pool = getDefaultPoolEntryForName(item?.name, item?.fdbId);
  const en = item?.nameEn || pool?.nameEn || '';
  const aliases = (pool?.aliases || []).filter(a => a.toLowerCase() !== String(item?.name || '').toLowerCase() && a.toLowerCase() !== en.toLowerCase());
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

function launchDirectSplit(locKey, split) {
  if (!split || !split.exercises.length) return toast('Este treino não tem exercícios ainda.', 'amber');
  startCustomSession({
    mode: 'workout',
    refId: split.id,
    title: split.name,
    steps: split.exercises.map(ex => {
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
    })
  });
}

/* -------------------- MODAL: REBUSCAR OUTRA IMAGEM / GIF ONLINE -------------------- */
export function openRefetchMediaModal(itemLabel, currentQuery, onSelectUrl) {
  openModal(
    `Trocar imagem/GIF — ${itemLabel}`,
    `
      <div class="col">
        <p class="tiny muted">Busca fotos passo-a-passo (Free Exercise DB) e GIFs animados (ExerciseDB).</p>
        <div class="row">
          <input class="input flex-1" id="rfm-q" value="${esc(currentQuery || itemLabel)}" placeholder="Ex: bench press, squat, lat pulldown">
          <button type="button" class="btn btn-sm btn-primary" id="rfm-go">Buscar</button>
        </div>
        <div id="rfm-list" class="grid-2 mt-2">
          <p class="tiny muted">Buscando opções gratuitas...</p>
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
      listEl.innerHTML = `<p class="tiny amber">Nenhuma imagem encontrada para "${esc(q)}". Tente um termo em inglês (ex: "bench press", "squat", "lat pulldown").</p>`;
      return;
    }

    listEl.innerHTML = candidates.map((cand, idx) => `
      <div class="card col" style="gap:6px;padding:8px">
        <div class="demo-frame compact" style="min-height:84px">
          <img src="${esc(cand.url)}" alt="${esc(cand.title)}" class="demo-img" style="max-height:100px" loading="lazy" onerror="this.style.opacity='0.2'">
        </div>
        <div class="tiny bold trunc-1" style="text-transform:capitalize">${esc(cand.title)}</div>
        <div class="between">
          <span class="tiny dim mono">${esc(cand.source)}</span>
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
        toast('Imagem/GIF atualizada!', 'emerald');
      };
    });
  };

  document.getElementById('rfm-go').onclick = runSearch;
  document.getElementById('rfm-q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch();
  });
  runSearch();
}

/* -------------------- AUTO-CRIAR EXERCÍCIO (ONLINE + IA) -------------------- */
async function autoCreateExerciseInSplit(name, split, locKey, render) {
  const cleanName = String(name || '').trim();
  if (!cleanName || !split) return;

  toast(`Montando "${cleanName}"...`, '');
  let mediaUrl = '';
  let nameEn = '';
  let group = inferMuscleGroup(cleanName);
  let note = 'Execute com controle na fase excêntrica e postura firme.';

  try {
    const mediaResults = await searchExerciseMediaOnline(cleanName);
    if (mediaResults.length) {
      mediaUrl = mediaResults[0].url;
      nameEn = mediaResults[0].title || '';
    }
  } catch (err) {}

  if (hasGeminiKey()) {
    try {
      const aiData = await callGeminiAPI(
        `Para o exercício "${cleanName}", responda APENAS JSON válido: {"group":"Grupo muscular curto em português","note":"1 frase técnica curta em português","nameEn":"Nome padrão em inglês"}`,
        { expectJson: true }
      );
      if (aiData?.group) group = aiData.group;
      if (aiData?.note) note = aiData.note;
      if (aiData?.nameEn) nameEn = aiData.nameEn;
      if (!mediaUrl && aiData?.nameEn) {
        const res2 = await searchExerciseMediaOnline(aiData.nameEn);
        if (res2.length) mediaUrl = res2[0].url;
      }
    } catch (err) {}
  }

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
  toast(mediaUrl ? `"${cleanName}" criado com demonstração!` : `"${cleanName}" criado!`, 'emerald');
}

/* -------------------- RENDER: CARD MODERNO DE EXERCÍCIO (GIF SEMPRE À MOSTRA + PT/EN) -------------------- */
function renderVisualExerciseCard(ex, idx, total, locKey, splitId) {
  const done = isExerciseDoneToday(ex.id);
  const altLabel = resolveAltNames(ex);
  const shortGrp = shortGroupLabel(ex.group);
  const metaParts = [
    `<span class="primary bold">${ex.sets}× ${esc(shortRepsLabel(ex.reps))}</span>`,
    shortGrp ? `<span>${esc(shortGrp)}</span>` : '',
    ex.restSec ? `<span>${ex.restSec}s</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return `
    <article class="ex-visual-card ${done ? 'is-done' : ''}" data-ex-id="${esc(ex.id)}">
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
          <button
            type="button"
            class="chk ${done ? 'on' : ''}"
            data-action="ex-check-today"
            data-id="${esc(ex.id)}"
            aria-label="Marcar ${esc(ex.name)}"
            aria-pressed="${done}"
          >${done ? '✓' : ''}</button>
          <button type="button" class="ex-title-btn" data-action="ex-demo" data-id="${esc(ex.id)}">
            <span class="ex-name-pt">${esc(ex.name)}</span>
            ${altLabel ? `<span class="ex-name-en">${esc(altLabel)}</span>` : ''}
          </button>
        </div>

        <div class="ex-visual-foot">
          <div class="ex-meta-line">${metaParts}</div>
          <div class="row" style="gap:4px;flex-shrink:0">
            <button
              type="button"
              class="btn btn-xs btn-ghost ex-load-pill"
              data-action="ex-log"
              data-id="${esc(ex.id)}"
              title="Registrar carga"
            >${ex.load ? esc(ex.load) : '+kg'}</button>
            <button
              type="button"
              class="btn btn-icon ex-more-btn"
              data-action="ex-menu"
              data-id="${esc(ex.id)}"
              data-idx="${idx}"
              data-total="${total}"
              aria-label="Mais opções"
            >${icon('moreVert', 15)}</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

/* -------------------- RENDER: HUB PRINCIPAL (TREINO DE HOJE LIMPO + CARDS COM CAPAS) -------------------- */
function renderWorkoutHub() {
  const today = todayISO();
  const workoutDone = state.tracker.workoutDoneDate === today;
  const sched = getTodayScheduledWorkout();
  const allCards = getAllWorkoutCards();
  const todayExercises = !sched.isOff && sched.split ? sched.split.exercises : [];
  const todayTotalSets = todayExercises.reduce((sum, ex) => sum + (Number(ex.sets) || 0), 0);
  const todayTheme = !sched.isOff && sched.split ? getCoverTheme(sched.split, 0) : COVER_THEMES[3];
  const stretchCount = (state.workout?.stretching?.routines || []).reduce((s, r) => s + (r.items?.length || 0), 0);

  return `
    <!-- HERO: TREINO DE HOJE (LIMPO, SEM OPÇÕES POLUINDO) -->
    <section
      class="workout-today-hero mb-3"
      style="background:${todayTheme.glow}, ${todayTheme.bg};border-color:color-mix(in srgb, ${todayTheme.accent} 34%, var(--border-subtle))"
    >
      <div class="workout-hero-top">
        <span class="workout-hero-pill" style="color:${todayTheme.accent};border-color:color-mix(in srgb, ${todayTheme.accent} 40%, transparent)">
          ${esc(sched.day)} · ${sched.isOff ? 'DESCANSO' : 'TREINO DE HOJE'}
        </span>
        ${workoutDone ? `<span class="badge badge-cyan">Concluído ✓</span>` : ''}
      </div>

      ${!sched.isOff && sched.split ? `
        <h2 class="workout-hero-title">${esc(sched.split.name)}</h2>
        <div class="workout-hero-sub">
          ${plural(todayExercises.length, 'exercício', 'exercícios')} · ${todayTotalSets} séries
        </div>
        <div class="workout-hero-actions">
          <button type="button" class="btn btn-primary workout-start-cta" data-action="workout-start-today">
            ${icon('play', 14)} Começar Treino
          </button>
          <button type="button" class="btn btn-ghost workout-open-list-btn" data-action="workout-open-card" data-loc="${esc(sched.loc)}" data-sid="${esc(sched.split.id)}">
            Ver exercícios
          </button>
        </div>
      ` : `
        <h2 class="workout-hero-title">Dia de Descanso</h2>
        <div class="workout-hero-sub">Recuperação ativa — ou escolha qualquer treino abaixo.</div>
        <div class="workout-hero-actions">
          <button type="button" class="btn btn-primary workout-start-cta" data-action="workout-open-stretch">
            ${icon('play', 14)} Fazer Alongamento
          </button>
        </div>
      `}
    </section>

    <!-- TREINOS EM CARDS COM CAPAS -->
    <section class="panel page-workout-panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Biblioteca de Treinos</div>
          <div class="sec-title">Seus Treinos</div>
        </div>
        <button type="button" class="btn btn-xs btn-cyan" data-action="split-add">+ Novo</button>
      </div>

      <div class="workout-cover-grid">
        ${allCards.map(({ locKey, split }, idx) => {
          const theme = getCoverTheme(split, idx);
          const isToday = !sched.isOff && sched.loc === locKey && sched.split?.id === split.id;
          const parts = String(split.name || '').split('—');
          const shortTitle = parts[0].trim();
          const focusTitle = parts[1] ? parts[1].trim() : Array.from(new Set((split.exercises || []).map(e => shortGroupLabel(e.group)).filter(Boolean))).slice(0, 3).join(', ');
          const doneToday = (split.exercises || []).filter(ex => isExerciseDoneToday(ex.id)).length;
          const totalEx = (split.exercises || []).length;

          return `
            <button
              type="button"
              class="workout-cover-card ${isToday ? 'is-today' : ''}"
              data-action="workout-open-card"
              data-loc="${esc(locKey)}"
              data-sid="${esc(split.id)}"
            >
              <div class="workout-cover-art" style="background:${theme.glow}, ${theme.bg}">
                <span class="workout-cover-ico" style="color:${theme.accent}">${icon('dumbbell', 22)}</span>
                <span class="workout-cover-badge" style="color:${theme.accent}">${isToday ? 'HOJE' : esc(theme.tag)}</span>
              </div>
              <div class="workout-cover-body">
                <div class="workout-cover-title">${esc(shortTitle)}</div>
                <div class="workout-cover-focus">${esc(focusTitle || 'Treino livre')}</div>
                <div class="workout-cover-meta">
                  <span>${plural(totalEx, 'exercício', 'exercícios')}</span>
                  ${doneToday > 0 ? `<span class="primary">${doneToday}/${totalEx}</span>` : ''}
                </div>
              </div>
            </button>
          `;
        }).join('')}

        <!-- CARD COM CAPA: ALONGAMENTOS & MOBILIDADE -->
        <button
          type="button"
          class="workout-cover-card"
          data-action="workout-open-stretch"
        >
          <div class="workout-cover-art" style="background:${COVER_THEMES[3].glow}, ${COVER_THEMES[3].bg}">
            <span class="workout-cover-ico" style="color:${COVER_THEMES[3].accent}">${icon('activity', 22)}</span>
            <span class="workout-cover-badge" style="color:${COVER_THEMES[3].accent}">MOBILIDADE</span>
          </div>
          <div class="workout-cover-body">
            <div class="workout-cover-title">Alongamentos</div>
            <div class="workout-cover-focus">Pré-treino & Relaxamento</div>
            <div class="workout-cover-meta">
              <span>${plural(stretchCount, 'movimento', 'movimentos')}</span>
            </div>
          </div>
        </button>
      </div>
    </section>
  `;
}

/* -------------------- RENDER: TELA INTERNA DE UM TREINO (MENU DE EXERCÍCIOS COM GIFS VISÍVEIS) -------------------- */
function renderSplitDetailView(locKey, split) {
  const today = todayISO();
  const workoutDone = state.tracker.workoutDoneDate === today;
  const restActive = restTimer.sec > 0 || !!restTimer.id;
  const exercises = split.exercises || [];
  const exDoneCount = exercises.filter(ex => isExerciseDoneToday(ex.id)).length;
  const theme = getCoverTheme(split, 0);

  return `
    <section class="panel page-workout-panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row flex-1" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="workout-close-card" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div style="min-width:0">
            <div class="sec-kicker" id="workout-done-count">${exDoneCount}/${exercises.length} feitos</div>
            <div class="sec-title trunc-1">${esc(split.name)}</div>
          </div>
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-xs btn-cyan" data-action="open-ex-library">+ Exercício</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="workout-start-open">${icon('play', 11)} Começar</button>
          <button type="button" class="btn btn-icon" data-action="split-menu" data-loc="${esc(locKey)}" data-id="${esc(split.id)}" aria-label="Opções do treino">${icon('moreVert', 16)}</button>
        </div>
      </div>

      <!-- BARRA COMPACTA DE DESCANSO + CONCLUIR -->
      <div class="workout-rest-unified mb-3 ${restActive ? 'active' : ''}" style="border-color:color-mix(in srgb, ${theme.accent} 24%, var(--border-subtle))">
        <div class="row" style="gap:8px">
          <span class="tiny mono dim">DESCANSO</span>
          <strong class="workout-rest-clock ${restActive ? 'primary' : ''}" id="rest-val">${fmtTimer(restTimer.sec)}</strong>
        </div>
        <div class="row" style="gap:4px">
          ${restActive ? `
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="-15">−15s</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="15">+15s</button>
            <button type="button" class="btn btn-xs btn-rose" data-action="rest-stop">Parar</button>
          ` : `
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="60">60s</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="90">90s</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="120">2m</button>
            <button type="button" class="btn btn-xs ${workoutDone ? 'btn-cyan' : 'btn-ghost'}" data-action="workout-toggle-today">${workoutDone ? '✓' : 'Concluir'}</button>
          `}
        </div>
      </div>

      <!-- LISTA DE EXERCÍCIOS COM GIF/DEMO SEMPRE VISÍVEL + PT/EN -->
      <div class="ex-visual-list">
        ${exercises.map((ex, idx) => renderVisualExerciseCard(ex, idx, exercises.length, locKey, split.id)).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Treino vazio</div>
            <div class="empty-state-desc">Adicione exercícios da biblioteca com demonstrações em PT e EN.</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="open-ex-library">+ Abrir Biblioteca</button>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: ALONGAMENTOS COM DEMOS SEMPRE VISÍVEIS + PT/EN -------------------- */
function renderAlongamentoSubTab() {
  const stretch = state.workout.stretching;
  const stretchPool = EXERCISE_POOL.filter(p => p.env === 'alongamento');

  return `
    <section class="panel page-workout-panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="workout-close-card" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div style="min-width:0">
            <div class="sec-kicker">Mobilidade</div>
            <div class="sec-title">Alongamentos</div>
          </div>
        </div>
        <button type="button" class="btn btn-xs btn-cyan" data-action="str-routine-add">+ Rotina</button>
      </div>

      <div class="col" style="gap:16px">
        ${stretch.routines.map(rt => {
          const pickerOpen = state.ui.stretchPickerRoutineId === rt.id;
          return `
            <div class="col" style="gap:8px">
              <div class="between">
                <div style="min-width:0">
                  <strong class="small trunc-1">${esc(rt.name)}</strong>
                  <span class="tiny dim mono" style="margin-left:6px">${rt.items.length} mov.</span>
                </div>
                <div class="row" style="gap:4px;flex-shrink:0">
                  <button type="button" class="btn btn-xs btn-ghost" data-action="str-toggle-picker" data-rid="${esc(rt.id)}">${pickerOpen ? 'Fechar' : '+ Mov.'}</button>
                  <button type="button" class="btn btn-xs btn-primary" data-action="str-routine-run" data-id="${esc(rt.id)}">${icon('play', 11)} Seguir</button>
                </div>
              </div>

              <div class="ex-visual-list">
                ${rt.items.map(item => {
                  const nameEn = resolveNameEn(item);
                  return `
                    <article class="ex-visual-card">
                      <button type="button" class="ex-thumb-btn" data-action="str-item-demo" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}" aria-label="Ver ${esc(item.name)}">
                        ${renderExerciseThumb(item)}
                      </button>
                      <div class="ex-visual-body">
                        <div class="ex-visual-head">
                          <button type="button" class="ex-title-btn" data-action="str-item-demo" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}">
                            <span class="ex-name-pt">${esc(item.name)}</span>
                            ${nameEn ? `<span class="ex-name-en">${esc(nameEn)}</span>` : ''}
                          </button>
                        </div>
                        <div class="ex-visual-foot">
                          <div class="ex-meta-line"><span class="primary bold">${fmtDurationShort(item.durationSec)}</span></div>
                          <div class="row" style="gap:2px">
                            <button type="button" class="btn btn-icon ex-more-btn" data-action="str-item-edit" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}" aria-label="Editar">${icon('edit', 13)}</button>
                            <button type="button" class="btn btn-icon ex-more-btn danger" data-action="str-item-del" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}" aria-label="Apagar">${icon('trash', 13)}</button>
                          </div>
                        </div>
                      </div>
                    </article>
                  `;
                }).join('') || `<p class="tiny dim">Sem movimentos ainda.</p>`}
              </div>

              ${pickerOpen ? `
                <div class="col mt-1" style="padding:10px;background:var(--surface-0);border:1px solid var(--border-subtle);border-radius:var(--radius-md);gap:6px">
                  <div class="between mb-1">
                    <span class="tiny mono primary">CATÁLOGO DE ALONGAMENTOS</span>
                    <div class="row" style="gap:4px">
                      <button type="button" class="btn btn-xs btn-ghost" data-action="str-item-add" data-rid="${esc(rt.id)}">+ Manual</button>
                      <button type="button" class="btn btn-xs btn-rose" data-action="str-routine-del" data-id="${esc(rt.id)}">Excluir</button>
                    </div>
                  </div>
                  ${stretchPool.map(p => `
                    <div class="ex-lib-row">
                      <button type="button" class="ex-lib-thumb-btn" data-action="pool-demo" data-pid="${esc(p.id)}">${renderExerciseThumb(resolvePoolItem(p))}</button>
                      <div class="flex-1" style="min-width:0">
                        <div class="small bold trunc-1">${esc(p.name)}</div>
                        <div class="tiny dim trunc-1">${esc(p.nameEn)}</div>
                      </div>
                      <button type="button" class="btn btn-xs btn-primary" data-action="str-pick-from-pool" data-rid="${esc(rt.id)}" data-pid="${esc(p.id)}">+ Add</button>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

export function renderTreino() {
  const ctx = getOpenWorkoutContext();
  if (ctx?.locKey === 'alongamento') return renderAlongamentoSubTab();
  if (ctx?.split) return renderSplitDetailView(ctx.locKey, ctx.split);
  return renderWorkoutHub();
}

/* -------------------- BIBLIOTECA DE EXERCÍCIOS (COM GIFS SEMPRE VISÍVEIS + PT/EN) -------------------- */
function renderInlineCatalogItemsHtml() {
  const groupFilter = state.ui.poolGroupFilter || 'Todos';
  const query = (state.ui.poolSearch || '').trim().toLowerCase();

  const list = EXERCISE_POOL.filter(item =>
    item.env !== 'alongamento' &&
    (groupFilter === 'Todos' || item.group === groupFilter) &&
    (!query || `${item.name} ${item.nameEn} ${(item.aliases || []).join(' ')} ${item.group} ${item.enQuery}`.toLowerCase().includes(query))
  );

  const autoCreateBtn = query
    ? `
      <div class="card between" style="padding:9px 12px;border-color:var(--primary-line)">
        <div style="min-width:0">
          <div class="small bold primary trunc-1">Criar "${esc(state.ui.poolSearch.trim())}"</div>
          <div class="tiny muted">Busca demonstração online automaticamente.</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="ex-auto-create">${icon('sparkles', 12)} Criar</button>
      </div>
    `
    : '';

  if (!list.length) {
    return autoCreateBtn + `<p class="tiny muted">Nenhum exercício com esse filtro — crie acima ou no botão Manual.</p>`;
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

        <div class="col" id="pool-inline-list" style="gap:7px;max-height:54vh;overflow-y:auto">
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
  const curTone = split?.coverTone || 'emerald';
  openModal(
    split ? 'Editar Treino' : 'Novo Treino',
    `
      <div class="field">
        <label class="label">Nome do Treino</label>
        <input class="input" id="fsp-n" value="${esc(split ? split.name : '')}" placeholder="Ex: Treino D — Braços e Ombros">
      </div>
      <div class="field mb-0">
        <label class="label">Cor da Capa</label>
        <div class="row-wrap" style="gap:8px">
          ${COVER_THEMES.map(t => `
            <button type="button" class="btn btn-xs ${curTone === t.id ? 'btn-primary' : 'btn-ghost'}" data-fsp-tone="${t.id}" style="gap:6px">
              <span style="width:10px;height:10px;border-radius:50%;background:${t.accent};display:inline-block"></span>
              ${t.tag}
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
      const targetLoc = locKey || 'academia';
      state.workout.locations[targetLoc] = state.workout.locations[targetLoc] || { rules: '', splits: [] };
      const id = uid('sp');
      state.workout.locations[targetLoc].splits.push({ id, name, coverTone, exercises: [] });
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
        <label class="label">URL de GIF / Imagem</label>
        <div class="row">
          <input class="input flex-1" id="fex-mu" value="${esc(exercise ? exercise.mediaUrl : '')}" placeholder="https://...gif">
          <button type="button" class="btn btn-xs btn-cyan" id="fex-refetch">Buscar</button>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fex-save">Salvar</button>`
  );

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
      mediaUrl: document.getElementById('fex-mu').value.trim()
    };
    if (exercise && exercise.id) Object.assign(exercise, payload);
    else split.exercises.push({ id: uid('ex'), load: '', fdbId: '', history: [], ...payload });
    saveState();
    closeModal();
    render();
  };
}

function openLoadLogModal(exercise, render) {
  openModal(
    `Carga — ${exercise.name}`,
    `
      <div class="grid-2">
        <div class="field mb-0"><label class="label">Carga</label><input class="input" id="fl-c" value="${esc(exercise.load || '')}" placeholder="Ex: 22kg"></div>
        <div class="field mb-0"><label class="label">Reps feitas</label><input class="input" id="fl-r" value="${esc(exercise.reps || '')}" placeholder="Ex: 10"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fl-save">Registrar</button>`
  );
  document.getElementById('fl-save').onclick = () => {
    exercise.load = document.getElementById('fl-c').value.trim();
    exercise.history = exercise.history || [];
    exercise.history.push({ id: uid('h'), date: todayISO(), load: exercise.load, reps: document.getElementById('fl-r').value.trim() });
    saveState();
    closeModal();
    render();
    toast('Carga salva!', 'emerald');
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
      <div class="grid-2">
        <div class="field"><label class="label">Duração (s)</label><input class="input" type="number" min="5" id="fsi-s" value="${esc(item ? item.durationSec : 45)}"></div>
        <div class="field"><label class="label">URL GIF / Imagem</label><input class="input" id="fsi-m" value="${esc(item ? item.mediaUrl : '')}"></div>
      </div>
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
      mediaUrl: document.getElementById('fsi-m').value.trim(),
      note: document.getElementById('fsi-no').value.trim(),
      demoKey: item?.demoKey || 'stretch'
    };
    if (item) Object.assign(item, payload);
    else rt.items.push({ id: uid('si'), fdbId: '', ...payload });
    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'workout-open-card': (el, render) => {
    state.ui.openWorkoutLoc = el.dataset.loc || 'academia';
    state.ui.openWorkoutSplitId = el.dataset.sid || '';
    playSfx('click');
    render();
  },
  'workout-open-stretch': (_, render) => {
    state.ui.openWorkoutLoc = 'alongamento';
    state.ui.openWorkoutSplitId = 'alongamento';
    playSfx('click');
    render();
  },
  'workout-close-card': (_, render) => {
    state.ui.openWorkoutLoc = '';
    state.ui.openWorkoutSplitId = '';
    playSfx('click');
    render();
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
    haptic(state.tracker.workoutDoneDate ? 'success' : 'light');
    playSfx(state.tracker.workoutDoneDate ? 'complete' : 'uncheck');
    saveState();
    render();
  },
  'split-menu': (el, render) => {
    const locKey = el.dataset.loc || 'academia';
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
        { label: 'Editar nome e capa', iconHtml: icon('edit', 15), onClick: () => openSplitModal(locKey, split, render) },
        { label: 'Novo exercício manual', iconHtml: icon('plus', 15), onClick: () => openExerciseModal(split, null, render) },
        {
          label: 'Excluir treino',
          iconHtml: icon('trash', 15),
          tone: 'danger',
          onClick: () => {
            confirmModal('Excluir Treino', 'Remover este treino e seus exercícios?', () => {
              const loc = state.workout.locations[locKey];
              if (loc) loc.splits = loc.splits.filter(s => s.id !== split.id);
              state.ui.openWorkoutLoc = '';
              state.ui.openWorkoutSplitId = '';
              saveState();
              render();
            });
          }
        }
      ]
    });
  },
  'split-add': (_, render) => openSplitModal('academia', null, render),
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
    haptic(next ? 'success' : 'light');
    playSfx(next ? 'check' : 'uncheck');
    saveState();

    if (next && Number(ex.restSec) > 0) {
      startRest(Number(ex.restSec));
      render();
      return;
    }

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
      cntEl.textContent = `${doneCnt}/${split.exercises.length} feitos`;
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
        { label: 'Trocar GIF / Imagem', iconHtml: icon('refresh', 15), tone: 'accent', onClick: () => openRefetchMediaModal(ex.name, resolveNameEn(ex) || ex.name, (url) => { ex.mediaUrl = url; saveState(); render(); }) },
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
  'str-routine-del': (el, render) => confirmModal('Excluir Rotina', 'Remover esta rotina?', () => { state.workout.stretching.routines = state.workout.stretching.routines.filter(r => r.id !== el.dataset.id); saveState(); render(); }),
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
  'str-item-del': (el, render) => { const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid); if (!rt) return; rt.items = rt.items.filter(i => i.id !== el.dataset.id); saveState(); render(); },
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
  if (act !== 'pool-search') return false;
  state.ui.poolSearch = el.value;
  const list = document.getElementById('pool-inline-list');
  if (list) list.innerHTML = renderInlineCatalogItemsHtml();
  return true;
}
