import { state } from '../state.js';
import { uid, esc, fmtTimer, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { closeModal } from '../ui.js';
import { RECIPE_POOL } from './recipePool.js';
import { playSfx } from './sound.js';
import { fireSystemNotification } from './notifications.js';
import { acquireWakeLock, releaseWakeLock, haptic } from './permissions.js';

/* ==================== MODO COZINHA SIMPLES & LIMPO ==================== */
export const kitchen = {
  active: false,
  activeRecipeId: '',
  checkedIngredients: {},
  checkedSteps: {},
  timers: [], // [{ id, label, totalSec, secLeft, running, ringing }]
  tickId: null
};

function getAllRecipes() {
  const userCombos = (state.diet?.combos || []).map(c => ({
    ...c,
    source: 'combo',
    steps: Array.isArray(c.steps) && c.steps.length
      ? c.steps
      : (c.prepNote ? [c.prepNote] : ['Separe os ingredientes, tempere a gosto e prepare.']),
    timers: Array.isArray(c.timers) ? c.timers : []
  }));
  const poolItems = RECIPE_POOL.map(r => ({ ...r, source: 'pool' }));
  return [...userCombos, ...poolItems];
}

function syncKitchenTimersNow() {
  if (!kitchen.timers.length) return;
  let rang = false;
  const now = Date.now();

  kitchen.timers.forEach(t => {
    if (!t.running) return;
    if (!t.endTime) t.endTime = now + Math.max(0, t.secLeft) * 1000;
    const remMs = Math.max(0, t.endTime - now);
    t.secLeft = Math.ceil(remMs / 1000);
    const clk = document.getElementById(`kt-clk-${t.id}`);
    if (clk) clk.textContent = fmtTimer(t.secLeft);
    if (remMs <= 0) {
      t.running = false;
      t.endTime = 0;
      t.secLeft = 0;
      t.ringing = true;
      rang = true;
      toast(`Pronto: ${t.label}!`, 'emerald');
      fireSystemNotification('HollowOS Cozinha', `Timer finalizado: ${t.label}`);
    }
  });

  if (rang) {
    playSfx('alarm');
    haptic('alarm');
    renderKitchenOverlay();
  }
}

function ensureKitchenTicker() {
  if (kitchen.tickId) return;
  kitchen.tickId = setInterval(() => {
    if (!kitchen.active && !kitchen.timers.some(t => t.running)) return;
    syncKitchenTimersNow();
  }, 250);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && kitchen.timers.some(t => t.running)) {
      syncKitchenTimersNow();
    }
  });
}

export function addKitchenTimer(label, minutes) {
  const sec = Math.max(10, Math.round((Number(minutes) || 10) * 60));
  kitchen.timers.push({
    id: uid('kt'),
    label: String(label || 'Timer').trim(),
    totalSec: sec,
    secLeft: sec,
    endTime: Date.now() + sec * 1000,
    running: true,
    ringing: false
  });
  ensureKitchenTicker();
  haptic('light');
  playSfx('pop');
  renderKitchenOverlay();
}

export function openKitchenMode(initialRecipeId = null) {
  closeModal();
  kitchen.active = true;
  const all = getAllRecipes();

  if (initialRecipeId && all.some(r => r.id === initialRecipeId)) {
    kitchen.activeRecipeId = initialRecipeId;
  } else if (!kitchen.activeRecipeId || !all.some(r => r.id === kitchen.activeRecipeId)) {
    const first = all.find(r => r.category === 'principal') || all[0];
    kitchen.activeRecipeId = first?.id || '';
  }

  ensureKitchenTicker();
  acquireWakeLock('kitchen');
  playSfx('pop');
  renderKitchenOverlay();
}

export function closeKitchenMode() {
  kitchen.active = false;
  releaseWakeLock('kitchen');
  if (!kitchen.timers.some(t => t.running) && kitchen.tickId) {
    clearInterval(kitchen.tickId);
    kitchen.tickId = null;
  }
  const el = document.getElementById('kitchen-overlay');
  if (el) {
    el.classList.add('hidden');
    el.innerHTML = '';
  }
}

