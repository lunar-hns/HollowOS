import { logError } from '../services/logger.js';
import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  safeHref,
  todayISO,
  todayDayPT,
  nowHHMM,
  safeCopy,
  toast,
  toastUndo,
  dispatchAction
} from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { reflectSyncToTasks } from '../services/sync.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import { addDays } from '../services/lifeModel.js';
import { isHidden, modView } from '../services/registry.js';
import { CASA_DEFAULTS, shopping } from '../services/models/casa.js';
import { renderBodyStreakWidget } from './dados.js';
import {
  renderDietHeader, renderDietToday, renderDietWeek, renderDietCatalog,
  handleDietPlannerClick, handleDietPlannerInput, handleDietPlannerChange, CLICK_FALLBACK
} from './dietaPlanner.js';
import { findDish, dayMeals, dishNutrition, normalizeUserDish, shoppingFromPlan, isBought, plain, BOUGHT_DAYS, WEEK_DAYS } from '../services/dietModel.js';

/* ==================== CALCULADORA DE MACROS & CATÁLOGO DE ALIMENTOS (BASE TACO) ==================== */
export const FOOD_CATALOG = [
  /* Proteínas */
  { id: 'fd_ovo', name: 'Ovo cozido / mexido', cat: 'Proteínas', qty: 1, step: 1, unit: 'un', perUnit: { kcal: 74, p: 6.3, c: 0.6, f: 5.0, fib: 0, fe: 0.9, ca: 28, k: 69, vc: 0 } },
  { id: 'fd_frango', name: 'Peito de frango grelhado', cat: 'Proteínas', qty: 100, step: 50, unit: 'g', per100: { kcal: 165, p: 31, c: 0, f: 3.6, fib: 0, fe: 1.0, ca: 15, k: 256, vc: 0 } },
  { id: 'fd_patinho', name: 'Patinho moído', cat: 'Proteínas', qty: 100, step: 50, unit: 'g', per100: { kcal: 195, p: 28, c: 0, f: 8.5, fib: 0, fe: 2.8, ca: 12, k: 340, vc: 0 } },
  { id: 'fd_tilapia', name: 'Filé de tilápia', cat: 'Proteínas', qty: 100, step: 50, unit: 'g', per100: { kcal: 128, p: 26, c: 0, f: 2.7, fib: 0, fe: 0.7, ca: 14, k: 380, vc: 0 } },
  { id: 'fd_atum', name: 'Atum em água', cat: 'Proteínas', qty: 100, step: 50, unit: 'g', per100: { kcal: 116, p: 25.5, c: 0, f: 1.0, fib: 0, fe: 1.3, ca: 12, k: 240, vc: 0 } },
  { id: 'fd_whey', name: 'Whey Protein (1 scoop)', cat: 'Proteínas', qty: 30, step: 15, unit: 'g', per100: { kcal: 390, p: 78, c: 8, f: 4, fib: 0, fe: 0.5, ca: 400, k: 350, vc: 0 } },

  /* Carbos */
  { id: 'fd_arroz', name: 'Arroz branco cozido', cat: 'Carbos', qty: 100, step: 50, unit: 'g', per100: { kcal: 130, p: 2.6, c: 28, f: 0.3, fib: 0.4, fe: 0.2, ca: 10, k: 35, vc: 0 } },
  { id: 'fd_arroz_int', name: 'Arroz integral cozido', cat: 'Carbos', qty: 100, step: 50, unit: 'g', per100: { kcal: 124, p: 2.6, c: 25.8, f: 1.0, fib: 2.7, fe: 0.4, ca: 10, k: 79, vc: 0 } },
  { id: 'fd_feijao', name: 'Feijão cozido', cat: 'Carbos', qty: 100, step: 50, unit: 'g', per100: { kcal: 77, p: 4.8, c: 13.6, f: 0.5, fib: 8.5, fe: 1.3, ca: 27, k: 255, vc: 0 } },
  { id: 'fd_batata_doce', name: 'Batata doce cozida', cat: 'Carbos', qty: 100, step: 50, unit: 'g', per100: { kcal: 86, p: 1.6, c: 20, f: 0.1, fib: 3.0, fe: 0.6, ca: 30, k: 337, vc: 19 } },
  { id: 'fd_batata', name: 'Batata inglesa / purê', cat: 'Carbos', qty: 100, step: 50, unit: 'g', per100: { kcal: 82, p: 1.8, c: 18.5, f: 0.1, fib: 2.0, fe: 0.5, ca: 12, k: 380, vc: 12 } },
  { id: 'fd_macarrao', name: 'Macarrão cozido', cat: 'Carbos', qty: 100, step: 50, unit: 'g', per100: { kcal: 158, p: 5.8, c: 31, f: 0.9, fib: 1.8, fe: 1.0, ca: 12, k: 44, vc: 0 } },
  { id: 'fd_pao_int', name: 'Pão integral', cat: 'Carbos', qty: 2, step: 1, unit: 'fatias', perUnit: { kcal: 70, p: 3.2, c: 12.5, f: 1.1, fib: 2.0, fe: 0.8, ca: 35, k: 60, vc: 0 } },
  { id: 'fd_pao_fr', name: 'Pão francês', cat: 'Carbos', qty: 1, step: 1, unit: 'un', perUnit: { kcal: 145, p: 4.5, c: 29, f: 1.5, fib: 1.2, fe: 0.5, ca: 12, k: 50, vc: 0 } },
  { id: 'fd_tapioca', name: 'Goma de tapioca', cat: 'Carbos', qty: 50, step: 25, unit: 'g', per100: { kcal: 240, p: 0.2, c: 60, f: 0, fib: 0.5, fe: 0.2, ca: 10, k: 10, vc: 0 } },
  { id: 'fd_aveia', name: 'Aveia em flocos', cat: 'Carbos', qty: 30, step: 15, unit: 'g', per100: { kcal: 389, p: 16.9, c: 66, f: 6.9, fib: 10.6, fe: 4.7, ca: 54, k: 429, vc: 0 } },

  /* Frutas & Veg */
  { id: 'fd_banana', name: 'Banana', cat: 'Frutas/Veg', qty: 1, step: 1, unit: 'un', perUnit: { kcal: 95, p: 1.2, c: 24, f: 0.3, fib: 2.6, fe: 0.3, ca: 6, k: 380, vc: 9 } },
  { id: 'fd_maca', name: 'Maçã', cat: 'Frutas/Veg', qty: 1, step: 1, unit: 'un', perUnit: { kcal: 78, p: 0.4, c: 20, f: 0.2, fib: 3.6, fe: 0.2, ca: 9, k: 160, vc: 7 } },
  { id: 'fd_morango', name: 'Morango', cat: 'Frutas/Veg', qty: 100, step: 50, unit: 'g', per100: { kcal: 33, p: 0.7, c: 7.7, f: 0.3, fib: 2.0, fe: 0.4, ca: 16, k: 153, vc: 59 } },
  { id: 'fd_brocolis', name: 'Brócolis / Legumes', cat: 'Frutas/Veg', qty: 100, step: 50, unit: 'g', per100: { kcal: 32, p: 2.4, c: 6.0, f: 0.3, fib: 2.8, fe: 0.9, ca: 45, k: 290, vc: 48 } },
  { id: 'fd_salada', name: 'Salada verde + tomate', cat: 'Frutas/Veg', qty: 100, step: 50, unit: 'g', per100: { kcal: 20, p: 1.2, c: 3.8, f: 0.2, fib: 1.8, fe: 0.6, ca: 30, k: 210, vc: 20 } },
  { id: 'fd_abacate', name: 'Abacate', cat: 'Frutas/Veg', qty: 50, step: 25, unit: 'g', per100: { kcal: 160, p: 2.0, c: 8.5, f: 14.7, fib: 6.7, fe: 0.6, ca: 12, k: 485, vc: 10 } },

  /* Laticínios & Extras */
  { id: 'fd_iogurte', name: 'Iogurte natural', cat: 'Laticínios', qty: 170, step: 50, unit: 'g', per100: { kcal: 61, p: 3.8, c: 4.7, f: 3.0, fib: 0, fe: 0.1, ca: 121, k: 155, vc: 0 } },
  { id: 'fd_leite', name: 'Leite (integral/semi)', cat: 'Laticínios', qty: 200, step: 100, unit: 'ml', per100: { kcal: 54, p: 3.2, c: 4.8, f: 2.4, fib: 0, fe: 0.1, ca: 120, k: 145, vc: 0 } },
  { id: 'fd_queijo', name: 'Queijo minas / mussarela', cat: 'Laticínios', qty: 30, step: 15, unit: 'g', per100: { kcal: 260, p: 18, c: 2.5, f: 20, fib: 0, fe: 0.3, ca: 480, k: 90, vc: 0 } },
  { id: 'fd_requeijao', name: 'Requeijão (colher)', cat: 'Laticínios', qty: 1, step: 1, unit: 'colher', perUnit: { kcal: 62, p: 2.6, c: 0.8, f: 5.4, fib: 0, fe: 0, ca: 90, k: 25, vc: 0 } },
  { id: 'fd_amendoim', name: 'Pasta de amendoim', cat: 'Laticínios', qty: 15, step: 15, unit: 'g', per100: { kcal: 588, p: 25, c: 20, f: 50, fib: 8.5, fe: 2.0, ca: 45, k: 650, vc: 0 } },
  { id: 'fd_azeite', name: 'Azeite de oliva', cat: 'Laticínios', qty: 1, step: 1, unit: 'colher', perUnit: { kcal: 108, p: 0, c: 0, f: 12, fib: 0, fe: 0, ca: 0, k: 0, vc: 0 } },
  { id: 'fd_cafe', name: 'Café preto sem açúcar', cat: 'Laticínios', qty: 200, step: 100, unit: 'ml', per100: { kcal: 2, p: 0.1, c: 0, f: 0, fib: 0, fe: 0, ca: 2, k: 49, vc: 0 } }
];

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
  { re: /pão francês/i, perUnit: { kcal: 145, p: 4.5, c: 29, f: 1.5, fib: 1.2, fe: 0.5, ca: 12, k: 50, vc: 0 } },
  { re: /pão|tortilha|rap10/i, perUnit: { kcal: 74, p: 3.1, c: 13, f: 1.2, fib: 1.9, fe: 0.8, ca: 35, k: 60, vc: 0 } },
  { re: /banana/i, perUnit: { kcal: 95, p: 1.2, c: 24, f: 0.3, fib: 2.6, fe: 0.3, ca: 6, k: 380, vc: 9 } },
  { re: /maçã/i, perUnit: { kcal: 78, p: 0.4, c: 20, f: 0.2, fib: 3.6, fe: 0.2, ca: 9, k: 160, vc: 7 } },
  { re: /abacate/i, per100: { kcal: 160, p: 2.0, c: 8.5, f: 14.7, fib: 6.7, fe: 0.6, ca: 12, k: 485, vc: 10 } },
  { re: /fruta|morango|laranja|mamão/i, per100: { kcal: 48, p: 0.6, c: 12, f: 0.2, fib: 2.2, fe: 0.3, ca: 14, k: 150, vc: 40 } },
  { re: /iogurte/i, per100: { kcal: 61, p: 3.8, c: 4.7, f: 3.0, fib: 0, fe: 0.1, ca: 121, k: 155, vc: 0 } },
  { re: /leite/i, per100: { kcal: 54, p: 3.2, c: 4.8, f: 2.4, fib: 0, fe: 0.1, ca: 120, k: 145, vc: 0 } },
  { re: /requeijão/i, perUnit: { kcal: 62, p: 2.6, c: 0.8, f: 5.4, fib: 0, fe: 0, ca: 90, k: 25, vc: 0 } },
  { re: /queijo|ricota/i, per100: { kcal: 260, p: 18, c: 2.5, f: 20, fib: 0, fe: 0.3, ca: 480, k: 90, vc: 0 } },
  { re: /whey/i, per100: { kcal: 390, p: 78, c: 8, f: 4, fib: 0, fe: 0.5, ca: 400, k: 350, vc: 0 } },
  { re: /brócolis|espinafre|legume|abobrinha|cenoura|salada|tomate|alface/i, per100: { kcal: 30, p: 2.1, c: 5.5, f: 0.3, fib: 2.5, fe: 0.8, ca: 40, k: 260, vc: 40 } },
  { re: /amendoim/i, per100: { kcal: 588, p: 25, c: 20, f: 50, fib: 8.5, fe: 2.0, ca: 45, k: 650, vc: 0 } },
  { re: /azeite|óleo/i, perUnit: { kcal: 108, p: 0, c: 0, f: 12, fib: 0, fe: 0, ca: 0, k: 0, vc: 0 } },
  { re: /café/i, per100: { kcal: 2, p: 0.1, c: 0, f: 0, fib: 0, fe: 0, ca: 2, k: 49, vc: 0 } },
  { re: /molho de tomate/i, per100: { kcal: 38, p: 1.5, c: 7.2, f: 0.4, fib: 1.5, fe: 0.8, ca: 18, k: 290, vc: 12 } }
];

