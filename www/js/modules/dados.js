/**
 * Dados & Hábitos: score diário de consistência, sequência, medidores de Humor e
 * Como vai a vida (movidos de Eu), Revisão semanal, tracker semanal e estatísticas.
 */
import { state, saveState } from '../state.js';
import {
  esc,
  todayISO,
  isoDaysAgo,
  fmtShortDate,
  fmtMinutesHours,
  toast,
  uid
} from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { dayItems, scoreOf, waterProgress } from '../services/dayPlan.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { modData, modView } from '../services/registry.js';
import { addDays } from '../services/lifeModel.js';
import { wellnessDay } from '../services/wellness.js';
import { HORIZONS, LIFE_AREAS, deltaLabel, lifeCheck } from '../services/models/eu.js';
import { byId, field, input, suggest, val } from './formKit.js';
import { renderScale } from './bemestar.js';
import { renderWeeklyReviewCard, weekKeyFor } from './revisao.js';
import { renderVidaHeader } from './vidaShell.js';

const EU_DEFAULTS = { checks: {}, photos: [], letters: [], pauses: [], profile: {} };
const MOODS = ['Péssimo', 'Baixo', 'Neutro', 'Bom', 'Ótimo'];

const euView = () => modView('eu', EU_DEFAULTS);
const euData = () => modData('eu', EU_DEFAULTS);
const thisWeek = () => weekKeyFor(todayISO());
let adjustingLife = false;

function vidaList(key) {
  if (!Array.isArray(state.vida[key])) state.vida[key] = [];
  return state.vida[key];
}

/* -------------------- HELPER: SCORE DE CONSISTÊNCIA DIÁRIO -------------------- */
export function calcDayScore(dateIso) {
  const h = state.tracker.history?.[dateIso];
  if (dateIso === todayISO()) return scoreOf(dayItems(dateIso));
  if (!h) return 0;
  if (Number.isFinite(h.dayScore)) return h.dayScore;
  // Dias de antes da v7: pontos por área.
  let pts = 0;
  if ((h.water || 0) >= 6) pts += 20;
  else if ((h.water || 0) >= 3) pts += 10;
  if ((h.routines || 0) >= 2) pts += 25;
  else if ((h.routines || 0) >= 1) pts += 12;
  const totalMeds = h.medsTotal || state.healthGroups.reduce((s, g) => s + g.items.length, 0);
  if (totalMeds > 0 && (h.meds || 0) >= totalMeds) pts += 15;
  else if ((h.meds || 0) > 0) pts += 8;
  if ((h.meals || 0) >= 3) pts += 15;
  else if ((h.meals || 0) > 0) pts += 7;
  if (h.workout) pts += 15;
  if (h.study) pts += 10;
  return Math.min(100, pts);
}

export function calcCurrentStreak() {
  let streak = 0;
  let offset = calcDayScore(todayISO()) >= 25 ? 0 : 1;
  while (offset < 90 && calcDayScore(isoDaysAgo(offset)) >= 25) {
    streak++;
    offset++;
  }
  return streak;
}

/* -------------------- MEDIDOR DE HUMOR (14 DIAS) -------------------- */
function renderMoodMeter() {
  const today = todayISO();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((iso) => ({ iso, mood: wellnessDay(state, iso).mood }));
  const noted = days.filter((d) => d.mood);
  const letter = (iso) => 'DSTQQSS'[new Date(`${iso}T12:00:00`).getDay()];
  const aria = noted.map((d) => `${fmtShortDate(d.iso)}: ${MOODS[d.mood - 1]}`).join(', ') || 'sem registro';
  const now = days.at(-1).mood;
  return `
    <section class="card col mb-3" id="eu-mood">
      <div class="between"><span class="small bold">Humor</span><span class="tiny muted">${now ? `Hoje: ${MOODS[now - 1].toLowerCase()}` : 'Como está hoje?'}</span></div>
      ${renderScale('mood', now, 'Humor')}
      ${noted.length ? `<div class="eu-mood" role="img" aria-label="${esc(aria)}">${days.map((d) => `<span><i class="${d.mood ? '' : 'off'}" style="height:${d.mood ? d.mood * 9 : 3}px"></i><b>${letter(d.iso)}</b></span>`).join('')}</div>` : ''}
    </section>`;
}

