/**
 * Vida: cabeçalho, navegação entre seções, modo edição (lápis) e a tela inicial com os botões.
 *
 * Regra do app: sem o lápis, as telas servem para ver e marcar (tomar remédio, avançar
 * episódio, pagar conta). Com o lápis, aparecem os controles para editar, mover e apagar.
 */
import { state } from '../state.js';
import { esc, todayISO } from '../utils.js';
import { icon } from '../icons.js';
import { isHidden } from '../services/registry.js';
import { daysBetween } from '../services/lifeModel.js';
import { dayItems } from '../services/dayPlan.js';
import { areaOf } from '../services/areas.js';

/** Botões da Vida, em grupos. Módulos (docs/MODULOS.md) e telas antigas convivem na mesma grade. */
export const VIDA_GROUPS = [
  { label: 'Planejar', tone: 'emerald', tabs: [
    { id: 'agenda', label: 'Agenda', ico: 'clock' },
    { id: 'eventos', label: 'Eventos', ico: 'calendar' },
    { id: 'listas', label: 'Listas', ico: 'check' },
    { id: 'metas', label: 'Metas', ico: 'target' }
  ] },
  { label: 'Corpo', tone: 'rose', tabs: [
    { id: 'saude', label: 'Saúde', ico: 'heart' },
    { id: 'bemestar', label: 'Bem-estar', ico: 'activity' },
    { id: 'autocuidado', label: 'Autocuidado', ico: 'sparkles' }
  ] },
  { label: 'Casa e dinheiro', tone: 'violet', tabs: [
    { id: 'dinheiro', label: 'Dinheiro', ico: 'wallet' },
    { id: 'casa', label: 'Casa', ico: 'home' },
    { id: 'pet', label: 'Pet', ico: 'paw' },
    { id: 'documentos', label: 'Documentos', ico: 'folder' }
  ] },
  { label: 'Pessoas e lazer', tone: 'sky', tabs: [
    { id: 'relacoes', label: 'Relações', ico: 'users' },
    { id: 'viagens', label: 'Viagens', ico: 'plane' },
    { id: 'biblioteca', label: 'Biblioteca', ico: 'book' },
    { id: 'noticias', label: 'Notícias', ico: 'globe' }
  ] },
  { label: 'Você', tone: 'emerald', tabs: [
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
  pessoas: 'relacoes', estantes: 'biblioteca', autoconhecimento: 'eu',
  arquivos: 'documentos', perfil: 'eu', pets: 'pet'
};
/** Outras palavras que a pessoa pode digitar na busca para chegar na seção. */
export const VIDA_WORDS = {
  agenda: 'calendário datas semana', eventos: 'plano encontro passeio compromisso', listas: 'afazeres checklist', metas: 'objetivo passos',
  saude: 'remédio consulta médico exame vacina água sono peso', bemestar: 'humor hábitos energia movimento', autocuidado: 'pele cabelo unhas beleza',
  dinheiro: 'conta gasto fatura dívida salário orçamento finanças', casa: 'limpeza compras mercado manutenção', pet: 'cachorro gato ração veterinário',
  documentos: 'garantia seguro contrato validade', relacoes: 'pessoas amigos família aniversário presente', viagens: 'mala passagem hotel roteiro',
  biblioteca: 'livro filme série jogo leitura emprestado', noticias: 'jornal manchetes clima', eu: 'frase carta reflexão fotos', carreira: 'trabalho vaga emprego entrega',
  conquistas: 'medalha', dados: 'gráfico revisão da semana histórico', pomodoro: 'foco cronômetro timer blocos rotina',
  referencias: 'atelie quadro referencias desenho arte moodboard zoom pureref'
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

/* ---------- barra do Hub Eu (Eu · Relações · Pets) ---------- */
export const EU_HUB_TABS = [
  { id: 'eu', label: 'Eu', ico: 'user' },
  { id: 'relacoes', label: 'Relações', ico: 'users' },
  { id: 'pet', label: 'Pets', ico: 'paw' }
];

function pendingItemsForScope(scope) {
  const today = todayISO();
  const items = dayItems(today).filter((i) => !i.done);
  if (scope === 'eu') return items.filter((i) => ['eu', 'carreira', 'relacoes', 'pet'].includes(i.mod));
  if (scope === 'org') return items.filter((i) => areaOf(i) === 'casa' || i.mod === 'viagens');
  if (scope === 'corpo') return items.filter((i) => areaOf(i) === 'corpo' && i.kind !== 'workout');
  if (scope === 'extras') return items.filter((i) => i.kind === 'news' || i.mod === 'conquistas');
  if (scope === 'estudos') return items.filter((i) => i.kind === 'study' || i.mod === 'estudos');
  if (scope === 'biblioteca') return items.filter((i) => i.mod === 'biblioteca');
  return [];
}

/** Menu recolhível no topo das abas/hubs mostrando exatamente o que gerou a bolinha de notificação. */
export function renderPendingDrawer(scope, { title = 'Pendências de hoje' } = {}) {
  const list = pendingItemsForScope(scope);
  if (!list.length) return '';
  return `
    <details class="vida-details pending-drawer mb-3">
      <summary style="min-height:44px">
        <span class="small bold">${esc(title)}</span>
        <span class="pending-badge">${list.length}</span>
      </summary>
      <div class="pending-drawer-list">
        ${list.map((i) => `
          <button type="button" class="diet-pick-row" style="min-height:48px" ${i.attrs || ''}>
            <span class="hub-tile-ico" aria-hidden="true">${icon(i.ico || 'check', 14)}</span>
            <span class="flex-1" style="min-width:0;text-align:left">
              <strong class="small trunc-1" style="display:block">${esc(i.title)}</strong>
              ${i.sub || i.group ? `<span class="tiny muted trunc-1" style="display:block">${esc(i.sub || i.group)}</span>` : ''}
            </span>
            ${i.nav ? `<span class="dim" aria-hidden="true">${icon('chevronRight', 14)}</span>` : '<span class="chk" aria-hidden="true"></span>'}
          </button>`).join('')}
      </div>
    </details>`;
}

export function renderEuHubBar(active) {
  const today = todayISO();
  const pending = dayItems(today).filter((i) => !i.done && ['eu', 'relacoes', 'pet'].includes(i.mod));
  const counts = {};
  for (const it of pending) counts[it.mod] = (counts[it.mod] || 0) + 1;
  return `
    <div class="eu-hub-bar mb-3" role="tablist" aria-label="Seções de Eu">
      ${EU_HUB_TABS.map((t) => `
        <button
          type="button"
          role="tab"
          aria-selected="${t.id === active}"
          class="eu-hub-pill ${t.id === active ? 'active' : ''}"
          style="min-height:44px"
          data-action="vida-sub"
          data-sub="${t.id}"
        >${icon(t.ico, 13)}<span>${t.label}</span>${counts[t.id] ? `<span class="eu-hub-badge mono">${counts[t.id]}</span>` : ''}</button>`).join('')}
    </div>`;
}

/** Hub dedicado da tela inicial (Organização ou Ferramentas). */
export function renderScopedHub(title, tone, items, status, pendingScope = '') {
  setPageBar({ title, back: HOME_BACK });
  const pendingList = pendingScope ? pendingItemsForScope(pendingScope) : [];
  const modCounts = {};
  for (const it of pendingList) {
    const key = it.mod || (it.kind === 'news' ? 'noticias' : '');
    if (key) modCounts[key] = (modCounts[key] || 0) + 1;
  }
  return `
    <section class="panel panel-hero" data-tone="${tone}">
      <div class="between mb-3" style="gap:8px">
        <div class="sec-title">${esc(title)}</div>
      </div>
      ${pendingScope ? renderPendingDrawer(pendingScope) : ''}
      <div class="col" style="gap:8px" data-stagger>
        ${items.map((it) => {
          const st = status[it.id] || {};
          const b = st.badge || modCounts[it.id] || 0;
          return `
            <button type="button" class="diet-pick-row scoped-hub-row tfx-ripple" style="min-height:52px" data-tone="${it.tone || tone}" data-action="vida-sub" data-sub="${it.id}">
              <span class="hub-tile-ico" aria-hidden="true">${icon(it.ico, 16)}</span>
              <span class="flex-1" style="min-width:0;text-align:left">
                <strong class="small trunc-1" style="display:block">${esc(it.label)}</strong>
                <span class="tiny muted trunc-1" style="display:block">${esc(st.text || it.sub || '')}</span>
              </span>
              ${b ? `<span class="pending-badge">${b}</span>` : ''}
              <span class="dim" aria-hidden="true">${icon('chevronRight', 15)}</span>
            </button>`;
        }).join('')}
      </div>
    </section>`;
}

const EXTRA_TITLES = { pomodoro: 'Pomodoro', fundos: 'Fundos', referencias: 'Ateliê', inspiracao: 'Inspiração', noticias: 'Notícias' };
const SCOPED_TITLES = { organizacao: 'Organização', extras: 'Ferramentas' };

/* ---------- barra de topo das telas: ‹ Voltar · TÍTULO ----------
 * Todas as telas usam a mesma barra (a de Estudos, Treino…), desenhada por app.js FORA do painel.
 * As telas da Vida informam título e destino do Voltar ao montar o cabeçalho (renderVidaHeader /
 * renderScopedHub); app.js recolhe com takePageBar() logo depois de montar a tela.
 */
export const HOME_BACK = Object.freeze({ attrs: 'data-action="go-home"', label: 'Hoje', aria: 'Voltar para Hoje' });
let pageBar = null;
export function setPageBar(bar) { pageBar = bar; }
/** Devolve e esquece a barra registrada pela tela que acabou de ser montada. */
export function takePageBar() { const bar = pageBar; pageBar = null; return bar; }

/** `back`: { attrs, label, aria } (ou null = sem Voltar). `actions`: HTML opcional à direita. */
export function renderPageBar({ title, back = null, actions = '' }) {
  return `
    <div class="hub-nav-bar is-single page-bar" role="navigation" aria-label="Navegação: ${esc(title)}">
      ${back ? `<button type="button" class="hub-back-btn tfx-ripple" ${back.attrs} aria-label="${esc(back.aria)}">${icon('chevronLeft', 16)}<span>${esc(back.label)}</span></button>` : ''}
      <span class="hub-nav-title trunc-1">${esc(title)}</span>
      ${actions ? `<span class="page-bar-actions">${actions}</span>` : ''}
    </div>
  `;
}

const backTo = (sub, label) => ({ attrs: `data-action="vida-sub" data-sub="${esc(sub)}"`, label, aria: `Voltar para ${label}` });

/** Para onde a seta de uma seção da Vida leva (mesmas regras de antes, agora com rótulo). */
export function vidaBackTarget(sub, backSub = '') {
  if (backSub) return backTo(backSub, VIDA_TABS.find((t) => t.id === backSub)?.label || SCOPED_TITLES[backSub] || 'Vida');
  const known = !!(VIDA_TABS.find((t) => t.id === sub) || EXTRA_TITLES[sub]);
  const ret = state.ui.vidaReturnTo;
  const hubMode = state.ui.navMode !== 'tabs';
  if (known && SCOPED_TITLES[ret] && sub !== ret) return backTo(ret, SCOPED_TITLES[ret]);
  if (known && hubMode && ret !== 'vida') return HOME_BACK;
  if (known) return backTo('hoje', 'Vida');
  return hubMode ? HOME_BACK : null;
}

/* ---------- cabeçalho das seções ---------- */
/**
 * Registra a barra de topo (‹ Voltar · TÍTULO) e devolve o cabeçalho de dentro do painel: título e
 * ações, como em Estudos. `discreetBack` (telas de perfil) leva as ações para a própria barra.
 */
export function renderVidaHeader(sub, { pencil = true, actions = '', discreetBack = false, backSub = '', title: customTitle = '' } = {}) {
  const tab = VIDA_TABS.find((t) => t.id === sub);
  const title = customTitle || tab?.label || EXTRA_TITLES[sub] || 'Vida';
  const back = vidaBackTarget(sub, backSub);
  const pencilBtn = pencil
    ? `<button type="button" class="${discreetBack ? 'btn-back-discreet' : 'btn btn-icon'} edit-pencil-btn ${vidaEdit() ? 'active' : ''}" data-action="vida-toggle-edit" aria-pressed="${vidaEdit()}" aria-label="Modo edição" title="${vidaEdit() ? 'Concluir edição' : 'Editar'}">${icon(vidaEdit() ? 'check' : 'edit', 15)}</button>`
    : '';
  // Telas de perfil (Eu, Relações, Pets, Carreira): as ações sobem para a barra e o painel começa direto no conteúdo.
  if (discreetBack) {
    if (back) setPageBar({ title, back, actions: actions + pencilBtn });
    return back ? '' : `<div class="row mb-2 pk-page-head" style="gap:6px;justify-content:flex-end">${actions}${pencilBtn}</div>`;
  }
  if (back) setPageBar({ title, back });
  return `
    <div class="between mb-3" style="gap:8px">
      <div class="sec-title" style="min-width:0">${esc(title)}</div>
      <div class="row" style="gap:6px;flex-shrink:0">
        ${actions}
        ${pencilBtn}
      </div>
    </div>
  `;
}

/* ---------- tela inicial da Vida ---------- */
const LIFE_RING = 2 * Math.PI * 42;

/** Widget do topo: o que a Vida tem para hoje, por grupo, e as duas informações que mais importam. */
function renderLifeWidget(status, items) {
  const rows = [
    ['Hábitos', 'emerald', items.filter((i) => i.key.startsWith('habit_'))],
    ...VIDA_GROUPS.filter((g) => g.label !== 'Planejar' && g.label !== 'Você').map((g) => {
      const ids = new Set(g.tabs.map((t) => t.id));
      return [g.label === 'Casa e dinheiro' ? 'Casa' : g.label === 'Pessoas e lazer' ? 'Pessoas' : g.label, g.tone,
        items.filter((i) => (i.mod ? ids.has(i.mod) : i.area === 'casa' ? g.label === 'Casa e dinheiro' : g.label === 'Corpo' && ['med', 'maint'].includes(i.kind)))];
    })
  ];
  const all = rows.flatMap((r) => r[2]);
  const done = all.filter((i) => i.done).length;
  const pct = all.length ? Math.round((done / all.length) * 100) : 0;
  const next = status.agenda || {};
  const info = (sub, ico, tone, title, text) => (isHidden(sub) ? '' : `
    <button type="button" class="life-info" data-tone="${tone}" data-action="vida-sub" data-sub="${sub}"><span class="hub-tile-ico">${icon(ico, 14)}</span><span><span class="tiny muted trunc-1">${title}</span><strong class="trunc-1">${esc(text)}</strong></span></button>`);
  return `
    <div class="life-hero">
      <div class="life-top">
        <button type="button" class="life-ring" data-action="day-left-open" aria-label="Vida de hoje: ${done} de ${all.length} feitos">
          <svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="42"></circle>${pct ? `<circle class="fg" cx="52" cy="52" r="42" stroke-dasharray="${LIFE_RING.toFixed(1)}" stroke-dashoffset="${(LIFE_RING * (1 - pct / 100)).toFixed(1)}"></circle>` : ''}</svg>
          <span><strong>${done}<small>/${all.length}</small></strong><span class="tiny muted">${all.length && done === all.length ? 'feito' : 'hoje'}</span></span>
        </button>
        <div class="life-bars">
          ${rows.map(([label, tone, list]) => { const n = list.filter((i) => i.done).length; return `
            <div class="diet-macro-row" data-tone="${tone}"><div class="between"><span class="diet-macro-lbl"><i></i>${label}</span><span class="tiny mono">${list.length ? `<strong>${n}</strong><span class="muted">/${list.length}</span>` : '<span class="muted">livre</span>'}</span></div>
            <div class="diet-macro-bar"><i style="width:${list.length ? Math.round((n / list.length) * 100) : 0}%"></i></div></div>`; }).join('')}
        </div>
      </div>
      <div class="life-infos">
        ${info('agenda', 'clock', 'emerald', next.when ? next.late ? `Atrasado · ${next.when}` : next.when.charAt(0).toUpperCase() + next.when.slice(1) : 'Agenda', next.title || 'Semana livre')}
        ${info('dinheiro', 'wallet', 'violet', 'Dinheiro', String(status.dinheiro?.text || 'Definir limite').replace(' para hoje', ' hoje'))}
      </div>
    </div>`;
}

/** `status`: { [id]: { text, badge } }. Com o lápis, tocar num botão mostra ou esconde a seção. */
export function renderVidaHub(status = {}, items = [], fillCard = '') {
  const mantra = (state.vida.selfKnowledge || []).find((b) => b.kind === 'mantra');
  const editing = vidaEdit();
  const tile = (t) => {
    const st = status[t.id] || {};
    const hidden = isHidden(t.id);
    return `
      <button type="button" class="hub-tile tfx-ripple ${editing && hidden ? 'is-off' : ''}" aria-label="${t.label}${st.text ? `: ${esc(st.text)}` : ''}" ${editing ? `data-action="vida-hide" data-id="${t.id}" aria-pressed="${!hidden}"` : `data-action="vida-sub" data-sub="${t.id}"`}>
        <span class="hub-tile-ico">${icon(t.ico, 17)}</span>
        <span class="hub-tile-title">${t.label}</span>
        ${st.badge && !editing ? `<span class="pending-badge">${st.badge}</span>` : ''}
      </button>`;
  };
  return `
    <section class="panel panel-hero life-panel">
      ${renderVidaHeader('hoje')}
      ${editing
        ? '<p class="small muted mb-2">Toque para esconder o que não usa. Nada é apagado.</p>'
        : renderLifeWidget(status, items) + (mantra?.content ? `<p class="life-mantra">“${esc(mantra.content)}”</p>` : '')}
      ${VIDA_GROUPS.map((g) => {
        const tabs = g.tabs.filter((t) => editing || !isHidden(t.id));
        return tabs.length ? `
          <div class="vida-group-block">
            <div class="vida-group-label">${g.label}</div>
            <div class="hub-grid is-dock vida-hub ${tabs.length === 3 ? 'cols-3' : ''}" data-tone="${g.tone}" role="group" aria-label="${g.label}">${tabs.map(tile).join('')}</div>
          </div>` : '';
      }).join('')}
    </section>
    ${editing ? '' : fillCard}
  `;
}
