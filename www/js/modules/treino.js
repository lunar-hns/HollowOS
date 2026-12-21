import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtShortDate, fmtTimer, fmtDurationShort, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { restTimer, startRest, adjustRest, stopRest } from '../services/timer.js';
import { startCustomSession, MIND_GUIDES_HTML } from '../services/session.js';
import { DEMO_KEYS, renderExerciseDemoBlock, getDemoMeta } from '../services/exerciseDemos.js';
import { EXERCISE_POOL, searchExerciseMediaOnline } from '../services/exercisePool.js';

const LOC_KEYS = ['academia', 'casa', 'praca'];
const LOC_META = {
  academia: { label: 'Academia', short: 'Academia', tag: 'ABC 3×1 · Laércio' },
  casa: { label: 'Casa', short: 'Casa', tag: 'Sem Equipamentos' },
  praca: { label: 'Praça', short: 'Praça', tag: 'Calistenia' }
};

const POOL_ENVS = [
  ['Todos', 'Todos'],
  ['academia', 'Academia'],
  ['casa', 'Casa'],
  ['praca', 'Praça'],
  ['alongamento', 'Alongamento']
];

const POOL_GROUPS = [
  'Todos', 'Peitoral', 'Costas', 'Ombro', 'Bíceps', 'Tríceps',
  'Quadríceps', 'Posterior', 'Panturrilha', 'Core', 'Alongamento'
];

function getCurrentLocation() {
  const key = LOC_KEYS.includes(state.ui.activeWorkoutLoc) ? state.ui.activeWorkoutLoc : 'academia';
  return { key, data: state.workout.locations[key] };
}

function getActiveSplit(locKey = null) {
  const key = locKey || getCurrentLocation().key;
  const splits = state.workout.locations[key]?.splits || [];
  const activeId = state.ui.activeSplitIds?.[key];
  return splits.find(s => s.id === activeId) || splits[0] || null;
}

function resolvePoolItemWithOverride(poolItem) {
  const override = state.workout.poolMediaOverrides?.[poolItem.id];
  return override ? { ...poolItem, mediaUrl: override } : poolItem;
}

/* -------------------- MODAL: REBUSCAR OUTRA IMAGEM / GIF ONLINE -------------------- */
export function openRefetchMediaModal(itemLabel, currentQuery, onSelectUrl) {
  openModal(
    `Buscar outra imagem/GIF — ${itemLabel}`,
    `
      <div class="col">
        <p class="tiny muted">Busca GIFs animados gratuitos (ExerciseDB) e fotos passo-a-passo (Free Exercise DB). Se a imagem atual saiu do ar ou não combinou, escolha outra abaixo.</p>
        <div class="row">
          <input class="input flex-1" id="rfm-q" value="${esc(currentQuery || itemLabel)}" placeholder="Termo de busca (ex: bench press, squat, pullup, stretch)">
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
    listEl.innerHTML = `<p class="tiny muted">Buscando GIFs e imagens para "${esc(q)}"...</p>`;

    const candidates = await searchExerciseMediaOnline(q);
    if (!document.getElementById('rfm-list')) return;

    if (!candidates.length) {
      listEl.innerHTML = `<p class="tiny amber">Nenhuma imagem encontrada para "${esc(q)}". Tente um termo em inglês mais simples (ex: "bench press", "squat", "lat pulldown", "pushup", "stretch").</p>`;
      return;
    }

    listEl.innerHTML = candidates.map((cand, idx) => `
      <div class="card col" style="gap:6px;padding:10px">
        <div class="demo-frame compact" style="min-height:92px">
          <img src="${esc(cand.url)}" alt="${esc(cand.title)}" class="demo-img" style="max-height:110px" loading="lazy" onerror="this.style.opacity='0.2'">
        </div>
        <div class="tiny bold" style="text-transform:capitalize">${esc(cand.title)}</div>
        <div class="between">
          <span class="tiny dim mono">${esc(cand.source)}</span>
          <button type="button" class="btn btn-xs btn-primary" data-pick-media="${idx}">Usar esta</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-pick-media]').forEach(btn => {
      btn.onclick = () => {
        const chosen = candidates[Number(btn.dataset.pickMedia)];
        if (!chosen) return;
        onSelectUrl(chosen.url);
        closeModal();
        toast('Nova imagem/GIF aplicada!', 'emerald');
      };
    });
  };

  document.getElementById('rfm-go').onclick = runSearch;
  document.getElementById('rfm-q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch();
  });

  runSearch();
}

