/**
 * Vida › gestão do dia a dia: Agenda, Metas, Listas e Documentos.
 * Tudo em state.vida (vai no backup e no sync). Tocar num item abre para editar.
 */
import { state, saveState } from '../state.js';
import { uid, esc, todayISO, fmtShortDate, fmtFullDateBR, money, toast, toastUndo, compressImageFileToDataUrl, safeImageUrl } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { renderSwipeRow } from '../services/swipe.js';
import { buildAgenda, countdownLabel, daysBetween } from '../services/lifeModel.js';
import { modulesAgenda } from '../services/registry.js';
import { HORIZONS, goalHorizon, goalProgress, linesToSteps, nextStep, stepTaskState } from '../services/models/eu.js';
import { upcomingDates } from '../services/weather.js';
import { renderVidaHeader } from './vidaShell.js';
import { addBtn, byId, empty, field, input, num, openForm, removeWithUndo, select, val } from './formKit.js';
const GOAL_AREAS = ['Pessoal', 'Saúde', 'Dinheiro', 'Trabalho', 'Estudos', 'Casa', 'Relações'];
const DOC_TYPES = ['Documento', 'Seguro', 'Garantia', 'Contrato', 'Veículo', 'Exame', 'Outro'];
const LIST_MODELS = [
  { name: 'Mala de viagem', items: ['Documentos', 'Carregador', 'Remédios', 'Roupas', 'Itens de higiene'] },
  { name: 'Sair de casa', items: ['Chaves', 'Carteira', 'Celular', 'Fone', 'Água'] },
  { name: 'Desejos', items: [] }
];
const AGENDA_META = {
  evento: { ico: 'calendar', label: 'Evento' },
  aniversario: { ico: 'heart', label: 'Aniversário' },
  documento: { ico: 'shield', label: 'Documento' },
  meta: { ico: 'target', label: 'Meta' },
  conta: { ico: 'clock', label: 'Conta' },
  tarefa: { ico: 'check', label: 'Tarefa' }
};

/** Coleções de state.vida, criadas na primeira vez que são usadas. */
function col(key) {
  if (!Array.isArray(state.vida[key])) state.vida[key] = [];
  return state.vida[key];
}

const find = (key, el) => col(key).find((x) => x.id === el.dataset.id);

/* ==================== AGENDA ==================== */
export function renderAgenda() {
  const today = todayISO();
  const items = buildAgenda(state, today, 30, modulesAgenda(today, 30));
  const groups = [
    ['Atrasado', items.filter((i) => i.date < today)],
    ['Hoje', items.filter((i) => i.date === today)],
    ['Próximos 7 dias', items.filter((i) => i.date > today && daysBetween(today, i.date) <= 7)],
    ['Depois', items.filter((i) => daysBetween(today, i.date) > 7)]
  ];
  const row = (i) => {
    const m = AGENDA_META[i.kind] || { ico: i.ico || 'clock', label: i.label || '' };
    const late = i.date < today;
    return `
      <button type="button" class="diet-pick-row" data-action="${i.kind === 'evento' ? 'ev-open' : i.tab ? 'switch-tab' : 'vida-sub'}" ${i.tab ? `data-tab="${esc(i.tab)}"` : ''} data-sub="${i.sub}" data-id="${esc(i.id)}">
        <span class="hub-tile-ico" aria-hidden="true">${icon(m.ico, 15)}</span>
        <span class="flex-1" style="min-width:0">
          <span class="small bold vg-ag">${esc(i.title)}</span>
          <span class="tiny muted">${m.label} · ${fmtShortDate(i.date)}${i.time ? ` às ${esc(i.time)}` : ''}${i.amount ? ` · ${money(i.amount)}` : ''}</span>
        </span>
        <span class="tiny mono ${late ? 'amber' : 'muted'}">${countdownLabel(daysBetween(today, i.date))}</span>
      </button>`;
  };
  const dates = upcomingDates(today, 45);
  return `
    <section class="panel">
      ${renderVidaHeader('agenda', { pencil: false, actions: addBtn('ev-add', 'Evento') })}
      ${groups.filter(([, l]) => l.length).map(([title, l]) => `
        <div class="col mb-3" style="gap:6px">
          <div class="between"><span class="label mb-0">${title}</span><span class="tiny muted">${l.length}</span></div>
          <div class="list-stack">${l.map(row).join('')}</div>
        </div>`).join('') || empty('Nada nos próximos 30 dias', 'Eventos, aniversários, contas, prazos e vencimentos aparecem aqui sozinhos.')}
      ${dates.length ? `
        <details class="vida-details">
          <summary><span class="label mb-0">Feriados e datas</span><span class="tiny muted">${dates.length}</span></summary>
          <div class="list-stack mt-2">
            ${dates.map((d) => `
              <div class="between card" style="padding:9px 12px;gap:8px">
                <span class="small flex-1">${esc(d.label)}</span>
                <span class="tiny mono muted">${fmtShortDate(d.date)} · ${countdownLabel(daysBetween(today, d.date))}</span>
              </div>`).join('')}
          </div>
        </details>` : ''}
    </section>`;
}

