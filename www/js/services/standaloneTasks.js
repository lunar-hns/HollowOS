/** Tarefas avulsas e recorrentes (fora de rotina): regras de "vale hoje", "feita hoje" e leitura do texto digitado. */
import { addDays, daysBetween } from './lifeModel.js';

/** Tarefa com dia marcado que passou continua à vista por uma semana; depois vai para "Outros dias". */
const CARRY_DAYS = 7;

export function isStandaloneTaskDoneToday(task, today) {
  if (!task) return false;
  if (task.recurrence === 'daily' || task.recurrence === 'weekdays') {
    return task.completedDate === today;
  }
  return !!task.done;
}

export function isStandaloneTaskActiveToday(task, dayKey, today) {
  if (!task) return false;
  const rec = task.recurrence || 'once';
  if (rec === 'daily') return true;
  if (rec === 'weekdays') return Array.isArray(task.days) && task.days.includes(dayKey);
  if (rec === 'today' && task.onlyDate === today) return true;
  if (rec === 'today' && (!task.onlyDate || task.onlyDate > today || daysBetween(task.onlyDate, today) > CARRY_DAYS)) return false;
  // Sem dia, ou com dia que passou: fica ativa até concluir; se concluída hoje, aparece no olhinho
  if (!task.done) return true;
  return task.completedDate === today;
}

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEK_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const weekdayOf = (iso) => new Date(`${iso}T12:00:00`).getDay();

/** "Hoje", "Amanhã 15:00", "Sexta", "12/05", "Era ontem", "Todo dia", "Seg/Qua"; vazio para tarefa sem dia. */
export function taskWhen(task, today) {
  const rec = task.recurrence || 'once';
  let day = '';
  if (rec === 'daily') day = 'Todo dia';
  else if (rec === 'weekdays') day = (task.days || []).join('/') || 'Semanal';
  else if (rec === 'today' && task.onlyDate) {
    const n = daysBetween(today, task.onlyDate);
    const date = task.onlyDate.split('-').reverse().slice(0, 2).join('/');
    const name = WEEK_LONG[weekdayOf(task.onlyDate)];
    if (n === 0) day = 'Hoje';
    else if (n === 1) day = 'Amanhã';
    else if (n === -1) day = 'Era ontem';
    else if (n < 0) return `Era para ${date}`;
    else day = n < 7 ? name[0].toUpperCase() + name.slice(1) : date;
  }
  return [day, task.time].filter(Boolean).join(' ');
}

/* -------------------- "dentista sexta 15h" -> título, dia e hora -------------------- */
const DAY_RE = '(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)s?(?:-feiras?| feiras?)?';
const SHORT_RE = '(?:dom|seg|ter|qua|qui|sex|sab)';
const LIST_RE = `(?:${DAY_RE}|${SHORT_RE})(?:(?:\\s*,\\s*|\\s+e\\s+)(?:${DAY_RE}|${SHORT_RE})\\b)*`;
const PREP = '(?:(?:ate|para|pra|em|na|no|nesta|neste|nessa|nesse|essa|esta|proxima|proximo)\\s+){0,3}';
/** "segunda via", "quinta temporada": ordinal, não dia da semana. */
const NOT_DAY = '(?!\\s+(?:via|dose|parte|temporada|serie|chamada|opcao|vez|edicao|fase|etapa|aula|mao|camada|versao|tentativa)\\b)';

const dayIndex = (word) => WEEK.findIndex((d) => word.startsWith(plain(d)));
/** Minúsculas sem acento, letra por letra: as posições continuam iguais às do texto original. */
const plain = (text) => [...text].map((c) => { const p = c.normalize('NFD')[0].toLowerCase(); return p.length === c.length ? p : c; }).join('');
const pad = (n) => String(n).padStart(2, '0');

function validDate(y, m, d) {
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const t = new Date(`${iso}T12:00:00`);
  return t.getMonth() + 1 === m && t.getDate() === d ? iso : '';
}

/**
 * Lê dia, repetição e hora no meio do texto. O que não for entendido fica no título, e nada é inventado.
 * Devolve { title, recurrence, days, onlyDate, time, found }.
 */
