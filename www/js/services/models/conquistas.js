/**
 * Contas puras das Conquistas (sem DOM nem state): testáveis em tests/unit.
 *
 * Cada medalha olha para uma medida { n, at }: `n` é quanto já foi e `at(alvo)` a data em que o alvo foi
 * alcançado ('' quando o dado não guarda data). Peso, comida e remédio ficam de fora de propósito.
 */
import { daysBetween } from '../lifeModel.js';
import { flowTotals, monthFlows } from './dinheiro.js';

const WATER_FULL = 6; // copos de 500 ml, a mesma meta da tela inicial
const GOOD_SLEEP = 7;
const ACTIVE_SCORE = 25; // a mesma linha da sequência em Dados
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/* ---------- medidas ---------- */
const byDates = (dates) => ({ n: dates.length, at: (t) => dates[t - 1] || '' });
const plain = (n) => ({ n, at: () => '' });
/** Soma ao longo do tempo: [[data, quanto]]. */
function bySum(pairs) {
  return { n: pairs.reduce((s, [, v]) => s + v, 0), at: (t) => { let s = 0; return pairs.find(([, v]) => (s += v) >= t)?.[0] || ''; } };
}
/** Maior sequência que já aconteceu (não a atual). */
export function bestRun(dates) {
  const ends = {};
  let run = 0;
  let best = 0;
  dates.forEach((d, i) => {
    run = i && daysBetween(dates[i - 1], d) === 1 ? run + 1 : 1;
    if (run > best) { best = run; ends[run] = d; }
  });
  return { n: best, at: (t) => ends[t] || '' };
}
/** Mês com mais dias da lista. */
function bestMonth(dates) {
  const by = new Map();
  dates.forEach((d) => by.set(d.slice(0, 7), [...(by.get(d.slice(0, 7)) || []), d]));
  const months = [...by.values()];
  return { n: Math.max(0, ...months.map((m) => m.length)), at: (t) => months.find((m) => m.length >= t)?.[t - 1] || '' };
}

const moneySrc = (s) => ({ subs: list(s.subs), entries: list(s.vida?.money?.entries), repeats: list(s.mods?.dinheiro?.repeats), debts: list(s.mods?.dinheiro?.debts) });

/** Meses fechados que terminaram dentro do limite, com pelo menos 5 gastos anotados. */
function monthsInBudget(s, today) {
  const budget = Number(s.vida?.money?.budget) || 0;
  if (!budget) return [];
  const src = moneySrc(s);
  const count = new Map();
  src.entries.forEach((e) => { if (e.type === 'saida' && isIso(e.date)) count.set(e.date.slice(0, 7), (count.get(e.date.slice(0, 7)) || 0) + 1); });
  return [...count].filter(([m, n]) => m < today.slice(0, 7) && n >= 5 && flowTotals(monthFlows(src, m)).spent <= budget * 100).map(([m]) => m).sort();
}

const BODY_GOAL = /\b(kg|quilos?|peso|emagrec\w*|calorias?|gordura|dieta)\b/i;

/**
 * Tudo que as medalhas e a página precisam, numa passada só.
 * `score(iso)` = % do dia (dados.js); `habits(iso)` = quantos hábitos foram marcados.
 */
export function collect(s, today, score) {
  const history = obj(s.tracker?.history);
  const days = Object.keys(history).filter((d) => isIso(d) && d <= today).sort();
  const full = days.filter((d) => score(d) >= 100);
  const well = obj(s.vida?.wellness);
  const wellDays = Object.keys(well).filter((d) => isIso(d) && d <= today).sort();
  const books = list(s.vida?.mediaItems).filter((i) => i.type === 'Livro' && i.status === 'Concluído' && isIso(i.finishedAt)).map((i) => i.finishedAt).sort();
  const casa = obj(s.mods?.casa);
  const steps = [
    ...list(s.projects).flatMap((p) => list(p.milestones)).flatMap((m) => list(m.tasks)),
    ...list(s.standaloneTasks),
    ...list(s.mods?.carreira?.tasks).map((t) => ({ done: t.done, completedDate: t.doneOn }))
  ].filter((t) => t.done && isIso(t.completedDate)).map((t) => t.completedDate).sort();
  const back = full.filter((d, i) => i && daysBetween(full[i - 1], d) > 7);
  return {
    full, books,
    m: {
      full: byDates(full),
      month: bestMonth(full),
      active: byDates(days.filter((d) => score(d) >= ACTIVE_SCORE)),
      back: byDates(back),
      review: byDates(list(s.weeklyReviews).map((r) => String(r.savedAt || r.week || '').slice(0, 10)).sort()),
      run: bestRun(full),
      workout: byDates(days.filter((d) => history[d]?.workout)),
      move: bySum(wellDays.map((d) => [d, Number(well[d]?.moveMin) || 0])),
      sleep: byDates(days.filter((d) => Number(history[d]?.sleep) >= GOOD_SLEEP)),
      water: byDates(days.filter((d) => Number(history[d]?.water) >= WATER_FULL)),
      habit: bySum(wellDays.map((d) => [d, Array.isArray(well[d]?.habits) ? well[d].habits.length : 0])),
      bill: byDates(list(s.subs).flatMap((x) => Object.values(obj(x.paid))).filter(isIso).sort()),
      entry: byDates(list(s.vida?.money?.entries).map((e) => e.date).filter((d) => isIso(d) && d <= today).sort()),
      held: byDates(list(s.impulseHistory).map((x) => x.date).filter(isIso).sort()),
      budget: byDates(monthsInBudget(s, today).map((m) => monthGrid([], m, today).days.pop().iso)),
      chore: plain(list(casa.chores).reduce((n, c) => n + (Number(c.turn) || 0), 0)),
      letgo: plain(list(casa.letgo).filter((x) => x.done).length),
      goal: plain(list(s.vida?.goals).filter((g) => g.done && !BODY_GOAL.test(`${g.title || ''} ${g.unit || ''}`)).length),
      book: byDates(books),
      study: byDates(days.filter((d) => history[d]?.study)),
      step: byDates(steps)
    }
  };
}

