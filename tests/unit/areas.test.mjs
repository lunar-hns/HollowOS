import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { state } = await import(appModule('js/state.js'));
const { AREAS, areaOf, areaStats } = await import(appModule('js/services/areas.js'));
const { dayItems } = await import(appModule('js/services/dayPlan.js'));
const { VIDA_TABS } = await import(appModule('js/modules/vidaShell.js'));
const { dishArt, dishThumb, hasArt } = await import(appModule('js/services/dishArt.js'));
const { resolveCatalogDishPhoto } = await import(appModule('js/services/dishPhotos.js'));
const { DISH_CATALOG } = await import(appModule('js/services/dishCatalog.js'));
const { userDishes } = await import(appModule('js/services/dietModel.js'));

test('toda seção da Vida e toda aba têm atalho na tela inicial, uma vez só', () => {
  const links = AREAS.flatMap((a) => a.links.map((l) => l.id));
  assert.deepEqual([...VIDA_TABS.map((t) => t.id), ...['02', '03', '04', '05', '06', '08'].map((t) => `tab${t}`)].filter((id) => !links.includes(id)), []);
  assert.equal(new Set(links).size, links.length);
});

test('todo item do dia cai em uma área e as contagens batem com o total', () => {
  const items = dayItems();
  const ids = new Set(AREAS.map((a) => a.id));
  assert.ok(items.every((i) => ids.has(areaOf(i))));
  assert.equal(Object.values(areaStats(items)).reduce((n, s) => n + s.total, 0), items.length);
  assert.equal(areaOf({ mod: 'desconhecido' }), 'tarefas');
});

test('todo prato tem figura própria e toda chave tem desenho', () => {
  const all = [...DISH_CATALOG, ...userDishes(state)];
  assert.deepEqual(all.filter((d) => dishArt(d)[0] === 'plate').map((d) => d.name), []);
  assert.deepEqual(all.flatMap((d) => dishArt(d)).filter((a) => !hasArt(a)), []);
  assert.ok(all.every((d) => /<svg/.test(dishThumb(d, 54)) && !/NaN|undefined/.test(dishThumb(d, 54))));
  assert.ok(all.every((d) => dishArt(d).length <= 3));
  assert.deepEqual(dishArt(null), ['plate']);
  assert.ok(DISH_CATALOG.every((d) => { const u = resolveCatalogDishPhoto(d); return u === '' || /^https:\/\//.test(u); }), 'foto real do catálogo é HTTPS ou vazio (SVG limpo)');
  assert.ok(dishThumb(DISH_CATALOG[0], 84, { variant: 'card' }).includes('dish-thumb is-card'));
});
