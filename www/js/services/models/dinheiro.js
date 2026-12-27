/**
 * Contas puras de dinheiro (sem DOM nem state): testáveis em tests/unit.
 * Toda soma é feita em centavos inteiros; "month" é AAAA-MM e datas são AAAA-MM-DD.
 *
 * `src` reúne o que a página usa: { subs, entries, budget, repeats, debts, reserve }.
 */
import { addDays, daysBetween, shiftMonth } from '../lifeModel.js';

export const cents = (v) => Math.round((Number(v) || 0) * 100);
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const sumOf = (list, fn) => list.reduce((n, x) => n + fn(x), 0);

/** "1.234,56", "1234.56", "45,9" e "1.234" (milhar) viram número com no máximo 2 casas. Inválido ou negativo = 0. */
export function parseMoney(text) {
  let s = String(text ?? '').replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? cents(n) / 100 : 0;
}

/** Centavos para "R$ 1.234,56". Com `short`, some o ",00". */
export function fmtCents(c, short = false) {
  const abs = Math.abs(Math.round(c));
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dec = String(abs % 100).padStart(2, '0');
  return `${c < 0 ? '−' : ''}R$ ${int}${short && dec === '00' ? '' : `,${dec}`}`;
}

/* ---------- datas ---------- */
export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Dia 29, 30 ou 31 em mês mais curto vale o último dia do mês. */
export const dateIn = (month, day) => `${month}-${String(Math.min(daysInMonth(month), Math.max(1, Number(day) || 1))).padStart(2, '0')}`;

