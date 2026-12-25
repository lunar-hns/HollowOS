import { state, saveState } from '../state.js';
import { uid, esc, safeHref, safeImageUrl, todayISO, fmtShortDate, money, plural, toast, toastUndo, dispatchAction, compressImageFileToDataUrl } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { renderSwipeRow } from '../services/swipe.js';

const PROJECT_STATUSES = ['Ativo', 'Planejando', 'Pausado', 'Concluído'];
const PROJECT_CATEGORIES = ['Pessoal', 'Saúde', 'Casa / Pets', 'Carreira', 'Estudos', 'Finanças', 'Criativo'];
const INBOX_TAGS = ['Todos', 'Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Pets', 'Geral'];
const INBOX_ITEM_TAGS = ['Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Pets', 'Geral'];
const IDEA_STAGES = ['Ideia', 'Rascunho', 'Em andamento', 'Concluído'];

const PROJECT_COVER_STYLES = [
  { id: 'dvd',    label: 'Capa DVD' },
  { id: 'floppy', label: 'Disquete' },
  { id: 'photo',  label: 'Foto' },
  { id: 'folder', label: 'Pasta' }
];

const PROJECT_COVER_BG = [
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

function renderProjectVisualCover(project, stats, idx = 0, { isPreview = false } = {}) {
  const style = getProjectCoverStyle(project, idx);
  const preset = getProjectCoverPreset(project, idx);
  const imgUrl = safeImageUrl(project?.coverImage || '');
  const lightCls = !imgUrl && preset.light ? 'is-light' : '';
  const bgStyle = imgUrl
    ? `background-image:url("${esc(imgUrl)}");background-size:cover;background-position:center`
    : `background:${preset.bg}`;
  const pct = stats ? stats.pct : 0;

  return `
    <div class="prj-cover prj-style-${style} ${lightCls} ${imgUrl ? 'has-photo' : ''}" style="${bgStyle};--prj-accent:${preset.accent}">
      ${style === 'dvd' ? `<span class="prj-dvd-spine" aria-hidden="true"></span><span class="prj-dvd-bar" aria-hidden="true">DVD</span>` : ''}
      ${style === 'floppy' ? `<span class="prj-floppy-shutter" aria-hidden="true"><i></i></span>` : ''}
      ${style === 'folder' ? `<span class="prj-folder-tab" aria-hidden="true"></span>` : ''}
      ${imgUrl ? `<span class="prj-cover-scrim" aria-hidden="true"></span>` : ''}

      <div class="prj-cover-body">
        <div class="prj-cover-top">
          <span class="prj-cover-pct">${pct}%</span>
        </div>
        <div class="prj-cover-bottom">
          <div class="prj-cover-title" ${isPreview ? 'id="prj-preview-title"' : ''}>${esc(project?.name || 'Novo Projeto')}</div>
          <div class="prj-cover-prog"><i style="width:${pct}%"></i></div>
        </div>
      </div>
    </div>
  `;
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

/* -------------------- RENDER SUB-NAV -------------------- */
function renderSubNav(sub) {
  const openInbox = state.inbox.filter(i => !i.done).length;
  return `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões de projetos">
        <button type="button" role="tab" aria-selected="${sub === 'hoje'}" class="sub-tab ${sub === 'hoje' ? 'active' : ''}" data-action="projects-sub" data-sub="hoje">Hoje</button>
        <button type="button" role="tab" aria-selected="${sub === 'ativos'}" class="sub-tab ${sub === 'ativos' ? 'active' : ''}" data-action="projects-sub" data-sub="ativos">Projetos (${state.projects.length})</button>
        <button type="button" role="tab" aria-selected="${sub === 'inbox'}" class="sub-tab ${sub === 'inbox' ? 'active' : ''}" data-action="projects-sub" data-sub="inbox">Inbox (${openInbox})</button>
        <button type="button" role="tab" aria-selected="${sub === 'ideias'}" class="sub-tab ${sub === 'ideias' ? 'active' : ''}" data-action="projects-sub" data-sub="ideias">Ideias</button>
      </div>
    </div>
  `;
}

function renderInboxRow(item) {
  const metaParts = [
    `<span>${esc(item.tag || 'Geral')}</span>`,
    item.priority === 'Alta' && !item.done ? `<span class="danger">Alta</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  const leftActions = [
    ...(!item.done ? [{ label: 'Focar', ico: 'play', tone: 'accent', action: 'session-start-task-focus', attrs: { id: item.id, title: item.text, min: '25' } }] : []),
    ...(state.projects.length ? [{ label: 'Projeto', ico: 'folder', tone: 'neutral', action: 'inbox-to-prj', attrs: { id: item.id } }] : []),
    { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'inbox-edit', attrs: { id: item.id } },
    { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'inbox-del', attrs: { id: item.id } }
  ];

  return renderSwipeRow({
    id: item.id,
    cls: item.done ? 'is-done' : '',
    surfaceAttrs: `data-action="inbox-toggle" data-id="${esc(item.id)}" role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${item.done ? 'on' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span>`,
    titleHtml: esc(item.text),
    metaHtml: metaParts,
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

function renderProjectsTodaySubTab() {
  const allProjects = state.projects || [];
  const activeProjects = allProjects.filter(p => p.status === 'Ativo');
  const openInboxCount = (state.inbox || []).filter(i => !i.done).length;
  const ideasCount = (state.ideaBank || []).filter(i => i.stage !== 'Concluído').length;

  let totalTasks = 0;
  let doneTasks = 0;
  const projectSummaries = activeProjects.map(p => {
    const st = getProjectStats(p);
    totalTasks += st.totalTasks;
    doneTasks += st.doneTasks;
    return { project: p, stats: st };
  });

  const overallPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const ringCirc = 2 * Math.PI * 38;
  const ringOffset = (ringCirc * (1 - overallPct / 100)).toFixed(2);
  const allDone = totalTasks > 0 && doneTasks >= totalTasks;

  const nextDeadlineProject = activeProjects
    .filter(p => p.deadline)
    .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))[0] || null;

  return `
    <section class="panel panel-hero prj-radar-widget">
      <div class="between" style="gap:8px">
        <div class="sec-title">Radar de Projetos</div>
        ${allDone
          ? `<span class="done-pill">Concluído ✓</span>`
          : (nextDeadlineProject
              ? `<span class="badge badge-amber">Prazo ${fmtShortDate(nextDeadlineProject.deadline)}</span>`
              : `<span class="tiny mono muted">${doneTasks}/${totalTasks} etapas</span>`)}
      </div>

      <div class="prj-radar-top">
        <div class="prj-radar-ring-wrap" aria-label="Progresso geral: ${overallPct}%">
          <svg class="prj-radar-svg" viewBox="0 0 96 96" aria-hidden="true">
            <circle class="prj-radar-track" cx="48" cy="48" r="38"></circle>
            <circle
              class="prj-radar-fill"
              cx="48"
              cy="48"
              r="38"
              stroke-dasharray="${ringCirc.toFixed(2)}"
              stroke-dashoffset="${ringOffset}"
            ></circle>
          </svg>
          <div class="prj-radar-pct">${overallPct}%</div>
        </div>

        <div class="prj-radar-kpis">
          <button type="button" class="prj-kpi-tile" data-action="projects-sub" data-sub="ativos">
            <span class="prj-kpi-num primary">${activeProjects.length}</span>
            <span class="prj-kpi-lbl">Ativos</span>
          </button>
          <button type="button" class="prj-kpi-tile" data-action="projects-sub" data-sub="inbox">
            <span class="prj-kpi-num">${openInboxCount}</span>
            <span class="prj-kpi-lbl">Inbox</span>
          </button>
          <button type="button" class="prj-kpi-tile" data-action="projects-sub" data-sub="ideias">
            <span class="prj-kpi-num">${ideasCount}</span>
            <span class="prj-kpi-lbl">Ideias</span>
          </button>
        </div>
      </div>

      ${projectSummaries.length ? `
        <div class="prj-bars-list">
          ${projectSummaries.slice(0, 4).map(({ project, stats }) => `
            <button type="button" class="prj-bar-item" data-action="prj-open" data-id="${esc(project.id)}">
              <div class="between" style="gap:8px;width:100%">
                <span class="small bold trunc-1">${esc(project.name)}</span>
                <span class="tiny mono ${stats.pct >= 100 ? 'primary bold' : 'muted'}">${stats.pct}%</span>
              </div>
              <div class="prog"><i style="width:${stats.pct}%"></i></div>
            </button>
          `).join('')}
        </div>
      ` : `
        <button type="button" class="btn btn-sm btn-primary" data-action="prj-add">+ Novo Projeto</button>
      `}
    </section>

    <div class="hub-grid">
      <button type="button" class="hub-tile" data-action="projects-sub" data-sub="ativos">
        <span class="hub-tile-ico">${icon('folder', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Projetos</span>
        </span>
      </button>
      <button type="button" class="hub-tile" data-action="projects-sub" data-sub="inbox">
        <span class="hub-tile-ico">${icon('check', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Inbox</span>
        </span>
        ${openInboxCount > 0 ? `<span class="pending-badge">${openInboxCount}</span>` : ''}
      </button>
      <button type="button" class="hub-tile hub-tile-wide" data-action="projects-sub" data-sub="ideias">
        <span class="hub-tile-ico">${icon('sparkles', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Ideias</span>
        </span>
        <span class="dim" style="flex-shrink:0">${icon('chevronRight', 14)}</span>
      </button>
    </div>
  `;
}

/* -------------------- RENDER: DETALHE DE UM PROJETO (LIMPO + MODO EDIÇÃO + ETAPAS MINIMIZÁVEIS) -------------------- */
function renderProjectDetail(project) {
  const stats = getProjectStats(project);
  const driveHref = safeHref(project.driveUrl);
  const editMode = !!state.ui.projectEditMode;
  const collapsedMap = state.ui.collapsedMilestones || {};
  const showBudget = !!project.showBudget;

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="prj-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(project.name)}</div>
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-icon ${project.tracked ? 'primary' : ''}" data-action="prj-toggle-track" data-id="${esc(project.id)}" aria-pressed="${!!project.tracked}" title="${project.tracked ? 'Rastreando em Hoje' : 'Rastrear em Hoje'}">${icon('bell', 15)}</button>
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
          <span class="tiny mono muted">${stats.doneTasks}/${stats.totalTasks} tarefas${showBudget && stats.totalEstimated ? ` · ${money(stats.totalPaid)} / ${money(stats.totalEstimated)}` : ''}</span>
          <span class="mono bold primary">${stats.pct}%</span>
        </div>
        <div class="prog"><i style="width:${stats.pct}%"></i></div>
      </div>

      ${editMode ? `
        <div class="row mb-3" style="justify-content:flex-end">
          <button type="button" class="btn btn-xs btn-primary" data-action="ms-add" data-pid="${esc(project.id)}">+ Etapa</button>
        </div>
      ` : ''}

      <!-- ETAPAS MINIMIZÁVEIS & TAREFAS -->
      <div class="col mb-3" style="gap:10px">
        ${(project.milestones || []).map(ms => {
          const total = (ms.tasks || []).length;
          const done = (ms.tasks || []).filter(t => t.done).length;
          const isFolded = !!collapsedMap[ms.id];
          const msDone = total > 0 && done >= total;
          return `
            <div class="card col" style="gap:8px;padding:10px 11px">
              <div class="between" style="gap:6px">
                <button
                  type="button"
                  class="row flex-1"
                  style="background:none;border:none;color:inherit;padding:2px 0;text-align:left;cursor:pointer;gap:7px;min-width:0"
                  data-action="ms-toggle-collapse"
                  data-mid="${esc(ms.id)}"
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
                    leftActions: editMode ? [
                      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'ptask-edit', attrs: { pid: project.id, mid: ms.id, tid: t.id } },
                      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'ptask-del', attrs: { pid: project.id, mid: ms.id, tid: t.id } }
                    ] : [],
                    showDesktopMore: editMode
                  })).join('') || `<p class="tiny dim" style="padding:4px 2px">Sem tarefas.</p>`}
                </div>
              ` : ''}
            </div>
          `;
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Sem etapas</div>
          </div>
        `}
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
      coverStyle: getProjectCoverStyle(existing, 0),
      coverBg: getProjectCoverPreset(existing, 0).id,
      coverImage: existing.coverImage || ''
    };
  } else {
    const nextIdx = state.projects.length;
    projectDraft = {
      id: '',
      name: '',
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
          <div class="sec-title">${isEditing ? 'Configurações do Projeto' : 'Novo Projeto'}</div>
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
          <label class="label">Título do Projeto</label>
          <input class="input" id="pcfg-name" data-action="pcfg-name-inp" value="${esc(draft.name)}" placeholder="Ex: App Novo, CNH, Reforma...">
        </div>

        <div class="col" style="gap:6px">
          <label class="label mb-0">Formato do Card</label>
          <div class="notes-tags-strip">
            ${PROJECT_COVER_STYLES.map(st => `
              <button type="button" class="notes-tag-pill ${draft.coverStyle === st.id ? 'active' : ''}" data-action="pcfg-style" data-style="${st.id}">${st.label}</button>
            `).join('')}
          </div>
        </div>

        <div class="col" style="gap:6px">
          <div class="between">
            <label class="label mb-0">Fundo / Capa</label>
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

        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Status</label>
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
          <span class="small bold">Orçamento no projeto</span>
          <button type="button" class="btn btn-xs ${draft.showBudget ? 'btn-cyan' : 'btn-ghost'}" data-action="pcfg-toggle-budget" aria-pressed="${draft.showBudget}">${draft.showBudget ? 'Ativado' : 'Desativado'}</button>
        </div>

        <div class="field mb-0">
          <label class="label">Link / Drive (opcional)</label>
          <input class="input" id="pcfg-drive" value="${esc(draft.driveUrl)}" placeholder="https://...">
        </div>

        <div class="field mb-0">
          <label class="label">Notas (opcional)</label>
          <textarea class="textarea" id="pcfg-notes">${esc(draft.notes)}</textarea>
        </div>

        <div class="between mt-2" style="gap:8px">
          ${isEditing
            ? `<button type="button" class="btn btn-xs btn-rose" data-action="prj-del-current">Excluir projeto</button>`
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

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Projetos (${state.projects.length})</div>
        </div>
      </div>

      <div class="notes-tags-strip mb-3">
        ${['Ativo', 'Planejando', 'Pausado', 'Concluído', 'Todos'].map(st => `
          <button type="button" class="notes-tag-pill ${filter === st ? 'active' : ''}" data-action="prj-filter" data-status="${st}">${st}</button>
        `).join('')}
      </div>

      <div class="prj-shelf-grid">
        ${filtered.map((project, idx) => {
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
                ${renderProjectVisualCover(project, stats, idx)}
              </button>
              <button
                type="button"
                class="prj-bell-fab ${project.tracked ? 'active' : ''}"
                data-action="prj-toggle-track"
                data-id="${esc(project.id)}"
                aria-label="${project.tracked ? 'Parar de rastrear' : 'Rastrear em Hoje'}"
                title="${project.tracked ? 'Rastreando em Hoje' : 'Rastrear em Hoje'}"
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
  `;
}

/* -------------------- RENDER: INBOX (THINGS 3 STYLE) -------------------- */
function renderInboxSubTab() {
  const filter = state.ui.inboxFilter || 'Todos';
  const filteredInbox = state.inbox.filter(item => filter === 'Todos' || item.tag === filter);
  const doneInbox = state.inbox.filter(item => item.done).length;

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Inbox</div>
        </div>
        <div class="row" style="gap:4px">
          ${doneInbox ? `<button type="button" class="btn btn-xs btn-ghost" data-action="tcfg-inbox-clear">Limpar (${doneInbox})</button>` : ''}
          <button type="button" class="btn btn-xs btn-primary" data-action="inbox-add">+ Tarefa</button>
        </div>
      </div>

      <div class="quick-capture-bar mb-3">
        <input
          class="input flex-1"
          id="inbox-quick-txt"
          placeholder="Nova tarefa..."
          data-enter-action="inbox-quick-save"
        >
        <button type="button" class="btn btn-sm btn-primary" data-action="inbox-quick-save">+</button>
      </div>

      <div class="notes-tags-strip mb-3">
        ${INBOX_TAGS.map(tag => `
          <button type="button" class="notes-tag-pill ${filter === tag ? 'active' : ''}" data-action="inbox-filter" data-tag="${tag}">${tag}</button>
        `).join('')}
      </div>

      <div class="list-stack">
        ${filteredInbox.map(renderInboxRow).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Inbox limpo</div>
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
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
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
  const sub = state.subTabs.projects || 'hoje';
  if (sub === 'hoje') return renderProjectsTodaySubTab();
  if (sub === 'inbox') return renderInboxSubTab();
  if (sub === 'ideias') return renderIdeasSubTab();

  const activeProject = state.ui.activeProjectId
    ? state.projects.find(p => p.id === state.ui.activeProjectId)
    : null;
  return activeProject ? renderProjectDetail(activeProject) : renderProjectsList();
}

/* -------------------- MODAIS -------------------- */
function openProjectModal(project, render) {
  openModal(
    project ? 'Editar Projeto' : 'Novo Projeto',
    `
      <div class="field"><label class="label">Nome do Projeto</label><input class="input" id="fprj-n" value="${esc(project ? project.name : '')}" placeholder="Ex: Tirar a CNH, Reformar Quarto, Saúde em Dia"></div>
      <div class="grid-3">
        <div class="field">
          <label class="label">Categoria</label>
          <select class="select" id="fprj-c">
            ${PROJECT_CATEGORIES.map(c => `<option ${project?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Status</label>
          <select class="select" id="fprj-s">
            ${PROJECT_STATUSES.map(s => `<option ${project?.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Prazo (opcional)</label>
          <input class="input" type="date" id="fprj-d" value="${esc(project ? project.deadline : '')}">
        </div>
      </div>
      <div class="field"><label class="label">Objetivo (o que significa "concluído"?)</label><input class="input" id="fprj-g" value="${esc(project ? project.goal : '')}"></div>
      <div class="field"><label class="label">📁 Pasta no Google Drive / Link (opcional)</label><input class="input" id="fprj-u" value="${esc(project ? project.driveUrl : '')}" placeholder="https://drive.google.com/..."></div>
      <div class="field mb-0"><label class="label">Notas & Contatos</label><textarea class="textarea" id="fprj-no">${esc(project ? project.notes : '')}</textarea></div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fprj-save">Salvar</button>
    `
  );

  document.getElementById('fprj-save').onclick = () => {
    const name = document.getElementById('fprj-n').value.trim();
    if (!name) return toast('Informe o nome do projeto.', 'amber');
    const payload = {
      name,
      category: document.getElementById('fprj-c').value,
      status: document.getElementById('fprj-s').value,
      deadline: document.getElementById('fprj-d').value,
      goal: document.getElementById('fprj-g').value.trim(),
      driveUrl: document.getElementById('fprj-u').value.trim(),
      notes: document.getElementById('fprj-no').value.trim()
    };

    if (project) {
      Object.assign(project, payload);
    } else {
      const id = uid('prj');
      state.projects.unshift({
        id,
        ...payload,
        milestones: [{ id: uid('ms'), title: '1. Primeiros Passos', tasks: [] }],
        budget: []
      });
      state.ui.activeProjectId = id;
    }

    saveState();
    closeModal();
    render();
    toast('Projeto salvo!', 'emerald');
  };
}

function openMilestoneModal(project, ms, render) {
  openModal(
    ms ? 'Editar Etapa / Marco' : 'Nova Etapa / Marco',
    `<input class="input" id="fms-t" value="${esc(ms ? ms.title : '')}" placeholder="Ex: 2. Exames e Aulas Teóricas">`,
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
    task ? 'Editar Tarefa' : 'Nova Tarefa na Etapa',
    `
      <div class="field"><label class="label">Micro-tarefa (ação concreta)</label><input class="input" id="fpt-t" value="${esc(task ? task.text : '')}" placeholder="Ex: Ligar para clínica e agendar exame"></div>
      <div class="field mb-0">
        <label class="label">Prioridade</label>
        <select class="select" id="fpt-p">
          ${['Alta', 'Média', 'Baixa'].map(p => `<option ${task?.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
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
    item ? 'Editar Item de Orçamento' : 'Novo Custo / Compra do Projeto',
    `
      <div class="field"><label class="label">Item / Serviço</label><input class="input" id="fpb-i" value="${esc(item ? item.item : '')}" placeholder="Ex: Taxa Detran, Consulta, Fonte do Pet"></div>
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
    item ? 'Editar Tarefa' : 'Nova Tarefa no Inbox',
    `
      <div class="field"><label class="label">Descrição</label><input class="input" id="fi-t" value="${esc(item ? item.text : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Tag</label>
          <select class="select" id="fi-g">
            ${INBOX_ITEM_TAGS.map(tag => `<option ${item?.tag === tag ? 'selected' : ''}>${tag}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Prioridade</label>
          <select class="select" id="fi-p">
            ${['Alta', 'Média', 'Baixa'].map(prio => `<option ${item?.priority === prio ? 'selected' : ''}>${prio}</option>`).join('')}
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

function openMoveInboxToProjectModal(inboxItem, render) {
  openModal(
    'Mover para Projeto',
    `
      <p class="small muted mb-3">"${esc(inboxItem.text)}"</p>
      <div class="field mb-0">
        <label class="label">Escolha o projeto</label>
        <select class="select" id="fmv-prj">
          ${state.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
        </select>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fmv-go">Mover</button>`
  );

  document.getElementById('fmv-go').onclick = () => {
    const prj = state.projects.find(p => p.id === document.getElementById('fmv-prj').value);
    if (!prj) return;
    if (!prj.milestones.length) prj.milestones.push({ id: uid('ms'), title: '1. Tarefas', tasks: [] });
    prj.milestones[0].tasks.push({ id: uid('pt'), text: inboxItem.text, priority: inboxItem.priority || 'Média', done: !!inboxItem.done });
    state.inbox = state.inbox.filter(i => i.id !== inboxItem.id);
    saveState();
    closeModal();
    render();
    toast(`Movida para "${prj.name}"!`, 'emerald');
  };
}

function openIdeaModal(item, render) {
  openModal(
    item ? 'Editar Ideia' : 'Nova Ideia / Rascunho',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fct-t" value="${esc(item ? item.title : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Estágio</label>
          <select class="select" id="fct-s">
            ${IDEA_STAGES.map(stage => `<option ${item?.stage === stage ? 'selected' : ''}>${stage}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="label">Categoria / Canal</label><input class="input" id="fct-c" value="${esc(item ? item.category : 'Conteúdo')}" placeholder="Ex: Blog, Vídeo, Projeto, Estudo"></div>
      </div>
      <div class="field"><label class="label">Rascunho / Tópicos</label><textarea class="textarea" id="fct-no">${esc(item ? item.notes : '')}</textarea></div>
      <div class="field mb-0"><label class="label">Link de referência (opcional)</label><input class="input" id="fct-u" value="${esc(item ? item.url : '')}" placeholder="https://..."></div>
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
    state.ui.collapsedMilestones[mid] = !state.ui.collapsedMilestones[mid];
    playSfx('tap_soft');
    render();
  },
  'prj-config-new': (_, render) => {
    projectDraft = null;
    state.ui.projectConfigId = '';
    state.ui.projectConfigOpen = true;
    playSfx('panel_open');
    render();
  },
  'prj-config-open': (el, render) => {
    projectDraft = null;
    state.ui.projectConfigId = el.dataset.id || state.ui.activeProjectId || '';
    state.ui.projectConfigOpen = true;
    playSfx('panel_open');
    render();
  },
  'prj-config-cancel': (_, render) => {
    projectDraft = null;
    state.ui.projectConfigOpen = false;
    state.ui.projectConfigId = '';
    playSfx('panel_close');
    render();
  },
  'pcfg-style': (el, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.coverStyle = el.dataset.style || 'dvd';
    playSfx('tap_soft');
    render();
  },
  'pcfg-bg': (el, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.coverBg = el.dataset.bg || PROJECT_COVER_BG[0].id;
    d.coverImage = '';
    playSfx('tap_soft');
    render();
  },
  'pcfg-cover-clear': (_, render) => {
    const d = ensureProjectDraft();
    syncProjectDraftInputs();
    d.coverImage = '';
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
    if (!name) return toast('Informe o título do projeto.', 'amber');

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
        milestones: [{ id: uid('ms'), title: '1. Primeiros Passos', tasks: [] }],
        budget: []
      });
      state.subTabs.projects = 'ativos';
      state.ui.activeProjectId = id;
    }

    projectDraft = null;
    state.ui.projectConfigOpen = false;
    state.ui.projectConfigId = '';
    playSfx('task_complete');
    haptic('success');
    saveState();
    render();
    toast('Projeto salvo!', 'emerald');
  },
  'prj-del-current': (_, render) => {
    const d = ensureProjectDraft();
    if (!d.id) return;
    confirmModal('Excluir Projeto', 'Remover este projeto e todas as etapas?', () => {
      state.projects = state.projects.filter(p => p.id !== d.id);
      if (state.ui.activeProjectId === d.id) state.ui.activeProjectId = '';
      projectDraft = null;
      state.ui.projectConfigOpen = false;
      state.ui.projectConfigId = '';
      saveState();
      render();
      toast('Projeto excluído.', 'amber');
    });
  },
  'prj-toggle-track': (el, render) => {
    const p = findProject(el.dataset.id);
    if (!p) return;
    p.tracked = !p.tracked;
    haptic('light');
    playSfx(p.tracked ? 'toggle_on' : 'toggle_off');
    saveState();
    render();
    toast(p.tracked ? `"${p.name}" agora aparece em Hoje → Tarefas` : `"${p.name}" silenciado em Hoje`, p.tracked ? 'emerald' : '');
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
    confirmModal('Excluir Projeto', 'Remover este projeto, etapas e orçamento?', () => {
      state.projects = state.projects.filter(p => p.id !== el.dataset.id);
      if (state.ui.activeProjectId === el.dataset.id) state.ui.activeProjectId = '';
      saveState();
      render();
    });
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
    p.milestones = p.milestones.filter(m => m.id !== el.dataset.mid);
    saveState();
    render();
  },
  'ptask-toggle': (el, render) => {
    const t = findProject(el.dataset.pid)?.milestones.find(m => m.id === el.dataset.mid)?.tasks.find(x => x.id === el.dataset.tid);
    if (!t) return;
    t.done = !t.done;
    t.completedDate = t.done ? todayISO() : '';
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
    const idx = ms.tasks.findIndex(x => x.id === el.dataset.tid);
    if (idx < 0) return;
    const [removed] = ms.tasks.splice(idx, 1);
    saveState();
    render();
    toastUndo('Etapa removida.', () => {
      ms.tasks.splice(Math.min(idx, ms.tasks.length), 0, removed);
      saveState();
      render();
      toast('Etapa restaurada!', 'emerald');
    });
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
    p.budget = p.budget.filter(x => x.id !== el.dataset.bid);
    saveState();
    render();
  },
  'inbox-filter': (el, render) => {
    state.ui.inboxFilter = el.dataset.tag;
    render();
  },
  'inbox-toggle': (el, render) => {
    const item = state.inbox.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    saveState();
    render();
  },
  'inbox-quick-save': (_, render) => {
    const inp = document.getElementById('inbox-quick-txt');
    const text = inp?.value.trim() || '';
    if (!text) return;
    state.inbox.unshift({
      id: uid('in'),
      text,
      tag: 'Pessoal',
      priority: 'Média',
      done: false
    });
    haptic('light');
    saveState();
    render();
    toast('Capturado no Inbox!', 'emerald');
  },
  'inbox-add': (_, render) => openInboxModal(null, render),
  'inbox-edit': (el, render) => openInboxModal(state.inbox.find(x => x.id === el.dataset.id), render),
  'inbox-to-prj': (el, render) => {
    const item = state.inbox.find(x => x.id === el.dataset.id);
    if (item) openMoveInboxToProjectModal(item, render);
  },
  'inbox-del': (el, render) => {
    const idx = state.inbox.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.inbox.splice(idx, 1);
    saveState();
    render();
    toastUndo('Item removido do Inbox.', () => {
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
    syncProjectDraftInputs();
    compressImageFileToDataUrl(el.files[0], 640, 0.82).then((dataUrl) => {
      const d = ensureProjectDraft();
      d.coverImage = dataUrl;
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
    if (prev) prev.textContent = el.value.trim() || 'Novo Projeto';
    return true;
  }
  return false;
}