export function renderKitchenOverlay() {
  const el = document.getElementById('kitchen-overlay');
  if (!el) return;
  if (!kitchen.active) {
    el.classList.add('hidden');
    return;
  }

  el.classList.remove('hidden');
  const all = getAllRecipes();
  const recipe = all.find(r => r.id === kitchen.activeRecipeId) || all[0] || null;
  const runningCount = kitchen.timers.filter(t => t.running).length;

  el.innerHTML = `
    <div class="kitchen-shell" style="max-width:860px">
      <!-- TOPO LIMPO -->
      <div class="between" style="border-bottom:1px solid var(--border);padding-bottom:10px;gap:8px;flex-wrap:wrap">
        <div class="row" style="gap:8px">
          <span class="badge badge-cyan">${icon('flame', 12)} Modo Cozinha</span>
          <select class="select tiny" id="kt-recipe-sel" style="max-width:260px;padding:5px 8px" data-action="kitchen-pick-recipe" aria-label="Escolher receita">
            <optgroup label="Meu Cardápio">
              ${all.filter(r => r.source === 'combo').map(r => `<option value="${esc(r.id)}" ${recipe?.id === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
            </optgroup>
            <optgroup label="Pool de Receitas">
              ${all.filter(r => r.source === 'pool').map(r => `<option value="${esc(r.id)}" ${recipe?.id === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
            </optgroup>
          </select>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs btn-ghost" data-action="open-music-modal">${icon('music', 13)}</button>
          <button type="button" class="btn btn-xs btn-rose" data-action="kitchen-close">Sair ✕</button>
        </div>
      </div>

      <!-- 2 BLOCOS CALMOS: RECEITA À ESQUERDA, TIMERS À DIREITA -->
      <div class="kitchen-grid">
        <div class="card col" style="gap:12px">
          ${recipe ? `
            <div>
              <div class="small bold primary" style="font-size:15px">${esc(recipe.name)}</div>
              ${recipe.prepNote ? `<div class="tiny muted mt-1">${esc(recipe.prepNote)}</div>` : ''}
            </div>

            ${(recipe.timers || []).length ? `
              <div class="row-wrap" style="gap:5px">
                ${recipe.timers.map(tm => `
                  <button type="button" class="btn btn-xs btn-cyan" data-action="kitchen-spawn-timer" data-lbl="${esc(tm.label)}" data-min="${tm.minutes}">
                    ▶ ${esc(tm.label)} (${tm.minutes}m)
                  </button>
                `).join('')}
              </div>
            ` : ''}

            <div>
              <div class="tiny mono muted mb-1">INGREDIENTES</div>
              <div class="col" style="gap:4px">
                ${(recipe.ingredients || []).map((ing, idx) => {
                  const key = `${recipe.id}__i${idx}`;
                  const done = !!kitchen.checkedIngredients[key];
                  return `
                    <button type="button" class="kt-ing-row ${done ? 'done' : ''}" data-action="kitchen-toggle-ing" data-key="${esc(key)}" style="text-align:left">
                      <span class="chk ${done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${done ? '✓' : ''}</span>
                      <span class="small flex-1">${esc(ing.name)}</span>
                      <span class="tiny mono primary">${esc(String(ing.qty))} ${esc(ing.unit || 'g')}</span>
                    </button>
                  `;
                }).join('') || `<p class="tiny dim">Sem ingredientes listados.</p>`}
              </div>
            </div>

            <div>
              <div class="tiny mono muted mb-1">PASSO A PASSO</div>
              <div class="col" style="gap:4px">
                ${(recipe.steps || []).map((st, idx) => {
                  const key = `${recipe.id}__s${idx}`;
                  const done = !!kitchen.checkedSteps[key];
                  return `
                    <button type="button" class="kt-ing-row ${done ? 'done' : ''}" data-action="kitchen-toggle-step" data-key="${esc(key)}" style="text-align:left">
                      <span class="chk ${done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${done ? '✓' : idx + 1}</span>
                      <span class="small flex-1">${esc(st)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          ` : `<p class="small muted">Selecione uma receita acima.</p>`}
        </div>

        <div class="col" style="gap:10px">
          <div class="card col" style="gap:8px">
            <div class="between">
              <div class="small bold">${icon('clock', 14)} Timers (${kitchen.timers.length})</div>
              ${runningCount ? `<span class="badge badge-cyan">${runningCount} ativo${runningCount > 1 ? 's' : ''}</span>` : ''}
            </div>
            <div class="row" style="gap:6px">
              <input class="input flex-1" id="kt-new-lbl" placeholder="Ex: Arroz, Airfryer, Ovo">
              <input class="input" id="kt-new-min" type="number" min="1" max="180" value="15" style="width:68px" aria-label="Minutos">
              <button type="button" class="btn btn-sm btn-primary" data-action="kitchen-add-custom-timer">▶</button>
            </div>
          </div>

          ${kitchen.timers.length ? kitchen.timers.map(t => `
            <div class="kt-timer-card ${t.ringing ? 'ringing' : (t.running ? 'running' : '')}" id="kt-card-${esc(t.id)}">
              <div class="between">
                <span class="small bold ${t.ringing ? 'rose' : (t.running ? 'primary' : '')}">${esc(t.label)}</span>
                <button type="button" class="btn btn-icon danger" data-action="kitchen-del-timer" data-id="${esc(t.id)}" aria-label="Remover">✕</button>
              </div>
              <div class="between">
                <div class="kt-clock ${t.ringing ? 'rose' : (t.running ? 'primary' : '')}" id="kt-clk-${esc(t.id)}">${fmtTimer(t.secLeft)}</div>
                <div class="row" style="gap:4px">
                  ${t.ringing
                    ? `<button type="button" class="btn btn-xs btn-rose" data-action="kitchen-ack-timer" data-id="${esc(t.id)}">✓ OK</button>`
                    : `<button type="button" class="btn btn-xs ${t.running ? 'btn-amber' : 'btn-primary'}" data-action="kitchen-toggle-timer" data-id="${esc(t.id)}">${t.running ? 'Pausar' : 'Iniciar'}</button>`
                  }
                  <button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-plus-timer" data-id="${esc(t.id)}">+1m</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-reset-timer" data-id="${esc(t.id)}">↺</button>
                </div>
              </div>
            </div>
          `).join('') : `
            <div class="card"><p class="tiny muted">Clique nos botões de timer da receita ao lado ou adicione um acima para rodar vários timers juntos.</p></div>
          `}
        </div>
      </div>
    </div>
  `;
}

const CLICK_ACTIONS = {
  'open-kitchen-mode': (el) => openKitchenMode(el?.dataset?.id || null),
  'kitchen-close': () => closeKitchenMode(),
  'kitchen-toggle-ing': (el) => {
    const k = el.dataset.key;
    kitchen.checkedIngredients[k] = !kitchen.checkedIngredients[k];
    playSfx(kitchen.checkedIngredients[k] ? 'check' : 'uncheck');
    renderKitchenOverlay();
  },
  'kitchen-toggle-step': (el) => {
    const k = el.dataset.key;
    kitchen.checkedSteps[k] = !kitchen.checkedSteps[k];
    playSfx(kitchen.checkedSteps[k] ? 'check' : 'uncheck');
    renderKitchenOverlay();
  },
  'kitchen-spawn-timer': (el) => addKitchenTimer(el.dataset.lbl, Number(el.dataset.min) || 10),
  'kitchen-add-custom-timer': () => {
    const lbl = document.getElementById('kt-new-lbl')?.value.trim() || 'Timer';
    const min = Number(document.getElementById('kt-new-min')?.value) || 10;
    addKitchenTimer(lbl, min);
  },
  'kitchen-toggle-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    if (t.secLeft <= 0) t.secLeft = t.totalSec;
    t.running = !t.running;
    t.endTime = t.running ? Date.now() + t.secLeft * 1000 : 0;
    t.ringing = false;
    ensureKitchenTicker();
    haptic('light');
    playSfx('click');
    renderKitchenOverlay();
  },
  'kitchen-ack-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.ringing = false;
    t.running = false;
    t.endTime = 0;
    haptic('light');
    playSfx('check');
    renderKitchenOverlay();
  },
  'kitchen-plus-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.secLeft += 60;
    t.totalSec = Math.max(t.totalSec, t.secLeft);
    if (t.running) t.endTime = Date.now() + t.secLeft * 1000;
    t.ringing = false;
    haptic('light');
    playSfx('click');
    renderKitchenOverlay();
  },
  'kitchen-reset-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.secLeft = t.totalSec;
    t.running = false;
    t.endTime = 0;
    t.ringing = false;
    renderKitchenOverlay();
  },
  'kitchen-del-timer': (el) => {
    kitchen.timers = kitchen.timers.filter(x => x.id !== el.dataset.id);
    renderKitchenOverlay();
  }
};

export function handleKitchenClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleKitchenChange(act, el) {
  if (act === 'kitchen-pick-recipe') {
    kitchen.activeRecipeId = el.value;
    playSfx('click');
    renderKitchenOverlay();
    return true;
  }
  return false;
}
