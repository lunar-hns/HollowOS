/**
 * Vida: cabeçalho, navegação entre seções, modo edição (lápis) e a tela inicial com os botões.
 *
 * Regra do app: sem o lápis, as telas servem para ver e marcar (tomar remédio, avançar
 * episódio, pagar conta). Com o lápis, aparecem os controles para editar, mover e apagar.
 */
import { state } from '../state.js';
import { esc, plural, todayISO } from '../utils.js';
import { icon } from '../icons.js';
import { calcCurrentStreak } from './dados.js';
import { isHidden } from '../services/registry.js';
import { daysBetween } from '../services/lifeModel.js';

/** Botões da Vida, em grupos. Módulos (docs/MODULOS.md) e telas antigas convivem na mesma grade. */
export const VIDA_GROUPS = [
  { label: '', tabs: [
    { id: 'agenda', label: 'Agenda', ico: 'clock' },
    { id: 'eventos', label: 'Eventos', ico: 'calendar' }
  ] },
  { label: 'Corpo', tabs: [
    { id: 'saude', label: 'Saúde', ico: 'heart' },
    { id: 'bemestar', label: 'Bem-estar', ico: 'activity' },
    { id: 'autocuidado', label: 'Autocuidado', ico: 'sparkles' }
  ] },
  { label: 'Casa e dinheiro', tabs: [
    { id: 'dinheiro', label: 'Dinheiro', ico: 'wallet' },
    { id: 'casa', label: 'Casa', ico: 'home' },
    { id: 'listas', label: 'Listas', ico: 'check' },
    { id: 'documentos', label: 'Documentos', ico: 'folder' }
  ] },
  { label: 'Pessoas e lazer', tabs: [
    { id: 'relacoes', label: 'Relações', ico: 'users' },
    { id: 'pet', label: 'Pet', ico: 'paw' },
    { id: 'viagens', label: 'Viagens', ico: 'plane' },
    { id: 'biblioteca', label: 'Biblioteca', ico: 'book' },
    { id: 'noticias', label: 'Notícias', ico: 'globe' }
  ] },
  { label: 'Crescer', tabs: [
    { id: 'metas', label: 'Metas', ico: 'target' },
    { id: 'eu', label: 'Eu', ico: 'user' },
    { id: 'carreira', label: 'Carreira', ico: 'briefcase' },
    { id: 'conquistas', label: 'Conquistas', ico: 'trophy' },
    { id: 'dados', label: 'Dados', ico: 'layers' }
  ] }
];
export const VIDA_TABS = VIDA_GROUPS.flatMap((g) => g.tabs);

/** Seções antigas que viraram um módulo: links e estado salvo continuam funcionando. */
export const VIDA_ALIASES = {
  financas: 'dinheiro', gastos: 'dinheiro', cuidados: 'saude', tracker: 'saude',
  pessoas: 'relacoes', estantes: 'biblioteca', autoconhecimento: 'eu'
};
export const vidaSub = () => VIDA_ALIASES[state.subTabs.vida] || state.subTabs.vida || 'hoje';

export const vidaEdit = () => !!state.ui.vidaEditMode;

/** Ações de deslizar/menu só existem no modo edição. */
export const editOnly = (actions) => (vidaEdit() ? actions : []);

/* ---------- cuidados com intervalo (state.radar) ---------- */
/** Cada cuidado mora numa seção só; categoria desconhecida ou seção escondida cai em Saúde. */
const CARE_HOMES = [['Beleza', 'autocuidado'], ['Casa', 'casa'], ['Pets', 'pet']];
export function careHome(care) {
  const home = CARE_HOMES.find(([category]) => category === care.category)?.[1];
  return home && !isHidden(home) ? home : 'saude';
}
export const caresOf = (sub) => (state.radar || []).filter((r) => careHome(r) === sub);

/** Cuidados que passaram do prazo: o número no botão da seção. */
export const lateCares = (sub) => caresOf(sub).filter((r) => {
  const last = r.history?.at(-1);
  return last && daysBetween(last, todayISO()) > r.intervalDays;
}).length;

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
/** `status`: { [id]: { text, badge } }. Com o lápis, tocar num botão mostra ou esconde a seção. */
export function renderVidaHub(status = {}) {
  const today = todayISO();
  const mantra = (state.vida.selfKnowledge || []).find((b) => b.kind === 'mantra');
  const streak = calcCurrentStreak();
  const events = (state.vida.events || []).filter((e) => e.status !== 'Feito').length;
  const news = state.news?.todayBrief?.date === today ? (state.news.todayBrief.feedItems || []).length : 0;
  const all = {
    eventos: { text: events ? `${events} ${events === 1 ? 'plano' : 'planos'}` : 'Planejar algo' },
    noticias: { text: news ? `${news} de hoje` : 'Atualizar' },
    dados: { text: streak ? plural(streak, 'dia seguido', 'dias seguidos') : 'Seu histórico' },
    ...status
  };
  const editing = vidaEdit();
  const tile = (t) => {
    const st = all[t.id] || {};
    const hidden = isHidden(t.id);
    return `
      <button type="button" class="hub-tile ${editing && hidden ? 'is-off' : ''}" ${editing ? `data-action="vida-hide" data-id="${t.id}" aria-pressed="${!hidden}"` : `data-action="vida-sub" data-sub="${t.id}"`}>
        <span class="hub-tile-ico">${icon(t.ico, 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">${t.label}</span>
          ${editing ? `<span class="hub-tile-sub">${hidden ? 'Escondido' : 'Visível'}</span>` : (st.text ? `<span class="hub-tile-sub">${esc(st.text)}</span>` : '')}
        </span>
        ${st.badge && !editing ? `<span class="pending-badge">${st.badge}</span>` : ''}
      </button>`;
  };
  return `
    <section class="panel">
      ${renderVidaHeader('hoje')}
      ${editing ? '<p class="small muted mb-3">Toque para esconder o que você não usa. Nada é apagado, e o que está escondido não conta no dia.</p>' : ''}
      ${mantra && !editing ? `<div class="mantra-banner mb-3"><div class="mantra-text">“${esc(mantra.content || '')}”</div></div>` : ''}
      ${VIDA_GROUPS.map((g) => {
        const tabs = g.tabs.filter((t) => editing || !isHidden(t.id));
        return tabs.length ? `${g.label ? `<div class="label mt-3">${g.label}</div>` : ''}<div class="hub-grid vida-hub">${tabs.map(tile).join('')}</div>` : '';
      }).join('')}
    </section>
  `;
}
