import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const M = await import(appModule('js/services/dietModel.js'));
const { DISH_CATALOG, DISH_CATEGORIES } = await import(appModule('js/services/dishCatalog.js'));
const { FOODS, convertLegacyAmount } = await import(appModule('js/services/foodDb.js'));

test('catálogo: todo ingrediente existe, toda categoria é válida, ids únicos', () => {
  const cats = new Set(DISH_CATEGORIES.map((c) => c.id));
  const ids = new Set();
  for (const d of DISH_CATALOG) {
    assert.ok(!ids.has(d.id), `id repetido ${d.id}`); ids.add(d.id);
    assert.ok(cats.has(d.category), `${d.id}: categoria ${d.category}`);
    assert.ok(d.steps.length > 0, `${d.id}: sem modo de preparo`);
    for (const i of d.ingredients) assert.ok(FOODS[i.foodId], `${d.id}: alimento ${i.foodId} não existe`);
  }
  assert.ok(DISH_CATALOG.length >= 90, `só ${DISH_CATALOG.length} pratos`);
  for (const c of DISH_CATEGORIES) assert.ok(DISH_CATALOG.filter((d) => d.category === c.id).length >= 6, `poucos pratos em ${c.id}`);
});

test('catálogo: calorias por porção plausíveis', () => {
  for (const d of DISH_CATALOG) {
    const n = M.dishNutrition(d);
    const max = d.category === 'drink' ? 700 : 1300;
    assert.ok(n.kcal >= 0 && n.kcal <= max, `${d.name}: ${n.kcal} kcal`);
    if (d.id === 'r_agua_saborizada' || d.id === 'r_cha_gelado') continue;
    assert.ok(n.kcal >= 30, `${d.name}: só ${n.kcal} kcal`);
  }
});

test('base de alimentos: kcal coerentes com os macros (Atwater, fibra a 2 kcal/g)', () => {
  // Cacau: a USDA usa fatores específicos (muita fibra pouco aproveitada); o valor tabelado vale.
  const EXCEPTIONS = new Set(['cacau']);
  for (const f of Object.values(FOODS)) {
    if (f.flags.has('k') || EXCEPTIONS.has(f.id)) continue;
    const fromMacros = f.p * 4 + (f.c - f.fb) * 4 + f.fb * 2 + f.f * 9;
    const plain = f.p * 4 + f.c * 4 + f.f * 9;
    const dev = Math.min(Math.abs(fromMacros - f.k), Math.abs(plain - f.k));
    assert.ok(dev <= Math.max(12, f.k * 0.12), `${f.n}: ${f.k} kcal x ${Math.round(plain)} pelos macros`);
  }
});

test('ml não vira litro (bug antigo dos 225 g de proteína)', () => {
  assert.equal(convertLegacyAmount(FOODS.cafe, 200, 'ml'), 200);
  assert.equal(convertLegacyAmount(FOODS.leite, 1, 'l'), 1000);
  const legacy = { id: 'cb_cafe1', name: 'Ovos mexidos + Pão + Café', category: 'cafe', kcal: 380, proteinG: 22,
    ingredients: [{ name: 'Ovos', qty: 3, unit: 'un' }, { name: 'Pão integral', qty: 2, unit: 'fatias' }, { name: 'Café coado', qty: 200, unit: 'ml' }] };
  const n = M.dishNutrition(M.normalizeUserDish(legacy));
  assert.ok(n.proteinG >= 20 && n.proteinG <= 35, `proteína ${n.proteinG}`);
  assert.ok(n.kcal >= 300 && n.kcal <= 420, `kcal ${n.kcal}`);
});

test('etiquetas e benefícios saem dos ingredientes', () => {
  const byId = (id) => DISH_CATALOG.find((d) => d.id === id);
  assert.ok(M.dishTags(byId('f_marmita_frango')).includes('proteico'));
  assert.ok(M.dishTags(byId('p_curry_grao')).includes('vegano'));
  assert.ok(M.dishTags(byId('c_tapioca_ovo')).includes('semgluten'));
  assert.ok(!M.dishTags(byId('b_classico')).includes('vegetariano'));
  assert.ok(M.dishTags(byId('r_caipirinha')).includes('alcool'));
  assert.ok(!M.dishTags(byId('r_caipirinha')).includes('leve'));
  assert.ok(!M.dishTags(byId('d_brigadeiro')).includes('leve'), 'doce não é leve');
  assert.ok(M.dishBenefits(byId('p_salmao_abobora')).some((b) => b.key === 'omega3'));
  assert.ok(M.dishBenefits(byId('c_mingau')).some((b) => b.key === 'fiber'));
});

