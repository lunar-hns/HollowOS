/** Contas puras de autocuidado (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween } from '../lifeModel.js';

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export const HAIR = ['Lavar o cabelo', 'Hidratar o cabelo', 'Nutrir o cabelo', 'Reconstruir o cabelo'];
export const STEP_TURNS = ['manha', 'dia', 'noite', 'ambos'];
export const CARE_TURNS = ['qualquer', 'manha', 'dia', 'noite', 'ambos'];
export const TURN_LABELS = {
  qualquer: 'Qualquer hora',
  manha: 'Manhã',
  dia: 'Dia',
  noite: 'Noite',
  ambos: 'Manhã e Noite'
};
export const TURN_MODELS = {
  manha: ['Lavar o rosto', 'Hidratante', 'Protetor solar'],
  noite: ['Lavar o rosto', 'Hidratante', 'Protetor labial']
};

export const normalizeStepTurn = (turn) => (STEP_TURNS.includes(turn) ? turn : 'manha');
export const normalizeCareTurn = (turn) => (CARE_TURNS.includes(turn) ? turn : 'qualquer');

export const weekdayOf = (iso) => WEEK[new Date(`${iso}T12:00:00`).getDay()];
export const activeOn = (item, iso) => !item.days?.length || item.days.includes(weekdayOf(iso));

/** Das 4h às 15h é manhã; o resto do dia já olha para a noite. */
export const currentTurn = (hour) => (hour >= 4 && hour < 15 ? 'manha' : 'noite');

/** Indica se um passo pertence ao bloco visual de Manhã/Dia ou Noite. */
export function stepAppliesToTurn(step, turn) {
  const t = normalizeStepTurn(step?.turn);
  if (turn === 'noite') return t === 'noite' || t === 'ambos';
  return t === 'manha' || t === 'dia' || t === 'ambos';
}

/** Chave de marcação no log diário: passos de "ambos" têm check independente por turno. */
export function stepLogKey(step, turn = '') {
  if (normalizeStepTurn(step?.turn) === 'ambos' && (turn === 'manha' || turn === 'noite')) {
    return `${step.id}@${turn}`;
  }
  return String(step?.id || '');
}

/** Verifica se o passo já foi marcado hoje (respeitando turno quando `turn === 'ambos'`). */
export function isStepDone(step, marked, turn = '') {
  const set = marked instanceof Set ? marked : new Set(marked || []);
  if (!step) return false;
  if (normalizeStepTurn(step.turn) === 'ambos') {
    if (turn === 'manha' || turn === 'noite') {
      return set.has(`${step.id}@${turn}`) || set.has(step.id);
    }
    return set.has(`${step.id}@manha`) && set.has(`${step.id}@noite`);
  }
  return set.has(step.id);
}

/**
 * Filtro estrito por turno:
 * - Retorna `true` se compatível, `false` se pertence a outro turno, ou `null` se o item não declarou turno.
 */
export function shiftMatches(itemShift, targetShift) {
  if (!targetShift || targetShift === 'any' || targetShift === 'all') return true;
  const s = String(itemShift || '').trim().toLowerCase();
  if (!s || s === 'any' || s === 'qualquer') return null;
  if (s === 'ambos') return true;
  if (targetShift === 'manha') return s === 'manha' || s === 'dia';
  if (targetShift === 'tarde') return s === 'tarde' || s === 'dia';
  if (targetShift === 'dia') return s === 'manha' || s === 'dia' || s === 'tarde';
  if (targetShift === 'noite') return s === 'noite';
  return false;
}

/** Passos do turno que valem no dia: { list, done, total }. */
export function turnProgress(steps, log, turn, iso) {
  const list = (steps || []).filter((s) => stepAppliesToTurn(s, turn) && activeOn(s, iso));
  const marked = new Set(log?.[iso] || []);
  return { list, done: list.filter((s) => isStepDone(s, marked, turn)).length, total: list.length };
}

/** Leva o passo para a posição `pos` (1 = primeiro) dentro do turno dele, sem mexer no outro turno. */
export function moveStep(steps, step, pos) {
  const mine = steps.filter((s) => s.turn === step.turn && s !== step);
  mine.splice(Math.max(0, Math.min(mine.length, pos - 1)), 0, step);
  const rest = steps.filter((s) => s.turn !== step.turn);
  steps.splice(0, steps.length, ...rest, ...mine);
}

export const lastDone = (care) => care.history?.[care.history.length - 1] || '';

/** Próxima data de um cuidado: dias da semana ganham do intervalo; sem histórico vale `start` ou hoje. */
export function nextCare(care, today) {
  const last = lastDone(care);
  if (care.days?.length) {
    let d = last >= today ? addDays(last, 1) : today;
    for (let i = 0; i < 7 && !care.days.includes(weekdayOf(d)); i++) d = addDays(d, 1);
    return d;
  }
  if (isIso(last)) return addDays(last, Math.max(1, Number(care.every ?? care.intervalDays) || 1));
  return isIso(care.start) ? care.start : today;
}

/** { done, due, next, left }: `due` = é de hoje (ou ficou para hoje) e ainda não foi feito. */
export function careState(care, today) {
  const done = lastDone(care) === today;
  const next = nextCare(care, today);
  return { done, next, due: !done && next <= today, left: daysBetween(today, next) };
}

/** Os cuidados do dia, contando os já feitos hoje. */
export const caresToday = (cares, today) => (cares || []).filter((c) => { const s = careState(c, today); return s.due || s.done; });

export const sortCares = (cares, today) => [...(cares || [])].sort((a, b) => nextCare(a, today).localeCompare(nextCare(b, today)) || a.name.localeCompare(b.name));

/** De quanto em quanto tempo, em dias (para deixar o que é quase diário fora da agenda). */
export const careGap = (c) => (c.days?.length ? 7 / c.days.length : Number(c.every ?? c.intervalDays) || 1);

/** Marca ou desmarca o cuidado no dia. Devolve se ficou feito. */
export function toggleCare(care, today) {
  if (!Array.isArray(care.history)) care.history = [];
  if (lastDone(care) === today) { care.history.pop(); return false; }
  care.history.push(today);
  return true;
}

/** Corrige a última vez pelo formulário, sem apagar o histórico anterior. */
export function withLast(history, last) {
  const list = Array.isArray(history) ? history : [];
  if ((list[list.length - 1] || '') === last) return list;
  const before = list.slice(0, -1);
  return last ? [...before.filter((d) => d < last), last] : before;
}

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const end = new Date(y, m - 1 + n + 1, 0);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d, end.getDate())).padStart(2, '0')}`;
}

/** Validade real: a que vier antes entre a da embalagem e a de depois de aberto. */
export function productExpires(p) {
  const opened = isIso(p.opened) && Number(p.months) > 0 ? addMonths(p.opened, Number(p.months)) : '';
  return [opened, isIso(p.expires) ? p.expires : ''].filter(Boolean).sort()[0] || '';
}

/** Contagem dos registros de pele dos últimos 30 dias: [['Bem', 12], …]. */
export function skinSummary(skin, today) {
  const from = addDays(today, -29);
  const n = {};
  Object.entries(skin || {}).forEach(([d, v]) => { if (v && d >= from && d <= today) n[v] = (n[v] || 0) + 1; });
  return Object.entries(n).sort((a, b) => b[1] - a[1]);
}