export function estimateFoodItemNutrition(item) {
  const out = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0 };
  if (!item) return out;
  const qty = Number(item.qty) || 0;
  if (!qty) return out;

  // Item manual com kcal explícito
  if (item.customKcal != null && Number(item.customKcal) > 0) {
    const mult = qty / (Number(item.baseQty) || 1);
    return {
      kcal: Math.round(Number(item.customKcal) * mult),
      proteinG: Math.round((Number(item.customProt) || 0) * mult),
      carbsG: Math.round((Number(item.customCarb) || 0) * mult),
      fatG: Math.round((Number(item.customFat) || 0) * mult),
      fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0
    };
  }

  const unit = String(item.unit || 'g').toLowerCase();
  const catItem = item.foodId ? FOOD_CATALOG.find(f => f.id === item.foodId) : null;
  const row = catItem || FOOD_NUTRIENTS.find(f => f.re.test(item.name || ''));
  if (!row) return out;

  let factor = 0;
  let src = row.per100 || row.perUnit;
  if (row.perUnit && /un|fatia|colher|porç/i.test(unit)) {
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

  return {
    kcal: Math.round(src.kcal * factor),
    proteinG: Math.round(src.p * factor),
    carbsG: Math.round(src.c * factor),
    fatG: Math.round(src.f * factor),
    fiberG: Math.round(src.fib * factor * 10) / 10,
    ironMg: Math.round(src.fe * factor * 10) / 10,
    calciumMg: Math.round(src.ca * factor),
    potassiumMg: Math.round(src.k * factor),
    vitCMg: Math.round(src.vc * factor)
  };
}

