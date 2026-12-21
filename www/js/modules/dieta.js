import { state, saveState } from '../state.js';
import { DAYS_PT, uid, esc, todayISO, todayDayPT, fmtShortDate, nowHHMM, safeCopy, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { reflectSyncToTasks } from '../services/sync.js';
import { playSfx } from '../services/sound.js';
import { RECIPE_POOL } from '../services/recipePool.js';
import { openKitchenMode } from '../services/kitchen.js';
import { tabGearButton } from '../services/tabConfig.js';
import {
  hasGeminiKey,
  callGeminiAPI,
  openGeminiWebWithPrompt,
  buildFullDietPlanPrompt
} from '../services/ai.js';

const MEAL_SLOTS = [
  { key: 'cafe', label: 'Café', fullLabel: 'Café da Manhã', category: 'cafe' },
  { key: 'almoco', label: 'Almoço', fullLabel: 'Almoço', category: 'principal' },
  { key: 'lanche', label: 'Lanche', fullLabel: 'Lanche', category: 'lanche' },
  { key: 'jantar', label: 'Jantar', fullLabel: 'Jantar', category: 'principal' }
];

const CATEGORY_LABELS = {
  cafe: 'Café da Manhã',
  principal: 'Almoço / Jantar',
  lanche: 'Lanche'
};

/* ==================== CALCULADORA DE MACROS & MICROS (BASE TACO APROX. POR 100g/un) ==================== */
const FOOD_NUTRIENTS = [
  { re: /frango/i, per100: { kcal: 165, p: 31, c: 0, f: 3.6, fib: 0, fe: 1.0, ca: 15, k: 256, vc: 0 } },
  { re: /patinho|carne|acém|músculo|bife/i, per100: { kcal: 195, p: 28, c: 0, f: 8.5, fib: 0, fe: 2.8, ca: 12, k: 340, vc: 0 } },
  { re: /tilápia|peixe|atum|salmão/i, per100: { kcal: 128, p: 26, c: 0, f: 2.7, fib: 0, fe: 0.7, ca: 14, k: 380, vc: 0 } },
  { re: /ovo/i, perUnit: { kcal: 74, p: 6.3, c: 0.6, f: 5.0, fib: 0, fe: 0.9, ca: 28, k: 69, vc: 0 } },
  { re: /arroz/i, per100: { kcal: 130, p: 2.6, c: 28, f: 0.3, fib: 0.4, fe: 0.2, ca: 10, k: 35, vc: 0 } },
  { re: /feijão/i, per100: { kcal: 77, p: 4.8, c: 13.6, f: 0.5, fib: 8.5, fe: 1.3, ca: 27, k: 255, vc: 0 } },
  { re: /batata doce/i, per100: { kcal: 86, p: 1.6, c: 20, f: 0.1, fib: 3.0, fe: 0.6, ca: 30, k: 337, vc: 19 } },
  { re: /batata|mandioquinha/i, per100: { kcal: 82, p: 1.8, c: 18.5, f: 0.1, fib: 2.0, fe: 0.5, ca: 12, k: 380, vc: 12 } },
  { re: /macarrão/i, per100: { kcal: 158, p: 5.8, c: 31, f: 0.9, fib: 1.8, fe: 1.0, ca: 12, k: 44, vc: 0 } },
  { re: /tapioca/i, per100: { kcal: 240, p: 0.2, c: 60, f: 0, fib: 0.5, fe: 0.2, ca: 10, k: 10, vc: 0 } },
  { re: /aveia/i, per100: { kcal: 389, p: 16.9, c: 66, f: 6.9, fib: 10.6, fe: 4.7, ca: 54, k: 429, vc: 0 } },
  { re: /pão|tortilha|rap10/i, perUnit: { kcal: 78, p: 3.0, c: 14, f: 1.2, fib: 1.8, fe: 0.8, ca: 35, k: 60, vc: 0 } },
  { re: /banana/i, perUnit: { kcal: 95, p: 1.2, c: 24, f: 0.3, fib: 2.6, fe: 0.3, ca: 6, k: 380, vc: 9 } },
  { re: /fruta|morango|maçã|laranja/i, per100: { kcal: 52, p: 0.6, c: 13, f: 0.2, fib: 2.4, fe: 0.3, ca: 14, k: 150, vc: 35 } },
  { re: /iogurte/i, per100: { kcal: 61, p: 3.8, c: 4.7, f: 3.0, fib: 0, fe: 0.1, ca: 121, k: 155, vc: 0 } },
  { re: /leite/i, per100: { kcal: 54, p: 3.2, c: 4.8, f: 2.4, fib: 0, fe: 0.1, ca: 120, k: 145, vc: 0 } },
  { re: /queijo|requeijão|ricota/i, per100: { kcal: 260, p: 18, c: 2.5, f: 20, fib: 0, fe: 0.3, ca: 480, k: 90, vc: 0 } },
  { re: /whey/i, per100: { kcal: 390, p: 78, c: 8, f: 4, fib: 0, fe: 0.5, ca: 400, k: 350, vc: 0 } },
  { re: /brócolis|espinafre|legume|abobrinha|cenoura|salada|tomate|alface/i, per100: { kcal: 32, p: 2.4, c: 6.0, f: 0.3, fib: 2.8, fe: 0.9, ca: 45, k: 290, vc: 48 } },
  { re: /amendoim/i, per100: { kcal: 588, p: 25, c: 20, f: 50, fib: 8.5, fe: 2.0, ca: 45, k: 650, vc: 0 } },
  { re: /molho de tomate/i, per100: { kcal: 38, p: 1.5, c: 7.2, f: 0.4, fib: 1.5, fe: 0.8, ca: 18, k: 290, vc: 12 } }
];

export function estimateComboNutrition(combo) {
  const out = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0 };
  if (!combo) return out;

  const ings = combo.ingredients || [];
  let matchedAny = false;

  ings.forEach(ing => {
    const qty = Number(ing.qty) || 0;
    if (!qty) return;
    const unit = String(ing.unit || 'g').toLowerCase();
    const row = FOOD_NUTRIENTS.find(f => f.re.test(ing.name || ''));
    if (!row) return;
    matchedAny = true;

    let factor = 0;
    let src = row.per100 || row.perUnit;
    if (row.perUnit && /un|fatia|porç/i.test(unit)) {
      factor = qty;
      src = row.perUnit;
    } else if (row.per100) {
      const grams = /kg|l$/i.test(unit) ? qty * 1000 : (/colher/i.test(unit) ? qty * 15 : (/un|fatia/i.test(unit) ? qty * 60 : qty));
      factor = grams / 100;
      src = row.per100;
    } else if (row.perUnit) {
      factor = qty / 50;
      src = row.perUnit;
    }

    out.kcal += src.kcal * factor;
    out.proteinG += src.p * factor;
    out.carbsG += src.c * factor;
    out.fatG += src.f * factor;
    out.fiberG += src.fib * factor;
    out.ironMg += src.fe * factor;
    out.calciumMg += src.ca * factor;
    out.potassiumMg += src.k * factor;
    out.vitCMg += src.vc * factor;
  });

  if (!matchedAny) {
    out.kcal = Number(combo.kcal) || 0;
    out.proteinG = Number(combo.proteinG) || 0;
    out.carbsG = Math.round(Math.max(0, (out.kcal - out.proteinG * 4) * 0.62 / 4));
    out.fatG = Math.round(Math.max(0, (out.kcal - out.proteinG * 4) * 0.38 / 9));
    out.fiberG = Math.round(out.kcal / 85);
  } else {
    if (Number(combo.kcal) > 0 && Math.abs(out.kcal - combo.kcal) > 220) out.kcal = Number(combo.kcal);
    if (Number(combo.proteinG) > 0 && out.proteinG < 2) out.proteinG = Number(combo.proteinG);
  }

  return {
    kcal: Math.round(out.kcal),
    proteinG: Math.round(out.proteinG),
    carbsG: Math.round(out.carbsG),
    fatG: Math.round(out.fatG),
    fiberG: Math.round(out.fiberG * 10) / 10,
    ironMg: Math.round(out.ironMg * 10) / 10,
    calciumMg: Math.round(out.calciumMg),
    potassiumMg: Math.round(out.potassiumMg),
    vitCMg: Math.round(out.vitCMg)
  };
}

