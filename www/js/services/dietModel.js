/**
 * Modelo da Dieta (funções puras sobre o estado): pratos, nutrição, etiquetas, plano semanal
 * com porções e refeições livres, e lista de compras derivada do plano.
 *
 * Pratos vêm de dois lugares: o catálogo (dishCatalog.js) e os pratos do usuário
 * (state.diet.combos — nome mantido por compatibilidade com backups antigos).
 *
 * Plano: state.diet.plan[dia] = { free: bool, slots: { [slotKey]: { dishId, portion } | { free: true } } }
 */
import { FOODS, BENEFITS, RAW_BUY, foodNutrition, guessFoodId, convertLegacyAmount, formatAmount, foodGrams } from './foodDb.js';
import { DISH_CATALOG, DISH_CATEGORIES } from './dishCatalog.js';

export const WEEK_DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const PORTION_PROFILES = [
  { value: 0.75, label: 'Pequena', desc: 'Come pouco' },
  { value: 1, label: 'Normal', desc: 'Porção padrão' },
  { value: 1.25, label: 'Grande', desc: 'Come bem' },
  { value: 1.5, label: 'Extra', desc: 'Treino pesado' }
];

const CATALOG_BY_ID = new Map(DISH_CATALOG.map((d) => [d.id, d]));
const LEGACY_CATEGORY = { cafe: 'cafe', principal: 'prato', lanche: 'lanche' };

export const EMPTY_NUTRITION = Object.freeze({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 });

function addNut(a, b, k = 1) {
  return { kcal: a.kcal + b.kcal * k, proteinG: a.proteinG + b.proteinG * k, carbsG: a.carbsG + b.carbsG * k, fatG: a.fatG + b.fatG * k, fiberG: a.fiberG + b.fiberG * k };
}

export function roundNutrition(n) {
  return { kcal: Math.round(n.kcal), proteinG: Math.round(n.proteinG), carbsG: Math.round(n.carbsG), fatG: Math.round(n.fatG), fiberG: Math.round(n.fiberG * 10) / 10 };
}

/* -------------------- Pratos -------------------- */

/** Ingrediente normalizado: { foodId, amount, name, label } (foodId '' se não reconhecido). */
export function resolveIngredient(ing) {
  if (!ing) return null;
  if (ing.foodId && FOODS[ing.foodId] && ing.amount != null) {
    const food = FOODS[ing.foodId];
    return { foodId: ing.foodId, amount: Number(ing.amount) || 0, name: food.n, label: formatAmount(food, ing.amount) };
  }
  const name = String(ing.name || '').trim();
  const foodId = ing.foodId && FOODS[ing.foodId] ? ing.foodId : guessFoodId(name);
  const food = FOODS[foodId];
  const amount = food ? convertLegacyAmount(food, ing.qty, ing.unit) : 0;
  return { foodId: food ? foodId : '', amount, name: name || food?.n || '', label: `${ing.qty ?? ''} ${ing.unit || ''}`.trim() };
}

/** Prato do usuário normalizado para o mesmo formato do catálogo. */
export function normalizeUserDish(c) {
  return {
    ...c,
    category: DISH_CATEGORIES.some((cat) => cat.id === c.category) ? c.category : (LEGACY_CATEGORY[c.category] || 'prato'),
    servings: Math.max(1, Number(c.servings) || 1),
    timeMin: Number(c.timeMin) || 0,
    ingredients: Array.isArray(c.ingredients) ? c.ingredients : [],
    steps: Array.isArray(c.steps) ? c.steps : (c.prepNote ? [c.prepNote] : []),
    sourceUrl: c.sourceUrl || '',
    photoUrl: c.photoUrl || '',
    source: 'mine'
  };
}

export function userDishes(state) {
  return (state?.diet?.combos || []).map(normalizeUserDish);
}

export function findDish(state, id) {
  if (!id) return null;
  const mine = (state?.diet?.combos || []).find((c) => c.id === id);
  if (mine) return normalizeUserDish(mine);
  return CATALOG_BY_ID.get(id) || null;
}