function getMealTodayFoods(meal) {
  if (!meal) return [];
  if (meal.todayFoodsDate === todayISO() && Array.isArray(meal.todayFoods) && meal.todayFoods.length) {
    return meal.todayFoods;
  }
  return [];
}

export function estimateMealNutrition(meal) {
  if (!meal) return { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0 };
  const todayFoods = getMealTodayFoods(meal);
  if (todayFoods.length) {
    return sumNutrition(todayFoods.map(estimateFoodItemNutrition));
  }
  const planned = dayMeals(state, todayDayPT()).find((m) => m.meal.id === meal.id);
  if (planned?.dish) return { ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0, ...planned.nutrition };
  return { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0 };
}

export function estimateComboNutrition(combo) {
  if (!combo) return { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0 };
  const dish = combo.source ? combo : normalizeUserDish(combo);
  return { ironMg: 0, calciumMg: 0, potassiumMg: 0, vitCMg: 0, ...dishNutrition(dish, 1) };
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
export function calcShoppingForRange(range = 'week') {
  const todayIdx = Math.max(0, WEEK_DAYS.indexOf(todayDayPT()));
  const daysList = range === '3days' ? [0, 1, 2].map((i) => WEEK_DAYS[(todayIdx + i) % 7]) : WEEK_DAYS;
  const people = Math.max(1, Number(state.diet.household) || 1);
  const groups = shoppingFromPlan(state, daysList, people);
  const byAisle = {};
  groups.forEach((g) => {
    byAisle[g.aisle] = g.items.map((it) => ({ key: `${it.foodId || it.name}`.toLowerCase(), name: it.name, label: it.label }));
  });
  const plannedMealsCount = daysList.reduce((n, d) => n + dayMeals(state, d).filter((m) => m.dish).length, 0);
  return { daysList, plannedMealsCount, people, byAisle };
}

function getComboForTodaySlot(slotKey) {
  const entry = state.diet.plan?.[todayDayPT()]?.slots?.[slotKey];
  return entry?.dishId ? findDish(state, entry.dishId) : null;
}

/* ==================== SUB-ABA: CONTEÚDOS / REFERÊNCIAS (DIETA) ==================== */
function renderDietContentsSubTab() {
  const links = state.diet?.contentLinks || [];
  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="diet-sub" data-sub="today" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Conteúdos</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="diet-link-add">+ Conteúdo</button>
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
              <button type="button" class="btn btn-icon" data-action="diet-link-edit" data-id="${esc(item.id)}" aria-label="Editar">${icon('edit', 13)}</button>
              <button type="button" class="btn btn-icon danger" data-action="diet-link-del" data-id="${esc(item.id)}" aria-label="Apagar">${icon('trash', 13)}</button>
            </div>
          </div>
        `).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum conteúdo salvo</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="diet-link-add">+ Adicionar referência</button>
          </div>
        `}
      </div>
    </section>
  `;
}

function openDietLinkModal(item, render) {
  openModal(
    item ? 'Editar Conteúdo' : 'Novo Conteúdo',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="dlk-t" value="${esc(item?.title || '')}" placeholder="Ex: Receita proteica, Artigo de nutrição..."></div>
      <div class="field"><label class="label">Link (URL)</label><input class="input" id="dlk-u" value="${esc(item?.url || '')}" placeholder="https://..."></div>
      <div class="field mb-0"><label class="label">Categoria (opcional)</label><input class="input" id="dlk-g" value="${esc(item?.tag || '')}" placeholder="Ex: Receita, Artigo, Vídeo"></div>
    `,
    `<button type="button" class="btn btn-primary" id="dlk-save">Salvar</button>`
  );
  document.getElementById('dlk-save').onclick = () => {
    const title = document.getElementById('dlk-t').value.trim();
    const url = document.getElementById('dlk-u').value.trim();
    if (!title) return toast('Informe o título.', 'amber');
    const data = { title, url, tag: document.getElementById('dlk-g').value.trim() };
    state.diet.contentLinks = state.diet.contentLinks || [];
    if (item) Object.assign(item, data);
    else state.diet.contentLinks.unshift({ id: uid('dlk'), ...data });
    saveState();
    closeModal();
    render();
    toast('Conteúdo salvo!', 'emerald');
  };
}