/* -------------------- WIZARD LIMPO DE INÍCIO DE TREINO -------------------- */
export function openWorkoutWizardModal() {
  const mind = state.workout.mind;
  const stretch = state.workout.stretching;
  const currentLoc = getCurrentLocation().key;

  const wiz = {
    mindType: 'respiracao',
    mindItemId: mind.breathingPatterns[0]?.id || '',
    stretchType: 'montado',
    stretchItemId: stretch.routines[0]?.id || '',
    locKey: currentLoc,
    splitId: getActiveSplit(currentLoc)?.id || ''
  };

  const renderWizardBody = () => {
    const body = document.getElementById('modal-body');
    if (!body) return;

    let mindSubHtml = '';
    if (wiz.mindType === 'meditacao') {
      const list = mind.meditationLinks || [];
      if (list.length && !list.some(x => x.id === wiz.mindItemId)) wiz.mindItemId = list[0].id;
      mindSubHtml = list.length
        ? `<select class="select mt-2" id="wiz-mind-item">${list.map(v => `<option value="${esc(v.id)}" ${wiz.mindItemId === v.id ? 'selected' : ''}>${esc(v.title)} (${v.durationMin || 10}m)</option>`).join('')}</select>`
        : `<p class="tiny amber mt-2">Adicione links de meditação na aba Mente.</p>`;
    } else if (wiz.mindType === 'hipnose') {
      const list = mind.hypnosisLinks || [];
      if (list.length && !list.some(x => x.id === wiz.mindItemId)) wiz.mindItemId = list[0].id;
      mindSubHtml = list.length
        ? `<select class="select mt-2" id="wiz-mind-item">${list.map(v => `<option value="${esc(v.id)}" ${wiz.mindItemId === v.id ? 'selected' : ''}>${esc(v.title)} (${v.durationMin || 15}m)</option>`).join('')}</select>`
        : `<p class="tiny amber mt-2">Adicione links de hipnose na aba Mente.</p>`;
    } else if (wiz.mindType === 'respiracao') {
      const list = mind.breathingPatterns || [];
      if (list.length && !list.some(x => x.id === wiz.mindItemId)) wiz.mindItemId = list[0].id;
      mindSubHtml = list.length
        ? `<select class="select mt-2" id="wiz-mind-item">${list.map(p => `<option value="${esc(p.id)}" ${wiz.mindItemId === p.id ? 'selected' : ''}>${esc(p.name)} — ${p.cycles} ciclos</option>`).join('')}</select>`
        : `<p class="tiny amber mt-2">Sem protocolos de respiração.</p>`;
    } else if (wiz.mindType === 'livre') {
      mindSubHtml = `<div class="tiny muted mt-2">Cronômetro livre + guia prático de meditação e respiração.</div>`;
    }

    let stretchSubHtml = '';
    if (wiz.stretchType === 'montado') {
      const list = stretch.routines || [];
      if (list.length && !list.some(x => x.id === wiz.stretchItemId)) wiz.stretchItemId = list[0].id;
      stretchSubHtml = list.length
        ? `<select class="select mt-2" id="wiz-str-item">${list.map(r => `<option value="${esc(r.id)}" ${wiz.stretchItemId === r.id ? 'selected' : ''}>${esc(r.name)} (${r.items.length} mov.)</option>`).join('')}</select>`
        : `<p class="tiny amber mt-2">Nenhuma rotina montada em Alongamento.</p>`;
    } else if (wiz.stretchType === 'guiado') {
      const list = stretch.playlists || [];
      if (list.length && !list.some(x => x.id === wiz.stretchItemId)) wiz.stretchItemId = list[0].id;
      stretchSubHtml = list.length
        ? `<select class="select mt-2" id="wiz-str-item">${list.map(p => `<option value="${esc(p.id)}" ${wiz.stretchItemId === p.id ? 'selected' : ''}>${esc(p.title)} (${p.durationMin || 10}m)</option>`).join('')}</select>`
        : `<p class="tiny amber mt-2">Nenhuma playlist salva em Alongamento.</p>`;
    } else if (wiz.stretchType === 'livre') {
      stretchSubHtml = `<div class="tiny muted mt-2">Cronômetro livre para alongar no seu ritmo.</div>`;
    }

    const locSplits = state.workout.locations[wiz.locKey]?.splits || [];
    if (locSplits.length && !locSplits.some(s => s.id === wiz.splitId)) {
      wiz.splitId = locSplits[0].id;
    }

    body.innerHTML = `
      <div class="col">
        <div class="card">
          <div class="label">01 // Mente</div>
          <div class="row-wrap">
            ${[
              ['respiracao', 'Respiração'],
              ['meditacao', 'Meditação'],
              ['hipnose', 'Hipnose'],
              ['livre', 'Livre + Guia'],
              ['none', 'Pular']
            ].map(([val, lbl]) => `
              <button type="button" class="btn btn-xs ${wiz.mindType === val ? 'btn-primary' : 'btn-ghost'}" data-wiz-mind="${val}">${lbl}</button>
            `).join('')}
          </div>
          ${mindSubHtml}
        </div>

        <div class="card">
          <div class="label">02 // Alongamento & Mobilidade</div>
          <div class="row-wrap">
            ${[
              ['montado', 'Rotina Montada'],
              ['guiado', 'Playlist Guiada'],
              ['livre', 'Livre'],
              ['none', 'Pular']
            ].map(([val, lbl]) => `
              <button type="button" class="btn btn-xs ${wiz.stretchType === val ? 'btn-primary' : 'btn-ghost'}" data-wiz-str="${val}">${lbl}</button>
            `).join('')}
          </div>
          ${stretchSubHtml}
        </div>

        <div class="card">
          <div class="label">03 // Local & Divisão de Treino</div>
          <div class="seg-bar mb-2">
            ${LOC_KEYS.map(key => `
              <button type="button" class="seg-btn ${wiz.locKey === key ? 'active' : ''}" data-wiz-loc="${key}">${LOC_META[key].short}</button>
            `).join('')}
          </div>
          <select class="select" id="wiz-split">
            <option value="__none__">— Só Mente / Alongamento (sem treino) —</option>
            ${locSplits.map(sp => `<option value="${esc(sp.id)}" ${wiz.splitId === sp.id ? 'selected' : ''}>${esc(sp.name)} (${sp.exercises.length} exerc.)</option>`).join('')}
          </select>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-wiz-mind]').forEach(btn => {
      btn.onclick = () => {
        wiz.mindType = btn.dataset.wizMind;
        wiz.mindItemId = '';
        renderWizardBody();
      };
    });
    body.querySelectorAll('[data-wiz-str]').forEach(btn => {
      btn.onclick = () => {
        wiz.stretchType = btn.dataset.wizStr;
        wiz.stretchItemId = '';
        renderWizardBody();
      };
    });
    body.querySelectorAll('[data-wiz-loc]').forEach(btn => {
      btn.onclick = () => {
        wiz.locKey = btn.dataset.wizLoc;
        wiz.splitId = getActiveSplit(wiz.locKey)?.id || '';
        renderWizardBody();
      };
    });

    const mindSel = document.getElementById('wiz-mind-item');
    if (mindSel) mindSel.onchange = () => { wiz.mindItemId = mindSel.value; };
    const strSel = document.getElementById('wiz-str-item');
    if (strSel) strSel.onchange = () => { wiz.stretchItemId = strSel.value; };
    const spSel = document.getElementById('wiz-split');
    if (spSel) spSel.onchange = () => { wiz.splitId = spSel.value; };
  };

  openModal(
    'Configurar Sessão de Treino',
    `<div id="wiz-placeholder"></div>`,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="wiz-launch">▶ Iniciar Sessão</button>
    `
  );

  renderWizardBody();

  document.getElementById('wiz-launch').onclick = () => {
    const steps = [];

    if (wiz.mindType === 'respiracao') {
      const pat = mind.breathingPatterns.find(p => p.id === wiz.mindItemId) || mind.breathingPatterns[0];
      if (pat) {
        steps.push({ id: pat.id, kind: 'breathing', badge: '01 · RESPIRAÇÃO', title: pat.name, note: pat.desc, pattern: pat });
      }
    } else if (wiz.mindType === 'meditacao') {
      const vid = mind.meditationLinks.find(v => v.id === wiz.mindItemId);
      if (vid) {
        steps.push({ id: vid.id, kind: 'video', badge: '01 · MEDITAÇÃO', title: vid.title, url: vid.url, durationSec: (Number(vid.durationMin) || 10) * 60 });
      }
    } else if (wiz.mindType === 'hipnose') {
      const vid = mind.hypnosisLinks.find(v => v.id === wiz.mindItemId);
      if (vid) {
        steps.push({ id: vid.id, kind: 'video', badge: '01 · HIPNOSE', title: vid.title, url: vid.url, durationSec: (Number(vid.durationMin) || 15) * 60 });
      }
    } else if (wiz.mindType === 'livre') {
      steps.push({ id: 'mind_free', kind: 'mind-free', badge: '01 · MENTE LIVRE', title: 'Meditação / Respiração Livre', subtitle: 'Use o cronômetro no seu ritmo.', stopwatch: true });
    }

    if (wiz.stretchType === 'montado') {
      const routine = stretch.routines.find(r => r.id === wiz.stretchItemId);
      if (routine) {
        routine.items.forEach(item => {
          steps.push({
            id: item.id,
            kind: 'stretch-item',
            badge: `02 · ${routine.name.toUpperCase()}`,
            title: item.name,
            rawName: item.name,
            note: item.note,
            demoKey: item.demoKey || 'stretch',
            mediaUrl: item.mediaUrl || '',
            demoItem: item,
            durationSec: Number(item.durationSec) || 45
          });
        });
      }
    } else if (wiz.stretchType === 'guiado') {
      const pl = stretch.playlists.find(p => p.id === wiz.stretchItemId);
      if (pl) {
        steps.push({ id: pl.id, kind: 'video', badge: '02 · ALONGAMENTO GUIADO', title: pl.title, url: pl.url, durationSec: (Number(pl.durationMin) || 10) * 60 });
      }
    } else if (wiz.stretchType === 'livre') {
      steps.push({ id: 'str_free', kind: 'routine', badge: '02 · ALONGAMENTO LIVRE', title: 'Alongamento e Mobilidade Livre', subtitle: 'Mobilize ombros, coluna, quadril e tornozelos.', stopwatch: true });
    }

    let splitTitle = 'Sessão Mente & Mobilidade';
    if (wiz.splitId && wiz.splitId !== '__none__') {
      const split = state.workout.locations[wiz.locKey]?.splits.find(s => s.id === wiz.splitId);
      if (split) {
        state.ui.activeWorkoutLoc = wiz.locKey;
        state.ui.activeSplitIds[wiz.locKey] = split.id;
        saveState();
        splitTitle = `${LOC_META[wiz.locKey].short} · ${split.name}`;
        split.exercises.forEach(ex => {
          steps.push({
            id: ex.id,
            kind: 'exercise',
            badge: `03 · ${LOC_META[wiz.locKey].short.toUpperCase()}`,
            title: `${ex.name} (${ex.sets}× ${ex.reps})`,
            rawName: ex.name,
            note: ex.note,
            load: ex.load,
            demoKey: ex.demoKey,
            mediaUrl: ex.mediaUrl,
            demoItem: ex,
            durationSec: Number(ex.restSec) || 0
          });
        });
      }
    }

    closeModal();
    startCustomSession({ mode: 'workout', refId: wiz.splitId || 'custom', title: splitTitle, steps });
  };
}

