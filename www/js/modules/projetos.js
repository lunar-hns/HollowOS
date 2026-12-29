import { state, saveState } from '../state.js';
import {
  uid,
  esc,
  safeHref,
  safeImageUrl,
  todayISO,
  fmtShortDate,
  money,
  toast,
  toastUndo,
  dispatchAction,
  compressImageFileToDataUrl
} from '../utils.js';
import { openModal, closeModal, openSelectSheet } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { renderSwipeRow } from '../services/swipe.js';
import { countdownLabel, daysBetween } from '../services/lifeModel.js';

const PROJECT_STATUSES = ['Ativo', 'Planejando', 'Pausado', 'Concluído'];
const INBOX_TAGS = ['Todos', 'Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Pets', 'Geral'];
const INBOX_ITEM_TAGS = ['Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Pets', 'Geral'];
const IDEA_STAGES = ['Ideia', 'Rascunho', 'Em andamento', 'Concluído'];

const PROJECT_COVER_STYLES = [
  { id: 'dvd',    label: 'Capa DVD' },
  { id: 'floppy', label: 'Disquete' },
  { id: 'photo',  label: 'Foto' },
  { id: 'folder', label: 'Pasta' }
];

export const PROJECT_COVER_BG = [
  { id: 'slate',     accent: '#38bdf8', light: false, bg: 'linear-gradient(155deg, #0d1b2a 0%, #1d3557 58%, #09131e 100%)' },
  { id: 'emerald',   accent: '#40eac4', light: false, bg: 'linear-gradient(155deg, #0b2924 0%, #164f46 58%, #071917 100%)' },
  { id: 'violet',    accent: '#c084fc', light: false, bg: 'linear-gradient(155deg, #1f1135 0%, #42226d 58%, #11091f 100%)' },
  { id: 'rose',      accent: '#fb7185', light: false, bg: 'linear-gradient(155deg, #33101d 0%, #611d36 58%, #1a0810 100%)' },
  { id: 'amber',     accent: '#fbbf24', light: false, bg: 'linear-gradient(155deg, #2d1b0a 0%, #5c3a14 58%, #170e05 100%)' },
  { id: 'obsidian',  accent: '#94a3b8', light: false, bg: 'linear-gradient(155deg, #16161b 0%, #272731 58%, #0d0d11 100%)' },
  { id: 'cream',     accent: '#0f766e', light: true,  bg: 'linear-gradient(155deg, #f3ede0 0%, #e5dac5 58%, #d9cbb1 100%)' },
  { id: 'blueprint', accent: '#60a5fa', light: false, bg: 'linear-gradient(155deg, #0a1f44 0%, #174082 58%, #07142d 100%)' }
];

function getProjectCoverPreset(project, idx = 0) {
  if (project?.coverBg) {
    const f = PROJECT_COVER_BG.find(c => c.id === project.coverBg);
    if (f) return f;
  }
  return PROJECT_COVER_BG[idx % PROJECT_COVER_BG.length];
}

function getProjectCoverStyle(project, idx = 0) {
  if (project?.coverStyle && PROJECT_COVER_STYLES.some(s => s.id === project.coverStyle)) {
    return project.coverStyle;
  }
  return PROJECT_COVER_STYLES[idx % PROJECT_COVER_STYLES.length].id;
}

export function renderProjectVisualCover(project, stats, idx = 0, { isPreview = false } = {}) {
  const style = getProjectCoverStyle(project, idx);
  const preset = getProjectCoverPreset(project, idx);
  const imgUrl = safeImageUrl(project?.coverImage || '');
  const lightCls = !imgUrl && preset.light ? 'is-light' : '';
  const pct = stats ? stats.pct : 0;

  return `
    <div class="prj-cover prj-style-${style} ${lightCls} ${imgUrl ? 'has-photo' : ''}" style="background:${preset.bg};--prj-accent:${preset.accent}">
      ${imgUrl ? `<img src="${esc(imgUrl)}" alt="" class="prj-cover-img">` : ''}
      ${style === 'dvd' ? `<span class="prj-dvd-spine" aria-hidden="true"></span><span class="prj-dvd-bar" aria-hidden="true">DVD</span>` : ''}
      ${style === 'floppy' ? `<span class="prj-floppy-shutter" aria-hidden="true"><i></i></span>` : ''}
      ${style === 'folder' ? `<span class="prj-folder-tab" aria-hidden="true"></span>` : ''}
      ${imgUrl ? `<span class="prj-cover-scrim" aria-hidden="true"></span>` : ''}

      <div class="prj-cover-body">
        <div class="prj-cover-top">
          <span class="prj-cover-pct">${pct}%</span>
        </div>
        <div class="prj-cover-bottom">
          <div class="prj-cover-title" ${isPreview ? 'id="prj-preview-title"' : ''}>${esc(project?.name || 'Novo projeto')}</div>
          <div class="prj-cover-prog"><i style="width:${pct}%"></i></div>
        </div>
      </div>
    </div>
  `;
}

/** Escolha de capa em um formulário (cursos): formato, cor ou foto do aparelho, com prévia ao vivo. */
export function coverPicker(item, idx = 0) {
  const style = getProjectCoverStyle(item, idx);
  const preset = getProjectCoverPreset(item, idx);
  return `
    <div class="cover-pick" id="cvp" data-style="${style}" data-bg="${preset.id}">
      <div class="cover-pick-prev" id="cvp-prev">${renderProjectVisualCover({ ...item, name: item?.name || 'Seu curso', coverStyle: style, coverBg: preset.id }, { pct: 40 })}</div>
      <div class="col flex-1" style="gap:8px;min-width:0">
        <div class="cover-pick-row">${PROJECT_COVER_STYLES.map((st) => `<button type="button" class="notes-tag-pill ${style === st.id ? 'active' : ''}" data-cvp-style="${st.id}">${st.label}</button>`).join('')}</div>
        <div class="nb-swatch-grid">${PROJECT_COVER_BG.map((c) => `<button type="button" class="nb-swatch-btn ${preset.id === c.id ? 'active' : ''}" style="background:${c.bg}" data-cvp-bg="${c.id}" aria-label="Cor ${c.id}"></button>`).join('')}</div>
        <div class="row" style="gap:6px"><label class="btn btn-xs btn-ghost" style="cursor:pointer">${icon('image', 12)} Foto<input type="file" accept="image/*" class="hidden" id="cvp-file"></label><button type="button" class="btn btn-xs btn-ghost" id="cvp-nophoto">Sem foto</button></div>
      </div>
      <input type="hidden" id="cvp-img" value="${esc(safeImageUrl(item?.coverImage || ''))}">
    </div>`;
}
/** Liga a escolha de capa; devolve a função que lê { coverStyle, coverBg, coverImage }. */
export function bindCoverPicker() {
  const box = document.getElementById('cvp');
  const img = document.getElementById('cvp-img');
  const read = () => ({ coverStyle: box.dataset.style, coverBg: box.dataset.bg, coverImage: img.value });
  const paint = () => {
    document.getElementById('cvp-prev').innerHTML = renderProjectVisualCover({ name: document.getElementById('fcrs-n')?.value || 'Seu curso', ...read() }, { pct: 40 });
    box.querySelectorAll('[data-cvp-style]').forEach((b) => b.classList.toggle('active', b.dataset.cvpStyle === box.dataset.style));
    box.querySelectorAll('[data-cvp-bg]').forEach((b) => b.classList.toggle('active', !img.value && b.dataset.cvpBg === box.dataset.bg));
  };
  box.onclick = (e) => {
    const style = e.target.closest('[data-cvp-style]');
    const bg = e.target.closest('[data-cvp-bg]');
    if (style) box.dataset.style = style.dataset.cvpStyle;
    else if (bg) { box.dataset.bg = bg.dataset.cvpBg; img.value = ''; }
    else if (e.target.closest('#cvp-nophoto')) img.value = '';
    else return;
    paint();
  };
  document.getElementById('cvp-file').onchange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    compressImageFileToDataUrl(file, 640, 0.82)
      .then((url) => { img.value = url; paint(); }).catch(() => toast('Não consegui abrir essa foto.', 'amber'));
  };
  document.getElementById('fcrs-n')?.addEventListener('input', paint);
  return read;
}

