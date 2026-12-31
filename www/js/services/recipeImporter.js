/**
 * Importador de receitas de sites especializados (schema.org JSON-LD Recipe + texto livre)
 * com conversão em tempo real para o formato do catálogo/nutrição da Dieta (foodDb.js).
 */
import { FOODS, guessFoodId, convertLegacyAmount } from './foodDb.js';
import { fetchExternalText } from './trackers.js';

const UNICODE_FRACS = {
  '½': ' 1/2', '⅓': ' 1/3', '⅔': ' 2/3', '¼': ' 1/4', '¾': ' 3/4',
  '⅕': ' 1/5', '⅖': ' 2/5', '⅗': ' 3/5', '⅘': ' 4/5', '⅛': ' 1/8'
};

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
}

function cleanLine(str) {
  return decodeEntities(String(str || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseIsoDurationMinutes(iso) {
  if (typeof iso === 'number' && Number.isFinite(iso)) return Math.max(0, Math.round(iso));
  const raw = String(iso || '').trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Math.max(0, Number(raw));
  const m = raw.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/i);
  if (!m) return 0;
  const days = Number(m[1]) || 0;
  const hours = Number(m[2]) || 0;
  const mins = Number(m[3]) || 0;
  const secs = Number(m[4]) || 0;
  return Math.max(0, days * 1440 + hours * 60 + mins + (secs >= 30 ? 1 : 0));
}

export function parseServings(raw) {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(1, Math.min(24, Math.round(val)));
  const m = String(val || '').match(/(\d+)/);
  if (!m) return 1;
  return Math.max(1, Math.min(24, Number(m[1]) || 1));
}

function parseQtyToken(s) {
  const norm = String(s || '')
    .trim()
    .replace(/,/g, '.');
  const mixed = norm.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + (Number(mixed[2]) / Number(mixed[3]));
  const frac = norm.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const num = Number(norm);
  return Number.isFinite(num) ? num : 0;
}

const UNIT_RE = /^(colher(?:es)?\s+de\s+(?:sopa|ch[aá]|sobremesa|caf[eé])|x[íi]caras?(?:\s+de\s+ch[aá])?|copos?|fatias?|dentes?|unidades?|pitadas?|gramas?|litros?|kg|gr|g|ml|l|tbsp|tsp|cups?|oz|lb)\b/i;

function normalizeUnit(u) {
  const s = String(u || '').toLowerCase();
  if (/^kg/.test(s)) return 'kg';
  if (/^gr|^grama|^g$/.test(s)) return 'g';
  if (/^litro|^l$/.test(s)) return 'l';
  if (/^ml/.test(s)) return 'ml';
  if (/colher.*sopa|^tbsp/.test(s)) return 'colher de sopa';
  if (/colher.*ch|^tsp/.test(s)) return 'colher de chá';
  if (/x[íi]cara|^cup/.test(s)) return 'xícara';
  if (/copo/.test(s)) return 'copo';
  if (/fatia/.test(s)) return 'fatia';
  if (/dente/.test(s)) return 'dente';
  if (/pitada/.test(s)) return 'pitada';
  if (/unidade/.test(s)) return 'un';
  return s;
}

export function parseIngredientLine(line) {
  let text = cleanLine(line).replace(/^[-•*·]+\s*/, '').trim();
  if (!text) return null;
  for (const [ch, rep] of Object.entries(UNICODE_FRACS)) text = text.replaceAll(ch, rep);
  text = text.replace(/\s+/g, ' ').trim();

  let qty = 0;
  let unit = '';
  let rest = text;

  const qtyMatch = text.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (qtyMatch) {
    qty = parseQtyToken(qtyMatch[1]);
    rest = qtyMatch[2].trim();
    const uMatch = rest.match(UNIT_RE);
    if (uMatch) {
      unit = normalizeUnit(uMatch[1]);
      rest = rest.slice(uMatch[0].length).replace(/^(?:de|do|da|dos|das)\s+/i, '').trim();
    } else {
      rest = rest.replace(/^(?:de|do|da|dos|das)\s+/i, '').trim();
    }
  }

  const name = rest || text;
  const foodId = guessFoodId(name);
  const food = foodId ? FOODS[foodId] : null;
  if (food && qty > 0) {
    const amount = convertLegacyAmount(food, qty, unit || food.u);
    if (amount > 0) {
      return { foodId, amount, matched: true, raw: line };
    }
  }
  return { name, qty: qty || '', unit: unit || '', matched: false, raw: line };
}

export function guessRecipeCategory(name = '', _ingredients = [], rawCategory = '') {
  const hay = `${rawCategory} ${name}`.toLowerCase();
  if (/bolo|torta doce|brigadeiro|pudim|mousse|sorvete|cookie|brownie|doce|sobremesa|dessert|cake|pudding/.test(hay)) return 'doce';
  if (/suco|vitamina|smoothie|drink|coquetel|caipirinha|limonada|ch[aá]|caf[eé] gelado|bebida|beverage/.test(hay)) return 'drink';
  if (/panqueca|omelete|tapioca|crepioca|mingau|cuscuz|caf[eé] da manh|breakfast/.test(hay)) return 'cafe';
  if (/sopa|caldo|canja|creme de|soup/.test(hay)) return 'sopa';
  if (/macarr|espaguete|lasanha|nhoque|penne|talharim|risoto|carbonara|pasta/.test(hay)) return 'massa';
  if (/hamb[uú]rg|burger|sandu[ií]che|misto quente|bauru/.test(hay)) return 'burger';
  if (/salada|bowl|poke|fit|low carb|salad/.test(hay)) return 'fit';
  if (/coxinha|pastel|batata|bolinho|petisco|entrada|aperitivo|guacamole|bruschetta/.test(hay)) return 'petisco';
  if (/lanche|torrada|wrap|biscoito|snack/.test(hay)) return 'lanche';
  return 'prato';
}

function isRecipeNode(node) {
  if (!node || typeof node !== 'object') return false;
  const t = node['@type'];
  if (t === 'Recipe') return true;
  if (Array.isArray(t) && t.includes('Recipe')) return true;
  return false;
}

function findRecipeNode(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findRecipeNode(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof data !== 'object') return null;
  if (isRecipeNode(data)) return data;
  if (Array.isArray(data['@graph'])) return findRecipeNode(data['@graph']);
  return null;
}

function extractImageUrl(raw) {
  if (!raw) return '';
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const u = extractImageUrl(item);
      if (u) return u;
    }
    return '';
  }
  if (typeof raw === 'object') return String(raw.url || raw.contentUrl || '').trim();
  return '';
}