/* ==================== METAS ==================== */
const goalChk = (action, g, on, label, step = '') => `
  <button type="button" class="meta-chk" data-action="${action}" data-id="${esc(g.id)}" ${step ? `data-step="${esc(step)}"` : ''} aria-pressed="${on}" aria-label="${esc(label)}"><span class="chk ${on ? 'on' : ''}" aria-hidden="true">${on ? '✓' : ''}</span></button>`;

function renderNextStep(g, today) {
  const next = nextStep(g);
  if (!next) return g.steps?.length ? '<div class="tiny muted">Todos os passos feitos.</div>' : '';
  const task = stepTaskState(next, state.standaloneTasks, today);
  const btn = {
    livre: `<button type="button" class="btn btn-ghost" data-action="vg-goal-today" data-id="${esc(g.id)}">Fazer hoje</button>`,
    'na-lista': '<span class="tiny muted">na lista de hoje</span>',
    feita: `<button type="button" class="btn" data-action="vg-goal-check" data-id="${esc(g.id)}" data-step="${esc(next.id)}">Marcar passo</button>`
  }[task];
  return `
    <div class="meta-next">
      ${goalChk('vg-goal-check', g, false, `Passo feito: ${next.text}`, next.id)}
      <span class="flex-1"><span class="tiny muted" style="display:block">${task === 'feita' ? 'Tarefa concluída' : 'Próximo passo'}</span><span class="small">${esc(next.text)}</span></span>
      ${btn}
    </div>`;
}

const isMoney = (g) => g.unit === 'R$';
const amount = (g, n) => `${isMoney(g) ? 'R$ ' : ''}${(Number(n) || 0).toLocaleString('pt-BR')}`;

