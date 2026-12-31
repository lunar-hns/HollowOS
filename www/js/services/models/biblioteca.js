/** Contas puras da Biblioteca (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween } from '../lifeModel.js';

export const TYPES = ['Livro', 'Filme', 'Série', 'Anime', 'Mangá', 'Jogo'];
/** Valor guardado (o mesmo de sempre) e o nome que aparece na tela. */
export const STATUS = [
  { id: 'Consumindo', label: 'Em andamento' },
  { id: 'Na fila', label: 'Na fila' },
  { id: 'Concluído', label: 'Terminado' },
  { id: 'Pausado', label: 'Pausado' }
];
export const statusLabel = (id) => STATUS.find((s) => s.id === id)?.label || id || '';

/** Medidas: [singular, plural, quanto o botão avança]. */
const UNITS = {
  'pág': ['página', 'páginas', 10],
  cap: ['capítulo', 'capítulos', 1],
  ep: ['episódio', 'episódios', 1],
  h: ['hora', 'horas', 1],
  filme: ['filme', 'filmes', 1]
};
export const UNIT_IDS = Object.keys(UNITS);
export const defaultUnit = (type) => ({ Livro: 'pág', Mangá: 'cap', Filme: 'filme', Jogo: 'h' })[type] || 'ep';
export const unitName = (unit, n = 2) => (UNITS[unit] ? UNITS[unit][n === 1 ? 0 : 1] : unit || '');
export const stepOf = (item) => UNITS[item.unit]?.[2] || 1;

const int = (v) => Math.max(0, Number(v) || 0);
/** Filme e tudo que termina de uma vez só: não tem "página atual". */
export const isOneShot = (item) => item.type === 'Filme' && int(item.total) <= 1;

/** "120 de 300 páginas", "8 episódios" ou o estado. */
export function progressText(item) {
  if (isOneShot(item)) return statusLabel(item.status);
  const done = int(item.progress);
  const total = int(item.total);
  if (total) return `${done} de ${total} ${unitName(item.unit, total)}`;
  return done ? `${done} ${unitName(item.unit, done)}` : statusLabel(item.status);
}

export const stepLabel = (item) => (isOneShot(item) ? 'Terminei' : `+${stepOf(item)} ${unitName(item.unit, stepOf(item))}`);

export function percent(item) {
  if (item.status === 'Concluído') return 100;
  const total = int(item.total);
  return total ? Math.min(100, Math.round((int(item.progress) / total) * 100)) : 0;
}

const KEEP_DAYS = 60;
/** Anota quanto andou no dia (para o ritmo e a leitura diária). Guarda só os últimos dias. */
function logDay(item, delta, today) {
  const days = { ...(item.days || {}) };
  const n = int(days[today]) + delta;
  if (n > 0) days[today] = n; else delete days[today];
  const from = addDays(today, -KEEP_DAYS);
  Object.keys(days).forEach((d) => { if (d < from) delete days[d]; });
  item.days = days;
}

/** Muda o estado. Terminar completa o progresso e guarda a data; sair de "terminado" tira a data. */
export function setStatus(item, status, today) {
  if (status === item.status) return;
  item.status = status;
  if (status === 'Concluído') {
    if (int(item.total)) item.progress = int(item.total);
    item.finishedAt = today;
  } else item.finishedAt = '';
}

/** Leva o progresso para `value`. Devolve true quando terminou agora. */
export function setProgress(item, value, today) {
  const before = int(item.progress);
  const total = int(item.total);
  const next = total ? Math.min(total, int(value)) : int(value);
  const wasDone = item.status === 'Concluído';
  item.progress = next;
  if (next !== before) logDay(item, next - before, today);
  if (total && next >= total) {
    if (!wasDone) setStatus(item, 'Concluído', today);
    return !wasDone;
  }
  // Voltar um terminado com total reabre; avançar algo da fila começa. Sem total, terminado continua terminado.
  if (next < before ? wasDone && total : next > before && !wasDone && item.status !== 'Consumindo') setStatus(item, 'Consumindo', today);
  return false;
}

/**
 * Previsão de término pelo ritmo das últimas duas semanas (precisa de 2 dias com registro).
 * Sem ritmo ainda, `perDay` (leitura diária ligada) serve de base. Devolve a data ou ''.
 */