function sumNutrition(list) {
  return list.reduce((acc, n) => ({
    kcal: acc.kcal + n.kcal,
    proteinG: acc.proteinG + n.proteinG,
    carbsG: acc.carbsG + n.carbsG,
    fatG: acc.fatG + n.fatG,
    fiberG: Math.round((acc.fiberG + n.fiberG) * 10) / 10,
    ironMg: Math.round((acc.ironMg + n.ironMg) * 10) / 10,
    calciumMg: acc.calciumMg + n.calciumMg,
    potassiumMg: acc.potassiumMg + n.potassiumMg,
    vitCMg: acc.vitCMg + n.vitCMg
  }), { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0 });
}

/* ==================== CORREDORES DE SUPERMERCADO & QUANTIDADES ==================== */
function formatQty(qty, unit) {
  const n = Math.round(qty * 10) / 10;
  const u = String(unit || '').trim().toLowerCase();
  if (u === 'g' && n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, '').replace('.', ',')} kg`;
  if (u === 'ml' && n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, '').replace('.', ',')} L`;
  return `${String(n).replace('.', ',')} ${unit || 'un'}`;
}

function classifyAisle(name) {
  const n = String(name || '').toLowerCase();
  if (/frango|carne|patinho|acém|músculo|peixe|tilápia|atum|salmão|ovo|porco/.test(n)) return 'Carnes & Ovos';
  if (/banana|maçã|morango|fruta|salada|alface|tomate|brócolis|legume|batata|mandioquinha|cenoura|abobrinha|cebola|alho|limão|espinafre/.test(n)) return 'Hortifruti';
  if (/leite|iogurte|queijo|requeijão|ricota|pão|tortilha|rap10/.test(n)) return 'Laticínios & Padaria';
  return 'Mercearia & Grãos';
}

export function calcShoppingForRange(range = 'week') {
  const todayIdx = Math.max(0, DAYS_PT.indexOf(todayDayPT()));
  const daysList = range === '3days'
    ? [DAYS_PT[todayIdx], DAYS_PT[(todayIdx + 1) % 7], DAYS_PT[(todayIdx + 2) % 7]]
    : DAYS_PT;

  const allMap = new Map();
  const batchMap = new Map();
  let plannedMealsCount = 0;

  daysList.forEach(day => {
    const plan = state.diet.weekPlan?.[day];
    if (!plan) return;
    MEAL_SLOTS.forEach(slot => {
      const comboId = plan[slot.key];
      if (!comboId) return;
      const combo = state.diet.combos.find(c => c.id === comboId);
      if (!combo) return;
      plannedMealsCount++;

      (combo.ingredients || []).forEach(ing => {
        const name = String(ing.name || '').trim();
        const qty = Number(ing.qty) || 0;
        const unit = String(ing.unit || 'g').trim();
        if (!name || qty <= 0) return;

        const key = `${name.toLowerCase()}__${unit.toLowerCase()}`;
        const prev = allMap.get(key) || { key, name, unit, qty: 0, aisle: classifyAisle(name), batch: !!ing.batch };
        prev.qty += qty;
        allMap.set(key, prev);

        if (ing.batch) {
          const bPrev = batchMap.get(key) || { key, name, unit, qty: 0 };
          bPrev.qty += qty;
          batchMap.set(key, bPrev);
        }
      });
    });
  });

  const byAisle = {
    'Carnes & Ovos': [],
    'Hortifruti': [],
    'Laticínios & Padaria': [],
    'Mercearia & Grãos': []
  };
  Array.from(allMap.values())
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach(it => { (byAisle[it.aisle] ||= []).push(it); });

  return {
    daysList,
    plannedMealsCount,
    byAisle,
    batchItems: Array.from(batchMap.values()).sort((a, b) => a.name.localeCompare(b.name))
  };
}

function getComboForTodaySlot(slotKey) {
  const todayKey = todayDayPT();
  const comboId = state.diet.weekPlan?.[todayKey]?.[slotKey] || '';
  if (!comboId) return null;
  return state.diet.combos.find(c => c.id === comboId) || null;
}

function getLatestBio() {
  const list = state.diet.bioimpedance || [];
  return list.length ? list[0] : null;
}

function calcImc(weightKg, heightCm) {
  const w = Number(weightKg) || 0;
  const h = (Number(heightCm) || 0) / 100;
  if (!w || !h) return null;
  const val = w / (h * h);
  let cls = 'Normal';
  if (val < 18.5) cls = 'Abaixo';
  else if (val >= 30) cls = 'Obesidade';
  else if (val >= 25) cls = 'Sobrepeso';
  return { val: val.toFixed(1), cls };
}

function estimateTargetsFromBio(bio, goal = 'manter') {
  const w = Number(bio?.weightKg) || 75;
  const bmr = Number(bio?.bmr) || Math.round(w * 23);
  const tdee = Math.round(bmr * 1.45);
  let kcal = tdee;
  if (goal === 'secar') kcal = Math.max(1400, tdee - 400);
  else if (goal === 'ganhar') kcal = tdee + 300;
  const proteinG = Math.round(w * (goal === 'ganhar' ? 2.0 : 1.8));
  return { kcal, proteinG };
}

/* ==================== RENDER: PAINEL DE MACROS & MICROS ==================== */
function renderNutritionSummaryCard(nut, title = 'Resumo Nutricional do Dia') {
  const t = state.diet.targets || { kcal: 2100, proteinG: 140, carbsG: 220, fatG: 65, fiberG: 28 };
  const pct = (v, goal) => Math.min(100, goal ? Math.round((v / goal) * 100) : 0);

  return `
    <div class="card col mb-3" style="gap:10px">
      <div class="between">
        <div class="small bold">${esc(title)}</div>
        <span class="tiny mono primary">${nut.kcal} / ${t.kcal} kcal</span>
      </div>
      <div class="bio-grid">
        <div class="col" style="gap:3px">
          <span class="tiny dim mono">PROTEÍNA</span>
          <strong class="small primary">${nut.proteinG}g <span class="tiny dim">/ ${t.proteinG}g</span></strong>
          <div class="prog"><i style="width:${pct(nut.proteinG, t.proteinG)}%"></i></div>
        </div>
        <div class="col" style="gap:3px">
          <span class="tiny dim mono">CARBOIDRATOS</span>
          <strong class="small">${nut.carbsG}g <span class="tiny dim">/ ${t.carbsG}g</span></strong>
          <div class="prog"><i style="width:${pct(nut.carbsG, t.carbsG)}%"></i></div>
        </div>
        <div class="col" style="gap:3px">
          <span class="tiny dim mono">GORDURAS</span>
          <strong class="small">${nut.fatG}g <span class="tiny dim">/ ${t.fatG}g</span></strong>
          <div class="prog amber-bar"><i style="width:${pct(nut.fatG, t.fatG)}%"></i></div>
        </div>
        <div class="col" style="gap:3px">
          <span class="tiny dim mono">FIBRAS</span>
          <strong class="small">${nut.fiberG}g <span class="tiny dim">/ ${t.fiberG}g</span></strong>
          <div class="prog"><i style="width:${pct(nut.fiberG, t.fiberG)}%"></i></div>
        </div>
      </div>
      <div class="row-wrap" style="padding-top:6px;border-top:1px solid var(--border-soft);gap:6px">
        <span class="tiny mono dim">MICROS APROX.:</span>
        <span class="badge">Ferro ${nut.ironMg} mg</span>
        <span class="badge">Cálcio ${nut.calciumMg} mg</span>
        <span class="badge">Potássio ${nut.potassiumMg} mg</span>
        <span class="badge">Vit. C ${nut.vitCMg} mg</span>
      </div>
    </div>
  `;
}

