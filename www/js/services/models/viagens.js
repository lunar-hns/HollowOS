/** Contas puras de viagens (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween } from '../lifeModel.js';

export const TRIP_STATES = [
  { id: 'sonho', label: 'Sonho', plural: 'Sonhos' },
  { id: 'planejando', label: 'Planejando', plural: 'Planejando' },
  { id: 'marcada', label: 'Marcada', plural: 'Marcadas' },
  { id: 'fui', label: 'Fui', plural: 'Já fui' }
];

/** Categorias do orçamento e a categoria equivalente nos gastos do mês. */
export const COST_CATS = { Transporte: 'Transporte', Hospedagem: 'Lazer', Comida: 'Comida fora', Passeios: 'Lazer', Compras: 'Compras', Outros: 'Outros' };

export const PACK_CATS = ['Documentos', 'Roupas', 'Higiene', 'Eletrônicos', 'Outros'];
const BASE = {
  Documentos: ['Documento com foto', 'Cartão e dinheiro'],
  Higiene: ['Escova e pasta de dente', 'Desodorante', 'Remédios'],
  Eletrônicos: ['Carregador', 'Fone']
};
export const PACK_MODELS = [
  { id: 'praia', label: 'Praia', items: { ...BASE, Roupas: ['Roupa de banho', 'Camisetas', 'Shorts', 'Roupa íntima', 'Pijama', 'Chinelo', 'Boné ou chapéu', 'Óculos de sol'], Higiene: [...BASE.Higiene, 'Protetor solar', 'Repelente'], Outros: ['Toalha de praia', 'Garrafa de água'] } },
  { id: 'frio', label: 'Frio', items: { ...BASE, Roupas: ['Casaco', 'Blusa térmica', 'Calças', 'Camisetas', 'Meias grossas', 'Roupa íntima', 'Pijama', 'Gorro e luvas', 'Bota ou tênis fechado'], Higiene: [...BASE.Higiene, 'Hidratante labial'], Outros: ['Guarda-chuva'] } },
  { id: 'trabalho', label: 'Trabalho', items: { ...BASE, Documentos: [...BASE.Documentos, 'Crachá'], Roupas: ['Roupa de trabalho', 'Sapato', 'Roupa confortável', 'Roupa íntima', 'Pijama'], Eletrônicos: [...BASE.Eletrônicos, 'Notebook e fonte'], Outros: ['Caderno e caneta'] } },
  { id: 'bate-volta', label: 'Bate-volta', items: { Documentos: BASE.Documentos, Eletrônicos: BASE.Eletrônicos, Outros: ['Casaco leve', 'Garrafa de água', 'Lanche'] } }
];

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
export const tripEnd = (t) => (t.end && t.end >= t.start ? t.end : t.start) || '';
const countDone = (list) => (list || []).filter((i) => i.done).length;

/** Estado que vale hoje: viagem marcada que já terminou conta como feita. */
export const tripStage = (t, today) => (t.status === 'marcada' && t.start && tripEnd(t) < today ? 'fui' : t.status || 'sonho');

const isActive = (t, today) => ['planejando', 'marcada'].includes(tripStage(t, today)) && !!t.start;

/** A viagem de agora ou a mais próxima com data. */
export function nextTrip(trips, today) {
  return (trips || []).filter((t) => isActive(t, today) && tripEnd(t) >= today)
    .sort((a, b) => a.start.localeCompare(b.start))[0] || null;
}

/** Contagem regressiva: { days, day, total } (`day` só durante a viagem). */
export function tripCountdown(t, today) {
  const days = daysBetween(today, t.start);
  const total = daysBetween(t.start, tripEnd(t)) + 1;
  return { days, total, day: days <= 0 && tripEnd(t) >= today ? 1 - days : 0 };
}

export function groupTrips(trips, today) {
  const far = (t) => t.start || '9';
  return TRIP_STATES.map((s) => ({
    ...s,
    trips: (trips || []).filter((t) => tripStage(t, today) === s.id)
      .sort((a, b) => (s.id === 'fui' ? String(b.start || '').localeCompare(String(a.start || '')) : far(a).localeCompare(far(b))))
  }));
}

/**
 * Roteiro por dia: [{ date, items, bookings }]. Viagem de até 10 dias mostra todos os dias; as
 * mais longas, só os que têm algo. Itens fora do período continuam aparecendo.
 */
export function planDays(t) {
  const dates = new Set([...(t.plan || []), ...(t.bookings || [])].map((i) => i.date).filter(Boolean));
  if (t.start) {
    const total = daysBetween(t.start, tripEnd(t)) + 1;
    if (total <= 10) for (let i = 0; i < total; i++) dates.add(addDays(t.start, i));
  }
  const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99');
  return [...dates].sort().map((date) => ({
    date,
    items: (t.plan || []).filter((i) => i.date === date).sort(byTime),
    bookings: (t.bookings || []).filter((i) => i.date === date).sort(byTime)
  }));
}

