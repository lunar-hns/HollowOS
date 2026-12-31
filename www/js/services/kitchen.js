import { state } from '../state.js';
import { uid, esc, fmtTimer, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { closeModal } from '../ui.js';
import { DISH_CATALOG } from './dishCatalog.js';
import { userDishes, dishAsRecipe } from './dietModel.js';
import { playSfx } from './sound.js';
import { isMusicPlaying } from './musicPlayer.js';
import { cancelTimerNotification, fireSystemNotification, scheduleTimerNotification } from './notifications.js';
import { acquireWakeLock, releaseWakeLock, haptic } from './permissions.js';

/* ==================== MODO COZINHA SIMPLES & LIMPO ==================== */
export const kitchen = {
  active: false,
  activeRecipeId: '',
  checkedIngredients: {},
  checkedSteps: {},
  timers: [], // [{ id, label, totalSec, secLeft, running, ringing }]
  tickId: null,
  fromRoutine: false,
  onClose: null
};

function getAllRecipes() {
  // Pratos do usuário primeiro, depois o catálogo; tudo no formato de receita do modo cozinha.
  return [...userDishes(state), ...DISH_CATALOG].map((d) => ({ ...dishAsRecipe(d), source: d.source }));
}

/** Alarme do sistema: com a tela apagada ou em outro app, o relógio daqui congela e a comida passaria do ponto. */
const NOTIF_BASE = 9100;
let notifSeq = 0;
function armTimer(t) {
  t.notifId = t.notifId || NOTIF_BASE + (notifSeq++ % 100);
  cancelTimerNotification(t.notifId);
  if (t.running) scheduleTimerNotification(t.notifId, 'HollowOS Cozinha', `Pronto: ${t.label}`, t.secLeft * 1000);
}

/** Tempo escrito no passo ("asse por 30 min", "gele por 1 h") em minutos; 0 se não houver. */
export function stepMinutes(text) {
  const m = String(text || '').match(/(\d+)(?:\s*[–-]\s*\d+)?\s*(min|h)(?:\b|$)/i) || String(text || '').match(/(\d+)\s*(minuto|hora)/i);
  return m ? Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1) : 0;
}
const minutesLabel = (n) => (n >= 60 && n % 60 === 0 ? `${n / 60} h` : `${n} min`);
/** Nome do timer: o que se faz no tempo ("Cozinhe na pressão"), não o começo da frase. */
export function timerName(text) {
  const before = String(text).split(/\d+(?:\s*[–-]\s*\d+)?\s*(?:min|h)/i)[0];
  const part = before.split(/[,;.:]\s|\se\s/).map((x) => x.trim().replace(/(^|\s)(por|mais|até|por mais)$/i, '').replace(/[,;.]$/, '')).filter(Boolean).at(-1) || 'Timer';
  const name = part.length > 34 ? `${part.slice(0, 33).trimEnd()}…` : part;
  return name[0].toUpperCase() + name.slice(1);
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
      cancelTimerNotification(t.notifId);
      rang = true;
      toast(`Pronto: ${t.label}!`, 'emerald');
      fireSystemNotification('HollowOS Cozinha', `Timer finalizado: ${t.label}`);
    }
  });

  if (rang) {
    playSfx('timer_finish');
    haptic('alarm');
    renderKitchenOverlay();
  }
}

