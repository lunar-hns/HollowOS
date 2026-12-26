/**
 * Vida: cabeçalho, navegação entre seções, modo edição (lápis) e a tela inicial com os botões.
 *
 * Regra do app: sem o lápis, as telas servem para ver e marcar (tomar remédio, avançar
 * episódio, pagar conta). Com o lápis, aparecem os controles para editar, mover e apagar.
 */
import { state } from '../state.js';
import { esc, todayISO, diffDaysFromToday } from '../utils.js';
import { icon } from '../icons.js';
import { calcCurrentStreak } from './dados.js';

/** Seções da Vida, na ordem dos botões da tela inicial. */
export const VIDA_TABS = [
  { id: 'agenda', label: 'Agenda', ico: 'clock', wide: true },
  { id: 'bemestar', label: 'Bem-estar', ico: 'activity' },
  { id: 'eventos', label: 'Eventos', ico: 'calendar' },
  { id: 'noticias', label: 'Notícias', ico: 'globe' },
  { id: 'cuidados', label: 'Cuidados', ico: 'heart' },
  { id: 'listas', label: 'Listas', ico: 'check' },
  { id: 'financas', label: 'Finanças', ico: 'shield' },
  { id: 'gastos', label: 'Gastos', ico: 'barChart' },
  { id: 'metas', label: 'Metas', ico: 'target' },
  { id: 'pessoas', label: 'Pessoas', ico: 'user' },
  { id: 'documentos', label: 'Documentos', ico: 'folder' },
  { id: 'estantes', label: 'Estantes', ico: 'book' },
  { id: 'autoconhecimento', label: 'Reflexão', ico: 'sparkles' },
  { id: 'dados', label: 'Dados', ico: 'layers', wide: true }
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
  const month = today.getMonth() + (isPaidThisMonth(sub) ? 1 : 0);
  // Dia 29, 30 ou 31 em mês mais curto: vale o último dia do mês.
  const day = Math.min(new Date(today.getFullYear(), month + 1, 0).getDate(), Math.max(1, Number(sub.day) || 1));
  const due = new Date(today.getFullYear(), month, day, 12);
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

/* ---------- cabeçalho das seções ---------- */
export function renderVidaHeader(sub, { pencil = true, actions = '' } = {}) {
  const tab = VIDA_TABS.find((t) => t.id === sub);
  return `
    <div class="between mb-3" style="gap:8px">
      <div class="row" style="gap:8px;min-width:0">
        ${tab ? `<button type="button" class="btn btn-icon" data-action="vida-sub" data-sub="hoje" aria-label="Voltar para Vida">${icon('chevronLeft', 18)}</button>` : ''}
        <div class="sec-title">${tab ? tab.label : 'Vida'}</div>
      </div>
      <div class="row" style="gap:6px;flex-shrink:0">
        ${actions}
        ${pencil ? `<button type="button" class="btn btn-icon edit-pencil-btn ${vidaEdit() ? 'active' : ''}" data-action="vida-toggle-edit" aria-pressed="${vidaEdit()}" aria-label="Modo edição" title="Editar">${icon('edit', 15)}</button>` : ''}
      </div>
    </div>
  `;
}

/* ---------- tela inicial: botões ---------- */
/** `extra`: status das seções calculadas em outros módulos ({ [id]: { text, badge } }). */
export function renderVidaHub(extra = {}) {
  const today = todayISO();
  const mantra = (state.vida.selfKnowledge || []).find((b) => b.kind === 'mantra');
  const care = careStatus();
  const events = (state.vida.events || []).filter((e) => e.status !== 'Feito').length;
  const reading = (state.vida.mediaItems || []).filter((m) => m.status === 'Consumindo').length;
  const active = (state.subs || []).filter((s) => s.using);
  const bill = active.filter((s) => !isPaidThisMonth(s)).map((s) => ({ s, d: daysUntilDue(s) })).sort((a, b) => a.d - b.d)[0];
  const news = state.news?.todayBrief?.date === today ? (state.news.todayBrief.feedItems || []).length : 0;
  const answered = (state.vida.selfReflectionLog || []).some((x) => x.date === today);

  const status = {
    eventos: { text: events ? `${events} ${events === 1 ? 'plano' : 'planos'}` : 'Planejar algo' },
    noticias: { text: news ? `${news} de hoje` : 'Atualizar' },
    cuidados: { text: care.pending ? 'Pendente hoje' : 'Em dia', badge: care.pending },
    financas: { text: bill ? `${bill.s.name} · ${bill.d < 0 ? 'venceu' : bill.d === 0 ? 'hoje' : `em ${bill.d}d`}` : (active.length ? 'Tudo pago' : 'Contas fixas'), badge: bill && bill.d <= 0 ? '!' : 0 },
    estantes: { text: reading ? `${reading} em andamento` : 'Filmes, livros…' },
    autoconhecimento: { text: answered ? 'Respondida hoje' : 'Pergunta do dia' },
    dados: { text: `Sequência de ${calcCurrentStreak()}d` },
    ...extra
  };

  return `
    <section class="panel">
      ${renderVidaHeader('hoje', { pencil: false })}
      ${mantra ? `<div class="mantra-banner mb-3"><div class="mantra-text">“${esc(mantra.content || '')}”</div></div>` : ''}
      <div class="hub-grid vida-hub">
        ${VIDA_TABS.map((t) => {
          const st = status[t.id] || {};
          return `
          <button type="button" class="hub-tile ${t.wide ? 'hub-tile-wide' : ''}" data-action="vida-sub" data-sub="${t.id}">
            <span class="hub-tile-ico">${icon(t.ico, 15)}</span>
            <span class="hub-tile-body">
              <span class="hub-tile-title">${t.label}</span>
              ${st.text ? `<span class="hub-tile-sub">${esc(st.text)}</span>` : ''}
            </span>
            ${st.badge ? `<span class="pending-badge">${st.badge}</span>` : ''}
          </button>`;
        }).join('')}
      </div>
    </section>
  `;
}