function renderGoalCard(g, today) {
  const p = goalProgress(g);
  const left = g.deadline ? daysBetween(today, g.deadline) : null;
  const photo = safeImageUrl(g.photo);
  return `
    <article class="card col" style="gap:8px" id="meta-${esc(g.id)}">
      <div class="row" style="gap:8px">
        ${photo ? `<img class="meta-photo" src="${esc(photo)}" alt="">` : ''}
        <button type="button" class="diet-row-main" data-action="vg-goal-edit" data-id="${esc(g.id)}">
          <span class="small bold">${esc(g.title)}</span>
          <span class="tiny muted">${esc(g.area)}${left != null && !g.done ? ` · <span class="${left < 0 ? 'amber' : ''}">${left < 0 ? `prazo passou ${countdownLabel(left)}` : countdownLabel(left)}</span>` : ''}</span>
        </button>
        ${p.byTarget && !g.done ? `<button type="button" class="btn" data-action="vg-goal-step" data-id="${esc(g.id)}" aria-label="Avançar ${esc(g.title)}">+${Number(g.step) || 1}</button>` : ''}
        ${goalChk('vg-goal-done', g, !!g.done, `Concluir ${g.title}`)}
      </div>
      ${p.has ? `<div class="prog"><i style="width:${p.pct}%"></i></div>` : ''}
      ${p.byTarget ? `<div class="tiny mono muted">${amount(g, g.current)} de ${amount(g, g.target)}${isMoney(g) ? '' : ` ${esc(g.unit || '')}`} · ${p.pct}%</div>` : ''}
      ${g.done ? '' : renderNextStep(g, today)}
      ${p.steps > 1 ? `
        <details class="vida-details" id="meta-p-${esc(g.id)}">
          <summary><span class="tiny muted">Passos</span><span class="tiny mono muted meta-sum">${p.doneSteps}/${p.steps}</span></summary>
          ${g.steps.map((s) => `<div class="meta-step">${goalChk('vg-goal-check', g, !!s.done, s.text, s.id)}<span class="small flex-1 ${s.done ? 'strike muted' : ''}">${esc(s.text)}</span></div>`).join('')}
        </details>` : ''}
    </article>`;
}

export function renderMetas() {
  const today = todayISO();
  const goals = state.vida.goals || [];
  const open = goals.filter((g) => !g.done).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
  const done = goals.filter((g) => g.done);
  const groups = HORIZONS.map((h) => ({ ...h, goals: open.filter((g) => goalHorizon(g, today) === h.id) })).filter((h) => h.goals.length);
  return `
    <section class="panel meta">
      ${renderVidaHeader('metas', { pencil: false, actions: addBtn('vg-goal-add', 'Meta') })}
      ${groups.map((h) => `
        <div class="col mb-3" id="meta-g-${h.id}">
          <div class="between"><span class="label mb-0">${h.label}</span><span class="tiny muted">${h.goals.length}</span></div>
          ${h.goals.map((g) => renderGoalCard(g, today)).join('')}
        </div>`).join('') || empty('Nenhuma meta em aberto', 'Com número, com passos ou só para marcar.')}
      ${done.length ? `
        <details class="vida-details mt-3" id="meta-feitas">
          <summary><span class="label mb-0">Concluídas</span><span class="tiny muted meta-sum">${done.length}</span></summary>
          <div class="col mt-2" style="gap:8px">${done.map((g) => renderGoalCard(g, today)).join('')}</div>
        </details>` : ''}
    </section>`;
}

