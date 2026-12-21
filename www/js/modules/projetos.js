import { state, saveState } from '../state.js';
import { uid, esc, safeHref, fmtShortDate, money, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { hasGeminiKey, callGeminiAPI, openGeminiWebWithPrompt, buildTaskBreakdownPrompt } from '../services/ai.js';
import { tabGearButton } from '../services/tabConfig.js';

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

function renderProjectsTodaySubTab() {
  const nextActions = [];
  (state.projects || []).filter(p => p.status === 'Ativo').forEach(p => {
    const st = getProjectStats(p);
    if (st.nextAction) nextActions.push({ project: p, ...st.nextAction });
  });
  const openInbox = (state.inbox || []).filter(i => !i.done).slice(0, 6);

  return `
    <div class="grid-2">
      <section class="panel">
        <div class="between mb-2">
          <div>
            <div class="sec-kicker">Uma micro-ação por projeto ativo</div>
            <div class="sec-title">Próximos Passos de Hoje</div>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="projects-sub" data-sub="ativos">Ver todos →</button>
        </div>
        <div class="col" style="gap:6px">
          ${nextActions.map(na => `
            <div class="card between" style="padding:9px 10px">
              <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:9px" data-action="ptask-toggle" data-pid="${esc(na.project.id)}" data-mid="${esc(na.milestoneId)}" data-tid="${esc(na.task.id)}">
                <span class="chk" style="width:16px;height:16px" aria-hidden="true"></span>
                <div>
                  <div class="tiny mono primary">${esc(na.project.name)}</div>
                  <div class="small">${esc(na.task.text)}</div>
                </div>
              </button>
            </div>
          `).join('') || `<p class="tiny muted">Nenhuma etapa pendente nos projetos ativos.</p>`}
        </div>
      </section>

      <section class="panel">
        <div class="between mb-2">
          <div>
            <div class="sec-kicker">Tarefas soltas</div>
            <div class="sec-title">Inbox Aberto (${openInbox.length})</div>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-action="inbox-add">+ Tarefa</button>
        </div>
        <div class="col" style="gap:6px">
          ${openInbox.map(item => `
            <button type="button" class="sub-row" data-action="inbox-toggle" data-id="${esc(item.id)}" style="justify-content:space-between;width:100%">
              <span class="row"><span class="chk" style="width:15px;height:15px" aria-hidden="true"></span><span class="small">${esc(item.text)}</span></span>
              <span class="tiny dim">${esc(item.tag)}</span>
            </button>
          `).join('') || `<p class="tiny muted">Inbox limpo hoje!</p>`}
        </div>
      </section>
    </div>
  `;
}

/* -------------------- RENDER: DETALHE DE UM PROJETO -------------------- */
function renderProjectDetail(project) {
  const stats = getProjectStats(project);
  const driveHref = safeHref(project.driveUrl);

  return `
    <section class="panel">
      <div class="between mb-3">
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-ghost" data-action="prj-back">← Todos os Projetos</button>
          <div>
            <div class="sec-kicker">${esc(project.category || 'Projeto')} · ${esc(project.status)}${project.deadline ? ` · Prazo ${fmtShortDate(project.deadline)}` : ''}</div>
            <div class="sec-title">${esc(project.name)}</div>
          </div>
        </div>
        <div class="row-wrap">
          ${driveHref ? `<a class="btn btn-sm btn-cyan" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">📁 Drive ↗</a>` : ''}
          <button type="button" class="btn btn-sm btn-ghost" data-action="prj-edit" data-id="${esc(project.id)}">✎ Editar</button>
          <button type="button" class="btn btn-icon danger" data-action="prj-del" data-id="${esc(project.id)}" aria-label="Excluir projeto">✕</button>
        </div>
      </div>

      ${project.goal ? `<p class="small muted mb-3">${esc(project.goal)}</p>` : ''}

      <div class="kpi-strip mb-3">
        <div class="kpi-cell">
          <span class="kpi-label">Progresso</span>
          <span class="kpi-val primary">${stats.pct}% (${stats.doneTasks}/${stats.totalTasks})</span>
          <div class="prog"><i style="width:${stats.pct}%"></i></div>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Orçamento Previsto</span>
          <span class="kpi-val">${money(stats.totalEstimated)}</span>
          <span class="tiny dim mono">Pago: ${money(stats.totalPaid)}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">Etapas / Marcos</span>
          <span class="kpi-val">${(project.milestones || []).length}</span>
          <span class="tiny dim mono">${esc(project.status)}</span>
        </div>
      </div>

      <!-- PRÓXIMA AÇÃO (ANTI-TDAH) -->
      ${stats.nextAction ? `
        <div class="card done-card between mb-4">
          <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:10px" data-action="ptask-toggle" data-pid="${esc(project.id)}" data-mid="${esc(stats.nextAction.milestoneId)}" data-tid="${esc(stats.nextAction.task.id)}">
            <span class="chk" aria-hidden="true"></span>
            <div>
              <div class="tiny mono primary bold">PRÓXIMA MICRO-AÇÃO (COMECE POR AQUI)</div>
              <div class="small bold">${esc(stats.nextAction.task.text)}</div>
              <div class="tiny dim">${esc(stats.nextAction.milestoneTitle)}</div>
            </div>
          </button>
        </div>
      ` : (stats.totalTasks > 0 ? `<div class="card done-card mb-4 small primary bold">★ Todas as tarefas deste projeto foram concluídas!</div>` : '')}

      <!-- ETAPAS & CHECKLIST -->
      <div class="between mb-2">
        <div class="label" style="margin:0">Etapas & Tarefas</div>
        <button type="button" class="btn btn-sm btn-primary" data-action="ms-add" data-pid="${esc(project.id)}">+ Etapa / Marco</button>
      </div>

      <div class="col mb-4">
        ${(project.milestones || []).map(ms => {
          const total = (ms.tasks || []).length;
          const done = (ms.tasks || []).filter(t => t.done).length;
          const msDone = total > 0 && done === total;
          return `
            <div class="card ${msDone ? 'done-card' : ''} col" style="gap:8px">
              <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
                <div>
                  <strong class="small">${esc(ms.title)}</strong>
                  <span class="tiny mono muted" style="margin-left:8px">${done}/${total}</span>
                </div>
                <div class="row-wrap" style="gap:4px">
                  <button type="button" class="btn btn-xs btn-cyan" data-action="ms-ai-break" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" title="Quebrar esta etapa em micro-passos com IA">✨ Quebrar</button>
                  <button type="button" class="btn btn-xs btn-ghost" data-action="ptask-add" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}">+ Tarefa</button>
                  <button type="button" class="btn btn-icon" data-action="ms-edit" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" aria-label="Editar etapa">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="ms-del" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" aria-label="Excluir etapa">✕</button>
                </div>
              </div>

              ${(ms.tasks || []).map(t => `
                <div class="health-row">
                  <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:9px" data-action="ptask-toggle" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" data-tid="${esc(t.id)}">
                    <span class="chk ${t.done ? 'on' : ''}" style="width:17px;height:17px;font-size:10px" aria-hidden="true">${t.done ? '✓' : ''}</span>
                    <div class="flex-1">
                      <span class="small ${t.done ? 'strike' : ''}">${esc(t.text)}</span>
                      ${t.priority === 'Alta' && !t.done ? ` <span class="tiny danger mono">· Alta</span>` : ''}
                    </div>
                  </button>
                  <div class="row" style="gap:0">
                    <button type="button" class="btn btn-icon" data-action="ptask-edit" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" data-tid="${esc(t.id)}" aria-label="Editar tarefa">✎</button>
                    <button type="button" class="btn btn-icon danger" data-action="ptask-del" data-pid="${esc(project.id)}" data-mid="${esc(ms.id)}" data-tid="${esc(t.id)}" aria-label="Excluir tarefa">✕</button>
                  </div>
                </div>
              `).join('') || `<p class="tiny dim">Sem tarefas nesta etapa. Clique em "+ Tarefa" ou "✨ Quebrar".</p>`}
            </div>
          `;
        }).join('') || `<p class="small muted">Crie etapas (ex.: 1. Pesquisa, 2. Execução, 3. Finalização) para quebrar este projeto.</p>`}
      </div>

      <!-- ORÇAMENTO / COMPRAS & NOTAS -->
      <div class="grid-2">
        <div class="card col">
          <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
            <div>
              <strong class="small">Orçamento & Compras</strong>
              <div class="tiny mono primary">Previsto: ${money(stats.totalEstimated)} · Pago: ${money(stats.totalPaid)}</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="pbud-add" data-pid="${esc(project.id)}">+ Item</button>
          </div>
          ${(project.budget || []).map(b => `
            <div class="health-row">
              <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:9px" data-action="pbud-toggle" data-pid="${esc(project.id)}" data-bid="${esc(b.id)}">
                <span class="chk ${b.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${b.done ? '✓' : ''}</span>
                <div>
                  <div class="small ${b.done ? 'strike' : ''}">${esc(b.item)}</div>
                  <div class="tiny mono muted">${money(b.estimated)}${b.paid ? ` · pago ${money(b.paid)}` : ''}</div>
                </div>
              </button>
              <div class="row" style="gap:0">
                <button type="button" class="btn btn-icon" data-action="pbud-edit" data-pid="${esc(project.id)}" data-bid="${esc(b.id)}" aria-label="Editar">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="pbud-del" data-pid="${esc(project.id)}" data-bid="${esc(b.id)}" aria-label="Excluir">✕</button>
              </div>
            </div>
          `).join('') || `<p class="tiny dim">Sem custos ou compras vinculadas.</p>`}
        </div>

        <div class="card col">
          <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
            <strong class="small">Notas & Referências</strong>
            <button type="button" class="btn btn-xs btn-ghost" data-action="prj-edit" data-id="${esc(project.id)}">Editar</button>
          </div>
          <p class="small muted" style="white-space:pre-line">${esc(project.notes || 'Use este espaço para telefones, prazos, contatos ou links importantes deste projeto.')}</p>
        </div>
      </div>
    </section>
  `;
}

/* -------------------- RENDER: LISTA DE PROJETOS -------------------- */
function renderProjectsList() {
  const filter = state.ui.projectFilter || 'Ativo';
  const activeCount = state.projects.filter(p => p.status === 'Ativo').length;
  const filtered = state.projects.filter(p => filter === 'Todos' || p.status === filter);

  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Marcos · Micro-tarefas · Orçamento</div>
          <div class="sec-title">Projetos Pessoais</div>
          <div class="sec-sub">Dica anti-TDAH: mantenha até 3 projetos ativos ao mesmo tempo (${activeCount} ativos agora).</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="prj-add">+ Novo Projeto</button>
      </div>

      <div class="row-wrap mb-3">
        ${['Ativo', 'Planejando', 'Pausado', 'Concluído', 'Todos'].map(st => `
          <button type="button" class="btn btn-xs ${filter === st ? 'btn-cyan' : 'btn-ghost'}" data-action="prj-filter" data-status="${st}">${st}</button>
        `).join('')}
      </div>

      <div class="grid-2">
        ${filtered.map(project => {
          const stats = getProjectStats(project);
          return `
            <div class="card ${project.status === 'Concluído' ? 'done-card' : ''} col" style="gap:10px">
              <div class="between" style="align-items:flex-start">
                <button type="button" class="col flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:3px" data-action="prj-open" data-id="${esc(project.id)}">
                  <div class="row-wrap">
                    <span class="badge">${esc(project.category || 'Projeto')}</span>
                    <span class="tiny mono ${project.status === 'Ativo' ? 'primary' : 'dim'}">${esc(project.status)}</span>
                    ${project.deadline ? `<span class="tiny mono amber">até ${fmtShortDate(project.deadline)}</span>` : ''}
                  </div>
                  <strong class="small" style="font-size:15px">${esc(project.name)}</strong>
                  ${project.goal ? `<span class="tiny muted">${esc(project.goal)}</span>` : ''}
                </button>
                <div class="row" style="gap:0">
                  <button type="button" class="btn btn-icon" data-action="prj-edit" data-id="${esc(project.id)}" aria-label="Editar">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="prj-del" data-id="${esc(project.id)}" aria-label="Excluir">✕</button>
                </div>
              </div>

              <div>
                <div class="between tiny mono muted mb-1">
                  <span>${stats.doneTasks}/${stats.totalTasks} tarefas${stats.totalEstimated ? ` · ${money(stats.totalEstimated)}` : ''}</span>
                  <span class="primary">${stats.pct}%</span>
                </div>
                <div class="prog"><i style="width:${stats.pct}%"></i></div>
              </div>

              ${stats.nextAction ? `
                <div class="tiny muted" style="border-left:2px solid var(--primary-line);padding-left:8px">
                  <span class="mono primary">PRÓXIMO:</span> ${esc(stats.nextAction.task.text)}
                </div>
              ` : ''}

              <div class="between">
                <span class="tiny dim mono">${(project.milestones || []).length} etapas</span>
                <button type="button" class="btn btn-xs btn-primary" data-action="prj-open" data-id="${esc(project.id)}">Abrir projeto →</button>
              </div>
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhum projeto neste status.</p>`}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: INBOX -------------------- */
function renderInboxSubTab() {
  const filter = state.ui.inboxFilter || 'Todos';
  const filteredInbox = state.inbox.filter(item => filter === 'Todos' || item.tag === filter);

  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Captura rápida</div>
          <div class="sec-title">Inbox</div>
          <div class="sec-sub">Esvazie a cabeça rápido e, quando fizer sentido, mova a tarefa para dentro de um Projeto.</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="inbox-add">+ Tarefa</button>
      </div>

      <div class="row-wrap mb-3">
        ${INBOX_TAGS.map(tag => `
          <button type="button" class="btn btn-xs ${filter === tag ? 'btn-cyan' : 'btn-ghost'}" data-action="inbox-filter" data-tag="${tag}">${tag}</button>
        `).join('')}
      </div>

      <div class="col">
        ${filteredInbox.map(item => `
          <div class="card ${item.done ? 'done-card' : ''} between">
            <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:10px" data-action="inbox-toggle" data-id="${esc(item.id)}" aria-pressed="${item.done}">
              <span class="chk ${item.done ? 'on' : ''}" aria-hidden="true">${item.done ? '✓' : ''}</span>
              <div class="flex-1">
                <div class="small ${item.done ? 'strike' : ''}">${esc(item.text)}</div>
                <div class="tiny muted">${esc(item.tag)}${item.priority === 'Alta' ? ' · <span class="danger">Alta</span>' : ''}</div>
              </div>
            </button>
            <div class="row" style="gap:3px">
              ${state.projects.length ? `<button type="button" class="btn btn-xs btn-ghost" data-action="inbox-to-prj" data-id="${esc(item.id)}" title="Mover para um projeto">→ Projeto</button>` : ''}
              <button type="button" class="btn btn-icon" data-action="inbox-edit" data-id="${esc(item.id)}" aria-label="Editar tarefa">✎</button>
              <button type="button" class="btn btn-icon danger" data-action="inbox-del" data-id="${esc(item.id)}" aria-label="Excluir tarefa">✕</button>
            </div>
          </div>
        `).join('') || `<p class="small muted">Inbox limpo.</p>`}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: BANCO DE IDEIAS -------------------- */
function renderIdeasSubTab() {
  return `
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Rascunhos, Conteúdos & Inspirações</div>
          <div class="sec-title">Banco de Ideias</div>
          <div class="sec-sub">Toque no estágio para avançar a ideia ou clique em editar para desenvolver o rascunho.</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="idea-add">+ Nova Ideia</button>
      </div>

      <div class="grid-2">
        ${state.ideaBank.map(item => {
          const href = safeHref(item.url);
          const done = item.stage === 'Concluído';
          return `
            <div class="card ${done ? 'done-card' : ''} col" style="gap:8px">
              <div class="between" style="align-items:flex-start">
                <div class="flex-1">
                  <div class="small bold ${done ? 'strike' : ''}">${esc(item.title)}</div>
                  <div class="tiny muted mono mt-1">${esc(item.category || 'Geral')}</div>
                </div>
                <div class="row" style="gap:2px">
                  <button type="button" class="btn btn-xs ${done ? 'btn-cyan' : 'btn-ghost'}" data-action="idea-advance" data-id="${esc(item.id)}" title="Avançar estágio">${esc(item.stage)} →</button>
                  <button type="button" class="btn btn-icon" data-action="idea-edit" data-id="${esc(item.id)}" aria-label="Editar">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="idea-del" data-id="${esc(item.id)}" aria-label="Excluir">✕</button>
                </div>
              </div>
              ${item.notes ? `<p class="tiny muted" style="white-space:pre-line">${esc(item.notes)}</p>` : ''}
              ${href ? `<a class="tiny primary mono" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>` : ''}
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhuma ideia salva ainda.</p>`}
      </div>
    </section>
  `;
}

export function renderProjetos() {
  const sub = state.subTabs.projects || 'hoje';
  const nav = renderSubNav(sub);
  if (sub === 'hoje') return nav + renderProjectsTodaySubTab();
  if (sub === 'inbox') return nav + renderInboxSubTab();
  if (sub === 'ideias') return nav + renderIdeasSubTab();

  const activeProject = state.ui.activeProjectId
    ? state.projects.find(p => p.id === state.ui.activeProjectId)
    : null;
  return nav + (activeProject ? renderProjectDetail(activeProject) : renderProjectsList());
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
    state.ui.activeProjectId = el.dataset.id;
    saveState();
    render();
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
    ms.tasks = ms.tasks.filter(x => x.id !== el.dataset.tid);
    saveState();
    render();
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
  'inbox-add': (_, render) => openInboxModal(null, render),
  'inbox-edit': (el, render) => openInboxModal(state.inbox.find(x => x.id === el.dataset.id), render),
  'inbox-to-prj': (el, render) => {
    const item = state.inbox.find(x => x.id === el.dataset.id);
    if (item) openMoveInboxToProjectModal(item, render);
  },
  'inbox-del': (el, render) => {
    state.inbox = state.inbox.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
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
    state.ideaBank = state.ideaBank.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  }
};

export function handleProjetosClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
