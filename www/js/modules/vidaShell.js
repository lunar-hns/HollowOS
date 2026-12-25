/**
 * Vida: cabeçalho, navegação entre seções, modo edição (lápis) e o Resumo do dia.
 *
 * Regra do app: sem o lápis, as telas servem para ver e marcar (tomar remédio, avançar
 * episódio, pagar conta). Com o lápis, aparecem os controles para editar, mover e apagar.
 */
import { state } from '../state.js';
import { esc, todayISO, diffDaysFromToday, fmtShortDate, money } from '../utils.js';
import { icon } from '../icons.js';
import { calcDayScore, calcCurrentStreak } from './dados.js';

export const VIDA_TABS = [
  { id: 'hoje', label: 'Resumo', ico: 'home' },
  { id: 'cuidados', label: 'Cuidados', ico: 'heart' },
  { id: 'eventos', label: 'Eventos', ico: 'calendar' },
  { id: 'estantes', label: 'Estantes', ico: 'book' },
  { id: 'financas', label: 'Finanças', ico: 'shield' },
  { id: 'autoconhecimento', label: 'Reflexão', ico: 'sparkles' },
  { id: 'dados', label: 'Dados', ico: 'barChart' }
];

export const vidaEdit = () => !!state.ui.vidaEditMode;

/** Ações de deslizar/menu só existem no modo edição. */
export const editOnly = (actions) => (vidaEdit() ? actions : []);

/* ---------- contas: vencimento e pagamento do mês ---------- */
export const monthKey = (iso = todayISO()) => iso.slice(0, 7);

export function isPaidThisMonth(sub) {
  return !!sub?.paid?.[monthKey()];
}

/** Dias até o próximo vencimento (0 = hoje). Se já foi paga neste mês, conta até o mês seguinte. */
export function daysUntilDue(sub) {
  const today = new Date(`${todayISO()}T12:00:00`);
  const day = Math.min(28, Math.max(1, Number(sub.day) || 1));
  let due = new Date(today.getFullYear(), today.getMonth(), day, 12);
  if (isPaidThisMonth(sub)) due = new Date(today.getFullYear(), today.getMonth() + 1, day, 12);
  return Math.round((due - today) / 86400000);
}

export function dueLabel(days) {
  if (days < 0) return `Pendente · venceu há ${-days}d`;
  if (days === 0) return 'Vence hoje';
  if (days === 1) return 'Vence amanhã';
  return `Vence em ${days}d`;
}

/* ---------- cuidados ---------- */
export function careStatus() {
  const today = todayISO();
  const meds = (state.healthGroups || []).flatMap((g) => g.items || []);
  const medsTaken = meds.filter((i) => i.taken).length;
  const nextMed = meds.filter((i) => !i.taken).sort((a, b) => String(a.timeHint || '99').localeCompare(String(b.timeHint || '99')))[0] || null;
  const late = (state.radar || []).filter((r) => {
    const last = r.history?.length ? r.history[r.history.length - 1] : null;
    return last !== today && diffDaysFromToday(last) >= r.intervalDays;
  });
  return { meds: meds.length, medsTaken, nextMed, late, pending: (meds.length - medsTaken) + late.length };
}

/* ---------- cabeçalho + navegação ---------- */
export function renderVidaHeader(sub, { pencil = true, actions = '' } = {}) {
  const care = careStatus();
  return `
    <div class="between mb-3" style="gap:8px">
      <div class="sec-title">Vida</div>
      <div class="row" style="gap:6px">
        ${actions}
        ${pencil ? `<button type="button" class="btn btn-icon edit-pencil-btn ${vidaEdit() ? 'active' : ''}" data-action="vida-toggle-edit" aria-pressed="${vidaEdit()}" aria-label="Modo edição" title="Editar">${icon('edit', 15)}</button>` : ''}
      </div>
    </div>
    <nav class="vida-nav mb-3" aria-label="Seções da Vida">
      ${VIDA_TABS.map((t) => `
        <button type="button" class="vida-nav-item ${sub === t.id ? 'active' : ''}" data-action="vida-sub" data-sub="${t.id}" aria-current="${sub === t.id ? 'page' : 'false'}">
          ${icon(t.ico, 14)}<span>${t.label}</span>
          ${t.id === 'cuidados' && care.pending > 0 ? `<span class="vida-nav-badge" aria-label="${care.pending} pendentes">${care.pending}</span>` : ''}
        </button>`).join('')}
    </nav>
  `;
}