function openGoalForm(item, render) {
  let photo = item?.photo || '';
  openForm({
    title: item ? 'Editar meta' : 'Nova meta',
    body: `
      ${field('O que você quer alcançar', input('vg-t', item?.title, 'placeholder="Ex: Guardar para a viagem"'))}
      <div class="grid-2">
        ${field('Área', select('vg-ar', GOAL_AREAS, item?.area))}
        ${field('Prazo (opcional)', input('vg-dl', item?.deadline, 'type="date"'))}
      </div>
      ${field('Passos, um por linha (opcional)', `<textarea class="textarea" id="vg-ps" placeholder="O primeiro bem pequeno">${esc((item?.steps || []).map((s) => s.text).join('\n'))}</textarea>`)}
      <div class="grid-2">
        ${field('Alvo (opcional)', input('vg-tg', item?.target || '', 'type="number" min="0" step="any" placeholder="Ex: 12"'))}
        ${field('Unidade', input('vg-u', item?.unit, 'placeholder="livros, R$, km"'))}
      </div>
      <details class="vida-details">
        <summary><span class="small">Mais opções</span></summary>
        <div class="grid-2 mt-2">
          ${field('Já tenho', input('vg-cu', item?.current || 0, 'type="number" min="0" step="any"'))}
          ${field('Botão soma', input('vg-st', item?.step || 1, 'type="number" min="0" step="any"'))}
        </div>
        ${field('Sem prazo, fica em', `<select class="select" id="vg-hz">${[...HORIZONS].reverse().map((h) => `<option value="${h.id}" ${(item?.horizon || 'dia') === h.id ? 'selected' : ''}>${h.label}</option>`).join('')}</select>`)}
        <div class="row">
          <img class="meta-photo ${photo ? '' : 'hidden'}" id="vg-ph" src="${esc(safeImageUrl(photo))}" alt="">
          <label class="btn btn-ghost flex-1">Foto<input type="file" accept="image/*" class="eu-file" id="vg-pf"></label>
          <button type="button" class="btn btn-ghost ${photo ? '' : 'hidden'}" id="vg-px">Tirar foto</button>
        </div>
      </details>`,
    list: col('goals'), item, make: { done: false }, render,
    read: () => (val('vg-t') ? {
      title: val('vg-t'), area: val('vg-ar'), deadline: val('vg-dl'), target: num('vg-tg'), unit: val('vg-u'), current: num('vg-cu'), step: num('vg-st') || 1,
      horizon: val('vg-hz'), steps: linesToSteps(val('vg-ps'), item?.steps, () => uid('gs')), photo
    } : 'Dê um nome para a meta.')
  });
  const show = (src) => {
    photo = src;
    byId('vg-ph').src = src;
    ['vg-ph', 'vg-px'].forEach((id) => byId(id).classList.toggle('hidden', !src));
  };
  byId('vg-pf').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let raw;
    try {
      raw = await compressImageFileToDataUrl(file, 900, 0.8, { aspect: 'free', title: 'Ajustar foto do documento' });
    } catch (err) {
      if (err?.cancelled) return;
      raw = '';
    }
    const src = safeImageUrl(raw);
    if (!byId('vg-ph')) return;
    if (src) show(src);
    else toast('Não consegui abrir essa foto.', 'amber');
  };
  byId('vg-px').onclick = () => show('');
}

const AREA_TAG = { Saúde: 'Saúde', Trabalho: 'Trabalho', Casa: 'Casa' };

/** Manda o próximo passo para a lista de hoje, como tarefa "só hoje". */
function stepToToday(goal, render) {
  const today = todayISO();
  const step = nextStep(goal);
  if (!step || stepTaskState(step, state.standaloneTasks, today) !== 'livre') return;
  state.standaloneTasks = state.standaloneTasks || [];
  const old = state.standaloneTasks.find((t) => t.id === step.taskId);
  if (old) Object.assign(old, { title: step.text, recurrence: 'today', onlyDate: today });
  else {
    step.taskId = uid('st');
    state.standaloneTasks.unshift({ id: step.taskId, done: false, completedDate: '', title: step.text, tag: AREA_TAG[goal.area] || 'Pessoal', recurrence: 'today', days: [], onlyDate: today });
  }
  haptic('light');
  playSfx('pop');
  saveState();
  render();
  toast('Está na sua lista de hoje.', 'emerald');
}

/** Marca o passo; a tarefa de hoje ligada a ele acompanha. */
function toggleStep(goal, stepId, render) {
  const step = goal.steps?.find((s) => s.id === stepId);
  if (!step) return;
  const today = todayISO();
  step.done = !step.done;
  const p = goalProgress(goal);
  // O último passo conclui a meta; com um alvo em número, só quando ele também chegou.
  const finished = !goal.done && p.doneSteps === p.steps && (!p.byTarget || Number(goal.current) >= Number(goal.target));
  if (finished) goal.done = true;
  else if (!step.done && goal.done) goal.done = false;
  const task = (state.standaloneTasks || []).find((t) => t.id === step.taskId);
  if (task?.onlyDate === today) Object.assign(task, { done: step.done, completedDate: step.done ? today : '' });
  haptic(step.done ? 'success' : 'light');
  playSfx(finished ? 'complete' : step.done ? 'check' : 'uncheck');
  saveState();
  render();
  if (finished) goalDoneToast(goal, () => toggleStep(goal, stepId, render), render);
}