function extractSteps(raw) {
  if (!raw) return [];
  if (typeof raw === 'string') {
    return cleanLine(raw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n'))
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 2);
  }
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        const t = cleanLine(item);
        if (t) out.push(t);
      } else if (item && typeof item === 'object') {
        if (Array.isArray(item.itemListElement)) {
          out.push(...extractSteps(item.itemListElement));
        } else if (item.text) {
          const t = cleanLine(item.text);
          if (t) out.push(t);
        }
      }
    }
    return out;
  }
  return [];
}

export function extractRecipeJsonLd(html) {
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    try {
      const rawJson = m[1].trim().replace(/[\r\n\t]+/g, ' ');
      const parsed = JSON.parse(rawJson);
      const node = findRecipeNode(parsed);
      if (node) return node;
    } catch {
      /* ignora bloco inválido */
    }
  }
  return null;
}

function extractMeta(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
  const m = String(html || '').match(re);
  return m ? decodeEntities(m[1]).trim() : '';
}

export function parseRecipeHtml(html, sourceUrl = '') {
  const node = extractRecipeJsonLd(html);
  if (node) {
    const name = cleanLine(node.name || 'Receita importada').slice(0, 80);
    const totalMin = parseIsoDurationMinutes(node.totalTime)
      || (parseIsoDurationMinutes(node.prepTime) + parseIsoDurationMinutes(node.cookTime));
    const servings = parseServings(node.recipeYield);
    const rawIngs = Array.isArray(node.recipeIngredient) ? node.recipeIngredient : [];
    const parsedIngs = rawIngs.map(parseIngredientLine).filter(Boolean);
    const ingredients = parsedIngs.map((it) => (it.matched
      ? { foodId: it.foodId, amount: it.amount }
      : { name: it.name, qty: it.qty, unit: it.unit }));
    const matchedCount = parsedIngs.filter((it) => it.matched).length;
    const steps = extractSteps(node.recipeInstructions);
    const photoUrl = extractImageUrl(node.image);
    const rawCat = Array.isArray(node.recipeCategory) ? node.recipeCategory.join(' ') : String(node.recipeCategory || '');
    const category = guessRecipeCategory(name, ingredients, rawCat);
    return {
      name,
      category,
      servings,
      timeMin: totalMin,
      ingredients,
      steps,
      photoUrl: /^https?:\/\//i.test(photoUrl) ? photoUrl : '',
      sourceUrl,
      matchedCount,
      totalIngredients: parsedIngs.length,
      usedSchema: true
    };
  }

  const name = cleanLine(extractMeta(html, 'og:title') || 'Receita importada').slice(0, 80);
  const photoUrl = extractMeta(html, 'og:image');
  const desc = cleanLine(extractMeta(html, 'og:description'));
  return {
    name,
    category: guessRecipeCategory(name),
    servings: 1,
    timeMin: 0,
    ingredients: [],
    steps: desc ? [desc] : [],
    photoUrl: /^https?:\/\//i.test(photoUrl) ? photoUrl : '',
    sourceUrl,
    matchedCount: 0,
    totalIngredients: 0,
    usedSchema: false
  };
}

export function parseFreeTextRecipe(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  let section = 'head';
  let name = '';
  const ingLines = [];
  const stepLines = [];

  for (const line of lines) {
    if (/^ingredientes\b/i.test(line)) { section = 'ing'; continue; }
    if (/^(?:modo de preparo|preparo|instru[cç][õo]es|como fazer)\b/i.test(line)) { section = 'step'; continue; }
    if (section === 'head' && !name) { name = cleanLine(line).slice(0, 80); section = 'ing'; continue; }
    if (section === 'ing') ingLines.push(line);
    else if (section === 'step') stepLines.push(cleanLine(line.replace(/^\d+[.)]\s*/, '')));
  }

  const parsedIngs = ingLines.map(parseIngredientLine).filter(Boolean);
  const ingredients = parsedIngs.map((it) => (it.matched
    ? { foodId: it.foodId, amount: it.amount }
    : { name: it.name, qty: it.qty, unit: it.unit }));
  return {
    name: name || 'Receita colada',
    category: guessRecipeCategory(name),
    servings: 1,
    timeMin: 0,
    ingredients,
    steps: stepLines.filter(Boolean),
    photoUrl: '',
    sourceUrl: '',
    matchedCount: parsedIngs.filter((it) => it.matched).length,
    totalIngredients: parsedIngs.length,
    usedSchema: false
  };
}

export async function importRecipeFromUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('Cole um link válido começando com https://');
  }
  const html = await fetchExternalText(url);
  const recipe = parseRecipeHtml(html, url);
  if (!recipe.usedSchema && !recipe.ingredients.length && !recipe.steps.length) {
    throw new Error('Este site não tem receita estruturada. Tente colar o texto da receita.');
  }
  return recipe;
}
