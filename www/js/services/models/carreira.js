/** Contas puras de Carreira (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween } from '../lifeModel.js';

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export const MAX_FOCUS = 3;
export const STAGES = ['Quero', 'Enviei', 'Entrevista', 'Proposta', 'Não deu'];
const CLOSED = 'Não deu';

/* ---------- focos do dia ---------- */
export const focusToday = (c, today) => (c.focus?.date === today ? c.focus.items || [] : []);
/** O que ficou aberto no último dia com focos (só para oferecer, nunca entra sozinho). Começar o dia com um foco novo não apaga essa lista. */
export function focusLeft(c, today) {
  if (!c.focus?.date) return [];
  return c.focus.date < today ? (c.focus.items || []).filter((i) => !i.done) : c.focus.left || [];
}
export const focusLeftDate = (c, today) => (c.focus?.date < today ? c.focus.date : c.focus?.leftDate || '');
/** Focos de hoje com `items`; `left` é o que continua sendo oferecido do dia anterior. */
export const focusWith = (c, today, items, left = focusLeft(c, today)) => ({ date: today, items: items.slice(0, MAX_FOCUS), left, leftDate: left.length ? focusLeftDate(c, today) : '' });

/* ---------- entregas ---------- */
export const openTasks = (c) => (c.tasks || []).filter((t) => !t.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
export const doneTasks = (c) => (c.tasks || []).filter((t) => t.done).sort((a, b) => String(b.doneOn).localeCompare(String(a.doneOn)));

/* ---------- vagas ---------- */
export const jobName = (j) => [j.role, j.company].filter(Boolean).join(', ');
export const jobActive = (j) => j.stage !== CLOSED;
/** O que vem a seguir nesta vaga; null se não há data, se já foi feito ou se a vaga encerrou. */
export function jobNext(j) {
  if (!jobActive(j) || !isIso(j.nextDate) || j.nextDone) return null;
  const interview = j.stage === 'Entrevista' && (!j.nextText || /entrevista/i.test(j.nextText));
  return { date: j.nextDate, time: j.nextTime || '', interview, text: j.nextText || (interview ? 'Entrevista' : 'Próxima ação') };
}
/** Mudar de etapa encerra a ação que já passou: a entrevista de ontem não volta a cobrar quando vira proposta. */
export function moveStage(j, stage, today) {
  const n = jobNext({ ...j, nextDone: false });
  if (!n) return { stage, nextDone: !!j.nextDone };
  return { stage, nextText: n.interview ? n.text : j.nextText, nextDone: !!j.nextDone || n.date <= today };
}
export function sortJobs(jobs) {
  const key = (j) => (jobActive(j) ? `0${jobNext(j)?.date || '9'}` : '1');
  return [...(jobs || [])].sort((a, b) => key(a).localeCompare(key(b)));
}

/* ---------- semana ---------- */
export function weekSummary(c, week) {
  const end = addDays(week, 6);
  const inWeek = (iso) => iso >= week && iso <= end;
  return {
    tasks: (c.tasks || []).filter((t) => t.done && inWeek(t.doneOn)).length,
    wins: (c.wins || []).filter((w) => inWeek(w.date)).length,
    counters: (c.counters || []).map((k) => ({ label: k.label, total: counterWeek(k, week) })).filter((k) => k.total)
  };
}
export function counterWeek(k, week) {
  const end = addDays(week, 6);
  return Object.entries(k.counts || {}).reduce((n, [d, v]) => n + (d >= week && d <= end ? Number(v) || 0 : 0), 0);
}

/** Conquistas em texto da mais nova para a mais velha: pronto para currículo e avaliação. */
export function winsText(wins) {
  const br = (iso) => (isIso(iso) ? `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'Sem data');
  return [...(wins || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((w) => `${br(w.date)}: ${w.title}${w.detail ? ` (${w.detail})` : ''}`).join('\n');
}

/* ---------- tela inicial e agenda ---------- */
/** No máximo 3 itens: focos (agrupados), vagas de hoje e prazos de hoje. */
export function careerToday(c, today) {
  const out = [];
  const focus = focusToday(c, today);
  if (focus.length === 1) out.push({ id: `foco:${focus[0].id}`, title: focus[0].text, sub: 'Foco de hoje', ico: 'target', done: !!focus[0].done });
  else if (focus.length) {
    const n = focus.filter((f) => f.done).length;
    out.push({ id: 'focos', title: 'Focos do trabalho', sub: `${n}/${focus.length}`, ico: 'target', part: n / focus.length, done: n === focus.length, open: true });
  }

  const jobs = (c.jobs || []).filter((j) => jobActive(j) && j.nextDate === today);
  if (jobs.length === 1) {
    const [j] = jobs;
    const n = jobNext({ ...j, nextDone: false });
    out.push({ id: `vaga:${j.id}`, title: `${n.text}: ${jobName(j)}`, sub: n.time, done: !!j.nextDone });
  } else if (jobs.length) {
    const n = jobs.filter((j) => j.nextDone).length;
    out.push({ id: 'vagas', title: 'Vagas: ações de hoje', sub: `${n}/${jobs.length}`, part: n / jobs.length, done: n === jobs.length, open: true });
  }

  // Entrega que já é foco de hoje não aparece duas vezes.
  const inFocus = new Set(focus.map((f) => f.taskId).filter(Boolean));
  const due = (c.tasks || []).filter((t) => t.due === today && !inFocus.has(t.id) && (!t.done || t.doneOn === today));
  if (due.length === 1) out.push({ id: `prazo:${due[0].id}`, title: due[0].title, sub: 'Prazo hoje', done: !!due[0].done });
  else if (due.length) {
    const n = due.filter((t) => t.done).length;
    out.push({ id: 'prazos', title: 'Prazos do trabalho', sub: `${n}/${due.length}`, part: n / due.length, done: n === due.length, open: true });
  }
  return out;
}

export function careerAgenda(c, today, days = 30) {
  const limit = addDays(today, days);
  const tasks = openTasks(c).filter((t) => isIso(t.due) && t.due <= limit)
    .map((t) => ({ id: `prazo:${t.id}`, date: t.due, title: `Prazo: ${t.title}`, remind: true }));
  const jobs = (c.jobs || []).flatMap((j) => {
    const n = jobNext(j);
    // Entrevista que já passou não é pendência.
    if (!n || n.date > limit || (n.interview && n.date < today)) return [];
    return [{ id: `vaga:${j.id}`, date: n.date, time: n.time, title: `${n.text}: ${jobName(j)}`, remind: true }];
  });
  return [...tasks, ...jobs];
}

export function careerStatus(c, today) {
  const badge = openTasks(c).filter((t) => t.due && t.due < today).length;
  const focus = focusToday(c, today);
  if (focus.length) return { text: `${focus.filter((f) => f.done).length} de ${focus.length} focos`, badge };
  const next = (c.jobs || []).map(jobNext).filter((n) => n?.interview && n.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (next) {
    const n = daysBetween(today, next.date);
    return { text: `Entrevista ${n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`}`, badge };
  }
  const open = openTasks(c).length;
  return { text: open ? `${open} em andamento` : 'Focos do dia', badge };
}