function launchDirectSplit(locKey, split) {
  if (!split || !split.exercises.length) {
    toast('Este treino não tem exercícios ainda.', 'amber');
    return;
  }
  startCustomSession({
    mode: 'workout',
    refId: split.id,
    title: `${LOC_META[locKey].short} · ${split.name}`,
    steps: split.exercises.map(ex => ({
      id: ex.id,
      kind: 'exercise',
      badge: `${LOC_META[locKey].short.toUpperCase()}`,
      title: `${ex.name} (${ex.sets}× ${ex.reps})`,
      rawName: ex.name,
      note: ex.note,
      load: ex.load,
      demoKey: ex.demoKey,
      mediaUrl: ex.mediaUrl,
      demoItem: ex,
      durationSec: Number(ex.restSec) || 0
    }))
  });
}

/* -------------------- RENDER SUB-NAV -------------------- */
function renderSubNav(sub) {
  return `
    <div class="sub-tabs" role="tablist" aria-label="Seções de treino">
      <button type="button" role="tab" aria-selected="${sub === 'treinar'}" class="sub-tab ${sub === 'treinar' ? 'active' : ''}" data-action="workout-sub" data-sub="treinar">Treinar</button>
      <button type="button" role="tab" aria-selected="${sub === 'piscina'}" class="sub-tab ${sub === 'piscina' ? 'active' : ''}" data-action="workout-sub" data-sub="piscina">Piscina de Exercícios</button>
      <button type="button" role="tab" aria-selected="${sub === 'mente'}" class="sub-tab ${sub === 'mente' ? 'active' : ''}" data-action="workout-sub" data-sub="mente">Mente</button>
      <button type="button" role="tab" aria-selected="${sub === 'alongamento'}" class="sub-tab ${sub === 'alongamento' ? 'active' : ''}" data-action="workout-sub" data-sub="alongamento">Alongamento</button>
    </div>
  `;
}

/* -------------------- RENDER: TREINAR (LIMPO & EDITORIAL) -------------------- */
function renderExerciseCard(ex) {
  const lastHist = ex.history?.slice(-1)[0];
  const restLabel = Number(ex.restSec) > 0 ? `descanso ${ex.restSec}s` : 'descanso por percepção';
  const meta = [`${ex.sets} séries válidas`, ex.reps || 'No Reps', restLabel, ex.load ? `carga: ${ex.load}` : '']
    .filter(Boolean)
    .join(' · ');

  return `
    <div class="card">
      <div class="between" style="align-items:flex-start">
        <div class="flex-1">
          <div class="row-wrap" style="gap:6px">
            ${ex.group ? `<span class="badge">${esc(ex.group)}</span>` : ''}
            <strong class="small" style="font-size:14px">${esc(ex.name)}</strong>
          </div>
          <div class="tiny mono muted mt-1">${esc(meta)}${lastHist ? ` · últ. ${fmtShortDate(lastHist.date)}: ${esc(lastHist.load)}` : ''}</div>
          ${ex.note ? `<div class="tiny dim mt-1">${esc(ex.note)}</div>` : ''}
        </div>
        <div class="row-wrap" style="gap:3px">
          <button type="button" class="btn btn-xs btn-cyan" data-action="ex-demo" data-id="${esc(ex.id)}" title="Ver GIF / execução e rebuscar imagem">▶ GIF</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="ex-log" data-id="${esc(ex.id)}">+ Carga</button>
          <button type="button" class="btn btn-icon" data-action="ex-move" data-id="${esc(ex.id)}" data-dir="-1" aria-label="Subir">↑</button>
          <button type="button" class="btn btn-icon" data-action="ex-move" data-id="${esc(ex.id)}" data-dir="1" aria-label="Descer">↓</button>
          <button type="button" class="btn btn-icon" data-action="ex-edit" data-id="${esc(ex.id)}" aria-label="Editar">✎</button>
          <button type="button" class="btn btn-icon danger" data-action="ex-del" data-id="${esc(ex.id)}" aria-label="Excluir">✕</button>
        </div>
      </div>

      ${ex.history?.length > 1 ? `
        <details class="tiny dim mono mt-2">
          <summary style="cursor:pointer">Histórico de cargas (${ex.history.length})</summary>
          <div class="row-wrap mt-1">
            ${ex.history.slice(-4).map(entry => `
              <span class="badge">
                ${fmtShortDate(entry.date)} · ${esc(entry.load)}
                <button
                  type="button"
                  style="background:none;border:none;color:var(--danger);cursor:pointer;margin-left:4px"
                  data-action="ex-hist-del"
                  data-eid="${esc(ex.id)}"
                  data-hid="${esc(entry.id)}"
                  aria-label="Remover registro"
                >×</button>
              </span>
            `).join('')}
          </div>
        </details>
      ` : ''}
    </div>
  `;
}

