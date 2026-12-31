/**
 * Vida › Carreira: focos do dia, contadores, entregas, vagas, conquistas do trabalho e fechamento da
 * semana. Dados em state.mods.carreira. Projetos e contatos ficam nas telas deles (Projetos e Relações).
 */
import { state, saveState } from '../../state.js';
import { esc, fmtShortDate, safeCopy, safeHref, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { modData, modView } from '../../services/registry.js';
import { countdownLabel, daysBetween } from '../../services/lifeModel.js';
import { MAX_FOCUS, STAGES, careerAgenda, careerStatus, careerToday, counterWeek, doneTasks, focusLeft, focusLeftDate, focusToday, focusWith, jobActive, jobName, jobNext, moveStage, openTasks, sortJobs, weekSummary, winsText } from '../../services/models/carreira.js';
import { openModal, closeModal, openSelectSheet } from '../../ui.js';
import { byId, field, input, num, openForm, select, val } from '../formKit.js';
import { weekKeyFor } from '../revisao.js';
import { renderVidaHeader } from '../vidaShell.js';
import { avatarFrameClass, normalizeProfile } from '../../services/models/profileKit.js';
import { safeImageUrl } from '../../utils.js';
import { CAREER_STATUSES, mergeLinkedInData, normalizeCareerProfile, parseLinkedInCsvFiles, parseLinkedInText } from '../../services/models/linkedinImport.js';
import { buildResumeData, renderResumeHtml, renderResumePreviewHtml, renderResumeText } from '../../services/models/resumeBuilder.js';

const DEFAULTS = { focus: { date: '', items: [] }, counters: [], tasks: [], jobs: [], wins: [], weeks: {}, profile: {} };
const CLOSING = [['moved', 'O que andou'], ['stuck', 'O que travou'], ['next', 'Próxima semana']];

const view = () => modView('carreira', DEFAULTS);
const data = () => modData('carreira', DEFAULTS);
const thisWeek = () => weekKeyFor(todayISO());
const find = (key, el) => data()[key].find((x) => x.id === el.dataset.id);

const chk = (action, id, on, label) => `
  <button type="button" class="car-chk" data-action="${action}" data-id="${esc(id)}" aria-pressed="${!!on}" aria-label="${esc(label)}"><span class="chk ${on ? 'on' : ''}" aria-hidden="true">${on ? '✓' : ''}</span></button>`;
const when = (iso, today) => `<span class="${iso < today ? 'amber' : ''}">${fmtShortDate(iso)} · ${countdownLabel(daysBetween(today, iso))}</span>`;
const wideBtn = (action, label) => `<button type="button" class="btn btn-ghost car-wide" data-action="${action}">+ ${label}</button>`;
const more = (id, title, summary, body) => `
  <details class="vida-details" id="car-d-${id}">
    <summary><span class="label mb-0">${title}</span><span class="tiny muted car-sum">${summary}</span></summary>
    <div class="col mt-2 mb-3">${body}</div>
  </details>`;

/* ==================== HOJE ==================== */
function renderToday(c, today) {
  const focus = focusToday(c, today);
  const left = focusLeft(c, today).slice(0, MAX_FOCUS - focus.length);
  return `
    <section class="card col mb-3" id="car-hoje">
      <div class="between"><span class="small bold">Focos de hoje</span>${focus.length ? `<span class="tiny mono muted">${focus.filter((f) => f.done).length}/${focus.length}</span>` : ''}</div>
      ${focus.map((f) => `
        <div class="car-line">
          ${chk('carreira-foco-marcar', f.id, f.done, f.text)}
          <button type="button" class="diet-row-main" data-action="carreira-foco" data-id="${esc(f.id)}"><span class="small ${f.done ? 'strike muted' : ''}">${esc(f.text)}</span></button>
        </div>`).join('')}
      ${focus.length < MAX_FOCUS ? `
        <div class="row">
          <input class="input flex-1" id="car-f" maxlength="90" placeholder="${focus.length ? 'Mais um foco' : 'O que importa hoje?'}" aria-label="Novo foco de hoje" autocomplete="off" enterkeyhint="done">
          <button type="button" class="btn car-plus" id="car-f-add" data-action="carreira-foco-add" aria-label="Adicionar foco">${icon('plus', 16)}</button>
        </div>` : ''}
      ${left.length ? `<button type="button" class="btn btn-ghost car-wide" data-action="carreira-foco-trazer">Trazer ${left.length === 1 ? 'o que ficou' : `os ${left.length} que ficaram`} de ${fmtShortDate(focusLeftDate(c, today))}</button>` : ''}
      ${c.counters.map((k) => {
    const n = Number(k.counts?.[today]) || 0;
    const week = counterWeek(k, thisWeek());
    return `
        <div class="car-line">
          <button type="button" class="diet-row-main" data-action="carreira-contador" data-id="${esc(k.id)}"><span class="small">${esc(k.label)}</span><span class="tiny muted">${week} na semana</span></button>
          <b class="mono">${n}</b>
          <button type="button" class="btn btn-ghost car-plus" data-action="carreira-contar" data-id="${esc(k.id)}" aria-label="Somar 1 em ${esc(k.label)}">${icon('plus', 15)}</button>
        </div>`;
  }).join('')}
    </section>`;
}

function addFocus(item, render) {
  const cur = focusToday(data(), todayISO());
  if (cur.length >= MAX_FOCUS) return toast('Já são 3 focos hoje.', 'amber');
  data().focus = focusWith(data(), todayISO(), [...cur, { id: uid('fo'), done: false, ...item }]);
  haptic('light');
  playSfx('pop');
  saveState();
  render();
}

function openFocus(item, render) {
  openForm({
    title: 'Editar foco', list: data().focus.items, item, render,
    body: field('Foco', input('car-ft', item.text, 'maxlength="90"'), true),
    read: () => (val('car-ft') ? { text: val('car-ft'), label: val('car-ft') } : 'Escreva o foco.')
  });
}

function openCounter(item, render) {
  const today = todayISO();
  openForm({
    title: item ? 'Editar contador' : 'Novo contador', list: data().counters, item, make: {}, render,
    body: `${field('O que contar', input('car-kn', item?.label, 'maxlength="30" placeholder="Ex: Reuniões, Atendimentos"'), !item)}
      ${item ? field('Hoje', input('car-kv', item.counts?.[today] || 0, 'type="number" min="0" inputmode="numeric"'), true) : ''}`,
    read: () => (val('car-kn') ? { label: val('car-kn'), counts: item ? { ...item.counts, [today]: Math.round(num('car-kv')) } : {} } : 'Dê um nome.')
  });
}

/* ==================== EM ANDAMENTO ==================== */
function renderTasks(c, today) {
  const list = openTasks(c);
  const focus = focusToday(c, today);
  return `
    <div class="between mb-2"><span class="label mb-0">Em andamento</span><button type="button" class="btn btn-primary car-add" data-action="carreira-entrega">+ Entrega</button></div>
    <div class="list-stack mb-3" id="car-tasks">
      ${list.map((t) => `
        <div class="card car-line">
          ${chk('carreira-entrega-marcar', t.id, false, `Entregue: ${t.title}`)}
          <button type="button" class="diet-row-main" data-action="carreira-entrega" data-id="${esc(t.id)}"><span class="small bold">${esc(t.title)}</span><span class="tiny muted">${t.due ? when(t.due, today) : 'Sem prazo'}</span></button>
          ${focus.length < MAX_FOCUS && !focus.some((f) => f.taskId === t.id) ? `<button type="button" class="btn btn-ghost" data-action="carreira-entrega-foco" data-id="${esc(t.id)}" aria-label="Pôr ${esc(t.title)} nos focos de hoje">Focar</button>` : ''}
        </div>`).join('') || '<p class="tiny muted">Nada em andamento.</p>'}
    </div>`;
}

function openTask(item, render) {
  openForm({
    title: item ? 'Editar entrega' : 'Nova entrega', list: data().tasks, item, make: { done: false, doneOn: '' }, render,
    body: `${field('O que é', input('car-tt', item?.title, 'maxlength="120" placeholder="Ex: Relatório do mês"'))}${field('Prazo (opcional)', input('car-td', item?.due, 'type="date"'), true)}`,
    read: () => (val('car-tt') ? { title: val('car-tt'), due: val('car-td') } : 'Diga o que é.')
  });
}

/** Marca a entrega; o foco de hoje ligado a ela acompanha. */
function setTaskDone(t, on, today) {
  t.done = on;
  t.doneOn = on ? today : '';
  focusToday(data(), today).filter((f) => f.taskId === t.id).forEach((f) => { f.done = on; });
}

/* ==================== VAGAS ==================== */
function renderJobs(c, today) {
  const active = c.jobs.filter(jobActive);
  const next = sortJobs(active).map((j) => ({ j, n: jobNext(j) })).find((x) => x.n && x.n.date >= today);
  const sum = !c.jobs.length ? 'vazio' : next ? `${esc(next.n.text)} ${countdownLabel(daysBetween(today, next.n.date))}` : `${active.length} ${active.length === 1 ? 'ativa' : 'ativas'}`;
  const closed = c.jobs.filter((j) => !jobActive(j));
  const row = (j) => {
    const n = jobNext(j);
    const href = safeHref(j.link);
    return `
      <article class="card">
        <div class="car-line">
          <button type="button" class="diet-row-main" data-action="carreira-vaga" data-id="${esc(j.id)}"><span class="small bold ${jobActive(j) ? '' : 'muted'}">${esc(j.role)}</span><span class="tiny muted">${esc(j.company || '')}</span></button>
          <button type="button" class="btn btn-ghost" data-action="carreira-vaga-etapa" data-id="${esc(j.id)}" aria-label="Etapa de ${esc(j.role)}: ${esc(j.stage)}. Mudar">${esc(j.stage)}</button>
          ${href ? `<a class="btn btn-ghost car-plus" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir vaga ${esc(j.role)}">${icon('external', 15)}</a>` : ''}
        </div>
        ${n ? `<div class="car-line">${chk('carreira-vaga-feito', j.id, false, `${n.text} feita`)}<span class="flex-1"><span class="small" style="display:block">${esc(n.text)}</span><span class="tiny muted">${when(n.date, today)}${n.time ? ` às ${esc(n.time)}` : ''}</span></span></div>` : ''}
        ${j.notes && jobActive(j) ? `<div class="tiny muted car-text car-notes">${esc(j.notes)}</div>` : ''}
      </article>`;
  };
  return more('vagas', 'Vagas', sum, `
    ${active.length ? `<div class="list-stack">${sortJobs(active).map(row).join('')}</div>` : ''}
    ${closed.length ? `<details class="vida-details" id="car-d-encerradas"><summary><span class="tiny muted">Não deram</span><span class="tiny muted car-sum">${closed.length}</span></summary><div class="list-stack">${closed.map(row).join('')}</div></details>` : ''}
    ${wideBtn('carreira-vaga', 'Vaga')}`);
}

/** `stage`: etapa já escolhida fora do formulário. Ação que já foi feita não volta escrita: o campo espera a próxima. */
function openJob(item, render, stage = item?.stage) {
  const fresh = !item || item.nextDone || stage !== item.stage;
  openForm({
    title: item ? 'Editar vaga' : 'Nova vaga', list: data().jobs, item, make: { nextDone: false }, render,
    body: `
      ${field('Cargo', input('car-jr', item?.role, 'maxlength="80"'))}
      <div class="grid-2 foco-two">${field('Empresa (opcional)', input('car-jc', item?.company, 'maxlength="60"'))}${field('Etapa', select('car-js', STAGES, stage))}</div>
      ${field('Próxima ação (opcional)', input('car-jn', fresh ? '' : item.nextText, 'maxlength="60" placeholder="Ex: mandar portfólio"'))}
      <div class="grid-2 foco-two">${field('Data', input('car-jd', fresh ? '' : item.nextDate, 'type="date"'))}${field('Hora', input('car-jh', fresh ? '' : item.nextTime, 'type="time"'))}</div>
      ${field('Anotações (opcional)', `<textarea class="textarea car-area" id="car-jo" maxlength="1500" placeholder="Endereço, com quem falar, o que perguntar">${esc(item?.notes || '')}</textarea>`)}
      ${field('Link (opcional)', input('car-jl', item?.link, 'inputmode="url"'), true)}`,
    read: () => {
      if (!val('car-jr')) return 'Diga o cargo.';
      if (val('car-jl') && !safeHref(val('car-jl'))) return 'Confira o link.';
      const base = { role: val('car-jr'), title: val('car-jr'), company: val('car-jc'), link: val('car-jl'), notes: val('car-jo') };
      const next = { nextText: val('car-jn'), nextDate: val('car-jd'), nextTime: val('car-jh') };
      if (next.nextText && !next.nextDate) return 'Escolha a data da ação.';
      // Nada novo marcado: a etapa muda e a ação feita continua feita.
      if (item && fresh && !next.nextDate) return { ...base, ...moveStage(item, val('car-js'), todayISO()) };
      const same = item && !fresh && item.nextText === next.nextText && item.nextDate === next.nextDate;
      return { ...base, ...next, nextDone: false, ...(same && item.stage !== val('car-js') ? moveStage(item, val('car-js'), todayISO()) : { stage: val('car-js') }) };
    }
  });
}

/* ==================== CONQUISTAS DO TRABALHO ==================== */
function renderWins(c) {
  const saved = new Set(c.wins.map((w) => w.taskId).filter(Boolean));
  const ideas = doneTasks(c).filter((t) => !saved.has(t.id)).slice(0, 5);
  const wins = [...c.wins].sort((a, b) => b.date.localeCompare(a.date));
  return more('conquistas', 'Conquistas do trabalho', wins.length || 'vazio', `
    ${wins.length ? `<div class="list-stack">${wins.map((w) => `
      <button type="button" class="diet-pick-row" data-action="carreira-conquista" data-id="${esc(w.id)}"><span class="flex-1"><span class="small" style="display:block">${esc(w.title)}</span><span class="tiny muted">${fmtShortDate(w.date)}${w.detail ? ` · ${esc(w.detail)}` : ''}</span></span></button>`).join('')}</div>` : ''}
    <div class="${wins.length ? 'car-two' : 'col'}">${wideBtn('carreira-conquista', 'Conquista')}${wins.length ? '<button type="button" class="btn btn-ghost car-wide" data-action="carreira-copiar">Copiar tudo</button>' : ''}</div>
    ${ideas.length ? `
      <div class="tiny muted">Entregas concluídas</div>
      ${ideas.map((t) => `
        <div class="car-line">
          ${chk('carreira-entrega-marcar', t.id, true, `Reabrir ${t.title}`)}
          <span class="flex-1"><span class="small" style="display:block">${esc(t.title)}</span><span class="tiny muted">${fmtShortDate(t.doneOn)}</span></span>
          <button type="button" class="btn btn-ghost" data-action="carreira-entrega-guardar" data-id="${esc(t.id)}" aria-label="Guardar ${esc(t.title)} nas conquistas">Guardar</button>
        </div>`).join('')}` : ''}`);
}

function openWin(item, render) {
  openForm({
    title: item ? 'Editar conquista' : 'Nova conquista', list: data().wins, item, make: {}, render,
    body: `${field('O que você fez', input('car-wt', item?.title, 'maxlength="160" placeholder="Ex: Entreguei o novo site"'))}
      ${field('Data', input('car-wd', item?.date || todayISO(), 'type="date"'))}
      ${field('Resultado (opcional)', input('car-wr', item?.detail, 'maxlength="160" placeholder="Ex: 20% mais vendas"'), true)}`,
    read: () => (val('car-wt') ? { title: val('car-wt'), date: val('car-wd') || todayISO(), detail: val('car-wr') } : 'Escreva o que você fez.')
  });
}

/* ==================== FECHAMENTO DA SEMANA ==================== */
function renderClosing(c) {
  const week = thisWeek();
  const cur = c.weeks[week] || {};
  const past = Object.keys(c.weeks).filter((w) => w < week).sort().reverse();
  const plan = past.length ? c.weeks[past[0]].next : '';
  const s = weekSummary(c, week);
  const did = [s.tasks && `${s.tasks} ${s.tasks === 1 ? 'entrega' : 'entregas'}`, s.wins && `${s.wins} ${s.wins === 1 ? 'conquista' : 'conquistas'}`, ...s.counters.map((k) => `${esc(k.label)}: ${k.total}`)].filter(Boolean);
  return more('semana', 'Fechamento da semana', cur.savedOn ? 'salvo' : '3 campos', `
    ${did.length ? `<div class="tiny muted">Nesta semana: ${did.join(' · ')}</div>` : ''}
    ${plan ? `<div class="card"><span class="tiny muted">Seu plano para esta semana</span><div class="small car-text">${esc(plan)}</div></div>` : ''}
    ${CLOSING.map(([k, label]) => `<div><label class="label" for="car-w-${k}">${label}</label><textarea class="textarea car-area" id="car-w-${k}" maxlength="1000">${esc(cur[k] || '')}</textarea></div>`).join('')}
    <button type="button" class="btn btn-primary car-wide" data-action="carreira-semana">${cur.savedOn ? 'Atualizar' : 'Salvar'}</button>
    ${past.slice(0, 8).map((w) => `
      <details class="vida-details" id="car-s-${w}">
        <summary><span class="tiny muted">Semana de ${fmtShortDate(w)}</span></summary>
        ${CLOSING.filter(([k]) => c.weeks[w][k]).map(([k, label]) => `<div class="mb-2"><span class="tiny muted">${label}</span><div class="small car-text">${esc(c.weeks[w][k])}</div></div>`).join('')}
      </details>`).join('')}`);
}

/* ==================== PERFIL PROFISSIONAL (ESTILO LINKEDIN) & PAINÉIS ==================== */
function careerProfileView(c) {
  return normalizeCareerProfile({
    name: state.profile?.name || '',
    location: state.userCity || '',
    ...(c.profile || {})
  });
}

function renderLinkedInHero(c) {
  const p = careerProfileView(c);
  const euProf = normalizeProfile(state.mods?.eu?.profile, { avatar: state.profile?.avatarUrl || '' });
  const avatar = safeImageUrl(euProf.avatar || state.profile?.avatarUrl || '');
  const liHref = safeHref(p.linkedinUrl);
  const portHref = safeHref(p.portfolioUrl);
  return `
    <div class="car-li-hero mb-3">
      <div class="car-li-banner">
        <button type="button" class="car-li-edit" data-action="carreira-perfil" aria-label="Editar perfil profissional">${icon('edit', 13)} <span>Editar</span></button>
      </div>
      <div class="car-li-body">
        <div class="between" style="align-items:flex-end;gap:8px">
          <div class="car-li-avatar ${avatarFrameClass(euProf)}">${avatar ? `<img src="${esc(avatar)}" alt="">` : icon('briefcase', 24)}</div>
          <div class="row-wrap" style="gap:6px;justify-content:flex-end">
            <button type="button" class="btn btn-xs btn-ghost" data-action="carreira-import-li">${icon('upload', 12)} LinkedIn</button>
            <button type="button" class="btn btn-xs btn-primary" data-action="carreira-cv">${icon('file', 12)} Currículo</button>
          </div>
        </div>
        <strong class="pk-name mt-1">${esc(p.name || 'Seu perfil profissional')}</strong>
        ${p.headline ? `<div class="small muted">${esc(p.headline)}</div>` : '<div class="tiny dim">Adicione seu cargo ou objetivo profissional</div>'}
        <div class="row-wrap mt-1" style="gap:6px;align-items:center">
          <span class="badge badge-cyan">${esc(p.status)}</span>
          ${p.location ? `<span class="tiny muted">${icon('mapPin', 11)} ${esc(p.location)}</span>` : ''}
          ${liHref ? `<a class="tiny primary" href="${esc(liHref)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : ''}
          ${portHref ? `<a class="tiny primary" href="${esc(portHref)}" target="_blank" rel="noopener noreferrer">Portfólio ↗</a>` : ''}
        </div>
        ${p.about ? `<p class="tiny muted mt-2 car-text">${esc(p.about)}</p>` : ''}
      </div>
    </div>`;
}

function renderCareerDashboards(c, today) {
  const focus = focusToday(c, today);
  const focusDone = focus.filter((f) => f.done).length;
  const openT = openTasks(c).length;
  const doneT = doneTasks(c).length;
  const winsN = (c.wins || []).length;
  const activeJobs = (c.jobs || []).filter((j) => j && jobActive(j));
  const pipelineStages = ['Quero', 'Enviei', 'Entrevista', 'Proposta'];
  const maxPipe = Math.max(1, ...pipelineStages.map((st) => activeJobs.filter((j) => j.stage === st).length));
  const projects = (state.projects || []).filter((p) => p.status === 'Ativo');
  const courses = state.courses || [];

  return `
    <div class="car-kpi-grid mb-3" aria-label="Painel de carreira">
      <div class="car-kpi"><span class="tiny muted">Focos hoje</span><strong class="mono">${focusDone}/${focus.length || MAX_FOCUS}</strong></div>
      <div class="car-kpi"><span class="tiny muted">Entregas</span><strong class="mono">${openT}</strong><span class="tiny dim">${doneT} feitas</span></div>
      <div class="car-kpi"><span class="tiny muted">Vagas ativas</span><strong class="mono">${activeJobs.length}</strong></div>
      <div class="car-kpi"><span class="tiny muted">Conquistas</span><strong class="mono">${winsN}</strong></div>
    </div>

    ${activeJobs.length ? `
      <div class="card col mb-3" style="gap:6px">
        <div class="between"><span class="tiny mono primary bold">FUNIL DE VAGAS</span><span class="tiny muted">${activeJobs.length} ativas</span></div>
        <div class="car-pipe">
          ${pipelineStages.map((st) => {
            const count = activeJobs.filter((j) => j.stage === st).length;
            const pct = Math.round((count / maxPipe) * 100);
            return `
              <div class="car-pipe-col">
                <div class="car-pipe-bar"><i style="height:${count ? Math.max(18, pct) : 4}%"></i></div>
                <strong class="tiny mono">${count}</strong>
                <span class="tiny muted">${st}</span>
              </div>`;
          }).join('')}
        </div>
      </div>` : ''}

    ${(projects.length || courses.length) ? `
      <div class="grid-2 mb-3" style="gap:8px">
        <button type="button" class="card col car-link-card" data-action="switch-tab" data-tab="06">
          <div class="between"><span class="tiny mono primary">PROJETOS</span>${icon('folder', 13)}</div>
          <strong class="small">${projects.length} ${projects.length === 1 ? 'ativo' : 'ativos'}</strong>
          <span class="tiny muted trunc-1">${projects.length ? esc(projects.map((p) => p.name).join(', ')) : 'Abrir projetos'}</span>
        </button>
        <button type="button" class="card col car-link-card" data-action="switch-tab" data-tab="03">
          <div class="between"><span class="tiny mono primary">ESTUDOS</span>${icon('graduation', 13)}</div>
          <strong class="small">${courses.length} ${courses.length === 1 ? 'curso' : 'cursos'}</strong>
          <span class="tiny muted trunc-1">${courses.length ? esc(courses.map((x) => x.name).join(', ')) : 'Abrir estudos'}</span>
        </button>
      </div>` : ''}`;
}

function renderLinkedInSections(c) {
  const p = careerProfileView(c);
  const expBody = `
    ${p.experiences.map((e) => `
      <button type="button" class="diet-pick-row" data-action="carreira-exp" data-id="${esc(e.id)}">
        <span class="flex-1" style="min-width:0;text-align:left">
          <strong class="small" style="display:block">${esc(e.role)}</strong>
          <span class="tiny muted" style="display:block">${esc([e.company, e.period].filter(Boolean).join(' · '))}</span>
          ${e.summary ? `<span class="tiny dim trunc-1" style="display:block">${esc(e.summary)}</span>` : ''}
        </span>
      </button>`).join('') || '<p class="tiny muted">Nenhuma experiência adicionada ainda.</p>'}
    ${wideBtn('carreira-exp', 'Experiência')}`;

  const eduBody = `
    ${p.education.map((e) => `
      <button type="button" class="diet-pick-row" data-action="carreira-edu" data-id="${esc(e.id)}">
        <span class="flex-1" style="min-width:0;text-align:left">
          <strong class="small" style="display:block">${esc(e.degree || e.school)}</strong>
          <span class="tiny muted" style="display:block">${esc([e.degree ? e.school : '', e.period].filter(Boolean).join(' · '))}</span>
        </span>
      </button>`).join('') || '<p class="tiny muted">Nenhuma formação registrada ainda.</p>'}
    <div class="car-two">
      ${wideBtn('carreira-edu', 'Formação')}
      ${(state.courses || []).length ? '<button type="button" class="btn btn-ghost car-wide" data-action="carreira-pull-courses">Puxar dos Cursos</button>' : ''}
    </div>`;

  const skillsBody = `
    ${p.skills.length ? `
      <div class="row-wrap" style="gap:6px">
        ${p.skills.map((s) => `<button type="button" class="fill-chip on" data-action="carreira-skill-del" data-skill="${esc(s)}" title="Remover">${esc(s)} ✕</button>`).join('')}
      </div>` : '<p class="tiny muted">Adicione competências técnicas e comportamentais.</p>'}
    <div class="row" style="gap:6px">
      <input class="input flex-1" id="car-skill-inp" maxlength="48" placeholder="Ex: JavaScript, Gestão, Excel" aria-label="Nova competência">
      <button type="button" class="btn btn-sm btn-primary" data-action="carreira-skill-add">+</button>
    </div>`;

  const extraBody = `
    ${p.certifications.length ? `<div class="label mb-0">Certificações</div>${p.certifications.map((x) => `<button type="button" class="diet-pick-row" data-action="carreira-cert" data-id="${esc(x.id)}"><span class="flex-1" style="text-align:left"><strong class="small" style="display:block">${esc(x.name)}</strong><span class="tiny muted">${esc([x.issuer, x.date].filter(Boolean).join(' · '))}</span></span></button>`).join('')}` : ''}
    ${p.languages.length ? `<div class="label mb-0 mt-1">Idiomas</div><div class="row-wrap" style="gap:6px">${p.languages.map((l) => `<button type="button" class="fill-chip" data-action="carreira-lang" data-id="${esc(l.id)}">${esc(l.name)}${l.level ? ` · ${esc(l.level)}` : ''}</button>`).join('')}</div>` : ''}
    <div class="car-two">
      ${wideBtn('carreira-cert', 'Certificação')}
      ${wideBtn('carreira-lang', 'Idioma')}
    </div>`;

  return `
    ${more('exp', 'Experiências', p.experiences.length || 'vazio', expBody)}
    ${more('edu', 'Formação', p.education.length || 'vazio', eduBody)}
    ${more('skills', 'Competências', p.skills.length || 'vazio', skillsBody)}
    ${more('certs', 'Certificações e Idiomas', (p.certifications.length + p.languages.length) || 'vazio', extraBody)}`;
}

function ensureProfileLive() {
  const c = data();
  c.profile = normalizeCareerProfile(c.profile);
  return c.profile;
}

function openCareerProfileModal(render) {
  const p = careerProfileView(view());
  openModal(
    'Perfil profissional',
    `
      ${field('Nome completo', input('cp-name', p.name, 'maxlength="80"'))}
      ${field('Título / Headline', input('cp-head', p.headline, 'maxlength="140" placeholder="Ex: Desenvolvedor Front-end | UX"'))}
      ${field('Situação', select('cp-stat', CAREER_STATUSES, p.status))}
      ${field('Cidade / Localidade (opcional)', input('cp-loc', p.location, 'maxlength="80"'))}
      <div class="grid-2 foco-two">
        ${field('E-mail (opcional)', input('cp-mail', p.email, 'type="email" maxlength="90"'))}
        ${field('Telefone (opcional)', input('cp-tel', p.phone, 'type="tel" maxlength="30"'))}
      </div>
      ${field('LinkedIn (opcional)', input('cp-li', p.linkedinUrl, 'inputmode="url" placeholder="https://linkedin.com/in/..."'))}
      ${field('Portfólio / Site (opcional)', input('cp-port', p.portfolioUrl, 'inputmode="url" placeholder="https://..."'))}
      ${field('Sobre / Resumo profissional (opcional)', `<textarea class="textarea" id="cp-about" rows="4" maxlength="1500">${esc(p.about)}</textarea>`, true)}
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
     <button type="button" class="btn btn-primary" id="cp-save">Salvar</button>`
  );
  byId('cp-save').onclick = () => {
    const li = val('cp-li');
    const port = val('cp-port');
    if (li && !safeHref(li)) return toast('Confira o link do LinkedIn.', 'amber');
    if (port && !safeHref(port)) return toast('Confira o link do portfólio.', 'amber');
    const prof = ensureProfileLive();
    Object.assign(prof, {
      name: val('cp-name'),
      headline: val('cp-head'),
      status: val('cp-stat'),
      location: val('cp-loc'),
      email: val('cp-mail'),
      phone: val('cp-tel'),
      linkedinUrl: li,
      portfolioUrl: port,
      about: val('cp-about')
    });
    haptic('success');
    playSfx('task_complete');
    saveState();
    closeModal();
    render();
  };
}

function openExpModal(item, render) {
  const prof = ensureProfileLive();
  openForm({
    title: item ? 'Editar experiência' : 'Nova experiência',
    list: prof.experiences, item, make: {}, render,
    body: `
      ${field('Cargo', input('ce-r', item?.role, 'maxlength="90"'))}
      ${field('Empresa (opcional)', input('ce-c', item?.company, 'maxlength="80"'))}
      ${field('Período (opcional)', input('ce-p', item?.period, 'maxlength="50" placeholder="Ex: Jan 2023 – Atual"'))}
      ${field('Principais entregas / descrição (opcional)', `<textarea class="textarea" id="ce-s" rows="3" maxlength="800">${esc(item?.summary || '')}</textarea>`, true)}`,
    read: () => (val('ce-r') ? { role: val('ce-r'), title: val('ce-r'), company: val('ce-c'), period: val('ce-p'), current: /atual|present/i.test(val('ce-p')), summary: val('ce-s') } : 'Informe o cargo.')
  });
}

function openEduModal(item, render) {
  const prof = ensureProfileLive();
  openForm({
    title: item ? 'Editar formação' : 'Nova formação',
    list: prof.education, item, make: {}, render,
    body: `
      ${field('Curso / Grau', input('ced-d', item?.degree, 'maxlength="90" placeholder="Ex: Sistemas de Informação"'))}
      ${field('Instituição', input('ced-s', item?.school, 'maxlength="90"'))}
      ${field('Período (opcional)', input('ced-p', item?.period, 'maxlength="40" placeholder="Ex: 2021 – 2025"'), true)}`,
    read: () => (val('ced-d') || val('ced-s') ? { degree: val('ced-d'), school: val('ced-s'), title: val('ced-d') || val('ced-s'), period: val('ced-p') } : 'Informe o curso ou instituição.')
  });
}

function openCertModal(item, render) {
  const prof = ensureProfileLive();
  openForm({
    title: item ? 'Editar certificação' : 'Nova certificação',
    list: prof.certifications, item, make: {}, render,
    body: `
      ${field('Nome', input('cc-n', item?.name, 'maxlength="100"'))}
      ${field('Emissor (opcional)', input('cc-i', item?.issuer, 'maxlength="80"'))}
      ${field('Data (opcional)', input('cc-d', item?.date, 'maxlength="30" placeholder="Ex: 2025"'), true)}`,
    read: () => (val('cc-n') ? { name: val('cc-n'), title: val('cc-n'), issuer: val('cc-i'), date: val('cc-d') } : 'Informe o nome.')
  });
}

function openLangModal(item, render) {
  const prof = ensureProfileLive();
  openForm({
    title: item ? 'Editar idioma' : 'Novo idioma',
    list: prof.languages, item, make: {}, render,
    body: `
      ${field('Idioma', input('cl-n', item?.name, 'maxlength="40" placeholder="Ex: Inglês"'))}
      ${field('Nível (opcional)', select('cl-l', ['Básico', 'Intermediário', 'Avançado', 'Fluente', 'Nativo'], item?.level || 'Intermediário'), true)}`,
    read: () => (val('cl-n') ? { name: val('cl-n'), title: val('cl-n'), level: val('cl-l') } : 'Informe o idioma.')
  });
}

function openLinkedInImportModal(render) {
  let pendingFiles = {};
  openModal(
    'Importar do LinkedIn',
    `
      <div class="col" style="gap:12px">
        <p class="tiny muted">100% offline e privado: envie os arquivos CSV da exportação do LinkedIn (Profile, Positions, Education, Skills, Certifications, Languages) ou cole o texto copiado do seu perfil/PDF.</p>
        <label class="btn btn-sm btn-cyan eu-wide" style="cursor:pointer">
          ${icon('upload', 13)} Escolher CSV(s) do LinkedIn
          <input type="file" accept=".csv,text/csv" multiple class="hidden" id="li-csv-files">
        </label>
        <div class="tiny muted" id="li-csv-status"></div>
        ${field('Ou cole o texto do perfil / PDF do LinkedIn', '<textarea class="textarea" id="li-raw-txt" rows="6" placeholder="Cole aqui seu perfil do LinkedIn (Nome, Título, Sobre, Experiência, Formação, Competências...)"></textarea>', true)}
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
     <button type="button" class="btn btn-primary" id="li-import-go">Importar</button>`,
    { noAutoFocus: true }
  );

  byId('li-csv-files').onchange = async (e) => {
    const files = Array.from(e.target.files || []);
    pendingFiles = {};
    for (const f of files) {
      pendingFiles[f.name] = await f.text();
    }
    byId('li-csv-status').textContent = files.length ? `${files.length} arquivo(s) pronto(s): ${files.map((f) => f.name).join(', ')}` : '';
  };

  byId('li-import-go').onclick = () => {
    const text = val('li-raw-txt');
    const hasCsv = Object.keys(pendingFiles).length > 0;
    if (!hasCsv && !text) return toast('Selecione um CSV ou cole o texto do perfil.', 'amber');

    const prev = structuredClone(ensureProfileLive());
    const fromCsv = hasCsv ? parseLinkedInCsvFiles(pendingFiles, (p) => uid(p)) : null;
    const fromTxt = text ? parseLinkedInText(text, (p) => uid(p)) : null;
    let merged = prev;
    const totalAdded = { experiences: 0, education: 0, skills: 0, certifications: 0, languages: 0 };
    [fromCsv, fromTxt].filter(Boolean).forEach((chunk) => {
      const res = mergeLinkedInData(merged, chunk);
      merged = res.next;
      Object.keys(totalAdded).forEach((k) => { totalAdded[k] += res.added[k]; });
    });

    data().profile = merged;
    haptic('success');
    playSfx('task_complete');
    saveState();
    closeModal();
    render();
    const parts = [
      totalAdded.experiences && `${totalAdded.experiences} exp.`,
      totalAdded.education && `${totalAdded.education} formação`,
      totalAdded.skills && `${totalAdded.skills} competências`,
      totalAdded.certifications && `${totalAdded.certifications} cert.`,
      totalAdded.languages && `${totalAdded.languages} idiomas`
    ].filter(Boolean);
    toastUndo(parts.length ? `Importado: ${parts.join(', ')}.` : 'Perfil atualizado do LinkedIn.', () => {
      data().profile = prev;
      saveState();
      render();
    });
  };
}

function careerCvOpts() {
  const saved = state.ui.careerCvOpts || {};
  return {
    template: ['modern', 'minimal', 'editorial'].includes(saved.template) ? saved.template : 'modern',
    includeProjects: saved.includeProjects !== false,
    includeCourses: saved.includeCourses !== false,
    includeWins: saved.includeWins !== false,
    includeAccessibility: Boolean(saved.includeAccessibility),
    includePhoto: Boolean(saved.includePhoto)
  };
}

function setCareerCvOpt(patch) {
  state.ui.careerCvOpts = { ...careerCvOpts(), ...patch };
  saveState({ notify: false });
}

function careerAvatarUrl() {
  const euProf = normalizeProfile(state.mods?.eu?.profile, { avatar: state.profile?.avatarUrl || '' });
  return safeImageUrl(euProf.avatar || state.profile?.avatarUrl || '');
}

function downloadResumeHtml(cv, template) {
  const html = renderResumeHtml(cv, template);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `curriculo-${(cv.name || 'hollowos').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Currículo HTML baixado!', 'emerald');
}

function printResumePdf(cv, template) {
  const html = renderResumeHtml(cv, template);
  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 250);
  } else {
    toast('Permita pop-ups ou use o botão HTML para salvar em PDF.', 'amber');
  }
}

function renderResumeTab() {
  const opts = careerCvOpts();
  const cv = buildResumeData(state, opts);
  const avatarUrl = opts.includePhoto ? careerAvatarUrl() : '';
  return `
    <div class="col" style="gap:10px" id="car-cv-tab">
      <div class="card col" style="gap:10px">
        <div class="seg-control" role="radiogroup" aria-label="Estilo do currículo">
          <button type="button" class="seg-option ${opts.template === 'modern' ? 'active' : ''}" data-action="carreira-cv-tpl" data-tpl="modern">Moderno</button>
          <button type="button" class="seg-option ${opts.template === 'minimal' ? 'active' : ''}" data-action="carreira-cv-tpl" data-tpl="minimal">Minimal</button>
          <button type="button" class="seg-option ${opts.template === 'editorial' ? 'active' : ''}" data-action="carreira-cv-tpl" data-tpl="editorial">Editorial</button>
        </div>
        <div class="row-wrap" style="gap:8px 14px">
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-action="carreira-cv-opt" data-opt="includeProjects" ${opts.includeProjects ? 'checked' : ''}><span class="tiny">Projetos</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-action="carreira-cv-opt" data-opt="includeCourses" ${opts.includeCourses ? 'checked' : ''}><span class="tiny">Cursos</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-action="carreira-cv-opt" data-opt="includeWins" ${opts.includeWins ? 'checked' : ''}><span class="tiny">Conquistas</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-action="carreira-cv-opt" data-opt="includeAccessibility" ${opts.includeAccessibility ? 'checked' : ''}><span class="tiny">Badges PCD</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-action="carreira-cv-opt" data-opt="includePhoto" ${opts.includePhoto ? 'checked' : ''}><span class="tiny">Foto</span></label>
        </div>
        <div class="row-wrap" style="gap:6px">
          <button type="button" class="btn btn-xs btn-ghost" data-action="carreira-cv-copy">${icon('copy', 12)} Copiar texto</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="carreira-cv-dl">${icon('download', 12)} Baixar HTML</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="carreira-cv-pdf">${icon('printer', 12)} Salvar PDF</button>
        </div>
      </div>
      <div class="cv-preview-wrap">${renderResumePreviewHtml(cv, opts.template, { avatarUrl })}</div>
    </div>`;
}

function openResumeModal() {
  const initial = careerCvOpts();
  let template = initial.template;
  const opts = {
    includeProjects: initial.includeProjects,
    includeCourses: initial.includeCourses,
    includeWins: initial.includeWins,
    includeAccessibility: initial.includeAccessibility,
    includePhoto: initial.includePhoto
  };
  const readCv = () => buildResumeData(state, opts);

  const paint = () => {
    const cv = readCv();
    const prev = byId('cv-preview');
    if (!prev) return;
    prev.innerHTML = renderResumePreviewHtml(cv, template, { avatarUrl: opts.includePhoto ? careerAvatarUrl() : '' });
  };

  openModal(
    'Criar Currículo',
    `
      <div class="col" style="gap:10px">
        <div class="seg-control" role="radiogroup" aria-label="Estilo do currículo">
          <button type="button" class="seg-option ${template === 'modern' ? 'active' : ''}" data-cv-tpl="modern">Moderno</button>
          <button type="button" class="seg-option ${template === 'minimal' ? 'active' : ''}" data-cv-tpl="minimal">Minimal</button>
          <button type="button" class="seg-option ${template === 'editorial' ? 'active' : ''}" data-cv-tpl="editorial">Editorial</button>
        </div>
        <div class="row-wrap" style="gap:8px 14px">
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="cv-o-prj" ${opts.includeProjects ? 'checked' : ''}><span class="tiny">Projetos</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="cv-o-crs" ${opts.includeCourses ? 'checked' : ''}><span class="tiny">Cursos</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="cv-o-win" ${opts.includeWins ? 'checked' : ''}><span class="tiny">Conquistas</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="cv-o-pcd" ${opts.includeAccessibility ? 'checked' : ''}><span class="tiny">Badges PCD</span></label>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" id="cv-o-pic" ${opts.includePhoto ? 'checked' : ''}><span class="tiny">Foto</span></label>
        </div>
        <div class="cv-preview-wrap" id="cv-preview"></div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" id="cv-copy">${icon('copy', 13)} Copiar texto</button>
     <button type="button" class="btn btn-ghost" id="cv-dl">${icon('download', 13)} Baixar HTML</button>
     <button type="button" class="btn btn-primary" id="cv-print">${icon('printer', 13)} Salvar PDF</button>`,
    { noAutoFocus: true }
  );

  paint();
  document.querySelectorAll('[data-cv-tpl]').forEach((b) => {
    b.onclick = () => {
      template = b.dataset.cvTpl;
      setCareerCvOpt({ template });
      document.querySelectorAll('[data-cv-tpl]').forEach((x) => x.classList.toggle('active', x.dataset.cvTpl === template));
      paint();
    };
  });
  [['cv-o-prj', 'includeProjects'], ['cv-o-crs', 'includeCourses'], ['cv-o-win', 'includeWins'], ['cv-o-pcd', 'includeAccessibility'], ['cv-o-pic', 'includePhoto']].forEach(([id, k]) => {
    byId(id).onchange = (e) => { opts[k] = e.target.checked; setCareerCvOpt({ [k]: opts[k] }); paint(); };
  });
  byId('cv-copy').onclick = () => safeCopy(renderResumeText(readCv()), 'Currículo copiado em texto!');
  byId('cv-dl').onclick = () => downloadResumeHtml(readCv(), template);
  byId('cv-print').onclick = () => printResumePdf(readCv(), template);
}

/* ==================== PÁGINA ==================== */
function renderCarreira() {
  const today = todayISO();
  const c = view();
  const sub = ['dia', 'perfil', 'cv'].includes(state.ui.careerSubTab) ? state.ui.careerSubTab : 'dia';
  return `
    <section class="panel car">
      ${renderVidaHeader('carreira', { pencil: false, discreetBack: true, backSub: state.ui.vidaReturnTo === 'vida' ? '' : 'eu' })}
      ${renderLinkedInHero(c)}
      <div class="seg-control car-subtabs mb-3" role="tablist" aria-label="Seções de Carreira">
        <button type="button" role="tab" aria-selected="${sub === 'dia'}" class="seg-option ${sub === 'dia' ? 'active' : ''}" data-action="carreira-subtab" data-tab="dia">Dia & Vagas</button>
        <button type="button" role="tab" aria-selected="${sub === 'perfil'}" class="seg-option ${sub === 'perfil' ? 'active' : ''}" data-action="carreira-subtab" data-tab="perfil">Perfil</button>
        <button type="button" role="tab" aria-selected="${sub === 'cv'}" class="seg-option ${sub === 'cv' ? 'active' : ''}" data-action="carreira-subtab" data-tab="cv">Currículo</button>
      </div>
      ${sub === 'dia' ? `
        ${renderCareerDashboards(c, today)}
        ${renderToday(c, today)}
        ${renderTasks(c, today)}
        ${renderJobs(c, today)}
        ${renderWins(c)}
        ${renderClosing(c)}
        ${c.counters.length < 4 ? '<button type="button" class="btn btn-ghost car-wide mt-2" data-action="carreira-contador">+ Contador do dia</button>' : ''}
      ` : sub === 'perfil' ? `
        ${renderLinkedInSections(c)}
      ` : renderResumeTab()}
    </section>`;
}

const feedback = (on) => { haptic(on ? 'success' : 'light'); playSfx(on ? 'check' : 'uncheck'); };

export const carreiraModule = {
  id: 'carreira',
  label: 'Carreira',
  ico: 'briefcase',
  render: renderCarreira,
  status: () => careerStatus(view(), todayISO()),
  today: (iso) => careerToday(view(), iso),
  toggle: (key, iso) => {
    const c = data();
    const [kind, id] = key.split(':');
    if (kind === 'foco') { const f = focusToday(c, iso).find((x) => x.id === id); if (f) f.done = !f.done; }
    if (kind === 'vaga') { const j = c.jobs.find((x) => x.id === id); if (j) j.nextDone = !j.nextDone; }
    if (kind === 'prazo') { const t = c.tasks.find((x) => x.id === id); if (t) setTaskDone(t, !t.done, iso); }
  },
  agenda: (today, days) => careerAgenda(view(), today, days),
  actions: {
    'carreira-perfil': (_, render) => openCareerProfileModal(render),
    'carreira-import-li': (_, render) => openLinkedInImportModal(render),
    'carreira-cv': () => openResumeModal(),
    'carreira-subtab': (el, render) => {
      state.ui.careerSubTab = el.dataset.tab || 'dia';
      playSfx('click');
      saveState({ notify: false });
      render();
    },
    'carreira-cv-tpl': (el, render) => {
      setCareerCvOpt({ template: el.dataset.tpl || 'modern' });
      playSfx('click');
      render();
    },
    'carreira-cv-opt': (el, render) => {
      const k = el.dataset.opt;
      if (!k) return;
      setCareerCvOpt({ [k]: Boolean(el.checked) });
      render();
    },
    'carreira-cv-copy': () => safeCopy(renderResumeText(buildResumeData(state, careerCvOpts())), 'Currículo copiado em texto!'),
    'carreira-cv-dl': () => {
      const opts = careerCvOpts();
      downloadResumeHtml(buildResumeData(state, opts), opts.template);
    },
    'carreira-cv-pdf': () => {
      const opts = careerCvOpts();
      printResumePdf(buildResumeData(state, opts), opts.template);
    },
    'carreira-exp': (el, render) => openExpModal(ensureProfileLive().experiences.find((x) => x.id === el.dataset.id), render),
    'carreira-edu': (el, render) => openEduModal(ensureProfileLive().education.find((x) => x.id === el.dataset.id), render),
    'carreira-cert': (el, render) => openCertModal(ensureProfileLive().certifications.find((x) => x.id === el.dataset.id), render),
    'carreira-lang': (el, render) => openLangModal(ensureProfileLive().languages.find((x) => x.id === el.dataset.id), render),
    'carreira-pull-courses': (_, render) => {
      const prof = ensureProfileLive();
      const have = new Set(prof.education.map((e) => e.degree.toLowerCase()));
      let added = 0;
      (state.courses || []).forEach((crs) => {
        if (!crs.name || have.has(crs.name.toLowerCase())) return;
        have.add(crs.name.toLowerCase());
        prof.education.push({ id: uid('edu'), degree: crs.name, school: 'Curso / Estudos', period: '' });
        added++;
      });
      if (!added) return toast('Seus cursos já estão na formação.', '');
      playSfx('pop');
      saveState();
      render();
      toast(`${added} ${added === 1 ? 'curso importado' : 'cursos importados'}.`, 'emerald');
    },
    'carreira-skill-add': (_, render) => {
      const s = val('car-skill-inp');
      if (!s) return byId('car-skill-inp')?.focus();
      const prof = ensureProfileLive();
      if (!prof.skills.some((x) => x.toLowerCase() === s.toLowerCase())) {
        prof.skills.push(s);
        playSfx('pop');
        saveState();
      }
      render();
    },
    'carreira-skill-del': (el, render) => {
      const prof = ensureProfileLive();
      prof.skills = prof.skills.filter((s) => s !== el.dataset.skill);
      playSfx('uncheck');
      saveState();
      render();
    },
    'carreira-foco-add': (_, render) => {
      const text = val('car-f');
      if (!text) return byId('car-f')?.focus();
      byId('car-f').value = '';
      addFocus({ text }, render);
      byId('car-f')?.focus();
    },
    'carreira-foco': (el, render) => { const f = data().focus.items.find((x) => x.id === el.dataset.id); if (f) { f.label = f.text; openFocus(f, render); } },
    'carreira-foco-marcar': (el, render) => {
      const f = data().focus.items.find((x) => x.id === el.dataset.id);
      if (!f) return;
      f.done = !f.done;
      feedback(f.done);
      saveState();
      render();
    },
    'carreira-foco-trazer': (_, render) => {
      const c = data();
      const today = todayISO();
      const cur = focusToday(c, today);
      const left = focusLeft(c, today);
      const room = MAX_FOCUS - cur.length;
      c.focus = focusWith(c, today, [...cur, ...left.slice(0, room)], left.slice(room));
      playSfx('pop');
      saveState();
      render();
    },
    'carreira-contador': (el, render) => openCounter(find('counters', el), render),
    'carreira-contar': (el, render) => {
      const k = find('counters', el);
      if (!k) return;
      const today = todayISO();
      k.counts = { ...k.counts, [today]: (Number(k.counts?.[today]) || 0) + 1 };
      haptic('light');
      playSfx('pop');
      saveState();
      render();
    },
    'carreira-entrega': (el, render) => openTask(find('tasks', el), render),
    'carreira-entrega-marcar': (el, render) => {
      const t = find('tasks', el);
      if (!t) return;
      const today = todayISO();
      const on = !t.done;
      setTaskDone(t, on, today);
      feedback(on);
      saveState();
      render();
      if (on) toastUndo(`"${t.title}" entregue`, () => { setTaskDone(t, false, today); saveState(); render(); });
    },
    'carreira-entrega-foco': (el, render) => { const t = find('tasks', el); if (t) addFocus({ text: t.title, taskId: t.id }, render); },
    'carreira-entrega-guardar': (el, render) => {
      const t = find('tasks', el);
      if (!t) return;
      data().wins.unshift({ id: uid('cw'), title: t.title, date: t.doneOn || todayISO(), detail: '', taskId: t.id });
      haptic('success');
      playSfx('pop');
      saveState();
      render();
    },
    'carreira-vaga': (el, render) => openJob(find('jobs', el), render),
    'carreira-vaga-etapa': (el, render) => {
      const j = find('jobs', el);
      if (!j) return;
      openSelectSheet({
        title: jobName(j), selected: j.stage, items: STAGES.map((s) => ({ value: s, label: s })),
        onSelect: (stage) => {
          if (stage === j.stage) return;
          // Entrevista pede data e hora: abre o formulário já na etapa certa.
          if (stage === 'Entrevista') return openJob(j, render, stage);
          const before = { stage: j.stage, nextDone: j.nextDone, nextText: j.nextText };
          Object.assign(j, moveStage(j, stage, todayISO()));
          haptic('light');
          playSfx('pop');
          saveState();
          render();
          toastUndo(`${jobName(j)}: ${stage}`, () => { Object.assign(j, before); saveState(); render(); });
        }
      });
    },
    'carreira-vaga-feito': (el, render) => {
      const j = find('jobs', el);
      if (!j) return;
      const { text } = jobNext(j) || {};
      j.nextDone = true;
      feedback(true);
      saveState();
      render();
      toastUndo(`${text || 'Ação'} feita: ${jobName(j)}`, () => { j.nextDone = false; saveState(); render(); });
    },
    'carreira-conquista': (el, render) => openWin(find('wins', el), render),
    'carreira-copiar': () => safeCopy(winsText(view().wins), 'Conquistas copiadas'),
    'carreira-semana': (_, render) => {
      const values = Object.fromEntries(CLOSING.map(([k]) => [k, val(`car-w-${k}`)]));
      if (!Object.values(values).some(Boolean)) return toast('Escreva pelo menos um campo.', 'amber');
      data().weeks[thisWeek()] = { ...values, savedOn: todayISO() };
      haptic('success');
      playSfx('check');
      saveState();
      render();
      toast('Semana salva.', 'emerald');
    }
  }
};

/** Enter no campo de foco adiciona (mesmo efeito do botão ao lado). */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target?.id === 'car-f') { e.preventDefault(); byId('car-f-add')?.click(); }
});