test('plano: porções, refeição livre, dia livre e escala pessoal', () => {
  const meals = [{ id: 'a', slotKey: 'cafe', name: 'Café' }, { id: 'b', slotKey: 'almoco', name: 'Almoço' }];
  const state = { diet: { combos: [], meals, portionScale: 1, plan: {
    Seg: { free: false, slots: { cafe: { dishId: 'c_mingau', portion: 1 }, almoco: { free: true } } },
    Ter: { free: true, slots: { cafe: { dishId: 'c_mingau', portion: 1 } } },
    Qua: { free: false, slots: { cafe: { dishId: 'c_mingau', portion: 2 } } }
  } } };
  const base = M.dishNutrition(M.findDish(state, 'c_mingau')).kcal;
  const seg = M.dayMeals(state, 'Seg');
  assert.equal(seg[0].dish.id, 'c_mingau');
  assert.equal(seg[1].free, true);
  assert.deepEqual(M.dayFilled(state, 'Seg'), { filled: 2, total: 2 });
  assert.equal(M.dayNutrition(state, 'Ter').kcal, 0, 'dia livre não soma');
  assert.ok(Math.abs(M.dayNutrition(state, 'Qua').kcal - base * 2) <= 1);
  state.diet.portionScale = 0.75;
  assert.ok(Math.abs(M.dayNutrition(state, 'Seg').kcal - base * 0.75) <= 1);
});

test('migração do weekPlan antigo e lista de compras por pessoas', () => {
  const plan = M.migrateWeekPlan({ Seg: { cafe: 'c_mingau', almoco: '' } });
  assert.deepEqual(plan.Seg, { free: false, slots: { cafe: { dishId: 'c_mingau', portion: 1 } } });
  assert.deepEqual(plan.Dom, { free: false, slots: {} });
  const state = { diet: { combos: [], portionScale: 1, meals: [{ id: 'a', slotKey: 'cafe' }], plan } };
  const one = M.shoppingFromPlan(state, ['Seg'], 1).flatMap((g) => g.items);
  const two = M.shoppingFromPlan(state, ['Seg'], 2).flatMap((g) => g.items);
  const aveia = (list) => list.find((i) => i.foodId === 'aveia').amount;
  assert.equal(aveia(one), 40);
  assert.equal(aveia(two), 80);
});

test('compras: ingrediente escrito à mão segue porções e pessoas e soma repetidos', () => {
  const dish = (id, servings, ingredients) => ({ id, name: id, category: 'prato', servings, ingredients });
  const state = { diet: {
    portionScale: 1, meals: [{ id: 'a', slotKey: 'almoco' }, { id: 'b', slotKey: 'jantar' }],
    combos: [
      dish('torta', 4, [{ name: 'Zimbro', qty: 2, unit: 'colher' }, { name: 'Louro', qty: '', unit: 'a gosto' }]),
      dish('caldo', 1, [{ name: 'zimbro', qty: '1,5', unit: 'colher' }, { name: 'Zimbro', qty: 30, unit: 'g' }])
    ],
    plan: { Seg: { slots: { almoco: { dishId: 'torta', portion: 1 }, jantar: { dishId: 'caldo', portion: 1 } } }, Ter: { slots: { almoco: { dishId: 'torta', portion: 2 } } } }
  } };
  const list = (days, people) => Object.fromEntries(M.shoppingFromPlan(state, days, people).flatMap((g) => g.items).map((i) => [i.name, i.label]));
  assert.deepEqual(list(['Seg'], 1), { Louro: 'a gosto', Zimbro: '2 colher + 30 g' });
  assert.deepEqual(list(['Seg', 'Ter'], 2), { Louro: 'a gosto', Zimbro: '6 colher + 60 g' });
});

test('compras: arroz e feijão entram crus, unidade inteira, quilo com vírgula e gelados no fim', () => {
  const plan = { Seg: { slots: { a: { dishId: 'x', portion: 1 } } } };
  const state = { diet: { portionScale: 1, meals: [{ id: 'a', slotKey: 'a' }], plan, combos: [{ id: 'x', name: 'x', category: 'prato', servings: 1,
    ingredients: [{ foodId: 'arroz', amount: 1000 }, { foodId: 'frango_peito', amount: 1960 }, { foodId: 'limao', amount: 0.5 }] }] } };
  const groups = M.shoppingFromPlan(state, ['Seg'], 1);
  assert.deepEqual(groups.flatMap((g) => g.items.map((i) => [i.name, i.label])), [['Arroz branco', '400 g'], ['Limão', '1 un'], ['Peito de frango', '1,96 kg']]);
});

test('compras: item riscado vale por 6 dias e marca antiga sem data não prende a lista', () => {
  assert.equal(M.isBought('2026-01-05', '2026-01-04'), true);
  assert.equal(M.isBought('2026-01-04', '2026-01-04'), false);
  assert.equal(M.isBought(true, '2026-01-04'), false);
});

test('troca rápida: mesma categoria, sem repetir prato do dia nem álcool; busca sem acento', () => {
  const plan = { Seg: { slots: { almoco: { dishId: 'p_moqueca', portion: 1 }, jantar: { dishId: 'p_strogonoff', portion: 1 } } } };
  const state = { diet: { combos: [], meals: [{ id: 'a', slotKey: 'almoco' }, { id: 'b', slotKey: 'jantar' }], plan } };
  for (const turn of [0, 1, 17]) {
    const list = M.swapIdeas(state, 'Seg', 'almoco', { turn });
    assert.equal(list.length, 4);
    assert.ok(list.every((d) => d.category === 'prato' && !['p_moqueca', 'p_strogonoff'].includes(d.id)));
  }
  assert.deepEqual(M.swapIdeas(state, 'Ter', 'almoco'), []);
  assert.ok(M.searchDishes(state, { query: 'pao frances' }).some((d) => /Pão francês/.test(d.name)));
});
