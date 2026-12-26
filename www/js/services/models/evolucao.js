/**
 * Contas do Treino (sem DOM nem state): cargas, recordes, volume, meta semanal e modelos de plano.
 *
 * workout.log = { [chave]: { n: nome, u?: 's', s: [[data, kg, reps, séries, auto?]], b?: [data, kg, reps, séries] } }
 * u = 's': exercício por tempo (prancha), em que `reps` são segundos.
 * A chave é o nome do exercício, então o mesmo exercício em dois treinos soma no mesmo histórico.
 * `b` guarda o melhor registro que já saiu da lista por causa do teto.
 */
import { addDays } from '../lifeModel.js';

export const MAX_PER_EXERCISE = 60;
export const MAX_ENTRIES = 1500;
export const PLAN_GROUP = 'plano';
const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export const exerciseKey = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
const toNum = (t) => Number(String(t).replace(',', '.')) || 0;
const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(toNum(v) * 100) / 100));

/** "22,5kg cada lado" vira 22.5; texto sem carga ("Peso corporal") vira 0. */
export function parseKg(text) {
  const t = String(text ?? '');
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*kg/i) || t.match(/^\s*(\d+(?:[.,]\d+)?)\s*$/);
  return m ? toNum(m[1]) : 0;
}
export const parseReps = (text) => toNum(String(text ?? '').match(/\d+/)?.[0]);

const toEntry = ([date, kg, reps, sets, auto]) => ({ date, kg, reps, sets, auto: !!auto });
const toRow = (e) => (e.auto ? [e.date, e.kg, e.reps, e.sets, 1] : [e.date, e.kg, e.reps, e.sets]);
/** Mais carga ganha; com a mesma carga, mais repetições. */
const beats = (a, b) => !b || a.kg > b.kg || (a.kg === b.kg && a.reps > b.reps);
const bestOf = (list) => list.reduce((b, e) => (beats(e, b) ? e : b), null);

function eachExercise(workout, fn) {
  Object.values(workout?.locations || {}).forEach((loc) => (loc?.splits || []).forEach((sp) => (sp?.exercises || []).forEach(fn)));
}

/** Registros antigos (exercise.history, um por toque), no formato novo: um por dia. */
function legacyByKey(workout) {
  const out = new Map();
  eachExercise(workout, (ex) => (ex.history || []).forEach((h) => {
    const e = { date: h.date, kg: parseKg(h.load), reps: parseReps(h.reps), sets: 1, auto: false };
    if (!e.date || (!e.kg && !e.reps)) return;
    const key = exerciseKey(ex.name);
    if (!out.has(key)) out.set(key, { name: ex.name, days: new Map() });
    out.get(key).days.set(e.date, e);
  }));
  return out;
}

function build(key, rec, old) {
  const days = new Map(old ? old.days : []);
  (rec?.s || []).forEach((row) => days.set(row[0], toEntry(row)));
  const entries = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  const kept = rec?.b ? toEntry(rec.b) : null;
  if (rec?.u) [...entries, kept].forEach((e) => { if (e) e.unit = rec.u; });
  return { key, name: rec?.n || old?.name || key, entries, last: entries.at(-1) || null, best: bestOf(kept ? [kept, ...entries] : entries), kept };
}

/** Um exercício com registros em ordem de data: { key, name, entries, last, best }. */
export function exerciseSeries(workout, name) {
  const key = exerciseKey(name);
  return build(key, workout?.log?.[key], legacyByKey(workout).get(key));
}

/** Todos os exercícios com registro, do mais recente para o mais antigo. */
export function allSeries(workout) {
  const old = legacyByKey(workout);
  return [...new Set([...Object.keys(workout?.log || {}), ...old.keys()])]
    .map((k) => build(k, workout?.log?.[k], old.get(k)))
    .filter((x) => x.entries.length)
    .sort((a, b) => b.last.date.localeCompare(a.last.date) || a.name.localeCompare(b.name, 'pt'));
}