/** Nutrição de UMA porção do prato, multiplicada por `portion`. */
export function dishNutrition(dish, portion = 1) {
  if (!dish) return { ...EMPTY_NUTRITION };
  let total = { ...EMPTY_NUTRITION };
  let matched = false;
  for (const ing of dish.ingredients || []) {
    const r = resolveIngredient(ing);
    if (!r?.foodId || !r.amount) continue;
    matched = true;
    total = addNut(total, foodNutrition(r.foodId, r.amount));
  }
  const servings = Math.max(1, Number(dish.servings) || 1);
  let per = addNut({ ...EMPTY_NUTRITION }, total, 1 / servings);
  // Prato manual sem ingredientes reconhecidos: usa os valores digitados pelo usuário.
  if (!matched && Number(dish.kcal) > 0) {
    const kcal = Number(dish.kcal);
    const p = Number(dish.proteinG) || 0;
    per = { kcal, proteinG: p, carbsG: Number(dish.carbsG) || Math.max(0, (kcal - p * 4) * 0.55 / 4), fatG: Number(dish.fatG) || Math.max(0, (kcal - p * 4) * 0.45 / 9), fiberG: 0 };
  }
  return roundNutrition(addNut({ ...EMPTY_NUTRITION }, per, Number(portion) || 1));
}

/** Restrições alimentares inferidas dos ingredientes. */
export function dishFlags(dish) {
  const flags = new Set();
  let known = 0;
  for (const ing of dish?.ingredients || []) {
    const r = resolveIngredient(ing);
    const food = FOODS[r?.foodId];
    if (!food) continue;
    known++;
    food.flags.forEach((f) => flags.add(f));
  }
  const all = known > 0 && known === (dish?.ingredients || []).length;
  return {
    vegetarian: all && !flags.has('m'),
    vegan: all && !flags.has('m') && !flags.has('a'),
    glutenFree: all && !flags.has('g'),
    lactoseFree: all && !flags.has('l'),
    alcohol: flags.has('k')
  };
}

export const DIET_TAGS = [
  { id: 'proteico', label: 'Proteico' },
  { id: 'fibras', label: 'Rico em fibras' },
  { id: 'leve', label: 'Leve' },
  { id: 'lowcarb', label: 'Low carb' },
  { id: 'vegetariano', label: 'Vegetariano' },
  { id: 'vegano', label: 'Vegano' },
  { id: 'semgluten', label: 'Sem glúten' },
  { id: 'semlactose', label: 'Sem lactose' },
  { id: 'alcool', label: 'Contém álcool' }
];

/** Etiquetas de dieta (ids de DIET_TAGS), calculadas por porção. */
export function dishTags(dish) {
  const n = dishNutrition(dish, 1);
  const f = dishFlags(dish);
  const tags = [];
  const proteinShare = n.kcal > 0 ? (n.proteinG * 4) / n.kcal : 0;
  if (n.proteinG >= 20 || (n.proteinG >= 10 && proteinShare >= 0.3)) tags.push('proteico');
  if (n.fiberG >= 6) tags.push('fibras');
  // "Leve": poucas calorias, sem ser doce, álcool ou majoritariamente gordura.
  const fatShare = n.kcal > 0 ? (n.fatG * 9) / n.kcal : 0;
  if (n.kcal > 0 && n.kcal <= 350 && !f.alcohol && dish.category !== 'doce' && fatShare <= 0.5) tags.push('leve');
  if (n.kcal >= 80 && n.carbsG <= 15) tags.push('lowcarb');
  if (f.vegan) tags.push('vegano');
  else if (f.vegetarian) tags.push('vegetariano');
  if (f.glutenFree) tags.push('semgluten');
  if (f.lactoseFree) tags.push('semlactose');
  if (f.alcohol) tags.push('alcool');
  return tags;
}

/** Até `max` benefícios, priorizando os ingredientes que mais pesam no prato. */
export function dishBenefits(dish, max = 4) {
  const score = new Map();
  for (const ing of dish?.ingredients || []) {
    const r = resolveIngredient(ing);
    const food = FOODS[r?.foodId];
    if (!food || !food.benefits.length) continue;
    const grams = foodGrams(food, r.amount) / Math.max(1, Number(dish.servings) || 1);
    if (grams < 15) continue; // pitadas e temperos não contam
    food.benefits.forEach((b) => score.set(b, (score.get(b) || 0) + grams));
  }
  if (dishFlags(dish).alcohol) score.delete('hydration');
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([key]) => ({ key, text: BENEFITS[key] }));
}