/* -------------------- CÁLCULOS DE PROJETO -------------------- */
function getProjectStats(project) {
  const milestones = project.milestones || [];
  let totalTasks = 0;
  let doneTasks = 0;
  let nextAction = null;

  milestones.forEach(ms => {
    (ms.tasks || []).forEach(t => {
      totalTasks++;
      if (t.done) doneTasks++;
      else if (!nextAction) nextAction = { milestoneId: ms.id, milestoneTitle: ms.title, task: t };
    });
  });

  const budgetItems = project.budget || [];
  const totalEstimated = budgetItems.reduce((sum, b) => sum + (Number(b.estimated) || 0), 0);
  const totalPaid = budgetItems.reduce((sum, b) => sum + (b.done ? (Number(b.paid) || Number(b.estimated) || 0) : (Number(b.paid) || 0)), 0);
  const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return { totalTasks, doneTasks, pct, nextAction, totalEstimated, totalPaid };
}

/** Etapa que recebe tarefa nova: a do próximo passo ou, se tudo foi feito, a última. */
function currentMilestone(project) {
  const list = project.milestones || [];
  return list.find((ms) => (ms.tasks || []).some((t) => !t.done)) || list[list.length - 1] || null;
}

function addProjectTask(project, text, mid = '', extra = {}) {
  project.milestones = project.milestones || [];
  if (!project.milestones.length) project.milestones.push({ id: uid('ms'), title: 'Primeiros passos', tasks: [] });
  const ms = project.milestones.find((m) => m.id === mid) || currentMilestone(project);
  ms.tasks = ms.tasks || [];
  const task = { id: uid('pt'), text, priority: 'Média', done: false, ...extra };
  ms.tasks.push(task);
  return task;
}

/** Prazo em poucas palavras; perto ou vencido ganha destaque e conta os dias. */
function dueHtml(project) {
  if (!project.deadline) return '';
  if (project.status === 'Concluído') return `até ${fmtShortDate(project.deadline)}`;
  const days = daysBetween(todayISO(), project.deadline);
  if (days > 7) return `até ${fmtShortDate(project.deadline)}`;
  return `<span class="${days <= 2 ? 'amber' : ''}">${days < 0 ? `prazo foi ${fmtShortDate(project.deadline)}` : `prazo ${countdownLabel(days)}`}</span>`;
}

/** Contada do fim (projeto novo entra no começo): a capa automática não muda de tela para tela nem ao criar outro. */
const coverIdx = (project) => state.projects.length - 1 - Math.max(0, state.projects.findIndex((p) => p.id === project?.id));

const quickField = (id, action, placeholder, attrs = '') => `
  <div class="row foco-quick">
    <input class="input flex-1" id="${id}" maxlength="160" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off" enterkeyhint="done" data-enter-action="${action}" ${attrs}>
    <button type="button" class="btn btn-ghost" data-action="${action}" data-for="${id}" ${attrs} aria-label="Adicionar">${icon('plus', 16)}</button>
  </div>`;

/* -------------------- RENDER SUB-NAV -------------------- */
function renderInboxRow(item) {
  const leftActions = [
    ...(!item.done ? [{ label: 'Focar', ico: 'play', tone: 'accent', action: 'session-start-task-focus', attrs: { id: item.id, title: item.text, min: '25' } }] : []),
    { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'inbox-edit', attrs: { id: item.id } },
    { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'inbox-del', attrs: { id: item.id } }
  ];

  return renderSwipeRow({
    id: item.id,
    cls: item.done ? 'is-done' : '',
    surfaceAttrs: `data-action="inbox-toggle" data-id="${esc(item.id)}" role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${item.done ? 'on' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span>`,
    titleHtml: esc(item.text),
    metaHtml: item.priority === 'Alta' && !item.done ? '<span class="danger">Alta</span>' : '',
    trailingHtml: `<button type="button" class="btn btn-xs btn-ghost foco-nowrap" data-action="inbox-sort" data-id="${esc(item.id)}" aria-label="Organizar: ${esc(item.text)}">${esc(item.tag || 'Geral')}</button>`,
    rightSwipe: {
      label: item.done ? 'Reabrir' : 'Feito',
      ico: 'check',
      tone: 'accent',
      action: 'inbox-toggle',
      attrs: { id: item.id }
    },
    leftActions
  });
}

/** Um projeto na tela principal: onde está e o que fazer agora, com marcar e começar ali mesmo. */
function renderNextStep(project) {
  const stats = getProjectStats(project);
  const next = stats.nextAction;
  const due = dueHtml(project);
  const ids = next ? `data-pid="${esc(project.id)}" data-mid="${esc(next.milestoneId)}" data-tid="${esc(next.task.id)}"` : '';
  let step;
  if (next) {
    step = `
      <div class="row foco-step">
        <button type="button" class="foco-chk" data-action="prj-step-done" ${ids} aria-label="Marcar como feito: ${esc(next.task.text)}"><span class="chk" aria-hidden="true"></span></button>
        <span class="small flex-1 foco-clamp">${esc(next.task.text)}</span>
        <button type="button" class="btn btn-sm btn-cyan" data-action="session-start-task-focus" data-id="${esc(next.task.id)}" data-title="${esc(next.task.text)}" data-min="25" aria-label="Começar 25 minutos em ${esc(next.task.text)}">${icon('play', 12)} Começar</button>
      </div>`;
  } else {
    step = `
      ${quickField(`prj-first-${esc(project.id)}`, 'prj-step-add', stats.totalTasks ? 'E agora, qual o próximo passo?' : 'Qual é o primeiro passo?', `data-pid="${esc(project.id)}"`)}
      ${stats.totalTasks ? `<button type="button" class="btn btn-sm btn-ghost" data-action="prj-finish" data-id="${esc(project.id)}">${icon('check', 13)} Concluir projeto</button>` : ''}`;
  }
  return `
    <article class="card foco-next" id="foco-next-${esc(project.id)}" style="--tone:${getProjectCoverPreset(project, coverIdx(project)).accent}">
      <button type="button" class="foco-next-head" data-action="prj-open" data-id="${esc(project.id)}">
        <span class="small bold trunc-1 flex-1">${esc(project.name)}</span>
        <span class="tiny muted foco-nowrap">${stats.totalTasks ? `${stats.doneTasks} de ${stats.totalTasks}` : ''}${stats.totalTasks && due ? ' · ' : ''}${due}</span>
        <span class="dim" aria-hidden="true">${icon('chevronRight', 14)}</span>
      </button>
      <div class="prog"><i style="width:${stats.pct}%"></i></div>
      ${step}
    </article>`;
}

