/**
 * Vida › Dinheiro: contas fixas (state.subs), lançamentos (state.vida.money), compras evitadas
 * (state.impulseHistory) e, em state.mods.dinheiro, repetições, limites, dívidas, reserva, desejos e investimentos.
 */
import { state, saveState } from '../../state.js';
import { esc, fmtShortDate, plural, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { closeModal, openActionSheet, openModal } from '../../ui.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { modData, modView } from '../../services/registry.js';
import { playSfx } from '../../services/sound.js';
import { renderSwipeRow } from '../../services/swipe.js';
import { countdownLabel, daysBetween, shiftMonth } from '../../services/lifeModel.js';
import {
  agendaExtra, billPayments, billsSummary, buildInstallments, categoryBars, compound, cents, debtLeft, debtPaid, debtTotals, dueNow,
  editRepeat, endRepeat, fixedCost, flowTotals, fmtCents, freeToday, freezePastPrices, investByType, isSampleBill, lastMonth, lastPay, monthFlows,
  parseMoney, repeatIn, reservePlan, splitCents, todayBills, togglePaid, usualEntries, wishDaysLeft, yearSummary
} from '../../services/models/dinheiro.js';
import { byId, field, input, num, openForm, select, val } from '../formKit.js';
import { fillChips, moreAdd } from '../saude.js';
import { renderVidaHeader } from '../vidaShell.js';

const DEFAULTS = {
  limits: {}, repeats: [], debts: [], wishes: [], invest: [],
  reserve: { months: 0, cost: 0, until: '', moves: [] },
  sim: { start: '', monthly: 200, rate: 10, years: 5 }
};
const SPEND_CATS = ['Mercado', 'Comida fora', 'Transporte', 'Casa', 'Saúde', 'Lazer', 'Compras', 'Educação', 'Pets', 'Outros'];
const INCOME_CATS = ['Salário', 'Freela', 'Venda', 'Presente', 'Outros'];
const BILL_IDEAS = [['Aluguel', 'Casa'], ['Luz', 'Casa'], ['Água', 'Casa'], ['Internet', 'Casa'], ['Celular', 'Casa'], ['Cartão', 'Outros']];
const PAY = ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto'];
const INVEST_TYPES = ['Renda fixa', 'Tesouro', 'Poupança', 'Ações', 'Fundos imobiliários', 'Fundos', 'Previdência', 'Cripto', 'Outros'];
const WAITS = [[1, '1 dia'], [7, '7 dias'], [30, '30 dias']];
const LIST_MAX = 8;

const data = () => modData('dinheiro', DEFAULTS);
const view = () => modView('dinheiro', DEFAULTS);
const byRef = (list, el) => (list || []).find((x) => x.id === el.dataset.id);

/** Carteira para alterar; a leitura usa source(). */
function wallet() {
  const m = state.vida.money;
  if (!m || typeof m !== 'object' || !Array.isArray(m.entries)) state.vida.money = { budget: Number(m?.budget) || 0, entries: [] };
  return state.vida.money;
}

/** Contas da pessoa: as de exemplo, nunca usadas, não entram em nenhuma soma. */
const realBills = () => (state.subs || []).filter((s) => !isSampleBill(s));

function source() {
  const m = state.vida.money;
  return { ...view(), subs: realBills(), budget: Number(m?.budget) || 0, entries: Array.isArray(m?.entries) ? m.entries : [] };
}

const monthLabel = (month, opts = { month: 'long' }) => {
  const s = new Date(`${month}-15T12:00:00`).toLocaleDateString('pt-BR', opts);
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shownMonth = (src, today) => {
  const now = today.slice(0, 7);
  const m = state.ui.moneyMonth;
  return /^\d{4}-\d{2}$/.test(m || '') && m <= lastMonth(src, today) ? m : now;
};

function commit(render, sound = '') {
  if (sound) playSfx(sound);
  saveState();
  render();
}

/* ==================== PÁGINA ==================== */
const block = (id, title, sum, body) => `
  <details class="vida-details din-block" id="din-${id}">
    <summary><span class="label mb-0">${title}</span><span class="tiny muted trunc-1">${sum}</span></summary>
    <div class="col din-body">${body}</div>
  </details>`;
const none = (text, action, label, attrs = '') => `
  <div class="between din-none"><span class="small muted flex-1">${text}</span><button type="button" class="btn btn-sm btn-primary" data-action="${action}" ${attrs}>${label}</button></div>`;
const btn = (action, label, attrs = '', cls = 'btn-ghost') => `<button type="button" class="btn btn-sm ${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const prog = (pct, amber = false) => `<div class="prog ${amber ? 'amber-bar' : ''}"><i style="width:${pct}%"></i></div>`;

/** Linha tocável: título, detalhe e valor; `extra` é o botão ao lado. */
const row = ({ action, id, title, sub = '', value = '', extra = '', attrs = '' }) => `
  <div class="din-row">
    <button type="button" class="din-main" data-action="${action}" data-id="${esc(id)}" ${attrs}>
      <span class="din-text"><span class="small bold trunc-1">${esc(title)}</span>${sub ? `<span class="tiny muted">${sub.replaceAll('R$ ', 'R$\u00a0')}</span>` : ''}</span>
      ${value ? `<span class="small mono din-val">${value}</span>` : ''}
    </button>${extra}
  </div>`;

/** Um pedaço da conta não quebra no meio da linha. */
const tight = (s) => s.replaceAll(' ', '\u00a0');

function renderFree(src, today) {
  const f = freeToday(src, today);
  const tile = (type, label, ico) => `<button type="button" class="hub-tile din-big" data-action="dinheiro-novo" data-type="${type}"><span class="hub-tile-ico">${icon(ico, 15)}</span><span class="hub-tile-title">${label}</span></button>`;
  const parts = f ? [
    `${f.fromBudget ? 'limite' : 'entrou'} ${fmtCents(f.base, true)}`,
    f.spent - (f.free > 0 ? f.now : 0) && `− saiu ${fmtCents(f.spent - (f.free > 0 ? f.now : 0), true)}`,
    f.bills && `− contas ${fmtCents(f.bills, true)}`,
    f.debts && `− dívidas ${fmtCents(f.debts, true)}`,
    f.reserve && `− reserva ${fmtCents(f.reserve, true)}`,
    f.free > 0 && `÷ ${f.days} ${f.days === 1 ? 'dia' : 'dias'}`,
    f.free > 0 && f.now && `− hoje ${fmtCents(f.now, true)}`
  ].filter(Boolean).map(tight).join(' ') : '';
  return `
    ${f ? `
      <button type="button" class="din-hero mb-3" data-action="dinheiro-limites" aria-label="Pode gastar hoje ${fmtCents(f.perDay)}. Mudar limites">
        <span class="small muted">Pode gastar hoje</span>
        <strong class="din-total mono">${fmtCents(f.perDay)}</strong>
        <span class="tiny mono muted">${parts}</span>
        ${f.next ? `<span class="tiny muted">Hoje já foi. De amanhã em diante, ${fmtCents(f.next)} por dia</span>` : ''}
        ${f.free < 0 ? `<span class="tiny amber">Faltam ${fmtCents(-f.free)} para fechar o mês</span>` : ''}
      </button>` : `
      <div class="din-hero mb-3">
        <span class="small muted">Quanto dá para gastar por dia</span>
        ${btn('dinheiro-limites', 'Definir limite do mês', '', 'btn-primary')}
      </div>`}
    <div class="hub-grid">${tile('saida', 'Gastei', 'bag')}${tile('entrada', 'Recebi', 'wallet')}</div>`;
}

function billRow(r) {
  const { sub } = r;
  const paid = !!r.paidOn;
  const when = paid ? 'Paga' : r.days < 0 ? `Venceu há ${-r.days}d` : `Vence ${countdownLabel(r.days)}`;
  const attrs = { id: sub.id, month: r.month };
  const lead = r.sub.using ? `<button type="button" class="din-check-btn" data-action="dinheiro-pagar" data-id="${esc(sub.id)}" data-month="${r.month}" aria-pressed="${paid}" aria-label="${paid ? 'Desfazer pagamento de' : 'Marcar como paga:'} ${esc(sub.name)}"><span class="chk ${paid ? 'on' : ''}" aria-hidden="true">${paid ? '✓' : ''}</span></button>` : '';
  return renderSwipeRow({
    id: r.key || sub.id,
    cls: `din-bill ${paid || !sub.using ? 'is-done' : ''}`,
    surfaceAttrs: `data-action="dinheiro-conta" data-id="${esc(sub.id)}"`,
    leadingHtml: lead,
    titleHtml: `<button type="button" class="din-link trunc-1" data-action="dinheiro-conta" data-id="${esc(sub.id)}">${esc(sub.name)}</button>`,
    metaHtml: sub.using
      ? `<span class="${paid ? 'primary' : r.days <= 3 ? 'amber' : ''}">${when}</span><span class="meta-sep">·</span>${r.prev ? `de ${monthLabel(r.month).toLowerCase()}` : `Dia ${Number(sub.day) || 1}`}`
      : `Dia ${Number(sub.day) || 1}${sub.category ? `<span class="meta-sep">·</span>${esc(sub.category)}` : ''}`,
    trailingHtml: `<strong class="mono">${fmtCents(sub.using ? r.amount : cents(sub.price))}</strong>`,
    rightSwipe: sub.using ? { label: paid ? 'Desfazer' : 'Paga', ico: 'check', tone: 'accent', action: 'dinheiro-pagar', attrs } : null
  });
}

function renderBills(src, today) {
  const s = billsSummary(src.subs, today);
  const paused = src.subs.filter((x) => !x.using);
  // Em aberto primeiro, por vencimento.
  const rows = [...s.rows.filter((r) => !r.paidOn), ...s.rows.filter((r) => r.paidOn)];
  const samples = (state.subs || []).filter(isSampleBill);
  return `
    <section class="panel">
      <div class="between mb-2"><div class="sec-title">Contas de ${monthLabel(today.slice(0, 7)).toLowerCase()}</div>${rows.length ? btn('dinheiro-conta', '+ Conta') : ''}</div>
      ${rows.length ? `
        <div class="col mb-3 din-sum">
          <div class="between"><span class="small"><b class="mono">${fmtCents(s.paid)}</b> <span class="muted">de ${fmtCents(s.total)} pagos</span></span><span class="tiny mono muted">${s.pct}%</span></div>
          ${prog(s.pct)}
          <div class="tiny muted">${[s.late ? `<span class="amber">${s.late} ${s.late === 1 ? 'atrasada' : 'atrasadas'}</span>` : '', s.next ? `Próxima: ${esc(s.next.sub.name)}, ${countdownLabel(s.next.days)}` : s.late ? '' : 'Tudo pago neste mês'].filter(Boolean).join(' · ')}</div>
        </div>
        <div class="list-stack">${rows.map(billRow).join('')}</div>` : none('Nenhuma conta fixa.', 'dinheiro-conta', '+ Conta')}
      ${paused.length ? `
        <details class="vida-details mt-2" id="din-pausadas">
          <summary><span class="label mb-0">Pausadas</span><span class="tiny muted trunc-1">${paused.length} · ${fmtCents(paused.reduce((n, x) => n + cents(x.price), 0))} a menos por mês</span></summary>
          <div class="list-stack mt-2">${paused.map((sub) => billRow({ sub })).join('')}</div>
        </details>` : ''}
      ${samples.length ? `
        <details class="vida-details mt-2" id="din-exemplos">
          <summary><span class="label mb-0">Exemplos</span><span class="tiny muted trunc-1">não entram na conta</span></summary>
          <div class="col din-list mt-2">${samples.map((x) => row({ action: 'dinheiro-conta', id: x.id, title: x.name, sub: `Dia ${Number(x.day) || 1}`, value: fmtCents(cents(x.price)) })).join('')}</div>
          <div class="mt-2">${btn('dinheiro-exemplos', 'Tirar exemplos')}</div>
        </details>` : ''}
    </section>`;
}

const FLOW_NOTE = { repeat: 'todo mês', bill: 'conta fixa' };
function flowRow(f, today) {
  const debt = f.type === 'entrada' ? 'recebido' : 'pagamento';
  const note = f.src === 'debt' ? debt : FLOW_NOTE[f.src] || (f.parc ? `${Number(f.parc.n)}/${Number(f.parc.of)}` : '');
  const sub = [fmtShortDate(f.date), esc(f.category), esc(f.pay || ''), note, f.date > today ? 'previsto' : ''].filter(Boolean).join(' · ');
  const action = { bill: 'dinheiro-conta', debt: 'dinheiro-divida' }[f.src] || 'dinheiro-editar';
  return row({
    action, id: f.ref, title: f.label || f.category, sub, attrs: f.month ? `data-month="${f.month}"` : '',
    value: `<span class="${f.type === 'entrada' ? 'primary' : ''}">${f.type === 'entrada' ? '+' : '−'} ${fmtCents(f.amount)}</span>`
  });
}

function renderFlows(src, today) {
  const month = shownMonth(src, today);
  const flows = monthFlows(src, month);
  const t = flowTotals(flows);
  const bars = categoryBars(t.categories, src.limits);
  const bar = (c) => `
    <button type="button" class="din-bar" data-action="dinheiro-limites">
      <span class="between din-nowrap"><span class="tiny trunc-1">${esc(c.name)}</span><span class="tiny mono ${c.over ? 'amber' : 'muted'}">${fmtCents(c.total)}${c.limit ? ` de ${fmtCents(c.limit, true)}` : ''}</span></span>
      ${prog(c.pct, c.over)}
    </button>`;
  const more = (id, label, list) => (list.length ? `<details class="vida-details" id="din-${id}"><summary><span class="label mb-0">${label}</span><span class="tiny muted">mais ${list.length}</span></summary><div class="col din-body">${list.join('')}</div></details>` : '');
  const budget = cents(src.budget);
  const title = monthLabel(month, { month: 'long', year: 'numeric' });
  return `
    <section class="panel din-flows">
      <div class="between mb-3 din-nowrap">
        <button type="button" class="btn btn-icon" data-action="dinheiro-mes" data-dir="-1" aria-label="Mês anterior">${icon('chevronLeft', 16)}</button>
        ${month === today.slice(0, 7) ? `<strong class="small">${title}</strong>` : `<button type="button" class="btn btn-sm btn-ghost" data-action="dinheiro-mes" data-dir="0" aria-label="${title}. Voltar para o mês atual">${title}</button>`}
        <button type="button" class="btn btn-icon" data-action="dinheiro-mes" data-dir="1" aria-label="Próximo mês" ${month >= lastMonth(src, today) ? 'disabled' : ''}>${icon('chevronRight', 16)}</button>
      </div>
      ${flows.length ? `
        <div class="vida-care-sum mb-3">
          <div><b class="mono">${fmtCents(t.income)}</b><span class="tiny muted">entrou</span></div>
          <div><b class="mono">${fmtCents(t.spent)}</b><span class="tiny muted">saiu</span></div>
          <div><b class="mono ${t.balance < 0 ? 'amber' : ''}">${fmtCents(t.balance)}</b><span class="tiny muted">saldo</span></div>
        </div>` : ''}
      ${budget ? bar({ name: 'Limite do mês', total: t.spent, limit: budget, over: t.spent > budget, pct: Math.min(100, Math.round((t.spent / budget) * 100)) }) : ''}
      ${bars.length ? `<div class="col din-bars">${bars.slice(0, 4).map(bar).join('')}</div>${more('cats', 'Outras categorias', bars.slice(4).map(bar))}` : ''}
      ${flows.length ? `
        <div class="between mt-3 mb-2"><span class="label mb-0">Lançamentos</span>${budget || bars.some((c) => c.limit) ? '' : btn('dinheiro-limites', 'Definir limites')}</div>
        <div class="col din-list">${flows.slice(0, LIST_MAX).map((f) => flowRow(f, today)).join('')}</div>
        ${more('lista', 'Mais lançamentos', flows.slice(LIST_MAX).map((f) => flowRow(f, today)))}` : '<p class="small muted mb-0 mt-2">Nada anotado neste mês.</p>'}
    </section>`;
}

function renderDebts(src, today) {
  const { owe, owed } = debtTotals(src.debts);
  const open = src.debts.filter((d) => debtLeft(d) > 0).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const done = src.debts.filter((d) => debtLeft(d) <= 0);
  const line = (d) => {
    const left = debtLeft(d);
    const days = d.date ? daysBetween(today, d.date) : null;
    const receive = d.dir === 'receber';
    return row({
      action: 'dinheiro-divida', id: d.id, title: d.name,
      sub: [receive ? 'me deve' : 'devo', left && days != null ? `<span class="${days < 0 ? 'amber' : ''}">${fmtShortDate(d.date)}, ${countdownLabel(days)}</span>` : '', debtPaid(d) ? `${fmtCents(debtPaid(d))} já ${receive ? 'recebidos' : 'pagos'}` : ''].filter(Boolean).join(' · '),
      value: fmtCents(left || cents(d.total)),
      extra: left ? btn('dinheiro-abater', receive ? 'Recebi' : 'Paguei', `data-id="${esc(d.id)}" aria-label="${receive ? 'Recebi de' : 'Paguei a'} ${esc(d.name)}"`) : ''
    });
  };
  const sum = [owe && `devo ${fmtCents(owe)}`, owed && `me devem ${fmtCents(owed)}`].filter(Boolean).join(' · ') || 'tudo quitado';
  if (!src.debts.length) return '';
  return block('dividas', 'Dívidas', sum, `
    ${open.map(line).join('')}
    ${done.length ? `<details class="vida-details" id="din-quitadas"><summary><span class="label mb-0">Quitadas</span><span class="tiny muted">${done.length}</span></summary><div class="col din-body">${done.map(line).join('')}</div></details>` : ''}
    <div>${btn('dinheiro-divida', '+ Dívida')}</div>`);
}

function renderReserve(src, today) {
  const r = src.reserve;
  const p = reservePlan(r, src.subs, today);
  const moves = [...(r.moves || [])].sort((a, b) => b.date.localeCompare(a.date));
  if (!p.target && !moves.length) return '';
  const plan = p.monthly
    ? `Guardar ${fmtCents(p.monthly)} por mês até ${monthLabel(r.until, { month: 'short', year: 'numeric' }).toLowerCase()}${p.savedNow > 0 ? ` · ${fmtCents(p.savedNow)} neste mês` : ''}`
    : p.expired ? 'O prazo passou. Escolha outro no alvo.' : p.left ? `Faltam ${fmtCents(p.left)}` : p.target ? 'Alvo completo' : 'Sem alvo definido';
  const mv = (m) => row({ action: 'dinheiro-mov', id: m.id, title: m.amount < 0 ? 'Tirei' : 'Guardei', sub: fmtShortDate(m.date), value: fmtCents(cents(m.amount)) });
  return block('reserva', 'Reserva', p.target ? `${fmtCents(p.has, true)} de ${fmtCents(p.target, true)}` : fmtCents(p.has), `
    <button type="button" class="din-bar" data-action="dinheiro-reserva">
      <span class="between"><span class="small"><b class="mono">${fmtCents(p.has)}</b> <span class="muted">guardados</span></span><span class="tiny mono muted">${p.target ? `${p.pct}%` : ''}</span></span>
      ${prog(p.pct)}
      <span class="tiny muted">${p.target ? `Alvo: ${Number(r.months)} ${Number(r.months) === 1 ? 'mês' : 'meses'} de ${fmtCents(p.cost)}. ` : ''}${plan}</span>
    </button>
    <div class="row-wrap din-actions">${btn('dinheiro-guardar', 'Guardei', 'data-dir="1"', 'btn-primary')}${moves.length ? btn('dinheiro-guardar', 'Tirei', 'data-dir="-1"') : ''}${btn('dinheiro-reserva', 'Mudar alvo')}</div>
    ${moves.length ? `<details class="vida-details" id="din-movs"><summary><span class="label mb-0">Histórico</span><span class="tiny muted">${moves.length}</span></summary><div class="col din-body">${moves.map(mv).join('')}</div></details>` : ''}`);
}

function renderWishes(src, today) {
  const held = state.impulseHistory || [];
  if (!src.wishes.length && !held.length) return '';
  const saved = held.reduce((n, e) => n + cents(e.amount), 0);
  const list = [...src.wishes].sort((a, b) => wishDaysLeft(a, today) - wishDaysLeft(b, today));
  const ready = list.filter((w) => !wishDaysLeft(w, today)).length;
  const line = (w) => {
    const left = wishDaysLeft(w, today);
    const id = `data-id="${esc(w.id)}"`;
    return `<div class="col din-wish">${row({ action: 'dinheiro-desejo', id: w.id, title: w.name, sub: left ? `Pensar por mais ${left} ${left === 1 ? 'dia' : 'dias'}` : 'A espera terminou. Ainda quer?', value: Number(w.price) ? fmtCents(cents(w.price)) : '' })}
      ${left ? '' : `<div class="row-wrap din-actions">${btn('dinheiro-comprei', 'Comprei', id)}${btn('dinheiro-desisti', 'Não quero mais', id)}</div>`}</div>`;
  };
  const sum = [list.length && (ready ? `${ready} para decidir` : `${list.length} em espera`), saved && `${fmtCents(saved)} poupados`].filter(Boolean).join(' · ') || plural(held.length, 'compra evitada', 'compras evitadas');
  return block('desejos', 'Desejos', sum, `
    ${list.map(line).join('')}
    <div class="row-wrap din-actions">${btn('dinheiro-desejo', '+ Desejo', '', 'btn-primary')}${btn('open-impulse-modal', `${icon('shield', 13)} Vou comprar agora?`)}</div>
    ${held.length ? `<details class="vida-details" id="din-evitados"><summary><span class="label mb-0">Compras evitadas</span><span class="tiny muted trunc-1">${held.length} · ${fmtCents(saved)}</span></summary><div class="col din-body">${held.map((e) => row({ action: 'dinheiro-evitado', id: e.id, title: e.label, sub: fmtShortDate(e.date), value: fmtCents(cents(e.amount)) })).join('')}</div></details>` : ''}`);
}

function renderInvest(src) {
  const types = investByType(src.invest);
  const total = types.reduce((n, t) => n + t.total, 0);
  const s = src.sim;
  const start = s.start === '' ? total / 100 : s.start;
  const r = compound({ ...s, start });
  const f = (key, label, value) => field(label, input(`din-sim-${key}`, value, `data-action="dinheiro-sim" data-key="${key}" inputmode="decimal" autocomplete="off"`), true);
  const br = (v) => String(v).replace('.', ',');
  return block('invest', src.invest.length ? 'Investimentos' : 'Simulador', src.invest.length ? fmtCents(total) : 'quanto o dinheiro rende', `
    ${types.map((t) => `
      <div class="col din-group">
        <div class="between"><span class="tiny bold">${esc(t.type)}</span><span class="tiny mono muted">${fmtCents(t.total)} · ${total ? Math.round((t.total / total) * 100) : 0}%</span></div>
        ${t.items.map((i) => {
          const gain = Number(i.put) ? cents(i.value) - cents(i.put) : null;
          return row({ action: 'dinheiro-invest', id: i.id, title: i.name, sub: [gain == null ? '' : `${gain < 0 ? '' : '+'}${fmtCents(gain)}`, i.updated ? `visto em ${fmtShortDate(i.updated)}` : ''].filter(Boolean).join(' · '), value: fmtCents(cents(i.value)) });
        }).join('')}
      </div>`).join('')}
    ${types.length ? `<div>${btn('dinheiro-invest', '+ Investimento')}</div>
    <details class="vida-details" id="din-simulador">
      <summary><span class="label mb-0">Simulador</span><span class="tiny muted trunc-1">quanto vira com o tempo</span></summary>` : '<div>'}
      <div class="din-2 mt-2">${f('start', 'Começo com (R$)', Number.isInteger(start) ? start : br(start.toFixed(2)))}${f('monthly', 'Por mês (R$)', br(s.monthly))}${f('rate', 'Juros ao ano (%)', br(s.rate))}${f('years', 'Anos', br(s.years))}</div>
      <div class="din-sim mt-3"><strong class="din-total mono" id="din-sim-total">${fmtCents(r.total)}</strong><span class="tiny muted">${fmtCents(r.put)} seus + ${fmtCents(r.interest)} de juros</span>
      <span class="tiny muted">Estimativa, sem impostos nem inflação. Não é recomendação de investimento.</span></div>
    ${types.length ? '</details>' : '</div>'}`);
}

function renderYear(src, today) {
  const now = today.slice(0, 4);
  const year = /^\d{4}$/.test(state.ui.moneyYear || '') ? state.ui.moneyYear : now;
  const y = yearSummary(src, year, today);
  if (!y.rows.length && year === now && !src.entries.some((e) => e.date < `${now}-01-01`)) return '';
  const line = (name, r, cls = '') => `<tr class="${cls}"><th scope="row">${name}</th><td>${fmtCents(r.income, true).slice(3)}</td><td>${fmtCents(r.spent, true).slice(3)}</td><td class="${r.balance < 0 ? 'amber' : ''}">${fmtCents(r.balance, true).replace('R$ ', '')}</td></tr>`;
  return block('ano', 'Resumo do ano', `${year} · saldo ${fmtCents(y.balance)}`, `
    <div class="between din-nowrap">
      <button type="button" class="btn btn-icon" data-action="dinheiro-ano" data-year="${Number(year) - 1}" aria-label="Ano anterior">${icon('chevronLeft', 16)}</button>
      <strong class="small">${year}</strong>
      <button type="button" class="btn btn-icon" data-action="dinheiro-ano" data-year="${Number(year) + 1}" aria-label="Próximo ano" ${year >= now ? 'disabled' : ''}>${icon('chevronRight', 16)}</button>
    </div>
    ${y.rows.length ? `<table class="din-year mono"><thead><tr><th scope="col">R$</th><th scope="col">Entrou</th><th scope="col">Saiu</th><th scope="col">Saldo</th></tr></thead>
      <tbody>${y.rows.map((r) => line(monthLabel(r.month, { month: 'short' }).replace('.', ''), r)).join('')}${line('Total', y, 'din-year-sum')}</tbody></table>` : '<span class="small muted">Nada anotado neste ano.</span>'}`);
}

function render() {
  const today = todayISO();
  const src = source();
  const debts = renderDebts(src, today);
  const reserve = renderReserve(src, today);
  const wishes = renderWishes(src, today);
  return `
    <section class="panel">${renderVidaHeader('dinheiro', { pencil: false })}${renderFree(src, today)}</section>
    ${renderBills(src, today)}
    ${renderFlows(src, today)}
    <section class="panel din-blocks">
      ${debts}${reserve}${wishes}${renderInvest(src)}${renderYear(src, today)}
      ${moreAdd('din-mais', [
        !debts && ['dinheiro-divida', 'Dívida'], !reserve && ['dinheiro-reserva', 'Reserva'], !wishes && ['dinheiro-desejo', 'Desejo'],
        !src.invest.length && ['dinheiro-invest', 'Investimento'], !wishes && ['open-impulse-modal', 'Vou comprar agora?']
      ].filter(Boolean))}
    </section>`;
}

/* ==================== FORMULÁRIOS ==================== */
const shorten = (s) => (s.length > 16 ? `${s.slice(0, 15).trim()}…` : s);
const money = (v) => (Number(v) ? Number(v).toFixed(2).replace('.', ',') : '');
const moneyInput = (id, value, attrs = '') => input(id, money(value), `inputmode="decimal" autocomplete="off" placeholder="0,00" ${attrs}`);
const amountOf = (id) => parseMoney(val(id));
const chips = (name, options, current) => `<div class="din-chips" role="radiogroup">${options.map((o) => {
  const [value, label] = Array.isArray(o) ? o : [o, o];
  return `<label class="din-chip"><input type="radio" name="${name}" value="${esc(value)}" ${String(value) === String(current ?? '') ? 'checked' : ''}><span>${esc(label)}</span></label>`;
}).join('')}</div>`;
const picked = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value || '';
const check = (id, label, on = false) => `<label class="din-check small"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${label}</label>`;
const isOn = (id) => !!byId(id)?.checked;
const withCurrent = (list, cur) => (cur && !list.includes(cur) ? [...list, cur] : list);

/** Altera lançamentos/repetições e devolve só o que mudou ao desfazer (o que veio depois fica). */
function removeFlow(msg, change, render) {
  const entries = [...wallet().entries];
  const repeats = [...data().repeats];
  closeModal();
  change();
  haptic('warning');
  commit(render);
  toastUndo(msg, () => {
    const w = wallet();
    const d = data();
    w.entries.push(...entries.filter((e) => !w.entries.some((x) => x.id === e.id)));
    d.repeats = [...repeats, ...d.repeats.filter((r) => !repeats.some((x) => x.id === r.id))];
    commit(render);
  });
}

function askRemove(item, rule, month, render) {
  const w = wallet();
  const d = data();
  const name = `"${(item || rule).label || (item || rule).category}" apagado`;
  const drop = (test) => () => { w.entries = w.entries.filter((e) => !test(e)); };
  const act = (label, change) => ({ label, tone: 'danger', onClick: () => removeFlow(name, change, render) });
  if (rule) {
    return openActionSheet({ title: 'Apagar repetição', actions: [
      act(`Só em ${monthLabel(month).toLowerCase()}`, () => { d.repeats = d.repeats.map((r) => (r.id === rule.id ? { ...r, skip: [...(r.skip || []), month] } : r)); }),
      act('Deste mês em diante', () => { d.repeats = endRepeat(d.repeats, rule.id, month); })
    ] });
  }
  if (item.parc) {
    const { g, n } = item.parc;
    return openActionSheet({ title: 'Apagar parcelas', actions: [
      act('Só esta parcela', drop((e) => e.id === item.id)),
      ...(n > 1 ? [act('Esta e as próximas', drop((e) => e.parc?.g === g && e.parc.n >= n))] : []),
      act('A compra inteira', drop((e) => e.parc?.g === g))
    ] });
  }
  return removeFlow(name, drop((e) => e.id === item.id), render);
}

/** Lançamento novo, edição de um lançamento (`item`) ou de uma repetição (`rule` + `month`). */
function openEntryForm({ type = 'saida', item = null, rule = null, month = '', preset = {}, onSaved = null }, render) {
  const today = todayISO();
  const occ = rule ? repeatIn(rule, month) : null;
  const cur = item || (occ ? { ...rule, date: occ.date } : preset);
  const kind = cur.type || type;
  const out = kind === 'saida';
  const isNew = !item && !rule;
  // Trecho antigo de uma repetição que já mudou depois: quem manda no fim é o trecho seguinte.
  const replaced = !!rule?.next && view().repeats.some((r) => r.id === rule.next);
  const canRepeat = item ? (!item.parc && item.date.startsWith(today.slice(0, 7))) : !replaced;
  const total = item?.parc ? wallet().entries.filter((e) => e.parc?.g === item.parc.g).reduce((n, e) => n + cents(e.amount), 0) : 0;
  // Valores lembrados: o que se repete vira um toque e o pagamento começa no último usado.
  const usual = isNew && !cur.label ? usualEntries(wallet().entries, kind, today) : [];
  const pay = cur.pay || (isNew && out ? lastPay(wallet().entries) : '');
  openModal(isNew ? (out ? 'Gastei' : 'Recebi') : 'Editar lançamento', `
    <div class="field din-amount"><label class="label" for="vg-a">Valor (R$)</label>${moneyInput('vg-a', cur.amount, 'enterkeyhint="done"')}
      ${item?.parc ? `<span class="tiny muted">Parcela ${Number(item.parc.n)} de ${Number(item.parc.of)}, compra de ${fmtCents(total)}</span>` : ''}</div>
    ${fillChips(usual.map((e) => [`${shorten(e.label || e.category)} ${fmtCents(cents(e.amount), true).slice(3)}`, { 'vg-a': money(e.amount), 'vg-l': e.label || '', 'din-cat': e.category, ...(out && e.pay ? { 'din-pay': e.pay } : {}) }]))}
    ${field('Categoria', chips('din-cat', withCurrent(out ? SPEND_CATS : INCOME_CATS, cur.category), cur.category))}
    ${out || !canRepeat ? '' : check('din-rep', 'Repetir todo mês', !!rule && rule.until !== month)}
    <details class="vida-details" ${isNew ? '' : 'open'}>
      <summary><span class="label mb-0">Detalhes</span><span class="tiny muted trunc-1">${[esc(cur.label || ''), !cur.date || cur.date === today ? 'hoje' : fmtShortDate(cur.date), esc(pay)].filter(Boolean).join(' · ')}</span></summary>
      <div class="din-2">
        ${field('Descrição (opcional)', input('vg-l', cur.label, `placeholder="${out ? 'Ex: Feira' : 'Ex: Site do João'}"`))}
        ${field('Data', input('vg-d', cur.date || today, 'type="date"'))}
      </div>
      ${out ? `
        ${field('Pagamento (opcional)', chips('din-pay', withCurrent(PAY, pay), pay))}
        ${isNew ? field('Parcelar em (vezes)', input('din-n', '', 'type="number" min="2" max="120" inputmode="numeric" placeholder="À vista"')) : ''}
        <p class="tiny muted" id="din-prev" aria-live="polite"></p>
        ${canRepeat ? check('din-rep', 'Repetir todo mês', !!rule && rule.until !== month) : ''}` : ''}
    </details>
    ${rule ? `<p class="tiny muted mb-0">${replaced ? 'Já houve outra mudança depois deste mês.' : 'A mudança vale deste mês em diante.'}</p>` : ''}`, `
    ${isNew ? '' : '<button type="button" class="btn btn-ghost" id="vg-del">Apagar</button>'}
    <button type="button" class="btn btn-primary" id="vg-save">Salvar</button>`);

  const times = () => Math.min(120, Math.floor(num('din-n')));
  const preview = () => {
    const el = byId('din-prev');
    const n = times();
    const c = cents(amountOf('vg-a'));
    if (!el) return;
    if (n < 2 || c < n) { el.textContent = ''; return; }
    const parts = splitCents(c, n);
    const first = parts.filter((p) => p === parts[0]).length;
    el.textContent = first === n ? `${n}x de ${fmtCents(parts[0])}` : `${first}x de ${fmtCents(parts[0])} e ${n - first}x de ${fmtCents(parts[n - 1])}`;
  };
  if (byId('din-n')) { byId('din-n').oninput = preview; byId('vg-a').oninput = preview; }

  const save = () => {
    const amount = amountOf('vg-a');
    if (!amount) return toast('Informe o valor.', 'amber');
    const n = times();
    const repeat = isOn('din-rep');
    if (n > 1 && repeat) return toast('Escolha repetir ou parcelar.', 'amber');
    if (n > 1 && cents(amount) < n) return toast('Valor baixo demais para tantas parcelas.', 'amber');
    const info = { amount, date: val('vg-d') || today, category: picked('din-cat') || 'Outros', label: val('vg-l'), ...(out ? { pay: picked('din-pay') } : {}) };
    const w = wallet();
    const d = data();
    const newRule = () => { const { date, ...rest } = info; d.repeats.push({ id: uid('rp'), type: kind, ...rest, from: date.slice(0, 7), day: Number(date.slice(8)), until: '', skip: [] }); };
    if (rule) {
      d.repeats = editRepeat(d.repeats, rule.id, month, canRepeat ? { ...info, stop: !repeat } : info, uid('rp'));
    } else if (item && repeat) {
      w.entries = w.entries.filter((e) => e !== item);
      newRule();
    } else if (item) {
      Object.assign(item, info);
      if (item.parc) w.entries.filter((e) => e.parc?.g === item.parc.g).forEach((e) => Object.assign(e, { category: info.category, label: info.label, pay: info.pay }));
    } else if (repeat) newRule();
    else if (n > 1) w.entries.unshift(...buildInstallments({ type: kind, ...info }, n, uid('pc')));
    else w.entries.unshift({ id: uid('vg'), type: kind, ...info });
    onSaved?.();
    haptic('success');
    closeModal();
    commit(render, 'check');
  };
  byId('vg-save').onclick = save;
  byId('vg-a').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // Sem categoria, o Enter só fecha o teclado para a escolha aparecer.
    if (picked('din-cat')) save(); else byId('vg-a').blur();
  };
  if (!isNew) byId('vg-del').onclick = () => askRemove(item, rule, month, render);
}

function openLimitsForm(render) {
  const w = wallet();
  const { limits } = view();
  const cats = [...new Set([...SPEND_CATS, ...Object.keys(limits), ...flowTotals(monthFlows(source(), todayISO().slice(0, 7))).categories.map((c) => c.name)])];
  openModal('Limites do mês', `
    ${field('Gastar no máximo por mês, com as contas (R$)', moneyInput('vg-b', w.budget))}
    <details class="vida-details" ${w.budget || Object.keys(limits).length ? 'open' : ''}>
      <summary><span class="label mb-0">Por categoria</span><span class="tiny muted">opcional</span></summary>
      <div class="din-2">${cats.map((c, i) => field(esc(c), moneyInput(`din-l-${i}`, limits[c]))).join('')}</div>
    </details>`,
  '<button type="button" class="btn btn-primary" id="vg-save">Salvar</button>');
  byId('vg-save').onclick = () => {
    wallet().budget = amountOf('vg-b');
    data().limits = Object.fromEntries(cats.map((c, i) => [c, amountOf(`din-l-${i}`)]).filter(([, v]) => v));
    closeModal();
    commit(render);
  };
}

function openBillForm(sub, render) {
  const today = todayISO();
  openForm({
    title: sub ? 'Editar conta' : 'Nova conta',
    body: `
      ${field('Nome', input('din-n', sub?.name, 'placeholder="Ex: Aluguel, internet"'))}
      ${sub ? '' : fillChips(BILL_IDEAS.filter(([n]) => !realBills().some((s) => s.name.trim().toLowerCase() === n.toLowerCase())).map(([n, c]) => [n, { 'din-n': n, 'din-c': c }]))}
      <div class="din-2">
        ${field('Valor por mês (R$)', moneyInput('din-v', sub?.price))}
        ${field('Vence no dia', input('din-d', sub?.day || Number(today.slice(8)), 'type="number" min="1" max="31" inputmode="numeric"'))}
      </div>
      ${field('Categoria (opcional)', `${input('din-c', sub?.category, 'list="din-cats"')}<datalist id="din-cats">${SPEND_CATS.map((c) => `<option value="${c}">`).join('')}</datalist>`)}
      ${sub ? check('din-off', 'Pausada (não conta no mês)', !sub.using) : check('din-paid', 'Já paguei este mês')}`,
    list: state.subs, item: null, make: {}, render,
    read: () => {
      const name = val('din-n');
      if (!name) return 'Dê um nome para a conta.';
      const info = { name, price: amountOf('din-v'), day: Math.max(1, Math.min(31, Math.round(num('din-d')) || 1)), category: val('din-c') };
      if (!sub) return { using: true, ...info, since: today, ...(isOn('din-paid') ? { paid: { [today.slice(0, 7)]: today } } : {}) };
      return info;
    }
  });
  if (!sub) {
    // Dia que já passou: quase sempre já foi paga. A marca acompanha o dia até a pessoa mexer nela.
    let touched = false;
    byId('din-paid').onchange = () => { touched = true; };
    byId('din-d').oninput = () => { if (!touched) byId('din-paid').checked = num('din-d') > 0 && num('din-d') < Number(today.slice(8)); };
    return;
  }
  // Editar e apagar têm passos próprios: preço antigo dos meses pagos e histórico de pagamentos.
  const foot = byId('vg-save').parentElement;
  foot.insertAdjacentHTML('afterbegin', '<button type="button" class="btn btn-ghost" id="vg-del">Apagar</button>');
  byId('vg-save').onclick = () => {
    const name = val('din-n');
    if (!name) return toast('Dê um nome para a conta.', 'amber');
    const using = !isOn('din-off');
    const price = amountOf('din-v');
    if (price !== Number(sub.price)) sub.paidValues = freezePastPrices(sub, today) || {};
    if (using && !sub.using) sub.since = today;
    Object.assign(sub, { name, price, day: Math.max(1, Math.min(31, Math.round(num('din-d')) || 1)), category: val('din-c'), using });
    haptic('success');
    closeModal();
    commit(render);
  };
  byId('vg-del').onclick = () => {
    closeModal();
    const idx = state.subs.indexOf(sub);
    if (idx < 0) return;
    // O que já foi pago continua no histórico como lançamento comum.
    const kept = billPayments(sub).map((p) => ({ id: p.id, type: 'saida', amount: p.amount / 100, date: p.date, category: p.category, label: p.label }));
    state.subs.splice(idx, 1);
    wallet().entries.push(...kept);
    haptic('warning');
    commit(render);
    toastUndo(`"${sub.name}" apagada`, () => {
      state.subs.splice(Math.min(idx, state.subs.length), 0, sub);
      wallet().entries = wallet().entries.filter((e) => !kept.some((k) => k.id === e.id));
      commit(render);
    });
  };
}

function openDebtForm(item, render) {
  const d = data();
  openForm({
    title: item ? 'Editar dívida' : 'Nova dívida',
    body: `
      ${field('Quem deve', chips('din-dir', [['devo', 'Eu devo'], ['receber', 'Me devem']], item?.dir || 'devo'))}
      ${field('Nome', input('din-n', item?.name, 'placeholder="Ex: Ana, cartão da loja"'))}
      <div class="din-2">
        ${field('Valor total (R$)', moneyInput('din-v', item?.total))}
        ${field('Data (opcional)', input('din-d', item?.date, 'type="date"'))}
      </div>
      ${field('Nota (opcional)', input('din-o', item?.note))}
      ${item?.payments?.length ? `<div class="label">${item.dir === 'receber' ? 'Recebido' : 'Pago'} até agora</div><div class="col din-list">${[...item.payments].sort((a, b) => b.date.localeCompare(a.date)).map((p) => row({ action: 'dinheiro-parcial', id: p.id, title: fmtCents(cents(p.amount)), sub: fmtShortDate(p.date), attrs: `data-debt="${esc(item.id)}"` })).join('')}</div>` : ''}`,
    list: d.debts, item, make: { payments: [] }, render,
    read: () => {
      if (!val('din-n')) return 'Informe o nome.';
      if (!amountOf('din-v')) return 'Informe o valor.';
      return { dir: picked('din-dir') || 'devo', name: val('din-n'), total: amountOf('din-v'), date: val('din-d'), note: val('din-o') };
    }
  });
}

/** Valor + data: pagamento de dívida e movimento da reserva. `sign` -1 grava negativo. */
function openMoveForm({ title, list, item, value, sign = 1, done = '' }, render) {
  openForm({
    title,
    body: `<div class="field din-amount"><label class="label" for="din-v">Valor (R$)</label>${moneyInput('din-v', item ? Math.abs(item.amount) : value)}</div>
      ${field('Data', input('din-d', item?.date || todayISO(), 'type="date"'), true)}`,
    list, item, make: {}, render, done,
    read: () => {
      const amount = amountOf('din-v') * sign;
      return amount ? { amount, date: val('din-d') || todayISO(), label: fmtCents(cents(amount)) } : 'Informe o valor.';
    }
  });
}

function openReserveForm(render) {
  const today = todayISO();
  const r = view().reserve;
  const p = reservePlan(r, realBills(), today);
  const fixed = fixedCost(realBills());
  openModal('Alvo da reserva', `
    <div class="din-2">
      ${field('Meses de custo fixo', input('din-m', r.months || 6, 'type="number" min="0" max="60" inputmode="numeric"'))}
      ${field('Juntar em quantos meses (opcional)', input('din-u', p.monthsLeft || '', 'type="number" min="0" max="240" inputmode="numeric"'))}
    </div>
    ${field('Custo fixo por mês (R$)', `${moneyInput('din-v', r.cost || fixed / 100)}${fixed ? `<span class="tiny muted">Suas contas somam ${fmtCents(fixed)}</span>` : ''}`)}`,
  '<button type="button" class="btn btn-primary" id="vg-save">Salvar</button>');
  byId('vg-save').onclick = () => {
    const cost = amountOf('din-v');
    const months = num('din-m');
    if (months && !cost && !fixed) return toast('Informe o custo por mês.', 'amber');
    const n = Math.floor(num('din-u'));
    // Igual à soma das contas = continua acompanhando as contas.
    Object.assign(data().reserve, { months, cost: cents(cost) === fixed ? 0 : cost, until: n ? shiftMonth(today.slice(0, 7), n - 1) : '' });
    closeModal();
    commit(render);
  };
}

function openWishForm(item, render) {
  openForm({
    title: item ? 'Editar desejo' : 'Novo desejo',
    body: `
      ${field('O que você quer', input('din-n', item?.name, 'placeholder="Ex: Fone novo"'))}
      ${field('Esperar antes de decidir', chips('din-w', WAITS, item?.wait ?? 7))}
      ${field('Preço (opcional)', moneyInput('din-v', item?.price), true)}`,
    list: data().wishes, item, make: { added: todayISO() }, render,
    read: () => (val('din-n') ? { name: val('din-n'), wait: Number(picked('din-w')) || 7, price: amountOf('din-v') } : 'Dê um nome para o desejo.')
  });
}

function openInvestForm(item, render) {
  openForm({
    title: item ? 'Editar investimento' : 'Novo investimento',
    body: `
      ${field('Nome', input('din-n', item?.name, 'placeholder="Ex: CDB do banco"'))}
      <div class="din-2">
        ${field('Quanto tem hoje (R$)', moneyInput('din-v', item?.value))}
        ${field('Tipo', select('din-t', INVEST_TYPES, item?.type))}
      </div>
      ${field('Quanto você colocou (R$, opcional)', moneyInput('din-p', item?.put), true)}`,
    list: data().invest, item, make: {}, render,
    read: () => {
      if (!val('din-n')) return 'Informe o nome.';
      const value = amountOf('din-v');
      return { name: val('din-n'), type: val('din-t'), value, put: amountOf('din-p'), updated: item && item.value === value ? item.updated : todayISO() };
    }
  });
}

function openHeldForm(item, render) {
  openForm({
    title: 'Compra evitada',
    body: `${field('O que era', input('din-n', item.label))}
      <div class="din-2">${field('Valor (R$)', moneyInput('din-v', item.amount), true)}${field('Data', input('din-d', item.date, 'type="date"'), true)}</div>`,
    list: state.impulseHistory, item, render,
    read: () => ({ label: val('din-n') || 'Gasto evitado', amount: amountOf('din-v'), date: val('din-d') || item.date })
  });
}

/* ==================== MÓDULO ==================== */
const ACTIONS = {
  'dinheiro-novo': (el, render) => openEntryForm({ type: el.dataset.type }, render),
  'dinheiro-editar': (el, render) => {
    const item = byRef(wallet().entries, el);
    const rule = item ? null : byRef(view().repeats, el);
    if (item || rule) openEntryForm({ item, rule, month: el.dataset.month || '' }, render);
  },
  'dinheiro-limites': (_, render) => openLimitsForm(render),
  'dinheiro-mes': (el, render) => {
    const now = todayISO();
    const dir = Number(el.dataset.dir);
    const next = dir ? shiftMonth(shownMonth(source(), now), dir) : now.slice(0, 7);
    state.ui.moneyMonth = next === now.slice(0, 7) ? '' : next;
    render();
  },
  'dinheiro-ano': (el, render) => { state.ui.moneyYear = el.dataset.year === todayISO().slice(0, 4) ? '' : el.dataset.year; render(); },

  'dinheiro-conta': (el, render) => openBillForm(byRef(state.subs, el) || null, render),
  'dinheiro-exemplos': (_, render) => {
    const before = [...state.subs];
    state.subs = state.subs.filter((s) => !isSampleBill(s));
    const gone = before.filter((s) => !state.subs.includes(s));
    haptic('warning');
    commit(render);
    toastUndo('Exemplos apagados', () => { state.subs.push(...gone); commit(render); });
  },
  'dinheiro-pagar': (el, render) => {
    const sub = byRef(state.subs, el);
    if (!sub) return;
    const paid = togglePaid(sub, el.dataset.month, todayISO());
    haptic(paid ? 'success' : 'light');
    commit(render, paid ? 'check' : 'uncheck');
  },

  'dinheiro-divida': (el, render) => openDebtForm(byRef(data().debts, el) || null, render),
  'dinheiro-abater': (el, render) => {
    const d = byRef(data().debts, el);
    if (!d) return;
    d.payments ||= [];
    openMoveForm({ title: d.dir === 'receber' ? `Recebi de ${d.name}` : `Paguei a ${d.name}`, list: d.payments, value: debtLeft(d) / 100 }, render);
  },
  'dinheiro-parcial': (el, render) => {
    const d = data().debts.find((x) => x.id === el.dataset.debt);
    const p = byRef(d?.payments, el);
    if (p) openMoveForm({ title: 'Editar pagamento', list: d.payments, item: p }, render);
  },

  'dinheiro-reserva': (_, render) => openReserveForm(render),
  'dinheiro-guardar': (el, render) => {
    const sign = Number(el.dataset.dir) < 0 ? -1 : 1;
    const p = reservePlan(view().reserve, realBills(), todayISO());
    openMoveForm({ title: sign < 0 ? 'Tirei da reserva' : 'Guardei na reserva', list: data().reserve.moves, value: sign > 0 ? Math.max(0, p.monthly - p.savedNow) / 100 : 0, sign }, render);
  },
  'dinheiro-mov': (el, render) => {
    const { moves } = data().reserve;
    const m = byRef(moves, el);
    if (m) openMoveForm({ title: m.amount < 0 ? 'Tirei da reserva' : 'Guardei na reserva', list: moves, item: m, sign: m.amount < 0 ? -1 : 1 }, render);
  },

  'dinheiro-desejo': (el, render) => openWishForm(byRef(data().wishes, el) || null, render),
  'dinheiro-comprei': (el, render) => {
    const w = byRef(data().wishes, el);
    if (w) openEntryForm({ preset: { amount: w.price, label: w.name, category: 'Compras' }, onSaved: () => { data().wishes = data().wishes.filter((x) => x.id !== w.id); } }, render);
  },
  'dinheiro-desisti': (el, render) => {
    const w = byRef(data().wishes, el);
    if (!w) return;
    const held = { id: uid('im'), label: w.name, amount: Number(w.price) || 0, date: todayISO() };
    data().wishes = data().wishes.filter((x) => x.id !== w.id);
    state.impulseHistory.unshift(held);
    haptic('success');
    commit(render, 'check');
    toastUndo(held.amount ? `${fmtCents(cents(held.amount))} poupados` : `"${w.name}" fora da lista`, () => {
      state.impulseHistory = state.impulseHistory.filter((x) => x.id !== held.id);
      data().wishes.push(w);
      commit(render);
    });
  },
  'dinheiro-evitado': (el, render) => { const e = byRef(state.impulseHistory, el); if (e) openHeldForm(e, render); },
  'dinheiro-invest': (el, render) => openInvestForm(byRef(data().invest, el) || null, render)
};

/** Limites do simulador: valores enormes só geram número sem sentido na tela. */
const SIM_MAX = { start: 1e8, monthly: 1e6, rate: 100, years: 60 };

export const dinheiroModule = {
  id: 'dinheiro',
  label: 'Dinheiro',
  ico: 'wallet',
  render,
  status: () => {
    const today = todayISO();
    const src = source();
    const free = freeToday(src, today);
    const spent = flowTotals(monthFlows(src, today.slice(0, 7))).spent;
    const lateDebts = src.debts.filter((d) => d.dir !== 'receber' && d.date && d.date < today && debtLeft(d) > 0).length;
    return {
      text: free ? `${fmtCents(free.perDay, true)} para hoje` : spent ? `${fmtCents(spent, true)} no mês` : 'Contas e gastos',
      badge: dueNow(src.subs, today).filter((r) => !r.paidOn && r.days < 0).length + lateDebts
    };
  },
  today: (iso) => todayBills(state.subs, iso),
  toggle: (id, iso) => {
    const cut = String(id).lastIndexOf('@');
    const sub = state.subs.find((s) => s.id === id.slice(0, cut));
    if (sub) togglePaid(sub, id.slice(cut + 1), iso);
  },
  agenda: (iso) => agendaExtra(source(), iso),
  actions: ACTIONS,
  changes: {
    'dinheiro-sim': (el, render) => {
      const { key } = el.dataset;
      if (!(key in SIM_MAX)) return;
      const n = parseMoney(el.value);
      data().sim[key] = key === 'start' && !el.value.trim() ? '' : Math.min(SIM_MAX[key], n);
      commit(render);
    }
  }
};
