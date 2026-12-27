/**
 * Figura do prato: até 3 alimentos principais num prato, ou a foto que a pessoa tirou.
 * Imagens em assets/food (Microsoft Fluent Emoji 3D, licença MIT).
 */
import { state } from '../state.js';
import { safeImageUrl } from '../utils.js';
import { resolveIngredient } from './dietModel.js';

const FOOD_ART = {
  poultry: 'frango_peito frango_coxa', meat: 'patinho alcatra blend', bone: 'acem', bacon: 'bacon calabresa presunto peito_peru',
  fish: 'tilapia salmao atum sardinha', shrimp: 'camarao', egg: 'ovo clara', milk: 'leite leite_desnatado bebida_aveia leite_condensado creme_leite',
  bowl: 'iogurte iogurte_grego aveia granola cottage acai chia', cheese: 'queijo_minas mussarela parmesao requeijao ricota tofu', butter: 'manteiga',
  icecream: 'sorvete', shake: 'whey', beans: 'feijao feijao_preto grao_bico lentilha', pea: 'ervilha vagem', rice: 'arroz arroz_integral quinoa',
  pasta: 'macarrao macarrao_integral', baguette: 'pao_frances', bread: 'pao_integral', burger: 'pao_hamburguer', flatbread: 'tapioca tortilha',
  corn: 'milho cuscuz', popcorn: 'pipoca', potato: 'batata mandioca', sweetpotato: 'batata_doce', leaf: 'alface rucula espinafre couve repolho',
  tomato: 'tomate molho_tomate', onion: 'cebola', garlic: 'alho', carrot: 'cenoura abobora beterraba', broccoli: 'brocolis',
  cucumber: 'pepino abobrinha', pepper: 'pimentao', mushroom: 'cogumelo', olive: 'azeitona', herb: 'ervas', ginger: 'gengibre',
  banana: 'banana', apple: 'maca', strawberry: 'morango', berries: 'frutas_vermelhas', melon: 'mamao', mango: 'manga', pineapple: 'abacaxi',
  watermelon: 'melancia', grapes: 'uva', orange: 'laranja suco_laranja', lemon: 'limao', avocado: 'abacate', coconut: 'leite_coco',
  peanuts: 'pasta_amendoim', chestnut: 'castanhas', honey: 'mel', chocolate: 'chocolate_amargo chocolate_leite cacau', coffee: 'cafe', tea: 'cha',
  tumbler: 'cachaca', wine: 'vinho'
};
const ART_OF = Object.fromEntries(Object.entries(FOOD_ART).flatMap(([art, ids]) => ids.split(' ').map((id) => [id, art])));

/** Pratos que têm cara própria: o nome manda mais que os ingredientes. `solo` dispensa acompanhamento. */
const BY_NAME = [
  [/pizza/, 'pizza', 1], [/hamb[uú]rg|burger|x-salada/, 'burger', 1], [/taco/, 'taco', 1], [/wrap|burrito/, 'wrap'],
  [/sandu[ií]che|misto quente|bruschetta/, 'sandwich'], [/panqueca/, 'pancakes'], [/bolo/, 'cake'], [/pudim|mousse|brigadeiro/, 'custard'],
  [/a[cç]a[ií]/, 'grapes'], [/caf[eé] gelado/, 'coffee', 1], [/ch[aá] gelado/, 'tea'], [/vitamina|smoothie|milkshake/, 'shake'],
  [/mojito|caipirinha/, 'tropical'], [/limonada|[aá]gua saborizada/, 'tumbler'], [/sangria/, 'wine'], [/suco/, 'juice'],
  [/sopa|caldo|canja|creme de (ab|er|ma)/, 'soup'], [/strogonoff|curry/, 'curry', 1], [/moqueca|carne de panela|tropeiro/, 'stew'],
  [/salada de frutas/, ''], [/salada|poke/, 'salad'], [/espaguete ao|macarr|penne|carbonara|talharim|lasanha/, 'pasta'],
  [/sorvete/, 'icecream'], [/omelete|ovos/, 'egg'], [/pipoca/, 'popcorn', 1], [/iogurte|mingau|overnight/, 'bowl']
];
/** Temperos e gorduras não contam a história do prato. */
const DULL = new Set(['garlic', 'onion', 'herb', 'butter', 'olive', 'ginger', 'lemon']);

const cache = new Map();
/** Nomes das figuras do prato, da mais importante para a menos (1 a 3). */
export function dishArt(dish) {
  if (!dish) return ['plate'];
  const key = `${dish.id}|${dish.name}|${(dish.ingredients || []).length}`;
  if (cache.has(key)) return cache.get(key);
  const name = String(dish.name || '').toLowerCase();
  const [, main = '', solo] = BY_NAME.find(([re]) => re.test(name)) || [];
  const arts = (dish.ingredients || []).map((ing) => ART_OF[resolveIngredient(ing)?.foodId]).filter(Boolean);
  const strong = arts.filter((a) => !DULL.has(a));
  const list = [...new Set([main, ...(solo ? [] : strong.length ? strong : arts)].filter(Boolean))].slice(0, 3);
  const out = list.length ? list : ['plate'];
  if (cache.size > 600) cache.clear();
  cache.set(key, out);
  return out;
}

export const dishPhoto = (id) => {
  const url = state.diet?.dishPhotos?.[id];
  return typeof url === 'string' ? safeImageUrl(url) : '';
};

/** Miniatura redonda do prato. `size` em px. */
export function dishThumb(dish, size = 56) {
  const photo = dish && dishPhoto(dish.id);
  if (photo) return `<span class="dish-thumb is-photo" style="--dt:${size}px" aria-hidden="true"><img src="${photo}" alt="" loading="lazy"></span>`;
  const list = dishArt(dish);
  return `<span class="dish-thumb n${list.length}" style="--dt:${size}px" aria-hidden="true">${list.map((a) => `<img src="./assets/food/${a}.webp" alt="" loading="lazy" decoding="async">`).join('')}</span>`;
}