const monthsApart = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/* ---------- parcelas e repetições ---------- */
/** Divide em centavos inteiros; os centavos que sobram vão nas primeiras parcelas. */
export function splitCents(total, n) {
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

/** Uma compra parcelada vira N lançamentos, gravados uma única vez na criação. */
export function buildInstallments(entry, n, group) {
  const month = entry.date.slice(0, 7);
  const day = Number(entry.date.slice(8));
  return splitCents(cents(entry.amount), n).map((c, i) => ({
    ...entry, id: `${group}_${i + 1}`, amount: c / 100, date: dateIn(shiftMonth(month, i), day), parc: { g: group, n: i + 1, of: n }
  }));
}

/**
 * Repetição é uma regra ({ from, day, until, skip }), nunca cópias gravadas: cada mês é calculado na hora,
 * então abrir o app várias vezes não duplica nada.
 */
export function repeatIn(rule, month) {
  if (!rule || month < rule.from || (rule.until && month > rule.until) || (rule.skip || []).includes(month)) return null;
  return { id: `${rule.id}@${month}`, src: 'repeat', ref: rule.id, month, date: dateIn(month, rule.day), type: rule.type, amount: cents(rule.amount), category: rule.category, label: rule.label || '', pay: rule.pay || '' };
}

/** Editar uma repetição vale daquele mês em diante; os meses anteriores ficam como eram. */
export function editRepeat(rules, id, month, data, newId) {
  const rule = rules.find((r) => r.id === id);
  if (!rule) return rules;
  const picked = Number(data.date.slice(8));
  const { date, stop, ...rest } = data;
  const next = {
    ...rule, ...rest, from: month,
    // Dia 31 aparece como 28 em fevereiro: salvar sem mexer na data não muda o dia combinado.
    day: date === dateIn(month, rule.day) ? rule.day : picked,
    // Remarcar "repetir" no último mês tira o fim.
    until: stop ? month : stop === false && rule.until === month ? '' : (rule.until || ''),
    skip: (rule.skip || []).filter((m) => m >= month)
  };
  if (month <= rule.from) return rules.map((r) => (r === rule ? next : r));
  return rules.flatMap((r) => (r === rule ? [{ ...rule, until: shiftMonth(month, -1), next: newId }, { ...next, id: newId }] : [r]));
}

/** Para de repetir a partir de `month` (some de vez se ainda não tinha acontecido). */
export function endRepeat(rules, id, month) {
  return rules.flatMap((r) => (r.id !== id ? [r] : month <= r.from ? [] : [{ ...r, until: shiftMonth(month, -1) }]));
}

/* ---------- contas do mês ---------- */
const priceIn = (sub, month) => cents(sub.paidValues?.[month] ?? sub.price);

/** Existia (e era acompanhada) antes de `due`? Sem isso não dá para dizer que o mês passado ficou em aberto. */
function trackedBefore(sub, due) {
  if (sub.since) return sub.since <= due;
  return Object.keys(sub.paid || {}).some((m) => m < due.slice(0, 7));
}

/**
 * Vencimentos que importam hoje: os do mês e, até a conta vencer de novo, o do mês passado que ficou em aberto.
 * [{ key, sub, month, due, amount, paidOn, days, prev }]
 */
export function billsNow(subs, today) {
  const month = today.slice(0, 7);
  const before = shiftMonth(month, -1);
  const row = (sub, m) => {
    const due = dateIn(m, sub.day);
    return { key: `${sub.id}@${m}`, sub, month: m, due, amount: priceIn(sub, m), paidOn: sub.paid?.[m] || '', days: daysBetween(today, due), prev: m !== month };
  };
  return (subs || []).filter((s) => s.using).flatMap((s) => {
    const now = row(s, month);
    const old = row(s, before);
    const open = today < now.due && trackedBefore(s, old.due) && (!old.paidOn || old.paidOn === today);
    return open ? [old, now] : [now];
  }).sort((a, b) => a.due.localeCompare(b.due) || String(a.sub.name).localeCompare(String(b.sub.name)));
}

export function billsSummary(subs, today) {
  const rows = billsNow(subs, today);
  const open = rows.filter((r) => !r.paidOn);
  const current = rows.filter((r) => !r.prev);
  const total = sumOf(current, (r) => r.amount);
  const paid = sumOf(current.filter((r) => r.paidOn), (r) => r.amount);
  return { rows, total, paid, open: sumOf(open, (r) => r.amount), late: open.filter((r) => r.days < 0).length, next: open.find((r) => r.days >= 0) || null, pct: total ? Math.floor((paid / total) * 100) : 0 };
}

/** Marca ou desmarca o pagamento de um mês da conta. */
export function togglePaid(sub, month, today) {
  if (!sub.paid || typeof sub.paid !== 'object') sub.paid = {};
  if (sub.paid[month]) delete sub.paid[month]; else sub.paid[month] = today;
  return !!sub.paid[month];
}

/** Mudou o preço: os meses passados já pagos guardam o valor antigo. */
export function freezePastPrices(sub, today) {
  const past = Object.keys(sub.paid || {}).filter((m) => m < today.slice(0, 7) && sub.paidValues?.[m] === undefined);
  return past.length ? { ...sub.paidValues, ...Object.fromEntries(past.map((m) => [m, Number(sub.price) || 0])) } : sub.paidValues;
}

/** Pagamentos já feitos de uma conta, pela data em que saíram do bolso. */
export function billPayments(sub) {
  return Object.keys(sub.paid || {}).map((m) => ({
    id: `${sub.id}@${m}`, src: 'bill', ref: sub.id, month: m, type: 'saida', amount: priceIn(sub, m),
    date: isIso(sub.paid[m]) ? sub.paid[m] : dateIn(m, sub.day), category: sub.category || 'Contas', label: sub.name
  }));
}

/* ---------- lembrar da última vez ---------- */
/** Lançamentos que se repetem nos últimos 90 dias, os mais comuns primeiro, com o valor mais recente. */
export function usualEntries(entries, type, today, max = 4) {
  const from = addDays(today, -90);
  const groups = new Map();
  (entries || []).filter((e) => e.type === type && !e.parc && !e.petId && e.date >= from && e.date <= today && cents(e.amount) > 0).forEach((e) => {
    const key = `${String(e.label || '').trim().toLowerCase()}|${e.category}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { n: 1, last: e });
    else { g.n += 1; if (e.date > g.last.date) g.last = e; }
  });
  return [...groups.values()].sort((a, b) => b.n - a.n || b.last.date.localeCompare(a.last.date)).slice(0, max).map((g) => g.last);
}

/** Forma de pagamento do último gasto anotado (os novos entram no começo da lista). */
export const lastPay = (entries) => (entries || []).find((e) => e.type === 'saida' && e.pay)?.pay || '';

/* ---------- movimento do mês ---------- */
/** Tudo que entrou e saiu no mês, sem repetir: lançamentos, repetições, contas pagas e pagamentos de dívidas. */
export function monthFlows(src, month) {
  const inMonth = (f) => String(f.date || '').startsWith(month);
  const entries = (src.entries || []).filter(inMonth).map((e) => ({ ...e, src: 'entry', ref: e.id, amount: cents(e.amount), category: e.category || 'Outros' }));
  const repeats = (src.repeats || []).map((r) => repeatIn(r, month)).filter(Boolean);
  const bills = (src.subs || []).flatMap(billPayments).filter(inMonth);
  const debts = (src.debts || []).flatMap((d) => (d.payments || []).filter(inMonth).map((p) => ({
    id: p.id, src: 'debt', ref: d.id, date: p.date, type: d.dir === 'receber' ? 'entrada' : 'saida', amount: cents(p.amount), category: 'Dívidas', label: d.name
  })));
  return [...entries, ...repeats, ...bills, ...debts].sort((a, b) => b.date.localeCompare(a.date));
}

export function flowTotals(flows) {
  const income = sumOf(flows.filter((f) => f.type === 'entrada'), (f) => f.amount);
  const out = flows.filter((f) => f.type === 'saida');
  const spent = sumOf(out, (f) => f.amount);
  const cats = new Map();
  out.forEach((f) => cats.set(f.category, (cats.get(f.category) || 0) + f.amount));
  return { income, spent, balance: income - spent, categories: [...cats].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total) };
}

/** Categorias com gasto ou com limite: [{ name, total, limit, pct, over }]. */
export function categoryBars(categories, limits = {}) {
  const all = [...categories, ...Object.keys(limits).filter((k) => Number(limits[k]) > 0 && !categories.some((c) => c.name === k)).map((name) => ({ name, total: 0 }))];
  const top = Math.max(1, ...categories.map((c) => c.total));
  return all.map((c) => {
    const limit = cents(limits[c.name]);
    return { ...c, limit, over: !!limit && c.total > limit, pct: Math.min(100, Math.round((c.total / (limit || top)) * 100)) };
  });
}

/** Último mês que faz sentido abrir: o atual ou o da última parcela futura. */
export function lastMonth(src, today) {
  const now = today.slice(0, 7);
  const future = (src.entries || []).map((e) => String(e.date || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m));
  const rep = (src.repeats || []).some((r) => !r.until || r.until > now) ? [shiftMonth(now, 1)] : [];
  return [now, ...future, ...rep].sort().pop();
}

/* ---------- quanto dá para gastar ---------- */
/**
 * null = sem limite nem entrada no mês. A sobra do começo do dia é dividida pelos dias que faltam, contando hoje,
 * e o que já foi gasto hoje sai só da parte de hoje: gastar tudo deixa zero, e `next` diz quanto cabe por dia a partir de amanhã.
 * Dívida minha com data até o fim do mês fica separada, como as contas.
 */
export function freeToday(src, today) {
  const month = today.slice(0, 7);
  const flows = monthFlows(src, month);
  const totals = flowTotals(flows);
  const budget = cents(src.budget);
  const base = budget || totals.income;
  if (!base) return null;
  const bills = billsSummary(src.subs, today).open;
  const reserve = reservePlan(src.reserve, src.subs, today).commit;
  const days = daysInMonth(month) - Number(today.slice(8)) + 1;
  const debts = sumOf((src.debts || []).filter((d) => d.dir !== 'receber' && isIso(d.date) && d.date.slice(0, 7) <= month), debtLeft);
  const free = base - totals.spent - bills - debts - reserve;
  const now = sumOf(flows.filter((f) => f.type === 'saida' && f.src === 'entry' && f.date === today && !(f.parc?.n > 1)), (f) => f.amount);
  const perDay = free > 0 ? Math.max(0, Math.floor((free + now) / days) - now) : 0;
  return { base, fromBudget: !!budget, spent: totals.spent, now, bills, debts, reserve, free, days, perDay, next: free > 0 && !perDay && days > 1 ? Math.floor(free / (days - 1)) : 0 };
}

/* ---------- reserva ---------- */
export const fixedCost = (subs) => sumOf((subs || []).filter((s) => s.using), (s) => cents(s.price));

export function reservePlan(res, subs, today) {
  const now = today.slice(0, 7);
  const moves = res?.moves || [];
  const has = sumOf(moves, (m) => cents(m.amount));
  const net = sumOf(moves.filter((m) => String(m.date).startsWith(now)), (m) => cents(m.amount));
  const cost = cents(res?.cost) || fixedCost(subs);
  const target = cost * (Number(res?.months) || 0);
  const left = Math.max(0, target - has);
  const monthsLeft = res?.until && res.until >= now ? monthsApart(now, res.until) + 1 : 0;
  // Parte do saldo do começo do mês: guardar hoje não muda a meta deste mês.
  const monthly = monthsLeft ? Math.ceil(Math.max(0, target - (has - net)) / monthsLeft) : 0;
  return { cost, target, has, left, monthsLeft, monthly, savedNow: net, commit: Math.max(monthly, net, 0), pct: target ? Math.min(100, Math.floor((Math.max(0, has) / target) * 100)) : 0, expired: !!res?.until && res.until < now && left > 0 };
}

/* ---------- dívidas ---------- */
export const debtPaid = (d) => sumOf(d.payments || [], (p) => cents(p.amount));
export const debtLeft = (d) => Math.max(0, cents(d.total) - debtPaid(d));
export function debtTotals(debts) {
  const by = (dir) => sumOf((debts || []).filter((d) => (d.dir === 'receber') === (dir === 'receber')), debtLeft);
  return { owe: by('devo'), owed: by('receber') };
}

/* ---------- desejos ---------- */
export const wishDaysLeft = (w, today) => Math.max(0, daysBetween(today, addDays(w.added, Number(w.wait) || 0)));

/* ---------- investimentos ---------- */
export function investByType(list) {
  const map = new Map();
  (list || []).forEach((i) => map.set(i.type, [...(map.get(i.type) || []), i]));
  return [...map].map(([type, items]) => ({ type, items, total: sumOf(items, (i) => cents(i.value)) })).sort((a, b) => b.total - a.total);
}

/** Juros compostos com aporte no fim de cada mês; taxa em % ao ano. Valores em reais, resultado em centavos. */
export function compound({ start = 0, monthly = 0, rate = 0, years = 0 }) {
  const n = Math.round((Number(years) || 0) * 12);
  const i = (1 + (Number(rate) || 0) / 100) ** (1 / 12) - 1;
  const grow = (1 + i) ** n;
  const total = Math.round(cents(start) * grow + cents(monthly) * (i ? (grow - 1) / i : n));
  const put = cents(start) + cents(monthly) * n;
  return { total, put, interest: total - put };
}

/* ---------- ano ---------- */
/** Um item por mês com movimento; o ano atual vai até o mês de hoje. */
export function yearSummary(src, year, today) {
  const rows = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
    .filter((m) => m <= today.slice(0, 7))
    .map((month) => { const { income, spent, balance } = flowTotals(monthFlows(src, month)); return { month, income, spent, balance }; })
    .filter((r) => r.income || r.spent);
  const income = sumOf(rows, (r) => r.income);
  const spent = sumOf(rows, (r) => r.spent);
  return { rows, income, spent, balance: income - spent };
}

/* ---------- tela inicial e agenda ---------- */
/** Contas de exemplo que vêm com o app e nunca foram usadas não viram pendência do dia. */
const SAMPLES = { sb1: 'Plataforma de Cursos|99.9|10', sb2: 'Música / Streaming|21.9|15' };
export const isSampleBill = (s) => SAMPLES[s.id] === `${s.name}|${Number(s.price)}|${s.day}` && !Object.keys(s.paid || {}).length;

/** Contas de hoje ou atrasadas, e as que foram pagas hoje depois de vencer. */
export function dueNow(subs, today) {
  return billsNow((subs || []).filter((s) => !isSampleBill(s)), today).filter((r) => r.due <= today && (!r.paidOn || r.paidOn === today));
}

export function todayBills(subs, today) {
  const due = dueNow(subs, today);
  const item = (r) => ({
    id: r.key, title: `Pagar ${r.sub.name}`, sub: `${fmtCents(r.amount)}${r.days < 0 ? ` · venceu há ${-r.days}d` : ''}`, done: !!r.paidOn, open: false
  });
  if (due.length <= 3) return due.map(item);
  const rest = due.slice(2);
  const paid = rest.filter((r) => r.paidOn).length;
  return [...due.slice(0, 2).map(item), {
    id: 'resto', title: `Mais ${rest.length} contas para pagar`, sub: `${paid}/${rest.length} · ${fmtCents(sumOf(rest, (r) => r.amount))}`,
    part: paid / rest.length, done: paid === rest.length, open: true
  }];
}

/** Só o que buildAgenda não traz: dívida com data, próxima parcela (a primeira é a própria compra) e conta do mês passado em aberto. */
export function agendaExtra(src, today) {
  const debts = (src.debts || []).filter((d) => isIso(d.date) && debtLeft(d) > 0)
    .map((d) => ({ id: d.id, date: d.date, title: d.dir === 'receber' ? `Receber de ${d.name}` : `Pagar ${d.name}`, amount: debtLeft(d) / 100, remind: true }));
  const next = new Map();
  (src.entries || []).filter((e) => e.parc && e.date >= today && e.parc.n > 1).forEach((e) => {
    const cur = next.get(e.parc.g);
    if (!cur || e.date < cur.date) next.set(e.parc.g, e);
  });
  const parcels = [...next.values()].map((e) => ({ id: e.id, date: e.date, title: `${e.label || e.category} (parcela ${e.parc.n} de ${e.parc.of})`, amount: Number(e.amount) || 0 }));
  const late = billsNow(src.subs, today).filter((r) => r.prev && !r.paidOn).map((r) => ({ id: r.key, date: r.due, title: r.sub.name, amount: r.amount / 100 }));
  return [...debts, ...parcels, ...late];
}