function renderTreinarSubTab() {
  const today = todayISO();
  const workoutDone = state.tracker.workoutDoneDate === today;
  const { key: locKey, data: locData } = getCurrentLocation();
  const activeSplit = getActiveSplit(locKey);

  return `
    <!-- BLOCO DE INÍCIO CLARO E EDITORIAL -->
    <section class="panel panel-hero">
      <div class="between" style="align-items:flex-start">
        <div>
          <div class="sec-kicker">01 Mente → 02 Alongamento → 03 Treino</div>
          <div class="sec-title">Iniciar Sessão do Dia</div>
          <div class="sec-sub">Escolha rapidamente o preparo mental, alongamento e o ambiente onde vai treinar hoje.</div>
        </div>
        <button type="button" class="btn btn-sm ${workoutDone ? 'btn-cyan' : 'btn-ghost'}" data-action="workout-toggle-today">
          ${workoutDone ? '✓ Treino concluído hoje' : 'Marcar feito'}
        </button>
      </div>

      <div class="row-wrap mt-3">
        <button type="button" class="btn btn-lg btn-primary" data-action="workout-wizard">▶ Montar Sessão Completa (Mente + Alongamento + Treino)</button>
        ${activeSplit ? `<button type="button" class="btn btn-lg btn-ghost" data-action="workout-start-direct">Ir direto p/ ${esc(activeSplit.name.split('—')[0].trim())} →</button>` : ''}
      </div>
    </section>

    <!-- AMBIENTE + DIVISÕES + EXERCÍCIOS -->
    <section class="panel">
      <div class="seg-bar mb-3">
        ${LOC_KEYS.map(key => `
          <button
            type="button"
            class="seg-btn ${locKey === key ? 'active' : ''}"
            data-action="workout-loc"
            data-loc="${key}"
          >
            <strong>${LOC_META[key].short}</strong>
            <span class="tiny dim hide-mob">· ${LOC_META[key].tag}</span>
          </button>
        `).join('')}
      </div>

      <div class="between mb-3">
        <div>
          <div class="sec-kicker">${esc(LOC_META[locKey].tag)}</div>
          <div class="sec-title">${esc(locData.label)}</div>
          ${locData.subtitle ? `<div class="sec-sub">${esc(locData.subtitle)}</div>` : ''}
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="split-add">+ Nova Divisão</button>
      </div>

      ${locData.rules ? `
        <details class="card mb-3">
          <summary class="mono tiny primary bold" style="cursor:pointer">Regras de Execução & Metodologia</summary>
          <p class="tiny muted mt-2" style="line-height:1.6">${esc(locData.rules)}</p>
        </details>
      ` : ''}

      <!-- Seletor limpo de divisões -->
      <div class="between mb-3">
        <div class="row-wrap">
          ${locData.splits.map(split => `
            <button
              type="button"
              class="routine-pill ${activeSplit && split.id === activeSplit.id ? 'active' : ''}"
              data-action="split-select"
              data-id="${esc(split.id)}"
            >${esc(split.name)}</button>
          `).join('')}
        </div>
        ${activeSplit ? `
          <div class="row" style="gap:2px">
            <button type="button" class="btn btn-icon" data-action="split-edit" data-id="${esc(activeSplit.id)}" aria-label="Renomear">✎</button>
            <button type="button" class="btn btn-icon danger" data-action="split-del" data-id="${esc(activeSplit.id)}" aria-label="Excluir">✕</button>
          </div>
        ` : ''}
      </div>

      <!-- Timer de Descanso opcional -->
      <div class="card mb-3 between" id="rest-timer-card" style="padding:10px 14px">
        <div class="row">
          <span class="label" style="margin:0">Cronômetro opcional</span>
          <span class="mono bold primary" id="rest-val" style="font-size:17px">${fmtTimer(restTimer.sec)}</span>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="60">60s</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="90">90s</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="rest-start" data-sec="120">2m</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="rest-adj" data-delta="15">+15s</button>
          ${restTimer.sec > 0 ? `<button type="button" class="btn btn-xs btn-rose" data-action="rest-stop">Parar</button>` : ''}
        </div>
      </div>

      ${activeSplit ? `
        <div class="col">
          ${activeSplit.exercises.map(renderExerciseCard).join('')}
          <div class="row-wrap mt-1">
            <button type="button" class="btn btn-sm btn-primary" data-action="workout-sub" data-sub="piscina">+ Escolher da Piscina (com GIFs)</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="ex-add">+ Criar Exercício Manual</button>
          </div>
        </div>
      ` : `<p class="small muted">Crie uma divisão de treino acima.</p>`}
    </section>
  `;
}