/** Formato usado pelo Modo Cozinha (kitchen.js). */
export function dishAsRecipe(dish) {
  return {
    ...dish,
    ingredients: (dish.ingredients || []).map((ing) => {
      const r = resolveIngredient(ing);
      const food = FOODS[r.foodId];
      return food ? { name: food.n, qty: Math.round(r.amount * 10) / 10, unit: food.u } : { name: r.name, qty: ing.qty ?? '', unit: ing.unit || '' };
    }),
    steps: dish.steps?.length ? dish.steps : ['Separe os ingredientes e prepare.'],
    timers: dish.timers || []
  };
}

/* -------------------- Plano semanal -------------------- */

export function portionScale(state) {
  const v = Number(state?.diet?.portionScale);
  return v > 0 ? v : 1;
}

export function emptyDay() {
  return { free: false, slots: {} };
}

/** Converte o weekPlan antigo ({ Seg: { cafe: 'id', ... } }) para o plano novo. */
export function migrateWeekPlan(weekPlan) {
  const plan = {};
  WEEK_DAYS.forEach((day) => {
    const old = weekPlan?.[day] || {};
    const slots = {};
    Object.entries(old).forEach(([slot, id]) => { if (id) slots[slot] = { dishId: id, portion: 1 }; });
    plan[day] = { free: false, slots };
  });
  return plan;
}

export function getDay(state, day) {
  const d = state?.diet?.plan?.[day];
  return d && typeof d === 'object' ? { free: !!d.free, slots: d.slots || {} } : emptyDay();
}

/**
 * Refeições de um dia, na ordem das refeições configuradas (state.diet.meals):
 * [{ meal, entry, dish, portion, free, nutrition }]
 */
export function dayMeals(state, day) {
  const d = getDay(state, day);
  const scale = portionScale(state);
  return (state?.diet?.meals || []).map((meal) => {
    const entry = d.slots[meal.slotKey] || null;
    const free = d.free || !!entry?.free;
    const dish = free ? null : findDish(state, entry?.dishId);
    const portion = (Number(entry?.portion) || 1) * scale;
    return { meal, entry, dish, portion, free, nutrition: dish ? dishNutrition(dish, portion) : { ...EMPTY_NUTRITION } };
  });
}

export function dayNutrition(state, day) {
  return roundNutrition(dayMeals(state, day).reduce((acc, m) => addNut(acc, m.nutrition), { ...EMPTY_NUTRITION }));
}

/** Quantas refeições do dia têm prato definido ou são livres. */
export function dayFilled(state, day) {
  const list = dayMeals(state, day);
  return { filled: list.filter((m) => m.dish || m.free).length, total: list.length };
}

const numOf = (v) => Number(String(v ?? '').trim().replace(',', '.'));
/** Soma de um ingrediente escrito à mão: { unidade: total } vira "3 un + 200 g"; sem número, o texto original. */
function looseLabel(units, texts) {
  const parts = [...units].map(([unit, n]) => {
    const whole = /^(g|gr|ml)$/i.test(unit);
    const qty = whole ? Math.ceil(n - 1e-6) : Math.ceil(n * 2 - 1e-6) / 2; // meia unidade é o menor que se compra
    return `${String(qty).replace('.', ',')} ${unit}`.trim();
  });
  return (parts.length ? parts : [...texts]).join(' + ');
}

/**
 * Lista de compras dos dias dados, para `people` pessoas: agrega por alimento.
 * Retorna [{ aisle, items: [{ foodId, name, amount, label }] }] ordenado por seção.
 */
