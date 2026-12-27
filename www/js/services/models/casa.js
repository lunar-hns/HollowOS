/** Contas puras de casa (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween } from '../lifeModel.js';
import { BOUGHT_DAYS, WEEK_DAYS, isBought, shoppingFromPlan } from '../dietModel.js';

export const CASA_DEFAULTS = {
  chores: [], residents: [], pantry: [], marketDay: '', keepLists: [],
  maint: [], bills: [], contacts: [], measures: [], letgo: []
};

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const weekdayOf = (iso) => WEEK[new Date(`${iso}T12:00:00`).getDay()];
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

/** Soma meses; dia 31 em mês curto vira o último dia. */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(y, m - 1 + n, 1, 12);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/* ---------- limpeza ---------- */
const isDaily = (t) => t.freq === 'dia' || (t.freq === 'semana' && !t.days?.length) || (t.freq === 'cada' && (Number(t.every) || 1) <= 1);

/** Próxima data, sempre a partir da última vez feita (ou do início, se nunca foi feita). */
export function choreDue(t, today) {
  const start = t.start || today;
  if (isDaily(t)) return t.last ? addDays(t.last, 1) : start;
  if (t.freq === 'semana') {
    // Feita adiantada: `covers` guarda o dia que ela já cobriu, para não voltar logo em seguida.
    let d = t.last ? (t.covers > t.last ? t.covers : t.last) : addDays(start, -1);
    for (let i = 0; i < 7; i++) {
      d = addDays(d, 1);
      if (t.days.includes(weekdayOf(d))) return d;
    }
    return d;
  }
  if (!t.last) return start;
  return t.freq === 'mes' ? addMonths(t.last, 1) : addDays(t.last, Number(t.every));
}

/** Dias de atraso. Tarefa diária nunca acumula; a de dia da semana conta só desde o último dia dela. */
export function choreLate(t, today) {
  const due = choreDue(t, today);
  if (due >= today || t.last === today || isDaily(t)) return 0;
  if (t.freq !== 'semana') return daysBetween(due, today);
  for (let i = 0; i < 7; i++) if (t.days.includes(weekdayOf(addDays(today, -i)))) return i;
  return 0;
}

export function toggleChore(t, today) {
  if (t.last === today) {
    t.last = t.prev?.last || '';
    t.covers = t.prev?.covers || '';
    t.turn = Math.max(0, (Number(t.turn) || 0) - 1);
    delete t.prev;
    return false;
  }
  const due = choreDue(t, today);
  t.prev = { last: t.last || '', covers: t.covers || '' };
  t.last = today;
  t.covers = due > today ? due : today;
  t.turn = (Number(t.turn) || 0) + 1;
  return true;
}

/** Quem faz: um morador, ou null quando é a própria pessoa. `who: '*'` reveza entre todos. */
export function choreOwner(t, residents, today) {
  if (t.who !== '*') return residents.find((r) => r.id === t.who) || null;
  const all = [null, ...residents];
  const turn = (Number(t.turn) || 0) - (t.last === today ? 1 : 0);
  return all[Math.max(0, turn) % all.length];
}

/** Separa em minhas (hoje), dos outros (hoje) e próximas. Feitas hoje continuam em "hoje", no fim. */
export function splitChores(data, today) {
  const rows = data.chores.map((t) => ({
    t, due: choreDue(t, today), late: choreLate(t, today), done: t.last === today, owner: choreOwner(t, data.residents, today)
  }));
  const now = rows.filter((r) => r.done || r.due <= today)
    .sort((a, b) => a.done - b.done || b.late - a.late || (a.t.min || 5) - (b.t.min || 5));
  return {
    mine: now.filter((r) => !r.owner),
    others: now.filter((r) => r.owner),
    next: rows.filter((r) => !r.done && r.due > today).sort((a, b) => a.due.localeCompare(b.due))
  };
}

