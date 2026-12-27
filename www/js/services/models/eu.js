/** Contas puras de Eu e de Metas (sem DOM nem state): testáveis em tests/unit. */
import { daysBetween } from '../lifeModel.js';

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

/* ---------- como vai a vida ---------- */
/** `goal` = área da meta criada a partir daqui; `ideas` = passos pequenos para escolher num toque. */
export const LIFE_AREAS = [
  { id: 'saude', label: 'Saúde', goal: 'Saúde', ideas: ['Marcar uma consulta', 'Caminhar 10 minutos', 'Dormir meia hora antes'] },
  { id: 'mente', label: 'Mente', goal: 'Pessoal', ideas: ['10 minutos sem tela', 'Respirar 2 minutos', 'Ouvir uma música com calma'] },
  { id: 'trabalho', label: 'Trabalho', goal: 'Trabalho', ideas: ['Terminar uma pendência antiga', 'Escolher a tarefa principal', 'Responder uma mensagem parada'] },
  { id: 'dinheiro', label: 'Dinheiro', goal: 'Dinheiro', ideas: ['Conferir as contas do mês', 'Anotar os gastos de hoje', 'Separar um valor pequeno'] },
  { id: 'casa', label: 'Casa', goal: 'Casa', ideas: ['Arrumar uma gaveta', 'Lavar a louça', 'Separar o que vou doar'] },
  { id: 'relacoes', label: 'Relações', goal: 'Relações', ideas: ['Mandar mensagem para alguém', 'Ligar para a família', 'Marcar um café'] },
  { id: 'lazer', label: 'Lazer', goal: 'Pessoal', ideas: ['Uma hora para um hobby', 'Ver um filme', 'Passear perto de casa'] },
  { id: 'aprender', label: 'Aprender', goal: 'Estudos', ideas: ['Ler 5 páginas', 'Assistir uma aula', 'Revisar o que já estudei'] }
];

/** Notas desta semana ao lado da última semana anterior que tem registro. `week` = segunda-feira. */
export function lifeCheck(checks, week) {
  const now = checks?.[week]?.scores || {};
  const prevWeek = Object.keys(checks || {}).filter((w) => w < week && Object.values(checks[w]?.scores || {}).some(Boolean)).sort().pop() || '';
  const before = prevWeek ? checks[prevWeek].scores : {};
  const areas = LIFE_AREAS.map((a) => {
    const value = Number(now[a.id]) || 0;
    const prev = Number(before[a.id]) || 0;
    return { ...a, value, prev, delta: value && prev ? value - prev : null };
  });
  const filled = areas.filter((a) => a.value).length;
  return { areas, filled, complete: filled === areas.length, prevWeek, focus: checks?.[week]?.focus || '' };
}

export const deltaLabel = (d) => (d == null ? '' : d === 0 ? 'igual' : d > 0 ? `+${d}` : `−${-d}`);

/* ---------- cartas ---------- */
export const letterReady = (l, today) => isIso(l.openOn) && l.openOn <= today;

/** Abertas para ler primeiro, depois as fechadas pela data, depois as já lidas. */
export function sortLetters(letters, today) {
  const rank = (l) => (letterReady(l, today) ? (l.openedOn ? 2 : 0) : 1);
  return [...(letters || [])].sort((a, b) => rank(a) - rank(b) || String(a.openOn).localeCompare(String(b.openOn)));
}

/** "em 12 dias", "em 5 meses", "em 2 anos". */
export function waitLabel(today, iso) {
  const n = daysBetween(today, iso);
  if (n <= 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n < 60) return `em ${n} dias`;
  if (n < 700) return `em ${Math.round(n / 30.44)} meses`;
  return `em ${Math.round(n / 365.25)} anos`;
}

/* ---------- pausa de tela ---------- */
export const pauseMinutes = (p, nowMs) => Math.max(0, Math.floor((nowMs - (Date.parse(p.startedAt) || nowMs)) / 60000));
export const pauseBest = (p, nowMs) => Math.max(Number(p.best) || 0, pauseMinutes(p, nowMs));