function renderProjectsTodaySubTab() {
  const active = (state.projects || []).filter((p) => p.status === 'Ativo')
    .sort((a, b) => String(a.deadline || '9').localeCompare(String(b.deadline || '9')));
  const openInbox = (state.inbox || []).filter((i) => !i.done);

  return `
    <section class="panel panel-hero prj-radar-widget">
      <div class="between mb-2" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="ativos" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Próximos passos</div>
        </div>
        ${active.length > 4 ? `<button type="button" class="btn btn-xs btn-ghost" data-action="projects-sub" data-sub="ativos">Ver os ${active.length}</button>` : ''}
      </div>
      ${active.slice(0, 4).map(renderNextStep).join('') || `
        <p class="small muted">Nenhum projeto ativo.</p>
        <div><button type="button" class="btn btn-sm btn-primary" data-action="prj-add">+ Projeto</button></div>`}
    </section>

    <section class="panel mt-2 foco-box">
      ${quickField('inbox-quick-txt', 'inbox-quick-save', 'Anotar tarefa na Caixa')}
      ${openInbox.length ? `<div class="list-stack mt-2">${openInbox.slice(0, 3).map(renderInboxRow).join('')}</div>` : ''}
    </section>
  `;
}

/* -------------------- RENDER: DETALHE DE UM PROJETO (LIMPO + MODO EDIÇÃO + ETAPAS MINIMIZÁVEIS) -------------------- */
function renderProjectDetail(project) {
  const stats = getProjectStats(project);
  const driveHref = safeHref(project.driveUrl);
  const editMode = !!state.ui.projectEditMode;
  const collapsedMap = state.ui.collapsedMilestones || {};
  const showBudget = !!project.showBudget;
  const current = currentMilestone(project);

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="prj-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(project.name)}</div>
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-icon ${project.tracked ? 'primary' : ''}" data-action="prj-toggle-track" data-id="${esc(project.id)}" aria-pressed="${!!project.tracked}" aria-label="Mostrar em Hoje" title="${project.tracked ? 'Aparece em Hoje' : 'Mostrar em Hoje'}">${icon('bell', 15)}</button>
          ${driveHref ? `<a class="btn btn-xs btn-ghost" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">Drive ↗</a>` : ''}
          <button type="button" class="btn btn-icon" data-action="prj-config-open" data-id="${esc(project.id)}" aria-label="Configurações do projeto" title="Configurações do projeto">${icon('sliders', 15)}</button>
          <button
            type="button"
            class="btn btn-icon edit-pencil-btn ${editMode ? 'active' : ''}"
            data-action="prj-toggle-edit"
            aria-pressed="${editMode}"
            aria-label="Modo edição"
            title="Editar"
          >${icon('edit', 15)}</button>
        </div>
      </div>

      <div class="macro-header mb-3">
        <div class="between">
          <span class="tiny mono muted">${stats.doneTasks} de ${stats.totalTasks} tarefas${project.deadline ? ` · ${dueHtml(project)}` : ''}${showBudget && stats.totalEstimated ? ` · ${money(stats.totalPaid)} / ${money(stats.totalEstimated)}` : ''}</span>
          <span class="mono bold primary">${stats.pct}%</span>
        </div>
        <div class="prog"><i style="width:${stats.pct}%"></i></div>
        ${project.status === 'Concluído'
    ? `<div class="between mt-2"><span class="small bold primary">Projeto concluído</span><button type="button" class="btn btn-sm btn-ghost" data-action="prj-reopen" data-id="${esc(project.id)}">Reabrir</button></div>`
    : stats.totalTasks && !stats.nextAction ? `<button type="button" class="btn btn-primary mt-2" style="width:100%" data-action="prj-finish" data-id="${esc(project.id)}">${icon('check', 14)} Concluir projeto</button>` : ''}
      </div>

      <!-- ETAPAS MINIMIZÁVEIS & TAREFAS -->
      <div class="col mb-3" style="gap:10px">
        ${(project.milestones || []).map(ms => {
          const total = (ms.tasks || []).length;
          const done = (ms.tasks || []).filter(t => t.done).length;
          const msDone = total > 0 && done >= total;
          const isFolded = collapsedMap[ms.id] ?? msDone;
          return `
            <div class="card col" style="gap:8px;padding:10px 11px">
              <div class="between" style="gap:6px">
                <button
                  type="button"
                  class="row flex-1"
                  style="background:none;border:none;color:inherit;padding:2px 0;text-align:left;cursor:pointer;gap:7px;min-width:0"
                  data-action="ms-toggle-collapse"
                  data-mid="${esc(ms.id)}"
                  data-folded="${isFolded}"
                  aria-expanded="${!isFolded}"
                >
                  <span class="dim" style="flex-shrink:0">${icon(isFolded ? 'chevronRight' : 'chevronDown', 14)}</span>
                  <strong class="small trunc-1">${esc(ms.title)}</strong>
                  ${msDone
                    ? `<span class="done-pill">✓</span>`
                    : `<span class="tiny mono dim" style="flex-shrink:0">${done}/${total}</span>`}
                </button>
                ${editMode ? `
                  <div class="row" style="gap:2px;flex-shrink:0">
                    <button type="button" class="btn btn-xs btn-ghost" data-action="ptask-add" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}">+ Tarefa</button>
                    <button type="button" class="btn btn-icon" data-action="ms-edit" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" aria-label="Editar etapa">${icon('edit', 13)}</button>
                    <button type="button" class="btn btn-icon danger" data-action="ms-del" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" aria-label="Excluir etapa">${icon('trash', 13)}</button>
                  </div>
                ` : ''}
              </div>

              ${!isFolded ? `
                <div class="list-stack">
                  ${(ms.tasks || []).map(t => renderSwipeRow({
                    id: t.id,
                    cls: t.done ? 'is-done' : '',
                    surfaceAttrs: `data-action="ptask-toggle" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" data-tid="${esc(t.id)}" role="button" tabindex="0"`,
                    leadingHtml: `<span class="chk ${t.done ? 'on' : ''}" aria-hidden="true">${t.done ? '✓' : ''}</span>`,
                    titleHtml: esc(t.text),
                    metaHtml: '',
                    rightSwipe: {
                      label: t.done ? 'Reabrir' : 'Feito',
                      ico: 'check',
                      tone: 'accent',
                      action: 'ptask-toggle',
                      attrs: { pid: project.id, mid: ms.id, tid: t.id }
                    },
                    leftActions: [
                      ...(t.done ? [] : [{ label: 'Focar', ico: 'play', tone: 'accent', action: 'session-start-task-focus', attrs: { id: t.id, title: t.text, min: '25' } }]),
                      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'ptask-edit', attrs: { pid: project.id, mid: ms.id, tid: t.id } },
                      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'ptask-del', attrs: { pid: project.id, mid: ms.id, tid: t.id } }
                    ],
                    showDesktopMore: editMode
                  })).join('') || ''}
                </div>
                ${ms.id === current?.id || !total ? quickField(ms.id === current?.id ? 'prj-quick-step' : `prj-quick-${esc(ms.id)}`, 'prj-step-add', 'Nova tarefa', `data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}"`) : ''}
              ` : ''}
            </div>
          `;
        }).join('') || `
          ${quickField('prj-quick-step', 'prj-step-add', 'Qual é o primeiro passo?', `data-pid="${esc(project.id)}"`)}
        `}
        ${project.status !== 'Concluído' && (editMode || project.milestones?.length) ? `<div><button type="button" class="btn btn-sm btn-ghost" data-action="ms-add" data-pid="${esc(project.id)}">+ Etapa</button></div>` : ''}
      </div>

      <!-- ORÇAMENTO OPCIONAL (SÓ QUANDO ATIVADO NAS CONFIGURAÇÕES DO PROJETO) -->
      ${showBudget ? `
        <details class="mt-3">
          <summary class="notes-group-head" style="cursor:pointer;list-style:none">
            <span>Orçamento (${(project.budget || []).length}) · ${money(stats.totalPaid)} / ${money(stats.totalEstimated)}</span>
            <span class="dim">Abrir ▼</span>
          </summary>
          <div class="col mt-2" style="gap:8px">
            ${editMode ? `
              <div class="row" style="justify-content:flex-end">
                <button type="button" class="btn btn-xs btn-ghost" data-action="pbud-add" data-pid="${esc(project.id)}">+ Item</button>
              </div>
            ` : ''}
            <div class="list-stack">
              ${(project.budget || []).map(b => renderSwipeRow({
                id: b.id,
                cls: b.done ? 'is-done' : '',
                surfaceAttrs: `data-action="pbud-toggle" data-pid="${esc(project.id)}" data-bid="${esc(b.id)}" role="button" tabindex="0"`,
                leadingHtml: `<span class="chk ${b.done ? 'on' : ''}" aria-hidden="true">${b.done ? '✓' : ''}</span>`,
                titleHtml: esc(b.item),
                metaHtml: `${money(b.estimated)}${b.paid ? ` · pago ${money(b.paid)}` : ''}`,
                rightSwipe: { label: b.done ? 'Pendente' : 'Pago', ico: 'check', tone: 'accent', action: 'pbud-toggle', attrs: { pid: project.id, bid: b.id } },
                leftActions: editMode ? [
                  { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'pbud-edit', attrs: { pid: project.id, bid: b.id } },
                  { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'pbud-del', attrs: { pid: project.id, bid: b.id } }
                ] : [],
                showDesktopMore: editMode
              })).join('') || `<p class="tiny dim">Sem custos registrados.</p>`}
            </div>
          </div>
        </details>
      ` : ''}

      ${project.notes ? `
        <details class="mt-2">
          <summary class="notes-group-head" style="cursor:pointer;list-style:none">
            <span>Notas</span>
            <span class="dim">Abrir ▼</span>
          </summary>
          <div class="card mt-2 col" style="gap:8px">
            <p class="small muted" style="white-space:pre-line">${esc(project.notes)}</p>
          </div>
        </details>
      ` : ''}
    </section>
  `;
}

/* -------------------- RENDER: PÁGINA DEDICADA CONFIGURAÇÕES / CRIAR PROJETO -------------------- */
let projectDraft = null;
let projectDraftLookOpen = false;

function ensureProjectDraft() {
  const editId = state.ui.projectConfigId || '';
  if (projectDraft && projectDraft.id === editId) return projectDraft;
  const existing = editId ? state.projects.find(p => p.id === editId) : null;
  if (existing) {
    projectDraft = {
      id: existing.id,
      name: existing.name || '',
      status: existing.status || 'Ativo',
      deadline: existing.deadline || '',
      goal: existing.goal || '',
      driveUrl: existing.driveUrl || '',
      notes: existing.notes || '',
      showBudget: !!existing.showBudget,
      coverStyle: getProjectCoverStyle(existing, coverIdx(existing)),
      coverBg: getProjectCoverPreset(existing, coverIdx(existing)).id,
      coverImage: existing.coverImage || ''
    };
  } else {
    const nextIdx = state.projects.length;
    projectDraft = {
      id: '',
      name: '',
      first: '',
      status: 'Ativo',
      deadline: '',
      goal: '',
      driveUrl: '',
      notes: '',
      showBudget: false,
      coverStyle: PROJECT_COVER_STYLES[nextIdx % PROJECT_COVER_STYLES.length].id,
      coverBg: PROJECT_COVER_BG[nextIdx % PROJECT_COVER_BG.length].id,
      coverImage: ''
    };
  }
  return projectDraft;
}

function syncProjectDraftInputs() {
  if (!projectDraft) return;
  const n = document.getElementById('pcfg-name'); if (n) projectDraft.name = n.value;
  const f = document.getElementById('pcfg-first'); if (f) projectDraft.first = f.value;
  const s = document.getElementById('pcfg-status'); if (s) projectDraft.status = s.value;
  const d = document.getElementById('pcfg-deadline'); if (d) projectDraft.deadline = d.value;
  const g = document.getElementById('pcfg-goal'); if (g) projectDraft.goal = g.value;
  const u = document.getElementById('pcfg-drive'); if (u) projectDraft.driveUrl = u.value;
  const no = document.getElementById('pcfg-notes'); if (no) projectDraft.notes = no.value;
}

function renderProjectConfigScreen() {
  const draft = ensureProjectDraft();
  const isEditing = !!draft.id;
  const existing = isEditing ? state.projects.find(p => p.id === draft.id) : null;
  const stats = existing ? getProjectStats(existing) : { pct: 0 };

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="prj-config-cancel" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">${isEditing ? 'Editar projeto' : 'Novo projeto'}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="prj-config-save">Salvar</button>
      </div>

      <div class="nb-preview-stage mb-3">
        <div style="width:168px">
          ${renderProjectVisualCover(draft, stats, 0, { isPreview: true })}
        </div>
      </div>

      <div class="col" style="gap:12px">
        <div class="field mb-0">
          <label class="label" for="pcfg-name">Nome</label>
          <input class="input" id="pcfg-name" data-action="pcfg-name-inp" value="${esc(draft.name)}" placeholder="Ex: Tirar a CNH, Reforma do quarto">
        </div>

        ${isEditing ? '' : `
        <div class="field mb-0">
          <label class="label" for="pcfg-first">Primeiro passo (opcional)</label>
          <input class="input" id="pcfg-first" value="${esc(draft.first)}" maxlength="160" placeholder="Algo que dê para fazer hoje">
        </div>`}

        <details class="vida-details foco-details" id="pcfg-look" ${draft.coverImage || projectDraftLookOpen ? 'open' : ''}>
          <summary><span class="label mb-0">Capa</span><span class="tiny muted">formato, cor ou foto</span></summary>
          <div class="col mt-2" style="gap:12px">

        <div class="col" style="gap:6px">
          <label class="label mb-0">Formato</label>
          <div class="notes-tags-strip">
            ${PROJECT_COVER_STYLES.map(st => `
              <button type="button" class="notes-tag-pill ${draft.coverStyle === st.id ? 'active' : ''}" data-action="pcfg-style" data-style="${st.id}">${st.label}</button>
            `).join('')}
          </div>
        </div>

        <div class="col" style="gap:6px">
          <div class="between">
            <label class="label mb-0">Cor ou foto</label>
            <div class="row" style="gap:6px">
              ${draft.coverImage ? `<button type="button" class="btn btn-xs btn-ghost" data-action="pcfg-cover-clear">Remover foto</button>` : ''}
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                ${icon('image', 12)} Foto
                <input type="file" accept="image/*" class="hidden" data-action="pcfg-cover-img">
              </label>
            </div>
          </div>
          <div class="nb-swatch-grid">
            ${PROJECT_COVER_BG.map(c => `
              <button
                type="button"
                class="nb-swatch-btn ${!draft.coverImage && draft.coverBg === c.id ? 'active' : ''}"
                style="background:${c.bg}"
                data-action="pcfg-bg"
                data-bg="${c.id}"
                aria-label="${c.id}"
              ></button>
            `).join('')}
          </div>
        </div>

          </div>
        </details>

        <details class="vida-details foco-details" id="pcfg-more">
          <summary><span class="label mb-0">Prazo e mais</span><span class="tiny muted">${[esc(draft.status), draft.deadline ? `até ${fmtShortDate(draft.deadline)}` : ''].filter(Boolean).join(' · ')}</span></summary>
          <div class="col mt-2" style="gap:12px">
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label" for="pcfg-status">Situação</label>
            <select class="select" id="pcfg-status">
              ${PROJECT_STATUSES.map(s => `<option ${draft.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="field mb-0">
            <label class="label">Prazo (opcional)</label>
            <input class="input" type="date" id="pcfg-deadline" value="${esc(draft.deadline)}">
          </div>
        </div>

        <div class="card between" style="padding:10px 12px">
          <span class="small bold">Anotar custos</span>
          <button type="button" class="btn btn-xs ${draft.showBudget ? 'btn-cyan' : 'btn-ghost'}" data-action="pcfg-toggle-budget" aria-pressed="${draft.showBudget}">${draft.showBudget ? 'Ligado' : 'Desligado'}</button>
        </div>

        <div class="field mb-0">
          <label class="label" for="pcfg-drive">Link (opcional)</label>
          <input class="input" id="pcfg-drive" value="${esc(draft.driveUrl)}" placeholder="https://...">
        </div>

        <div class="field mb-0">
          <label class="label">Notas (opcional)</label>
          <textarea class="textarea" id="pcfg-notes">${esc(draft.notes)}</textarea>
        </div>
          </div>
        </details>

        <div class="between mt-2" style="gap:8px">
          ${isEditing
            ? `<button type="button" class="btn btn-xs btn-rose" data-action="prj-del-current">Apagar projeto</button>`
            : `<span></span>`}
          <button type="button" class="btn btn-sm btn-primary" data-action="prj-config-save">Salvar</button>
        </div>
      </div>
    </section>
  `;
}

/* -------------------- RENDER: ESTANTE DE PROJETOS (2 EM 2 PERSONALIZÁVEL, SÓ TÍTULO + % + SINO) -------------------- */
function renderProjectsList() {
  const filter = state.ui.projectFilter || 'Ativo';
  const filtered = state.projects.filter(p => filter === 'Todos' || p.status === filter);
  const openInbox = (state.inbox || []).filter((i) => !i.done).length;

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="sec-title">Projetos (${state.projects.length})</div>
        <button type="button" class="btn btn-sm btn-primary" data-action="prj-add">${icon('plus', 14)} Novo</button>
      </div>

      <div class="notes-tags-strip mb-3">
        ${['Ativo', 'Planejando', 'Pausado', 'Concluído', 'Todos'].map(st => `
          <button type="button" class="notes-tag-pill ${filter === st ? 'active' : ''}" data-action="prj-filter" data-status="${st}">${st}</button>
        `).join('')}
      </div>

      <div class="prj-shelf-grid">
        ${filtered.map((project) => {
          const stats = getProjectStats(project);
          return `
            <div class="prj-card-wrap">
              <button
                type="button"
                class="prj-card-hit"
                data-action="prj-open"
                data-id="${esc(project.id)}"
                aria-label="Abrir projeto ${esc(project.name)}"
              >
                ${renderProjectVisualCover(project, stats, coverIdx(project))}
              </button>
              <button
                type="button"
                class="prj-bell-fab ${project.tracked ? 'active' : ''}"
                data-action="prj-toggle-track"
                data-id="${esc(project.id)}"
                aria-label="${project.tracked ? 'Tirar de Hoje' : 'Mostrar em Hoje'}"
                title="${project.tracked ? 'Aparece em Hoje' : 'Mostrar em Hoje'}"
              >${icon('bell', 14)}</button>
            </div>
          `;
        }).join('')}

        <button type="button" class="prj-add-card" data-action="prj-config-new" aria-label="Criar novo projeto">
          <span class="nb-add-plus">${icon('plus', 24)}</span>
          <span class="tiny mono muted">Novo</span>
        </button>
      </div>
    </section>

    <div class="hub-grid is-dock mt-2">
      ${[['projects-sub', 'hoje', 'target', 'Passos', 'sky', 0], ['projects-sub', 'inbox', 'check', 'Caixa', 'amber', openInbox], ['projects-sub', 'ideias', 'sparkles', 'Ideias', 'violet', 0], ['prj-config-new', '', 'plus', 'Novo', 'emerald', 0]].map(([act, sub, ico, label, tone, n]) => `
        <button type="button" class="hub-tile" data-tone="${tone}" data-action="${act}" ${sub ? `data-sub="${sub}"` : ''}>
          <span class="hub-tile-ico">${icon(ico, 16)}</span>
          <span class="hub-tile-title">${label}</span>
          ${n ? `<span class="pending-badge">${n}</span>` : ''}
        </button>`).join('')}
    </div>
  `;
}