export function forecast(item, today, perDay = 0) {
  const left = int(item.total) - int(item.progress);
  if (!int(item.total) || left <= 0 || item.status !== 'Consumindo') return '';
  const from = addDays(today, -13);
  const days = Object.keys(item.days || {}).filter((d) => d >= from && d <= today).sort();
  let pace = Number(perDay) || 0;
  if (days.length >= 2) pace = days.reduce((n, d) => n + int(item.days[d]), 0) / (daysBetween(days[0], today) + 1);
  if (!pace) return '';
  const need = Math.ceil(left / pace);
  return need > 730 ? '' : addDays(today, need);
}

/** Em andamento, do mexido mais recentemente para o mais antigo. */
export function inProgress(items) {
  const last = (i) => Object.keys(i.days || {}).sort().pop() || '';
  return (items || []).filter((i) => i.status === 'Consumindo').sort((a, b) => last(b).localeCompare(last(a)));
}

/** Páginas lidas no dia, somando tudo que é medido em páginas. */
export const pagesOn = (items, iso) => (items || []).reduce((n, i) => n + (i.unit === 'pág' ? int(i.days?.[iso]) : 0), 0);

export function readingToday(items, data, today) {
  const goal = int(data.pagesPerDay);
  if (!goal) return null;
  const pages = pagesOn(items, today);
  const done = pages >= goal || data.readDone === today;
  return { goal, pages, done, part: done ? 1 : pages / goal };
}

/** Terminados no ano, por tipo; `undated` = terminados sem data, que não entram na conta. */
export function yearCount(items, year) {
  const done = (items || []).filter((i) => i.status === 'Concluído');
  const of = (type) => done.filter((i) => i.type === type && String(i.finishedAt || '').startsWith(String(year))).length;
  return { Livro: of('Livro'), Filme: of('Filme'), undated: done.filter((i) => (i.type === 'Livro' || i.type === 'Filme') && !i.finishedAt).length };
}

/** Emprestados em aberto (o que tem prazo primeiro) e os já devolvidos. */
export function splitLoans(loans) {
  const list = loans || [];
  return {
    open: list.filter((l) => !l.returned).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')),
    back: list.filter((l) => l.returned).sort((a, b) => b.returned.localeCompare(a.returned))
  };
}

export const loanTitle = (l) => (l.dir === 'in' ? `Devolver ${l.title} para ${l.who}` : `Pegar ${l.title} de volta com ${l.who}`);

export function loanAgenda(loans, today, days) {
  const limit = addDays(today, days);
  return splitLoans(loans).open.filter((l) => l.due && l.due <= limit).map((l) => ({ id: l.id, date: l.due, title: loanTitle(l), remind: true }));
}

/** Uma citação por dia; `offset` avança com o botão "Outra". */
export function pickQuote(quotes, today, offset = 0) {
  if (!quotes?.length) return null;
  const day = daysBetween('2020-01-01', today);
  return quotes[(((day + offset) % quotes.length) + quotes.length) % quotes.length];
}

const sameTitle = (a, b) => a.type === b.type && String(a.title).trim().toLowerCase() === String(b.title).trim().toLowerCase();

/**
 * Junta o que veio de fora sem perder nada: o que já existe (mesmo id, link ou título) é atualizado e
 * mantém sino, datas, ritmo e notas; o resto entra como novo. Devolve { items, added }.
 */
export function mergeImport(existing, imported) {
  const items = [...(existing || [])];
  const fresh = [];
  let updated = 0;
  (imported || []).forEach((n) => {
    // Dois links diferentes da mesma fonte são obras diferentes com o mesmo nome (refilmagens).
    const match = (i) => i.id === n.id || (n.url && i.url === n.url) || (sameTitle(i, n) && !(n.url && i.url && i.source === n.source));
    const at = items.findIndex(match);
    if (at < 0) { if (!fresh.some(match)) fresh.push(n); return; }
    const old = items[at];
    const ahead = int(old.progress) > int(n.progress) || old.status === 'Concluído';
    const next = {
      ...n, ...old,
      externalId: old.externalId || n.externalId || '',
      total: int(n.total) || int(old.total),
      progress: ahead ? old.progress : n.progress,
      status: ahead ? old.status : n.status,
      rating: int(old.rating) || int(n.rating),
      finishedAt: old.finishedAt || n.finishedAt || '',
      coverUrl: old.coverUrl || n.coverUrl || '',
      url: old.url || n.url || ''
    };
    if (
      next.progress !== old.progress ||
      next.status !== old.status ||
      next.rating !== old.rating ||
      next.coverUrl !== old.coverUrl
    ) {
      updated += 1;
    }
    items[at] = next;
  });
  return { items: [...fresh, ...items], added: fresh.length, updated };
}
