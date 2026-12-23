import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtShortDate, money, plural, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { hasGeminiKey, callGeminiAPI, openGeminiWebWithPrompt, buildTaskBreakdownPrompt } from '../services/ai.js';
import { tabGearButton } from '../services/tabConfig.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';

const PROJECT_STATUSES = ['Ativo', 'Planejando', 'Pausado', 'Concluído'];
const PROJECT_CATEGORIES = ['Pessoal', 'Saúde', 'Casa / Pets', 'Carreira', 'Estudos', 'Finanças', 'Criativo'];
const INBOX_TAGS = ['Todos', 'Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Pets', 'Geral'];
const INBOX_ITEM_TAGS = ['Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Pets', 'Geral'];
const IDEA_STAGES = ['Ideia', 'Rascunho', 'Em andamento', 'Concluído'];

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
      ${tabGearButton('06')}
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
  const activeProjects = (state.projects || []).filter(p => p.status === 'Ativo');
  const trackedProjects = activeProjects.filter(p => p.tracked);
  const shownProjects = trackedProjects.length ? trackedProjects : activeProjects;
  const nextActions = [];
  shownProjects.forEach(p => {
    const st = getProjectStats(p);
    if (st.nextAction) nextActions.push({ project: p, ...st.nextAction });
  });
  const openInbox = (state.inbox || []).filter(i => !i.done);

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Organização</div>
          <div class="sec-title">Projetos & Inbox</div>
        </div>
        ${tabGearButton('06')}
      </div>

      <div class="quick-capture-bar">
        <input
          class="input flex-1"
          id="inbox-quick-txt"
          placeholder="Tirar da cabeça... (Enter salva no Inbox)"
          data-enter-action="inbox-quick-save"
        >
        <button type="button" class="btn btn-sm btn-primary" data-action="inbox-quick-save">+</button>
      </div>
    </section>

    <div class="hub-grid mb-3">
      <button type="button" class="hub-tile" data-action="projects-sub" data-sub="ativos">
        <span class="hub-tile-ico">${icon('folder', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Projetos</span>
          <span class="hub-tile-sub">${state.projects.length} total${trackedProjects.length ? ` · ${trackedProjects.length} 🔔` : ''}</span>
        </span>
      </button>
      <button type="button" class="hub-tile" data-action="projects-sub" data-sub="inbox">
        <span class="hub-tile-ico">${icon('check', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Inbox</span>
          <span class="hub-tile-sub">${plural(openInbox.length, 'pendente', 'pendentes')}</span>
        </span>
      </button>
      <button type="button" class="hub-tile hub-tile-wide" data-action="projects-sub" data-sub="ideias">
        <span class="hub-tile-ico">${icon('sparkles', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Ideias</span>
          <span class="hub-tile-sub">${plural((state.ideaBank || []).length, 'salva', 'salvas')}</span>
        </span>
        <span class="dim" style="flex-shrink:0">${icon('chevronRight', 14)}</span>
      </button>
    </div>

    <div class="grid-2">
      <section class="panel">
        <div class="between mb-3">
          <div>
            <div class="sec-kicker">${trackedProjects.length ? 'Rastreados com sino' : 'Projetos ativos'}</div>
            <div class="sec-title">Próximos Passos</div>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="projects-sub" data-sub="ativos">Todos →</button>
        </div>
        <div class="list-stack">
          ${nextActions.map(na => renderSwipeRow({
            id: na.task.id,
            surfaceAttrs: `data-action="prj-open" data-id="${esc(na.project.id)}" role="button" tabindex="0"`,
            leadingHtml: `<button type="button" class="chk" data-action="ptask-toggle" data-pid="${esc(na.project.id)}" data-mid="${esc(na.milestoneId)}" data-tid="${esc(na.task.id)}" aria-label="Concluir"></button>`,
            titleHtml: esc(na.task.text),
            metaHtml: `<span class="primary">${esc(na.project.name)}</span><span class="meta-sep">·</span><span>${esc(na.milestoneTitle)}</span>`,
            trailingHtml: `<button type="button" class="btn btn-icon ${na.project.tracked ? 'primary' : ''}" data-action="prj-toggle-track" data-id="${esc(na.project.id)}" aria-label="Rastrear em Hoje" title="${na.project.tracked ? 'Rastreando em Hoje' : 'Ativar rastreio em Hoje'}">${icon('bell', 14)}</button>`,
            rightSwipe: {
              label: 'Feito',
              ico: 'check',
              tone: 'accent',
              action: 'ptask-toggle',
              attrs: { pid: na.project.id, mid: na.milestoneId, tid: na.task.id }
            },
            leftActions: [
              { label: 'Focar', ico: 'play', tone: 'accent', action: 'session-start-task-focus', attrs: { id: na.task.id, title: `${na.project.name}: ${na.task.text}`, min: '25' } },
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'ptask-edit', attrs: { pid: na.project.id, mid: na.milestoneId, tid: na.task.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'ptask-del', attrs: { pid: na.project.id, mid: na.milestoneId, tid: na.task.id } }
            ]
          })).join('') || `
            <div class="empty-state-box" style="padding:18px 12px">
              <div class="small muted">Tudo em dia nos projetos ativos</div>
            </div>
          `}
        </div>
      </section>

      ${openInbox.length ? `
        <section class="panel">
          <div class="between mb-3">
            <div>
              <div class="sec-kicker">Entrada rápida</div>
              <div class="sec-title">Inbox (${openInbox.length})</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="projects-sub" data-sub="inbox">Todos →</button>
          </div>

          <div class="list-stack">
            ${openInbox.slice(0, 5).map(renderInboxRow).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

/* -------------------- RENDER: DETALHE DE UM PROJETO (LINEAR / THINGS 3) -------------------- */
function renderProjectDetail(project) {
  const stats = getProjectStats(project);
  const driveHref = safeHref(project.driveUrl);

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="prj-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div style="min-width:0">
            <div class="sec-kicker">${esc(project.category || 'Projeto')} · ${esc(project.status)}${project.deadline ? ` · ${fmtShortDate(project.deadline)}` : ''}</div>
            <div class="sec-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(project.name)}</div>
          </div>
        </div>
        <div class="row" style="gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-xs ${project.tracked ? 'btn-cyan' : 'btn-ghost'}" data-action="prj-toggle-track" data-id="${esc(project.id)}" aria-pressed="${!!project.tracked}" title="${project.tracked ? 'Rastreando em Hoje → Tarefas' : 'Ativar rastreio em Hoje → Tarefas'}">${icon('bell', 13)} ${project.tracked ? 'Rastreando' : 'Rastrear'}</button>
          ${driveHref ? `<a class="btn btn-xs btn-ghost" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">Drive ↗</a>` : ''}
          <button type="button" class="btn btn-icon" data-action="prj-edit" data-id="${esc(project.id)}" aria-label="Editar">${icon('edit', 14)}</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="ms-add" data-pid="${esc(project.id)}">+ Etapa</button>
        </div>
      </div>

      ${project.goal ? `<p class="small muted mb-3">${esc(project.goal)}</p>` : ''}

      <div class="macro-header mb-3">
        <div class="between">
          <span class="tiny mono muted">${stats.doneTasks}/${stats.totalTasks} tarefas${stats.totalEstimated ? ` · ${money(stats.totalPaid)} / ${money(stats.totalEstimated)}` : ''}</span>
          <span class="mono bold primary">${stats.pct}%</span>
        </div>
        <div class="prog"><i style="width:${stats.pct}%"></i></div>
      </div>

      <!-- PRÓXIMA AÇÃO -->
      ${stats.nextAction ? `
        <div class="mb-4">
          <div class="notes-group-head"><span class="primary">Próxima ação</span></div>
          ${renderSwipeRow({
            id: `next_${stats.nextAction.task.id}`,
            surfaceAttrs: `data-action="ptask-toggle" data-pid="${esc(project.id)}" data-mid="${esc(stats.nextAction.milestoneId)}" data-tid="${esc(stats.nextAction.task.id)}" role="button" tabindex="0"`,
            leadingHtml: `<span class="chk" aria-hidden="true"></span>`,
            titleHtml: esc(stats.nextAction.task.text),
            metaHtml: esc(stats.nextAction.milestoneTitle),
            rightSwipe: {
              label: 'Feito',
              ico: 'check',
              tone: 'accent',
              action: 'ptask-toggle',
              attrs: { pid: project.id, mid: stats.nextAction.milestoneId, tid: stats.nextAction.task.id }
            }
          })}
        </div>
      ` : (stats.totalTasks > 0 ? `<div class="card done-card mb-3 small primary bold">★ Projeto concluído!</div>` : '')}

      <!-- ETAPAS & TAREFAS -->
      <div class="col mb-3" style="gap:14px">
        ${(project.milestones || []).map(ms => {
          const total = (ms.tasks || []).length;
          const done = (ms.tasks || []).filter(t => t.done).length;
          return `
            <div class="col" style="gap:6px">
              <div class="between">
                <div class="row" style="gap:6px">
                  <strong class="small">${esc(ms.title)}</strong>
                  <span class="tiny mono dim">${done}/${total}</span>
                </div>
                <div class="row" style="gap:2px">
                  <button type="button" class="btn btn-icon" data-action="ms-ai-break" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" title="Quebrar com IA">${icon('sparkles', 14)}</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-action="ptask-add" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}">+ Tarefa</button>
                  <button type="button" class="btn btn-icon" data-action="ms-edit" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" aria-label="Editar etapa">${icon('edit', 13)}</button>
                  <button type="button" class="btn btn-icon danger" data-action="ms-del" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" aria-label="Excluir etapa">${icon('trash', 13)}</button>
                </div>
              </div>

              <div class="list-stack">
                ${(ms.tasks || []).map(t => renderSwipeRow({
                  id: t.id,
                  cls: t.done ? 'is-done' : '',
                  surfaceAttrs: `data-action="ptask-toggle" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" data-tid="${esc(t.id)}" role="button" tabindex="0"`,
                  leadingHtml: `<span class="chk ${t.done ? 'on' : ''}" aria-hidden="true">${t.done ? '✓' : ''}</span>`,
                  titleHtml: esc(t.text),
                  metaHtml: t.priority === 'Alta' && !t.done ? `<span class="danger">Prioridade alta</span>` : '',
                  rightSwipe: {
                    label: t.done ? 'Reabrir' : 'Feito',
                    ico: 'check',
                    tone: 'accent',
                    action: 'ptask-toggle',
                    attrs: { pid: project.id, mid: ms.id, tid: t.id }
                  },
                  leftActions: [
                    { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'ptask-edit', attrs: { pid: project.id, mid: ms.id, tid: t.id } },
                    { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'ptask-del', attrs: { pid: project.id, mid: ms.id, tid: t.id } }
                  ]
                })).join('') || `<p class="tiny dim" style="padding:4px 2px">Sem tarefas — toque em + Tarefa ou ✨.</p>`}
              </div>
            </div>
          `;
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Sem etapas</div>
            <div class="empty-state-desc">Crie etapas (ex: Pesquisa, Execução, Entrega) para organizar o projeto.</div>
          </div>
        `}
      </div>

      <!-- ORÇAMENTO & NOTAS RECOLHÍVEIS -->
      <details class="mt-3">
        <summary class="notes-group-head" style="cursor:pointer;list-style:none">
          <span>Orçamento (${(project.budget || []).length}) · ${money(stats.totalPaid)} / ${money(stats.totalEstimated)}</span>
          <span class="dim">Abrir ▼</span>
        </summary>
        <div class="col mt-2" style="gap:8px">
          <div class="between">
            <span class="tiny dim">Custos vinculados</span>
            <button type="button" class="btn btn-xs btn-ghost" data-action="pbud-add" data-pid="${esc(project.id)}">+ Item</button>
          </div>
          <div class="list-stack">
            ${(project.budget || []).map(b => renderSwipeRow({
              id: b.id,
              cls: b.done ? 'is-done' : '',
              surfaceAttrs: `data-action="pbud-toggle" data-pid="${esc(project.id)}" data-bid="${esc(b.id)}" role="button" tabindex="0"`,
              leadingHtml: `<span class="chk ${b.done ? 'on' : ''}" aria-hidden="true">${b.done ? '✓' : ''}</span>`,
              titleHtml: esc(b.item),
              metaHtml: `${money(b.estimated)}${b.paid ? ` · pago ${money(b.paid)}` : ''}`,
              rightSwipe: { label: b.done ? 'Pendente' : 'Pago', ico: 'check', tone: 'accent', action: 'pbud-toggle', attrs: { pid: project.id, bid: b.id } },
              leftActions: [
                { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'pbud-edit', attrs: { pid: project.id, bid: b.id } },
                { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'pbud-del', attrs: { pid: project.id, bid: b.id } }
              ]
            })).join('') || `<p class="tiny dim">Sem custos registrados.</p>`}
          </div>
        </div>
      </details>

      <details class="mt-2">
        <summary class="notes-group-head" style="cursor:pointer;list-style:none">
          <span>Notas & Referências</span>
          <span class="dim">Abrir ▼</span>
        </summary>
        <div class="card mt-2 col" style="gap:8px">
          <p class="small muted" style="white-space:pre-line">${esc(project.notes || 'Sem notas ainda.')}</p>
          <div class="between">
            <button type="button" class="btn btn-xs btn-ghost" data-action="prj-edit" data-id="${esc(project.id)}">Editar notas</button>
            <button type="button" class="btn btn-xs btn-rose" data-action="prj-del" data-id="${esc(project.id)}">Excluir projeto</button>
          </div>
        </div>
      </details>
    </section>
  `;
}

/* -------------------- RENDER: LISTA DE PROJETOS (LINEAR STYLE) -------------------- */
function renderProjectsList() {
  const filter = state.ui.projectFilter || 'Ativo';
  const filtered = state.projects.filter(p => filter === 'Todos' || p.status === filter);

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div>
            <div class="sec-kicker">Toque no sino para rastrear em Hoje</div>
            <div class="sec-title">Projetos (${state.projects.length})</div>
          </div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="prj-add">+ Projeto</button>
      </div>

      <div class="notes-tags-strip mb-3">
        ${['Ativo', 'Planejando', 'Pausado', 'Concluído', 'Todos'].map(st => `
          <button type="button" class="notes-tag-pill ${filter === st ? 'active' : ''}" data-action="prj-filter" data-status="${st}">${st}</button>
        `).join('')}
      </div>

      <div class="list-stack">
        ${filtered.map(project => {
          const stats = getProjectStats(project);
          const pipCls = project.status === 'Ativo'
            ? 'pip-active'
            : (project.status === 'Planejando' ? 'pip-plan' : (project.status === 'Concluído' ? 'pip-done' : 'pip-paused'));
          const metaParts = [
            `<span>${esc(project.category || 'Projeto')}</span>`,
            `<span>${stats.doneTasks}/${stats.totalTasks} tarefas</span>`,
            project.deadline ? `<span class="amber">${fmtShortDate(project.deadline)}</span>` : '',
            stats.nextAction ? `<span class="dim">${esc(stats.nextAction.task.text)}</span>` : ''
          ].filter(Boolean).join('<span class="meta-sep">·</span>');

          return renderSwipeRow({
            id: project.id,
            cls: project.status === 'Concluído' ? 'is-done' : '',
            surfaceAttrs: `data-action="prj-open" data-id="${esc(project.id)}" role="button" tabindex="0"`,
            leadingHtml: `<span class="linear-status-pip ${pipCls}" aria-hidden="true"></span>`,
            titleHtml: esc(project.name),
            metaHtml: metaParts,
            trailingHtml: `<button type="button" class="btn btn-icon ${project.tracked ? 'primary' : ''}" data-action="prj-toggle-track" data-id="${esc(project.id)}" aria-label="${project.tracked ? 'Parar de rastrear' : 'Rastrear em Hoje'}" title="${project.tracked ? 'Rastreando em Hoje' : 'Rastrear em Hoje'}">${icon('bell', 14)}</button><span class="mono bold primary">${stats.pct}%</span><span class="dim">${icon('chevronRight', 14)}</span>`,
            leftActions: [
              { label: project.tracked ? 'Silenciar' : 'Rastrear', ico: 'bell', tone: 'accent', action: 'prj-toggle-track', attrs: { id: project.id } },
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'prj-edit', attrs: { id: project.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'prj-del', attrs: { id: project.id } }
            ]
          });
        }).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum projeto</div>
            <div class="empty-state-desc">Toque no + para criar um novo projeto.</div>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: INBOX (THINGS 3 STYLE) -------------------- */
function renderInboxSubTab() {
  const filter = state.ui.inboxFilter || 'Todos';
  const filteredInbox = state.inbox.filter(item => filter === 'Todos' || item.tag === filter);

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="projects-sub" data-sub="hoje" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div>
            <div class="sec-kicker">Entrada rápida</div>
            <div class="sec-title">Inbox</div>
          </div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="inbox-add">+ Tarefa</button>
      </div>

      <div class="quick-capture-bar mb-3">
        <input
          class="input flex-1"
          id="inbox-quick-txt"
          placeholder="Nova tarefa no Inbox... (Enter salva)"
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
            <div class="empty-state-desc">Capture tarefas acima ou toque no botão +.</div>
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
          <div>
            <div class="sec-kicker">${(state.ideaBank || []).length} rascunhos</div>
            <div class="sec-title">Ideias</div>
          </div>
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
            <div class="empty-state-desc">Toque no + para capturar ideias, links e rascunhos.</div>
          </div>
        `}
      </div>
    </section>
  `;
}

export function renderProjetos() {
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
    saveState();
    render();
  },
  'prj-toggle-track': (el, render) => {
    const p = findProject(el.dataset.id);
    if (!p) return;
    p.tracked = !p.tracked;
    haptic('light');
    saveState();
    render();
    toast(p.tracked ? `"${p.name}" agora aparece em Hoje → Tarefas` : `"${p.name}" silenciado em Hoje`, p.tracked ? 'emerald' : '');
  },
  'prj-back': (_, render) => {
    state.ui.activeProjectId = '';
    saveState();
    render();
  },
  'prj-add': (_, render) => openProjectModal(null, render),
  'prj-edit': (el, render) => openProjectModal(findProject(el.dataset.id), render),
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
  'ms-ai-break': async (el, render) => {
    const p = findProject(el.dataset.pid);
    const ms = p?.milestones.find(m => m.id === el.dataset.mid);
    if (!p || !ms) return;
    if (!hasGeminiKey()) {
      openGeminiWebWithPrompt(
        `Me ajude a quebrar a etapa "${ms.title}" do meu projeto "${p.name}" (${p.goal || ''}) em 5 micro-tarefas pequenas, práticas e fáceis de começar.`
      );
      return;
    }
    toast('IA quebrando etapa em micro-passos...', '');
    try {
      const res = await callGeminiAPI(buildTaskBreakdownPrompt(p.name, p.goal, ms.title), { expectJson: true });
      const tasks = Array.isArray(res?.tasks) ? res.tasks : [];
      if (!tasks.length) throw new Error('Sem tarefas retornadas.');
      tasks.forEach(text => ms.tasks.push({ id: uid('pt'), text: String(text), priority: 'Média', done: false }));
      saveState();
      render();
      toast(`${tasks.length} micro-tarefas criadas pela IA!`, 'emerald');
    } catch (err) {
      toast(err.message || 'Falha na IA.', 'rose');
    }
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
