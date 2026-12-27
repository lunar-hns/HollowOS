/** Contas puras de relações (sem DOM nem state): testáveis em tests/unit. */
import { addDays, contactOverdue, daysBetween, nextYearly } from '../lifeModel.js';

export const GIFT_STATES = ['ideia', 'comprado', 'dado'];
export const nextGiftState = (s) => GIFT_STATES[(GIFT_STATES.indexOf(s) + 1) % GIFT_STATES.length];

/** Quantos anos a pessoa faz no próximo aniversário (0 = ano desconhecido). */
export function turningAge(birthday, today) {
  const next = nextYearly(birthday, today);
  const age = next ? Number(next.slice(0, 4)) - Number(birthday.slice(0, 4)) : 0;
  return age > 0 && age < 120 ? age : 0;
}

/** Aniversário e outras datas da pessoa, da mais próxima para a mais distante. */
export function personDates(p, today) {
  const out = (p.dates || []).map((d) => ({ id: d.id, label: d.title, gift: !!d.gift, date: nextYearly(d.date, today) }));
  out.push({ id: '', label: 'Aniversário', gift: true, date: nextYearly(p.birthday, today) });
  return out.filter((d) => d.date).map((d) => ({ ...d, days: daysBetween(today, d.date) })).sort((a, b) => a.days - b.days);
}

/** Próxima data em que a pessoa costuma ganhar presente. */
export const nextGiftDate = (p, today) => personDates(p, today).find((d) => d.gift) || null;

/** Há ideia guardada e nada comprado ainda. */
export const needsGift = (p) => (p.gifts || []).some((g) => g.status === 'ideia') && !(p.gifts || []).some((g) => g.status === 'comprado');

/** Quem pede atenção agora (data em até 30 dias ou hora de falar) e o resto em ordem alfabética. */
export function splitPeople(people, today, ahead = 30) {
  const near = [];
  const rest = [];
  (people || []).forEach((p) => {
    const date = personDates(p, today).find((d) => d.days <= ahead) || null;
    const late = contactOverdue(p, today);
    (date || late ? near : rest).push({ p, date, late });
  });
  near.sort((a, b) => (a.date?.days ?? 99) - (b.date?.days ?? 99) || b.late - a.late || a.p.name.localeCompare(b.p.name));
  rest.sort((a, b) => a.p.name.localeCompare(b.p.name));
  return { near, rest };
}

/** Registra a conversa de hoje guardando a anterior, para poder desmarcar. */
export function markTalk(p, iso) {
  if (p.lastContact === iso) return;
  p.prevContact = p.lastContact || '';
  p.lastContact = iso;
}
export function unmarkTalk(p, iso) {
  if (p.lastContact === iso) p.lastContact = p.prevContact || '';
}

export function peopleToday(people, today) {
  const list = people || [];
  const bdays = list.filter((p) => p.birthday && nextYearly(p.birthday, today) === today);
  const spoke = (p) => p.lastContact === today;
  const out = bdays.length > 2
    ? [{ id: 'parabens', ico: 'heart', title: `Dar parabéns para ${bdays.length} pessoas`, sub: `${bdays.filter(spoke).length}/${bdays.length}`, part: bdays.filter(spoke).length / bdays.length, done: bdays.every(spoke), open: true }]
    : bdays.map((p) => ({ id: p.id, ico: 'heart', title: `Dar parabéns para ${p.name}`, done: spoke(p), open: false }));

  // No máximo uma conversa por dia: a que já foi feita ou, se nenhuma, a mais atrasada.
  const others = list.filter((p) => !bdays.includes(p));
  const talk = others.find((p) => spoke(p) && p.prevContact !== undefined && contactOverdue({ ...p, lastContact: p.prevContact }, today))
    || others.filter((p) => contactOverdue(p, today)).sort((a, b) => contactOverdue(b, today) - contactOverdue(a, today))[0];
  if (talk) out.push({ id: talk.id, title: `Falar com ${talk.name}`, done: spoke(talk), open: false });
  return out;
}

/** O aniversário em si já entra pela Agenda (lifeModel): aqui só as outras datas e o presente. */
export function peopleAgenda(people, today, days) {
  const limit = addDays(today, days);
  return (people || []).flatMap((p) => {
    const out = personDates(p, today).filter((d) => d.id).map((d) => ({ id: `data_${d.id}`, date: d.date, title: `${d.label} · ${p.name}`, remind: true }));
    const gift = nextGiftDate(p, today);
    // Já dentro da última semana, fica para hoje (não "atrasado") e sem repetir o aviso todo dia.
    const buyOn = gift && addDays(gift.date, -7);
    if (gift && needsGift(p)) out.push({ id: `presente_${p.id}`, ico: 'gift', date: buyOn < today ? today : buyOn, title: `Comprar presente para ${p.name}`, remind: buyOn >= today });
    return out;
  }).filter((i) => i.date <= limit);
}

/** Presentes ainda não entregues, pela data mais próxima. */
export function openGifts(people, today) {
  return (people || []).flatMap((p) => {
    const when = nextGiftDate(p, today);
    return (p.gifts || []).filter((g) => g.status !== 'dado').map((g) => ({ g, p, when }));
  }).sort((a, b) => (a.when?.days ?? 999) - (b.when?.days ?? 999) || a.p.name.localeCompare(b.p.name));
}

export function allMoments(people) {
  return (people || []).flatMap((p) => (p.moments || []).map((m) => ({ m, p })))
    .sort((a, b) => String(b.m.date || '').localeCompare(String(a.m.date || '')));
}

/** Restrições de quem vem, juntas: { rows: [{ food, names }], none: [nomes sem nada anotado] }. */
export function guestFood(guests) {
  const map = new Map();
  const none = [];
  (guests || []).forEach((p) => {
    const foods = String(p.food || '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (!foods.length) none.push(p.name);
    foods.forEach((f) => {
      const key = f.toLowerCase();
      if (!map.has(key)) map.set(key, { food: f, names: [] });
      if (!map.get(key).names.includes(p.name)) map.get(key).names.push(p.name);
    });
  });
  return { rows: [...map.values()].sort((a, b) => b.names.length - a.names.length), none };
}