/* ---------- Resumo ---------- */
function card({ sub, ico, title, main, meta = '', tone = '' }) {
  return `
    <button type="button" class="vida-card ${tone}" data-action="vida-sub" data-sub="${sub}">
      <span class="vida-card-ico" aria-hidden="true">${icon(ico, 16)}</span>
      <span class="vida-card-body">
        <span class="vida-card-title">${title}</span>
        <span class="vida-card-main">${main}</span>
        ${meta ? `<span class="vida-card-meta">${meta}</span>` : ''}
      </span>
      <span class="dim" aria-hidden="true">${icon('chevronRight', 14)}</span>
    </button>`;
}

export function renderVidaSummary({ reflectionPrompt = '' } = {}) {
  const today = todayISO();
  const mantra = (state.vida.selfKnowledge || []).find((b) => b.kind === 'mantra');
  const care = careStatus();

  const nextEvent = (state.vida.events || [])
    .filter((e) => e.status !== 'Feito' && e.date && e.date >= today)
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0];
  const ideas = (state.vida.events || []).filter((e) => e.status !== 'Feito' && !e.date).length;

  const reading = (state.vida.mediaItems || []).filter((m) => m.status === 'Consumindo');

  const activeSubs = (state.subs || []).filter((s) => s.using);
  const nextBill = activeSubs.filter((s) => !isPaidThisMonth(s)).map((s) => ({ s, d: daysUntilDue(s) })).sort((a, b) => a.d - b.d)[0];
  const monthly = activeSubs.reduce((n, s) => n + (Number(s.price) || 0), 0);

  const answered = (state.vida.selfReflectionLog || []).some((x) => x.date === today);
  const scores = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() - i);
    return calcDayScore(d.toISOString().slice(0, 10));
  });
  const avg7 = Math.round(scores.reduce((a, b) => a + b, 0) / 7);
  const streak = calcCurrentStreak();

  const countdown = (iso) => {
    const d = -diffDaysFromToday(iso);
    return d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`;
  };

  return `
    <section class="panel">
      ${renderVidaHeader('hoje', { pencil: false })}
      ${mantra ? `<div class="mantra-banner mb-3"><div class="mantra-text">“${esc(mantra.content || '')}”</div></div>` : ''}
      <div class="vida-cards">
        ${card({
          sub: 'cuidados', ico: 'heart', title: 'Cuidados',
          tone: care.pending ? 'warn' : 'ok',
          main: care.meds ? `${care.medsTaken} de ${care.meds} itens de saúde hoje` : 'Nenhum remédio ou suplemento',
          meta: [care.nextMed ? `Próximo: ${esc(care.nextMed.name)}${care.nextMed.timeHint ? ` às ${esc(care.nextMed.timeHint)}` : ''}` : '', care.late.length ? `${care.late.length} ${care.late.length === 1 ? 'manutenção atrasada' : 'manutenções atrasadas'}` : ''].filter(Boolean).join(' · ')
        })}
        ${card({
          sub: 'eventos', ico: 'calendar', title: 'Próximo plano',
          main: nextEvent ? esc(nextEvent.title) : 'Nada marcado',
          meta: nextEvent ? `${fmtShortDate(nextEvent.date)}${nextEvent.time ? ` ${esc(nextEvent.time)}` : ''} · ${countdown(nextEvent.date)}` : (ideas ? `${ideas} ${ideas === 1 ? 'ideia' : 'ideias'} sem data` : 'Toque para planejar algo')
        })}
        ${card({
          sub: 'estantes', ico: 'book', title: 'Em andamento',
          main: reading.length ? esc(reading.slice(0, 2).map((m) => m.title).join(', ')) : 'Nada em andamento',
          meta: reading.length ? reading.slice(0, 2).map((m) => `${esc(m.title.split(':')[0])} ${m.progress || 0}${m.total ? `/${m.total}` : ''}`).join(' · ') : 'Filmes, séries, livros e jogos'
        })}
        ${card({
          sub: 'financas', ico: 'shield', title: 'Contas',
          tone: nextBill && nextBill.d <= 3 ? 'warn' : '',
          main: nextBill ? `${esc(nextBill.s.name)} · ${money(nextBill.s.price)}` : (activeSubs.length ? 'Tudo pago neste mês' : 'Nenhuma conta fixa'),
          meta: nextBill ? `${dueLabel(nextBill.d)} · ${money(monthly)}/mês no total` : (activeSubs.length ? `${money(monthly)}/mês` : '')
        })}
        ${card({
          sub: 'autoconhecimento', ico: 'sparkles', title: 'Reflexão de hoje',
          tone: answered ? 'ok' : '',
          main: answered ? 'Respondida' : esc(reflectionPrompt),
          meta: answered ? 'Veja o seu histórico de reflexões' : 'Toque para responder'
        })}
        ${card({
          sub: 'dados', ico: 'barChart', title: 'Sua semana',
          main: `${avg7}% de consistência`,
          meta: `Sequência de ${streak} ${streak === 1 ? 'dia' : 'dias'}`
        })}
      </div>
    </section>
  `;
}