export function shoppingFromPlan(state, days = WEEK_DAYS, people = 1) {
  const totals = new Map();
  const loose = new Map();
  days.forEach((day) => {
    dayMeals(state, day).forEach(({ dish, portion }) => {
      if (!dish) return;
      const k = (portion / Math.max(1, Number(dish.servings) || 1)) * Math.max(1, Number(people) || 1);
      (dish.ingredients || []).forEach((ing) => {
        const r = resolveIngredient(ing);
        if (r.foodId) totals.set(r.foodId, (totals.get(r.foodId) || 0) + r.amount * k);
        else if (r.name) {
          const key = r.name.toLowerCase();
          if (!loose.has(key)) loose.set(key, { name: r.name, units: new Map(), texts: new Set() });
          const box = loose.get(key);
          const unit = String(ing.unit || '').trim();
          const qty = numOf(ing.qty);
          if (qty > 0) box.units.set(unit, (box.units.get(unit) || 0) + qty * k);
          else if (r.label) box.texts.add(r.label);
        }
      });
    });
  });
  const byAisle = new Map();
  totals.forEach((amount, foodId) => {
    const food = FOODS[foodId];
    const [ratio, name, unit] = RAW_BUY[foodId] || [1, food.n];
    const u = unit || food.u;
    // Só o que se compra inteiro: ninguém leva meio limão.
    const rounded = u === 'un' ? Math.ceil(amount - 1e-6) : Math.ceil((amount * ratio) / 10 - 1e-6) * 10;
    const list = byAisle.get(food.aisle) || [];
    list.push({ foodId, name, amount: rounded, label: formatAmount({ u }, rounded) });
    byAisle.set(food.aisle, list);
  });
  if (loose.size) byAisle.set('Outros', [...loose.values()].map(({ name, units, texts }) => ({ foodId: '', name, amount: 0, label: looseLabel(units, texts) })));
  return [...byAisle.entries()]
    .map(([aisle, items]) => ({ aisle, items: items.sort((a, b) => a.name.localeCompare(b.name, 'pt')) }))
    .sort((a, b) => aisleRank(a.aisle) - aisleRank(b.aisle) || a.aisle.localeCompare(b.aisle, 'pt'));
}

/** Ordem de quem anda no mercado: secos primeiro, gelados e congelados por último. */
const AISLES = ['Mercearia', 'Suplementos', 'Bebidas', 'Padaria', 'Hortifrúti', 'Outros', 'Frios', 'Laticínios', 'Açougue', 'Peixaria', 'Congelados'];
const aisleRank = (a) => (AISLES.indexOf(a) + 1) || AISLES.indexOf('Outros') + 1;

/** Item riscado vale por 6 dias: na compra da semana seguinte a lista volta limpa sozinha. */
export const BOUGHT_DAYS = 6;
export const isBought = (mark, oldest) => typeof mark === 'string' && mark > oldest;

/**
 * Até `max` pratos para trocar em um toque: mesma categoria, calorias parecidas e fora do dia.
 * Os seus pratos vêm primeiro; `turn` gira as opções para não serem sempre as mesmas.
 */
export function swapIdeas(state, day, slotKey, { max = 4, turn = 0 } = {}) {
  const today = dayMeals(state, day);
  const cur = today.find((m) => m.meal.slotKey === slotKey)?.dish;
  if (!cur) return [];
  const used = new Set(today.map((m) => m.dish?.id));
  const kcal = dishNutrition(cur).kcal;
  const near = [...userDishes(state), ...DISH_CATALOG]
    .filter((d) => d.category === cur.category && !used.has(d.id) && !dishFlags(d).alcohol)
    .map((d) => ({ d, mine: d.source === 'mine' ? 0 : 1, gap: Math.abs(dishNutrition(d).kcal - kcal) }))
    .sort((a, b) => a.mine - b.mine || a.gap - b.gap)
    .slice(0, max * 2)
    .map((x) => x.d);
  const from = near.length > max ? (turn * max) % near.length : 0;
  return [...near.slice(from), ...near.slice(0, from)].slice(0, max);
}

/** Texto para busca: sem acento e sem maiúscula ("pao" acha "Pão"). */
export const plain = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Busca e filtro do catálogo + pratos do usuário. */
export function searchDishes(state, { category = '', query = '', tag = '', source = 'all' } = {}) {
  const q = plain(query).trim();
  const pool = [
    ...(source === 'catalog' ? [] : userDishes(state)),
    ...(source === 'mine' ? [] : DISH_CATALOG)
  ];
  return pool.filter((d) => {
    if (category && d.category !== category) return false;
    if (tag && !dishTags(d).includes(tag)) return false;
    if (!q) return true;
    const hay = plain(`${d.name} ${(d.ingredients || []).map((i) => resolveIngredient(i)?.name || '').join(' ')}`);
    return hay.includes(q);
  });
}