/** Meta concluída vai para o fim da página: o aviso conta para onde foi e deixa voltar. */
function goalDoneToast(goal, undo, render) {
  toastUndo(`Meta concluída: ${goal.title}`, () => { undo(); saveState(); render(); }, 'emerald');
}

/* ==================== LISTAS ==================== */
export function renderListas() {
  const lists = col('lists');
  const open = lists.find((l) => l.id === state.ui.openListId);
  if (open) {
    const doneCount = open.items.filter((i) => i.done).length;
    return `
      <section class="panel">
        <div class="between mb-3" style="gap:8px">
          <div class="row" style="gap:8px;min-width:0">
            <button type="button" class="btn btn-icon" data-action="vg-list-open" data-id="" aria-label="Voltar para as listas">${icon('chevronLeft', 18)}</button>
            <div class="sec-title trunc-1">${esc(open.name)}</div>
          </div>
          <button type="button" class="btn btn-icon" data-action="vg-list-edit" data-id="${esc(open.id)}" aria-label="Renomear ou apagar lista">${icon('edit', 15)}</button>
        </div>
        <div class="row mb-3" style="gap:6px">
          <input class="input flex-1" id="vg-li" placeholder="Adicionar item" aria-label="Adicionar item" autocomplete="off" enterkeyhint="done">
          <button type="button" class="btn btn-primary" data-action="vg-item-add" aria-label="Adicionar">${icon('plus', 16)}</button>
        </div>
        <div class="list-stack">
          ${open.items.map((i) => `
            <div class="row" style="gap:4px">
              <button type="button" class="diet-pick-row" data-action="vg-item-toggle" data-id="${esc(i.id)}" aria-pressed="${!!i.done}">
                <span class="chk ${i.done ? 'on' : ''}" aria-hidden="true">${i.done ? '✓' : ''}</span>
                <span class="small flex-1 ${i.done ? 'strike' : ''}">${esc(i.text)}</span>
              </button>
              <button type="button" class="btn btn-icon" data-action="vg-item-del" data-id="${esc(i.id)}" aria-label="Apagar ${esc(i.text)}">${icon('x', 13)}</button>
            </div>`).join('') || '<p class="tiny muted">Lista vazia. Escreva o primeiro item acima.</p>'}
        </div>
        ${doneCount ? `
          <div class="row-wrap mt-3" style="gap:6px">
            <button type="button" class="btn btn-sm btn-ghost" data-action="vg-list-uncheck">Desmarcar tudo</button>
            <button type="button" class="btn btn-sm btn-ghost" data-action="vg-list-clear">Apagar marcados (${doneCount})</button>
          </div>` : ''}
      </section>`;
  }
  return `
    <section class="panel">
      ${renderVidaHeader('listas', { pencil: false, actions: addBtn('vg-list-add', 'Lista') })}
      ${lists.length ? `
        <div class="hub-grid">
          ${lists.map((l) => `
            <button type="button" class="hub-tile" data-action="vg-list-open" data-id="${esc(l.id)}">
              <span class="hub-tile-ico">${icon('check', 15)}</span>
              <span class="hub-tile-body"><span class="hub-tile-title">${esc(l.name)}</span><span class="hub-tile-sub">${l.items.filter((i) => i.done).length}/${l.items.length}</span></span>
            </button>`).join('')}
        </div>` : empty('Nenhuma lista ainda', 'Comece do zero ou use um modelo.')}
      <div class="label mt-3">Modelos</div>
      <div class="row-wrap" style="gap:6px">
        ${LIST_MODELS.map((m, i) => `<button type="button" class="btn btn-sm btn-ghost" data-action="vg-list-model" data-idx="${i}">${m.name}</button>`).join('')}
      </div>
    </section>`;
}

const openList = () => col('lists').find((l) => l.id === state.ui.openListId);

function createList(name, items, render) {
  const list = { id: uid('ls'), name, items: items.map((text) => ({ id: uid('li'), text, done: false })) };
  col('lists').unshift(list);
  state.ui.openListId = list.id;
  saveState();
  render();
}

