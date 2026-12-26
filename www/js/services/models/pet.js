/** Contas puras de pet (sem DOM nem state): testáveis em tests/unit. */
import { addDays, daysBetween, nextYearly } from '../lifeModel.js';
import { activeOn, addMonths } from './autocuidado.js';

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export const SPECIES = ['Cão', 'Gato', 'Outro'];
export const CARE_MODELS = {
  Cão: [['Ração', 2], ['Trocar a água', 1], ['Passeio', 2], ['Brincar', 1]],
  Gato: [['Ração', 2], ['Trocar a água', 1], ['Limpar a caixa de areia', 1], ['Brincar', 1]],
  Outro: [['Comida', 1], ['Trocar a água', 1], ['Limpar o espaço', 1]]
};
export const HEALTH_TYPES = ['Vacina', 'Vermífugo', 'Antipulgas', 'Consulta', 'Banho e tosa'];

/** "3 anos e 2 meses", "5 meses", "12 dias". */
export function petAge(birth, today) {
  if (!isIso(birth) || birth > today) return '';
  let months = (Number(today.slice(0, 4)) - Number(birth.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(birth.slice(5, 7));
  if (addMonths(birth, months) > today) months -= 1;
  const p = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  if (months < 1) return p(daysBetween(birth, today), 'dia', 'dias');
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? p(y, 'ano', 'anos') : '', m ? p(m, 'mês', 'meses') : ''].filter(Boolean).join(' e ');
}

const times = (c) => Math.max(1, Number(c.times) || 1);
export const careCount = (pet, care, iso) => Math.min(times(care), Number(pet.log?.[iso]?.[care.id]) || 0);

/** Cuidados que valem no dia: { list, done, total }, contados em vezes (ração 2x = 2). */
export function petProgress(pet, iso) {
  const list = (pet.cares || []).filter((c) => activeOn(c, iso));
  return { list, done: list.reduce((n, c) => n + careCount(pet, c, iso), 0), total: list.reduce((n, c) => n + times(c), 0) };
}

/** Cada toque soma uma vez; depois da última, volta a zero. */
export function stepCare(pet, care, iso) {
  if (!pet.log || typeof pet.log !== 'object') pet.log = {};
  const day = pet.log[iso] || (pet.log[iso] = {});
  const n = careCount(pet, care, iso);
  day[care.id] = n >= times(care) ? 0 : n + 1;
  return day[care.id];
}

const keyOf = (h) => `${h.type}|${String(h.name || '').trim().toLowerCase()}`;
export const healthTitle = (h) => (h.name ? `${h.type} ${h.name}` : h.type);

/** O que ainda vai acontecer: só o registro mais recente de cada tipo/nome vale. [{ rec, date }] em ordem. */
export function petPending(pet, today) {
  const latest = new Map();
  (pet.health || []).forEach((h) => { const cur = latest.get(keyOf(h)); if (!cur || h.date > cur.date) latest.set(keyOf(h), h); });
  return [...latest.values()]
    .map((rec) => ({ rec, date: rec.date > today ? rec.date : (isIso(rec.next) ? rec.next : '') }))
    .filter((x) => x.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Registro novo a partir do pendente, feito hoje, com o mesmo intervalo do anterior. */
export function repeatHealth(rec, today) {
  const gap = isIso(rec.next) ? daysBetween(rec.date, rec.next) : 0;
  return { type: rec.type, name: rec.name || '', date: today, next: gap > 0 ? addDays(today, gap) : '' };
}

export function petBirthday(pet, today) {
  const date = nextYearly(pet.birth, today);
  const years = date ? Number(date.slice(0, 4)) - Number(pet.birth.slice(0, 4)) : 0;
  return years > 0 ? { date, years } : null;
}

export const sortWeights = (pet) => [...(pet.weights || [])].sort((a, b) => a.date.localeCompare(b.date));

/** Pontos do gráfico de peso: x pelo tempo real, y pela faixa de valores. */
export function weightPoints(list, w, h, pad) {
  const kg = list.map((x) => Number(x.kg));
  const min = Math.min(...kg);
  const span = Math.max(...kg) - min;
  const days = daysBetween(list[0].date, list[list.length - 1].date);
  return list.map((x, i) => ({
    x: Math.round((pad + (days ? daysBetween(list[0].date, x.date) / days : i / Math.max(1, list.length - 1)) * (w - 2 * pad)) * 10) / 10,
    y: Math.round((span ? h - pad - ((kg[i] - min) / span) * (h - 2 * pad) : h / 2) * 10) / 10
  }));
}

/** Gastos do animal dentro de state.vida.money; os de Pets sem dono entram quando só há um animal. */
export function petSpending(entries, petId, onlyPet, today) {
  const list = (entries || []).filter((e) => e.type === 'saida' && (e.petId === petId || (onlyPet && e.category === 'Pets' && !e.petId)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const sum = (prefix) => list.filter((e) => String(e.date).startsWith(prefix)).reduce((n, e) => n + (Number(e.amount) || 0), 0);
  return { list, month: sum(today.slice(0, 7)), year: sum(today.slice(0, 4)) };
}