export function spanLabel(min) {
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  if (min < 60) return plural(min, 'minuto', 'minutos');
  if (min < 1440) return plural(Math.floor(min / 60), 'hora', 'horas');
  const h = Math.floor((min % 1440) / 60);
  return plural(Math.floor(min / 1440), 'dia', 'dias') + (h ? ` e ${h} h` : '');
}

/** O contador é só de tela: comida, peso e jejum não entram (contar isso pode fazer mal). */
export function isFoodOrWeight(text) {
  const t = String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /\b(com(er|ida|endo|ilanca)\w*|ifood|fast ?food|lanch\w*|beliscar?\w*|refeic\w*|jant(a|ar)\b|almoc\w*|doces?\b|acucar\w*|chocolates?|carboidrat\w*|calori\w*|dietas?\b|jejum|jejua\w*|pesos?\b|pesar\b|balanca|emagrec\w*|engord\w*|gordura|fome)/.test(t);
}

/* ---------- quadro ---------- */
/** Põe o bloco na posição `to` (0 = primeiro) entre os que aparecem no quadro; a frase do topo não conta. */
export function moveBlock(blocks, id, to) {
  const top = blocks.find((b) => b.kind === 'mantra');
  const board = blocks.filter((b) => b !== top);
  const from = board.findIndex((b) => b.id === id);
  if (from < 0) return blocks;
  const [b] = board.splice(from, 1);
  board.splice(Math.max(0, Math.min(board.length, to)), 0, b);
  return top ? [top, ...board] : board;
}

/* ---------- metas ---------- */
export const HORIZONS = [
  { id: 'mes', label: 'Este mês' },
  { id: 'semestre', label: '6 meses' },
  { id: 'ano', label: 'Até um ano' },
  { id: 'dia', label: 'Um dia' }
];

/** O prazo manda, e a meta muda de grupo sozinha conforme ele chega; sem prazo, vale a escolha. */
export function goalHorizon(goal, today) {
  if (!isIso(goal?.deadline)) return HORIZONS.some((h) => h.id === goal?.horizon) ? goal.horizon : 'dia';
  if (goal.deadline.slice(0, 7) <= today.slice(0, 7)) return 'mes';
  const left = daysBetween(today, goal.deadline);
  return left <= 184 ? 'semestre' : left <= 366 ? 'ano' : 'dia';
}

/** Com alvo, vale o número; sem alvo, os passos. `has` = há o que medir. */
export function goalProgress(goal) {
  const steps = goal?.steps || [];
  const doneSteps = steps.filter((s) => s.done).length;
  const target = Number(goal?.target) || 0;
  const [value, total] = target ? [Number(goal.current) || 0, target] : [doneSteps, steps.length];
  const raw = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return { has: total > 0, byTarget: target > 0, pct: goal?.done ? 100 : raw, doneSteps, steps: steps.length };
}

export const nextStep = (goal) => (goal?.steps || []).find((s) => !s.done) || null;

/**
 * Uma linha = um passo. Linha igual mantém o passo (feito, tarefa ligada); linha reescrita no mesmo
 * lugar também, se a quantidade de linhas não mudou.
 */
export function linesToSteps(text, old, makeId) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const left = new Set(old || []);
  const kept = lines.map((line) => {
    const same = [...left].find((s) => s.text === line);
    if (same) left.delete(same);
    return same;
  });
  const sameCount = lines.length === (old || []).length;
  return lines.map((line, i) => {
    const prev = kept[i] || (sameCount && left.has(old[i]) ? old[i] : null);
    return prev ? { ...prev, text: line } : { id: makeId(), text: line, done: false };
  });
}

/** Estado do "Fazer hoje" do passo: 'livre', 'na-lista' (tarefa de hoje aberta) ou 'feita'. */
export function stepTaskState(step, tasks, today) {
  const t = step?.taskId ? (tasks || []).find((x) => x.id === step.taskId) : null;
  if (!t) return 'livre';
  if (t.done) return 'feita';
  return t.onlyDate && t.onlyDate !== today ? 'livre' : 'na-lista';
}