/** Até 3 tarefas que cabem em 10 minutos, com 2 de folga (tirar o lixo e varrer cabem juntos). Sem nenhuma curta para hoje, adianta a próxima. */
export function tenMinutes({ mine, next }) {
  const pick = (rows) => {
    let left = 12;
    return rows.filter((r) => {
      const min = Number(r.t.min) || 5;
      if (min > Math.min(10, left)) return false;
      left -= min;
      return true;
    }).slice(0, 3);
  };
  const due = pick(mine.filter((r) => !r.done).sort((a, b) => (a.t.min || 5) - (b.t.min || 5)));
  return due.length ? due : pick(next.filter((r) => !r.owner));
}

export const CHORE_MODELS = [
  { name: 'Só o essencial', items: [
    ['Lavar a louça', 'Cozinha', 'dia', 0, 10, 0],
    ['Tirar o lixo', 'Cozinha', 'cada', 2, 2, 0],
    ['Limpar pia e vaso', 'Banheiro', 'cada', 7, 5, 2]
  ] },
  { name: 'Básico da semana', items: [
    ['Lavar a louça', 'Cozinha', 'dia', 0, 10, 0],
    ['Tirar o lixo', 'Cozinha', 'cada', 2, 2, 0],
    ['Varrer a casa', '', 'cada', 4, 10, 1],
    ['Lavar o banheiro', 'Banheiro', 'cada', 7, 20, 2],
    ['Lavar roupa', 'Lavanderia', 'cada', 5, 10, 3],
    ['Trocar lençol e fronha', 'Quarto', 'cada', 7, 5, 4],
    ['Passar pano', '', 'cada', 7, 20, 5]
  ] },
  { name: 'Uma vez por mês', items: [
    ['Limpar a geladeira', 'Cozinha', 'mes', 0, 20, 3],
    ['Limpar o fogão a fundo', 'Cozinha', 'mes', 0, 20, 10],
    ['Limpar janelas', '', 'mes', 0, 40, 17],
    ['Tirar o pó do alto', '', 'mes', 0, 20, 24]
  ] }
];

/** Tarefas do modelo que ainda não existem, com início espalhado para não cair tudo hoje. */
export function modelChores(model, existing, today) {
  const have = new Set(existing.map(norm));
  return model.items.filter(([title]) => !have.has(norm(title)))
    .map(([title, room, freq, every, min, offset]) => ({ title, room, freq, every, min, days: [], who: '', last: '', turn: 0, start: addDays(today, offset) }));
}

export function freqLabel(t) {
  if (isDaily(t)) return 'todo dia';
  if (t.freq === 'semana') return t.days.filter((d) => WEEK.includes(d)).join(', ');
  return t.freq === 'mes' ? 'uma vez por mês' : `a cada ${Number(t.every) || 1} dias`;
}

/* ---------- mercado e despensa ---------- */
export const PLACES = ['Geladeira', 'Armário', 'Limpeza', 'Banheiro'];
export const LEVELS = { tem: 'Tem', acabando: 'Acabando', acabou: 'Acabou' };
const LEVEL_ORDER = ['tem', 'acabando', 'acabou'];

const PLACE_HINTS = [
  ['Banheiro', /papel higienico|shampoo|xampu|condicionador|sabonete|pasta de dente|creme dental|fio dental|escova de dente|desodorante|absorvente|cotonete|barbear/],
  ['Limpeza', /detergente|sabao|amaciante|desinfetante|agua sanitaria|alvejante|esponja|saco de lixo|multiuso|limpa |alcool|pano de|lustra/],
  ['Geladeira', /leite(?! (em po|condensado|de coco))|ovo|queijo|iogurte|manteiga|margarina|requeijao|presunto|peito de peru|carne|frango|peixe|linguica|alface|tomate|cenoura|fruta|verdura|legume|morango|uva|suco|cerveja|congelad/]
];
export const guessPlace = (title) => PLACE_HINTS.find(([, re]) => re.test(norm(title)))?.[0] || 'Armário';

