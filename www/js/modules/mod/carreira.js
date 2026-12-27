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
import { openSelectSheet } from '../../ui.js';
import { byId, field, input, num, openForm, select, val } from '../formKit.js';
import { weekKeyFor } from '../revisao.js';
import { renderVidaHeader } from '../vidaShell.js';

const DEFAULTS = { focus: { date: '', items: [] }, counters: [], tasks: [], jobs: [], wins: [], weeks: {} };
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

/* ==================== PÁGINA ==================== */
function renderCarreira() {
  const today = todayISO();
  const c = view();
  const projects = (state.projects || []).filter((p) => p.status === 'Ativo');
  return `
    <section class="panel car">
      ${renderVidaHeader('carreira', { pencil: false })}
      ${renderToday(c, today)}
      ${renderTasks(c, today)}
      ${renderJobs(c, today)}
      ${renderWins(c)}
      ${renderClosing(c)}
      <button type="button" class="diet-pick-row mt-3" data-action="switch-tab" data-tab="06">
        <span class="hub-tile-ico" aria-hidden="true">${icon('folder', 15)}</span>
        <span class="flex-1"><span class="small bold" style="display:block">Projetos</span><span class="tiny muted trunc-1" style="display:block">${projects.length ? esc(projects.map((p) => p.name).join(', ')) : 'Nenhum ativo'}</span></span>${icon('chevronRight', 14)}
      </button>
      ${c.counters.length < 4 ? '<button type="button" class="btn btn-ghost car-wide mt-2" data-action="carreira-contador">+ Contador do dia</button>' : ''}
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
