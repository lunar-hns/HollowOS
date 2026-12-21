import { state, saveState } from '../state.js';
import { uid, esc, fmtTimer, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { closeModal } from '../ui.js';
import { RECIPE_POOL } from './recipePool.js';
import { playSfx } from './sound.js';
import { fireSystemNotification } from './notifications.js';

/* ==================== ESTADO DO MODO COZINHA MULTI-TIMER ==================== */
export const kitchen = {
  active: false,
  selectedRecipeIds: [], // receitas abertas na tela simultaneamente
  checkedIngredients: {}, // key -> boolean
  checkedSteps: {}, // key -> boolean
  timers: [], // [{ id, label, totalSec, secLeft, running, ringing }]
  tickId: null
};

function getAllAvailableRecipes() {
  const userCombos = (state.diet?.combos || []).map(c => ({
    ...c,
    source: 'combo',
    steps: Array.isArray(c.steps) && c.steps.length
      ? c.steps
      : (c.prepNote ? [c.prepNote] : ['Prepare os ingredientes e ajuste temperos a gosto.']),
    timers: Array.isArray(c.timers) ? c.timers : []
  }));
  const poolItems = RECIPE_POOL.map(r => ({ ...r, source: 'pool' }));
  return [...userCombos, ...poolItems];
}

function ensureKitchenTicker() {
  if (kitchen.tickId) return;
  kitchen.tickId = setInterval(() => {
    if (!kitchen.active) return;
    let changed = false;
    let rangNow = false;

    kitchen.timers.forEach(t => {
      if (!t.running) return;
      if (t.secLeft > 0) {
        t.secLeft -= 1;
        changed = true;
        if (t.secLeft === 0) {
          t.running = false;
          t.ringing = true;
          rangNow = true;
          toast(`⏰ Timer pronto: ${t.label}!`, 'emerald');
          fireSystemNotification('HollowOS Cozinha', `Timer finalizado: ${t.label}`);
        }
      }
    });

    if (rangNow) playSfx('alarm');

    if (changed) {
      // Atualiza os relógios no DOM sem destruir inputs digitados
      kitchen.timers.forEach(t => {
        const clk = document.getElementById(`kt-clk-${t.id}`);
        if (clk) clk.textContent = fmtTimer(t.secLeft);
        if (t.ringing) {
          const card = document.getElementById(`kt-card-${t.id}`);
          if (card && !card.classList.contains('ringing')) renderKitchenOverlay();
        }
      });
    }
  }, 1000);
}

function stopKitchenTickerIfIdle() {
  const anyRunning = kitchen.timers.some(t => t.running);
  if (!anyRunning && !kitchen.active && kitchen.tickId) {
    clearInterval(kitchen.tickId);
    kitchen.tickId = null;
  }
}

export function addKitchenTimer(label, minutes) {
  const sec = Math.max(10, Math.round((Number(minutes) || 5) * 60));
  kitchen.timers.push({
    id: uid('kt'),
    label: String(label || 'Panela / Forno').trim(),
    totalSec: sec,
    secLeft: sec,
    running: true,
    ringing: false
  });
  ensureKitchenTicker();
  playSfx('pop');
  renderKitchenOverlay();
}

export function openKitchenMode(initialRecipeId = null) {
  closeModal();
  kitchen.active = true;
  const all = getAllAvailableRecipes();

  if (initialRecipeId && all.some(r => r.id === initialRecipeId)) {
    if (!kitchen.selectedRecipeIds.includes(initialRecipeId)) {
      kitchen.selectedRecipeIds.unshift(initialRecipeId);
    }
  } else if (!kitchen.selectedRecipeIds.length && all.length) {
    // Pré-seleciona o almoço/principal ou a primeira opção
    const firstMain = all.find(r => r.category === 'principal') || all[0];
    if (firstMain) kitchen.selectedRecipeIds = [firstMain.id];
  }

  // Se não há nenhum timer ainda, pré-carrega timers sugeridos parados da primeira receita
  if (!kitchen.timers.length && kitchen.selectedRecipeIds.length) {
    const rec = all.find(r => r.id === kitchen.selectedRecipeIds[0]);
    (rec?.timers || []).forEach(tm => {
      const sec = Math.max(30, Math.round((Number(tm.minutes) || 10) * 60));
      kitchen.timers.push({
        id: uid('kt'),
        label: tm.label,
        totalSec: sec,
        secLeft: sec,
        running: false,
        ringing: false
      });
    });
  }

  ensureKitchenTicker();
  playSfx('pop');
  renderKitchenOverlay();
}

export function closeKitchenMode() {
  kitchen.active = false;
  stopKitchenTickerIfIdle();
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
  const allRecipes = getAllAvailableRecipes();
  const selected = kitchen.selectedRecipeIds
    .map(id => allRecipes.find(r => r.id === id))
    .filter(Boolean);

  // Agrega todos os ingredientes das receitas selecionadas na tela
  const allIngredients = [];
  selected.forEach(rec => {
    (rec.ingredients || []).forEach((ing, idx) => {
      allIngredients.push({
        key: `${rec.id}__i${idx}`,
        recipeName: rec.name,
        name: ing.name,
        qty: ing.qty,
        unit: ing.unit || 'g',
        batch: !!ing.batch
      });
    });
  });

  const runningCount = kitchen.timers.filter(t => t.running).length;

  el.innerHTML = `
    <div class="kitchen-shell">
      <div class="between" style="border-bottom:1px solid var(--border);padding-bottom:10px;gap:8px;flex-wrap:wrap">
        <div class="row" style="gap:8px">
          <span class="badge badge-cyan">${icon('flame', 12)} Modo Cozinha</span>
          <strong class="small">Receitas na Tela + Multi-Timer Simultâneo</strong>
          ${runningCount ? `<span class="badge badge-amber">${runningCount} rodando</span>` : ''}
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-xs btn-ghost" data-action="open-music-modal">${icon('music', 13)} Música</button>
          <button type="button" class="btn btn-xs btn-rose" data-action="kitchen-close">Sair da Cozinha ✕</button>
        </div>
      </div>

      <!-- Barra de seleção de receitas simultâneas -->
      <div class="card col" style="gap:8px">
        <div class="between">
          <div class="tiny bold">Receitas abertas agora (${selected.length}) — cozinhe uma ou várias ao mesmo tempo</div>
          <div class="row" style="gap:6px">
            <select class="select tiny" id="kt-add-recipe-sel" style="max-width:250px;padding:5px 8px">
              <option value="">+ Abrir outra receita na tela...</option>
              <optgroup label="Seu Cardápio">
                ${allRecipes.filter(r => r.source === 'combo').map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
              </optgroup>
              <optgroup label="Pool de Receitas">
                ${allRecipes.filter(r => r.source === 'pool').map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
              </optgroup>
            </select>
            <button type="button" class="btn btn-xs btn-primary" data-action="kitchen-add-recipe">Abrir</button>
          </div>
        </div>
        ${selected.length ? `
          <div class="row-wrap">
            ${selected.map(rec => `
              <span class="badge badge-cyan" style="gap:6px">
                ${esc(rec.name)}
                <button type="button" style="background:none;border:none;color:inherit;cursor:pointer;padding:0 2px" data-action="kitchen-rem-recipe" data-id="${esc(rec.id)}" aria-label="Remover receita da tela">✕</button>
              </span>
            `).join('')}
          </div>
        ` : `<p class="tiny muted">Selecione uma receita acima para ver ingredientes e passos na tela.</p>`}
      </div>

      <div class="kitchen-grid">
        <!-- COLUNA ESQUERDA: INGREDIENTES + PASSOS DAS RECEITAS -->
        <div class="col">
          <div class="card col">
            <div class="between">
              <div class="small bold">Ingredientes (${allIngredients.length})</div>
              <button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-reset-checks">Limpar checks</button>
            </div>
            ${allIngredients.length ? `
              <div class="col" style="gap:5px">
                ${allIngredients.map(ing => {
                  const done = !!kitchen.checkedIngredients[ing.key];
                  return `
                    <button type="button" class="kt-ing-row ${done ? 'done' : ''}" data-action="kitchen-toggle-ing" data-key="${esc(ing.key)}" style="text-align:left">
                      <span class="chk ${done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${done ? '✓' : ''}</span>
                      <span class="small flex-1">${esc(ing.name)}</span>
                      <span class="tiny mono primary">${esc(String(ing.qty))} ${esc(ing.unit)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            ` : `<p class="tiny dim">Nenhum ingrediente listado ainda.</p>`}
          </div>

          ${selected.map(rec => `
            <div class="card col">
              <div class="between">
                <div>
                  <div class="small bold primary">${esc(rec.name)}</div>
                  ${rec.prepNote ? `<div class="tiny muted">${esc(rec.prepNote)}</div>` : ''}
                </div>
                <div class="row-wrap">
                  ${(rec.timers || []).map(tm => `
                    <button type="button" class="btn btn-xs btn-cyan" data-action="kitchen-spawn-timer" data-lbl="${esc(tm.label)}" data-min="${tm.minutes}">
                      ${icon('clock', 11)} + ${esc(tm.label)} (${tm.minutes}m)
                    </button>
                  `).join('')}
                </div>
              </div>
              <div class="col" style="gap:5px">
                ${(rec.steps || []).map((st, sIdx) => {
                  const sKey = `${rec.id}__s${sIdx}`;
                  const done = !!kitchen.checkedSteps[sKey];
                  return `
                    <button type="button" class="kt-ing-row ${done ? 'done' : ''}" data-action="kitchen-toggle-step" data-key="${esc(sKey)}" style="text-align:left">
                      <span class="chk ${done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${done ? '✓' : sIdx + 1}</span>
                      <span class="small flex-1">${esc(st)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}

          ${state.diet.prepSteps?.length ? `
            <details class="card">
              <summary class="small bold" style="cursor:pointer">Seu Roteiro de Preparo em Lote (${state.diet.prepSteps.length} passos)</summary>
              <div class="col mt-2" style="gap:5px">
                ${state.diet.prepSteps.map(ps => `
                  <div class="between" style="padding:5px 6px;border:1px solid var(--border-soft);border-radius:var(--radius)">
                    <span class="small">${esc(ps.title)}</span>
                    ${ps.durationSec ? `<button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-spawn-timer" data-lbl="${esc(ps.title)}" data-min="${Math.max(1, Math.round(ps.durationSec / 60))}">▶ ${Math.round(ps.durationSec / 60)}m</button>` : ''}
                  </div>
                `).join('')}
              </div>
            </details>
          ` : ''}
        </div>

        <!-- COLUNA DIREITA: MULTI-TIMER SIMULTÂNEO -->
        <div class="col">
          <div class="card col">
            <div class="small bold">${icon('clock', 14)} Multi-Timer de Cozinha</div>
            <div class="tiny muted">Rode vários timers ao mesmo tempo (arroz, airfryer, pressão, legumes...).</div>

            <div class="row" style="gap:6px">
              <input class="input flex-1" id="kt-new-lbl" placeholder="Ex: Arroz, Airfryer, Ovo">
              <input class="input" id="kt-new-min" type="number" min="1" max="180" value="15" style="width:74px" aria-label="Minutos">
              <button type="button" class="btn btn-sm btn-primary" data-action="kitchen-add-custom-timer">+ Timer</button>
            </div>

            <div class="row-wrap">
              ${[['Arroz', 15], ['Airfryer', 18], ['Ovo cozido', 8], ['Macarrão', 9], ['Pressão', 25]].map(([lbl, min]) => `
                <button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-spawn-timer" data-lbl="${lbl}" data-min="${min}">+ ${lbl} (${min}m)</button>
              `).join('')}
            </div>
          </div>

          ${kitchen.timers.length ? kitchen.timers.map(t => `
            <div class="kt-timer-card ${t.ringing ? 'ringing' : (t.running ? 'running' : '')}" id="kt-card-${esc(t.id)}">
              <div class="between">
                <div class="small bold ${t.ringing ? 'rose' : (t.running ? 'primary' : '')}">${esc(t.label)}</div>
                <button type="button" class="btn btn-icon danger" data-action="kitchen-del-timer" data-id="${esc(t.id)}" aria-label="Remover timer">✕</button>
              </div>
              <div class="between">
                <div class="kt-clock ${t.ringing ? 'rose' : (t.running ? 'primary' : '')}" id="kt-clk-${esc(t.id)}">${fmtTimer(t.secLeft)}</div>
                <div class="row" style="gap:4px">
                  ${t.ringing
                    ? `<button type="button" class="btn btn-xs btn-rose" data-action="kitchen-ack-timer" data-id="${esc(t.id)}">✓ Silenciar</button>`
                    : `<button type="button" class="btn btn-xs ${t.running ? 'btn-amber' : 'btn-primary'}" data-action="kitchen-toggle-timer" data-id="${esc(t.id)}">${t.running ? 'Pausar' : 'Iniciar'}</button>`
                  }
                  <button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-plus-timer" data-id="${esc(t.id)}">+1m</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-action="kitchen-reset-timer" data-id="${esc(t.id)}">↺</button>
                </div>
              </div>
            </div>
          `).join('') : `
            <div class="card"><p class="tiny dim">Nenhum timer ativo. Adicione um acima ou clique nos botões das receitas ao lado.</p></div>
          `}
        </div>
      </div>
    </div>
  `;
}

const CLICK_ACTIONS = {
  'open-kitchen-mode': (el) => openKitchenMode(el?.dataset?.id || null),
  'kitchen-close': () => closeKitchenMode(),
  'kitchen-add-recipe': () => {
    const sel = document.getElementById('kt-add-recipe-sel');
    const id = sel?.value;
    if (!id) return;
    if (!kitchen.selectedRecipeIds.includes(id)) kitchen.selectedRecipeIds.push(id);
    playSfx('pop');
    renderKitchenOverlay();
  },
  'kitchen-rem-recipe': (el) => {
    kitchen.selectedRecipeIds = kitchen.selectedRecipeIds.filter(id => id !== el.dataset.id);
    renderKitchenOverlay();
  },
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
  'kitchen-reset-checks': () => {
    kitchen.checkedIngredients = {};
    kitchen.checkedSteps = {};
    renderKitchenOverlay();
  },
  'kitchen-spawn-timer': (el) => {
    addKitchenTimer(el.dataset.lbl, Number(el.dataset.min) || 10);
  },
  'kitchen-add-custom-timer': () => {
    const lbl = document.getElementById('kt-new-lbl')?.value.trim() || 'Timer Cozinha';
    const min = Number(document.getElementById('kt-new-min')?.value) || 10;
    addKitchenTimer(lbl, min);
  },
  'kitchen-toggle-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    if (t.secLeft <= 0) t.secLeft = t.totalSec;
    t.running = !t.running;
    t.ringing = false;
    ensureKitchenTicker();
    playSfx('click');
    renderKitchenOverlay();
  },
  'kitchen-ack-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.ringing = false;
    t.running = false;
    playSfx('check');
    renderKitchenOverlay();
  },
  'kitchen-plus-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.secLeft += 60;
    t.totalSec = Math.max(t.totalSec, t.secLeft);
    t.ringing = false;
    playSfx('click');
    renderKitchenOverlay();
  },
  'kitchen-reset-timer': (el) => {
    const t = kitchen.timers.find(x => x.id === el.dataset.id);
    if (!t) return;
    t.secLeft = t.totalSec;
    t.running = false;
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