function openListForm(item, render) {
  const lists = col('lists');
  openModal(item ? 'Editar lista' : 'Nova lista', field('Nome', input('vg-n', item?.name, 'placeholder="Ex: Festa de aniversário"'), true), `
    ${item ? '<button type="button" class="btn btn-ghost" id="vg-del">Apagar</button>' : ''}
    <button type="button" class="btn btn-primary" id="vg-save">Salvar</button>`);
  byId('vg-save').onclick = () => {
    const name = val('vg-n');
    if (!name) return toast('Dê um nome para a lista.', 'amber');
    closeModal();
    if (!item) return createList(name, [], render);
    item.name = name;
    saveState();
    render();
  };
  if (item) byId('vg-del').onclick = () => { closeModal(); state.ui.openListId = ''; removeWithUndo(lists, item, render); };
}

function addListItem(render) {
  const list = openList();
  const text = val('vg-li');
  if (!list || !text) return;
  list.items.push({ id: uid('li'), text, done: false });
  byId('vg-li').value = '';
  saveState();
  render();
  byId('vg-li')?.focus();
}

/* ==================== DOCUMENTOS ==================== */
export function renderDocumentos() {
  const today = todayISO();
  const docs = [...col('documents')].sort((a, b) => (a.expires || '9').localeCompare(b.expires || '9'));
  return `
    <section class="panel">
      ${renderVidaHeader('documentos', { pencil: false, actions: addBtn('vg-doc-add', 'Item') })}
      <div class="list-stack">
        ${docs.map((d) => {
          const left = d.expires ? daysBetween(today, d.expires) : null;
          return renderSwipeRow({
            id: d.id,
            surfaceAttrs: `data-action="vg-doc-edit" data-id="${esc(d.id)}" role="button" tabindex="0"`,
            titleHtml: esc(d.name),
            metaHtml: [esc(d.type), d.place ? esc(d.place) : ''].filter(Boolean).join('<span class="meta-sep">·</span>'),
            trailingHtml: left == null ? '<span class="tiny muted">Sem validade</span>'
              : `<span class="tiny mono ${left <= 30 ? 'amber' : 'muted'}">${left < 0 ? 'Vencido' : fmtFullDateBR(d.expires)}<br>${countdownLabel(left)}</span>`,
            showDesktopMore: false
          });
        }).join('') || empty('Nada guardado', 'CNH, passaporte, seguro, garantia… O app avisa antes de vencer.')}
      </div>
    </section>`;
}

function openDocForm(item, render) {
  openForm({
    title: item ? 'Editar documento' : 'Novo documento ou garantia',
    body: `
      ${field('Nome', input('vg-n', item?.name, 'placeholder="Ex: CNH, garantia da geladeira"'))}
      <div class="grid-2">
        ${field('Tipo', select('vg-ty', DOC_TYPES, item?.type))}
        ${field('Vence em', input('vg-ex', item?.expires, 'type="date"'))}
      </div>
      ${field('Onde está', input('vg-pl', item?.place, 'placeholder="Ex: gaveta do quarto"'))}
      <p class="tiny muted">Não guarde números de documentos nem senhas aqui.</p>`,
    list: col('documents'), item, make: {}, render,
    read: () => (val('vg-n') ? { name: val('vg-n'), type: val('vg-ty'), expires: val('vg-ex'), place: val('vg-pl') } : 'Informe o nome.')
  });
}

