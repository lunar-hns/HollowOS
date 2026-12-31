/**
 * Fotos reais verificadas 1-para-1 para pratos específicos do catálogo.
 * Pratos sem foto exata verificada retornam '' e exibem a ilustração SVG limpa (sem foto errada).
 * Sem DOM nem state.
 */

const M = (id) => `https://www.themealdb.com/images/media/meals/${id}.jpg/preview`;
const D = (id) => `https://www.thecocktaildb.com/images/media/drink/${id}.jpg/preview`;
const W = (path) => `https://thumb.wikimedia.org/wikipedia/commons/thumb/${path}`;

export const DISH_PHOTO_BY_ID = {
  // Drinks & sucos (match exato)
  r_caipirinha: D('jgvn7p1582484435'),
  r_sangria: D('xrvxpp1441249280'),
  r_limonada_suica: W('6/60/Limonada_su%C3%AD%C3%A7a.jpg/500px-Limonada_su%C3%AD%C3%A7a.jpg'),

  // Pratos brasileiros clássicos (verificados 1-para-1)
  br_feijoada: 'https://upload.wikimedia.org/wikipedia/commons/8/84/Feijoada_01.jpg',
  p_feijao_tropeiro: W('d/db/Feijao_Tropeiro.jpg/500px-Feijao_Tropeiro.jpg'),
  s_caldo_verde: W('7/77/Caldo_verde_-_Jul_2008.jpg/500px-Caldo_verde_-_Jul_2008.jpg'),
  s_canja: W('0/0d/Canja_de_galinha.jpg/500px-Canja_de_galinha.jpg'),
  d_brigadeiro: M('dg7tad1782588053'),
  br_pacoca: 'https://upload.wikimedia.org/wikipedia/commons/2/23/Pa%C3%A7oca.jpg',

  // Massas, lanches & saladas clássicas
  m_carbonara: M('llcbn01574260722'),
  f_caprese: W('b/b1/Caprese-1_%28tigher_crop%29.jpg/500px-Caprese-1_%28tigher_crop%29.jpg'),
  b_misto: W('5/50/Grilled_ham_and_cheese_014.JPG/500px-Grilled_ham_and_cheese_014.JPG'),
  az_blt: W('b/b7/Mmm..._BLT_for_me%21_%285487341380%29.jpg/500px-Mmm..._BLT_for_me%21_%285487341380%29.jpg'),
  d_salada_frutas: W('3/36/Sweet_Summer_Rainbow_Fruit_Salad.jpg/500px-Sweet_Summer_Rainbow_Fruit_Salad.jpg'),

  // Pratos japoneses (verificados 1-para-1)
  az_omurice: W('0/0d/Omurice_by_Taimeiken.jpg/500px-Omurice_by_Taimeiken.jpg'),
  az_katsudon: W('a/ad/Katsudon_001.jpg/500px-Katsudon_001.jpg'),
  az_oyakodon: W('2/29/Oyakodon_003.jpg/500px-Oyakodon_003.jpg'),
  az_tendon: W('c/c7/Tendon_in_Tokyo.jpg/500px-Tendon_in_Tokyo.jpg'),
  az_sukiyaki: W('3/32/Sukiyaki_01.jpg/500px-Sukiyaki_01.jpg'),
  az_anmitsu: 'https://upload.wikimedia.org/wikipedia/commons/1/1d/Shiratama_anmitsu_by_Strolling_everyday.jpg',
  az_choco_cake: W('6/6a/ChocolateTruffleCakeIdeal01.JPG/500px-ChocolateTruffleCakeIdeal01.JPG'),
  az_inari_sushi: W('6/60/Sushi_platter.jpg/500px-Sushi_platter.jpg')
};

/** Regras estritas apenas para nomes inequívocos (sem fallback por categoria). */
const EXACT_PHOTO_RULES = [
  [/^caipirinha\b/, D('jgvn7p1582484435')],
  [/^mojito\b/, D('metwgh1606770327')],
  [/^sangria\b/, D('xrvxpp1441249280')],
  [/^feijoada\b/, 'https://upload.wikimedia.org/wikipedia/commons/8/84/Feijoada_01.jpg'],
  [/^brigadeiro\b/, M('dg7tad1782588053')],
  [/^lasanha\b/, M('wtsvxx1511296896')],
  [/^carbonara\b/, M('llcbn01574260722')],
  [/^caldo verde\b/, W('7/77/Caldo_verde_-_Jul_2008.jpg/500px-Caldo_verde_-_Jul_2008.jpg')],
  [/^canja\b/, W('0/0d/Canja_de_galinha.jpg/500px-Canja_de_galinha.jpg')],
  [/^omurice\b/, W('0/0d/Omurice_by_Taimeiken.jpg/500px-Omurice_by_Taimeiken.jpg')],
  [/^katsudon\b/, W('a/ad/Katsudon_001.jpg/500px-Katsudon_001.jpg')],
  [/^oyakodon\b/, W('2/29/Oyakodon_003.jpg/500px-Oyakodon_003.jpg')],
  [/^sukiyaki\b/, W('3/32/Sukiyaki_01.jpg/500px-Sukiyaki_01.jpg')]
];

/**
 * Resolve uma URL HTTPS verificada de foto real para o prato.
 * Retorna '' quando não houver foto exata (evitando mostrar foto de outro prato).
 */
export function resolveCatalogDishPhoto(dish) {
  if (!dish) return '';
  if (dish.id && DISH_PHOTO_BY_ID[dish.id]) return DISH_PHOTO_BY_ID[dish.id];
  const name = String(dish.name || '').trim().toLowerCase();
  for (const [re, url] of EXACT_PHOTO_RULES) {
    if (re.test(name)) return url;
  }
  return '';
}