function ensureKitchenTicker() {
  if (kitchen.tickId) return;
  kitchen.tickId = setInterval(() => {
    if (!kitchen.active && !kitchen.timers.some(t => t.running)) {
      // Cozinha fechada e o último timer tocou: para o relógio (antes ficava rodando 4x/s para sempre).
      clearInterval(kitchen.tickId);
      kitchen.tickId = null;
      return;
    }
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
  const timer = {
    id: uid('kt'),
    label: String(label || 'Timer').trim(),
    totalSec: sec,
    secLeft: sec,
    endTime: Date.now() + sec * 1000,
    running: true,
    ringing: false
  };
  kitchen.timers.push(timer);
  armTimer(timer);
  ensureKitchenTicker();
  haptic('light');
  playSfx('pop');
  renderKitchenOverlay();
}

export function openKitchenMode(initialRecipeId = null, { fromRoutine = false, onClose = null } = {}) {
  closeModal();
  kitchen.active = true;
  kitchen.fromRoutine = !!fromRoutine;
  kitchen.onClose = typeof onClose === 'function' ? onClose : null;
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

export function closeKitchenMode(completed = false) {
  const cb = kitchen.onClose;
  kitchen.active = false;
  kitchen.fromRoutine = false;
  kitchen.onClose = null;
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
  if (cb) cb(!!completed);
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
  // Marcar um ingrediente redesenha a tela: o timer meio escrito continua lá.
  const typed = ['kt-new-lbl', 'kt-new-min'].map((id) => document.getElementById(id)?.value);
  const options = (source, label) => {
    const list = all.filter(r => r.source === source);
    return list.length ? `<optgroup label="${label}">${list.map(r => `<option value="${esc(r.id)}" ${recipe?.id === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</optgroup>` : '';
  };
  const row = (act, key, done, mark, text, extra = '') => `
    <button type="button" class="kt-ing-row ${done ? 'done' : ''}" data-action="${act}" data-key="${esc(key)}" aria-pressed="${done}">
      <span class="kt-mark ${done ? 'on' : ''}" aria-hidden="true">${done ? '✓' : mark}</span>
      <span class="small flex-1">${esc(text)}</span>
      ${extra}
    </button>`;

  el.innerHTML = `
    <div class="kitchen-shell">
      <div class="kt-top">
        ${kitchen.fromRoutine ? `
          <div class="between" style="gap:8px">
            <button type="button" class="btn btn-sm btn-primary flex-1" data-action="kitchen-finish-routine">${icon('check', 14)} Pronto · Voltar à rotina</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="kitchen-close">Só voltar</button>
          </div>` : ''}
        <div class="row" style="gap:6px">
          <select class="select flex-1" id="kt-recipe-sel" data-action="kitchen-pick-recipe" aria-label="Escolher receita">
            ${options('mine', 'Meus pratos')}${options('catalog', 'Catálogo')}
          </select>
          <button type="button" id="kt-music-btn" class="btn btn-icon music-pill-btn ${isMusicPlaying() ? 'is-playing' : ''}" data-action="open-music-modal" aria-label="Música" title="Som & Música">
            <span class="music-ico-idle" aria-hidden="true">${icon('music', 16)}</span>
            <span class="eq-bars playing primary" aria-hidden="true"><span></span><span></span><span></span></span>
          </button>
          <button type="button" class="btn btn-icon" data-action="kitchen-close" aria-label="Sair do Modo Cozinha">${icon('x', 16)}</button>
        </div>
        ${kitchen.timers.map(t => `
          <div class="kt-timer-card ${t.ringing ? 'ringing' : (t.running ? 'running' : '')}" id="kt-card-${esc(t.id)}">
            <div class="between" style="gap:8px">
              <span class="small bold trunc-1">${esc(t.label)}</span>
              <span class="kt-clock ${t.ringing ? 'rose' : (t.running ? 'primary' : '')}" id="kt-clk-${esc(t.id)}">${fmtTimer(t.secLeft)}</span>
            </div>
            <div class="row" style="gap:6px">
              ${t.ringing
                ? `<button type="button" class="btn btn-sm btn-primary flex-1" data-action="kitchen-del-timer" data-id="${esc(t.id)}">Pronto</button>`
                : `<button type="button" class="btn btn-sm btn-ghost flex-1" data-action="kitchen-toggle-timer" data-id="${esc(t.id)}">${t.running ? 'Pausar' : 'Continuar'}</button>`}
              <button type="button" class="btn btn-sm btn-ghost" data-action="kitchen-plus-timer" data-id="${esc(t.id)}">+1 min</button>
              ${t.ringing ? '' : `<button type="button" class="btn btn-icon" data-action="kitchen-del-timer" data-id="${esc(t.id)}" aria-label="Tirar timer ${esc(t.label)}">${icon('x', 14)}</button>`}
            </div>
          </div>`).join('')}
      </div>

      ${recipe ? `
        <div>
          <div class="label">Ingredientes${recipe.servings > 1 ? ` · rende ${recipe.servings} porções` : ''}</div>
          <div class="col" style="gap:4px">
            ${(recipe.ingredients || []).map((ing, idx) => {
              const key = `${recipe.id}__i${idx}`;
              const qty = `${String(ing.qty).replace('.', ',')} ${ing.unit || ''}`.trim();
              return row('kitchen-toggle-ing', key, !!kitchen.checkedIngredients[key], '', ing.name, `<span class="tiny mono primary">${esc(qty)}</span>`);
            }).join('') || '<p class="tiny muted">Sem ingredientes listados.</p>'}
          </div>
        </div>
        <div>
          <div class="label">Passo a passo</div>
          <div class="col" style="gap:4px">
            ${(recipe.steps || []).map((st, idx) => {
              const key = `${recipe.id}__s${idx}`;
              const min = stepMinutes(st);
              return `<div class="kt-step">${row('kitchen-toggle-step', key, !!kitchen.checkedSteps[key], idx + 1, st)}${min
                ? `<button type="button" class="btn btn-sm btn-cyan" data-action="kitchen-spawn-timer" data-lbl="${esc(timerName(st))}" data-min="${min}" aria-label="Contar ${minutesLabel(min)}">${icon('clock', 13)} ${minutesLabel(min)}</button>` : ''}</div>`;
            }).join('')}
          </div>
        </div>` : ''}

      <div>
        <div class="label">Outro timer</div>
        <div class="row" style="gap:6px">
          <input class="input flex-1" id="kt-new-lbl" placeholder="Ex.: arroz" aria-label="Nome do timer" maxlength="40">
          <input class="input" id="kt-new-min" type="number" inputmode="numeric" min="1" max="600" value="15" style="width:72px" aria-label="Minutos">
          <button type="button" class="btn btn-primary" data-action="kitchen-add-custom-timer" aria-label="Começar timer">${icon('play', 14)}</button>
        </div>
      </div>
    </div>
  `;
  ['kt-new-lbl', 'kt-new-min'].forEach((id, i) => { if (typed[i] != null) document.getElementById(id).value = typed[i]; });
}

const CLICK_ACTIONS = {
  'open-kitchen-mode': (el) => openKitchenMode(el?.dataset?.id || null),
  'kitchen-close': () => closeKitchenMode(false),
  'kitchen-finish-routine': () => closeKitchenMode(true),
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
    document.getElementById('kt-new-lbl').value = '';
    addKitchenTimer(lbl, min);
  },
  'kitchen-toggle-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    if (t.secLeft <= 0) t.secLeft = t.totalSec;
    t.running = !t.running;
    t.endTime = t.running ? Date.now() + t.secLeft * 1000 : 0;
    t.ringing = false;
    armTimer(t);
    ensureKitchenTicker();
    haptic('light');
    playSfx(t.running ? 'timer_start' : 'toggle_off');
    renderKitchenOverlay();
  },
  'kitchen-plus-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.secLeft += 60;
    t.totalSec = Math.max(t.totalSec, t.secLeft);
    if (t.ringing) t.running = true; // tocou e ainda não está no ponto: mais um minuto, já contando
    if (t.running) t.endTime = Date.now() + t.secLeft * 1000;
    t.ringing = false;
    armTimer(t);
    ensureKitchenTicker();
    haptic('light');
    playSfx('click');
    renderKitchenOverlay();
  },
  'kitchen-del-timer': (el) => {
    const gone = kitchen.timers.find(x => x.id === el.dataset.id);
    if (gone) cancelTimerNotification(gone.notifId);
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