/* -------------------- RENDER: PISCINA COMPLETA DE EXERCÍCIOS & ALONGAMENTOS -------------------- */
function renderPoolCardsHtml() {
  const envFilter = state.ui.poolEnvFilter || 'Todos';
  const groupFilter = state.ui.poolGroupFilter || 'Todos';
  const query = (state.ui.poolSearch || '').trim().toLowerCase();

  const list = EXERCISE_POOL.filter(item =>
    (envFilter === 'Todos' || item.env === envFilter) &&
    (groupFilter === 'Todos' || item.group === groupFilter) &&
    (!query || `${item.name} ${item.group} ${item.enQuery} ${item.note}`.toLowerCase().includes(query))
  );

  if (!list.length) {
    return `<p class="small muted">Nenhum exercício encontrado neste filtro.</p>`;
  }

  return list.map(raw => {
    const item = resolvePoolItemWithOverride(raw);
    const isStretch = item.env === 'alongamento';
    return `
      <div class="card col" style="gap:8px">
        <div class="between" style="align-items:flex-start">
          <div>
            <div class="row-wrap" style="gap:4px">
              <span class="badge badge-cyan">${esc(item.group)}</span>
              <span class="badge">${esc(item.env)}</span>
            </div>
            <strong class="small mt-1" style="display:block;font-size:14px">${esc(item.name)}</strong>
          </div>
        </div>

        ${renderExerciseDemoBlock(item, {
          compact: true,
          showRefetch: true,
          refetchAttrs: `data-action="pool-refetch" data-pid="${esc(item.id)}"`
        })}

        <div class="row-wrap" style="justify-content:space-between">
          <button type="button" class="btn btn-xs btn-ghost" data-action="pool-demo" data-pid="${esc(item.id)}">Ampliar</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="pool-add-to-workout" data-pid="${esc(item.id)}">
            ${isStretch ? '+ Add Alongamento' : '+ Add ao Treino'}
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function renderPiscinaSubTab() {
  const envFilter = state.ui.poolEnvFilter || 'Todos';
  const groupFilter = state.ui.poolGroupFilter || 'Todos';

  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Biblioteca Visual · ${EXERCISE_POOL.length} movimentos gratuitos</div>
          <div class="sec-title">Piscina de Exercícios & Alongamentos</div>
          <div class="sec-sub">Adicione ao seu treino com 1 clique ou clique em <strong>↻ Rebuscar outra imagem/GIF</strong> caso alguma mídia saia do ar.</div>
        </div>
      </div>

      <div class="row-wrap mb-2">
        <input
          class="input flex-1"
          id="pool-search-inp"
          placeholder="Buscar exercício ou alongamento (ex: supino, flexão, barra, posterior)..."
          value="${esc(state.ui.poolSearch || '')}"
          data-action="pool-search"
        >
      </div>

      <div class="row-wrap mb-2">
        ${POOL_ENVS.map(([val, lbl]) => `
          <button type="button" class="btn btn-xs ${envFilter === val ? 'btn-primary' : 'btn-ghost'}" data-action="pool-env" data-env="${val}">${lbl}</button>
        `).join('')}
      </div>

      <div class="row-wrap mb-3">
        ${POOL_GROUPS.map(grp => `
          <button type="button" class="btn btn-xs ${groupFilter === grp ? 'btn-cyan' : 'btn-ghost'}" data-action="pool-group" data-group="${grp}">${grp}</button>
        `).join('')}
      </div>

      <div class="grid-2" id="pool-grid">
        ${renderPoolCardsHtml()}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: MENTE -------------------- */
function renderMenteSubTab() {
  const mind = state.workout.mind;
  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Protocolos Guiados</div>
          <div class="sec-title">Respiração Configurável</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="breath-add">+ Respiração</button>
      </div>

      <div class="grid-2">
        ${mind.breathingPatterns.map(pat => `
          <div class="card col" style="gap:8px">
            <div class="between">
              <div>
                <div class="small bold">${esc(pat.name)}</div>
                <div class="tiny mono primary mt-1">${pat.inhale}s insp · ${pat.hold1}s seg · ${pat.exhale}s exp${pat.hold2 ? ` · ${pat.hold2}s pausa` : ''} · ${pat.cycles} ciclos</div>
              </div>
              <div class="row" style="gap:0">
                <button type="button" class="btn btn-icon" data-action="breath-edit" data-id="${esc(pat.id)}" aria-label="Editar">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="breath-del" data-id="${esc(pat.id)}" aria-label="Excluir">✕</button>
              </div>
            </div>
            ${pat.desc ? `<div class="tiny muted">${esc(pat.desc)}</div>` : ''}
            <button type="button" class="btn btn-xs btn-cyan" data-action="breath-run" data-id="${esc(pat.id)}">▶ Iniciar</button>
          </div>
        `).join('')}
      </div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <div class="between mb-3">
          <div>
            <div class="sec-kicker">Links YouTube</div>
            <div class="sec-title">Meditação</div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-action="mind-link-add" data-kind="meditationLinks">+ Vídeo</button>
        </div>
        <div class="col">
          ${mind.meditationLinks.map(item => `
            <div class="card between">
              <div class="flex-1">
                <div class="small bold">${esc(item.title)}</div>
                <div class="tiny dim mono">${item.durationMin || 10} min</div>
              </div>
              <div class="row" style="gap:3px">
                <a class="btn btn-xs btn-cyan" href="${esc(safeHref(item.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>
                <button type="button" class="btn btn-icon" data-action="mind-link-edit" data-kind="meditationLinks" data-id="${esc(item.id)}" aria-label="Editar">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="mind-link-del" data-kind="meditationLinks" data-id="${esc(item.id)}" aria-label="Excluir">✕</button>
              </div>
            </div>
          `).join('') || `<p class="tiny muted">Adicione seus vídeos favoritos de meditação.</p>`}
        </div>
      </section>

      <section class="panel">
        <div class="between mb-3">
          <div>
            <div class="sec-kicker">Links YouTube</div>
            <div class="sec-title">Hipnose</div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-action="mind-link-add" data-kind="hypnosisLinks">+ Vídeo</button>
        </div>
        <div class="col">
          ${mind.hypnosisLinks.map(item => `
            <div class="card between">
              <div class="flex-1">
                <div class="small bold">${esc(item.title)}</div>
                <div class="tiny dim mono">${item.durationMin || 15} min</div>
              </div>
              <div class="row" style="gap:3px">
                <a class="btn btn-xs btn-cyan" href="${esc(safeHref(item.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>
                <button type="button" class="btn btn-icon" data-action="mind-link-edit" data-kind="hypnosisLinks" data-id="${esc(item.id)}" aria-label="Editar">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="mind-link-del" data-kind="hypnosisLinks" data-id="${esc(item.id)}" aria-label="Excluir">✕</button>
              </div>
            </div>
          `).join('') || `<p class="tiny muted">Adicione seus vídeos de auto-hipnose.</p>`}
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Referência prática</div>
          <div class="sec-title">Guia de Meditação & Respiração</div>
        </div>
        <button type="button" class="btn btn-sm btn-cyan" data-action="mind-run-free">▶ Sessão Livre</button>
      </div>
      ${MIND_GUIDES_HTML}
    </section>
  `;
}

/* -------------------- RENDER: ALONGAMENTO -------------------- */
function renderAlongamentoSubTab() {
  const stretch = state.workout.stretching;
  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Rotinas passo a passo</div>
          <div class="sec-title">Alongamentos Montados</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-cyan" data-action="open-stretch-pool">+ Da Piscina</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="str-routine-add">+ Rotina</button>
        </div>
      </div>

      <div class="col">
        ${stretch.routines.map(rt => `
          <div class="card col">
            <div class="between" style="padding-bottom:8px;border-bottom:1px solid var(--border-soft)">
              <div>
                <strong class="small">${esc(rt.name)}</strong>
                <div class="tiny dim mono">${rt.items.length} movimentos</div>
              </div>
              <div class="row-wrap" style="gap:4px">
                <button type="button" class="btn btn-xs btn-primary" data-action="str-routine-run" data-id="${esc(rt.id)}">▶ Seguir</button>
                <button type="button" class="btn btn-xs btn-ghost" data-action="str-item-add" data-rid="${esc(rt.id)}">+ Movimento</button>
                <button type="button" class="btn btn-icon" data-action="str-routine-edit" data-id="${esc(rt.id)}" aria-label="Editar rotina">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="str-routine-del" data-id="${esc(rt.id)}" aria-label="Excluir rotina">✕</button>
              </div>
            </div>

            ${rt.items.map(item => `
              <div class="health-row">
                <div class="flex-1">
                  <div class="small">${esc(item.name)} <span class="tiny mono primary">${fmtDurationShort(item.durationSec)}</span></div>
                  ${item.note ? `<div class="tiny dim">${esc(item.note)}</div>` : ''}
                </div>
                <div class="row" style="gap:2px">
                  <button type="button" class="btn btn-xs btn-cyan" data-action="str-item-demo" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}">▶ GIF</button>
                  <button type="button" class="btn btn-icon" data-action="str-item-edit" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}" aria-label="Editar">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="str-item-del" data-rid="${esc(rt.id)}" data-id="${esc(item.id)}" aria-label="Excluir">✕</button>
                </div>
              </div>
            `).join('') || `<p class="tiny dim">Sem movimentos ainda.</p>`}
          </div>
        `).join('')}
      </div>
    </section>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Vídeos & Playlists</div>
          <div class="sec-title">Alongamento Guiado</div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-action="str-pl-add">+ Playlist</button>
      </div>
      <div class="grid-2">
        ${stretch.playlists.map(pl => `
          <div class="card between">
            <div class="flex-1">
              <div class="small bold">${esc(pl.title)}</div>
              <div class="tiny dim mono">${pl.durationMin || 10} min</div>
            </div>
            <div class="row" style="gap:3px">
              <a class="btn btn-xs btn-cyan" href="${esc(safeHref(pl.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>
              <button type="button" class="btn btn-icon" data-action="str-pl-edit" data-id="${esc(pl.id)}" aria-label="Editar">✎</button>
              <button type="button" class="btn btn-icon danger" data-action="str-pl-del" data-id="${esc(pl.id)}" aria-label="Excluir">✕</button>
            </div>
          </div>
        `).join('') || `<p class="tiny muted">Adicione playlists de alongamento do YouTube.</p>`}
      </div>
    </section>
  `;
}

export function renderTreino() {
  const sub = state.subTabs.workout || 'treinar';
  const nav = renderSubNav(sub);
  if (sub === 'piscina') return nav + renderPiscinaSubTab();
  if (sub === 'mente') return nav + renderMenteSubTab();
  if (sub === 'alongamento') return nav + renderAlongamentoSubTab();
  return nav + renderTreinarSubTab();
}

/* -------------------- MODAIS -------------------- */
function openDemoModalWithRefetch(item, onUpdateUrl) {
  openModal(
    `Execução — ${item.name}`,
    renderExerciseDemoBlock(item, {
      showRefetch: true,
      refetchAttrs: `id="demo-refetch-btn"`
    }),
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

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

function openAddPoolToTargetModal(poolItem, render) {
  const resolved = resolvePoolItemWithOverride(poolItem);
  const isStretch = resolved.env === 'alongamento';

  if (isStretch) {
    const routines = state.workout.stretching.routines || [];
    if (!routines.length) return toast('Crie uma rotina de alongamento primeiro.', 'amber');
    openModal(
      `Adicionar "${resolved.name}"`,
      `
        <div class="field">
          <label class="label">Escolha a rotina de alongamento</label>
          <select class="select" id="ap-target">
            ${routines.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field mb-0">
          <label class="label">Duração (segundos)</label>
          <input class="input" type="number" min="10" id="ap-dur" value="45">
        </div>
      `,
      `<button type="button" class="btn btn-primary" id="ap-go">Adicionar</button>`
    );

    document.getElementById('ap-go').onclick = () => {
      const rt = routines.find(r => r.id === document.getElementById('ap-target').value);
      if (!rt) return;
      rt.items.push({
        id: uid('si'),
        name: resolved.name,
        durationSec: Math.max(10, Number(document.getElementById('ap-dur').value) || 45),
        note: resolved.note || '',
        demoKey: resolved.demoKey || 'stretch',
        fdbId: resolved.fdbId || '',
        mediaUrl: resolved.mediaUrl || ''
      });
      saveState();
      closeModal();
      render();
      toast(`Adicionado em "${rt.name}"!`, 'emerald');
    };
    return;
  }

  const allTargets = LOC_KEYS.flatMap(lk =>
    (state.workout.locations[lk]?.splits || []).map(sp => ({
      val: `${lk}|${sp.id}`,
      label: `${LOC_META[lk].short} → ${sp.name}`
    }))
  );

  openModal(
    `Adicionar "${resolved.name}"`,
    `
      <div class="field">
        <label class="label">Escolha o treino de destino</label>
        <select class="select" id="ap-target">
          ${allTargets.map(t => `<option value="${esc(t.val)}">${esc(t.label)}</option>`).join('')}
        </select>
      </div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">Séries válidas</label><input class="input" type="number" min="1" id="ap-sets" value="3"></div>
        <div class="field mb-0"><label class="label">Repetições / Metodologia</label><input class="input" id="ap-reps" value="No Reps (até falha)"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="ap-go">Adicionar</button>`
  );

  document.getElementById('ap-go').onclick = () => {
    const [lk, spId] = document.getElementById('ap-target').value.split('|');
    const sp = state.workout.locations[lk]?.splits.find(s => s.id === spId);
    if (!sp) return;
    sp.exercises.push({
      id: uid('ex'),
      name: resolved.name,
      group: resolved.group || '',
      sets: Math.max(1, Number(document.getElementById('ap-sets').value) || 3),
      reps: document.getElementById('ap-reps').value.trim() || 'No Reps',
      restSec: lk === 'academia' ? 0 : 75,
      note: resolved.note || '',
      load: '',
      demoKey: resolved.demoKey || '',
      fdbId: resolved.fdbId || '',
      mediaUrl: resolved.mediaUrl || '',
      history: []
    });
    saveState();
    closeModal();
    render();
    toast(`"${resolved.name}" adicionado em ${sp.name}!`, 'emerald');
  };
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

    if (split) {
      split.name = name;
    } else {
      const id = uid('sp');
      locData.splits.push({ id, name, exercises: [] });
      state.ui.activeSplitIds[locKey] = id;
    }

    saveState();
    closeModal();
    render();
  };
}

function openExerciseModal(split, exercise, render) {
  const currentDemo = exercise?.demoKey || '';
  openModal(
    exercise ? 'Editar Exercício' : 'Novo Exercício',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome</label><input class="input" id="fex-n" value="${esc(exercise ? exercise.name : '')}"></div>
        <div class="field"><label class="label">Grupo muscular</label><input class="input" id="fex-g" value="${esc(exercise ? exercise.group : '')}" placeholder="Ex: Peitoral, Costas, Quadríceps"></div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label">Séries válidas</label><input class="input" type="number" min="1" id="fex-s" value="${esc(exercise ? exercise.sets : 3)}"></div>
        <div class="field"><label class="label">Reps</label><input class="input" id="fex-r" value="${esc(exercise ? exercise.reps : 'No Reps (até falha)')}"></div>
        <div class="field"><label class="label">Descanso s (0 = livre)</label><input class="input" type="number" min="0" id="fex-d" value="${esc(exercise ? exercise.restSec : 0)}"></div>
      </div>
      <div class="field"><label class="label">Nota técnica / Observação</label><input class="input" id="fex-no" value="${esc(exercise ? exercise.note : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Animação offline (SVG)</label>
          <select class="select" id="fex-dk">
            <option value="">Automático pelo nome</option>
            ${DEMO_KEYS.map(k => `<option value="${k}" ${currentDemo === k ? 'selected' : ''}>${esc(getDemoMeta(k).label)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">URL de GIF / Imagem / YouTube</label>
          <div class="row">
            <input class="input flex-1" id="fex-mu" value="${esc(exercise ? exercise.mediaUrl : '')}" placeholder="https://...gif">
            <button type="button" class="btn btn-xs btn-cyan" id="fex-refetch" title="Buscar GIF grátis online">↻ Buscar</button>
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
        saveState();
        render();
        openExerciseModal(split, exercise, render);
      }
    });
  };

  document.getElementById('fex-save').onclick = () => {
    const name = document.getElementById('fex-n').value.trim();
    if (!name) return;

    const payload = {
      name,
      group: document.getElementById('fex-g').value.trim(),
      sets: Math.max(1, Number(document.getElementById('fex-s').value) || 3),
      reps: document.getElementById('fex-r').value.trim(),
      restSec: Math.max(0, Number(document.getElementById('fex-d').value) || 0),
      note: document.getElementById('fex-no').value.trim(),
      demoKey: document.getElementById('fex-dk').value,
      mediaUrl: document.getElementById('fex-mu').value.trim()
    };

    if (exercise) Object.assign(exercise, payload);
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
        <div class="field"><label class="label">Carga</label><input class="input" id="fl-c" value="${esc(exercise.load || '')}" placeholder="Ex: 22kg"></div>
        <div class="field"><label class="label">Reps feitas</label><input class="input" id="fl-r" value="${esc(exercise.reps || '')}" placeholder="Ex: 10"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fl-save">Registrar</button>`
  );

  document.getElementById('fl-save').onclick = () => {
    const load = document.getElementById('fl-c').value.trim();
    const reps = document.getElementById('fl-r').value.trim();
    exercise.load = load;
    exercise.history = exercise.history || [];
    exercise.history.push({ id: uid('h'), date: todayISO(), load, reps });

    saveState();
    closeModal();
    render();
    toast('Carga salva!', 'emerald');
  };
}