const fmt = (n) => (Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
export const fmtKg = (n) => `${fmt(n)} kg`;
export const isTimed = (reps) => /\d\s*s(eg|\b)/i.test(String(reps ?? ''));
export function entryLabel(e) {
  if (!e) return '';
  const s = e.unit === 's' ? ' s' : '';
  return e.kg ? `${fmtKg(e.kg)}${e.reps ? ` × ${fmt(e.reps)}${s}` : ''}` : `${fmt(e.reps)}${s || ' reps'}`;
}

/** Texto curto da carga atual de um exercício: último registro ou o que estava escrito nele. */
export function exerciseLoadLabel(workout, ex) {
  const last = exerciseSeries(workout, ex?.name || ex?.title).last;
  return last ? (last.kg ? fmtKg(last.kg) : entryLabel(last)) : String(ex?.load || '');
}

function dropRow(rec) {
  const gone = toEntry(rec.s.shift());
  if (beats(gone, rec.b ? toEntry(rec.b) : null)) rec.b = toRow({ ...gone, auto: false });
}

/** Grava o registro do dia (um por exercício por dia; registrar de novo corrige). */
export function logLoad(workout, { name, kg, reps, sets, unit = '', auto = false }, date) {
  const key = exerciseKey(name);
  if (!key || !date) return null;
  const entry = { date, kg: clamp(kg, 2000), reps: Math.round(clamp(reps, 999)), sets: Math.max(1, Math.round(clamp(sets, 50))), auto };
  if (!entry.kg && !entry.reps) return null;
  if (!workout.log || typeof workout.log !== 'object') workout.log = {};
  const rec = workout.log[key] || (workout.log[key] = { n: String(name).trim(), s: [] });
  if (unit === 's') { rec.u = 's'; entry.unit = 's'; } else delete rec.u;
  rec.s = [...rec.s.filter((r) => r[0] !== date), toRow(entry)].sort((a, b) => a[0].localeCompare(b[0]));
  while (rec.s.length > MAX_PER_EXERCISE) dropRow(rec);
  let total = Object.values(workout.log).reduce((n, r) => n + r.s.length, 0);
  while (total > MAX_ENTRIES) {
    // Tira o mais antigo de quem tem mais de um registro: nenhum exercício some da lista.
    const oldest = Object.values(workout.log).filter((r) => r.s.length > 1).sort((a, b) => a.s[0][0].localeCompare(b.s[0][0]))[0];
    if (!oldest) break;
    dropRow(oldest);
    total--;
  }
  return entry;
}

/** Exercício feito sem mexer na carga: repete a última. Sem registro anterior, não inventa nada. */
export function repeatLastLoad(workout, ex, date) {
  const name = ex?.name || ex?.title;
  const { last } = exerciseSeries(workout, name);
  if (!last || last.date >= date) return null;
  return logLoad(workout, { ...last, name, auto: true }, date);
}

/** Desmarcou o exercício: some só o registro que entrou sozinho hoje. */
export function dropAutoLoad(workout, name, date) {
  const key = exerciseKey(name);
  const rec = workout?.log?.[key];
  if (!rec) return;
  rec.s = rec.s.filter((r) => !(r[0] === date && r[4]));
  if (!rec.s.length && !rec.b) delete workout.log[key];
}

/** Apaga o registro de um dia (novo e antigo) e devolve a função que desfaz. */
export function removeLoad(workout, name, date) {
  const key = exerciseKey(name);
  const before = workout.log?.[key] ? structuredClone(workout.log[key]) : null;
  const old = [];
  eachExercise(workout, (ex) => {
    if (exerciseKey(ex.name) !== key || !(ex.history || []).some((h) => h.date === date)) return;
    old.push([ex, ex.history]);
    ex.history = ex.history.filter((h) => h.date !== date);
  });
  if (before) {
    workout.log[key].s = workout.log[key].s.filter((r) => r[0] !== date);
    if (!workout.log[key].s.length && !workout.log[key].b) delete workout.log[key];
  }
  return () => {
    if (before) workout.log[key] = before;
    old.forEach(([ex, h]) => { ex.history = h; });
  };
}

/** Exercício mudou de nome: o histórico vai junto, a não ser que outro treino ainda use o nome antigo. */
export function renameLoads(workout, from, to) {
  const a = exerciseKey(from);
  const b = exerciseKey(to);
  const rec = workout?.log?.[a];
  if (!rec || !b) return;
  if (a === b) { rec.n = String(to).trim(); return; }
  let used = false;
  eachExercise(workout, (ex) => { if (exerciseKey(ex.name) === a) used = true; });
  if (used || workout.log[b]) return;
  workout.log[b] = { ...rec, n: String(to).trim() };
  delete workout.log[a];
}

/* -------------------- Semana -------------------- */
export function weekStart(iso) {
  return addDays(iso, -((new Date(`${iso}T12:00:00`).getDay() + 6) % 7));
}

/** Volume (kg × reps × séries) e séries desta semana e da passada, de segunda a domingo. */
export function weekVolume(workout, today) {
  const start = weekStart(today);
  const prevStart = addDays(start, -7);
  const now = { kg: 0, sets: 0 };
  const prev = { kg: 0, sets: 0 };
  allSeries(workout).forEach(({ entries }) => entries.forEach((e) => {
    const box = e.date >= start && e.date <= today ? now : e.date >= prevStart && e.date < start ? prev : null;
    if (!box) return;
    if (e.unit !== 's') box.kg += e.kg * e.reps * e.sets;
    box.sets += e.sets;
  }));
  now.kg = Math.round(now.kg);
  prev.kg = Math.round(prev.kg);
  return { now, prev };
}

/** Recordes desde `since`: só conta quem já tinha registro antes e passou dele. */
export function recentRecords(workout, since) {
  return allSeries(workout).filter(({ entries, best, kept }) => best.date >= since && (kept || entries[0].date < best.date))
    .sort((a, b) => b.best.date.localeCompare(a.best.date));
}

export const scheduledDays = (workout) => DAYS.filter((d) => {
  const e = workout?.weekSchedule?.[d];
  return e?.loc && e.loc !== 'off' && workout.locations?.[e.loc]?.splits?.length;
}).length;

/** Meta da semana: a escolhida ou, sem escolha, os dias de treino da agenda. */
export function weekProgress(workout, tracker, today) {
  const start = weekStart(today);
  let done = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (d === today ? tracker?.workoutDoneDate === d : tracker?.history?.[d]?.workout) done++;
  }
  return { done, goal: Number(workout?.weekGoal) || scheduledDays(workout) || 3 };
}