/* ==================== COMPRAS ==================== */
const bought = (key) => isBought(state.diet.shoppingAutoDone[key], addDays(todayISO(), -BOUGHT_DAYS));

const shopRow = (name, label, done, attrs) => `
  <button type="button" class="shop-rem-row ${done ? 'is-done' : ''}" ${attrs} aria-pressed="${done}">
    <span class="chk ${done ? 'on' : ''}" aria-hidden="true">${done ? '✓' : ''}</span>
    <span class="list-row-title shop-name">${esc(name)}</span>
    ${label ? `<span class="tiny mono primary">${esc(label)}</span>` : ''}
  </button>`;

/** O que falta em Vida, Casa entra na mesma lista: no mercado é uma ida só. Os itens continuam morando na Casa. */
function houseItems() {
  if (isHidden('casa')) return [];
  const { todo, bought: got } = shopping(modView('casa', CASA_DEFAULTS).pantry, todayISO());
  return [...todo.map((p) => ({ ...p, done: false })), ...got.map((p) => ({ ...p, done: true }))];
}

function renderPrepSubTab() {
  const range = state.ui.shopRange === '3days' ? '3days' : 'week';
  const calc = calcShoppingForRange(range);
  const manual = state.diet.shoppingManual;
  const house = houseItems();
  const groups = Object.entries(calc.byAisle).filter(([, items]) => items.length);
  const all = [...groups.flatMap(([, items]) => items.map((it) => bought(it.key))), ...manual.map((x) => !!x.done)];
  const canReset = all.some(Boolean);
  all.push(...house.map((x) => x.done));
  const got = all.filter(Boolean).length;
  const head = (title, done, total) => `
    <div class="notes-group-head">
      <span class="${done === total ? 'dim' : 'primary'}">${esc(title)}</span>
      <span class="dim">${done === total ? '✓' : done ? `${done}/${total}` : total}</span>
    </div>`;

  return `
    <section class="panel page-diet-panel">
      ${renderDietHeader('prep', { pencil: false })}
      <div class="shop-bar mb-3">
        <div class="seg-control flex-1" role="group" aria-label="Período">
          ${[['3days', '3 dias'], ['week', 'Semana']].map(([id, label]) => `<button type="button" class="seg-option ${range === id ? 'active' : ''}" data-action="shop-range" data-range="${id}" aria-pressed="${range === id}">${label}</button>`).join('')}
        </div>
        ${all.length ? `<button type="button" class="btn btn-icon" data-action="shop-copy-whatsapp" aria-label="Copiar lista" title="Copiar lista">${icon('copy', 16)}</button>` : ''}
        ${canReset ? `<button type="button" class="btn btn-icon" data-action="shop-reset-checks" aria-label="Recomeçar a lista" title="Recomeçar a lista">${icon('refresh', 16)}</button>` : ''}
      </div>
      ${all.length ? `
        <div class="shop-progress mb-3">
          <div class="prog"><i style="width:${Math.round((got / all.length) * 100)}%"></i></div>
          <span class="tiny muted">${got === all.length ? 'Tudo no carrinho' : `<b class="mono">${got}/${all.length}</b> no carrinho`}${calc.people > 1 ? ` · ${calc.people} pessoas` : ''}</span>
        </div>` : ''}

      <div class="col" style="gap:14px">
        ${groups.map(([aisle, items]) => `
          <div>
            ${head(aisle, items.filter((it) => bought(it.key)).length, items.length)}
            <div class="list-stack">${items.map((it) => shopRow(it.name, it.label, bought(it.key), `data-action="shop-auto-toggle" data-name="${esc(it.key)}"`)).join('')}</div>
          </div>`).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum prato na semana</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="diet-autofill-open">Montar a semana</button>
          </div>`}
        ${house.length ? `
          <div>
            ${head('Casa', house.filter((x) => x.done).length, house.length)}
            <div class="list-stack">${house.map((x) => shopRow(x.title, '', x.done, `data-action="casa-buy" data-id="${esc(x.id)}"`)).join('')}</div>
          </div>` : ''}
        <div>
          ${manual.length ? head('Extras', manual.filter((x) => x.done).length, manual.length) : ''}
          <div class="list-stack">
            ${manual.map(item => renderSwipeRow({
              id: item.id,
              cls: item.done ? 'is-done' : '',
              surfaceAttrs: `data-action="shop-man-toggle" data-id="${esc(item.id)}" role="button" tabindex="0"`,
              leadingHtml: `<span class="chk ${item.done ? 'on' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span>`,
              titleHtml: esc(item.text),
              rightSwipe: { label: item.done ? 'Desfazer' : 'Feito', ico: 'check', tone: 'accent', action: 'shop-man-toggle', attrs: { id: item.id } },
              leftActions: [{ label: 'Apagar', ico: 'trash', tone: 'danger', action: 'shop-man-del', attrs: { id: item.id } }]
            })).join('')}
            <button type="button" class="shop-rem-row shop-add-row" data-action="shop-add">${icon('plus', 16)}<span class="flex-1" style="text-align:left">Outro item</span></button>
          </div>
        </div>
      </div>
    </section>
  `;
}

export function renderDieta() {
  const sub = state.subTabs.diet || 'today';
  if (sub === 'cardapio' || sub === 'recipes') return renderDietCatalog();
  if (sub === 'plan' || sub === 'week') return renderDietWeek();
  if (sub === 'prep') return renderPrepSubTab();
  if (sub === 'conteudos') return renderDietContentsSubTab();
  return renderDietToday({ loggedNutrition: loggedMealNutrition }) + renderBodyStreakWidget('diet');
}

/** Refeição livre com alimentos registrados hoje: soma o que foi registrado. */
function loggedMealNutrition(meal) {
  const foods = getMealTodayFoods(meal);
  return foods.length ? sumNutrition(foods.map(estimateFoodItemNutrition)) : null;
}

CLICK_FALLBACK.freeMeal = (meal, render) => openMealFoodBuilderModal(meal, render);

/* ==================== JANELA DA REFEIÇÃO ==================== */
function openMealModal(meal, render) {
  openModal(
    meal ? 'Editar Refeição' : 'Nova Refeição',
    `
      <div class="grid-2">
        <div class="field mb-0"><label class="label" for="fml-n">Nome</label><input class="input" id="fml-n" value="${esc(meal ? meal.name : '')}" placeholder="Ex.: Ceia"></div>
        <div class="field mb-0"><label class="label" for="fml-h">Horário</label><input class="input" id="fml-h" type="time" value="${esc(meal ? String(meal.time || '').padStart(5, '0') : nowHHMM())}"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fml-save">Salvar</button>`
  );

  document.getElementById('fml-save').onclick = () => {
    const name = document.getElementById('fml-n').value.trim();
    if (!name) return toast('Dê um nome à refeição.', 'amber');
    const payload = { name, time: document.getElementById('fml-h').value };
    if (meal) Object.assign(meal, payload, { slotKey: meal.slotKey || meal.id });
    else {
      // Cada refeição tem o próprio lugar na semana: duas extras não dividem o mesmo prato.
      const id = uid('ml');
      state.diet.meals.push({ id, slotKey: id, customDesc: '', ...payload, done: false, doneAt: null });
    }
    state.diet.meals.sort((a, b) => String(a.time || '99').padStart(5, '0').localeCompare(String(b.time || '99').padStart(5, '0')));
    saveState();
    closeModal();
    render();
  };
}

