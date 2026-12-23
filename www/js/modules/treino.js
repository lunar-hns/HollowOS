import { state, saveState } from '../state.js';
import { DAYS_PT, uid, esc, safeHref, todayISO, todayDayPT, fmtShortDate, fmtTimer, fmtDurationShort, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { restTimer, startRest, adjustRest, stopRest } from '../services/timer.js';
import { startCustomSession, MIND_GUIDES_HTML } from '../services/session.js';
import { DEMO_KEYS, renderExerciseDemoBlock, getDemoMeta, upgradeExerciseGifInDom } from '../services/exerciseDemos.js';
import { EXERCISE_POOL, searchExerciseMediaOnline } from '../services/exercisePool.js';
import { hasGeminiKey, callGeminiAPI } from '../services/ai.js';
import { playSfx } from '../services/sound.js';
import {
  GUIDED_MEDITATIONS,
  BLOCK_TYPE_LABELS,
  getTodayScheduledWorkout,
  buildBodyMindSteps
} from '../services/sessionBuilders.js';
import { tabGearButton } from '../services/tabConfig.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';

const LOC_KEYS = ['academia', 'casa', 'praca'];
const LOC_META = {
  academia: { label: 'Academia', short: 'Academia', tag: 'Força & Hipertrofia' },
  casa: { label: 'Casa', short: 'Casa', tag: 'Sem Equipamentos' },
  praca: { label: 'Praça', short: 'Praça', tag: 'Calistenia' }
};

function ensureWorkoutModalities() {
  state.workout = state.workout || {};
  state.workout.locations = state.workout.locations || {};
  if (!Array.isArray(state.workout.modalities) || !state.workout.modalities.length) {
    state.workout.modalities = [
      { id: 'academia', name: 'Academia', kind: 'strength', desc: 'Musculação e força', locKey: 'academia' },
      { id: 'alongamento', name: 'Alongamentos', kind: 'stretch', desc: 'Mobilidade e flexibilidade' }
    ];
  }
  return state.workout.modalities;
}

function getLocationMeta(key) {
  const mod = ensureWorkoutModalities().find(m => m.id === key || m.locKey === key);
  if (mod) return { label: mod.name, short: mod.name, tag: mod.desc || 'Treino' };
  return LOC_META[key] || { label: key, short: key, tag: 'Treino' };
}

const POOL_GROUPS = [
  'Todos', 'Peitoral', 'Costas', 'Ombro', 'Bíceps', 'Tríceps',
  'Quadríceps', 'Posterior', 'Panturrilha', 'Core'
];

function getCurrentLocation() {
  const mods = ensureWorkoutModalities();
  const key = state.ui.activeWorkoutLoc || 'academia';
  if (!state.workout.locations[key]) {
    const firstStrength = mods.find(m => m.kind === 'strength');
    const fallback = firstStrength?.locKey || 'academia';
    state.workout.locations[fallback] = state.workout.locations[fallback] || { rules: '', splits: [] };
    return { key: fallback, data: state.workout.locations[fallback] };
  }
  return { key, data: state.workout.locations[key] };
}

function getActiveSplit(locKey = null) {
  const key = locKey || getCurrentLocation().key;
  const splits = state.workout.locations[key]?.splits || [];
  const activeId = state.ui.activeSplitIds?.[key];
  return splits.find(s => s.id === activeId) || splits[0] || null;
}

function resolvePoolItem(poolItem) {
  const override = state.workout.poolMediaOverrides?.[poolItem.id];
  return override ? { ...poolItem, mediaUrl: override } : poolItem;
}

function inferMuscleGroup(name) {
  const n = String(name || '').toLowerCase();
  if (/supino|peito|crucifixo|cross|flexão|paralela|dip/.test(n)) return 'Peitoral';
  if (/puxada|pulley frente|remada|barra fixa|pull-up|chin-up|serrote/.test(n)) return 'Costas';
  if (/ombro|desenvolv|elevação|face pull|pike/.test(n)) return 'Ombro';
  if (/rosca|bíceps/.test(n)) return 'Bíceps';
  if (/tríceps|testa|francês|corda/.test(n)) return 'Tríceps';
  if (/agach|leg press|extensora|afundo|avanço|búlgaro|pistol/.test(n)) return 'Quadríceps';
  if (/flexora|stiff|glúteo|pélvica|ponte|posterior/.test(n)) return 'Posterior';
  if (/panturrilha/.test(n)) return 'Panturrilha';
  if (/prancha|abdom|core|hanging|escalador/.test(n)) return 'Core';
  return 'Geral';
}

/* -------------------- MODAL: REBUSCAR OUTRA IMAGEM / GIF ONLINE -------------------- */
export function openRefetchMediaModal(itemLabel, currentQuery, onSelectUrl) {
  openModal(
    `Trocar imagem/GIF — ${itemLabel}`,
    `
      <div class="col">
        <p class="tiny muted">Busca GIFs animados gratuitos (ExerciseDB) e fotos passo-a-passo (Free Exercise DB).</p>
        <div class="row">
          <input class="input flex-1" id="rfm-q" value="${esc(currentQuery || itemLabel)}" placeholder="Ex: bench press, squat, pullup, stretch">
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
      listEl.innerHTML = `<p class="tiny amber">Nenhuma imagem encontrada para "${esc(q)}". Tente um termo em inglês (ex: "bench press", "squat", "lat pulldown", "stretch").</p>`;
      return;
    }

    listEl.innerHTML = candidates.map((cand, idx) => `
      <div class="card col" style="gap:6px;padding:8px">
        <div class="demo-frame compact" style="min-height:84px">
          <img src="${esc(cand.url)}" alt="${esc(cand.title)}" class="demo-img" style="max-height:100px" loading="lazy" onerror="this.style.opacity='0.2'">
        </div>
        <div class="tiny bold" style="text-transform:capitalize">${esc(cand.title)}</div>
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
  let group = inferMuscleGroup(cleanName);
  let note = 'Execute com controle na fase excêntrica e postura firme.';

  try {
    const mediaResults = await searchExerciseMediaOnline(cleanName);
    if (mediaResults.length) mediaUrl = mediaResults[0].url;
  } catch (err) {}

  if (hasGeminiKey()) {
    try {
      const aiData = await callGeminiAPI(
        `Para o exercício "${cleanName}", responda APENAS JSON válido em português: {"group":"Grupo muscular curto","note":"1 frase técnica curta de execução correta","enQuery":"nome em ingles"}`,
        { expectJson: true }
      );
      if (aiData?.group) group = aiData.group;
      if (aiData?.note) note = aiData.note;
      if (!mediaUrl && aiData?.enQuery) {
        const res2 = await searchExerciseMediaOnline(aiData.enQuery);
        if (res2.length) mediaUrl = res2[0].url;
      }
    } catch (err) {}
  }

  split.exercises.push({
    id: uid('ex'),
    name: cleanName,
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
  toast(mediaUrl ? `"${cleanName}" criado com GIF/imagem!` : `"${cleanName}" criado!`, 'emerald');
}

/* -------------------- CONFIGURADOR PESSOAL DA SESSÃO CORPO & MENTE -------------------- */
function buildAllSplitOptionsFlat() {
  const opts = [];
  LOC_KEYS.forEach(loc => {
    (state.workout.locations[loc]?.splits || []).forEach(sp => {
      opts.push({ value: `${loc}::${sp.id}`, label: `${LOC_META[loc].short} — ${sp.name}`, loc, splitId: sp.id });
    });
  });
  return opts;
}

export function openWorkoutWizardModal() {
  const mind = state.workout.mind;
  const stretch = state.workout.stretching;
  const todaySched = getTodayScheduledWorkout();

  if (!Array.isArray(state.workout.sessionTemplate) || !state.workout.sessionTemplate.length) {
    state.workout.sessionTemplate = [
      { id: 'blk_breath', type: 'breathing', enabled: true, refId: mind.breathingPatterns[0]?.id || '' },
      { id: 'blk_med', type: 'meditation_guided', enabled: false, refId: GUIDED_MEDITATIONS[0].id },
      { id: 'blk_str', type: 'stretch_routine', enabled: true, refId: stretch.routines[0]?.id || '' },
      { id: 'blk_wrk', type: 'workout_auto', enabled: true, loc: 'auto', splitId: '' }
    ];
  }

  const renderTemplateModalBody = () => {
    const body = document.getElementById('modal-body');
    if (!body) return;
    const blocks = state.workout.sessionTemplate;
    const allSplits = buildAllSplitOptionsFlat();

    const renderBlockSelector = (blk, idx) => {
      if (blk.type === 'breathing') {
        const list = mind.breathingPatterns || [];
        return `<select class="select tiny" style="padding:4px 7px" data-tpl-ref="${idx}">${list.map(p => `<option value="${esc(p.id)}" ${blk.refId === p.id ? 'selected' : ''}>${esc(p.name)} (${p.cycles}×)</option>`).join('')}</select>`;
      }
      if (blk.type === 'meditation_guided') {
        return `<select class="select tiny" style="padding:4px 7px" data-tpl-ref="${idx}">${GUIDED_MEDITATIONS.map(m => `<option value="${esc(m.id)}" ${blk.refId === m.id ? 'selected' : ''}>${esc(m.name)} (${m.durationMin}m)</option>`).join('')}</select>`;
      }
      if (blk.type === 'meditation_video') {
        const list = mind.meditationLinks || [];
        return list.length
          ? `<select class="select tiny" style="padding:4px 7px" data-tpl-ref="${idx}">${list.map(v => `<option value="${esc(v.id)}" ${blk.refId === v.id ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}</select>`
          : `<span class="tiny dim">Sem vídeos cadastrados</span>`;
      }
      if (blk.type === 'stretch_routine') {
        const list = stretch.routines || [];
        return `<select class="select tiny" style="padding:4px 7px" data-tpl-ref="${idx}">${list.map(r => `<option value="${esc(r.id)}" ${blk.refId === r.id ? 'selected' : ''}>${esc(r.name)} (${r.items.length})</option>`).join('')}</select>`;
      }
      if (blk.type === 'stretch_video') {
        const list = stretch.playlists || [];
        return list.length
          ? `<select class="select tiny" style="padding:4px 7px" data-tpl-ref="${idx}">${list.map(p => `<option value="${esc(p.id)}" ${blk.refId === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select>`
          : `<span class="tiny dim">Sem playlists cadastradas</span>`;
      }
      if (blk.type === 'workout_auto') {
        const curVal = blk.loc === 'auto' ? 'auto' : `${blk.loc}::${blk.splitId}`;
        const autoLbl = todaySched.isOff
          ? `Automático do dia (${todaySched.day}: Descanso)`
          : `Automático do dia (${todaySched.day}: ${LOC_META[todaySched.loc].short} · ${todaySched.split.name.split('—')[0].trim()})`;
        return `
          <select class="select tiny" style="padding:4px 7px" data-tpl-wrk="${idx}">
            <option value="auto" ${curVal === 'auto' ? 'selected' : ''}>${esc(autoLbl)}</option>
            ${allSplits.map(o => `<option value="${esc(o.value)}" ${curVal === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>
        `;
      }
      return `<span class="tiny dim">Cronômetro livre + guia de calma</span>`;
    };

    body.innerHTML = `
      <div class="col">
        <div class="card" style="border-color:var(--primary-line);background:var(--primary-soft)">
          <div class="tiny bold primary">Monte sua ordem pessoal — igual a uma rotina</div>
          <div class="tiny muted">Ative, desative ou reordene (↑ ↓) os blocos na ordem que funciona melhor pra você. Sua ordem fica salva!</div>
        </div>

        <div class="col" style="gap:6px">
          ${blocks.map((blk, idx) => `
            <div class="tpl-row ${blk.enabled === false ? 'off' : ''}">
              <button type="button" class="chk ${blk.enabled !== false ? 'on' : ''}" data-tpl-toggle="${idx}" aria-label="Ativar ou desativar bloco">${blk.enabled !== false ? '✓' : ''}</button>
              <div class="flex-1 col" style="gap:4px;min-width:0">
                <div class="tiny bold">${idx + 1}. ${esc(BLOCK_TYPE_LABELS[blk.type] || blk.type)}</div>
                ${renderBlockSelector(blk, idx)}
              </div>
              <div class="row" style="gap:2px;flex-shrink:0">
                <button type="button" class="btn btn-icon" data-tpl-move="${idx}" data-dir="-1" aria-label="Subir">↑</button>
                <button type="button" class="btn btn-icon" data-tpl-move="${idx}" data-dir="1" aria-label="Descer">↓</button>
                <button type="button" class="btn btn-icon danger" data-tpl-del="${idx}" aria-label="Remover">✕</button>
              </div>
            </div>
          `).join('') || `<p class="tiny muted">Adicione pelo menos um bloco abaixo.</p>`}
        </div>

        <div class="row" style="gap:6px">
          <select class="select flex-1 tiny" id="tpl-add-type" style="padding:6px 8px">
            ${Object.entries(BLOCK_TYPE_LABELS).map(([k, lbl]) => `<option value="${k}">+ Adicionar: ${lbl}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-xs btn-cyan" id="tpl-add-btn">+ Bloco</button>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-tpl-toggle]').forEach(btn => {
      btn.onclick = () => {
        const b = blocks[Number(btn.dataset.tplToggle)];
        if (!b) return;
        b.enabled = b.enabled === false;
        saveState();
        playSfx('click');
        renderTemplateModalBody();
      };
    });

    body.querySelectorAll('[data-tpl-move]').forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.tplMove);
        const j = i + Number(btn.dataset.dir);
        if (j < 0 || j >= blocks.length) return;
        const [moved] = blocks.splice(i, 1);
        blocks.splice(j, 0, moved);
        saveState();
        playSfx('click');
        renderTemplateModalBody();
      };
    });

    body.querySelectorAll('[data-tpl-del]').forEach(btn => {
      btn.onclick = () => {
        blocks.splice(Number(btn.dataset.tplDel), 1);
        saveState();
        renderTemplateModalBody();
      };
    });

    body.querySelectorAll('[data-tpl-ref]').forEach(sel => {
      sel.onchange = () => {
        const b = blocks[Number(sel.dataset.tplRef)];
        if (b) { b.refId = sel.value; saveState(); }
      };
    });

    body.querySelectorAll('[data-tpl-wrk]').forEach(sel => {
      sel.onchange = () => {
        const b = blocks[Number(sel.dataset.tplWrk)];
        if (!b) return;
        if (sel.value === 'auto') {
          b.loc = 'auto';
          b.splitId = '';
        } else {
          const [loc, spId] = sel.value.split('::');
          b.loc = loc;
          b.splitId = spId;
        }
        saveState();
      };
    });

    const addBtn = document.getElementById('tpl-add-btn');
    if (addBtn) {
      addBtn.onclick = () => {
        const type = document.getElementById('tpl-add-type')?.value || 'breathing';
        const newBlk = { id: uid('blk'), type, enabled: true, refId: '', loc: 'auto', splitId: '' };
        if (type === 'breathing') newBlk.refId = mind.breathingPatterns[0]?.id || '';
        if (type === 'meditation_guided') newBlk.refId = GUIDED_MEDITATIONS[0].id;
        if (type === 'stretch_routine') newBlk.refId = stretch.routines[0]?.id || '';
        blocks.push(newBlk);
        saveState();
        playSfx('pop');
        renderTemplateModalBody();
      };
    }
  };

  openModal(
    'Sessão Corpo & Mente — Sua Ordem',
    `<div id="wiz-placeholder"></div>`,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Salvar & Fechar</button>
      <button type="button" class="btn btn-primary" id="wiz-launch">${icon('play', 12)} Iniciar Agora</button>
    `
  );
  renderTemplateModalBody();

  document.getElementById('wiz-launch').onclick = () => {
    saveState();
    const steps = buildBodyMindSteps();
    if (!steps.length) {
      return toast('Ative pelo menos um bloco (ou hoje está marcado como Descanso na Agenda).', 'amber');
    }
    closeModal();
    startCustomSession({ mode: 'workout', refId: 'body_mind', title: 'Corpo & Mente', steps });
  };
}

function launchDirectSplit(locKey, split) {
  if (!split || !split.exercises.length) return toast('Este treino não tem exercícios ainda.', 'amber');
  startCustomSession({
    mode: 'workout',
    refId: split.id,
    title: `${LOC_META[locKey].short} · ${split.name}`,
    steps: split.exercises.map(ex => ({
      id: ex.id, kind: 'exercise', badge: `${LOC_META[locKey].short} · ${split.name}`,
      title: ex.name, rawName: ex.name,
      subtitle: `${ex.sets}× ${ex.reps}${ex.restSec ? ` · descanso ${ex.restSec}s` : ' · descanso por percepção'}`,
      note: ex.note, load: ex.load,
      demoKey: ex.demoKey, mediaUrl: ex.mediaUrl, demoItem: ex, durationSec: 0
    }))
  });
}

/* -------------------- RENDER: HUB PRINCIPAL DE TREINO (ZERO SUB-ABAS REPETIDAS) -------------------- */
function renderWorkoutHub() {
  const today = todayISO();
  const workoutDone = state.tracker.workoutDoneDate === today;
  const sched = getTodayScheduledWorkout();
  const restActive = restTimer.sec > 0 || !!restTimer.id;
  const exercises = !sched.isOff && sched.split ? sched.split.exercises : [];
  const exDoneCount = exercises.filter(ex => isExerciseDoneToday(ex.id)).length;
  const totalSets = exercises.reduce((sum, ex) => sum + (Number(ex.sets) || 0), 0);
  const modalities = ensureWorkoutModalities();
  const schedLocName = sched.loc ? getLocationMeta(sched.loc).short : '';

  return `
    <!-- TREINO DE HOJE -->
    <section class="panel panel-hero page-workout-panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">${sched.day} · Treino</div>
          <div class="sec-title">
            ${sched.isOff ? 'Dia de Descanso' : `${esc(schedLocName)} · ${esc(sched.split.name)}`}
          </div>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs ${workoutDone ? 'btn-cyan' : 'btn-ghost'}" data-action="workout-toggle-today">${workoutDone ? '✓ Feito' : 'Concluir'}</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="workout-run-flow">${icon('play', 12)} Iniciar</button>
        </div>
      </div>

      ${!sched.isOff && sched.split ? `
        <div class="workout-stat-strip mb-3">
          <div class="workout-stat-box">
            <span class="tiny mono dim">FEITOS</span>
            <strong class="mono primary">${exDoneCount}/${exercises.length}</strong>
          </div>
          <div class="workout-stat-box">
            <span class="tiny mono dim">SÉRIES</span>
            <strong class="mono">${totalSets}</strong>
          </div>
          <div class="workout-stat-box">
            <span class="tiny mono dim">DESCANSO</span>
            <strong class="mono ${restActive ? 'primary' : ''}" id="rest-val" style="font-variant-numeric:tabular-nums">${fmtTimer(restTimer.sec)}</strong>
          </div>
        </div>

        <div class="rest-quick-bar mb-3">
          <div class="row" style="gap:6px">
            ${restActive ? `
              <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="-15">−15s</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="15">+15s</button>
              <button type="button" class="btn btn-xs btn-rose" data-action="rest-stop">Parar</button>
            ` : `<span class="tiny mono dim">DESCANSO</span>`}
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="60">60s</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="90">90s</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="120">2m</button>
          </div>
        </div>

        <div class="list-stack">
          ${exercises.map((ex, idx) => renderExerciseRow(ex, idx, true)).join('')}
        </div>
      ` : `
        <p class="small muted">Nenhum treino agendado para hoje — escolha qualquer modalidade abaixo para treinar ou alongar.</p>
      `}
    </section>

    <!-- HUB DE MODALIDADES (CARDS CRIÁVEIS PELO USUÁRIO) -->
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Suas modalidades</div>
          <div class="sec-title">Treinos & Mobilidade</div>
        </div>
        <div class="row" style="gap:4px">
          <button type="button" class="btn btn-icon" data-action="workout-wizard" aria-label="Ordem da sessão" title="Ordem da sessão">${icon('sliders', 15)}</button>
          <button type="button" class="btn btn-xs btn-cyan" data-action="modality-add">+ Modalidade</button>
        </div>
      </div>

      <div class="hub-card-grid">
        ${modalities.map(mod => {
          if (mod.kind === 'stretch') {
            const rtCount = (state.workout?.stretching?.routines || []).length;
            return `
              <button type="button" class="modality-card" data-action="modality-open" data-mid="${esc(mod.id)}">
                <div class="between">
                  <span class="hub-tile-ico">${icon('activity', 17)}</span>
                  <span class="dim">${icon('chevronRight', 15)}</span>
                </div>
                <strong class="small" style="font-size:15px">${esc(mod.name)}</strong>
                <span class="tiny muted">${rtCount} ${rtCount === 1 ? 'rotina' : 'rotinas'} de mobilidade</span>
              </button>
            `;
          }
          const loc = state.workout.locations?.[mod.locKey || mod.id] || { splits: [] };
          const splitsCount = (loc.splits || []).length;
          const exCount = (loc.splits || []).reduce((s, sp) => s + (sp.exercises?.length || 0), 0);
          return `
            <button type="button" class="modality-card" data-action="modality-open" data-mid="${esc(mod.id)}">
              <div class="between">
                <span class="hub-tile-ico">${icon('dumbbell', 17)}</span>
                <span class="dim">${icon('chevronRight', 15)}</span>
              </div>
              <strong class="small" style="font-size:15px">${esc(mod.name)}</strong>
              <span class="tiny muted">${splitsCount} ${splitsCount === 1 ? 'treino' : 'treinos'} · ${exCount} exerc.</span>
            </button>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

/* -------------------- SELETOR INLINE DE EXERCÍCIOS PRÉ-CONFIGURADOS -------------------- */
function renderInlineCatalogItemsHtml(locKey) {
  const groupFilter = state.ui.poolGroupFilter || 'Todos';
  const query = (state.ui.poolSearch || '').trim().toLowerCase();
  const envFilter = state.ui.poolEnvFilter === 'Todos' ? 'Todos' : locKey;

  const list = EXERCISE_POOL.filter(item =>
    item.env !== 'alongamento' &&
    (envFilter === 'Todos' || item.env === envFilter) &&
    (groupFilter === 'Todos' || item.group === groupFilter) &&
    (!query || `${item.name} ${item.group} ${item.enQuery}`.toLowerCase().includes(query))
  );

  const autoCreateBtn = query
    ? `
      <div class="card between" style="padding:9px 12px;border-color:var(--primary-line)">
        <div>
          <div class="small bold primary">Criar "${esc(state.ui.poolSearch.trim())}" automaticamente</div>
          <div class="tiny muted">Busca GIF gratuito online e preenche grupo muscular automaticamente.</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="ex-auto-create">${icon('sparkles', 12)} Criar</button>
      </div>
    `
    : '';

  if (!list.length) {
    return autoCreateBtn + `<p class="tiny muted">Nenhum pré-configurado com esse filtro — crie automaticamente acima ou no botão Manual.</p>`;
  }

  return (
    autoCreateBtn +
    list.slice(0, 18).map(raw => {
      const item = resolvePoolItem(raw);
      return `
        <div class="ex-catalog-row">
          <div class="flex-1" style="min-width:0">
            <div class="small bold" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(item.name)}</div>
            <div class="tiny dim mono">${esc(item.group)} · ${esc(item.env)}</div>
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="btn btn-xs btn-ghost" data-action="pool-demo" data-pid="${esc(item.id)}" title="Ver GIF">GIF</button>
            <button type="button" class="btn btn-xs btn-primary" data-action="ex-pick-from-pool" data-pid="${esc(item.id)}">+ Add</button>
          </div>
        </div>
      `;
    }).join('')
  );
}

function renderInlineExercisePicker(locKey) {
  const groupFilter = state.ui.poolGroupFilter || 'Todos';
  const showAllLocs = state.ui.poolEnvFilter === 'Todos';

  return `
    <div class="card col mt-2" style="border-color:var(--primary-line);padding:12px">
      <div class="between">
        <strong class="small primary">Adicionar exercício pré-configurado</strong>
        <div class="row" style="gap:4px">
          <button type="button" class="btn btn-xs btn-ghost" data-action="ex-add">+ Manual</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="toggle-ex-picker">Fechar ✕</button>
        </div>
      </div>

      <div class="row">
        <input
          class="input flex-1"
          id="pool-search-inp"
          placeholder="Buscar exercício ou digitar um novo para criar automático..."
          value="${esc(state.ui.poolSearch || '')}"
          data-action="pool-search"
        >
        <button type="button" class="btn btn-xs ${showAllLocs ? 'btn-cyan' : 'btn-ghost'}" data-action="pool-toggle-all-locs" title="Filtrar só deste local ou mostrar todos">
          ${showAllLocs ? 'Todos locais' : `Só ${LOC_META[locKey].short}`}
        </button>
      </div>

      <div class="row-wrap" style="gap:4px">
        ${POOL_GROUPS.map(g => `
          <button type="button" class="btn btn-xs ${groupFilter === g ? 'btn-cyan' : 'btn-ghost'}" data-action="pool-group" data-group="${g}">${g}</button>
        `).join('')}
      </div>

      <div class="col" id="pool-inline-list" style="gap:6px;max-height:280px;overflow-y:auto">
        ${renderInlineCatalogItemsHtml(locKey)}
      </div>
    </div>
  `;
}

/* -------------------- RENDER: EXERCÍCIO ESTILO HEVY / STRONG (2 LINHAS + SWIPE) -------------------- */
function renderExerciseRow(ex, idx, checkable = false) {
  const done = checkable && isExerciseDoneToday(ex.id);
  const metaParts = [
    `<span class="primary">${ex.sets}× ${esc(ex.reps || 'livre')}</span>`,
    ex.load ? `<span>${esc(ex.load)}</span>` : '',
    ex.group ? `<span class="dim">${esc(ex.group)}</span>` : '',
    ex.restSec ? `<span class="dim">${ex.restSec}s</span>` : ''
  ].filter(Boolean).join('<span class="dim">·</span>');

  const leadingHtml = checkable
    ? `<button type="button" class="chk ${done ? 'on' : ''}" data-action="ex-check-today" data-id="${esc(ex.id)}" aria-label="Marcar ${esc(ex.name)}" aria-pressed="${done}">${done ? '✓' : ''}</button>`
    : `<span class="mono tiny dim" style="width:22px;text-align:center">${String(idx + 1).padStart(2, '0')}</span>`;

  return renderSwipeRow({
    id: ex.id,
    cls: done ? 'is-done' : '',
    surfaceAttrs: `data-action="ex-demo" data-id="${esc(ex.id)}" role="button" tabindex="0"`,
    leadingHtml,
    titleHtml: esc(ex.name),
    metaHtml: metaParts,
    trailingHtml: `
      <button type="button" class="btn btn-xs btn-ghost ex-load-pill" data-action="ex-log" data-id="${esc(ex.id)}" title="Registrar carga">${ex.load ? esc(ex.load) : '+kg'}</button>
    `,
    rightSwipe: checkable
      ? {
          label: done ? 'Desfazer' : 'Feito',
          ico: 'check',
          tone: 'accent',
          action: 'ex-check-today',
          attrs: { id: ex.id }
        }
      : {
          label: 'Carga',
          ico: 'dumbbell',
          tone: 'accent',
          action: 'ex-log',
          attrs: { id: ex.id }
        },
    leftActions: [
      {
        label: 'GIF',
        ico: 'play',
        tone: 'neutral',
        action: 'ex-demo',
        attrs: { id: ex.id }
      },
      {
        label: 'Editar',
        ico: 'edit',
        tone: 'neutral',
        action: 'ex-edit',
        attrs: { id: ex.id }
      },
      {
        label: 'Apagar',
        ico: 'trash',
        tone: 'danger',
        action: 'ex-del',
        attrs: { id: ex.id }
      }
    ]
  });
}

function findSplitAndExercise(exId) {
  const active = getActiveSplit();
  if (active) {
    const found = active.exercises.find(x => x.id === exId);
    if (found) return { split: active, ex: found };
  }
  const sched = getTodayScheduledWorkout();
  if (sched?.split) {
    const found = sched.split.exercises.find(x => x.id === exId);
    if (found) return { split: sched.split, ex: found };
  }
  for (const k of Object.keys(state.workout.locations || {})) {
    const splits = state.workout.locations?.[k]?.splits || [];
    for (const sp of splits) {
      const found = sp.exercises.find(x => x.id === exId);
      if (found) return { split: sp, ex: found };
    }
  }
  return { split: active, ex: null };
}

function isExerciseDoneToday(exId) {
  const today = todayISO();
  return !!state.tracker?.workoutExDone?.[today]?.[exId];
}

function renderTreinarSubTab() {
  const { key: locKey, data: locData } = getCurrentLocation();
  const activeSplit = getActiveSplit(locKey);
  const mod = ensureWorkoutModalities().find(m => m.id === locKey || m.locKey === locKey);
  const isCustomMod = mod && mod.id !== 'academia' && mod.id !== 'alongamento';

  return `
    <section class="panel page-workout-panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="modality-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div style="min-width:0">
            <div class="sec-kicker">Modalidade</div>
            <div class="sec-title">${esc(mod?.name || getLocationMeta(locKey).short)}</div>
          </div>
        </div>
        <div class="row" style="gap:4px">
          ${isCustomMod ? `<button type="button" class="btn btn-icon danger" data-action="modality-del" data-mid="${esc(mod.id)}" aria-label="Remover modalidade">${icon('trash', 14)}</button>` : ''}
          <button type="button" class="btn btn-xs btn-cyan" data-action="open-ex-library">${icon('search', 12)} Biblioteca</button>
          ${activeSplit ? `<button type="button" class="btn btn-xs btn-primary" data-action="workout-start-direct">${icon('play', 11)} Treinar</button>` : ''}
        </div>
      </div>

      <div class="between mb-3" style="gap:8px">
        <div class="routine-switcher flex-1">
          ${(locData.splits || []).map(split => `
            <button type="button" class="routine-pill ${activeSplit && split.id === activeSplit.id ? 'active' : ''}" data-action="split-select" data-id="${esc(split.id)}">${esc(split.name)}</button>
          `).join('')}
        </div>
        <div class="row" style="gap:2px;flex-shrink:0">
          <button type="button" class="btn btn-icon" data-action="split-add" aria-label="Novo treino" title="Novo treino">${icon('plus', 15)}</button>
          ${activeSplit ? `
            <button type="button" class="btn btn-icon" data-action="split-edit" data-id="${esc(activeSplit.id)}" aria-label="Renomear">${icon('edit', 14)}</button>
            <button type="button" class="btn btn-icon danger" data-action="split-del" data-id="${esc(activeSplit.id)}" aria-label="Excluir">${icon('trash', 14)}</button>
          ` : ''}
        </div>
      </div>

      ${activeSplit ? `
        <div class="list-stack">
          ${activeSplit.exercises.map((ex, idx) => renderExerciseRow(ex, idx, false)).join('') || `
            <div class="empty-state-box">
              <div class="empty-state-title">Treino vazio</div>
              <div class="empty-state-desc">Abra a Biblioteca de Exercícios ou toque no + para adicionar.</div>
              <button type="button" class="btn btn-sm btn-primary mt-2" data-action="open-ex-library">Abrir Biblioteca</button>
            </div>
          `}
        </div>
      ` : `
        <div class="empty-state-box">
          <div class="empty-state-title">Sem treinos</div>
          <div class="empty-state-desc">Crie seu primeiro treino nesta modalidade.</div>
          <button type="button" class="btn btn-sm btn-primary mt-2" data-action="split-add">+ Novo Treino</button>
        </div>
      `}
    </section>
  `;
}

/* -------------------- RENDER: AGENDA SEMANAL MOBILE-FRIENDLY -------------------- */
function renderAgendaSubTab() {
  const todayDay = todayDayPT();
  const allSplits = buildAllSplitOptionsFlat();
  const sched = state.workout.weekSchedule || {};

  return `
    <section class="panel page-workout-panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Seg–Dom</div>
          <div class="sec-title">Semana de Treinos</div>
        </div>
        <button type="button" class="btn btn-xs btn-cyan" data-action="workout-wizard">${icon('sliders', 12)} Ordem</button>
      </div>

      <div class="col" style="gap:8px">
        ${DAYS_PT.map(day => {
          const entry = sched[day] || { loc: 'off', splitId: '' };
          const curVal = !entry.loc || entry.loc === 'off' ? 'off' : `${entry.loc}::${entry.splitId}`;
          const isToday = day === todayDay;
          return `
            <div class="week-day-row ${isToday ? 'is-today' : ''}">
              <div class="week-day-badge ${isToday ? 'primary' : 'muted'}">
                <strong>${day}</strong>
                ${isToday ? `<span class="tiny">Hoje</span>` : ''}
              </div>
              <select class="select flex-1" aria-label="Treino de ${day}" data-action="workout-sched-day" data-day="${day}">
                <option value="off" ${curVal === 'off' ? 'selected' : ''}>Descanso (Off)</option>
                ${allSplits.map(o => `<option value="${esc(o.value)}" ${curVal === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

/* -------------------- SHEET DEDICADO: BIBLIOTECA DE EXERCÍCIOS -------------------- */
function openExerciseLibraryModal(render) {
  const { key: locKey } = getCurrentLocation();
  const activeSplit = getActiveSplit(locKey);
  if (!activeSplit) {
    toast('Crie uma divisão de treino primeiro.', 'amber');
    return;
  }
  const groupFilter = state.ui.poolGroupFilter || 'Todos';
  const showAllLocs = state.ui.poolEnvFilter === 'Todos';

  openModal(
    `Biblioteca · ${activeSplit.name}`,
    `
      <div class="col" style="gap:10px">
        <div class="row" style="gap:6px">
          <div class="notes-search-wrap flex-1">
            <span class="notes-search-ico" aria-hidden="true">${icon('search', 14)}</span>
            <input
              class="input notes-search-inp"
              id="pool-search-inp"
              placeholder="Buscar exercício ou criar novo..."
              value="${esc(state.ui.poolSearch || '')}"
              data-action="pool-search"
            >
          </div>
          <button type="button" class="btn btn-xs ${showAllLocs ? 'btn-cyan' : 'btn-ghost'}" data-action="pool-toggle-all-locs">
            ${showAllLocs ? 'Todos' : LOC_META[locKey].short}
          </button>
        </div>

        <div class="notes-tags-strip">
          ${POOL_GROUPS.map(g => `
            <button type="button" class="notes-tag-pill ${groupFilter === g ? 'active' : ''}" data-action="pool-group" data-group="${g}">${g}</button>
          `).join('')}
        </div>

        <div class="col" id="pool-inline-list" style="gap:6px;max-height:52vh;overflow-y:auto">
          ${renderInlineCatalogItemsHtml(locKey)}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="ex-add">+ Manual</button>
      <button type="button" class="btn btn-primary" data-action="close-modal">Concluir</button>
    `,
    { noAutoFocus: true }
  );
}

/* -------------------- RENDER: CALMA & FOCO (MEDITAÇÃO CLARA + RESPIRAÇÃO) -------------------- */
function renderMenteSubTab() {
  const mind = state.workout.mind;
  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Guiada · Offline</div>
          <div class="sec-title">Meditação</div>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="mind-run-free">${icon('clock', 12)} Livre</button>
      </div>

      <div class="grid-2">
        ${GUIDED_MEDITATIONS.map(med => `
          <div class="card col" style="gap:6px">
            <div class="between">
              <strong class="small">${esc(med.name)}</strong>
              <span class="badge badge-cyan">${med.durationMin} min · ${med.cues.length} passos</span>
            </div>
            <div class="tiny muted">${esc(med.desc)}</div>
            <button type="button" class="btn btn-xs btn-primary mt-1" data-action="guided-med-run" data-id="${esc(med.id)}">${icon('play', 11)} Iniciar</button>
          </div>
        `).join('')}
      </div>
    </section>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Ritmo</div>
          <div class="sec-title">Respiração</div>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="breath-add">+ Nova</button>
      </div>

      <div class="list-stack">
        ${mind.breathingPatterns.map(pat => renderSwipeRow({
          id: pat.id,
          surfaceAttrs: `data-action="breath-run" data-id="${esc(pat.id)}" role="button" tabindex="0"`,
          titleHtml: esc(pat.name),
          metaHtml: `<span class="primary">${pat.inhale}s · ${pat.hold1}s · ${pat.exhale}s${pat.hold2 ? ` · ${pat.hold2}s` : ''}</span><span class="dim">·</span><span>${pat.cycles}×</span>${pat.desc ? `<span class="dim">· ${esc(pat.desc)}</span>` : ''}`,
          trailingHtml: `<span class="primary">${icon('play', 14)}</span>`,
          rightSwipe: { label: 'Iniciar', ico: 'play', tone: 'accent', action: 'breath-run', attrs: { id: pat.id } },
          leftActions: [
            { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'breath-edit', attrs: { id: pat.id } },
            { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'breath-del', attrs: { id: pat.id } }
          ]
        })).join('')}
      </div>
    </section>

    <details class="panel">
      <summary class="between" style="cursor:pointer;list-style:none">
        <div>
          <div class="sec-kicker">Opcional</div>
          <div class="sec-title">Vídeos & Guia</div>
        </div>
        <span class="tiny muted">Abrir ▼</span>
      </summary>
      <div class="col mt-3">
        <div class="between">
          <div class="small bold">Vídeos salvos</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="mind-link-add" data-kind="meditationLinks">+ Vídeo</button>
        </div>
        <div class="list-stack">
          ${mind.meditationLinks.map(item => renderSwipeRow({
            id: item.id,
            titleHtml: esc(item.title),
            metaHtml: `${item.durationMin || 10} min`,
            trailingHtml: `<a class="btn btn-xs btn-cyan" href="${esc(safeHref(item.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>`,
            leftActions: [
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'mind-link-edit', attrs: { kind: 'meditationLinks', id: item.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'mind-link-del', attrs: { kind: 'meditationLinks', id: item.id } }
            ]
          })).join('') || `<p class="tiny muted">Sem links ainda.</p>`}
        </div>
        <div class="mt-2">${MIND_GUIDES_HTML}</div>
      </div>
    </details>
  `;
}

/* -------------------- RENDER: ALONGAMENTO (LIMPO + SWIPE) -------------------- */
function renderAlongamentoSubTab() {
  const stretch = state.workout.stretching;
  const stretchPool = EXERCISE_POOL.filter(p => p.env === 'alongamento');

  return `
    <section class="panel page-workout-panel">
      <div class="between mb-3">
        <div class="row" style="gap:8px">
          <button type="button" class="btn btn-icon" data-action="modality-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div>
            <div class="sec-kicker">Modalidade</div>
            <div class="sec-title">Alongamentos</div>
          </div>
        </div>
        <button type="button" class="btn btn-xs btn-cyan" data-action="str-routine-add">+ Rotina</button>
      </div>

      <div class="col" style="gap:14px">
        ${stretch.routines.map(rt => {
          const pickerOpen = state.ui.stretchPickerRoutineId === rt.id;
          return `
            <div class="col" style="gap:8px">
              <div class="between">
                <div>
                  <strong class="small">${esc(rt.name)}</strong>
                  <span class="tiny dim mono" style="margin-left:6px">${rt.items.length} mov.</span>
                </div>
                <div class="row" style="gap:4px">
                  <button type="button" class="btn btn-xs btn-ghost" data-action="str-toggle-picker" data-rid="${esc(rt.id)}">${pickerOpen ? 'Fechar' : '+ Mov.'}</button>
                  <button type="button" class="btn btn-xs btn-primary" data-action="str-routine-run" data-id="${esc(rt.id)}">${icon('play', 11)} Seguir</button>
                </div>
              </div>

              <div class="list-stack">
                ${rt.items.map(item => renderSwipeRow({
                  id: item.id,
                  surfaceAttrs: `data-action="str-item-demo" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}" role="button" tabindex="0"`,
                  titleHtml: esc(item.name),
                  metaHtml: `<span class="primary">${fmtDurationShort(item.durationSec)}</span>${item.note ? `<span class="dim">· ${esc(item.note)}</span>` : ''}`,
                  trailingHtml: `<span class="tiny mono dim">GIF</span>`,
                  leftActions: [
                    { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'str-item-edit', attrs: { rid: rt.id, id: item.id } },
                    { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'str-item-del', attrs: { rid: rt.id, id: item.id } }
                  ]
                })).join('') || `<p class="tiny dim">Sem movimentos ainda.</p>`}
              </div>

              ${pickerOpen ? `
                <div class="col mt-1" style="padding:10px;background:var(--surface-0);border:1px solid var(--border-subtle);border-radius:var(--radius-md)">
                  <div class="between mb-2">
                    <span class="tiny mono primary">CATÁLOGO DE ALONGAMENTOS</span>
                    <div class="row" style="gap:4px">
                      <button type="button" class="btn btn-xs btn-ghost" data-action="str-item-add" data-rid="${esc(rt.id)}">+ Manual</button>
                      <button type="button" class="btn btn-xs btn-ghost" data-action="str-routine-edit" data-id="${esc(rt.id)}">Renomear</button>
                      <button type="button" class="btn btn-xs btn-rose" data-action="str-routine-del" data-id="${esc(rt.id)}">Excluir rotina</button>
                    </div>
                  </div>
                  ${stretchPool.map(p => `
                    <div class="ex-catalog-row">
                      <span class="small flex-1">${esc(p.name)}</span>
                      <div class="row" style="gap:4px">
                        <button type="button" class="btn btn-xs btn-ghost" data-action="pool-demo" data-pid="${esc(p.id)}">GIF</button>
                        <button type="button" class="btn btn-xs btn-primary" data-action="str-pick-from-pool" data-rid="${esc(rt.id)}" data-pid="${esc(p.id)}">+ Add</button>
                      </div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </section>

    <details class="panel">
      <summary class="between" style="cursor:pointer;list-style:none">
        <div class="sec-title">Playlists Guiadas (${stretch.playlists.length})</div>
        <span class="tiny muted">Abrir ▼</span>
      </summary>
      <div class="col mt-3">
        <div class="between">
          <span class="tiny dim">YouTube</span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="str-pl-add">+ Playlist</button>
        </div>
        <div class="list-stack">
          ${stretch.playlists.map(pl => renderSwipeRow({
            id: pl.id,
            titleHtml: esc(pl.title),
            metaHtml: `${pl.durationMin || 10} min`,
            trailingHtml: `<a class="btn btn-xs btn-cyan" href="${esc(safeHref(pl.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>`,
            leftActions: [
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'str-pl-edit', attrs: { id: pl.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'str-pl-del', attrs: { id: pl.id } }
            ]
          })).join('')}
        </div>
      </div>
    </details>
  `;
}

export function renderTreino() {
  const activeModId = state.ui.activeWorkoutModalityId || '';
  if (activeModId === 'alongamento') {
    return renderAlongamentoSubTab();
  }
  if (activeModId) {
    return renderTreinarSubTab();
  }
  return renderWorkoutHub();
}

function openNewModalityModal(render) {
  openModal(
    'Nova Modalidade',
    `
      <div class="field"><label class="label">Nome da modalidade</label><input class="input" id="fmod-n" placeholder="Ex: Corrida, Calistenia, Boxe, Casa"></div>
      <div class="field mb-0"><label class="label">Descrição curta</label><input class="input" id="fmod-d" placeholder="Ex: Treinos ao ar livre ou cardio"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fmod-save">Criar Card</button>`
  );
  document.getElementById('fmod-save').onclick = () => {
    const name = document.getElementById('fmod-n').value.trim();
    if (!name) return;
    const desc = document.getElementById('fmod-d').value.trim();
    const id = uid('mod');
    const firstSplitId = uid('sp');
    ensureWorkoutModalities();
    state.workout.locations[id] = {
      rules: '',
      splits: [{ id: firstSplitId, name: 'Treino A', exercises: [] }]
    };
    state.workout.modalities.push({ id, name, kind: 'strength', desc: desc || 'Treino', locKey: id });
    state.ui.activeWorkoutLoc = id;
    state.ui.activeSplitIds[id] = firstSplitId;
    state.ui.activeWorkoutModalityId = id;
    saveState();
    closeModal();
    render();
    toast(`Modalidade "${name}" criada!`, 'emerald');
  };
}

/* -------------------- MODAIS -------------------- */
function openDemoModalWithRefetch(item, onUpdateUrl) {
  openModal(
    `Execução — ${item.name}`,
    `<div id="demo-modal-slot">${renderExerciseDemoBlock(item, { showRefetch: true, refetchAttrs: `id="demo-refetch-btn"` })}</div>`,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );
  upgradeExerciseGifInDom(item, 'demo-modal-slot');
  const btn = document.getElementById('demo-refetch-btn');
  if (btn) {
    btn.onclick = () => {
      openRefetchMediaModal(item.name, item.enQuery || item.name, (newUrl) => {
        onUpdateUrl(newUrl);
        openDemoModalWithRefetch({ ...item, mediaUrl: newUrl }, onUpdateUrl);
      });
    };
  }
}

function openSplitModal(split, render) {
  const { key: locKey, data: locData } = getCurrentLocation();
  openModal(
    split ? 'Renomear Divisão' : `Nova Divisão (${LOC_META[locKey].short})`,
    `<input class="input" id="fsp-n" value="${esc(split ? split.name : '')}" placeholder="Ex: Treino A — Peito, Ombro e Tríceps">`,
    `<button type="button" class="btn btn-primary" id="fsp-save">Salvar</button>`
  );
  document.getElementById('fsp-save').onclick = () => {
    const name = document.getElementById('fsp-n').value.trim();
    if (!name) return;
    if (split) split.name = name;
    else {
      const id = uid('sp');
      locData.splits.push({ id, name, exercises: [] });
      state.ui.activeSplitIds[locKey] = id;
    }
    saveState(); closeModal(); render();
  };
}

function openExerciseModal(split, exercise, render) {
  const currentDemo = exercise?.demoKey || '';
  openModal(
    exercise ? 'Editar Exercício' : 'Novo Exercício Manual',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome</label><input class="input" id="fex-n" value="${esc(exercise ? exercise.name : '')}"></div>
        <div class="field"><label class="label">Grupo muscular</label><input class="input" id="fex-g" value="${esc(exercise ? exercise.group : '')}"></div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label">Séries válidas</label><input class="input" type="number" min="1" id="fex-s" value="${esc(exercise ? exercise.sets : 3)}"></div>
        <div class="field"><label class="label">Reps</label><input class="input" id="fex-r" value="${esc(exercise ? exercise.reps : 'No Reps (até falha)')}"></div>
        <div class="field"><label class="label">Descanso s (0 = livre)</label><input class="input" type="number" min="0" id="fex-d" value="${esc(exercise ? exercise.restSec : 0)}"></div>
      </div>
      <div class="field"><label class="label">Nota técnica</label><input class="input" id="fex-no" value="${esc(exercise ? exercise.note : '')}"></div>
      <div class="grid-2">
        <div class="field mb-0">
          <label class="label">Animação offline</label>
          <select class="select" id="fex-dk">
            <option value="">Automático</option>
            ${DEMO_KEYS.map(k => `<option value="${k}" ${currentDemo === k ? 'selected' : ''}>${esc(getDemoMeta(k).label)}</option>`).join('')}
          </select>
        </div>
        <div class="field mb-0">
          <label class="label">URL de GIF / Imagem</label>
          <div class="row">
            <input class="input flex-1" id="fex-mu" value="${esc(exercise ? exercise.mediaUrl : '')}" placeholder="https://...gif">
            <button type="button" class="btn btn-xs btn-cyan" id="fex-refetch">Buscar</button>
          </div>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fex-save">Salvar</button>`
  );

  document.getElementById('fex-refetch').onclick = () => {
    const nm = document.getElementById('fex-n').value.trim() || exercise?.name || 'exercise';
    openRefetchMediaModal(nm, nm, (newUrl) => {
      if (exercise) {
        exercise.mediaUrl = newUrl;
        saveState(); render(); openExerciseModal(split, exercise, render);
      } else {
        openExerciseModal(split, { name: nm, mediaUrl: newUrl, sets: 3, reps: 'No Reps (até falha)', restSec: 0 }, render);
      }
    });
  };

  document.getElementById('fex-save').onclick = () => {
    const name = document.getElementById('fex-n').value.trim();
    if (!name) return;
    const payload = {
      name,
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
    saveState(); closeModal(); render();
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
    saveState(); closeModal(); render(); toast('Carga salva!', 'emerald');
  };
}

function openBreathingModal(pat, render) {
  openModal(
    pat ? 'Editar Respiração' : 'Nova Respiração',
    `
      <div class="field"><label class="label">Nome</label><input class="input" id="fbr-n" value="${esc(pat ? pat.name : '')}"></div>
      <div class="field"><label class="label">Descrição</label><input class="input" id="fbr-d" value="${esc(pat ? pat.desc : '')}"></div>
      <div class="grid-4">
        <div class="field"><label class="label">Insp (s)</label><input class="input" type="number" min="1" id="fbr-i" value="${esc(pat ? pat.inhale : 4)}"></div>
        <div class="field"><label class="label">Seg (s)</label><input class="input" type="number" min="0" id="fbr-h1" value="${esc(pat ? pat.hold1 : 4)}"></div>
        <div class="field"><label class="label">Exp (s)</label><input class="input" type="number" min="1" id="fbr-e" value="${esc(pat ? pat.exhale : 4)}"></div>
        <div class="field"><label class="label">Pausa</label><input class="input" type="number" min="0" id="fbr-h2" value="${esc(pat ? pat.hold2 : 4)}"></div>
      </div>
      <div class="field mb-0"><label class="label">Ciclos</label><input class="input" type="number" min="1" id="fbr-c" value="${esc(pat ? pat.cycles : 6)}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fbr-save">Salvar</button>`
  );
  document.getElementById('fbr-save').onclick = () => {
    const name = document.getElementById('fbr-n').value.trim();
    if (!name) return;
    const payload = {
      name, desc: document.getElementById('fbr-d').value.trim(),
      inhale: Math.max(1, Number(document.getElementById('fbr-i').value) || 4),
      hold1: Math.max(0, Number(document.getElementById('fbr-h1').value) || 0),
      exhale: Math.max(1, Number(document.getElementById('fbr-e').value) || 4),
      hold2: Math.max(0, Number(document.getElementById('fbr-h2').value) || 0),
      cycles: Math.max(1, Number(document.getElementById('fbr-c').value) || 5)
    };
    if (pat) Object.assign(pat, payload);
    else state.workout.mind.breathingPatterns.push({ id: uid('br'), ...payload });
    saveState(); closeModal(); render();
  };
}

function openVideoLinkModal(list, item, titleLabel, render) {
  openModal(
    item ? `Editar ${titleLabel}` : `Adicionar ${titleLabel}`,
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fvl-t" value="${esc(item ? item.title : '')}"></div>
      <div class="field"><label class="label">URL do YouTube</label><input class="input" id="fvl-u" value="${esc(item ? item.url : '')}"></div>
      <div class="field mb-0"><label class="label">Duração (min)</label><input class="input" type="number" min="1" id="fvl-m" value="${esc(item ? item.durationMin : 10)}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fvl-save">Salvar</button>`
  );
  document.getElementById('fvl-save').onclick = () => {
    const title = document.getElementById('fvl-t').value.trim();
    if (!title) return;
    const payload = { title, url: document.getElementById('fvl-u').value.trim(), durationMin: Math.max(1, Number(document.getElementById('fvl-m').value) || 10) };
    if (item) Object.assign(item, payload);
    else list.push({ id: uid('vl'), ...payload });
    saveState(); closeModal(); render();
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
    saveState(); closeModal(); render();
  };
}

function openStretchItemModal(rt, item, render) {
  openModal(
    item ? 'Editar Movimento' : 'Novo Movimento',
    `
      <div class="field"><label class="label">Nome</label><input class="input" id="fsi-n" value="${esc(item ? item.name : '')}"></div>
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
      name, durationSec: Math.max(5, Number(document.getElementById('fsi-s').value) || 45),
      mediaUrl: document.getElementById('fsi-m').value.trim(), note: document.getElementById('fsi-no').value.trim(), demoKey: item?.demoKey || 'stretch'
    };
    if (item) Object.assign(item, payload);
    else rt.items.push({ id: uid('si'), fdbId: '', ...payload });
    saveState(); closeModal(); render();
  };
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'workout-sub': (el, render) => { state.subTabs.workout = el.dataset.sub; saveState(); render(); },
  'workout-wizard': () => openWorkoutWizardModal(),
  'workout-start-direct': () => { const { key } = getCurrentLocation(); launchDirectSplit(key, getActiveSplit(key)); },
  'session-start-workout': () => { closeModal(); openWorkoutWizardModal(); },
  'workout-loc': (el, render) => {
    if (LOC_KEYS.includes(el.dataset.loc)) { state.ui.activeWorkoutLoc = el.dataset.loc; saveState(); render(); }
  },
  'workout-toggle-today': (_, render) => {
    const today = todayISO();
    state.tracker.workoutDoneDate = state.tracker.workoutDoneDate === today ? null : today;
    saveState(); render();
  },
  'modality-open': (el, render) => {
    const mid = el.dataset.mid;
    const mod = ensureWorkoutModalities().find(m => m.id === mid);
    if (!mod) return;
    state.ui.activeWorkoutModalityId = mid;
    if (mod.kind !== 'stretch') {
      state.ui.activeWorkoutLoc = mod.locKey || mod.id;
    }
    playSfx('click');
    render();
  },
  'modality-back': (_, render) => {
    state.ui.activeWorkoutModalityId = '';
    playSfx('click');
    render();
  },
  'modality-add': (_, render) => openNewModalityModal(render),
  'modality-del': (el, render) => {
    const mid = el.dataset.mid;
    confirmModal('Remover Modalidade', 'Excluir este card de modalidade e seus treinos?', () => {
      state.workout.modalities = ensureWorkoutModalities().filter(m => m.id !== mid);
      state.ui.activeWorkoutModalityId = '';
      saveState();
      render();
    });
  },
  'open-ex-library': (_, render) => openExerciseLibraryModal(render),
  'toggle-ex-picker': (_, render) => openExerciseLibraryModal(render),
  'pool-toggle-all-locs': (_, render) => {
    state.ui.poolEnvFilter = state.ui.poolEnvFilter === 'Todos' ? 'loc' : 'Todos';
    if (document.getElementById('pool-inline-list')) openExerciseLibraryModal(render);
    else render();
  },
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
      saveState(); render();
    });
  },
  'ex-pick-from-pool': (el, render) => {
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    const split = getActiveSplit();
    const { key: locKey } = getCurrentLocation();
    if (!raw || !split) return;
    const item = resolvePoolItem(raw);
    split.exercises.push({
      id: uid('ex'), name: item.name, group: item.group || '', sets: 3,
      reps: locKey === 'academia' ? 'No Reps (até falha)' : '10-15',
      restSec: locKey === 'academia' ? 0 : 75, note: item.note || '', load: '',
      demoKey: item.demoKey || '', fdbId: item.fdbId || '', mediaUrl: item.mediaUrl || '', history: []
    });
    saveState(); render();
    toast(`"${item.name}" adicionado!`, 'emerald');
  },
  'ex-auto-create': (_, render) => {
    const split = getActiveSplit();
    const { key: locKey } = getCurrentLocation();
    autoCreateExerciseInSplit(state.ui.poolSearch, split, locKey, render);
  },
  'split-select': (el, render) => { state.ui.activeSplitIds[getCurrentLocation().key] = el.dataset.id; saveState(); render(); },
  'split-add': (_, render) => openSplitModal(null, render),
  'split-edit': (el, render) => openSplitModal(getCurrentLocation().data.splits.find(s => s.id === el.dataset.id), render),
  'split-del': (el, render) => {
    const { key, data } = getCurrentLocation();
    confirmModal('Excluir Divisão', 'Remover esta divisão e seus exercícios?', () => {
      data.splits = data.splits.filter(s => s.id !== el.dataset.id);
      state.ui.activeSplitIds[key] = data.splits[0]?.id || '';
      saveState(); render();
    });
  },
  'workout-toggle-edit': (_, render) => {
    state.ui.workoutEditMode = !state.ui.workoutEditMode;
    playSfx('click');
    render();
  },
  'rest-start': (el, render) => { startRest(Number(el.dataset.sec) || 60); render(); },
  'rest-adj': (el) => adjustRest(el.dataset.delta),
  'rest-stop': (_, render) => { stopRest(); render(); },
  'ex-check-today': (el, render) => {
    const { ex } = findSplitAndExercise(el.dataset.id);
    if (!ex) return;
    const today = todayISO();
    state.tracker.workoutExDone = state.tracker.workoutExDone || {};
    state.tracker.workoutExDone[today] = state.tracker.workoutExDone[today] || {};
    const next = !state.tracker.workoutExDone[today][ex.id];
    state.tracker.workoutExDone[today][ex.id] = next;
    haptic(next ? 'success' : 'light');
    playSfx(next ? 'check' : 'uncheck');
    if (next && Number(ex.restSec) > 0) {
      startRest(Number(ex.restSec));
    }
    saveState();
    render();
  },
  'ex-demo': (el, render) => {
    const { ex } = findSplitAndExercise(el.dataset.id);
    if (ex) openDemoModalWithRefetch(ex, (newUrl) => { ex.mediaUrl = newUrl; saveState(); render(); });
  },
  'ex-add': (_, render) => {
    const sp = (state.subTabs.workout === 'hoje' && getTodayScheduledWorkout()?.split) || getActiveSplit();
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
      saveState(); render();
    }
  },
  'ex-log': (el, render) => {
    const { ex } = findSplitAndExercise(el.dataset.id);
    if (ex) openLoadLogModal(ex, render);
  },
  'ex-hist-del': (el, render) => {
    const { ex } = findSplitAndExercise(el.dataset.eid);
    if (!ex?.history) return;
    ex.history = ex.history.filter(entry => entry.id !== el.dataset.hid);
    saveState(); render();
  },
  /* --- Mente --- */
  'breath-add': (_, render) => openBreathingModal(null, render),
  'breath-edit': (el, render) => openBreathingModal(state.workout.mind.breathingPatterns.find(p => p.id === el.dataset.id), render),
  'breath-del': (el, render) => { state.workout.mind.breathingPatterns = state.workout.mind.breathingPatterns.filter(p => p.id !== el.dataset.id); saveState(); render(); },
  'breath-run': (el) => {
    const pat = state.workout.mind.breathingPatterns.find(p => p.id === el.dataset.id);
    if (pat) startCustomSession({ mode: 'mind', refId: pat.id, title: pat.name, steps: [{ id: pat.id, kind: 'breathing', badge: 'Respiração Guiada', title: pat.name, note: pat.desc, pattern: pat }] });
  },
  'guided-med-run': (el) => {
    const med = GUIDED_MEDITATIONS.find(m => m.id === el.dataset.id);
    if (!med) return;
    startCustomSession({
      mode: 'mind',
      refId: med.id,
      title: `Meditação · ${med.name}`,
      steps: med.cues.map((cue, i) => ({
        id: `${med.id}_${i}`, kind: 'guided-cue', badge: `Meditação · ${med.name}`, title: cue.title, cueText: cue.text, durationSec: cue.sec
      }))
    });
  },
  'workout-run-flow': () => {
    const steps = buildBodyMindSteps();
    if (!steps.length) return openWorkoutWizardModal();
    closeModal();
    startCustomSession({ mode: 'workout', refId: 'body_mind', title: 'Corpo & Mente', steps });
  },
  'mind-run-free': () => startCustomSession({ mode: 'mind', refId: 'free', title: 'Mente Livre', steps: [{ id: 'mind_free', kind: 'mind-free', badge: 'Mente Livre', title: 'Meditação & Respiração Livre', stopwatch: true }] }),
  'mind-link-add': (el, render) => openVideoLinkModal(state.workout.mind.meditationLinks, null, 'Meditação', render),
  'mind-link-edit': (el, render) => openVideoLinkModal(state.workout.mind.meditationLinks, state.workout.mind.meditationLinks?.find(x => x.id === el.dataset.id), 'Meditação', render),
  'mind-link-del': (el, render) => { state.workout.mind.meditationLinks = (state.workout.mind.meditationLinks || []).filter(x => x.id !== el.dataset.id); saveState(); render(); },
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
    rt.items.push({ id: uid('si'), name: item.name, durationSec: 45, note: item.note || '', demoKey: item.demoKey || 'stretch', fdbId: item.fdbId || '', mediaUrl: item.mediaUrl || '' });
    saveState(); render(); toast(`"${item.name}" adicionado!`, 'emerald');
  },
  'str-routine-add': (_, render) => openStretchRoutineModal(null, render),
  'str-routine-edit': (el, render) => openStretchRoutineModal(state.workout.stretching.routines.find(r => r.id === el.dataset.id), render),
  'str-routine-del': (el, render) => confirmModal('Excluir Rotina', 'Remover esta rotina?', () => { state.workout.stretching.routines = state.workout.stretching.routines.filter(r => r.id !== el.dataset.id); saveState(); render(); }),
  'str-routine-run': (el) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.id);
    if (!rt?.items.length) return toast('Adicione movimentos primeiro.', 'amber');
    startCustomSession({
      mode: 'stretch', refId: rt.id, title: rt.name,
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
  },
  'str-pl-add': (_, render) => openVideoLinkModal(state.workout.stretching.playlists, null, 'Playlist', render),
  'str-pl-edit': (el, render) => openVideoLinkModal(state.workout.stretching.playlists, state.workout.stretching.playlists.find(p => p.id === el.dataset.id), 'Playlist', render),
  'str-pl-del': (el, render) => { state.workout.stretching.playlists = state.workout.stretching.playlists.filter(p => p.id !== el.dataset.id); saveState(); render(); }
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
  if (list) list.innerHTML = renderInlineCatalogItemsHtml(getCurrentLocation().key);
  return true;
}