/** Linha de status dos botões da tela inicial da Vida. */
export function gestaoStatus() {
  const today = todayISO();
  const goals = col('goals').filter((g) => !g.done).length;
  const items = col('lists').reduce((n, l) => n + l.items.filter((i) => !i.done).length, 0);
  const docs = col('documents').filter((d) => d.expires && daysBetween(today, d.expires) <= 30).length;
  const agenda = buildAgenda(state, today, 7, modulesAgenda(today, 7));
  // O que vem pela frente antes do que ficou para trás: o atraso já aparece no número do botão.
  const next = agenda.find((a) => a.date >= today) || agenda[0];
  const when = next ? countdownLabel(daysBetween(today, next.date)) : '';
  return {
    agenda: { title: next?.title || '', when, late: !!next && next.date < today, text: next ? `${next.title} · ${when}` : 'Semana livre', badge: agenda.filter((a) => a.date <= today).length },
    metas: { text: goals ? `${goals} em aberto` : 'Criar meta' },
    listas: { text: items ? `${items} ${items === 1 ? 'item' : 'itens'} a fazer` : 'Desejos, afazeres…' },
    documentos: { text: docs ? 'Vencendo' : 'Validade e garantia', badge: docs }
  };
}

export const GESTAO_RENDERERS = {
  agenda: renderAgenda, metas: renderMetas, listas: renderListas, documentos: renderDocumentos
};

export const GESTAO_ACTIONS = {
  'vg-goal-add': (_, render) => openGoalForm(null, render),
  'vg-goal-edit': (el, render) => { const g = find('goals', el); if (g) openGoalForm(g, render); },
  'vg-goal-today': (el, render) => { const g = find('goals', el); if (g) stepToToday(g, render); },
  'vg-goal-check': (el, render) => { const g = find('goals', el); if (g) toggleStep(g, el.dataset.step, render); },
  'vg-goal-step': (el, render) => {
    const g = find('goals', el);
    if (!g) return;
    const before = g.current;
    g.current = Math.round(((Number(g.current) || 0) + (Number(g.step) || 1)) * 100) / 100;
    if (g.current >= Number(g.target)) g.done = true;
    haptic('light');
    playSfx(g.done ? 'complete' : 'pop');
    saveState();
    render();
    if (g.done) goalDoneToast(g, () => Object.assign(g, { done: false, current: before }), render);
  },
  'vg-goal-done': (el, render) => {
    const g = find('goals', el);
    if (!g) return;
    g.done = !g.done;
    haptic(g.done ? 'success' : 'light');
    playSfx(g.done ? 'complete' : 'uncheck');
    saveState();
    render();
    if (g.done) goalDoneToast(g, () => { g.done = false; }, render);
  },

  'vg-list-open': (el, render) => { state.ui.openListId = el.dataset.id || ''; render(); },
  'vg-list-add': (_, render) => openListForm(null, render),
  'vg-list-edit': (_, render) => { if (openList()) openListForm(openList(), render); },
  'vg-list-model': (el, render) => { const m = LIST_MODELS[Number(el.dataset.idx)]; if (m) createList(m.name, m.items, render); },
  'vg-item-add': (_, render) => addListItem(render),
  'vg-item-toggle': (el, render) => {
    const it = openList()?.items.find((i) => i.id === el.dataset.id);
    if (!it) return;
    it.done = !it.done;
    haptic('light');
    playSfx(it.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'vg-item-del': (el, render) => {
    const list = openList();
    const it = list?.items.find((i) => i.id === el.dataset.id);
    if (it) removeWithUndo(list.items, Object.assign(it, { label: it.text }), render);
  },
  'vg-list-uncheck': (_, render) => { openList()?.items.forEach((i) => { i.done = false; }); saveState(); render(); },
  'vg-list-clear': (_, render) => {
    const list = openList();
    if (!list) return;
    const before = list.items;
    list.items = before.filter((i) => !i.done);
    saveState();
    render();
    toastUndo('Itens marcados apagados', () => { list.items = before; saveState(); render(); });
  },

  'vg-doc-add': (_, render) => openDocForm(null, render),
  'vg-doc-edit': (el, render) => { const d = find('documents', el); if (d) openDocForm(d, render); }
};

/** Enter no campo da lista adiciona o item (listener único, instalado no carregamento). */
export function bindListEnter(render) {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target?.id === 'vg-li') { e.preventDefault(); addListItem(render); }
  });
}