/* ---------- medalhas ---------- */
export const FAMILIES = [
  { id: 'dia', label: 'Dia completo' },
  { id: 'const', label: 'Constância' },
  { id: 'corpo', label: 'Corpo' },
  { id: 'casa', label: 'Casa e dinheiro' },
  { id: 'crescer', label: 'Crescer' }
];

/** [id, família, nome, medida, alvo, singular, plural] */
export const MEDALS = [
  ['dia1', 'dia', 'Primeira luz', 'full', 1, 'dia completo', 'dias completos'],
  ['dia5', 'dia', 'Mão cheia', 'full', 5, 'dia completo', 'dias completos'],
  ['dia15', 'dia', 'Ondas', 'full', 15, 'dia completo', 'dias completos'],
  ['dia50', 'dia', 'Florada', 'full', 50, 'dia completo', 'dias completos'],
  ['dia100', 'dia', 'Meio-dia', 'full', 100, 'dia completo', 'dias completos'],
  ['mes10', 'dia', 'Mês aceso', 'month', 10, 'dia completo no mesmo mês', 'dias completos no mesmo mês'],

  ['ativo30', 'const', 'Camadas', 'active', 30, 'dia com 25% ou mais', 'dias com 25% ou mais'],
  ['ativo180', 'const', 'Serra', 'active', 180, 'dia com 25% ou mais', 'dias com 25% ou mais'],
  ['volta', 'const', 'De volta', 'back', 1, 'dia completo depois de uma pausa', 'dias completos depois de uma pausa'],
  ['revisao4', 'const', 'Olhar para trás', 'review', 4, 'revisão da semana', 'revisões da semana'],
  ['fio3', 'const', 'Fio', 'run', 3, 'dia completo seguido', 'dias completos seguidos'],
  ['fio7', 'const', 'Semana inteira', 'run', 7, 'dia completo seguido', 'dias completos seguidos'],

  ['treino5', 'corpo', 'Aquecimento', 'workout', 5, 'treino', 'treinos'],
  ['treino50', 'corpo', 'Alicerce', 'workout', 50, 'treino', 'treinos'],
  ['mov600', 'corpo', 'Dez horas em movimento', 'move', 600, 'minuto de movimento', 'minutos de movimento'],
  ['sono20', 'corpo', 'Lua cheia', 'sleep', 20, 'noite com 7 h ou mais', 'noites com 7 h ou mais'],
  ['agua20', 'corpo', 'Maré', 'water', 20, 'dia com 3 L de água', 'dias com 3 L de água'],
  ['habito100', 'corpo', 'Cem marcas', 'habit', 100, 'hábito marcado', 'hábitos marcados'],

  ['conta6', 'casa', 'Tudo pago', 'bill', 6, 'conta paga', 'contas pagas'],
  ['gasto30', 'casa', 'Contas claras', 'entry', 30, 'lançamento anotado', 'lançamentos anotados'],
  ['freio3', 'casa', 'Pensei melhor', 'held', 3, 'gasto segurado', 'gastos segurados'],
  ['limite1', 'casa', 'Dentro da linha', 'budget', 1, 'mês dentro do limite', 'meses dentro do limite'],
  ['casa25', 'casa', 'Casa em ordem', 'chore', 25, 'tarefa da casa', 'tarefas da casa'],
  ['sai5', 'casa', 'Mais espaço', 'letgo', 5, 'item que saiu de casa', 'itens que saíram de casa'],

  ['meta1', 'crescer', 'Bandeira', 'goal', 1, 'meta concluída', 'metas concluídas'],
  ['livro1', 'crescer', 'Última página', 'book', 1, 'livro terminado', 'livros terminados'],
  ['livro12', 'crescer', 'Pilha', 'book', 12, 'livro terminado', 'livros terminados'],
  ['estudo15', 'crescer', 'Degraus', 'study', 15, 'dia de estudo', 'dias de estudo'],
  ['estudo100', 'crescer', 'Constelação', 'study', 100, 'dia de estudo', 'dias de estudo'],
  ['passo30', 'crescer', 'Passo a passo', 'step', 30, 'tarefa ou etapa concluída', 'tarefas ou etapas concluídas']
].map(([id, family, name, measure, target, one, many]) => ({ id, family, name, measure, target, what: `${target} ${target === 1 ? one : many}`, one, many }));