/** O que ainda não tem dia no roteiro. */
export const wishPlaces = (t) => (t.plan || []).filter((i) => !i.date);

/** Mudou a viagem inteira de lugar no calendário (mesma duração)? Quantos dias o roteiro anda. */
export function planShift(before, after) {
  if (!before.start || !after.start) return 0;
  const delta = daysBetween(before.start, after.start);
  return delta && delta === daysBetween(tripEnd(before), tripEnd(after)) ? delta : 0;
}

export function packGroups(pack) {
  return PACK_CATS.map((cat) => ({ cat, items: (pack || []).filter((i) => (PACK_CATS.includes(i.cat) ? i.cat : 'Outros') === cat) }))
    .filter((g) => g.items.length);
}

/** Itens do modelo que ainda não estão na mala: [{ title, cat }]. */
export function packMissing(pack, modelId) {
  const model = PACK_MODELS.find((m) => m.id === modelId);
  return Object.entries(model?.items || {}).flatMap(([cat, items]) => items.map((title) => ({ title, cat })))
    .filter((n) => !(pack || []).some((i) => same(i.title, n.title)));
}

/** Categoria de um item digitado, se algum modelo já o conhece. */
export function packCatOf(title) {
  for (const m of PACK_MODELS) {
    const hit = Object.entries(m.items).find(([, items]) => items.some((i) => same(i, title)));
    if (hit) return hit[0];
  }
  return 'Outros';
}

/** Texto (um item por linha) vira lista, mantendo o que já existia com o mesmo nome. */
export function linesToItems(text, existing, make) {
  const used = new Set();
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((title) => {
    const prev = (existing || []).find((i) => !used.has(i) && same(i.title, title));
    if (!prev) return make(title);
    used.add(prev);
    return { ...prev, title };
  });
}

export const progress = (list) => ({ done: countDone(list), total: (list || []).length });

/**
 * Gastos da viagem. O que foi lançado em Dinheiro mora só lá (com `tripId`); o resto mora na
 * viagem. Assim nada é contado duas vezes e editar em qualquer lugar vale nos dois.
 */
export function tripCosts(t, entries) {
  return [...(t.costs || []), ...(entries || []).filter((e) => e.tripId === t.id && e.type !== 'entrada')]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

export function tripBudget(t, entries) {
  const costs = tripCosts(t, entries);
  const catOf = (c) => (c.tripCat in COST_CATS ? c.tripCat : 'Outros');
  const rows = Object.keys(COST_CATS).map((cat) => ({
    cat,
    planned: Number(t.budget?.[cat]) || 0,
    spent: costs.filter((c) => catOf(c) === cat).reduce((n, c) => n + (Number(c.amount) || 0), 0)
  })).filter((r) => r.planned || r.spent);
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  return { rows, planned: sum('planned'), spent: sum('spent'), costs };
}

/** Documentos guardados que vencem até a volta. */
export function expiringDocs(t, documents, today) {
  if (!t.start || tripEnd(t) < today) return [];
  return (documents || []).filter((d) => d.expires && d.expires <= tripEnd(t) && ['Documento', 'Seguro'].includes(d.type));
}

/** Endereço ou link no mesmo campo: diz se o texto é um link. */
export const looksLikeLink = (s) => /^https?:\/\/\S+$/i.test(s) || /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?$/i.test(s);

export function tripsToday(trips, today) {
  const out = [];
  (trips || []).filter((t) => isActive(t, today)).forEach((t) => {
    const plan = progress((t.plan || []).filter((i) => i.date === today));
    if (plan.total) out.push({ id: `dia_${t.id}`, title: `Roteiro de hoje: ${t.title}`, sub: `${plan.done}/${plan.total}`, part: plan.done / plan.total, done: plan.done === plan.total, open: true });
    const pack = progress(t.pack);
    if (t.start === addDays(today, 1) && pack.total) out.push({ id: `mala_${t.id}`, ico: 'briefcase', title: 'Fechar a mala', sub: `${pack.done}/${pack.total}`, part: pack.done / pack.total, done: pack.done === pack.total, open: true });
  });
  return out.slice(0, 3);
}

export function tripsAgenda(trips, today, days) {
  const limit = addDays(today, days);
  return (trips || []).filter((t) => ['planejando', 'marcada'].includes(tripStage(t, today))).flatMap((t) => [
    { id: `ida_${t.id}`, date: t.start, title: `Ida: ${t.title}`, remind: true },
    tripEnd(t) !== t.start && { id: `volta_${t.id}`, date: tripEnd(t), title: `Volta: ${t.title}` },
    ...(t.bookings || []).map((b) => ({ id: `res_${b.id}`, date: b.date, time: b.time || '', title: `Reserva: ${b.title}`, remind: true }))
  ]).filter((i) => i && i.date && i.date >= today && i.date <= limit);
}