/* ==================== SUB-NAV ==================== */
function renderSubNav(activeSubTab) {
  const tabs = [
    ['today', 'Hoje'],
    ['plan', 'Semana'],
    ['cardapio', 'Cardápio'],
    ['recipes', 'Receitas'],
    ['prep', 'Compras']
  ];
  return `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões da dieta">
        ${tabs.map(([id, lbl]) => `
          <button type="button" role="tab" aria-selected="${activeSubTab === id}" class="sub-tab ${activeSubTab === id ? 'active' : ''}" data-action="diet-sub" data-sub="${id}">${lbl}</button>
        `).join('')}
      </div>
      ${tabGearButton('02')}
    </div>
  `;
}

/* ==================== SUB-ABA 1: HOJE ==================== */
function renderTodaySubTab(subNav) {
  const todayDay = todayDayPT();
  const doneCount = state.diet.meals.filter(m => m.done).length;
  const todayCombos = state.diet.meals.map(m => (m.slotKey ? getComboForTodaySlot(m.slotKey) : null)).filter(Boolean);
  const todayNut = sumNutrition(todayCombos.map(estimateComboNutrition));

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Refeições de ${todayDay} · ${doneCount}/${state.diet.meals.length} feitas</div>
          <div class="sec-title">Dieta de Hoje</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="open-kitchen-mode">${icon('flame', 13)} Cozinha</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-generator">${icon('sparkles', 13)} Gerar Dieta</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="meal-add">+ Refeição</button>
        </div>
      </div>

      ${renderNutritionSummaryCard(todayNut, `Macros & Micros de ${todayDay}`)}

      <div class="grid-2">
        ${state.diet.meals.map(meal => {
          const slotInfo = MEAL_SLOTS.find(s => s.key === meal.slotKey);
          const plannedCombo = meal.slotKey ? getComboForTodaySlot(meal.slotKey) : null;
          const matchingCombos = slotInfo ? state.diet.combos.filter(c => c.category === slotInfo.category) : state.diet.combos;
          const nut = plannedCombo ? estimateComboNutrition(plannedCombo) : null;

          return `
            <div class="card ${meal.done ? 'done-card' : ''} col">
              <div class="between">
                <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:10px" data-action="meal-toggle" data-id="${esc(meal.id)}" aria-pressed="${meal.done}">
                  <span class="chk ${meal.done ? 'on' : ''}" aria-hidden="true">${meal.done ? '✓' : ''}</span>
                  <div>
                    <div class="small bold ${meal.done ? 'strike' : ''}">${esc(meal.name)}</div>
                    <div class="tiny mono muted">${esc(meal.time)}${meal.doneAt ? ` · <span class="primary">feita ${esc(meal.doneAt)}</span>` : ''}</div>
                  </div>
                </button>
                <div class="row" style="gap:2px">
                  ${plannedCombo ? `<button type="button" class="btn btn-xs btn-ghost" data-action="open-kitchen-mode" data-id="${esc(plannedCombo.id)}" title="Abrir na Cozinha">${icon('flame', 12)}</button>` : ''}
                  <button type="button" class="btn btn-icon" data-action="meal-edit" data-id="${esc(meal.id)}" aria-label="Editar">${icon('edit', 12)}</button>
                  <button type="button" class="btn btn-icon danger" data-action="meal-del" data-id="${esc(meal.id)}" aria-label="Excluir">${icon('trash', 12)}</button>
                </div>
              </div>

              ${plannedCombo ? `
                <div>
                  <div class="small primary bold">${esc(plannedCombo.name)}</div>
                  <div class="tiny dim mt-1">${nut.kcal} kcal · ${nut.proteinG}g P · ${nut.carbsG}g C · ${nut.fatG}g G</div>
                </div>
              ` : `<p class="tiny muted">${esc(meal.customDesc || 'Livre hoje — escolha uma opção abaixo.')}</p>`}

              ${meal.slotKey ? `
                <select class="select tiny" style="padding:5px 8px" aria-label="Trocar opção de ${esc(meal.name)}" data-action="diet-slot" data-day="${todayDay}" data-meal="${esc(meal.slotKey)}">
                  <option value="">Livre / Sem opção</option>
                  ${(matchingCombos.length ? matchingCombos : state.diet.combos).map(c =>
                    `<option value="${esc(c.id)}" ${plannedCombo?.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`
                  ).join('')}
                </select>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

/* ==================== SUB-ABA 2: SEMANA (GRADE LIMPA SEM POLUIÇÃO) ==================== */
function renderPlanSubTab(subNav) {
  const comboOptionsForCategory = (category, selectedId) => {
    const primary = state.diet.combos.filter(c => c.category === category);
    const others = state.diet.combos.filter(c => c.category !== category);
    return (
      `<option value="">Livre</option>` +
      primary.map(c => `<option value="${esc(c.id)}" ${selectedId === c.id ? 'selected' : ''}>${esc(c.name.split('+')[0].trim())}</option>`).join('') +
      (others.length ? `<optgroup label="Outras">${others.map(c => `<option value="${esc(c.id)}" ${selectedId === c.id ? 'selected' : ''}>${esc(c.name.split('+')[0].trim())}</option>`).join('')}</optgroup>` : '')
    );
  };

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Planejamento Semanal</div>
          <div class="sec-title">Dieta da Semana (Seg–Dom)</div>
          <div class="sec-sub">Escolha as opções do seu Cardápio para cada dia — a lista de Compras calcula tudo sozinha.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-action="diet-autofill" data-mode="weekdays">Seg–Sex</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="week">Semana Toda</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="random">↻ Variar</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="diet-sub" data-sub="cardapio">Gerenciar Cardápio →</button>
        </div>
      </div>

      <div class="grid-7">
        ${DAYS_PT.map(day => {
          const slot = state.diet.weekPlan[day] || { cafe: '', almoco: '', lanche: '', jantar: '' };
          const isToday = day === todayDayPT();
          const dayCombos = MEAL_SLOTS.map(ms => state.diet.combos.find(c => c.id === slot[ms.key])).filter(Boolean);
          const dayNut = sumNutrition(dayCombos.map(estimateComboNutrition));

          return `
            <div class="day-col" style="${isToday ? 'border-color:var(--primary)' : ''}">
              <h4>${day}${isToday ? ' ·' : ''}</h4>
              ${MEAL_SLOTS.map(ms => `
                <span class="slot-lbl">${ms.label}</span>
                <select class="select tiny" style="padding:4px" aria-label="${ms.fullLabel} ${day}" data-action="diet-slot" data-day="${day}" data-meal="${ms.key}">
                  ${comboOptionsForCategory(ms.category, slot[ms.key])}
                </select>
              `).join('')}
              <div class="tiny mono ${dayNut.kcal ? 'primary' : 'dim'} mt-1">${dayNut.kcal ? `${dayNut.kcal} kcal · ${dayNut.proteinG}g P` : 'Livre'}</div>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

/* ==================== SUB-ABA 3: CARDÁPIO DEDICADO (OPÇÕES A PARTIR DE RECEITAS + MACROS/MICROS) ==================== */
function renderCardapioSubTab(subNav) {
  // Simula o dia médio pegando a 1ª opção de cada categoria (ou o planejamento de hoje se preenchido)
  const todayCombos = MEAL_SLOTS.map(ms => {
    const planned = getComboForTodaySlot(ms.key);
    if (planned) return planned;
    return state.diet.combos.find(c => c.category === ms.category) || null;
  }).filter(Boolean);
  const avgNut = sumNutrition(todayCombos.map(estimateComboNutrition));

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Monte suas opções usando receitas salvas</div>
          <div class="sec-title">Meu Cardápio (${state.diet.combos.length} opções)</div>
          <div class="sec-sub">Crie várias opções de café da manhã, almoço/jantar e lanche — macros e micronutrientes são calculados automaticamente.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="combo-from-recipe">+ Opção de Receita</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="combo-add">+ Manual</button>
        </div>
      </div>

      ${renderNutritionSummaryCard(avgNut, 'Estimativa Diária (1 Café + Almoço + Lanche + Jantar)')}

      ${['cafe', 'principal', 'lanche'].map(cat => {
        const list = state.diet.combos.filter(c => c.category === cat);
        return `
          <div class="mt-3">
            <div class="between mb-2">
              <div class="label mb-0">${CATEGORY_LABELS[cat]} (${list.length} opções)</div>
              <button type="button" class="btn btn-xs btn-cyan" data-action="combo-from-recipe" data-cat="${cat}">+ Opção de ${CATEGORY_LABELS[cat]}</button>
            </div>
            <div class="grid-2">
              ${list.map(combo => {
                const nut = estimateComboNutrition(combo);
                return `
                  <div class="card col" style="gap:6px">
                    <div class="between">
                      <div class="small bold">${esc(combo.name)}</div>
                      <div class="row" style="gap:2px">
                        <button type="button" class="btn btn-xs btn-ghost" data-action="open-kitchen-mode" data-id="${esc(combo.id)}" title="Cozinhar">${icon('flame', 12)}</button>
                        <button type="button" class="btn btn-icon" data-action="combo-edit" data-id="${esc(combo.id)}" aria-label="Editar">${icon('edit', 12)}</button>
                        <button type="button" class="btn btn-icon danger" data-action="combo-del" data-id="${esc(combo.id)}" aria-label="Excluir">${icon('trash', 12)}</button>
                      </div>
                    </div>
                    <div class="tiny muted">${(combo.ingredients || []).map(i => `${esc(i.name)} ${esc(formatQty(i.qty, i.unit))}`).join(' · ') || 'Sem ingredientes'}</div>
                    <div class="row-wrap">
                      <span class="badge">${nut.kcal} kcal</span>
                      <span class="badge badge-cyan">${nut.proteinG}g P</span>
                      <span class="badge">${nut.carbsG}g C</span>
                      <span class="badge">${nut.fatG}g G</span>
                      ${nut.fiberG ? `<span class="tiny dim mono">${nut.fiberG}g fib · Fe ${nut.ironMg}mg · Ca ${nut.calciumMg}mg</span>` : ''}
                    </div>
                  </div>
                `;
              }).join('') || `<p class="tiny dim">Nenhuma opção de ${CATEGORY_LABELS[cat]} ainda.</p>`}
            </div>
          </div>
        `;
      }).join('')}
    </section>
  `;
}

/* ==================== SUB-ABA 4: POOL DE RECEITAS ==================== */
function renderRecipesSubTab(subNav) {
  const catFilter = state.ui.recipeCatFilter || 'all';
  const search = String(state.ui.recipeSearch || '').trim().toLowerCase();

  const filtered = RECIPE_POOL.filter(r => {
    if (catFilter !== 'all' && r.category !== catFilter) return false;
    if (search) {
      const hay = `${r.name} ${r.prepNote} ${(r.ingredients || []).map(i => i.name).join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Catálogo com ingredientes, passos & timers</div>
          <div class="sec-title">Pool de Receitas (${filtered.length})</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="open-kitchen-mode">${icon('flame', 13)} Cozinha</button>
      </div>

      <div class="row-wrap mb-3" style="gap:6px">
        <input class="input flex-1" style="min-width:190px" id="diet-rec-search" value="${esc(state.ui.recipeSearch || '')}" placeholder="Buscar frango, ovo, tapioca, airfryer..." data-action="diet-rec-search">
        ${[['all', 'Todas'], ['cafe', 'Café'], ['principal', 'Almoço/Jantar'], ['lanche', 'Lanches']].map(([id, lbl]) => `
          <button type="button" class="btn btn-xs ${catFilter === id ? 'btn-primary' : 'btn-ghost'}" data-action="diet-rec-cat" data-cat="${id}">${lbl}</button>
        `).join('')}
      </div>

      <div class="grid-2">
        ${filtered.map(r => {
          const alreadyAdded = state.diet.combos.some(c => c.name.toLowerCase() === r.name.toLowerCase());
          const nut = estimateComboNutrition(r);
          return `
            <div class="card col" style="gap:7px">
              <div class="between">
                <span class="badge">${CATEGORY_LABELS[r.category]}</span>
                <span class="tiny mono muted">${r.timeMin}m · ${nut.kcal} kcal · <strong class="primary">${nut.proteinG}g P</strong></span>
              </div>
              <div class="small bold">${esc(r.name)}</div>
              <div class="tiny muted">${esc(r.prepNote)}</div>
              <div class="row-wrap mt-1">
                <button type="button" class="btn btn-xs btn-primary" data-action="open-kitchen-mode" data-id="${esc(r.id)}">${icon('flame', 12)} Cozinhar</button>
                <button type="button" class="btn btn-xs ${alreadyAdded ? 'btn-ghost' : 'btn-cyan'}" data-action="recipe-add-combo" data-id="${esc(r.id)}">${alreadyAdded ? '✓ No Cardápio' : '+ Add ao Cardápio'}</button>
              </div>
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhuma receita encontrada.</p>`}
      </div>
    </section>
  `;
}

/* ==================== SUB-ABA 5: COMPRAS & PREPARO PRÁTICO POR CORREDOR ==================== */
function renderPrepSubTab(subNav) {
  const range = state.ui.shopRange === '3days' ? '3days' : 'week';
  const calc = calcShoppingForRange(range);
  const aisleNames = Object.keys(calc.byAisle).filter(a => calc.byAisle[a].length > 0);

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Lista automática por corredor (${calc.daysList.join(' · ')})</div>
          <div class="sec-title">Lista de Mercado & Preparo</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs ${range === '3days' ? 'btn-primary' : 'btn-ghost'}" data-action="shop-range" data-range="3days">Próximos 3 dias</button>
          <button type="button" class="btn btn-xs ${range === 'week' ? 'btn-primary' : 'btn-ghost'}" data-action="shop-range" data-range="week">Semana toda</button>
          <button type="button" class="btn btn-xs btn-cyan" data-action="shop-copy-whatsapp">📋 Copiar Lista</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="shop-add">+ Extra</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="shop-reset-checks">Limpar</button>
        </div>
      </div>

      ${aisleNames.length ? `
        <div class="grid-2 mb-3">
          ${aisleNames.map(aisle => `
            <div class="card col" style="gap:6px">
              <div class="tiny mono primary bold" style="padding-bottom:5px;border-bottom:1px solid var(--border-soft)">${aisle.toUpperCase()}</div>
              ${calc.byAisle[aisle].map(item => {
                const done = !!state.diet.shoppingAutoDone[item.key];
                return `
                  <button type="button" class="sub-row" data-action="shop-auto-toggle" data-name="${esc(item.key)}" style="justify-content:space-between;width:100%">
                    <span class="row">
                      <span class="chk ${done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${done ? '✓' : ''}</span>
                      <span class="small ${done ? 'strike' : ''}">${esc(item.name)}</span>
                    </span>
                    <span class="tiny mono primary">${esc(formatQty(item.qty, item.unit))}</span>
                  </button>
                `;
              }).join('')}
            </div>
          `).join('')}
        </div>
      ` : `
        <div class="card mb-3"><p class="small muted">Preencha a aba <strong>Semana</strong> para gerar sua lista de supermercado automaticamente.</p></div>
      `}

      ${state.diet.shoppingManual.length ? `
        <div class="card col mb-3">
          <div class="tiny mono muted bold">EXTRAS DE MERCADO</div>
          ${state.diet.shoppingManual.map(item => `
            <div class="row between">
              <button type="button" class="sub-row flex-1" data-action="shop-man-toggle" data-id="${esc(item.id)}">
                <span class="chk ${item.done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
                <span class="small ${item.done ? 'strike' : ''}">${esc(item.text)}</span>
              </button>
              <button type="button" class="btn btn-icon danger" data-action="shop-man-del" data-id="${esc(item.id)}" aria-label="Remover">${icon('trash', 12)}</button>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div class="card col">
        <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
          <div>
            <strong class="small">Adiantar na Cozinha (Cozinhar em Lote)</strong>
            <div class="tiny dim">Apenas o que vale cozinhar de uma vez para economizar tempo na semana</div>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-action="open-kitchen-mode">${icon('flame', 12)} Abrir Cozinha</button>
        </div>
        ${calc.batchItems.length ? `
          <div class="grid-2 mt-1">
            ${calc.batchItems.map(item => {
              const pKey = `prep__${item.key}`;
              const done = !!state.diet.shoppingAutoDone[pKey];
              return `
                <button type="button" class="sub-row" data-action="shop-auto-toggle" data-name="${esc(pKey)}" style="justify-content:space-between">
                  <span class="row">
                    <span class="chk ${done ? 'on' : ''}" style="width:15px;height:15px;font-size:10px" aria-hidden="true">${done ? '✓' : ''}</span>
                    <span class="small ${done ? 'strike' : ''}">${esc(item.name)}</span>
                  </span>
                  <span class="tiny mono primary">${esc(formatQty(item.qty, item.unit))}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : `<p class="tiny dim">Nenhum item de preparo em lote na semana atual.</p>`}
      </div>
    </section>
  `;
}

/* ==================== PAINEL DE BIOIMPEDÂNCIA (EXIBIDO EM VIDA -> SAÚDE) ==================== */
export function renderBioimpedancePanel() {
  const list = state.diet.bioimpedance || [];
  const latest = list[0] || null;
  const prev = list[1] || null;
  const imc = latest ? calcImc(latest.weightKg, latest.heightCm) : null;
  const delta = (curr, old, unit = '', lowerIsBetter = false) => {
    if (curr == null || old == null || curr === '' || old === '') return '';
    const diff = Math.round((Number(curr) - Number(old)) * 10) / 10;
    if (!diff) return '<span class="tiny dim">0</span>';
    const good = lowerIsBetter ? diff < 0 : diff > 0;
    return `<span class="tiny mono ${good ? 'bio-delta-good' : 'bio-delta-warn'}">${diff > 0 ? '+' : ''}${diff}${unit}</span>`;
  };
  const tCut = latest ? estimateTargetsFromBio(latest, 'secar') : null;
  const tMaint = latest ? estimateTargetsFromBio(latest, 'manter') : null;
  const tBulk = latest ? estimateTargetsFromBio(latest, 'ganhar') : null;

  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Acompanhamento corporal</div>
          <div class="sec-title">Bioimpedância</div>
          <div class="sec-sub">Registre peso, % gordura, massa muscular e TMB — usado automaticamente pelo Gerador de Dieta.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="bio-add">+ Nova Medição</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-generator">${icon('sparkles', 13)} Gerar Dieta</button>
        </div>
      </div>

      ${latest ? `
        <div class="bio-grid mb-3">
          <div class="card col" style="gap:3px">
            <span class="kpi-label">Peso</span>
            <div class="row" style="gap:6px"><strong class="kpi-val primary">${latest.weightKg} kg</strong>${delta(latest.weightKg, prev?.weightKg, 'kg', false)}</div>
            <span class="tiny dim">${latest.heightCm ? `${latest.heightCm} cm` : '—'}</span>
          </div>
          <div class="card col" style="gap:3px">
            <span class="kpi-label">Gordura Corporal</span>
            <div class="row" style="gap:6px"><strong class="kpi-val">${latest.bodyFatPct ? `${latest.bodyFatPct}%` : '—'}</strong>${delta(latest.bodyFatPct, prev?.bodyFatPct, '%', true)}</div>
            <span class="tiny dim">Visceral: ${latest.visceralFat || '—'}</span>
          </div>
          <div class="card col" style="gap:3px">
            <span class="kpi-label">Massa Muscular</span>
            <div class="row" style="gap:6px"><strong class="kpi-val primary">${latest.muscleKg ? `${latest.muscleKg} kg` : '—'}</strong>${delta(latest.muscleKg, prev?.muscleKg, 'kg', false)}</div>
            <span class="tiny dim">Água: ${latest.waterPct ? `${latest.waterPct}%` : '—'}</span>
          </div>
          <div class="card col" style="gap:3px">
            <span class="kpi-label">IMC & TMB</span>
            <strong class="kpi-val">${imc ? imc.val : '—'}</strong>
            <span class="tiny dim">${imc ? imc.cls : ''}${latest.bmr ? ` · ${latest.bmr} kcal/dia` : ''}</span>
          </div>
        </div>

        <div class="card col mb-3">
          <div class="small bold">Metas Diárias Estimadas</div>
          <div class="grid-3">
            <div class="card" style="padding:8px 10px"><div class="tiny mono muted">SECAR</div><div class="small bold primary">${tCut.kcal} kcal · ${tCut.proteinG}g P</div></div>
            <div class="card" style="padding:8px 10px"><div class="tiny mono muted">MANTER</div><div class="small bold">${tMaint.kcal} kcal · ${tMaint.proteinG}g P</div></div>
            <div class="card" style="padding:8px 10px"><div class="tiny mono muted">GANHAR</div><div class="small bold primary">${tBulk.kcal} kcal · ${tBulk.proteinG}g P</div></div>
          </div>
        </div>
      ` : `<div class="card mb-3"><p class="small muted">Nenhuma medição registrada ainda.</p></div>`}

      <div class="col" style="gap:6px">
        ${list.map(entry => {
          const eImc = calcImc(entry.weightKg, entry.heightCm);
          return `
            <div class="card between">
              <div>
                <div class="small bold">${fmtShortDate(entry.date)} — <span class="primary">${entry.weightKg} kg</span>${entry.bodyFatPct ? ` · ${entry.bodyFatPct}% gord` : ''}${entry.muscleKg ? ` · ${entry.muscleKg} kg músc` : ''}</div>
                <div class="tiny muted">${eImc ? `IMC ${eImc.val} (${eImc.cls})` : ''}${entry.bmr ? ` · TMB ${entry.bmr} kcal` : ''}${entry.note ? ` · ${esc(entry.note)}` : ''}</div>
              </div>
              <button type="button" class="btn btn-icon danger" data-action="bio-del" data-id="${esc(entry.id)}" aria-label="Excluir">${icon('trash', 13)}</button>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

export function renderDieta() {
  const rawSub = state.subTabs.diet || 'today';
  const activeSubTab = rawSub === 'bio' ? 'today' : rawSub;
  const subNav = renderSubNav(activeSubTab);

  if (activeSubTab === 'plan') return renderPlanSubTab(subNav);
  if (activeSubTab === 'cardapio') return renderCardapioSubTab(subNav);
  if (activeSubTab === 'recipes') return renderRecipesSubTab(subNav);
  if (activeSubTab === 'prep') return renderPrepSubTab(subNav);
  return renderTodaySubTab(subNav);
}

/* ==================== MODAL: MONTAR OPÇÃO DE CARDÁPIO A PARTIR DE RECEITAS ==================== */
function openComboFromRecipeModal(defaultCat = 'cafe', render = () => {}) {
  const cat = ['cafe', 'principal', 'lanche'].includes(defaultCat) ? defaultCat : 'cafe';
  openModal(
    `Montar Opção de ${CATEGORY_LABELS[cat]} com Receitas`,
    `
      <div class="col">
        <div class="field mb-0">
          <label class="label">Categoria da opção</label>
          <select class="select" id="cfr-cat">
            <option value="cafe" ${cat === 'cafe' ? 'selected' : ''}>Café da Manhã</option>
            <option value="principal" ${cat === 'principal' ? 'selected' : ''}>Almoço / Jantar</option>
            <option value="lanche" ${cat === 'lanche' ? 'selected' : ''}>Lanche</option>
          </select>
        </div>
        <div class="tiny muted">Marque uma ou mais receitas salvas para compor esta opção (macros e micros somados automaticamente):</div>
        <div class="col" id="cfr-list" style="gap:5px;max-height:260px;overflow-y:auto">
          ${RECIPE_POOL.map(r => {
            const nut = estimateComboNutrition(r);
            return `
              <label class="kt-ing-row" style="justify-content:space-between">
                <span class="row" style="gap:8px">
                  <input type="checkbox" value="${esc(r.id)}" data-cfr-chk>
                  <span class="small">${esc(r.name)}</span>
                </span>
                <span class="tiny mono primary">${nut.kcal} kcal · ${nut.proteinG}g P</span>
              </label>
            `;
          }).join('')}
        </div>
        <div class="field mb-0">
          <label class="label">Nome personalizado (opcional)</label>
          <input class="input" id="cfr-name" placeholder="Deixe vazio para juntar automaticamente os nomes">
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="cfr-save">Salvar no Cardápio</button>
    `
  );

  document.getElementById('cfr-save').onclick = () => {
    const checkedIds = Array.from(document.querySelectorAll('[data-cfr-chk]:checked')).map(el => el.value);
    if (!checkedIds.length) return toast('Selecione pelo menos uma receita.', 'amber');
    const chosen = checkedIds.map(id => RECIPE_POOL.find(r => r.id === id)).filter(Boolean);
    const mergedIngredients = chosen.flatMap(r => structuredClone(r.ingredients || []));
    const mergedSteps = chosen.flatMap(r => r.steps || []);
    const mergedTimers = chosen.flatMap(r => r.timers || []);
    const nut = estimateComboNutrition({ ingredients: mergedIngredients });
    const customName = document.getElementById('cfr-name')?.value.trim();

    state.diet.combos.push({
      id: uid('cb'),
      name: customName || chosen.map(r => r.name).join(' + '),
      category: document.getElementById('cfr-cat')?.value || cat,
      kcal: nut.kcal,
      proteinG: nut.proteinG,
      prepNote: chosen.map(r => r.prepNote).filter(Boolean).join(' · '),
      ingredients: mergedIngredients,
      steps: mergedSteps,
      timers: mergedTimers
    });
    saveState();
    playSfx('pop');
    closeModal();
    render();
    toast('Opção adicionada ao Cardápio!', 'emerald');
  };
}

/* ==================== MODAIS: GERADOR DE DIETA, BIO, COMBO, REFEIÇÃO ==================== */
function applyGeneratedCombosAndFillWeek(combos, render) {
  const addedIds = { cafe: [], principal: [], lanche: [] };
  combos.forEach(item => {
    const cat = ['cafe', 'principal', 'lanche'].includes(item.category) ? item.category : 'principal';
    const id = uid('cb');
    state.diet.combos.push({
      id,
      name: item.name || 'Refeição',
      category: cat,
      kcal: Number(item.kcal) || 0,
      proteinG: Number(item.proteinG) || 0,
      prepNote: item.prepNote || '',
      steps: Array.isArray(item.steps) ? item.steps : [],
      timers: Array.isArray(item.timers) ? item.timers : [],
      ingredients: Array.isArray(item.ingredients) ? item.ingredients : []
    });
    addedIds[cat].push(id);
  });

  DAYS_PT.forEach((day, idx) => {
    state.diet.weekPlan[day] = {
      cafe: addedIds.cafe.length ? addedIds.cafe[idx % addedIds.cafe.length] : (state.diet.weekPlan[day]?.cafe || ''),
      almoco: addedIds.principal.length ? addedIds.principal[idx % addedIds.principal.length] : (state.diet.weekPlan[day]?.almoco || ''),
      lanche: addedIds.lanche.length ? addedIds.lanche[idx % addedIds.lanche.length] : (state.diet.weekPlan[day]?.lanche || ''),
      jantar: addedIds.principal.length ? addedIds.principal[(idx + 1) % addedIds.principal.length] : (state.diet.weekPlan[day]?.jantar || '')
    };
  });

  saveState();
  playSfx('complete');
  closeModal();
  render();
}

function openDietGeneratorModal(render) {
  const latestBio = getLatestBio();
  const est = estimateTargetsFromBio(latestBio, 'manter');
  const bioSummary = latestBio
    ? `Peso ${latestBio.weightKg}kg, altura ${latestBio.heightCm || '?'}cm, gordura ${latestBio.bodyFatPct || '?'}%, músculo ${latestBio.muscleKg || '?'}kg, TMB ${latestBio.bmr || '?'}kcal.`
    : '';

  openModal(
    'Gerador de Dieta (IA + Offline)',
    `
      <div class="col">
        ${latestBio
          ? `<div class="card" style="border-color:var(--primary-line);background:var(--primary-soft)"><div class="tiny bold primary">Bioimpedância carregada</div><div class="tiny muted">${esc(bioSummary)}</div></div>`
          : `<div class="tiny muted">Dica: registre sua bioimpedância em <strong>Vida → Saúde</strong> para metas personalizadas.</div>`
        }
        <div class="grid-2">
          <div class="field mb-0"><label class="label">Objetivo</label><select class="select" id="dg-goal"><option value="secar">Perder Gordura</option><option value="manter" selected>Manter & Saúde</option><option value="ganhar">Ganhar Massa</option></select></div>
          <div class="field mb-0"><label class="label">Orçamento</label><select class="select" id="dg-budget"><option value="econômico">Econômico</option><option value="equilibrado" selected>Equilibrado</option><option value="livre">Livre</option></select></div>
        </div>
        <div class="grid-2">
          <div class="field mb-0"><label class="label">Meta kcal/dia</label><input class="input" type="number" id="dg-kcal" value="${est.kcal}"></div>
          <div class="field mb-0"><label class="label">Meta Proteína g/dia</label><input class="input" type="number" id="dg-prot" value="${est.proteinG}"></div>
        </div>
        <div class="field mb-0"><label class="label">Restrições</label><input class="input" id="dg-rest" placeholder="Ex: sem lactose, sem peixe"></div>
        <div class="col mt-1" style="gap:6px">
          <button type="button" class="btn btn-primary" id="dg-run-offline">⚡ Gerar Dieta Agora (Offline)</button>
          ${hasGeminiKey()
            ? `<button type="button" class="btn btn-cyan" id="dg-run-ai">✦ Gerar com Gemini IA</button>`
            : `<button type="button" class="btn btn-cyan" id="dg-run-web">✦ Abrir Prompt no Gemini Web</button>`
          }
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

  const goalSel = document.getElementById('dg-goal');
  goalSel.onchange = () => {
    const next = estimateTargetsFromBio(latestBio, goalSel.value);
    document.getElementById('dg-kcal').value = next.kcal;
    document.getElementById('dg-prot').value = next.proteinG;
  };

  document.getElementById('dg-run-offline').onclick = () => {
    const goal = goalSel.value;
    const rest = document.getElementById('dg-rest').value.toLowerCase();
    const excl = rest.split(/[,;]+/).map(s => s.replace(/sem|não gosto de|nao gosto de/gi, '').trim()).filter(w => w.length > 2);
    const eligible = RECIPE_POOL.filter(r => !excl.some(w => `${r.name} ${(r.ingredients || []).map(i => i.name).join(' ')}`.toLowerCase().includes(w)));
    const sortByGoal = (arr) => [...arr].sort((a, b) => goal === 'secar' ? (a.kcal - b.kcal) : (b.proteinG - a.proteinG));
    const picked = [
      ...sortByGoal(eligible.filter(r => r.category === 'cafe')).slice(0, 2),
      ...sortByGoal(eligible.filter(r => r.category === 'principal')).slice(0, 3),
      ...sortByGoal(eligible.filter(r => r.category === 'lanche')).slice(0, 2)
    ];
    if (!picked.length) return toast('Nenhuma receita compatível.', 'amber');
    state.diet.targets = {
      ...state.diet.targets,
      kcal: Number(document.getElementById('dg-kcal').value) || 2100,
      proteinG: Number(document.getElementById('dg-prot').value) || 140
    };
    applyGeneratedCombosAndFillWeek(picked, render);
    toast(`Dieta gerada com ${picked.length} opções!`, 'emerald');
  };

  const aiBtn = document.getElementById('dg-run-ai');
  if (aiBtn) {
    aiBtn.onclick = async () => {
      aiBtn.disabled = true;
      aiBtn.textContent = 'Gerando com Gemini...';
      try {
        const prompt = buildFullDietPlanPrompt({
          goal: goalSel.options[goalSel.selectedIndex].text,
          kcalTarget: document.getElementById('dg-kcal').value,
          proteinTarget: document.getElementById('dg-prot').value,
          restrictions: document.getElementById('dg-rest').value.trim(),
          budget: document.getElementById('dg-budget').value,
          bioSummary
        });
        const res = await callGeminiAPI(prompt, { expectJson: true });
        const list = Array.isArray(res?.combos) ? res.combos : [];
        if (!list.length) throw new Error('Sem opções retornadas.');
        applyGeneratedCombosAndFillWeek(list, render);
        toast(res.summary || 'Dieta gerada com IA!', 'emerald');
      } catch (err) {
        toast(err.message || 'Erro ao gerar com IA.', 'rose');
        aiBtn.disabled = false;
        aiBtn.textContent = '✦ Gerar com Gemini IA';
      }
    };
  }

  const webBtn = document.getElementById('dg-run-web');
  if (webBtn) {
    webBtn.onclick = () => {
      openGeminiWebWithPrompt(buildFullDietPlanPrompt({
        goal: goalSel.options[goalSel.selectedIndex].text,
        kcalTarget: document.getElementById('dg-kcal').value,
        proteinTarget: document.getElementById('dg-prot').value,
        restrictions: document.getElementById('dg-rest').value.trim(),
        budget: document.getElementById('dg-budget').value,
        bioSummary
      }));
    };
  }
}

function openBioModal(render) {
  const prev = getLatestBio();
  openModal(
    'Nova Medição de Bioimpedância',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Data</label><input class="input" type="date" id="fb-date" value="${todayISO()}"></div>
        <div class="field"><label class="label">Peso (kg) *</label><input class="input" type="number" step="0.1" id="fb-w" value="${esc(prev?.weightKg || '')}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Altura (cm)</label><input class="input" type="number" id="fb-h" value="${esc(prev?.heightCm || '')}"></div>
        <div class="field"><label class="label">Gordura Corporal (%)</label><input class="input" type="number" step="0.1" id="fb-bf"></div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label">Músculo (kg)</label><input class="input" type="number" step="0.1" id="fb-ms"></div>
        <div class="field"><label class="label">Água (%)</label><input class="input" type="number" step="0.1" id="fb-wat"></div>
        <div class="field"><label class="label">Visceral</label><input class="input" type="number" id="fb-vis"></div>
      </div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">TMB (kcal)</label><input class="input" type="number" id="fb-bmr"></div>
        <div class="field mb-0"><label class="label">Observação</label><input class="input" id="fb-note"></div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button><button type="button" class="btn btn-primary" id="fb-save">Salvar</button>`
  );

  document.getElementById('fb-save').onclick = () => {
    const weightKg = Number(document.getElementById('fb-w').value);
    if (!weightKg || weightKg <= 0) return toast('Informe o peso em kg.', 'amber');
    state.diet.bioimpedance = state.diet.bioimpedance || [];
    state.diet.bioimpedance.unshift({
      id: uid('bio'),
      date: document.getElementById('fb-date').value || todayISO(),
      weightKg,
      heightCm: Number(document.getElementById('fb-h').value) || 0,
      bodyFatPct: Number(document.getElementById('fb-bf').value) || 0,
      muscleKg: Number(document.getElementById('fb-ms').value) || 0,
      waterPct: Number(document.getElementById('fb-wat').value) || 0,
      visceralFat: Number(document.getElementById('fb-vis').value) || 0,
      bmr: Number(document.getElementById('fb-bmr').value) || 0,
      note: document.getElementById('fb-note').value.trim()
    });
    saveState();
    playSfx('check');
    closeModal();
    render();
    toast('Bioimpedância registrada!', 'emerald');
  };
}

function serializeIngredients(ingredients) {
  return (ingredients || []).map(i => `${i.name} | ${i.qty} | ${i.unit || 'g'}${i.batch ? ' | lote' : ''}`).join('\n');
}

function parseIngredientsText(text, defaultBatch) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(line => {
    const parts = line.split('|').map(p => p.trim());
    return {
      name: parts[0] || '',
      qty: Math.max(0, Number(String(parts[1] || '1').replace(',', '.')) || 1),
      unit: parts[2] || 'g',
      batch: parts[3] ? /lote|prep|sim|true/i.test(parts[3]) : defaultBatch
    };
  }).filter(i => i.name);
}

function openComboModal(combo, render) {
  const cat = combo?.category || 'principal';
  openModal(
    combo ? 'Editar Opção' : 'Nova Opção Manual',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome</label><input class="input" id="fc-nm" value="${esc(combo ? combo.name : '')}"></div>
        <div class="field"><label class="label">Categoria</label><select class="select" id="fc-cat"><option value="cafe" ${cat === 'cafe' ? 'selected' : ''}>Café da Manhã</option><option value="principal" ${cat === 'principal' ? 'selected' : ''}>Almoço / Jantar</option><option value="lanche" ${cat === 'lanche' ? 'selected' : ''}>Lanche</option></select></div>
      </div>
      <div class="field"><label class="label">Ingredientes (Nome | Qtd | Unidade | lote)</label><textarea class="textarea mono" style="min-height:95px;font-size:12px" id="fc-ing">${esc(combo ? serializeIngredients(combo.ingredients) : '')}</textarea></div>
      <div class="field"><label class="label">Passos (um por linha)</label><textarea class="textarea" style="min-height:65px" id="fc-steps">${esc(combo && Array.isArray(combo.steps) ? combo.steps.join('\n') : '')}</textarea></div>
      <div class="field mb-0"><label class="label">Dica rápida</label><input class="input" id="fc-note" value="${esc(combo ? combo.prepNote : '')}"></div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button><button type="button" class="btn btn-primary" id="fc-save">Salvar</button>`
  );

  document.getElementById('fc-save').onclick = () => {
    const name = document.getElementById('fc-nm').value.trim();
    if (!name) return toast('Informe o nome.', 'amber');
    const category = document.getElementById('fc-cat').value;
    const ingredients = parseIngredientsText(document.getElementById('fc-ing').value, category === 'principal');
    const nut = estimateComboNutrition({ ingredients });
    const payload = {
      name,
      category,
      kcal: nut.kcal,
      proteinG: nut.proteinG,
      prepNote: document.getElementById('fc-note').value.trim(),
      steps: document.getElementById('fc-steps').value.split('\n').map(s => s.trim()).filter(Boolean),
      ingredients
    };
    if (combo) Object.assign(combo, payload);
    else state.diet.combos.push({ id: uid('cb'), timers: [], ...payload });
    saveState();
    playSfx('pop');
    closeModal();
    render();
    toast('Opção salva no Cardápio!', 'emerald');
  };
}

function openMealModal(meal, render) {
  openModal(
    meal ? 'Editar Refeição' : 'Nova Refeição',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome</label><input class="input" id="fml-n" value="${esc(meal ? meal.name : '')}"></div>
        <div class="field"><label class="label">Horário</label><input class="input" id="fml-h" value="${esc(meal ? meal.time : '12:00')}"></div>
      </div>
      <div class="field"><label class="label">Vínculo com a Semana</label><select class="select" id="fml-slot"><option value="">— Sem vínculo —</option>${MEAL_SLOTS.map(s => `<option value="${s.key}" ${meal?.slotKey === s.key ? 'selected' : ''}>${s.fullLabel}</option>`).join('')}</select></div>
      <div class="field mb-0"><label class="label">Descrição quando Livre</label><textarea class="textarea" id="fml-d">${esc(meal ? meal.customDesc : '')}</textarea></div>
    `,
    `<button type="button" class="btn btn-primary" id="fml-save">Salvar</button>`
  );

  document.getElementById('fml-save').onclick = () => {
    const name = document.getElementById('fml-n').value.trim();
    if (!name) return;
    const payload = { name, time: document.getElementById('fml-h').value.trim(), slotKey: document.getElementById('fml-slot').value, customDesc: document.getElementById('fml-d').value.trim() };
    if (meal) Object.assign(meal, payload);
    else state.diet.meals.push({ id: uid('ml'), ...payload, done: false, doneAt: null });
    saveState();
    closeModal();
    render();
  };
}

/* ==================== EVENTOS ==================== */
const CLICK_ACTIONS = {
  'diet-sub': (el, render) => { state.subTabs.diet = el.dataset.sub; playSfx('click'); saveState(); render(); },
  'diet-open-generator': (_, render) => openDietGeneratorModal(render),
  'diet-open-ideas': (_, render) => openDietGeneratorModal(render),
  'diet-rec-cat': (el, render) => { state.ui.recipeCatFilter = el.dataset.cat; render(); },
  'combo-from-recipe': (el, render) => openComboFromRecipeModal(el?.dataset?.cat || 'cafe', render),
  'recipe-add-combo': (el, render) => {
    const rec = RECIPE_POOL.find(r => r.id === el.dataset.id);
    if (!rec) return;
    state.diet.combos.push({ id: uid('cb'), ...structuredClone(rec) });
    saveState();
    playSfx('pop');
    render();
    toast(`"${rec.name}" adicionada ao Cardápio!`, 'emerald');
  },
  'bio-add': (_, render) => openBioModal(render),
  'bio-del': (el, render) => { state.diet.bioimpedance = (state.diet.bioimpedance || []).filter(b => b.id !== el.dataset.id); saveState(); render(); },
  'shop-range': (el, render) => { state.ui.shopRange = el.dataset.range; playSfx('click'); saveState(); render(); },
  'shop-copy-whatsapp': () => {
    const range = state.ui.shopRange === '3days' ? '3days' : 'week';
    const calc = calcShoppingForRange(range);
    const lines = [`🛒 *Lista de Mercado (${calc.daysList.join(', ')})*`, ''];
    Object.entries(calc.byAisle).forEach(([aisle, items]) => {
      if (!items.length) return;
      lines.push(`*${aisle}*`);
      items.forEach(it => {
        if (!state.diet.shoppingAutoDone[it.key]) lines.push(`- ${it.name}: ${formatQty(it.qty, it.unit)}`);
      });
      lines.push('');
    });
    const extras = (state.diet.shoppingManual || []).filter(x => !x.done);
    if (extras.length) {
      lines.push('*Extras*');
      extras.forEach(x => lines.push(`- ${x.text}`));
    }
    safeCopy(lines.join('\n'), 'Lista de mercado copiada para colar no WhatsApp!');
  },
  'diet-autofill': (el, render) => {
    const mode = el.dataset.mode;
    const cafes = state.diet.combos.filter(c => c.category === 'cafe');
    const princs = state.diet.combos.filter(c => c.category === 'principal');
    const lanches = state.diet.combos.filter(c => c.category === 'lanche');
    const pick = (arr, idx) => !arr.length ? '' : (mode === 'random' ? arr[Math.floor(Math.random() * arr.length)].id : arr[idx % arr.length].id);
    const daysToFill = mode === 'weekdays' ? 5 : 7;
    DAYS_PT.forEach((day, idx) => {
      state.diet.weekPlan[day] = idx < daysToFill
        ? { cafe: pick(cafes, idx), almoco: pick(princs, idx), lanche: pick(lanches, idx), jantar: pick(princs, idx + 1) }
        : { cafe: pick(cafes, idx), almoco: '', lanche: '', jantar: '' };
    });
    saveState();
    playSfx('pop');
    render();
    toast('Semana preenchida!', 'emerald');
  },
  'combo-add': (_, render) => openComboModal(null, render),
  'combo-edit': (el, render) => openComboModal(state.diet.combos.find(c => c.id === el.dataset.id), render),
  'combo-del': (el, render) => { state.diet.combos = state.diet.combos.filter(c => c.id !== el.dataset.id); saveState(); render(); },
  'shop-auto-toggle': (el, render) => {
    const key = el.dataset.name;
    state.diet.shoppingAutoDone[key] = !state.diet.shoppingAutoDone[key];
    playSfx(state.diet.shoppingAutoDone[key] ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'shop-reset-checks': (_, render) => {
    state.diet.shoppingAutoDone = {};
    state.diet.shoppingManual.forEach(item => { item.done = false; });
    saveState();
    render();
    toast('Checks limpos!', 'emerald');
  },
  'shop-add': (_, render) => {
    openModal('Item Extra', `<input class="input" id="fs-txt" placeholder="Ex: Azeite, papel toalha">`, `<button type="button" class="btn btn-primary" id="fs-save">Adicionar</button>`);
    document.getElementById('fs-save').onclick = () => {
      const text = document.getElementById('fs-txt').value.trim();
      if (!text) return;
      state.diet.shoppingManual.push({ id: uid('sm'), text, done: false });
      saveState();
      closeModal();
      render();
    };
  },
  'shop-man-toggle': (el, render) => {
    const item = state.diet.shoppingManual.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    playSfx(item.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'shop-man-del': (el, render) => { state.diet.shoppingManual = state.diet.shoppingManual.filter(x => x.id !== el.dataset.id); saveState(); render(); },
  'meal-toggle': (el, render) => {
    const meal = state.diet.meals.find(x => x.id === el.dataset.id);
    if (!meal) return;
    meal.done = !meal.done;
    meal.doneAt = meal.done ? nowHHMM() : null;
    reflectSyncToTasks('meal', meal.id, meal.done);
    playSfx(meal.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'meal-add': (_, render) => openMealModal(null, render),
  'meal-edit': (el, render) => openMealModal(state.diet.meals.find(x => x.id === el.dataset.id), render),
  'meal-del': (el, render) => { state.diet.meals = state.diet.meals.filter(x => x.id !== el.dataset.id); saveState(); render(); }
};

export function handleDietaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDietaChange(act, el, render) {
  if (act === 'diet-slot') {
    const day = el.dataset.day;
    const meal = el.dataset.meal;
    state.diet.weekPlan[day] = state.diet.weekPlan[day] || { cafe: '', almoco: '', lanche: '', jantar: '' };
    state.diet.weekPlan[day][meal] = el.value;
    saveState();
    render();
    return true;
  }
  return false;
}

export function handleDietaInput(act, el, render) {
  if (act === 'diet-rec-search') {
    state.ui.recipeSearch = el.value;
    render();
    const next = document.getElementById('diet-rec-search');
    if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    return true;
  }
  return false;
}
