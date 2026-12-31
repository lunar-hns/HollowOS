/**
 * Fotos reais leves (TheMealDB / TheCocktailDB, sufixo /preview) para o catálogo de pratos.
 * Carregadas de forma progressiva por cima da ilustração SVG offline em dishArt.js.
 * Sem DOM nem state.
 */

const M = (id) => `https://www.themealdb.com/images/media/meals/${id}.jpg/preview`;
const D = (id) => `https://www.thecocktaildb.com/images/media/drink/${id}.jpg/preview`;

const PHOTO_RULES = [
  // Drinks & sucos
  [/caipirinha/, D('jgvn7p1582484435')],
  [/mojito/, D('metwgh1606770327')],
  [/limonada|agua saborizada/, D('b3n0ge1503565473')],
  [/sangria/, D('xrvxpp1441249280')],
  [/milkshake|chocolate quente/, D('861tzm1504784164')],
  [/caf[eé]/, D('ytprxy1454513855')],
  [/ch[aá]/, D('xrsrpr1441247464')],
  [/morango|frutas vermelhas/, D('9h1vvt1487603404')],
  [/laranja|dourado|manga/, D('ytsxxw1441167732')],
  [/vitamina|smoothie|suco/, D('xwqvur1468876473')],

  // Café da manhã
  [/panqueca|crepe|crepioca/, M('rwuyqx1511383174')],
  [/omelete|tapioca/, M('hqaejl1695738653')],
  [/mingau|overnight|aveia/, M('sng9bm1765320170')],
  [/ovo/, M('1529446137')],

  // Pratos japoneses / Azuma
  [/yakiudon|udon/, M('wrustq1511475474')],
  [/ramen/, M('ip5xtp1769779958')],
  [/sushi|sashimi|kaisendon|poke/, M('g046bb1663960946')],
  [/tofu|missoshiru/, M('1525874812')],

  // Brasileiros & sopas
  [/feijoada|feij[aã]o/, M('xrxz7h1782592711')],
  [/moqueca|bob[oó]|vatap[aá]/, M('e2kcut1782591669')],
  [/cogumelo/, M('0r7y5n1782681336')],
  [/caldo|sopa|creme de|canja|sukiyaki|nabe/, M('x2fw9e1560460636')],

  // Proteínas
  [/salm[aã]o/, M('ikizdm1763760862')],
  [/camar[aã]o|frutos do mar/, M('1529445434')],
  [/atum/, M('yypwwq1511304979')],
  [/peixe|til[aá]pia/, M('ysxwuq1487323065')],
  [/frango xadrez/, M('1525872624')],
  [/curry/, M('sstssx1487349585')],
  [/frango|strogonoff|coxa/, M('wyxwsp1486979827')],
  [/carne|patinho|bife|ac[eé]m|alcatra|vaca/, M('pbzcrx1763765096')],

  // Massas, burgers, lanches & pizzas
  [/carbonara/, M('llcbn01574260722')],
  [/lasanha/, M('wtsvxx1511296896')],
  [/risoto/, M('xxrxux1503070723')],
  [/espaguete|macarr[aã]o|talharim|penne/, M('5fu4ew1760524857')],
  [/hamb[uú]rg|burger|x-/, M('lgmnff1763789847')],
  [/wrap|burrito/, M('prrirc1763781360')],
  [/taco/, M('dk70uv1784670127')],
  [/pizza/, M('lrfdwz1764438393')],
  [/sandu[ií]che|misto quente|bauru/, M('djdg8l1784578885')],

  // Fit, vegetariano & saladas
  [/abacate/, M('1549542994')],
  [/lentilha/, M('vpxyqt1511464175')],
  [/gr[aã]o-de-bico/, M('tvtxpq1511464705')],
  [/salada|caprese|bowl/, M('7ytdtz1784833420')],

  // Doces
  [/brigadeiro/, M('dg7tad1782588053')],
  [/mousse/, M('v5jrnn1764362830')],
  [/pudim|canjica|curau|arroz doce/, M('rsqwus1511640214')],
  [/chocolate|bolo|torta/, M('tqtywx1468317395')]
];

const CATEGORY_FALLBACK = {
  cafe: M('rwuyqx1511383174'),
  prato: M('wyxwsp1486979827'),
  fit: M('7ytdtz1784833420'),
  massa: M('5fu4ew1760524857'),
  burger: M('lgmnff1763789847'),
  lanche: M('djdg8l1784578885'),
  sopa: M('x2fw9e1560460636'),
  petisco: M('dk70uv1784670127'),
  doce: M('tqtywx1468317395'),
  drink: D('xwqvur1468876473')
};

/** Resolve uma URL HTTPS verificada de foto real para qualquer prato do catálogo. */
export function resolveCatalogDishPhoto(dish) {
  if (!dish) return '';
  const name = String(dish.name || '').toLowerCase();
  for (const [re, url] of PHOTO_RULES) {
    if (re.test(name)) return url;
  }
  return CATEGORY_FALLBACK[dish.category] || CATEGORY_FALLBACK.prato;
}