export const splitNames = (text) => String(text || '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

/**
 * Põe nomes na despensa sem repetir: quem já existe só muda de nível (e só se for para comprar).
 * Devolve uma função que desfaz.
 */
export function addToPantry(pantry, names, level, makeId, place = '') {
  const added = [];
  const changed = [];
  names.forEach((title) => {
    const cur = pantry.find((p) => norm(p.title) === norm(title));
    if (!cur) {
      const item = { id: makeId(), title, place: place || guessPlace(title), level, expires: '' };
      pantry.push(item);
      added.push(item);
    } else if (level !== 'tem' && cur.level === 'tem') {
      changed.push([cur, cur.level, cur.bought || '']);
      cur.level = level;
      cur.bought = '';
    }
  });
  return {
    added: added.length,
    changed: changed.length,
    undo: () => {
      added.forEach((item) => { const i = pantry.findIndex((p) => p.id === item.id); if (i >= 0) pantry.splice(i, 1); });
      changed.forEach(([item, lv, bought]) => { item.level = lv; item.bought = bought; });
    }
  };
}

const STAPLES = ['Arroz', 'Feijão', 'Leite', 'Ovos', 'Pão', 'Café', 'Frutas', 'Papel higiênico', 'Detergente'];
/** Sugestões de compra em um toque: o que já tem em casa (comprado há mais tempo antes) e depois o básico que falta. */
export function marketIdeas(pantry, today, max = 8, listed = []) {
  const have = pantry.filter((p) => p.level === 'tem' && p.bought !== today).sort((a, b) => (a.bought || '9').localeCompare(b.bought || '9'));
  const known = new Set(pantry.map((p) => norm(p.title)));
  const asked = new Set(listed.map(foodName));
  return [...have.map((p) => p.title), ...STAPLES.filter((s) => !known.has(norm(s)))].filter((s) => !asked.has(foodName(s))).slice(0, max);
}

export function shopping(pantry, today) {
  return {
    todo: pantry.filter((p) => p.level !== 'tem').sort((a, b) => LEVEL_ORDER.indexOf(b.level) - LEVEL_ORDER.indexOf(a.level)),
    bought: pantry.filter((p) => p.level === 'tem' && p.bought === today)
  };
}

/**
 * O que a Dieta pede para o período escolhido lá (state.ui.shopRange), com as mesmas marcas da tela Compras:
 * [{ key, id, name, label, done, today }]. `key` = item do cardápio; `id` = item extra. Nada é copiado para a despensa.
 */
export function dietShopping(state, today) {
  const diet = state.diet || {};
  const from = Math.max(0, WEEK_DAYS.indexOf(weekdayOf(today)));
  const days = state.ui?.shopRange === '3days' ? [0, 1, 2].map((i) => WEEK_DAYS[(from + i) % 7]) : WEEK_DAYS;
  const plan = shoppingFromPlan(state, days, Math.max(1, Number(diet.household) || 1)).flatMap((g) => g.items).map((it) => {
    const key = `${it.foodId || it.name}`.toLowerCase();
    const mark = diet.shoppingAutoDone?.[key];
    return { key, id: '', name: it.name, label: it.label, done: isBought(mark, addDays(today, -BOUGHT_DAYS)), today: mark === today };
  });
  return [...plan, ...(diet.shoppingManual || []).map((x) => ({ key: '', id: x.id, name: x.text, label: '', done: !!x.done, today: !!x.done }))];
}

/** Nome curto de quem escreve à mão = nome que a Dieta usa. Só pares certos: "leite" não é "leite de coco". */
const SAME_FOOD = { arroz: 'arroz branco', feijao: 'feijao carioca', leite: 'leite integral', ovos: 'ovo', pao: 'pao integral (fatia)', cafe: 'cafe em po' };
export const foodName = (name) => SAME_FOOD[norm(name)] || norm(name);

/** A compra inteira numa conta só: despensa e Dieta, sem contar duas vezes o que está nas duas. */
export function fullShopping(pantry, diet, today) {
  const { todo, bought } = shopping(pantry, today);
  const listed = new Set([...todo, ...bought].map((p) => foodName(p.title)));
  const rest = diet.filter((x) => !listed.has(foodName(x.name)));
  const dietTodo = rest.filter((x) => !x.done);
  const dietBought = rest.filter((x) => x.done && x.today);
  return { todo, bought, dietTodo, dietBought, left: todo.length + dietTodo.length, got: bought.length + dietBought.length };
}

/** Comprado volta para "tem" e a validade antiga sai. Tocar de novo no mesmo dia desfaz. */
export function toggleBought(item, today) {
  if (item.level === 'tem') {
    item.level = item.prev?.level || 'acabou';
    item.expires = item.expires || item.prev?.expires || '';
    item.bought = '';
    delete item.prev;
    return false;
  }
  item.prev = { level: item.level, expires: item.expires || '' };
  item.level = 'tem';
  item.expires = '';
  item.bought = today;
  return true;
}

export function cycleLevel(item) {
  item.level = LEVEL_ORDER[(LEVEL_ORDER.indexOf(item.level) + 1) % 3];
  item.bought = '';
  delete item.prev;
}

const foodWithDate = (pantry) => pantry.filter((p) => p.expires && p.level !== 'acabou');
export const expiringSoon = (pantry, today, days = 7) => foodWithDate(pantry).filter((p) => daysBetween(today, p.expires) <= days);

const MARKET_NAMES = new Set(['mercado', 'supermercado', 'compras', 'lista de compras', 'feira']);
/** Lista da tela Listas que na verdade é de compras e ainda não foi trazida. */
export const marketList = (lists, keep = []) => (lists || []).find((l) => MARKET_NAMES.has(norm(l.name)) && l.items?.length && !keep.includes(l.id)) || null;

/* ---------- manutenção ---------- */
export const MAINT_IDEAS = [['Trocar filtro de água', 6], ['Dedetização', 6], ['Extintor', 12], ['Limpar caixa d\'água', 6], ['Filtro do ar-condicionado', 1]];

const maintFrom = (m, base) => (m.unit === 'dias' ? addDays(base, Number(m.every) || 1) : addMonths(base, Number(m.every) || 1));
export const maintDue = (m, today) => maintFrom(m, m.last || m.start || today);

export function toggleMaint(m, today) {
  if (m.last === today) { m.last = m.prev || ''; delete m.prev; return false; }
  m.prev = m.last || '';
  m.last = today;
  return true;
}

/** Vencidas, mais as que estavam vencidas e foram feitas hoje. */
export function maintToday(list, today) {
  return list.filter((m) => (m.last === today
    ? m.prev !== undefined && maintDue({ ...m, last: m.prev }, today) <= today
    : maintDue(m, today) <= today));
}

/* ---------- consumo ---------- */
export const BILL_KINDS = ['Luz', 'Água', 'Gás', 'Internet'];
export const BILL_UNITS = { Luz: 'kWh', 'Água': 'm³', 'Gás': 'm³' };

/** Por conta: meses do mais novo ao mais antigo, diferença de valor e uso medido desde a leitura anterior. */
export function billSummary(bills) {
  return BILL_KINDS.map((kind) => {
    const list = bills.filter((b) => b.kind === kind).sort((a, b) => b.month.localeCompare(a.month));
    const [last, prev] = list;
    const used = last?.reading && prev?.reading ? Number(last.reading) - Number(prev.reading) : 0;
    return { kind, list, last, prev, diff: prev ? Math.round((last.value - prev.value) * 100) / 100 : null, used: used > 0 ? Math.round(used * 100) / 100 : 0 };
  }).filter((k) => k.last);
}

/* ---------- agenda ---------- */
/** Manutenção e validade de alimento. Garantias já entram na agenda pelos documentos. */
export function casaAgenda(data, today, days) {
  const limit = addDays(today, days);
  return [
    ...data.maint.map((m) => ({ id: m.id, date: maintDue(m, today), title: m.title, remind: true })),
    // Alimento vencido há mais de uma semana sai da agenda; na despensa continua marcado.
    ...foodWithDate(data.pantry).filter((p) => p.expires >= addDays(today, -7)).map((p) => ({ id: p.id, date: p.expires, title: `${p.title} vence`, remind: true }))
  ].filter((i) => i.date <= limit);
}