export function parseTask(text, today, nowMin = 0) {
  let raw = String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const full = raw;
  let norm = plain(raw);
  /** Tenta cada ocorrência; `read` devolve false para recusar. Aceita = sai do título. */
  const take = (source, read) => {
    for (const m of norm.matchAll(new RegExp(`(?<![\\w/:,-])${source}(?![\\w/:-])`, 'g'))) {
      if (read(m) === false) continue;
      const cut = (s) => `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
      raw = cut(raw);
      norm = cut(norm);
      return true;
    }
    return false;
  };
  const out = { recurrence: 'once', days: [], onlyDate: '', time: '' };
  const onDate = (iso) => { if (!iso) return false; Object.assign(out, { recurrence: 'today', onlyDate: iso }); return true; };
  const daysIn = (list) => list.match(/[a-z]+/g).filter((w) => w !== 'e' && !w.startsWith('feira')).map(dayIndex).filter((i) => i >= 0);
  const repeat = (idx) => { Object.assign(out, { recurrence: 'weekdays', days: [...WEEK.slice(1), WEEK[0]].filter((d) => idx.includes(WEEK.indexOf(d))) }); return true; };

  // Repetição. "Todo dia 10" é mensal, que tarefa não tem: fica como texto.
  const monthly = /\btodo dia \d|\btodo mes\b/.test(norm);
  let gotDay = monthly
    || take('(?:de segunda a sexta|(?:todo )?dia de semana|(?:nos )?dias uteis|todo dia util)', () => repeat([1, 2, 3, 4, 5]))
    || take('(?:todo dia|todos os dias|diariamente)', () => { out.recurrence = 'daily'; return true; })
    || take(`tod[ao]s?(?: [ao]s)? (${LIST_RE})`, (m) => repeat(daysIn(m[1])))
    || take(`(?:aos |as |os |nas |nos )?((?:domingo|segunda|terca|quarta|quinta|sexta|sabado)s(?:(?:, | e )(?:domingo|segunda|terca|quarta|quinta|sexta|sabado)s)*)`, (m) => repeat(daysIn(m[1])))
    || take(`(${LIST_RE})`, (m) => { const idx = daysIn(m[1]); return idx.length > 1 && repeat(idx); });

  // Dia certo.
  const nextWeekday = (idx) => addDays(today, ((idx - weekdayOf(today) + 6) % 7) + 1);
  gotDay = gotDay
    || take(`${PREP}depois de amanha`, () => onDate(addDays(today, 2)))
    || take(`${PREP}amanha`, () => onDate(addDays(today, 1)))
    || take(`${PREP}hoje`, () => onDate(today))
    || take('(?:daqui a|daqui|em) (\\d{1,2}) dias', (m) => onDate(addDays(today, Number(m[1]))))
    || take(`${PREP}(?:dia )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?!\\s*(?:kg|g|l|litros?|xicaras?|copos?|metros?|colher(?:es)?)\\b)`, (m) => {
      const [d, mo] = [Number(m[1]), Number(m[2])];
      if (m[3]) return onDate(validDate(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mo, d));
      const y = Number(today.slice(0, 4));
      const iso = validDate(y, mo, d);
      return onDate(iso && iso >= today ? iso : validDate(y + 1, mo, d));
    })
    || take(`${PREP}dia (\\d{1,2})`, (m) => {
      const d = Number(m[1]);
      let [y, mo] = today.split('-').map(Number);
      for (let i = 0; i < 3; i++) {
        const iso = validDate(y, mo, d);
        if (iso && iso >= today) return onDate(iso);
        mo += 1;
        if (mo > 12) { mo = 1; y += 1; }
      }
      return false;
    })
    || take(`${PREP}(${DAY_RE})(?: que vem)?${NOT_DAY}`, (m) => {
      // "da segunda", "a quinta": fala de uma coisa, não de quando.
      if (/(?:^|\s)(?:a|da|do|uma|minha|sua)\s$/.test(norm.slice(0, m.index)) && !m[1].includes('feira')) return false;
      return onDate(nextWeekday(dayIndex(m[1])));
    })
    || take(`(?:na |no |proxima |proximo )(${SHORT_RE})`, (m) => onDate(nextWeekday(dayIndex(m[1]))))
    || take('(seg|qua|qui|sex|sab)', (m) => onDate(nextWeekday(dayIndex(m[1]))))
    || take(`${PREP}semana que vem`, () => onDate(nextWeekday(1)));

  // Hora. "2h de leitura", "por 1h" e "a cada 8h" são duração.
  const part = '(?: (?:da|de|a) (manha|tarde|noite|madrugada))?';
  const setTime = (h, min, when, said) => {
    let hour = Number(h);
    const m = Number(min || 0);
    if ((when === 'tarde' || when === 'noite') && hour < 12) hour += 12;
    else if (!when && said && !min && hour >= 1 && hour <= 4) hour += 12; // "às 3" é de tarde
    if (hour > 23 || m > 59) return false;
    out.time = `${pad(hour)}:${pad(m)}`;
    return true;
  };
  const isSpan = (m) => /(?:por|durante|cada|em|de|mais|menos|uns|umas)\s$/.test(norm.slice(0, m.index)) || /^\s+(?:de|por|seguid)/.test(norm.slice(m.index + m[0].length));
  if (!take('(?:ao |a )?meio[- ]dia', () => setTime(12, 0))
    && !take(`(?:as|a partir das|pelas) (\\d{1,2})(?:(?:h|:)(\\d{2})(?:min)?|h| horas?)?${part}`, (m) => setTime(m[1], m[2], m[3], !m[0].includes('h')))
    && !take(`(\\d{1,2})(?::(\\d{2})|h(\\d{2})(?:min)?)${part}`, (m) => !isSpan(m) && setTime(m[1], m[2] || m[3], m[4]))
    && !take(`(\\d{1,2})(?:h| horas)? (?:da|de) (manha|tarde|noite|madrugada)`, (m) => setTime(m[1], 0, m[2]))) {
    take('(\\d{1,2})h', (m) => !isSpan(m) && (gotDay || Number(m[1]) >= 6) && setTime(m[1], 0));
  }
  // Só a hora: hoje, ou amanhã se já passou.
  if (out.time && out.recurrence === 'once' && !monthly) {
    const at = Number(out.time.slice(0, 2)) * 60 + Number(out.time.slice(3));
    onDate(at >= nowMin ? today : addDays(today, 1));
  }

  const title = raw.replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/^[\s,.;-]+|[\s,;-]+$/g, '');
  const found = !!out.time || out.recurrence !== 'once';
  // Só escreveu "amanhã": sem título não há o que separar.
  if (!title) return { title: full, recurrence: 'once', days: [], onlyDate: '', time: '', found: false };
  return { title: found ? title[0].toUpperCase() + title.slice(1) : full, ...out, found };
}