/* ==================== MONTADOR DE REFEIÇÃO POR ALIMENTO (COM IMPACTO AO VIVO NAS METAS) ==================== */
function openMealFoodBuilderModal(meal, render) {
  const today = todayISO();
  const targets = state.diet.targets || { kcal: 2100, proteinG: 140, carbsG: 220, fatG: 65 };
  const plannedCombo = meal?.slotKey ? getComboForTodaySlot(meal.slotKey) : null;

  // Já consumido hoje em OUTRAS refeições concluídas (para mostrar o impacto exato desta refeição nas metas!)
  const otherDoneMeals = state.diet.meals.filter(m => m.done && (!meal || m.id !== meal.id));
  const baseNut = sumNutrition(otherDoneMeals.map(estimateMealNutrition));

  // Alimentos iniciais: se já montou hoje, usa; senão começa com os ingredientes do prato planejado (ou vazio se rápido)
  let draftFoods = [];
  if (meal && getMealTodayFoods(meal).length) {
    draftFoods = structuredClone(meal.todayFoods);
  } else if (plannedCombo?.ingredients?.length) {
    draftFoods = plannedCombo.ingredients.map(ing => {
      const catMatch = FOOD_CATALOG.find(f => ing.name.toLowerCase().includes(f.name.split(' ')[0].toLowerCase()));
      return {
        uid: uid('fd'),
        foodId: catMatch?.id || '',
        name: ing.name,
        qty: Number(ing.qty) || 1,
        step: catMatch?.step || (/un|fatia|colher/i.test(ing.unit || '') ? 1 : 50),
        unit: ing.unit || 'g'
      };
    });
  }

  let catFilter = 'Todos';
  let searchQ = '';

  const FOOD_CATS = ['Todos', 'Proteínas', 'Carbos', 'Frutas/Veg', 'Laticínios'];

  const renderImpactHtml = () => {
    const mealNut = sumNutrition(draftFoods.map(estimateFoodItemNutrition));
    const barRow = (lbl, base, add, goal, unit = '', tone = '') => {
      const basePct = Math.min(100, goal ? Math.round((base / goal) * 100) : 0);
      const totalPct = Math.min(100, goal ? Math.round(((base + add) / goal) * 100) : 0);
      const addPct = Math.max(0, totalPct - basePct);
      const addShare = goal ? Math.round((add / goal) * 100) : 0;
      return `
        <div class="mb-impact-row">
          <div class="between tiny">
            <span class="mono dim">${lbl}</span>
            <span class="mono">
              <strong class="primary">+${add}${unit}</strong>
              <span class="dim"> (${addShare}% meta · total ${base + add}/${goal}${unit})</span>
            </span>
          </div>
          <div class="prog-dual ${tone}">
            <i class="prog-base" style="width:${basePct}%"></i>
            <i class="prog-add" style="left:${basePct}%;width:${addPct}%"></i>
          </div>
        </div>
      `;
    };

    return `
      <div class="meal-builder-impact">
        <div class="between mb-1">
          <span class="tiny mono bold primary">NAS METAS DE HOJE</span>
          <strong class="mono primary" style="font-size:13px">+${mealNut.kcal} kcal</strong>
        </div>
        ${barRow('KCAL', baseNut.kcal, mealNut.kcal, targets.kcal, '')}
        ${barRow('PROT', baseNut.proteinG, mealNut.proteinG, targets.proteinG, 'g')}
        <div class="grid-2" style="gap:8px;margin-top:2px">
          ${barRow('CARB', baseNut.carbsG, mealNut.carbsG, targets.carbsG, 'g')}
          ${barRow('GORD', baseNut.fatG, mealNut.fatG, targets.fatG, 'g', 'amber-bar')}
        </div>
      </div>
    `;
  };

  const renderModalContent = () => {
    const body = document.getElementById('modal-body');
    if (!body) return;
    const prevScroll = body.scrollTop;

    const filteredCatalog = FOOD_CATALOG.filter(f =>
      (catFilter === 'Todos' || f.cat === catFilter) &&
      (!searchQ || plain(f.name).includes(plain(searchQ).trim()))
    );

    body.innerHTML = `
      <div class="col" style="gap:10px">
          <button type="button" class="btn btn-sm btn-ghost" id="mb-pick-dish">${icon('utensils', 14)} Escolher um prato</button>
          ${draftFoods.length ? renderImpactHtml() : ''}

          <!-- ALIMENTOS SELECIONADOS -->
          <div class="col" style="gap:5px">
            <div class="between">
              <span class="tiny mono dim">ALIMENTOS NESTA REFEIÇÃO (${draftFoods.length})</span>
              ${draftFoods.length ? `<button type="button" class="btn btn-xs btn-ghost" id="mb-clear-all">Limpar</button>` : ''}
            </div>
            ${draftFoods.length ? draftFoods.map((item, idx) => {
              const n = estimateFoodItemNutrition(item);
              return `
                <div class="mb-picked-row">
                  <div class="flex-1" style="min-width:0">
                    <div class="small bold trunc-1">${esc(item.name)}</div>
                    <div class="tiny mono primary">${n.kcal} kcal · ${n.proteinG}g P · ${n.carbsG}g C · ${n.fatG}g G</div>
                  </div>
                  <div class="row" style="gap:4px;flex-shrink:0">
                    <button type="button" class="btn btn-xs btn-ghost" data-mb-qty="${idx}" data-dir="-1">−</button>
                    <span class="tiny mono bold" style="min-width:46px;text-align:center">${item.qty}${esc(item.unit)}</span>
                    <button type="button" class="btn btn-xs btn-ghost" data-mb-qty="${idx}" data-dir="1">+</button>
                    <button type="button" class="btn btn-icon danger" data-mb-rem="${idx}" aria-label="Remover">✕</button>
                  </div>
                </div>
              `;
            }).join('') : `<div class="tiny muted">Toque nos alimentos abaixo para somar.</div>`}
          </div>

          <!-- BUSCA & CATÁLOGO DE ALIMENTOS -->
          <div class="col" style="gap:7px">
            <div class="row" style="gap:6px">
              <input class="input flex-1" id="mb-search" value="${esc(searchQ)}" placeholder="Buscar alimento (ovo, arroz, banana...)">
              <button type="button" class="btn btn-xs btn-ghost" id="mb-custom-toggle">+ Livre</button>
            </div>

            <div id="mb-custom-box" class="card col hidden" style="gap:6px;padding:10px">
              <div class="tiny mono primary">ALIMENTO PERSONALIZADO</div>
              <div class="grid-2" style="gap:6px">
                <input class="input" id="mb-c-name" placeholder="Ex: Bolo de cenoura">
                <input class="input" type="number" min="1" id="mb-c-kcal" placeholder="kcal (ex: 220)">
              </div>
              <div class="grid-3" style="gap:6px">
                <input class="input" type="number" min="0" id="mb-c-p" placeholder="Prot (g)">
                <input class="input" type="number" min="0" id="mb-c-c" placeholder="Carb (g)">
                <input class="input" type="number" min="0" id="mb-c-f" placeholder="Gord (g)">
              </div>
              <button type="button" class="btn btn-xs btn-primary" id="mb-c-add">Adicionar alimento</button>
            </div>

            <div class="notes-tags-strip">
              ${FOOD_CATS.map(c => `
                <button type="button" class="notes-tag-pill ${catFilter === c ? 'active' : ''}" data-mb-cat="${c}">${c}</button>
              `).join('')}
            </div>

            <div class="mb-food-grid">
              ${filteredCatalog.map(fd => {
                const n = estimateFoodItemNutrition({ foodId: fd.id, name: fd.name, qty: fd.qty, unit: fd.unit });
                return `
                  <button type="button" class="mb-food-chip" data-mb-add="${esc(fd.id)}">
                    <span class="mb-food-name">${esc(fd.name)}</span>
                    <span class="mb-food-meta">${fd.qty}${esc(fd.unit)} · <strong class="primary">${n.kcal} kcal</strong> · ${n.proteinG}g P</span>
                  </button>
                `;
              }).join('') || `<p class="tiny dim">Nada encontrado. Use "+ Livre".</p>`}
            </div>
          </div>
      </div>
    `;

    body.scrollTop = prevScroll;

    // Bind events inside modal
    document.getElementById('mb-pick-dish').onclick = () => handleDietPlannerClick('diet-slot-swap', { dataset: { day: todayDayPT(), slot: meal.slotKey } }, render);
    const clearBtn = document.getElementById('mb-clear-all');
    if (clearBtn) {
      clearBtn.onclick = () => { draftFoods = []; renderModalContent(); };
    }
    body.querySelectorAll('[data-mb-qty]').forEach(btn => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.mbQty);
        const dir = Number(btn.dataset.dir);
        const it = draftFoods[idx];
        if (!it) return;
        const step = Number(it.step) || (/un|fatia|colher/i.test(it.unit) ? 1 : 25);
        const next = Math.round((it.qty + dir * step) * 10) / 10;
        if (next <= 0) draftFoods.splice(idx, 1);
        else it.qty = next;
        haptic('light');
        renderModalContent();
      };
    });
    body.querySelectorAll('[data-mb-rem]').forEach(btn => {
      btn.onclick = () => {
        draftFoods.splice(Number(btn.dataset.mbRem), 1);
        haptic('light');
        renderModalContent();
      };
    });
    body.querySelectorAll('[data-mb-cat]').forEach(btn => {
      btn.onclick = () => { catFilter = btn.dataset.mbCat; renderModalContent(); };
    });
    const searchInp = document.getElementById('mb-search');
    if (searchInp) {
      searchInp.oninput = () => {
        searchQ = searchInp.value;
        const caret = searchInp.selectionStart;
        renderModalContent();
        const nextInp = document.getElementById('mb-search');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(caret, caret); } catch (e) { logError('dieta.js:1649', e); }
        }
      };
    }
    const custToggle = document.getElementById('mb-custom-toggle');
    if (custToggle) {
      custToggle.onclick = () => document.getElementById('mb-custom-box')?.classList.toggle('hidden');
    }
    const custAdd = document.getElementById('mb-c-add');
    if (custAdd) {
      custAdd.onclick = () => {
        const name = document.getElementById('mb-c-name')?.value.trim();
        const kcal = Math.max(1, Number(document.getElementById('mb-c-kcal')?.value) || 0);
        if (!name || !kcal) return toast('Informe nome e calorias.', 'amber');
        draftFoods.push({
          uid: uid('fd'),
          foodId: '',
          name,
          qty: 1,
          step: 1,
          unit: 'porção',
          baseQty: 1,
          customKcal: kcal,
          customProt: Math.max(0, Number(document.getElementById('mb-c-p')?.value) || 0),
          customCarb: Math.max(0, Number(document.getElementById('mb-c-c')?.value) || 0),
          customFat: Math.max(0, Number(document.getElementById('mb-c-f')?.value) || 0)
        });
        playSfx('pop');
        renderModalContent();
      };
    }
    body.querySelectorAll('[data-mb-add]').forEach(btn => {
      btn.onclick = () => {
        const fd = FOOD_CATALOG.find(f => f.id === btn.dataset.mbAdd);
        if (!fd) return;
        const existing = draftFoods.find(x => x.foodId === fd.id);
        if (existing) {
          existing.qty = Math.round((existing.qty + fd.step) * 10) / 10;
        } else {
          draftFoods.push({
            uid: uid('fd'),
            foodId: fd.id,
            name: fd.name,
            qty: fd.qty,
            step: fd.step,
            unit: fd.unit
          });
        }
        haptic('light');
        playSfx('click');
        renderModalContent();
      };
    });
  };

  const commitDraft = (markDone = false) => {
    meal.todayFoods = draftFoods;
    meal.todayFoodsDate = draftFoods.length ? today : '';
    if (markDone) {
      meal.done = true;
      meal.doneAt = nowHHMM();
      reflectSyncToTasks('meal', meal.id, true);
    }
    haptic(markDone ? 'success' : 'light');
    playSfx(markDone ? 'check' : 'pop');
    saveState();
    closeModal();
    render();
    toast(markDone ? 'Refeição registrada' : 'Alimentos salvos', 'emerald');
  };

  openModal(
    `${meal.name} · Montar`,
    `<div id="mb-init"></div>`,
    `
      <button type="button" class="btn btn-xs btn-ghost" id="mb-edit-meta">Editar</button>
      <button type="button" class="btn btn-sm btn-ghost" id="mb-save-only">Salvar</button>
      <button type="button" class="btn btn-sm btn-primary" id="mb-save-done">Salvar e marcar</button>
    `,
    { noAutoFocus: true }
  );

  renderModalContent();

  document.getElementById('mb-save-only').onclick = () => commitDraft(false);
  document.getElementById('mb-save-done').onclick = () => commitDraft(true);
  document.getElementById('mb-edit-meta').onclick = () => openMealModal(meal, render);
}

