/** Estudos: contas puras (sem DOM nem state) de cartões, provas, revisões datadas e "como estudar agora". */
import { addDays, daysBetween } from '../lifeModel.js';

export const DAILY_LIMIT = 20;
export const NEAR_DAYS = 7;
const MAX_IVL = 365;
const REVIEW_WINDOW = 10; // a revisão da prova cabe nos últimos dias, não em um mês inteiro
const round2 = (n) => Math.round(n * 100) / 100;

/* ==================== CARTÕES ==================== */
export const newCard = (today, data) => ({ front: '', back: '', sid: '', ...data, due: today, ivl: 0, ease: 2.5, last: '' });

/**
 * Próximo estado do cartão (SM-2 simplificado). `grade`: 'errei' | 'dificil' | 'bom'.
 * Uma nota por dia vale para a agenda: repetir no mesmo dia, ou treinar antes da hora, não estica o
 * intervalo. Errar antes da hora traz o cartão para amanhã.
 * `examDate`: prova da matéria. O cartão que só voltaria depois dela volta na véspera.
 */
export function gradeCard(card, grade, today, examDate = '') {
  const ivl = Number(card.ivl) || 0;
  const ease = Number(card.ease) || 2.5;
  const tomorrow = addDays(today, 1);
  if (card.last === today) return { ...card };
  const early = card.due > today;
  if (grade === 'errei') {
    if (early && card.due <= tomorrow) return { ...card };
    return { ...card, ivl: 1, ease: round2(Math.max(1.3, ease - 0.2)), due: tomorrow, last: early ? card.last : today };
  }
  if (early) return { ...card };
  let next;
  if (grade === 'dificil') next = ivl < 1 ? 1 : Math.max(ivl + 1, Math.round(ivl * 1.2));
  else next = ivl < 1 ? 2 : Math.max(ivl + 2, Math.round(ivl * ease));
  next = Math.min(MAX_IVL, next);
  const eve = examDate ? daysBetween(today, examDate) - 1 : 0;
  if (eve > 0) next = Math.min(next, eve);
  return { ...card, ivl: next, ease: grade === 'dificil' ? round2(Math.max(1.3, ease - 0.15)) : ease, due: addDays(today, next), last: today };
}

export const reviewedToday = (cards, today) => (cards || []).filter((c) => c.last === today).length;

/** Fila de hoje, já cortada no limite. Matérias em `first` (prova perto) entram antes; o resto espera sem cobrança. */
export function dueQueue(cards, today, limit = DAILY_LIMIT, first = []) {
  const room = Math.max(0, limit - reviewedToday(cards, today));
  const rank = (c) => (first.includes(c.sid) ? 0 : 1);
  return (cards || [])
    .filter((c) => c.last !== today && c.due <= today)
    .sort((a, b) => rank(a) - rank(b) || (a.ivl ? 0 : 1) - (b.ivl ? 0 : 1) || a.due.localeCompare(b.due))
    .slice(0, room);
}

/** "frente ; verso" por linha (tabulação também vale, para colar de planilha). `rest` = linhas que não deram certo. */
export function parseCards(text) {
  const ok = [];
  const rest = [];
  String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const cut = line.search(/[;\t]/);
    const front = cut < 0 ? '' : line.slice(0, cut).trim();
    const back = cut < 0 ? '' : line.slice(cut + 1).trim();
    if (front && back) ok.push({ front, back });
    else rest.push(line);
  });
  return { ok, rest };
}

/* ==================== PROVAS E ENTREGAS ==================== */
export const examTitle = (exam, subject) => (subject ? `${exam.type} de ${subject}` : exam.type);

/** Em aberto, por data. Prova que passou sai sozinha; entrega só sai quando é marcada. */
export function openExams(exams, today) {
  return (exams || [])
    .filter((e) => !e.done && (e.date >= today || e.type === 'Entrega'))
    .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}

export const nearExams = (exams, today, days = NEAR_DAYS) => openExams(exams, today).filter((e) => daysBetween(today, e.date) <= days);

/** `n` datas espalhadas de hoje até a véspera (no máximo os últimos 10 dias); a última cai na véspera. */
export function spreadDates(n, examDate, today) {
  const span = Math.min(REVIEW_WINDOW, daysBetween(today, examDate));
  if (span <= 0 || n <= 0) return [];
  const start = addDays(examDate, -span);
  return Array.from({ length: n }, (_, i) => addDays(start, n === 1 ? span - 1 : Math.round((i * (span - 1)) / (n - 1))));
}

export const splitTopics = (text) => String(text || '').split(/[\n;,]+/).map((t) => t.trim()).filter(Boolean);

/** Lista curta de revisões datadas: [{ title, date }]. Os assuntos se juntam se houver mais assunto que dia. */
export function planReviews(exam, today) {
  const span = Math.min(REVIEW_WINDOW, daysBetween(today, exam.date));
  if (span <= 0) return [];
  const topics = splitTopics(exam.topics);
  if (!topics.length) {
    const n = Math.min(3, span);
    return spreadDates(n, exam.date, today).map((date, i) => ({ date, title: n > 1 ? `Revisão ${i + 1} de ${n}` : 'Revisão geral' }));
  }
  const slots = Math.min(topics.length, Math.max(1, span - 1), 6);
  const groups = Array.from({ length: slots }, (_, i) => topics.slice(Math.round((i * topics.length) / slots), Math.round(((i + 1) * topics.length) / slots)).join(', '));
  const titles = span > 1 ? [...groups, 'Revisão geral'] : groups;
  return spreadDates(titles.length, exam.date, today).map((date, i) => ({ date, title: titles[i] }));
}

/** Revisões que pedem atenção hoje (a que ficou para trás anda junto) mais as feitas hoje. Prova passada não cobra. */
export function reviewsOn(reviews, exams, today) {
  const open = new Set(openExams(exams, today).filter((e) => e.date >= today).map((e) => e.id));
  return (reviews || []).filter((r) => (r.done ? r.done === today : r.date <= today && open.has(r.examId)));
}

/* ==================== COMO ESTUDAR AGORA ==================== */
/**
 * Uma recomendação só, em ordem de urgência: cansaço, prova perto, cartões do dia, assunto novo, foco.
 * ctx: { tired, exam: { title, sid, days, cards }, due, subject: { name, unfinished } }
 */
export function suggestStudy({ tired = false, exam = null, due = 0, subject = null } = {}) {
  if (tired) return { kind: 'curto', text: 'Pouca energia: só 10 minutos' };
  if (exam) {
    const when = exam.days <= 0 ? 'hoje' : exam.days === 1 ? 'amanhã' : `em ${exam.days} dias`;
    return exam.cards ? { kind: 'cartoes-prova', text: `${exam.title} ${when}: revisar cartões` } : { kind: 'explicar', text: `${exam.title} ${when}: explicar sem olhar` };
  }
  if (due) return { kind: 'cartoes', text: due === 1 ? 'Revisar 1 cartão' : `Revisar ${due} cartões` };
  if (subject?.unfinished) return { kind: 'ler', text: `${subject.name}: ler 15 min e explicar` };
  return { kind: 'foco', text: subject ? `${subject.name}: 25 min de foco` : '25 min de foco' };
}