/** Situação de cada medalha: { ...medalha, n, pct, earned, date }. O que está em `got` nunca se perde. */
export function medalStates(facts, got = {}) {
  return MEDALS.map((x) => {
    const { n, at } = facts.m[x.measure];
    const earned = !!got[x.id] || n >= x.target;
    return { ...x, n: Math.min(n, x.target), pct: Math.min(100, Math.floor((n / x.target) * 100)), earned, date: got[x.id] || (earned ? at(x.target) : '') };
  });
}

/** Medalhas que acabaram de ser alcançadas e ainda não têm data guardada: { id: data }. */
export function newAwards(facts, got, today) {
  return Object.fromEntries(medalStates(facts, got).filter((x) => x.earned && !got[x.id]).map((x) => [x.id, isIso(x.date) && x.date <= today ? x.date : today]));
}

/** Medalha de hoje cujo registro foi desmarcado hoje mesmo (toque errado). De ontem para trás, nada se perde. */
export const undoneAwards = (facts, got, today) => MEDALS.filter((x) => got[x.id] === today && facts.m[x.measure].n < x.target).map((x) => x.id);

export const latest = (states) => states.filter((x) => x.earned).sort((a, b) => (b.date || '9').localeCompare(a.date || '9'))[0] || null;
/** A mais perto de sair; empate fica com a de menor alvo. Sequência só entra quando não sobra outra. */
export const nearest = (states) => states.filter((x) => !x.earned)
  .sort((a, b) => (a.measure === 'run') - (b.measure === 'run') || b.pct - a.pct || a.target - b.target)[0] || null;

/** "Faltam 3 treinos". Sequência e mês não somam entre si: mostram o alvo e a melhor marca. */
export function missing(x) {
  if (x.measure === 'run' || x.measure === 'month') return x.n ? `Melhor até agora: ${x.n} de ${x.target}` : x.what;
  const left = Math.max(1, Math.ceil(x.target - x.n));
  return `${left === 1 ? 'Falta' : 'Faltam'} ${left} ${left === 1 ? x.one : x.many}`;
}

/* ---------- mês ---------- */
/** Dias do mês para o calendário: { blanks, days: [{ iso, n, on, future }] }, semana começando na segunda. */
export function monthGrid(full, month, today) {
  const on = new Set(full);
  const [y, m] = month.split('-').map(Number);
  return {
    blanks: (new Date(y, m - 1, 1, 12).getDay() + 6) % 7,
    days: Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
      const iso = `${month}-${String(i + 1).padStart(2, '0')}`;
      return { iso, n: i + 1, on: on.has(iso), today: iso === today, future: iso > today };
    })
  };
}

/** Números de um mês para a retrospectiva. */
export function monthStats(s, facts, month) {
  const inMonth = (d) => String(d).startsWith(month);
  const history = Object.entries(obj(s.tracker?.history)).filter(([d]) => inMonth(d)).map(([, h]) => h || {});
  const sleep = history.map((h) => Number(h.sleep) || 0).filter((n) => n > 0);
  const habits = Object.entries(obj(s.vida?.wellness)).filter(([d]) => inMonth(d)).reduce((n, [, w]) => n + (Array.isArray(w?.habits) ? w.habits.length : 0), 0);
  return {
    full: facts.full.filter(inMonth).length,
    workouts: history.filter((h) => h.workout).length,
    sleep: sleep.length ? Math.round((sleep.reduce((a, b) => a + b, 0) / sleep.length) * 10) / 10 : 0,
    habits,
    books: facts.books.filter(inMonth).length,
    spent: flowTotals(monthFlows(moneySrc(s), month)).spent
  };
}

/** Primeiro mês com algum registro (limite do botão de voltar). */
export function firstMonth(s, today) {
  const dates = [...Object.keys(obj(s.tracker?.history)), ...Object.keys(obj(s.vida?.wellness)), ...list(s.vida?.money?.entries).map((e) => e.date)].filter((d) => isIso(d) && d <= today);
  return (dates.sort()[0] || today).slice(0, 7);
}