/* -------------------- RENDER: INBOX (THINGS 3 STYLE) -------------------- */
function renderInboxSubTab() {
  const filter = state.ui.inboxFilter || 'Todos';
  const inTag = state.inbox.filter(item => filter === 'Todos' || item.tag === filter);
  // O que já foi feito desce: o que falta fica junto, no alto.
  const filteredInbox = [...inTag.filter((i) => !i.done), ...inTag.filter((i) => i.done)];
  const loose = looseInbox().length;
  const doneInbox = state.inbox.filter(item => item.done).length;

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="ativos" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Caixa</div>
        </div>
        <div class="row" style="gap:4px">
          ${loose > 2 ? `<button type="button" class="btn btn-xs btn-cyan" data-action="inbox-sort-all">Organizar ${loose}</button>` : ''}
          ${doneInbox ? `<button type="button" class="btn btn-xs btn-ghost" data-action="inbox-clear">Limpar (${doneInbox})</button>` : ''}
        </div>
      </div>

      <div class="mb-3">${quickField('inbox-quick-txt', 'inbox-quick-save', 'Nova tarefa')}</div>

      <div class="notes-tags-strip mb-3">
        ${INBOX_TAGS.map(tag => `
          <button type="button" class="notes-tag-pill ${filter === tag ? 'active' : ''}" data-action="inbox-filter" data-tag="${tag}">${tag}</button>
        `).join('')}
      </div>

      <div class="list-stack">
        ${filteredInbox.map(renderInboxRow).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nada por aqui</div>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: IDEIAS (BACKLOG LIMPO + SWIPE) -------------------- */
function renderIdeasSubTab() {
  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="ativos" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Ideias</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="idea-add">+ Ideia</button>
      </div>
      <div class="list-stack">
        ${state.ideaBank.map(item => {
          const done = item.stage === 'Concluído';
          const metaParts = [
            `<span>${esc(item.category || 'Geral')}</span>`,
            item.notes ? `<span class="dim">${esc(String(item.notes).replace(/\s+/g, ' ').slice(0, 52))}</span>` : ''
          ].filter(Boolean).join('<span class="meta-sep">·</span>');

          return renderSwipeRow({
            id: item.id,
            cls: done ? 'is-done' : '',
            surfaceAttrs: `data-action="idea-edit" data-id="${esc(item.id)}" role="button" tabindex="0"`,
            titleHtml: esc(item.title),
            metaHtml: metaParts,
            trailingHtml: `<button type="button" class="btn btn-xs ${done ? 'btn-cyan' : 'btn-ghost'}" data-action="idea-advance" data-id="${esc(item.id)}">${esc(item.stage)}</button>`,
            rightSwipe: {
              label: 'Avançar',
              ico: 'chevronRight',
              tone: 'accent',
              action: 'idea-advance',
              attrs: { id: item.id }
            },
            leftActions: [
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'idea-edit', attrs: { id: item.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'idea-del', attrs: { id: item.id } }
            ]
          });
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Sem ideias salvas</div>
          </div>
        `}
      </div>
    </section>
  `;
}

export function renderProjetos() {
  if (state.ui.projectConfigOpen) {
    return renderProjectConfigScreen();
  }
  const sub = state.subTabs.projects || 'ativos';
  if (sub === 'hoje') return renderProjectsTodaySubTab();
  if (sub === 'inbox') return renderInboxSubTab();
  if (sub === 'ideias') return renderIdeasSubTab();

  const activeProject = state.ui.activeProjectId
    ? state.projects.find(p => p.id === state.ui.activeProjectId)
    : null;
  return activeProject ? renderProjectDetail(activeProject) : renderProjectsList();
}

/* -------------------- MODAIS -------------------- */
function openMilestoneModal(project, ms, render) {
  openModal(
    ms ? 'Editar etapa' : 'Nova etapa',
    `<input class="input" id="fms-t" value="${esc(ms ? ms.title : '')}" placeholder="Ex: Exames e aulas teóricas" aria-label="Nome da etapa">`,
    `<button type="button" class="btn btn-primary" id="fms-save">Salvar</button>`
  );
  document.getElementById('fms-save').onclick = () => {
    const title = document.getElementById('fms-t').value.trim();
    if (!title) return;
    if (ms) ms.title = title;
    else project.milestones.push({ id: uid('ms'), title, tasks: [] });
    saveState();
    closeModal();
    render();
  };
}

function openProjectTaskModal(ms, task, render) {
  openModal(
    task ? 'Editar tarefa' : 'Nova tarefa',
    `
      <div class="field"><label class="label" for="fpt-t">O que fazer</label><input class="input" id="fpt-t" value="${esc(task ? task.text : '')}" placeholder="Ex: Ligar para a clínica e marcar o exame"></div>
      <div class="field mb-0">
        <label class="label">Prioridade</label>
        <select class="select" id="fpt-p">
          ${['Alta', 'Média', 'Baixa'].map(p => `<option ${(task?.priority || 'Média') === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fpt-save">Salvar</button>`
  );
  document.getElementById('fpt-save').onclick = () => {
    const text = document.getElementById('fpt-t').value.trim();
    if (!text) return;
    const priority = document.getElementById('fpt-p').value;
    if (task) {
      task.text = text;
      task.priority = priority;
    } else {
      ms.tasks.push({ id: uid('pt'), text, priority, done: false });
    }
    saveState();
    closeModal();
    render();
  };
}

function openBudgetModal(project, item, render) {
  openModal(
    item ? 'Editar custo' : 'Novo custo',
    `
      <div class="field"><label class="label" for="fpb-i">O que é</label><input class="input" id="fpb-i" value="${esc(item ? item.item : '')}" placeholder="Ex: Taxa do Detran"></div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">Valor estimado (R$)</label><input class="input" type="number" step="0.01" min="0" id="fpb-e" value="${esc(item ? item.estimated : 0)}"></div>
        <div class="field mb-0"><label class="label">Valor já pago (R$)</label><input class="input" type="number" step="0.01" min="0" id="fpb-p" value="${esc(item ? item.paid : 0)}"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fpb-save">Salvar</button>`
  );
  document.getElementById('fpb-save').onclick = () => {
    const name = document.getElementById('fpb-i').value.trim();
    if (!name) return;
    const payload = {
      item: name,
      estimated: Math.max(0, Number(document.getElementById('fpb-e').value) || 0),
      paid: Math.max(0, Number(document.getElementById('fpb-p').value) || 0)
    };
    if (item) Object.assign(item, payload);
    else project.budget.push({ id: uid('pb'), done: false, ...payload });
    saveState();
    closeModal();
    render();
  };
}

function openInboxModal(item, render) {
  openModal(
    item ? 'Editar tarefa' : 'Nova tarefa na Caixa',
    `
      <div class="field"><label class="label" for="fi-t">Tarefa</label><input class="input" id="fi-t" value="${esc(item ? item.text : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label" for="fi-g">Assunto</label>
          <select class="select" id="fi-g">
            ${INBOX_ITEM_TAGS.map(tag => `<option ${(item?.tag || 'Geral') === tag ? 'selected' : ''}>${tag}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Prioridade</label>
          <select class="select" id="fi-p">
            ${['Alta', 'Média', 'Baixa'].map(prio => `<option ${(item?.priority || 'Média') === prio ? 'selected' : ''}>${prio}</option>`).join('')}
          </select>
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fi-save">Salvar</button>`
  );

  document.getElementById('fi-save').onclick = () => {
    const text = document.getElementById('fi-t').value.trim();
    if (!text) return;

    const payload = {
      text,
      tag: document.getElementById('fi-g').value,
      priority: document.getElementById('fi-p').value
    };

    if (item) Object.assign(item, payload);
    else state.inbox.unshift({ id: uid('in'), done: false, ...payload });

    saveState();
    closeModal();
    render();
  };
}

/** Ainda sem assunto: é o que o botão Organizar percorre. */
const looseInbox = () => state.inbox.filter((i) => !i.done && (i.tag || 'Geral') === 'Geral');

/** Um toque decide onde fica: assunto, ideias ou projeto. Com vários `ids`, cada escolha já traz o próximo. */
function openInboxSort(ids, render, at = 0) {
  const item = state.inbox.find((i) => i.id === ids[at]);
  if (!item) return;
  const many = ids.length > 1;
  openSelectSheet({
    title: `${many ? `${at + 1} de ${ids.length}: ` : ''}${item.text}`,
    selected: `tag:${item.tag || 'Geral'}`,
    items: [
      ...INBOX_ITEM_TAGS.map((t) => ({ value: `tag:${t}`, label: t, group: 'Assunto' })),
      { value: 'idea', label: 'Ideias', group: 'Levar para' },
      ...state.projects.filter((p) => p.status !== 'Concluído').map((p) => ({ value: `prj:${p.id}`, label: p.name, group: 'Levar para' }))
    ],
    onSelect: (value) => {
      const [kind, ref] = [value.split(':')[0], value.slice(value.indexOf(':') + 1)];
      const where = state.inbox.indexOf(item);
      if (kind === 'tag') item.tag = ref;
      else if (where >= 0) {
        const prj = kind === 'prj' ? findProject(ref) : null;
        if (kind === 'prj' && !prj) return;
        const undoMove = prj ? moveToProject(prj, item) : moveToIdeas(item);
        state.inbox.splice(where, 1);
        // Em sequência a janela do próximo já está aberta: o aviso ficaria por cima dela.
        if (!many) toastUndo(`Agora está em "${prj ? prj.name : 'Ideias'}"`, () => {
          undoMove();
          state.inbox.splice(Math.min(where, state.inbox.length), 0, item);
          saveState();
          render();
        });
      }
      playSfx('pop');
      saveState();
      render();
      if (many && at + 1 < ids.length) openInboxSort(ids, render, at + 1);
      else if (many) toast('Tudo organizado', 'emerald');
    }
  });
}

function moveToProject(prj, item) {
  const before = (prj.milestones || []).length;
  const task = addProjectTask(prj, item.text, '', { priority: item.priority || 'Média', done: !!item.done });
  return () => {
    prj.milestones.forEach((m) => { m.tasks = (m.tasks || []).filter((t) => t !== task); });
    if (!before && !prj.milestones[0]?.tasks.length) prj.milestones.shift();
  };
}

function moveToIdeas(item) {
  const idea = { id: uid('ct'), title: item.text, stage: item.done ? 'Concluído' : 'Ideia', category: 'Geral', notes: '', url: '' };
  state.ideaBank.unshift(idea);
  return () => { state.ideaBank = state.ideaBank.filter((i) => i !== idea); };
}

function openIdeaModal(item, render) {
  openModal(
    item ? 'Editar ideia' : 'Nova ideia',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fct-t" value="${esc(item ? item.title : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Situação</label>
          <select class="select" id="fct-s">
            ${IDEA_STAGES.map(stage => `<option ${item?.stage === stage ? 'selected' : ''}>${stage}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="label">Assunto</label><input class="input" id="fct-c" value="${esc(item ? item.category : '')}" placeholder="Ex: Vídeo, Casa"></div>
      </div>
      <div class="field"><label class="label">Anotações (opcional)</label><textarea class="textarea" id="fct-no">${esc(item ? item.notes : '')}</textarea></div>
      <div class="field mb-0"><label class="label">Link (opcional)</label><input class="input" id="fct-u" value="${esc(item ? item.url : '')}" placeholder="https://..."></div>
    `,
    `<button type="button" class="btn btn-primary" id="fct-save">Salvar</button>`
  );

  document.getElementById('fct-save').onclick = () => {
    const title = document.getElementById('fct-t').value.trim();
    if (!title) return;

    const payload = {
      title,
      stage: document.getElementById('fct-s').value,
      category: document.getElementById('fct-c').value.trim() || 'Geral',
      notes: document.getElementById('fct-no').value.trim(),
      url: document.getElementById('fct-u').value.trim()
    };

    if (item) Object.assign(item, payload);
    else state.ideaBank.unshift({ id: uid('ct'), ...payload });

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const findProject = (id) => state.projects.find(p => p.id === id);

/** Apaga da lista com desfazer. */
function removeFrom(list, id, message, render) {
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const [removed] = list.splice(idx, 1);
  haptic('warning');
  saveState();
  render();
  toastUndo(message(removed), () => {
    list.splice(Math.min(idx, list.length), 0, removed);
    saveState();
    render();
  });
}

function removeProject(id, render) {
  if (state.ui.activeProjectId === id) state.ui.activeProjectId = '';
  removeFrom(state.projects, id, (p) => `"${p.name}" apagado`, render);
}

const CLICK_ACTIONS = {
  'projects-sub': (el, render) => {
    state.subTabs.projects = el.dataset.sub;
    saveState();
    render();
  },
  'prj-filter': (el, render) => {
    state.ui.projectFilter = el.dataset.status;
    render();
  },
  'prj-open': (el, render) => {
    state.subTabs.projects = 'ativos';
    state.ui.activeProjectId = el.dataset.id;
    state.ui.projectEditMode = false;
    saveState();
    render();
  },
  'prj-toggle-edit': (_, render) => {
    state.ui.projectEditMode = !state.ui.projectEditMode;
    playSfx(state.ui.projectEditMode ? 'toggle_on' : 'toggle_off');
    haptic('light');
    render();
  },
  'ms-toggle-collapse': (el, render) => {
    const mid = el.dataset.mid;
    if (!mid) return;
    state.ui.collapsedMilestones = state.ui.collapsedMilestones || {};
    state.ui.collapsedMilestones[mid] = el.dataset.folded !== 'true';
    playSfx('tap_soft');
    render();
  },
  'prj-config-new': (_, render) => {
    projectDraft = null;
    projectDraftLookOpen = false;
    state.ui.projectConfigId = '';
    state.ui.projectConfigOpen = true;
    playSfx('panel_open');
    render();
  },
  'prj-config-open': (el, render) => {
    projectDraft = null;
    projectDraftLookOpen = false;
    state.ui.projectConfigId = el.dataset.id || state.ui.activeProjectId || '';
    state.ui.projectConfigOpen = true;
    playSfx('panel_open');
    render();
  },
  'prj-config-cancel': (_, render) => {
    projectDraft = null;
    projectDraftLookOpen = false;
    state.ui.projectConfigOpen = false;
    state.ui.projectConfigId = '';
    playSfx('panel_close');
    render();
  },
  'pcfg-style': (el, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.coverStyle = el.dataset.style || 'dvd';
    projectDraftLookOpen = true;
    playSfx('tap_soft');
    render();
  },
  'pcfg-bg': (el, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.coverBg = el.dataset.bg || PROJECT_COVER_BG[0].id;
    d.coverImage = '';
    projectDraftLookOpen = true;
    playSfx('tap_soft');
    render();
  },
  'pcfg-cover-clear': (_, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.coverImage = '';
    projectDraftLookOpen = true;
    playSfx('tap_soft');
    render();
  },
  'pcfg-toggle-budget': (_, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.showBudget = !d.showBudget;
    playSfx(d.showBudget ? 'toggle_on' : 'toggle_off');
    render();
  },
  'prj-config-save': (_, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    const name = d.name.trim();
    if (!name) return toast('Dê um nome ao projeto.', 'amber');

    const payload = {
      name,
      status: d.status || 'Ativo',
      deadline: d.deadline || '',
      goal: d.goal || '',
      driveUrl: d.driveUrl || '',
      notes: d.notes || '',
      showBudget: !!d.showBudget,
      coverStyle: d.coverStyle || 'dvd',
      coverBg: d.coverBg || 'slate',
      coverImage: d.coverImage || ''
    };

    if (d.id) {
      const existing = findProject(d.id);
      if (existing) Object.assign(existing, payload);
      state.ui.activeProjectId = d.id;
    } else {
      const id = uid('prj');
      state.projects.unshift({
        id,
        category: 'Pessoal',
        ...payload,
        milestones: [{ id: uid('ms'), title: 'Primeiros passos', tasks: d.first?.trim() ? [{ id: uid('pt'), text: d.first.trim(), priority: 'Média', done: false }] : [] }],
        budget: []
      });
      state.subTabs.projects = 'ativos';
      state.ui.activeProjectId = id;
    }

    projectDraft = null;
    projectDraftLookOpen = false;
    state.ui.projectConfigOpen = false;
    state.ui.projectConfigId = '';
    playSfx('task_complete');
    haptic('success');
    saveState();
    render();
    if (d.id) toast('Projeto salvo', 'emerald');
  },
  'prj-del-current': (_, render) => {
    const d = ensureProjectDraft();
    if (!d.id) return;
    projectDraft = null;
    state.ui.projectConfigOpen = false;
    state.ui.projectConfigId = '';
    removeProject(d.id, render);
  },
  'prj-toggle-track': (el, render) => {
    const p = findProject(el.dataset.id);
    if (!p) return;
    p.tracked = !p.tracked;
    haptic('light');
    playSfx(p.tracked ? 'toggle_on' : 'toggle_off');
    saveState();
    render();
    toast(p.tracked ? `"${p.name}" aparece em Hoje` : `"${p.name}" saiu de Hoje`, p.tracked ? 'emerald' : '');
  },
  'prj-back': (_, render) => {
    state.ui.activeProjectId = '';
    state.ui.projectEditMode = false;
    saveState();
    render();
  },
  'prj-add': (_, render) => {
    projectDraft = null;
    state.ui.projectConfigId = '';
    state.ui.projectConfigOpen = true;
    playSfx('panel_open');
    render();
  },
  'prj-edit': (el, render) => {
    projectDraft = null;
    state.ui.projectConfigId = el.dataset.id || state.ui.activeProjectId || '';
    state.ui.projectConfigOpen = true;
    playSfx('panel_open');
    render();
  },
  'prj-del': (el, render) => {
    removeProject(el.dataset.id, render);
  },
  'prj-step-done': (el, render) => {
    const project = findProject(el.dataset.pid);
    const t = project?.milestones.find((m) => m.id === el.dataset.mid)?.tasks.find((x) => x.id === el.dataset.tid);
    if (!t || t.done) return;
    const set = (on) => {
      t.done = on;
      t.completedDate = on ? todayISO() : '';
      saveState();
      render();
    };
    haptic('success');
    playSfx('check');
    set(true);
    toastUndo(`Feito: ${t.text}`, () => set(false));
  },
  'prj-step-add': (el, render) => {
    const project = findProject(el.dataset.pid);
    const inp = el.dataset.for ? document.getElementById(el.dataset.for) : el;
    const text = inp?.value.trim() || '';
    if (!project) return;
    if (!text) return inp?.focus();
    addProjectTask(project, text, el.dataset.mid);
    inp.value = '';
    haptic('light');
    playSfx('pop');
    saveState();
    render();
  },
  'prj-finish': (el, render) => {
    const p = findProject(el.dataset.id);
    if (!p) return;
    const before = p.status;
    p.status = 'Concluído';
    haptic('success');
    playSfx('task_complete');
    saveState();
    render();
    toastUndo(`"${p.name}" concluído`, () => { p.status = before; saveState(); render(); });
  },
  'prj-reopen': (el, render) => {
    const p = findProject(el.dataset.id);
    if (!p) return;
    p.status = 'Ativo';
    haptic('light');
    playSfx('uncheck');
    saveState();
    render();
  },
  'ms-add': (el, render) => {
    const p = findProject(el.dataset.pid);
    if (p) openMilestoneModal(p, null, render);
  },
  'ms-edit': (el, render) => {
    const p = findProject(el.dataset.pid);
    const ms = p?.milestones.find(m => m.id === el.dataset.mid);
    if (p && ms) openMilestoneModal(p, ms, render);
  },
  'ms-del': (el, render) => {
    const p = findProject(el.dataset.pid);
    if (!p) return;
    removeFrom(p.milestones, el.dataset.mid, (m) => `Etapa "${m.title}" apagada`, render);
  },
  'ptask-toggle': (el, render) => {
    const t = findProject(el.dataset.pid)?.milestones.find(m => m.id === el.dataset.mid)?.tasks.find(x => x.id === el.dataset.tid);
    if (!t) return;
    t.done = !t.done;
    t.completedDate = t.done ? todayISO() : '';
    haptic('light');
    playSfx(t.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'ptask-add': (el, render) => {
    const ms = findProject(el.dataset.pid)?.milestones.find(m => m.id === el.dataset.mid);
    if (ms) openProjectTaskModal(ms, null, render);
  },
  'ptask-edit': (el, render) => {
    const ms = findProject(el.dataset.pid)?.milestones.find(m => m.id === el.dataset.mid);
    const t = ms?.tasks.find(x => x.id === el.dataset.tid);
    if (ms && t) openProjectTaskModal(ms, t, render);
  },
  'ptask-del': (el, render) => {
    const ms = findProject(el.dataset.pid)?.milestones.find(m => m.id === el.dataset.mid);
    if (!ms) return;
    removeFrom(ms.tasks, el.dataset.tid, (t) => `"${t.text}" apagada`, render);
  },
  'pbud-add': (el, render) => {
    const p = findProject(el.dataset.pid);
    if (p) openBudgetModal(p, null, render);
  },
  'pbud-edit': (el, render) => {
    const p = findProject(el.dataset.pid);
    const b = p?.budget.find(x => x.id === el.dataset.bid);
    if (p && b) openBudgetModal(p, b, render);
  },
  'pbud-toggle': (el, render) => {
    const b = findProject(el.dataset.pid)?.budget.find(x => x.id === el.dataset.bid);
    if (!b) return;
    b.done = !b.done;
    if (b.done && !b.paid) b.paid = b.estimated;
    saveState();
    render();
  },
  'pbud-del': (el, render) => {
    const p = findProject(el.dataset.pid);
    if (!p) return;
    removeFrom(p.budget, el.dataset.bid, (b) => `"${b.item}" apagado`, render);
  },
  'inbox-filter': (el, render) => {
    state.ui.inboxFilter = el.dataset.tag;
    render();
  },
  'inbox-toggle': (el, render) => {
    const item = state.inbox.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    haptic('light');
    playSfx(item.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'inbox-quick-save': (_, render) => {
    const inp = document.getElementById('inbox-quick-txt');
    const text = inp?.value.trim() || '';
    if (!text) return inp?.focus();
    state.inbox.unshift({
      id: uid('in'),
      text,
      tag: INBOX_ITEM_TAGS.includes(state.ui.inboxFilter) ? state.ui.inboxFilter : 'Geral',
      priority: 'Média',
      done: false
    });
    inp.value = '';
    haptic('light');
    playSfx('pop');
    saveState();
    render();
  },
  'inbox-add': (_, render) => openInboxModal(null, render),
  'inbox-edit': (el, render) => openInboxModal(state.inbox.find(x => x.id === el.dataset.id), render),
  'inbox-clear': (_, render) => {
    const before = state.inbox;
    const n = before.filter((i) => i.done).length;
    if (!n) return;
    state.inbox = before.filter((i) => !i.done);
    haptic('warning');
    saveState();
    render();
    toastUndo(n === 1 ? '1 tarefa feita apagada' : `${n} tarefas feitas apagadas`, () => {
      state.inbox = [...state.inbox, ...before.filter((i) => i.done)];
      saveState();
      render();
    });
  },
  'inbox-sort': (el, render) => openInboxSort([el.dataset.id], render),
  'inbox-sort-all': (_, render) => openInboxSort(looseInbox().map((i) => i.id), render),
  'inbox-del': (el, render) => {
    const idx = state.inbox.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.inbox.splice(idx, 1);
    saveState();
    render();
    toastUndo(`"${removed.text}" apagada`, () => {
      state.inbox.splice(Math.min(idx, state.inbox.length), 0, removed);
      saveState();
      render();
      toast('Item restaurado!', 'emerald');
    });
  },
  'idea-add': (_, render) => openIdeaModal(null, render),
  'idea-edit': (el, render) => openIdeaModal(state.ideaBank.find(x => x.id === el.dataset.id), render),
  'idea-advance': (el, render) => {
    const item = state.ideaBank.find(x => x.id === el.dataset.id);
    if (!item) return;
    const idx = IDEA_STAGES.indexOf(item.stage);
    item.stage = IDEA_STAGES[(idx + 1) % IDEA_STAGES.length];
    saveState();
    render();
  },
  'idea-del': (el, render) => {
    const idx = state.ideaBank.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.ideaBank.splice(idx, 1);
    saveState();
    render();
    toastUndo('Ideia removida.', () => {
      state.ideaBank.splice(Math.min(idx, state.ideaBank.length), 0, removed);
      saveState();
      render();
      toast('Ideia restaurada!', 'emerald');
    });
  }
};

export function handleProjetosClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleProjetosChange(act, el, render) {
  if (act === 'pcfg-cover-img' && el.files?.[0]) {
    const file = el.files[0];
    el.value = '';
    syncProjectDraftInputs();
    compressImageFileToDataUrl(file, 640, 0.82).then((dataUrl) => {
      const d = ensureProjectDraft();
      d.coverImage = dataUrl;
      projectDraftLookOpen = true;
      playSfx('task_complete');
      render();
    }).catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
    return true;
  }
  return false;
}

export function handleProjetosInput(act, el) {
  if (act === 'pcfg-name-inp') {
    const d = ensureProjectDraft();
    d.name = el.value;
    const prev = document.getElementById('prj-preview-title');
    if (prev) prev.textContent = el.value.trim() || 'Novo projeto';
    return true;
  }
  return false;
}
