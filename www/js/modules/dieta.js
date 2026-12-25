import { logError } from '../services/logger.js';
import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  safeHref,
  todayISO,
  todayDayPT,
  fmtShortDate,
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
import { RECIPE_POOL } from '../services/recipePool.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import { renderBodyStreakWidget } from './dados.js';
import {
  renderDietHeader, renderDietToday, renderDietWeek, renderDietCatalog, setSlot,
  handleDietPlannerClick, handleDietPlannerInput, handleDietPlannerChange, CLICK_FALLBACK
} from './dietaPlanner.js';
import { findDish, dayMeals, dishNutrition, normalizeUserDish, shoppingFromPlan, WEEK_DAYS } from '../services/dietModel.js';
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
function formatQty(qty, unit) {
  const n = Math.round(qty * 10) / 10;
  const u = String(unit || '').trim().toLowerCase();
  if (u === 'g' && n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, '').replace('.', ',')} kg`;
  if (u === 'ml' && n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, '').replace('.', ',')} L`;
  return `${String(n).replace('.', ',')} ${unit || 'un'}`;
}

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
  return { daysList, plannedMealsCount, people, byAisle, batchItems: [] };
}

function getComboForTodaySlot(slotKey) {
  const entry = state.diet.plan?.[todayDayPT()]?.slots?.[slotKey];
  return entry?.dishId ? findDish(state, entry.dishId) : null;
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

/* ==================== SUB-ABA 5: COMPRAS (ESTILO APPLE REMINDERS) ==================== */
function renderPrepSubTab(subNav) {
  const range = state.ui.shopRange === '3days' ? '3days' : 'week';
  const calc = calcShoppingForRange(range);
  const aisleNames = Object.keys(calc.byAisle).filter(a => calc.byAisle[a].length > 0);

  return `
    <section class="panel page-diet-panel">
      ${renderDietHeader('prep', { pencil: false })}
      <div class="between mb-3" style="gap:8px">
        <span class="tiny muted">${calc.plannedMealsCount} refeições planejadas${calc.people > 1 ? ` · ${calc.people} pessoas` : ''}</span>
        <div class="row" style="gap:4px">
          <button type="button" class="btn btn-xs ${range === '3days' ? 'btn-cyan' : 'btn-ghost'}" data-action="shop-range" data-range="3days">3 dias</button>
          <button type="button" class="btn btn-xs ${range === 'week' ? 'btn-cyan' : 'btn-ghost'}" data-action="shop-range" data-range="week">Semana</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="shop-copy-whatsapp">Copiar</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="shop-reset-checks">Limpar</button>
        </div>
      </div>

      ${aisleNames.length ? `
        <div class="col" style="gap:14px">
          ${aisleNames.map(aisle => `
            <div>
              <div class="notes-group-head">
                <span class="primary">${esc(aisle)}</span>
                <span class="dim">${calc.byAisle[aisle].length}</span>
              </div>
              <div class="list-stack">
                ${calc.byAisle[aisle].map(item => {
                  const done = !!state.diet.shoppingAutoDone[item.key];
                  return `
                    <button type="button" class="shop-rem-row ${done ? 'is-done' : ''}" data-action="shop-auto-toggle" data-name="${esc(item.key)}" aria-pressed="${done}">
                      <span class="chk ${done ? 'on' : ''}" aria-hidden="true">${done ? '✓' : ''}</span>
                      <span class="list-row-title flex-1" style="text-align:left">${esc(item.name)}</span>
                      <span class="tiny mono primary">${esc(item.label || formatQty(item.qty, item.unit))}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      ` : `
        <div class="empty-state-box">
          <div class="empty-state-title">Lista vazia</div>
        </div>
      `}

      ${state.diet.shoppingManual.length ? `
        <div class="mt-4">
          <div class="notes-group-head">
            <span>Extras</span>
            <span class="dim">${state.diet.shoppingManual.length}</span>
          </div>
          <div class="list-stack">
            ${state.diet.shoppingManual.map(item => renderSwipeRow({
              id: item.id,
              cls: item.done ? 'is-done' : '',
              surfaceAttrs: `data-action="shop-man-toggle" data-id="${esc(item.id)}" role="button" tabindex="0"`,
              leadingHtml: `<span class="chk ${item.done ? 'on' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span>`,
              titleHtml: esc(item.text),
              rightSwipe: { label: item.done ? 'Desfazer' : 'Feito', ico: 'check', tone: 'accent', action: 'shop-man-toggle', attrs: { id: item.id } },
              leftActions: [{ label: 'Apagar', ico: 'trash', tone: 'danger', action: 'shop-man-del', attrs: { id: item.id } }]
            })).join('')}
          </div>
        </div>
      ` : ''}

      ${calc.batchItems.length ? `
        <details class="mt-4">
          <summary class="notes-group-head" style="cursor:pointer;list-style:none">
            <span>Adiantar na Cozinha (${calc.batchItems.length})</span>
            <span class="dim">Abrir ▼</span>
          </summary>
          <div class="list-stack mt-2">
            ${calc.batchItems.map(item => {
              const pKey = `prep__${item.key}`;
              const done = !!state.diet.shoppingAutoDone[pKey];
              return `
                <button type="button" class="shop-rem-row ${done ? 'is-done' : ''}" data-action="shop-auto-toggle" data-name="${esc(pKey)}" aria-pressed="${done}">
                  <span class="chk ${done ? 'on' : ''}" aria-hidden="true">${done ? '✓' : ''}</span>
                  <span class="list-row-title flex-1" style="text-align:left">${esc(item.name)}</span>
                  <span class="tiny mono primary">${esc(item.label || formatQty(item.qty, item.unit))}</span>
                </button>
              `;
            }).join('')}
          </div>
        </details>
      ` : ''}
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
        <div class="sec-title">Bioimpedância</div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="bio-add">+ Medição</button>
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

      <div class="list-stack">
        ${list.map(entry => {
          const eImc = calcImc(entry.weightKg, entry.heightCm);
          return renderSwipeRow({
            id: entry.id,
            titleHtml: `${fmtShortDate(entry.date)} · <span class="primary">${entry.weightKg} kg</span>${entry.bodyFatPct ? ` · ${entry.bodyFatPct}% gord` : ''}`,
            metaHtml: [
              entry.muscleKg ? `${entry.muscleKg} kg músc` : '',
              eImc ? `IMC ${eImc.val} (${eImc.cls})` : '',
              entry.bmr ? `TMB ${entry.bmr} kcal` : '',
              entry.note ? esc(entry.note) : ''
            ].filter(Boolean).join(' · '),
            leftActions: [{ label: 'Apagar', ico: 'trash', tone: 'danger', action: 'bio-del', attrs: { id: entry.id } }]
          });
        }).join('')}
      </div>
    </section>
  `;
}

export function renderDieta() {
  const sub = state.subTabs.diet || 'today';
  if (sub === 'cardapio' || sub === 'recipes') return renderDietCatalog();
  if (sub === 'plan' || sub === 'week') return renderDietWeek();
  if (sub === 'prep') return renderPrepSubTab('');
  if (sub === 'conteudos') return renderDietContentsSubTab();
  return renderDietToday({ loggedNutrition: loggedMealNutrition }) + renderBodyStreakWidget('diet');
}

/** Refeição livre com alimentos registrados hoje: soma o que foi registrado. */
function loggedMealNutrition(meal) {
  const foods = getMealTodayFoods(meal);
  return foods.length ? sumNutrition(foods.map(estimateFoodItemNutrition)) : null;
}

CLICK_FALLBACK.freeMeal = (meal, render) => openMealFoodBuilderModal(meal, render);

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

  WEEK_DAYS.forEach((day, idx) => {
    const at = (list, i) => (list.length ? list[i % list.length] : '');
    [['cafe', at(addedIds.cafe, idx)], ['almoco', at(addedIds.principal, idx)], ['lanche', at(addedIds.lanche, idx)], ['jantar', at(addedIds.principal, idx + 1)]]
      .forEach(([slot, id]) => { if (id) setSlot(day, slot, { dishId: id, portion: 1 }); });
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
          : ''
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

/* ==================== MONTADOR DE REFEIÇÃO POR ALIMENTO (COM IMPACTO AO VIVO NAS METAS) ==================== */
export function openMealFoodBuilderModal(meal, render = () => {}, { isQuick = false } = {}) {
  const today = todayISO();
  const todayDay = todayDayPT();
  const targets = state.diet.targets || { kcal: 2100, proteinG: 140, carbsG: 220, fatG: 65 };
  const plannedCombo = meal?.slotKey ? getComboForTodaySlot(meal.slotKey) : null;

  // Já consumido hoje em OUTRAS refeições concluídas (para mostrar o impacto exato desta refeição nas metas!)
  const otherDoneMeals = state.diet.meals.filter(m => m.done && (!meal || m.id !== meal.id));
  const baseNut = sumNutrition(otherDoneMeals.map(estimateMealNutrition));

  // Alimentos iniciais: se já montou hoje, usa; senão começa com os ingredientes do prato planejado (ou vazio se rápido)
  let draftFoods = [];
  if (meal && getMealTodayFoods(meal).length) {
    draftFoods = structuredClone(meal.todayFoods);
  } else if (!isQuick && plannedCombo?.ingredients?.length) {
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

  let builderTab = 'foods'; // 'foods' | 'dishes'
  let catFilter = 'Todos';
  let searchQ = '';
  let quickTargetMealId = meal?.id || '__new__';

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
          <span class="tiny mono bold primary">IMPACTO DESTA REFEIÇÃO NAS METAS</span>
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
      (!searchQ || f.name.toLowerCase().includes(searchQ.toLowerCase()))
    );

    const slotInfo = meal?.slotKey ? MEAL_SLOTS.find(s => s.key === meal.slotKey) : null;
    const matchingCombos = slotInfo ? state.diet.combos.filter(c => c.category === slotInfo.category) : state.diet.combos;
    const dishOptions = matchingCombos.length ? matchingCombos : state.diet.combos;

    body.innerHTML = `
      <div class="col" style="gap:10px">
        ${isQuick ? `
          <div class="field mb-0">
            <label class="label">Salvar em qual refeição?</label>
            <select class="select" id="mb-target-meal">
              <option value="__new__" ${quickTargetMealId === '__new__' ? 'selected' : ''}>+ Registro rápido (Lanche / Extra de hoje)</option>
              ${state.diet.meals.map(m => `<option value="${esc(m.id)}" ${quickTargetMealId === m.id ? 'selected' : ''}>${esc(m.name)} (${esc(m.time)})</option>`).join('')}
            </select>
          </div>
        ` : `
          <div class="seg-control">
            <button type="button" class="seg-option ${builderTab === 'foods' ? 'active' : ''}" data-mb-tab="foods">Montar Alimentos</button>
            <button type="button" class="seg-option ${builderTab === 'dishes' ? 'active' : ''}" data-mb-tab="dishes">Pratos Salvos</button>
          </div>
        `}

        ${builderTab === 'foods' ? `
          <div id="mb-impact-slot">${renderImpactHtml()}</div>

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
                    <button type="button" class="btn btn-icon danger" style="width:28px;height:28px;min-width:28px;min-height:28px" data-mb-rem="${idx}" aria-label="Remover">✕</button>
                  </div>
                </div>
              `;
            }).join('') : `<div class="tiny muted" style="padding:8px 10px;background:var(--surface-2);border-radius:var(--radius-sm)">Toque nos alimentos abaixo (ex: Ovo, Frango, Arroz) para ir somando.</div>`}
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
              }).join('') || `<p class="tiny dim">Nenhum alimento encontrado — use "+ Livre".</p>`}
            </div>
          </div>
        ` : `
          <div class="col" style="gap:6px">
            <div class="tiny mono dim">ESCOLHER PRATO PRONTO PARA ${todayDay}</div>
            <button type="button" class="shop-rem-row ${!plannedCombo ? 'is-selected' : ''}" data-pick-combo="">
              <span class="list-row-title flex-1" style="text-align:left">Livre / Sem prato fixo</span>
              ${!plannedCombo ? `<span class="tiny mono primary">Atual</span>` : ''}
            </button>
            ${dishOptions.map(c => {
              const nut = estimateComboNutrition(c);
              const active = plannedCombo?.id === c.id && !getMealTodayFoods(meal).length;
              return `
                <button type="button" class="shop-rem-row ${active ? 'is-selected' : ''}" data-pick-combo="${esc(c.id)}">
                  <div class="list-row-body" style="text-align:left">
                    <div class="list-row-title">${esc(c.name)}</div>
                    <div class="list-row-meta"><span class="primary">${nut.kcal} kcal</span><span class="meta-sep">·</span><span>${nut.proteinG}g P</span><span class="meta-sep">·</span><span>${nut.carbsG}g C</span></div>
                  </div>
                  ${active ? `<span class="tiny mono primary">✓</span>` : ''}
                </button>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    body.scrollTop = prevScroll;

    // Bind events inside modal
    body.querySelectorAll('[data-mb-tab]').forEach(btn => {
      btn.onclick = () => { builderTab = btn.dataset.mbTab; renderModalContent(); };
    });
    const targetSel = document.getElementById('mb-target-meal');
    if (targetSel) {
      targetSel.onchange = () => { quickTargetMealId = targetSel.value; };
    }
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
    body.querySelectorAll('[data-pick-combo]').forEach(btn => {
      btn.onclick = () => {
        if (meal) {
          meal.todayFoods = [];
          meal.todayFoodsDate = '';
          if (meal.slotKey) {
            state.diet.weekPlan[todayDay] = state.diet.weekPlan[todayDay] || { cafe: '', almoco: '', lanche: '', jantar: '' };
            state.diet.weekPlan[todayDay][meal.slotKey] = btn.dataset.pickCombo;
          }
          haptic('light');
          saveState();
        }
        closeModal();
        render();
      };
    });
  };

  const commitDraft = (markDone = false) => {
    if (isQuick && quickTargetMealId === '__new__') {
      if (!draftFoods.length) return toast('Adicione pelo menos um alimento.', 'amber');
      const newMeal = {
        id: uid('ml'),
        slotKey: '',
        name: draftFoods.length === 1 ? draftFoods[0].name : 'Lanche Rápido',
        time: nowHHMM(),
        customDesc: '',
        todayFoods: draftFoods,
        todayFoodsDate: today,
        done: markDone,
        doneAt: markDone ? nowHHMM() : null
      };
      state.diet.meals.push(newMeal);
    } else {
      const target = isQuick
        ? state.diet.meals.find(m => m.id === quickTargetMealId)
        : meal;
      if (!target) return;
      target.todayFoods = draftFoods;
      target.todayFoodsDate = draftFoods.length ? today : '';
      if (markDone) {
        target.done = true;
        target.doneAt = nowHHMM();
        reflectSyncToTasks('meal', target.id, true);
      }
    }
    haptic(markDone ? 'success' : 'light');
    playSfx(markDone ? 'check' : 'pop');
    saveState();
    closeModal();
    render();
    toast(markDone ? 'Refeição registrada e concluída!' : 'Alimentos salvos na refeição!', 'emerald');
  };

  openModal(
    isQuick ? 'Registrar Alimento Rápido' : `${meal.name} · Montar`,
    `<div id="mb-init"></div>`,
    `
      ${!isQuick && meal ? `<button type="button" class="btn btn-xs btn-ghost" id="mb-edit-meta">Editar</button>` : ''}
      <button type="button" class="btn btn-sm btn-ghost" id="mb-save-only">Salvar</button>
      <button type="button" class="btn btn-sm btn-primary" id="mb-save-done">Salvar & Concluir ✓</button>
    `,
    { noAutoFocus: true }
  );

  renderModalContent();

  document.getElementById('mb-save-only').onclick = () => commitDraft(false);
  document.getElementById('mb-save-done').onclick = () => commitDraft(true);
  const editMeta = document.getElementById('mb-edit-meta');
  if (editMeta && meal) {
    editMeta.onclick = () => openMealModal(meal, render);
  }
}

/* ==================== EVENTOS ==================== */
const CLICK_ACTIONS = {
  'diet-quick-food-open': (_, render) => openMealFoodBuilderModal(null, render, { isQuick: true }),
  'diet-sub': (el, render) => { state.subTabs.diet = el.dataset.sub; playSfx('click'); saveState(); render(); },
  'diet-open-generator': (_, render) => openDietGeneratorModal(render),
  'diet-open-ideas': (_, render) => openDietGeneratorModal(render),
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
        if (!state.diet.shoppingAutoDone[it.key]) lines.push(`- ${it.name}: ${it.label || formatQty(it.qty, it.unit)}`);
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
  'meal-swap-sheet': (el, render) => {
    const meal = state.diet.meals.find(x => x.id === el.dataset.id);
    if (!meal) return;
    openMealFoodBuilderModal(meal, render);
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