/** Descanso usado na maioria dos exercícios do treino (0 = livre). */
export function commonRest(exercises) {
  const count = new Map();
  (exercises || []).forEach((e) => { const s = Number(e.restSec) || 0; count.set(s, (count.get(s) || 0) + 1); });
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
}

/* -------------------- Modelos de plano -------------------- */
/** Exercício: 'id do catálogo' ou ['id', repetições, descanso]. */
const iso = (id) => [id, '10-15', 60];
const hold = (id) => [id, '30s', 45];
export const PLAN_TEMPLATES = [
  {
    id: 'full', name: 'Corpo inteiro', days: ['Seg', 'Qua', 'Sex'], hint: 'Tudo em cada treino',
    splits: [
      ['A · Corpo inteiro', ['pl_agach_liv', 'pl_sup_reto', 'pl_rem_baixa', 'pl_desenv', iso('pl_mesa_flex'), hold('pl_prancha')]],
      ['B · Corpo inteiro', ['pl_legpress', 'pl_pulley_fr', 'pl_db_inc', 'pl_stiff', iso('pl_el_lat'), iso('pl_tri_corda')]],
      ['C · Corpo inteiro', ['pl_sup_maq', 'pl_serrote', iso('pl_extensora'), iso('pl_cad_flex'), iso('pl_rosca_dir'), iso('pl_pant_pe')]]
    ]
  },
  {
    id: 'upper', name: 'Superior e inferior', days: ['Seg', 'Ter', 'Qui', 'Sex'], hint: 'Alterna braços e pernas',
    splits: [
      ['A · Superior', ['pl_sup_reto', 'pl_rem_baixa', 'pl_desenv', 'pl_pulley_fr', iso('pl_rosca_dir'), iso('pl_tri_corda')]],
      ['A · Inferior', ['pl_agach_liv', iso('pl_mesa_flex'), iso('pl_extensora'), iso('pl_pant_pe'), hold('pl_prancha')]],
      ['B · Superior', ['pl_db_inc', 'pl_pux_alta', 'pl_serrote', iso('pl_el_lat'), iso('pl_rosca_mart'), iso('pl_tri_frances')]],
      ['B · Inferior', ['pl_legpress', 'pl_stiff', iso('pl_cad_flex'), iso('pl_pant_sent'), hold('pl_prancha_lat')]]
    ]
  },
  {
    id: 'ppl', name: 'Empurrar, puxar e pernas', days: ['Seg', 'Qua', 'Sex'], hint: 'Separa por movimento',
    splits: [
      ['Empurrar', ['pl_sup_reto', 'pl_db_inc', 'pl_desenv', iso('pl_el_lat'), iso('pl_tri_corda'), iso('pl_tri_testa')]],
      ['Puxar', ['pl_pulley_fr', 'pl_rem_baixa', 'pl_serrote', iso('pl_facepull'), iso('pl_rosca_dir'), iso('pl_rosca_mart')]],
      ['Pernas', ['pl_agach_liv', 'pl_legpress', 'pl_stiff', iso('pl_mesa_flex'), iso('pl_pant_pe'), hold('pl_prancha')]]
    ]
  },
  {
    id: 'abc', name: 'ABC', days: ['Seg', 'Qua', 'Sex'], hint: 'Separa por músculo',
    splits: [
      ['A · Peito e tríceps', ['pl_sup_maq', 'pl_db_inc', iso('pl_cruc_maq'), iso('pl_tri_corda'), iso('pl_tri_frances')]],
      ['B · Costas e bíceps', ['pl_pulley_fr', 'pl_rem_aberta', 'pl_pux_alta', iso('pl_rosca_45'), iso('pl_rosca_mart')]],
      ['C · Pernas e ombros', ['pl_agach_liv', iso('pl_extensora'), iso('pl_cad_flex'), iso('pl_pant_sent'), 'pl_desenv', iso('pl_el_lat')]]
    ]
  }
];
const TONES = ['emerald', 'cyan', 'violet', 'amber'];