function openBreathingModal(pat, render) {
  openModal(
    pat ? 'Editar Respiração' : 'Novo Padrão de Respiração',
    `
      <div class="field"><label class="label">Nome</label><input class="input" id="fbr-n" value="${esc(pat ? pat.name : '')}" placeholder="Ex: Box Breathing"></div>
      <div class="field"><label class="label">Descrição / Quando usar</label><input class="input" id="fbr-d" value="${esc(pat ? pat.desc : '')}"></div>
      <div class="grid-4">
        <div class="field"><label class="label">Inspirar (s)</label><input class="input" type="number" min="1" id="fbr-i" value="${esc(pat ? pat.inhale : 4)}"></div>
        <div class="field"><label class="label">Segurar (s)</label><input class="input" type="number" min="0" id="fbr-h1" value="${esc(pat ? pat.hold1 : 4)}"></div>
        <div class="field"><label class="label">Expirar (s)</label><input class="input" type="number" min="1" id="fbr-e" value="${esc(pat ? pat.exhale : 4)}"></div>
        <div class="field"><label class="label">Pausa (s)</label><input class="input" type="number" min="0" id="fbr-h2" value="${esc(pat ? pat.hold2 : 4)}"></div>
      </div>
      <div class="field mb-0"><label class="label">Número de ciclos</label><input class="input" type="number" min="1" id="fbr-c" value="${esc(pat ? pat.cycles : 6)}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fbr-save">Salvar</button>`
  );

  document.getElementById('fbr-save').onclick = () => {
    const name = document.getElementById('fbr-n').value.trim();
    if (!name) return;
    const payload = {
      name,
      desc: document.getElementById('fbr-d').value.trim(),
      inhale: Math.max(1, Number(document.getElementById('fbr-i').value) || 4),
      hold1: Math.max(0, Number(document.getElementById('fbr-h1').value) || 0),
      exhale: Math.max(1, Number(document.getElementById('fbr-e').value) || 4),
      hold2: Math.max(0, Number(document.getElementById('fbr-h2').value) || 0),
      cycles: Math.max(1, Number(document.getElementById('fbr-c').value) || 5)
    };
    if (pat) Object.assign(pat, payload);
    else state.workout.mind.breathingPatterns.push({ id: uid('br'), ...payload });
    saveState();
    closeModal();
    render();
  };
}