/* ==================== EVENTOS ==================== */
const CLICK_ACTIONS = {
  'diet-sub': (el, render) => { state.subTabs.diet = el.dataset.sub; playSfx('click'); saveState(); render(); },
  'diet-open-shop': (_, render) => { state.activeTab = '02'; state.subTabs.diet = 'prep'; playSfx('click'); saveState(); render(); },
  'shop-range': (el, render) => { state.ui.shopRange = el.dataset.range; playSfx('click'); saveState(); render(); },
  'shop-copy-whatsapp': () => {
    const range = state.ui.shopRange === '3days' ? '3days' : 'week';
    const calc = calcShoppingForRange(range);
    const lines = [`*Lista de mercado (${calc.daysList.join(', ')})*`, ''];
    Object.entries(calc.byAisle).forEach(([aisle, items]) => {
      const left = items.filter((it) => !bought(it.key));
      if (!left.length) return;
      lines.push(`*${aisle}*`);
      left.forEach((it) => lines.push(`- ${it.name}${it.label ? `: ${it.label}` : ''}`));
      lines.push('');
    });
    const house = houseItems().filter((x) => !x.done);
    if (house.length) lines.push('*Casa*', ...house.map((x) => `- ${x.title}`), '');
    const extras = (state.diet.shoppingManual || []).filter(x => !x.done);
    if (extras.length) {
      lines.push('*Extras*');
      extras.forEach(x => lines.push(`- ${x.text}`));
    }
    safeCopy(lines.join('\n'), 'Lista copiada');
  },
  'shop-auto-toggle': (el, render) => {
    const key = el.dataset.name;
    const next = !bought(key);
    if (next) state.diet.shoppingAutoDone[key] = todayISO();
    else delete state.diet.shoppingAutoDone[key];
    haptic('light');
    playSfx(next ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'shop-reset-checks': (_, render) => {
    const before = [state.diet.shoppingAutoDone, state.diet.shoppingManual];
    state.diet.shoppingAutoDone = {};
    state.diet.shoppingManual = state.diet.shoppingManual.filter((x) => !x.done); // extra comprado sai da lista
    saveState();
    render();
    toastUndo('Lista pronta para a próxima compra', () => {
      [state.diet.shoppingAutoDone, state.diet.shoppingManual] = before;
      saveState();
      render();
    });
  },
  'shop-add': (_, render) => {
    openModal('Item de compra', `<input class="input" id="fs-txt" placeholder="Ex.: sabão, papel toalha" aria-label="Itens, separados por vírgula" enterkeyhint="done">`, `<button type="button" class="btn btn-primary" id="fs-save">Adicionar</button>`);
    const save = () => {
      // Vários de uma vez, separados por vírgula ("Azeite 1,5 L" continua um só).
      const items = document.getElementById('fs-txt').value.split(/,\s+|,(?!\d)|\n/).map((t) => t.trim()).filter(Boolean);
      if (!items.length) return;
      items.forEach((text) => state.diet.shoppingManual.push({ id: uid('sm'), text, done: false }));
      saveState();
      closeModal();
      render();
      if (state.activeTab !== '02' || state.subTabs.diet !== 'prep') toast(items.length > 1 ? `${items.length} itens na lista` : 'Na lista de compras', 'emerald');
    };
    document.getElementById('fs-save').onclick = save;
    document.getElementById('fs-txt').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  },
  'shop-man-toggle': (el, render) => {
    const item = state.diet.shoppingManual.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    playSfx(item.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'shop-man-del': (el, render) => {
    const idx = state.diet.shoppingManual.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.diet.shoppingManual.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.text}" removido`, () => {
      state.diet.shoppingManual.splice(Math.min(idx, state.diet.shoppingManual.length), 0, removed);
      saveState();
      render();
    });
  },
  'meal-toggle': (el, render) => {
    const meal = state.diet.meals.find(x => x.id === el.dataset.id);
    if (!meal) return;
    meal.done = !meal.done;
    meal.doneAt = meal.done ? nowHHMM() : null;
    reflectSyncToTasks('meal', meal.id, meal.done);
    haptic(meal.done ? 'success' : 'light');
    playSfx(meal.done ? 'check' : 'uncheck');
    if (meal.done && state.diet.meals.every(m => m.done)) playSfx('complete');
    saveState();
    render();
  },
  'diet-toggle-edit': (_, render) => {
    state.ui.dietEditMode = !state.ui.dietEditMode;
    playSfx(state.ui.dietEditMode ? 'toggle_on' : 'toggle_off');
    haptic('light');
    render();
  },
  'diet-link-add': (_, render) => openDietLinkModal(null, render),
  'diet-link-edit': (el, render) => {
    const it = (state.diet?.contentLinks || []).find(x => x.id === el.dataset.id);
    if (it) openDietLinkModal(it, render);
  },
  'diet-link-del': (el, render) => {
    const list = state.diet?.contentLinks || [];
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
  'meal-add': (_, render) => openMealModal(null, render),
  'meal-edit': (el, render) => openMealModal(state.diet.meals.find(x => x.id === el.dataset.id), render),
  'meal-del': (el, render) => {
    const idx = state.diet.meals.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.diet.meals.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removida`, () => {
      state.diet.meals.splice(Math.min(idx, state.diet.meals.length), 0, removed);
      saveState();
      render();
    });
  }
};

export function handleDietaClick(act, el, render) {
  if (handleDietPlannerClick(act, el, render)) return true;
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDietaChange(act, el, render) {
  return handleDietPlannerChange(act, el, render);
}

export function handleDietaInput(act, el, render) {
  return handleDietPlannerInput(act, el, render);
}
