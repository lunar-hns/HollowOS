/** Vida: contas puras sobre datas (eventos, aniversários, documentos, contas). Sem DOM, testável. */
import { isSampleBill } from './models/dinheiro.js';

const pad = (n) => String(n).padStart(2, '0');
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export function daysBetween(fromIso, toIso) {
  return Math.round((new Date(`${toIso}T12:00:00`) - new Date(`${fromIso}T12:00:00`)) / 86400000);
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Próxima vez que o dia/mês acontece, a partir de hoje (29/02 vira 28/02 fora de ano bissexto). */
export function nextYearly(iso, today) {
  if (!isIso(iso)) return '';
  const [, mm, dd] = iso.split('-');
  const inYear = (y) => (mm === '02' && dd === '29' && new Date(y, 1, 29).getMonth() !== 1 ? `${y}-02-28` : `${y}-${mm}-${dd}`);
  const year = Number(today.slice(0, 4));
  return inYear(year) >= today ? inYear(year) : inYear(year + 1);
}

/** Data que vale para o evento: a que repete todo ano anda sozinha para a próxima. */
export function eventDate(ev, today) {
  if (!isIso(ev?.date)) return '';
  return ev.repeat === 'ano' && ev.date < today ? nextYearly(ev.date, today) : ev.date;
}

export function countdownLabel(days) {
  if (days === -1) return 'ontem';
  if (days < 0) return `há ${-days} dias`;
  if (days === 0) return 'hoje';
  if (days === 1) return 'amanhã';
  return `em ${days} dias`;
}

/** Dias desde a última conversa além do combinado (0 = em dia). */
export function contactOverdue(person, today) {
  const every = Number(person?.everyDays) || 0;
  if (!every) return 0;
  if (!isIso(person.lastContact)) return 1;
  return Math.max(0, daysBetween(person.lastContact, today) - every + 1);
}

function nextBill(sub, today) {
  const month = today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const inMonth = (yy, mm) => `${yy}-${pad(mm)}-${pad(Math.min(new Date(yy, mm, 0).getDate(), Math.max(1, Number(sub.day) || 1)))}`;
  if (!sub.paid?.[month]) return inMonth(y, m);
  return m === 12 ? inMonth(y + 1, 1) : inMonth(y, m + 1);
}

/** Tudo que tem data nos próximos `days` dias (mais o que ficou pendente), em ordem. */
export function buildAgenda(src, today, days = 30, extra = []) {
  const v = src.vida || {};
  const out = [];
  const limit = addDays(today, days);
  const push = (date, item) => { if (date && date <= limit) out.push({ date, time: '', ...item }); };

  (v.events || []).forEach((e) => {
    const date = eventDate(e, today);
    if (e.status !== 'Feito' && date >= today) push(date, { time: e.time || '', kind: 'evento', id: e.id, sub: 'eventos', title: e.title });
  });
  (v.people || []).forEach((p) => push(nextYearly(p.birthday, today), { kind: 'aniversario', id: p.id, sub: 'relacoes', title: `Aniversário de ${p.name}` }));
  (v.documents || []).forEach((d) => push(isIso(d.expires) ? d.expires : '', { kind: 'documento', id: d.id, sub: 'documentos', title: `${d.name} vence` }));
  (v.goals || []).forEach((g) => { if (!g.done && isIso(g.deadline)) push(g.deadline, { kind: 'meta', id: g.id, sub: 'metas', title: `Prazo: ${g.title}` }); });
  (src.subs || []).filter((s) => s.using && !isSampleBill(s)).forEach((s) => push(nextBill(s, today), { kind: 'conta', id: s.id, sub: 'dinheiro', title: s.name, amount: Number(s.price) || 0 }));
  // Tarefa marcada para outro dia; a de hoje já está na tela inicial.
  (src.standaloneTasks || []).filter((t) => isIso(t.onlyDate) && t.onlyDate > today)
    .forEach((t) => push(t.onlyDate, { time: t.time || '', kind: 'tarefa', id: t.id, tab: '01', sub: '', title: t.title }));

  extra.forEach((i) => push(i.date, i));
  return out.sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}

/** Entradas, saídas e categorias de um mês ("2026-12"). */
export function monthMoney(entries, month) {
  const list = (entries || []).filter((e) => String(e.date || '').startsWith(month));
  const sum = (type) => list.filter((e) => e.type === type).reduce((n, e) => n + (Number(e.amount) || 0), 0);
  const cats = new Map();
  list.filter((e) => e.type === 'saida').forEach((e) => cats.set(e.category, (cats.get(e.category) || 0) + (Number(e.amount) || 0)));
  const income = sum('entrada');
  const spent = sum('saida');
  return {
    list: [...list].sort((a, b) => b.date.localeCompare(a.date)),
    income, spent, balance: income - spent,
    categories: [...cats].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total)
  };
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Avisos de véspera e do dia para eventos, aniversários, documentos e itens de módulo com `remind: true`. */
export function buildDateReminders(src, today, daysAhead = 7, extra = []) {
  const kinds = new Set(['evento', 'aniversario', 'documento']);
  const muted = new Set((src.vida?.events || []).filter((e) => e.remind === false).map((e) => e.id));
  return buildAgenda(src, today, daysAhead + 1, extra)
    .filter((a) => (kinds.has(a.kind) || a.remind) && a.date >= today && !muted.has(a.id))
    .flatMap((a) => [
      { key: `ev_${a.id}_v`, date: addDays(a.date, -1), hour: 19, minute: 0, title: `Amanhã: ${a.title}`, body: a.time ? `Às ${a.time}` : 'Lembrete da sua Agenda' },
      { key: `ev_${a.id}_d`, date: a.date, hour: 9, minute: 0, title: `Hoje: ${a.title}`, body: a.time ? `Às ${a.time}` : 'Lembrete da sua Agenda' }
    ])
    .filter((r) => r.date >= today);
}

/* ---------- busca ---------- */
/** Texto sem acento e em minúsculas, para comparar. */
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Procura em [{ title, words }]: todas as palavras digitadas precisam aparecer no título ou começar uma palavra de `words`.
 * Vem antes o que começa com a busca, depois o que tem uma palavra que começa com ela, depois o resto.
 */
export function searchItems(items, query, max = 30) {
  const q = plain(query);
  if (!q) return [];
  const parts = q.split(/\s+/);
  const rank = (title) => (title.startsWith(q) ? 0 : ` ${title}`.includes(` ${q}`) ? 1 : title.includes(q) ? 2 : 3);
  return items.flatMap((item, i) => {
    const title = plain(item.title);
    const words = ` ${plain(item.words)}`;
    return title && parts.every((p) => title.includes(p) || words.includes(` ${p}`)) ? [{ item, i, n: rank(title) }] : [];
  }).sort((a, b) => a.n - b.n || a.i - b.i).slice(0, max).map((x) => x.item);
}