function openVideoLinkModal(list, item, titleLabel, render) {
  openModal(
    item ? `Editar ${titleLabel}` : `Adicionar ${titleLabel}`,
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fvl-t" value="${esc(item ? item.title : '')}"></div>
      <div class="field"><label class="label">URL do YouTube</label><input class="input" id="fvl-u" value="${esc(item ? item.url : '')}" placeholder="https://www.youtube.com/watch?v=..."></div>
      <div class="field mb-0"><label class="label">Duração estimada (min)</label><input class="input" type="number" min="1" id="fvl-m" value="${esc(item ? item.durationMin : 10)}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fvl-save">Salvar</button>`
  );

  document.getElementById('fvl-save').onclick = () => {
    const title = document.getElementById('fvl-t').value.trim();
    const url = document.getElementById('fvl-u').value.trim();
    if (!title) return;
    const payload = { title, url, durationMin: Math.max(1, Number(document.getElementById('fvl-m').value) || 10) };
    if (item) Object.assign(item, payload);
    else list.push({ id: uid('vl'), ...payload });
    saveState();
    closeModal();
    render();
  };
}

function openStretchRoutineModal(rt, render) {
  openModal(
    rt ? 'Editar Rotina de Alongamento' : 'Nova Rotina de Alongamento',
    `<input class="input" id="fsr-n" value="${esc(rt ? rt.name : '')}" placeholder="Ex: Mobilidade de Ombros e Coluna">`,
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
    item ? 'Editar Movimento' : 'Novo Movimento de Alongamento',
    `
      <div class="field"><label class="label">Nome</label><input class="input" id="fsi-n" value="${esc(item ? item.name : '')}"></div>
      <div class="grid-2">
        <div class="field"><label class="label">Duração (segundos)</label><input class="input" type="number" min="5" id="fsi-s" value="${esc(item ? item.durationSec : 45)}"></div>
        <div class="field"><label class="label">URL de GIF / Imagem</label><input class="input" id="fsi-m" value="${esc(item ? item.mediaUrl : '')}" placeholder="Opcional"></div>
      </div>
      <div class="field mb-0"><label class="label">Instrução / Nota</label><input class="input" id="fsi-no" value="${esc(item ? item.note : '')}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fsi-save">Salvar</button>`
  );
  document.getElementById('fsi-save').onclick = () => {
    const name = document.getElementById('fsi-n').value.trim();
    if (!name) return;
    const payload = {
      name,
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
  'workout-sub': (el, render) => {
    state.subTabs.workout = el.dataset.sub;
    saveState();
    render();
  },
  'open-stretch-pool': (_, render) => {
    state.subTabs.workout = 'piscina';
    state.ui.poolEnvFilter = 'alongamento';
    state.ui.poolGroupFilter = 'Todos';
    saveState();
    render();
  },
  'workout-wizard': () => openWorkoutWizardModal(),
  'workout-start-direct': () => {
    const { key } = getCurrentLocation();
    launchDirectSplit(key, getActiveSplit(key));
  },
  'session-start-workout': () => {
    closeModal();
    openWorkoutWizardModal();
  },
  'workout-loc': (el, render) => {
    if (LOC_KEYS.includes(el.dataset.loc)) {
      state.ui.activeWorkoutLoc = el.dataset.loc;
      saveState();
      render();
    }
  },
  'workout-toggle-today': (_, render) => {
    const today = todayISO();
    state.tracker.workoutDoneDate = state.tracker.workoutDoneDate === today ? null : today;
    saveState();
    render();
  },
  'split-select': (el, render) => {
    const { key } = getCurrentLocation();
    state.ui.activeSplitIds[key] = el.dataset.id;
    saveState();
    render();
  },
  'split-add': (_, render) => openSplitModal(null, render),
  'split-edit': (el, render) => {
    const { data } = getCurrentLocation();
    openSplitModal(data.splits.find(s => s.id === el.dataset.id), render);
  },
  'split-del': (el, render) => {
    const { key, data } = getCurrentLocation();
    confirmModal('Excluir Divisão', 'Remover esta divisão e seus exercícios?', () => {
      data.splits = data.splits.filter(s => s.id !== el.dataset.id);
      state.ui.activeSplitIds[key] = data.splits[0]?.id || '';
      saveState();
      render();
    });
  },
  'rest-start': (el, render) => {
    startRest(Number(el.dataset.sec) || 60);
    render();
  },
  'rest-adj': (el) => adjustRest(el.dataset.delta),
  'rest-stop': (_, render) => {
    stopRest();
    render();
  },
  'ex-demo': (el, render) => {
    const ex = getActiveSplit()?.exercises.find(x => x.id === el.dataset.id);
    if (!ex) return;
    openDemoModalWithRefetch(ex, (newUrl) => {
      ex.mediaUrl = newUrl;
      saveState();
      render();
    });
  },
  'ex-add': (_, render) => {
    const split = getActiveSplit();
    if (split) openExerciseModal(split, null, render);
  },
  'ex-edit': (el, render) => {
    const split = getActiveSplit();
    if (!split) return;
    openExerciseModal(split, split.exercises.find(x => x.id === el.dataset.id), render);
  },
  'ex-del': (el, render) => {
    const split = getActiveSplit();
    if (!split) return;
    split.exercises = split.exercises.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  },
  'ex-move': (el, render) => {
    const split = getActiveSplit();
    if (!split) return;
    const fromIdx = split.exercises.findIndex(x => x.id === el.dataset.id);
    const toIdx = fromIdx + Number(el.dataset.dir);
    if (fromIdx >= 0 && toIdx >= 0 && toIdx < split.exercises.length) {
      [split.exercises[fromIdx], split.exercises[toIdx]] = [split.exercises[toIdx], split.exercises[fromIdx]];
      saveState();
      render();
    }
  },
  'ex-log': (el, render) => {
    const exercise = getActiveSplit()?.exercises.find(x => x.id === el.dataset.id);
    if (exercise) openLoadLogModal(exercise, render);
  },
  'ex-hist-del': (el, render) => {
    const exercise = getActiveSplit()?.exercises.find(x => x.id === el.dataset.eid);
    if (!exercise?.history) return;
    exercise.history = exercise.history.filter(entry => entry.id !== el.dataset.hid);
    saveState();
    render();
  },

  /* --- Piscina de Exercícios --- */
  'pool-env': (el, render) => {
    state.ui.poolEnvFilter = el.dataset.env;
    render();
  },
  'pool-group': (el, render) => {
    state.ui.poolGroupFilter = el.dataset.group;
    render();
  },
  'pool-demo': (el, render) => {
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    if (!raw) return;
    const item = resolvePoolItemWithOverride(raw);
    openDemoModalWithRefetch(item, (newUrl) => {
      state.workout.poolMediaOverrides = state.workout.poolMediaOverrides || {};
      state.workout.poolMediaOverrides[raw.id] = newUrl;
      saveState();
      render();
    });
  },
  'pool-refetch': (el, render) => {
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    if (!raw) return;
    openRefetchMediaModal(raw.name, raw.enQuery || raw.name, (newUrl) => {
      state.workout.poolMediaOverrides = state.workout.poolMediaOverrides || {};
      state.workout.poolMediaOverrides[raw.id] = newUrl;
      saveState();
      render();
    });
  },
  'pool-add-to-workout': (el, render) => {
    const raw = EXERCISE_POOL.find(p => p.id === el.dataset.pid);
    if (raw) openAddPoolToTargetModal(raw, render);
  },

  /* --- Mente --- */
  'breath-add': (_, render) => openBreathingModal(null, render),
  'breath-edit': (el, render) => openBreathingModal(state.workout.mind.breathingPatterns.find(p => p.id === el.dataset.id), render),
  'breath-del': (el, render) => {
    state.workout.mind.breathingPatterns = state.workout.mind.breathingPatterns.filter(p => p.id !== el.dataset.id);
    saveState();
    render();
  },
  'breath-run': (el) => {
    const pat = state.workout.mind.breathingPatterns.find(p => p.id === el.dataset.id);
    if (!pat) return;
    startCustomSession({
      mode: 'mind',
      refId: pat.id,
      title: `Respiração · ${pat.name}`,
      steps: [{ id: pat.id, kind: 'breathing', badge: 'RESPIRAÇÃO GUIADA', title: pat.name, note: pat.desc, pattern: pat }]
    });
  },
  'mind-run-free': () => {
    startCustomSession({
      mode: 'mind',
      refId: 'free',
      title: 'Mente · Sessão Livre',
      steps: [{ id: 'mind_free', kind: 'mind-free', badge: 'MENTE · LIVRE', title: 'Meditação & Respiração Livre', stopwatch: true }]
    });
  },
  'mind-link-add': (el, render) => {
    const kind = el.dataset.kind;
    openVideoLinkModal(state.workout.mind[kind], null, kind === 'hypnosisLinks' ? 'Hipnose' : 'Meditação', render);
  },
  'mind-link-edit': (el, render) => {
    const kind = el.dataset.kind;
    const item = state.workout.mind[kind]?.find(x => x.id === el.dataset.id);
    openVideoLinkModal(state.workout.mind[kind], item, kind === 'hypnosisLinks' ? 'Hipnose' : 'Meditação', render);
  },
  'mind-link-del': (el, render) => {
    const kind = el.dataset.kind;
    state.workout.mind[kind] = (state.workout.mind[kind] || []).filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  },

  /* --- Alongamento --- */
  'str-routine-add': (_, render) => openStretchRoutineModal(null, render),
  'str-routine-edit': (el, render) => openStretchRoutineModal(state.workout.stretching.routines.find(r => r.id === el.dataset.id), render),
  'str-routine-del': (el, render) => {
    confirmModal('Excluir Rotina', 'Remover esta rotina de alongamento?', () => {
      state.workout.stretching.routines = state.workout.stretching.routines.filter(r => r.id !== el.dataset.id);
      saveState();
      render();
    });
  },
  'str-routine-run': (el) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.id);
    if (!rt || !rt.items.length) return toast('Adicione movimentos primeiro.', 'amber');
    startCustomSession({
      mode: 'stretch',
      refId: rt.id,
      title: `Alongamento · ${rt.name}`,
      steps: rt.items.map(item => ({
        id: item.id,
        kind: 'stretch-item',
        badge: 'ALONGAMENTO',
        title: item.name,
        rawName: item.name,
        note: item.note,
        demoKey: item.demoKey || 'stretch',
        mediaUrl: item.mediaUrl || '',
        demoItem: item,
        durationSec: Number(item.durationSec) || 45
      }))
    });
  },
  'str-item-add': (el, render) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid);
    if (rt) openStretchItemModal(rt, null, render);
  },
  'str-item-edit': (el, render) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid);
    const item = rt?.items.find(i => i.id === el.dataset.id);
    if (rt && item) openStretchItemModal(rt, item, render);
  },
  'str-item-del': (el, render) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid);
    if (!rt) return;
    rt.items = rt.items.filter(i => i.id !== el.dataset.id);
    saveState();
    render();
  },
  'str-item-demo': (el, render) => {
    const rt = state.workout.stretching.routines.find(r => r.id === el.dataset.rid);
    const item = rt?.items.find(i => i.id === el.dataset.id);
    if (!item) return;
    openDemoModalWithRefetch(item, (newUrl) => {
      item.mediaUrl = newUrl;
      saveState();
      render();
    });
  },
  'str-pl-add': (_, render) => openVideoLinkModal(state.workout.stretching.playlists, null, 'Playlist de Alongamento', render),
  'str-pl-edit': (el, render) => {
    const pl = state.workout.stretching.playlists.find(p => p.id === el.dataset.id);
    openVideoLinkModal(state.workout.stretching.playlists, pl, 'Playlist de Alongamento', render);
  },
  'str-pl-del': (el, render) => {
    state.workout.stretching.playlists = state.workout.stretching.playlists.filter(p => p.id !== el.dataset.id);
    saveState();
    render();
  }
};

export function handleTreinoClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleTreinoInput(act, el) {
  if (act !== 'pool-search') return false;
  state.ui.poolSearch = el.value;
  const grid = document.getElementById('pool-grid');
  if (grid) grid.innerHTML = renderPoolCardsHtml();
  return true;
}
