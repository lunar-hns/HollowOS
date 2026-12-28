/** Contas puras de saude (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween } from '../lifeModel.js';

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/* ---------- estoque de remédio ---------- */
/** Com até tantos dias de estoque, o app avisa. */
export const LOW_DAYS = 7;

/**
 * item.stock = { qty, per, log }: `qty` anotado, `per` por tomada, `log` = dias em que foi tomado
 * desde a anotação. O que resta é sempre calculado. Hoje vale `item.taken` (que também muda pela
 * rotina e pelas sessões); os dias passados vêm do log, e cada dia entra uma vez só.
 */
export function newStock(left, per, taken, today) {
  const p = Number(per) || 1;
  return { qty: round((Number(left) || 0) + (taken ? p : 0), 2), per: p, log: taken ? [today] : [] };
}

/** Registra (ou tira) a tomada de um dia. Repetir não conta em dobro. */
export function logDose(item, iso, taken) {
  if (!item?.stock) return;
  const rest = (item.stock.log || []).filter((d) => d !== iso);
  item.stock.log = taken ? [...rest, iso] : rest;
}

/** { left, days, low, ends } ou null sem estoque; `ends` = primeiro dia sem dose. */
export function stockInfo(item, today) {
  const s = item?.stock;
  if (!s) return null;
  const per = Number(s.per) || 1;
  const past = new Set((s.log || []).filter((d) => d !== today)).size;
  const left = Math.max(0, round((Number(s.qty) || 0) - per * (past + (item.taken ? 1 : 0)), 2));
  const days = Math.floor(round(left / per, 4));
  return { left, days, low: days <= LOW_DAYS, ends: addDays(today, days + (item.taken ? 1 : 0)) };
}

/* ---------- água e sono ---------- */
/** Últimos `n` dias; hoje vem do registro vivo. Água em litros, sono em horas. */
export function lastDays(tracker, today, n = 14) {
  return Array.from({ length: n }, (_, i) => {
    const iso = addDays(today, i - n + 1);
    const h = tracker?.history?.[iso] || {};
    const live = iso === today;
    const rawMl = live ? tracker?.waterMl : h.waterMl;
    const rawBlocks = Number(live ? tracker?.waterBlocks : h.water) || 0;
    const hasMl = rawMl !== undefined && rawMl !== null && rawMl !== '';
    let ml = hasMl ? Math.max(0, Number(rawMl) || 0) : rawBlocks * 500;
    if (live && hasMl && Math.floor(rawBlocks) !== Math.floor(ml / 500)) ml = rawBlocks * 500;
    const waterL = round(ml / 1000, 2);
    return {
      iso,
      water: waterL,
      sleep: Number(live ? tracker?.sleepHours : h.sleep) || 0
    };
  });
}

/** Média só dos dias com registro. */
export function average(values) {
  const v = values.filter((x) => x > 0);
  return v.length ? round(v.reduce((a, b) => a + b, 0) / v.length) : 0;
}

/* ---------- cuidados com intervalo ---------- */
export function careInfo(entry, today) {
  const history = entry.history || [];
  const last = history[history.length - 1] || '';
  const done = last === today;
  const before = done ? history[history.length - 2] || '' : last;
  const every = Number(entry.intervalDays) || 1;
  // `left` ignora a marcação de hoje: marcar não faz a linha pular de lugar.
  const left = isIso(before) ? every - daysBetween(before, today) : 0;
  return { done, last, left, never: !last, due: !done && left <= 0 };
}

/* ---------- medidas ---------- */
export const MEASURES = [
  { key: 'weightKg', label: 'Peso', unit: 'kg' },
  { key: 'waistCm', label: 'Cintura', unit: 'cm' },
  { key: 'heightCm', label: 'Altura', unit: 'cm' },
  { key: 'hipCm', label: 'Quadril', unit: 'cm' },
  { key: 'armCm', label: 'Braço', unit: 'cm' },
  { key: 'thighCm', label: 'Coxa', unit: 'cm' },
  { key: 'bodyFatPct', label: 'Gordura', unit: '%' },
  { key: 'muscleKg', label: 'Músculo', unit: 'kg' },
  { key: 'waterPct', label: 'Água corporal', unit: '%' },
  { key: 'visceralFat', label: 'Visceral', unit: '' },
  { key: 'bmr', label: 'Taxa basal', unit: 'kcal' }
];

/** Pontos de uma medida, do mais antigo ao mais novo. */
export function series(list, key) {
  return (list || []).filter((m) => isIso(m.date) && Number(m[key]) > 0)
    .map((m) => ({ iso: m.date, v: Number(m[key]) }))
    .sort((a, b) => a.iso.localeCompare(b.iso));
}

/** Última medida conhecida de um campo ({ iso, v } ou null). */
export const latest = (list, key) => series(list, key).at(-1) || null;

/** Só com peso e altura informados; sem classificação. */
export function bmi(list) {
  const w = latest(list, 'weightKg');
  const h = latest(list, 'heightCm');
  return w && h ? round(w.v / (h.v / 100) ** 2) : null;
}