/* -------------------- MEDIDOR SEMANAL: COMO VAI A VIDA -------------------- */
function renderLifeMeter() {
  const c = lifeCheck(euView().checks, thisWeek());
  const scale = (a) => [1, 2, 3, 4, 5].map((n) => `<button type="button" class="eu-seg ${n <= a.value ? 'on' : ''}" data-action="eu-nota" data-id="${a.id}" data-v="${n}" aria-pressed="${n === a.value}" aria-label="${a.label}: ${n}"><i></i></button>`).join('');
  if (adjustingLife) {
    return `
      <section class="card col mb-3" id="eu-life">
        <div class="between"><span class="small bold">Como vai a vida</span><button type="button" class="btn btn-sm btn-primary" data-action="eu-nota-ajustar">Pronto</button></div>
        <div>
          ${c.areas.map((a) => `
            <div class="eu-rate" role="group" aria-label="${a.label}, de 1 a 5"><span class="small">${a.label}</span>${scale(a)}</div>`).join('')}
        </div>
      </section>`;
  }
  if (!c.complete) {
    const a = c.areas.find((x) => !x.value);
    return `
      <section class="card col mb-3" id="eu-life">
        <div class="between"><span class="tiny muted">Como vai a vida esta semana</span><button type="button" class="btn btn-sm btn-ghost" data-action="eu-nota-ajustar">Ver todas</button></div>
        <div class="between"><strong class="eu-now">${a.label}</strong><span class="tiny mono muted">${c.filled + 1} de ${c.areas.length}</span></div>
        <div class="eu-five" role="group" aria-label="${a.label}, de 1 a 5">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-action="eu-nota" data-id="${a.id}" data-v="${n}" aria-label="${a.label}: ${n} de 5">${n}</button>`).join('')}
        </div>
        <div class="between tiny muted"><span>difícil</span><span>ótimo</span></div>
      </section>`;
  }
  const areas = `
      <div class="eu-areas">
        ${c.areas.map((a) => `
          <button type="button" class="eu-area ${c.focus === a.id ? 'on' : ''}" data-action="eu-area" data-id="${a.id}" aria-label="${a.label}: ${a.value} de 5${a.prev ? `, antes ${a.prev}` : ''}. Dar um passo">
            <span class="eu-area-top"><span class="small trunc-1">${a.label}</span><span class="tiny mono muted">${a.value}${a.delta ? ` (${deltaLabel(a.delta)})` : ''}</span></span>
            <span class="eu-bar"><i style="width:${a.value * 20}%"></i>${a.prev ? `<b style="left:${a.prev * 20}%"></b>` : ''}</span>
          </button>`).join('')}
      </div>
      ${c.prevWeek ? `<div class="tiny muted">O risco marca a semana de ${fmtShortDate(c.prevWeek)}.</div>` : ''}`;
  if (c.focus) {
    return `
      <details class="vida-details mb-3" id="eu-d-vida">
        <summary><span class="label mb-0">Como vai a vida</span><span class="tiny muted eu-sum">Foco: ${esc(c.areas.find((a) => a.id === c.focus)?.label || '')}</span></summary>
        <div class="col mt-2 mb-3">${areas}<button type="button" class="btn btn-ghost" data-action="eu-nota-ajustar">Ajustar notas</button></div>
      </details>`;
  }
  return `
    <section class="card col mb-3" id="eu-life">
      <div class="between"><span class="small bold">Como vai a vida</span><button type="button" class="btn btn-sm btn-ghost" data-action="eu-nota-ajustar">Ajustar</button></div>
      <div class="small muted">Qual área merece um passo esta semana?</div>
      ${areas}
    </section>`;
}

function openAreaStep(area, render) {
  openModal(`Um passo: ${area.label}`, field('O que dá para fazer', input('eu-step', '', 'maxlength="90" placeholder="Escolha ou escreva"') + suggest('eu-step', area.ideas), true), `
    <button type="button" class="btn btn-ghost" id="eu-step-goal">Virar meta</button>
    <button type="button" class="btn btn-primary" id="eu-step-task">Fazer hoje</button>`, { noAutoFocus: true });
  const finish = (kind) => () => {
    const text = val('eu-step');
    if (!text) return toast('Escreva um passo pequeno.', 'amber');
    closeModal();
    saveStep(area, kind, text, render);
  };
  byId('eu-step-goal').onclick = finish('goal');
  byId('eu-step-task').onclick = finish('task');
}

function saveStep(area, kind, text, render) {
  const today = todayISO();
  if (kind === 'task') {
    const tag = { trabalho: 'Trabalho', casa: 'Casa', saude: 'Saúde' }[area.id] || 'Pessoal';
    state.standaloneTasks = state.standaloneTasks || [];
    state.standaloneTasks.unshift({ id: uid('st'), done: false, completedDate: '', title: text, tag, recurrence: 'today', days: [], onlyDate: today });
  } else {
    vidaList('goals').unshift({ id: uid('vg'), done: false, title: text, area: area.goal, deadline: '', target: 0, unit: '', current: 0, step: 1, horizon: HORIZONS[0].id, steps: [], photo: '' });
  }
  const checks = euData().checks;
  checks[thisWeek()] = { scores: {}, ...checks[thisWeek()], focus: area.id };
  haptic('success');
  playSfx('pop');
  saveState();
  render();
  toast(kind === 'task' ? 'Está na sua lista de hoje.' : 'Está em Metas, neste mês.', 'emerald');
}

/* -------------------- RENDER: TRACKER SEMANAL APRIMORADO -------------------- */
export function getWeekdayShort(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()] || '';
}

export function renderTrackerRow(label, last7, getCell) {
  const cells = last7.map((date) => {
    const history = state.tracker.history[date] || {};
    const { cls, symbol, field: fld, aria } = getCell(history);
    return `
      <td>
        <button
          type="button"
          class="t-dot ${cls}"
          data-action="tracker-toggle"
          data-date="${date}"
          data-field="${fld}"
          aria-label="${esc(label)} em ${fmtShortDate(date)}: ${esc(aria)}"
        >${symbol}</button>
      </td>
    `;
  }).join('');

  return `<tr><td>${label}</td>${cells}</tr>`;
}

export function renderWeeklyTracker() {
  const totalMeds = state.healthGroups.reduce((sum, g) => sum + g.items.length, 0);
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const scores = last7.map(calcDayScore);

  return `
      <div style="overflow-x:auto">
        <table class="tracker-table">
          <thead>
            <tr>
              <th>Hábito</th>
              ${last7.map((date, idx) => {
                const isToday = idx === 6;
                return `<th class="${isToday ? 'primary' : ''}"><div>${getWeekdayShort(date)}</div><div class="tiny dim">${fmtShortDate(date)}</div></th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${renderTrackerRow('Água', last7, (h) => {
              const ok = (h.water || 0) >= 6;
              const part = (h.water || 0) > 0 && !ok;
              return { field: 'water', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'meta batida' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Sono', last7, (h) => {
              const goal = Math.max(4, Number(state.tracker.sleepGoal) || 8);
              const hrs = Number(h.sleep) || 0;
              const ok = hrs >= Math.min(goal, 7);
              const part = hrs > 0 && !ok;
              return { field: 'sleep', cls: ok ? 'on' : (part ? 'part' : ''), symbol: hrs > 0 ? `${Math.round(hrs)}h` : '', aria: hrs > 0 ? `${hrs}h` : 'vazio' };
            })}
            ${renderTrackerRow('Rotinas', last7, (h) => {
              const ok = (h.routines || 0) >= 2;
              const part = (h.routines || 0) > 0 && !ok;
              return { field: 'routines', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'concluídas' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Saúde', last7, (h) => {
              const ok = totalMeds > 0 && (h.meds || 0) >= totalMeds;
              const part = (h.meds || 0) > 0 && !ok;
              return { field: 'meds', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'feito' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Dieta', last7, (h) => {
              const ok = (h.meals || 0) >= 4;
              const part = (h.meals || 0) > 0 && !ok;
              return { field: 'meals', cls: ok ? 'on' : (part ? 'part' : ''), symbol: ok ? '✓' : (part ? '•' : ''), aria: ok ? 'completa' : (part ? 'parcial' : 'vazio') };
            })}
            ${renderTrackerRow('Treino', last7, (h) => ({
              field: 'workout',
              cls: h.workout ? 'on' : '',
              symbol: h.workout ? '✓' : '',
              aria: h.workout ? 'feito' : 'não feito'
            }))}
            ${renderTrackerRow('Estudos', last7, (h) => ({
              field: 'study',
              cls: h.study ? 'on' : '',
              symbol: h.study ? '✓' : '',
              aria: h.study ? 'feito' : 'não feito'
            }))}
            <tr>
              <td class="primary bold">Dia</td>
              ${scores.map((sc) => `
                <td>
                  <div class="tracker-score-pill ${sc >= 70 ? 'hi' : (sc >= 35 ? 'mid' : '')}">${sc}%</div>
                </td>
              `).join('')}
            </tr>
          </tbody>
        </table>
      </div>
  `;
}

/* -------------------- RENDER: HISTÓRICO -------------------- */
let openDay = '';
let weeksBack = 0;

/** O dia em palavras: só o que foi registrado. */
export function daySummary(h = {}) {
  const liters = (Number(h.water) || 0) * 0.5;
  return [
    liters ? `água ${String(liters).replace('.', ',')} L` : '',
    Number(h.sleep) ? `sono ${String(h.sleep).replace('.', ',')} h` : '',
    h.workout ? 'treino' : '',
    h.study ? 'estudo' : '',
    Number(h.meals) ? `${h.meals} ${Number(h.meals) === 1 ? 'refeição' : 'refeições'}` : '',
    Number(h.routines) ? `${h.routines} ${Number(h.routines) === 1 ? 'rotina' : 'rotinas'}` : ''
  ].filter(Boolean).join(', ');
}

const mean = (list) => Math.round(list.reduce((n, x) => n + x, 0) / (list.length || 1));

export function renderHistory() {
  const oldest = Object.keys(state.tracker.history || {}).sort()[0] || todayISO();
  const week = (n) => Array.from({ length: 7 }, (_, i) => isoDaysAgo(n * 7 + 6 - i)).map((date) => ({ date, day: getWeekdayShort(date), score: calcDayScore(date) }));
  const days = week(weeksBack);
  const avg = mean(days.map((d) => d.score));
  const older = days[0].date > oldest;
  const before = older ? mean(week(weeksBack + 1).map((d) => d.score)) : 0;
  const streak = calcCurrentStreak();
  const sel = days.find((d) => d.date === openDay) || days[6];
  const text = daySummary(state.tracker.history?.[sel.date]);
  const nav = (dir, label, on) => `<button type="button" class="btn btn-icon" data-action="dados-semana" data-dir="${dir}" aria-label="${label}" ${on ? '' : 'disabled'}>${icon(dir > 0 ? 'chevronLeft' : 'chevronRight', 16)}</button>`;
  return `
    <div class="between dd-top">
      <span><strong class="dd-big mono">${avg}%</strong> <span class="small muted">${weeksBack ? `de ${fmtShortDate(days[0].date)} a ${fmtShortDate(days[6].date)}` : 'nos últimos 7 dias'}</span>${before ? `<span class="tiny muted dd-prev">Semana anterior: ${before}%</span>` : ''}</span>
      <span class="row" style="gap:4px">${nav(1, 'Semana anterior', older)}${nav(-1, 'Semana seguinte', weeksBack > 0)}</span>
    </div>
    <div class="dd-bars" role="group" aria-label="Como foi cada dia">
      ${days.map((d) => `
        <button type="button" data-action="dados-dia" data-date="${d.date}" class="${d === sel ? 'on' : ''}" aria-pressed="${d === sel}" aria-label="${d.day}, ${fmtShortDate(d.date)}: ${d.score}%">
          <span><i style="height:${Math.max(3, d.score)}%"></i></span><b>${d.date === todayISO() ? 'Hoje' : d.day}</b>
        </button>`).join('')}
    </div>
    <div class="dd-day" aria-live="polite">
      <strong class="small">${sel.date === todayISO() ? 'Hoje' : `${sel.day}, ${fmtShortDate(sel.date)}`} · ${sel.score}%</strong>
      <span class="tiny muted">${text || 'Nada anotado'}</span>
    </div>
    ${streak > 1 && !weeksBack ? `<div class="tiny muted mt-2">${streak} dias seguidos de cuidado</div>` : ''}`;
}

/** O que não é do dia a dia: cursos, projetos e humor dos Cadernos, só quando existem. */
function renderMore() {
  const rows = [];
  const bar = (label, value, pct) => `
    <div class="col" style="gap:5px"><div class="between"><span class="small">${label}</span><span class="tiny mono muted">${value}</span></div><div class="prog"><i style="width:${pct}%"></i></div></div>`;
  const subjects = (state.courses || []).flatMap((c) => c.subjects || []);
  const total = subjects.reduce((n, x) => n + (Number(x.totalLessons) || 0), 0);
  const done = subjects.reduce((n, x) => n + Math.min(Number(x.totalLessons) || 0, Number(x.completedLessons) || 0), 0);
  if (total) rows.push(bar('Aulas', `${done} de ${total}`, Math.round((done / total) * 100)));
  const tasks = (state.projects || []).filter((p) => p.status === 'Ativo').flatMap((p) => (p.milestones || []).flatMap((m) => m.tasks || []));
  const ready = tasks.filter((t) => t.done).length;
  if (tasks.length) rows.push(bar('Etapas de projetos', `${ready} de ${tasks.length}`, Math.round((ready / tasks.length) * 100)));
  const hobby = (state.hobbies || []).reduce((n, h) => n + (Number(h.totalMinutes) || 0), 0);
  if (hobby) rows.push(`<div class="between"><span class="small">Tempo de hobbies</span><span class="tiny mono muted">${fmtMinutesHours(hobby)}</span></div>`);
  const from = isoDaysAgo(29);
  const moods = {};
  (state.diary || []).filter((e) => e.date >= from && e.mood).forEach((e) => { moods[e.mood] = (moods[e.mood] || 0) + 1; });
  const list = Object.entries(moods).sort((x, y) => y[1] - x[1]);
  if (list.length) rows.push(`<div class="between" style="gap:12px;align-items:flex-start"><span class="small">Humor nos Cadernos</span><span class="tiny muted" style="text-align:right">${list.map(([m, n]) => `${esc(m)} ${n}`).join(' · ')}</span></div>`);
  if (!rows.length) return '';
  return `<details class="vida-details" id="dados-mais"><summary><span class="label mb-0">Estudos e projetos</span></summary><div class="col mt-2 mb-3" style="gap:14px">${rows.join('')}</div></details>`;
}

export function renderDadosSection() {
  return `
    <section class="panel">
      ${renderVidaHeader('dados', { pencil: false })}
      ${renderHistory()}
    </section>
    <section class="panel eu">
      ${renderMoodMeter()}
      ${renderLifeMeter()}
    </section>
    ${renderWeeklyReviewCard()}
    <section class="panel">
      <details class="vida-details" id="dados-tabela">
        <summary><span class="label mb-0">Semana por hábito</span><span class="tiny muted">toque para corrigir</span></summary>
        <div class="mt-2 mb-3">${renderWeeklyTracker()}</div>
      </details>
      ${renderMore()}
    </section>`;
}

export const DADOS_ACTIONS = {
  'dados-dia': (el, render) => { openDay = el.dataset.date; playSfx('click'); render(); },
  'dados-semana': (el, render) => { weeksBack = Math.max(0, weeksBack + Number(el.dataset.dir)); openDay = ''; playSfx('click'); render(); },
  'eu-nota': (el, render) => {
    const checks = euData().checks;
    const week = thisWeek();
    const before = lifeCheck(checks, week).complete;
    const cur = checks[week] = { focus: '', ...checks[week], scores: { ...checks[week]?.scores } };
    cur.scores[el.dataset.id] = Number(el.dataset.v);
    const now = lifeCheck(checks, week).complete;
    haptic('light');
    playSfx(now && !before ? 'complete' : 'click');
    saveState();
    render();
  },
  'eu-nota-ajustar': (_, render) => { adjustingLife = !adjustingLife; render(); },
  'eu-area': (el, render) => { const a = LIFE_AREAS.find((x) => x.id === el.dataset.id); if (a) openAreaStep(a, render); }
};

export function renderBodyStreakWidget(kind = 'workout') {
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const checkDay = (dateIso) => {
    const h = state.tracker.history?.[dateIso] || {};
    if (kind === 'workout') return !!h.workout || (dateIso === todayISO() && state.tracker.workoutDoneDate === dateIso);
    if (kind === 'diet') {
      if (dateIso === todayISO()) {
        const meals = state.diet?.meals || [];
        const done = meals.filter((m) => m.done).length;
        return done >= Math.min(3, meals.length || 3);
      }
      return (h.meals || 0) >= 3;
    }
    if (kind === 'mind') return !!h.mind || (h.routines || 0) >= 1;
    // Corpo: dia com a meta de água batida (o hábito diário que a tela registra).
    if (kind === 'body') {
      const w = waterProgress(state.tracker);
      if (dateIso === todayISO()) return w.done;
      const ml = h.waterMl != null ? Number(h.waterMl) || 0 : (Number(h.water) || 0) * 500;
      return ml > 0 && ml >= w.goalMl;
    }
    return calcDayScore(dateIso) >= 25;
  };

  let streak = 0;
  let offset = checkDay(todayISO()) ? 0 : 1;
  while (offset < 90 && checkDay(isoDaysAgo(offset))) {
    streak++;
    offset++;
  }

  return `
    <div class="body-streak-card" aria-label="Sequência dos últimos 7 dias">
      <div class="row" style="gap:6px;flex-shrink:0">
        <span class="tiny mono muted">Sequência</span>
        <strong class="tiny mono ${streak > 0 ? 'primary' : 'dim'}">${streak}d</strong>
      </div>
      <div class="body-streak-days">
        ${last7.map((d, idx) => {
          const on = checkDay(d);
          const isToday = idx === 6;
          return `
            <div class="body-streak-day" title="${fmtShortDate(d)}">
              <span class="body-streak-dot ${on ? 'on' : ''} ${isToday ? 'today' : ''}">${getWeekdayShort(d).slice(0, 1)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}