/** Treinos do modelo com exercícios completos do catálogo (`pool`). */
export function planSplits(tpl, pool, makeId) {
  const byId = new Map(pool.map((p) => [p.id, p]));
  return tpl.splits.map(([name, items], i) => ({
    id: makeId('sp'),
    name,
    coverTone: TONES[i % TONES.length],
    exercises: items.map((it) => {
      const [id, reps, restSec] = Array.isArray(it) ? it : [it, '8-12', 90];
      const p = byId.get(id);
      if (!p) throw new Error(`Exercício fora do catálogo: ${id}`);
      return {
        id: makeId('ex'), name: p.name, nameEn: p.nameEn || '', group: p.group || '', sets: 3, reps, restSec, note: p.note || '',
        load: '', demoKey: p.demoKey || '', fdbId: p.fdbId || '', mediaUrl: p.mediaUrl || '', history: []
      };
    })
  }));
}

/**
 * Põe o modelo em uso: um grupo próprio ("plano") e os dias da agenda. Os outros grupos não mudam.
 * Devolve a função que desfaz.
 */
export function applyPlan(workout, tpl, pool, makeId) {
  const keep = {
    group: workout.locations?.[PLAN_GROUP], week: workout.weekSchedule, goal: workout.weekGoal
  };
  const splits = planSplits(tpl, pool, makeId);
  workout.locations = { ...workout.locations, [PLAN_GROUP]: { label: tpl.name, subtitle: `${tpl.days.length} por semana`, rules: '', coverTone: 'rose', icon: 'target', splits } };
  const week = { ...keep.week };
  DAYS.forEach((d) => {
    const i = tpl.days.indexOf(d);
    week[d] = i < 0 ? { loc: 'off', splitId: '' } : { loc: PLAN_GROUP, splitId: splits[i % splits.length].id };
  });
  workout.weekSchedule = week;
  workout.weekGoal = 0; // volta a seguir a agenda
  return () => {
    if (keep.group) workout.locations[PLAN_GROUP] = keep.group;
    else delete workout.locations[PLAN_GROUP];
    workout.weekSchedule = keep.week;
    workout.weekGoal = keep.goal || 0;
  };
}