/** A Dieta usa a primeira da lista: a medição mais nova com peso fica na frente. */
export function sortMeasures(list) {
  const rank = (m) => (Number(m.weightKg) > 0 ? 0 : 1);
  return list.sort((a, b) => rank(a) - rank(b) || String(b.date).localeCompare(String(a.date)));
}

/** Pontos em coordenadas de tela, com o tempo em escala real. */
export function linePoints(points, { w, h, pad }) {
  const vs = points.map((p) => p.v);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const span = points.length ? daysBetween(points[0].iso, points.at(-1).iso) : 0;
  return points.map((p, i) => ({
    ...p,
    x: round(pad + (w - 2 * pad) * (span ? daysBetween(points[0].iso, p.iso) / span : points.length > 1 ? i / (points.length - 1) : 0.5)),
    y: round(max === min ? h / 2 : pad + (h - 2 * pad) * (1 - (p.v - min) / (max - min)))
  }));
}

/* ---------- consultas, exames, vacinas ---------- */
/** Primeiro o que vem (mais perto antes), depois sem data, depois o que passou (mais recente antes). */
export function splitByDate(list, today) {
  const at = (x) => `${x.date || ''}${x.time || ''}`;
  const coming = list.filter((x) => isIso(x.date) && x.date >= today).sort((a, b) => at(a).localeCompare(at(b)));
  const undated = list.filter((x) => !isIso(x.date));
  const past = list.filter((x) => isIso(x.date) && x.date < today).sort((a, b) => at(b).localeCompare(at(a)));
  return { next: [...coming, ...undated], past, coming };
}

const nameKey = (s) => String(s || '').trim().toLowerCase();

/** Próxima dose de cada vacina: vale a do registro mais novo com o mesmo nome. */
export function nextVaccines(list) {
  const last = new Map();
  (list || []).forEach((v) => {
    const cur = last.get(nameKey(v.name));
    if (!cur || String(v.date || '') > String(cur.date || '')) last.set(nameKey(v.name), v);
  });
  return [...last.values()].filter((v) => isIso(v.next)).sort((a, b) => a.next.localeCompare(b.next));
}

/** Consultas, retornos e exames com data: { id, kind, date, time, name, place, done }. */
export function appointments(data) {
  const consults = data.consults || [];
  const out = consults.filter((c) => isIso(c.date)).map((c) => ({ id: c.id, kind: 'Consulta', date: c.date, time: c.time || '', name: c.name, place: c.place || '', done: !!c.done }));
  consults.filter((c) => isIso(c.back)).forEach((c) => {
    // Retorno que já virou uma consulta própria não aparece duas vezes.
    if (consults.some((x) => x.id !== c.id && x.date === c.back && nameKey(x.name) === nameKey(c.name))) return;
    out.push({ id: `${c.id}:r`, kind: 'Retorno', date: c.back, time: '', name: c.name, place: c.place || '', done: !!c.backDone });
  });
  (data.exams || []).filter((e) => isIso(e.date)).forEach((e) => out.push({ id: e.id, kind: 'Exame', date: e.date, time: e.time || '', name: e.name, place: e.place || '', done: !!(e.done || e.result) }));
  return out;
}

export function buildHealthAgenda(data, groups, today) {
  const out = appointments(data).filter((a) => a.date >= today && !a.done)
    .map((a) => ({ id: a.id, date: a.date, time: a.time, title: `${a.kind}: ${a.name}`, remind: true }));
  nextVaccines(data.vaccines).forEach((v) => out.push({ id: v.id, date: v.next, title: `Vacina: ${v.name}`, remind: true }));
  (groups || []).flatMap((g) => g.items || []).forEach((i) => {
    const s = stockInfo(i, today);
    if (s?.low) out.push({ id: `${i.id}:estoque`, date: s.ends, title: `${i.name} acabando`, remind: s.days > 0 });
  });
  return out;
}

/* ---------- ciclo ---------- */
/**
 * Dia do ciclo e estimativa do próximo início, com faixa. Precisa de dois inícios registrados;
 * intervalos fora de 15 a 90 dias ficam de fora (provável registro que faltou).
 */
export function cycleStats(cycles, today) {
  const starts = [...new Set((cycles || []).map((c) => c.start).filter((d) => isIso(d) && d <= today))].sort();
  const last = starts.at(-1);
  const gaps = starts.slice(1).map((d, i) => daysBetween(starts[i], d)).filter((n) => n >= 15 && n <= 90).slice(-6);
  const day = last && daysBetween(last, today) < 90 ? daysBetween(last, today) + 1 : 0;
  if (!gaps.length) return { day, avg: 0, from: '', to: '' };
  const avg = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
  const spread = Math.max(gaps.length < 3 ? 4 : 2, Math.ceil((Math.max(...gaps) - Math.min(...gaps)) / 2));
  const mid = addDays(last, avg);
  return { day, avg, from: addDays(mid, -spread), to: addDays(mid, spread) };
}

/** Número para discar: só dígitos e o + do começo. */
export function dialNumber(phone) {
  const raw = String(phone || '').trim();
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 3 ? (raw.startsWith('+') ? '+' : '') + digits : '';
}
