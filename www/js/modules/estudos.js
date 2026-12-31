import { state, saveState } from '../state.js';
import {
  DAYS_PT,
  uid,
  esc,
  safeHref,
  safeImageUrl,
  todayISO,
  isoDaysAgo,
  fmtTimer,
  fmtMinutesHours,
  fmtShortDate,
  plural,
  toast,
  toastUndo,
  dispatchAction,
  compressImageFileToDataUrl
} from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { PROJECT_COVER_BG } from './projetos.js';
import { safeBeep } from '../services/timer.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { startCustomSession } from '../services/session.js';
import { STUDY_MODES, getTodayScheduledStudy, buildStudySteps } from '../services/sessionBuilders.js';
import { renderSwipeRow } from '../services/swipe.js';
import { modData, modView } from '../services/registry.js';
import { countdownLabel, daysBetween } from '../services/lifeModel.js';
import { wellnessDay } from '../services/wellness.js';
import {
  DAILY_LIMIT, dueQueue, examTitle, gradeCard, nearExams, newCard, openExams, parseCards, planReviews,
  reviewedToday, reviewsOn, splitTopics, spreadDates, suggestStudy
} from '../services/models/flashcards.js';
import { addBtn, byId, field, input, openForm, select, val } from './formKit.js';

/* -------------------- CAPAS PRÓPRIAS DE ESTUDOS (CADERNOS DE ESTUDO) -------------------- */
const STUDY_COVER_STYLES = [
  { id: 'fichario', label: 'Fichário' },
  { id: 'apostila', label: 'Apostila' },
  { id: 'livro',    label: 'Livro' },
  { id: 'caderno',  label: 'Caderno' }
];

const LEGACY_STUDY_STYLE_MAP = {
  folder: 'fichario',
  dvd: 'livro',
  floppy: 'apostila',
  photo: 'caderno'
};

function getStudyCoverPreset(course, idx = 0) {
  if (course?.coverBg) {
    const f = PROJECT_COVER_BG.find((c) => c.id === course.coverBg);
    if (f) return f;
  }
  return PROJECT_COVER_BG[(idx + 2) % PROJECT_COVER_BG.length];
}

function getStudyCoverStyle(course, idx = 0) {
  const raw = course?.coverStyle || '';
  if (STUDY_COVER_STYLES.some((s) => s.id === raw)) return raw;
  if (LEGACY_STUDY_STYLE_MAP[raw]) return LEGACY_STUDY_STYLE_MAP[raw];
  return STUDY_COVER_STYLES[idx % STUDY_COVER_STYLES.length].id;
}

function renderStudyVisualCover(course, stats, idx = 0) {
  const style = getStudyCoverStyle(course, idx);
  const preset = getStudyCoverPreset(course, idx);
  const imgUrl = safeImageUrl(course?.coverImage || '');
  const lightCls = !imgUrl && preset.light ? 'is-light' : '';
  const pct = stats ? stats.pct : 0;

  return `
    <div class="prj-cover std-cover std-style-${style} ${lightCls} ${imgUrl ? 'has-photo' : ''}" style="background:${preset.bg};--prj-accent:${preset.accent}">
      ${imgUrl ? `<img src="${esc(imgUrl)}" alt="" class="prj-cover-img"><span class="prj-cover-scrim" aria-hidden="true"></span>` : ''}
      ${style === 'fichario' ? `<span class="std-binder-rings" aria-hidden="true"><i></i><i></i><i></i></span><span class="std-binder-tab" aria-hidden="true"></span>` : ''}
      ${style === 'apostila' ? `<span class="std-spiral-coils" aria-hidden="true">${'<i></i>'.repeat(7)}</span>` : ''}
      ${style === 'livro' ? `<span class="std-book-spine" aria-hidden="true"></span><span class="std-book-ribbon" aria-hidden="true"></span>` : ''}
      ${style === 'caderno' ? `<span class="std-stitch-spine" aria-hidden="true"></span><span class="std-rule-band" aria-hidden="true"></span>` : ''}

      <div class="prj-cover-body">
        <div class="prj-cover-top">
          <span class="prj-cover-pct">${pct}%</span>
        </div>
        <div class="prj-cover-bottom">
          <div class="prj-cover-title">${esc(course?.name || 'Seu curso')}</div>
          <div class="prj-cover-prog"><i style="width:${pct}%"></i></div>
        </div>
      </div>
    </div>
  `;
}

function studyCoverPicker(item, idx = 0) {
  const style = getStudyCoverStyle(item, idx);
  const preset = getStudyCoverPreset(item, idx);
  const imgUrl = safeImageUrl(item?.coverImage || '');
  return `
    <div class="cover-pick" id="cvp" data-style="${style}" data-bg="${preset.id}">
      <div class="cover-pick-prev" id="cvp-prev">${renderStudyVisualCover({ ...item, name: item?.name || 'Seu curso', coverStyle: style, coverBg: preset.id, coverImage: imgUrl }, { pct: 40 }, idx)}</div>
      <div class="col flex-1" style="gap:8px;min-width:0">
        <div class="cover-pick-row">${STUDY_COVER_STYLES.map((st) => `<button type="button" class="notes-tag-pill ${style === st.id ? 'active' : ''}" data-cvp-style="${st.id}">${st.label}</button>`).join('')}</div>
        <div class="nb-swatch-grid">${PROJECT_COVER_BG.map((c) => `<button type="button" class="nb-swatch-btn ${!imgUrl && preset.id === c.id ? 'active' : ''}" style="background:${c.bg}" data-cvp-bg="${c.id}" aria-label="Cor ${c.id}"></button>`).join('')}</div>
        <div class="row" style="gap:6px"><label class="btn btn-xs btn-cyan" style="cursor:pointer">${icon('image', 12)} Foto<input type="file" accept="image/*" class="hidden" id="cvp-file"></label><button type="button" class="btn btn-xs btn-ghost" id="cvp-nophoto" ${imgUrl ? '' : 'style="display:none"'}>Remover foto</button></div>
      </div>
      <input type="hidden" id="cvp-img" value="${esc(imgUrl)}">
    </div>`;
}

function bindStudyCoverPicker() {
  const box = document.getElementById('cvp');
  const img = document.getElementById('cvp-img');
  const clearBtn = document.getElementById('cvp-nophoto');
  const read = () => ({ coverStyle: box.dataset.style, coverBg: box.dataset.bg, coverImage: img.value });
  const paint = () => {
    document.getElementById('cvp-prev').innerHTML = renderStudyVisualCover({ name: document.getElementById('fcrs-n')?.value || 'Seu curso', ...read() }, { pct: 40 });
    box.querySelectorAll('[data-cvp-style]').forEach((b) => b.classList.toggle('active', b.dataset.cvpStyle === box.dataset.style));
    box.querySelectorAll('[data-cvp-bg]').forEach((b) => b.classList.toggle('active', !img.value && b.dataset.cvpBg === box.dataset.bg));
    if (clearBtn) clearBtn.style.display = img.value ? '' : 'none';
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
    compressImageFileToDataUrl(file, 640, 0.82, { aspect: '4:3', previewMode: 'cover', title: 'Ajustar capa do curso' })
      .then((url) => { img.value = url; paint(); })
      .catch((err) => { if (!err?.cancelled) toast('Não consegui abrir essa foto.', 'amber'); });
  };
  document.getElementById('fcrs-n')?.addEventListener('input', paint);
  return read;
}

/* -------------------- CÁLCULOS DE CURSOS & HOBBIES -------------------- */
function getCourseStats(course) {
  const subjects = course.subjects || [];
  let totalLessons = 0;
  let completedLessons = 0;
  let masteredSubjects = 0;

  subjects.forEach(sub => {
    const tot = Math.max(0, Number(sub.totalLessons) || 0);
    const done = Math.max(0, Math.min(tot || 9999, Number(sub.completedLessons) || 0));
    totalLessons += tot;
    completedLessons += done;
    if (tot > 0 && done >= tot) masteredSubjects++;
  });

  const pct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
  const completed = subjects.length > 0 && masteredSubjects === subjects.length;

  return {
    totalSubjects: subjects.length,
    masteredSubjects,
    totalLessons,
    completedLessons,
    pct,
    completed
  };
}

function getHobbyLevel(totalMinutes) {
  const hours = (Number(totalMinutes) || 0) / 60;
  if (hours >= 100) return { tier: 'Nv. 5 · Avançado', nextHours: 200, pct: 100 };
  if (hours >= 40) return { tier: 'Nv. 4 · Consistente', nextHours: 100, pct: Math.round(((hours - 40) / 60) * 100) };
  if (hours >= 15) return { tier: 'Nv. 3 · Praticante', nextHours: 40, pct: Math.round(((hours - 15) / 25) * 100) };
  if (hours >= 5) return { tier: 'Nv. 2 · Aprendiz', nextHours: 15, pct: Math.round(((hours - 5) / 10) * 100) };
  return { tier: 'Nv. 1 · Curioso', nextHours: 5, pct: Math.round((hours / 5) * 100) };
}

function getHobbyStats(hobby) {
  const dates = Array.from(new Set(hobby.practiceDates || [])).sort();
  const last7 = Array.from({ length: 7 }, (_, i) => isoDaysAgo(6 - i));
  const weekCount = last7.filter(d => dates.includes(d)).length;
  const today = todayISO();
  const doneToday = dates.includes(today);

  // Calcula sequência atual (dias seguidos contando hoje ou ontem)
  let streak = 0;
  let offset = doneToday ? 0 : 1;
  while (dates.includes(isoDaysAgo(offset))) {
    streak++;
    offset++;
  }

  return { dates, last7, weekCount, doneToday, streak, level: getHobbyLevel(hobby.totalMinutes) };
}

function markStudyToday() {
  const today = todayISO();
  state.tracker.history[today] = state.tracker.history[today] || {
    water: state.tracker.waterBlocks,
    routines: 0,
    meds: 0,
    meals: 0,
    workout: state.tracker.workoutDoneDate === today,
    study: true
  };
  state.tracker.history[today].study = true;
}

/* -------------------- RENDER SUB-NAV (3 ABAS LIMPAS: HOJE · SEMANA · ACERVO) -------------------- */
function renderHobbyRow(hb) {
  const st = getHobbyStats(hb);
  const goal = Math.max(1, Number(hb.weeklyGoal) || 3);
  // Microcopy curta e escaneável (detalhes/foco atual aparecem ao abrir ou editar)
  const metaParts = [
    `<span>${st.weekCount} de ${goal} na semana</span>`,
    `<span class="primary">${fmtMinutesHours(hb.totalMinutes)}</span>`,
    st.streak > 1 ? `<span>${st.streak} dias seguidos</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return renderSwipeRow({
    id: hb.id,
    cls: st.doneToday ? 'is-done' : '',
    surfaceAttrs: `data-action="hobby-timer" data-id="${esc(hb.id)}" role="button" tabindex="0"`,
    titleHtml: `${esc(hb.name)}${st.doneToday ? ' <span class="primary">✓</span>' : ''}`,
    metaHtml: metaParts,
    trailingHtml: `<button type="button" class="btn btn-xs btn-cyan" data-action="hobby-log-min" data-id="${esc(hb.id)}" data-min="15">+15m</button>`,
    rightSwipe: {
      label: '+15m',
      ico: 'clock',
      tone: 'accent',
      action: 'hobby-log-min',
      attrs: { id: hb.id, min: '15' }
    },
    leftActions: [
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'hobby-edit', attrs: { id: hb.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'hobby-del', attrs: { id: hb.id } }
    ]
  });
}

function renderExtraRow(ex) {
  const href = safeHref(ex.url);
  return renderSwipeRow({
    id: ex.id,
    cls: ex.done ? 'is-done' : '',
    surfaceAttrs: `data-action="extra-toggle" data-id="${esc(ex.id)}" role="button" tabindex="0"`,
    leadingHtml: `<span class="chk ${ex.done ? 'on' : ''}" aria-hidden="true">${ex.done ? '✓' : ''}</span>`,
    titleHtml: esc(ex.title),
    metaHtml: esc(ex.tag || 'Extra'),
    trailingHtml: href ? `<a class="btn btn-xs btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">↗</a>` : '',
    rightSwipe: {
      label: ex.done ? 'Reabrir' : 'Feito',
      ico: 'check',
      tone: 'accent',
      action: 'extra-toggle',
      attrs: { id: ex.id }
    },
    leftActions: [
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'extra-edit', attrs: { id: ex.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'extra-del', attrs: { id: ex.id } }
    ]
  });
}

/* -------------------- POMODORO DE ESTUDOS -------------------- */
const POMO_DEFAULT_PHASES = [
  { id: 'focus', label: 'Foco', minutes: 25, tone: 'var(--accent)', isBreak: false },
  { id: 'deep',  label: 'Foco longo', minutes: 50, tone: '#c084fc', isBreak: false },
  { id: 'sprint',label: 'Foco curto', minutes: 15, tone: '#fbbf24', isBreak: false },
  { id: 'short', label: 'Pausa', minutes: 5, tone: '#38bdf8', isBreak: true },
  { id: 'long',  label: 'Pausa longa', minutes: 15, tone: '#4ade80', isBreak: true }
];
const POMO_RING_CIRC = 2 * Math.PI * 68;

const pomo = {
  phase: 'focus',
  running: false,
  totalSec: 25 * 60,
  remainingSec: 25 * 60,
  endAt: 0,
  timerId: null,
  renderCb: null
};

function getAllPomoPhases() {
  const custom = Array.isArray(state.studyPlan?.customPomoPresets) ? state.studyPlan.customPomoPresets : [];
  return [...POMO_DEFAULT_PHASES, ...custom];
}

function getPomoPhaseMeta(id = pomo.phase) {
  return getAllPomoPhases().find(p => p.id === id) || POMO_DEFAULT_PHASES[0];
}

/** Guarda o relógio em andamento e o último tempo de foco: fechar o app não zera a contagem. */
function savePomo() {
  state.studyPlan = state.studyPlan || {};
  if (!getPomoPhaseMeta().isBreak) state.studyPlan.pomoFocus = pomo.phase;
  const idle = !pomo.running && pomo.remainingSec >= pomo.totalSec;
  state.studyPlan.pomoRun = idle ? null : { phase: pomo.phase, running: pomo.running, remainingSec: Math.round(pomo.remainingSec), endAt: pomo.endAt };
  saveState({ notify: false });
}

const lastFocusPhase = () => {
  const meta = getPomoPhaseMeta(state.studyPlan?.pomoFocus || 'focus');
  return meta.isBreak ? 'focus' : meta.id;
};

let pomoRestored = false;
function restorePomo() {
  if (pomoRestored) return;
  pomoRestored = true;
  if (pomo.running) return;
  const run = state.studyPlan?.pomoRun;
  setPomoPhase(run?.phase || lastFocusPhase(), false);
  if (!run) return;
  pomo.remainingSec = Math.max(0, Math.min(pomo.totalSec, Number(run.remainingSec) || 0)) || pomo.totalSec;
  pomo.running = !!run.running && Number(run.endAt) > 0;
  pomo.endAt = pomo.running ? Number(run.endAt) : 0;
}

function getTodayPomoCount() {
  const today = todayISO();
  const log = state.studyPlan?.pomodoroLog;
  return log && log.date === today ? (Number(log.count) || 0) : 0;
}

function incTodayPomoCount() {
  const today = todayISO();
  state.studyPlan = state.studyPlan || {};
  const prev = getTodayPomoCount();
  state.studyPlan.pomodoroLog = { date: today, count: prev + 1 };
  return prev + 1;
}

function getPomoRemainingSec() {
  if (!pomo.running) return Math.max(0, Math.round(pomo.remainingSec));
  return Math.max(0, Math.ceil((pomo.endAt - Date.now()) / 1000));
}

function syncPomoDom() {
  const timeEl = document.getElementById('pomo-time');
  const ringEl = document.getElementById('pomo-ring-fill');
  if (!timeEl && !ringEl) return;
  const rem = getPomoRemainingSec();
  if (timeEl) timeEl.textContent = fmtTimer(rem);
  if (ringEl) {
    const progress = pomo.totalSec > 0 ? Math.max(0, Math.min(1, (pomo.totalSec - rem) / pomo.totalSec)) : 0;
    ringEl.style.strokeDashoffset = String((POMO_RING_CIRC * (1 - progress)).toFixed(2));
  }
}

function stopPomoInterval() {
  if (pomo.timerId) {
    clearInterval(pomo.timerId);
    pomo.timerId = null;
  }
}

function finishPomoPhase(render) {
  stopPomoInterval();
  pomo.running = false;
  pomo.endAt = 0;

  const meta = getPomoPhaseMeta();
  const wasFocus = !meta.isBreak;
  playSfx('timer_finish');
  haptic('success');

  if (wasFocus) {
    const count = incTodayPomoCount();
    markStudyToday();
    const nextPhase = count % 4 === 0 ? 'long' : 'short';
    setPomoPhase(nextPhase, false);
    toast(nextPhase === 'long' ? '4 ciclos concluídos! Pausa longa ✓' : 'Pomodoro concluído! Hora da pausa ✓', 'emerald');
  } else {
    setPomoPhase(lastFocusPhase(), false);
    toast('Pausa concluída! Pronto para focar.', 'emerald');
  }
  savePomo();

  const cb = render || pomo.renderCb;
  if (typeof cb === 'function' && (state.activeTab === '03' || (state.activeTab === '07' && state.subTabs?.vida === 'pomodoro'))) cb();
}

function ensurePomoTicker(render) {
  if (render) pomo.renderCb = render;
  stopPomoInterval();
  if (!pomo.running) return;
  pomo.timerId = setInterval(() => {
    const rem = getPomoRemainingSec();
    pomo.remainingSec = rem;
    syncPomoDom();
    if (rem <= 0) {
      finishPomoPhase(pomo.renderCb);
    }
  }, 250);
}

function setPomoPhase(phaseId, withSfx = true) {
  stopPomoInterval();
  const meta = getPomoPhaseMeta(phaseId);
  pomo.phase = meta.id;
  pomo.running = false;
  pomo.totalSec = meta.minutes * 60;
  pomo.remainingSec = meta.minutes * 60;
  pomo.endAt = 0;
  if (withSfx) playSfx('tap_soft');
}

const isoOfMs = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function hydrateStudyPomodoro(render) {
  if (render) pomo.renderCb = render;
  if (pomo.running) {
    const rem = getPomoRemainingSec();
    if (rem <= 0) {
      // Terminou com o app fechado, em outro dia: recomeça sem contar para hoje.
      if (isoOfMs(pomo.endAt) !== todayISO()) {
        setPomoPhase(lastFocusPhase(), false);
        savePomo();
        render?.();
        return;
      }
      finishPomoPhase(render);
      return;
    }
    syncPomoDom();
    ensurePomoTicker(render);
  }
}

function openPomoConfigModal(render) {
  const all = getAllPomoPhases();
  const custom = Array.isArray(state.studyPlan?.customPomoPresets) ? state.studyPlan.customPomoPresets : [];

  openModal(
    'Tempo do Pomodoro',
    `
      <div class="col" style="gap:14px">
        <div class="col" style="gap:6px">
          <div class="grid-2" style="gap:7px">
            ${all.map(p => `
              <div class="row" style="gap:4px">
                <button
                  type="button"
                  class="btn ${pomo.phase === p.id ? 'btn-primary' : 'btn-ghost'} flex-1"
                  style="justify-content:space-between"
                  data-pomo-pick="${esc(p.id)}"
                >
                  <span class="trunc-1">${esc(p.label)}</span>
                  <span class="tiny mono">${p.minutes}m</span>
                </button>
                ${custom.some(c => c.id === p.id) ? `<button type="button" class="btn btn-icon danger" data-pomo-del="${esc(p.id)}" aria-label="Remover">${icon('trash', 13)}</button>` : ''}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card col" style="gap:8px">
          <div class="label mb-0">Outro tempo</div>
          <div class="grid-2" style="gap:8px">
            <input class="input" id="pomo-add-lbl" placeholder="Nome (opcional)" aria-label="Nome do tempo" maxlength="24">
            <input class="input" type="number" min="1" max="180" id="pomo-add-min" inputmode="numeric" placeholder="Minutos" aria-label="Minutos" value="30">
          </div>
          <button type="button" class="btn btn-sm btn-cyan" id="pomo-add-go">Usar este tempo</button>
        </div>
      </div>
    `,
    '',
    { noAutoFocus: true }
  );

  document.querySelectorAll('[data-pomo-pick]').forEach(btn => {
    btn.onclick = () => {
      setPomoPhase(btn.dataset.pomoPick, true);
      savePomo();
      haptic('light');
      closeModal();
      render();
    };
  });

  document.querySelectorAll('[data-pomo-del]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.pomoDel;
      state.studyPlan = state.studyPlan || {};
      const list = state.studyPlan.customPomoPresets || [];
      const idx = list.findIndex((c) => c.id === id);
      if (idx < 0) return;
      const [removed] = list.splice(idx, 1);
      if (state.studyPlan.pomoFocus === id) state.studyPlan.pomoFocus = 'focus';
      if (pomo.phase === id) setPomoPhase('focus', false);
      savePomo();
      openPomoConfigModal(render);
      render();
      toastUndo(`"${removed.label}" apagado`, () => {
        state.studyPlan.customPomoPresets = state.studyPlan.customPomoPresets || [];
        state.studyPlan.customPomoPresets.splice(idx, 0, removed);
        saveState();
        render();
      });
    };
  });

  document.getElementById('pomo-add-go')?.addEventListener('click', () => {
    const mins = Math.max(1, Math.min(180, Number(document.getElementById('pomo-add-min')?.value) || 0));
    const lbl = (document.getElementById('pomo-add-lbl')?.value || '').trim() || `Foco ${mins} min`;
    const id = uid('pm');
    state.studyPlan = state.studyPlan || {};
    state.studyPlan.customPomoPresets = state.studyPlan.customPomoPresets || [];
    state.studyPlan.customPomoPresets.push({ id, label: lbl, minutes: mins, tone: 'var(--accent)', isBreak: false });
    setPomoPhase(id, true);
    savePomo();
    closeModal();
    render();
    
  });
}

/* -------------------- ROTINA POMODORO CONFIGURÁVEL (EXTRAS › POMODORO) -------------------- */
const POMO_ROUTINE_TEMPLATES = [
  {
    id: 'classic',
    label: 'Clássico 25/5',
    steps: [
      { id: 'pr_1', title: 'Bloco de foco 1', minutes: 25, isBreak: false },
      { id: 'pr_2', title: 'Pausa curta', minutes: 5, isBreak: true },
      { id: 'pr_3', title: 'Bloco de foco 2', minutes: 25, isBreak: false },
      { id: 'pr_4', title: 'Pausa curta', minutes: 5, isBreak: true },
      { id: 'pr_5', title: 'Bloco de foco 3', minutes: 25, isBreak: false },
      { id: 'pr_6', title: 'Pausa longa', minutes: 15, isBreak: true }
    ]
  },
  {
    id: 'tdah',
    label: 'TDAH 15/5',
    steps: [
      { id: 'pr_t1', title: 'Aquecimento', minutes: 15, isBreak: false },
      { id: 'pr_t2', title: 'Respirar e água', minutes: 5, isBreak: true },
      { id: 'pr_t3', title: 'Foco principal', minutes: 20, isBreak: false },
      { id: 'pr_t4', title: 'Pausa', minutes: 5, isBreak: true },
      { id: 'pr_t5', title: 'Fechamento', minutes: 15, isBreak: false }
    ]
  },
  {
    id: 'deep',
    label: 'Foco longo 50/10',
    steps: [
      { id: 'pr_d1', title: 'Imersão 1', minutes: 50, isBreak: false },
      { id: 'pr_d2', title: 'Descanso', minutes: 10, isBreak: true },
      { id: 'pr_d3', title: 'Imersão 2', minutes: 50, isBreak: false },
      { id: 'pr_d4', title: 'Pausa longa', minutes: 15, isBreak: true }
    ]
  }
];

function getPomoRoutineSteps() {
  const saved = state.studyPlan?.pomoRoutine;
  if (Array.isArray(saved) && saved.length) return saved;
  return POMO_ROUTINE_TEMPLATES[0].steps.map((s) => ({ ...s }));
}

function savePomoRoutineSteps(steps) {
  state.studyPlan = state.studyPlan || {};
  state.studyPlan.pomoRoutine = steps;
  saveState();
}

function openPomoRoutineStepModal(step, render) {
  const isBreak = !!step?.isBreak;
  openModal(
    step ? 'Editar bloco' : 'Novo bloco da rotina Pomodoro',
    `
      ${field('Nome do bloco', input('prs-title', step?.title || '', 'maxlength="40" placeholder="Ex: Leitura, Revisão, Pausa"'))}
      <div class="grid-2">
        ${field('Tipo', `<select class="select" id="prs-kind"><option value="focus" ${!isBreak ? 'selected' : ''}>Foco</option><option value="break" ${isBreak ? 'selected' : ''}>Pausa</option></select>`, true)}
        ${field('Minutos', input('prs-min', step?.minutes || 25, 'type="number" min="1" max="180" inputmode="numeric"'), true)}
      </div>
    `,
    `${step ? '<button type="button" class="btn btn-ghost" id="prs-del">Apagar</button>' : '<button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>'}
     <button type="button" class="btn btn-primary" id="prs-save">Salvar</button>`
  );
  if (step) {
    byId('prs-del').onclick = () => {
      const steps = getPomoRoutineSteps().filter((s) => s.id !== step.id);
      savePomoRoutineSteps(steps);
      closeModal();
      render();
    };
  }
  byId('prs-save').onclick = () => {
    const minutes = Math.max(1, Math.min(180, Number(val('prs-min')) || 25));
    const kindBreak = byId('prs-kind')?.value === 'break';
    const title = val('prs-title') || (kindBreak ? 'Pausa' : 'Foco');
    const steps = getPomoRoutineSteps();
    if (step) {
      const idx = steps.findIndex((s) => s.id === step.id);
      if (idx >= 0) steps[idx] = { ...steps[idx], title, minutes, isBreak: kindBreak };
    } else {
      steps.push({ id: uid('pr'), title, minutes, isBreak: kindBreak });
    }
    savePomoRoutineSteps(steps);
    playSfx('pop');
    closeModal();
    render();
  };
}

/** Página dedicada Extras › Pomodoro: cronômetro livre + rotina Pomodoro configurável passo a passo. */
export function renderPomodoroPage(headerHtml = '') {
  restorePomo();
  const phase = getPomoPhaseMeta();
  const rem = getPomoRemainingSec();
  const progress = pomo.totalSec > 0 ? Math.max(0, Math.min(1, (pomo.totalSec - rem) / pomo.totalSec)) : 0;
  const dashOffset = (POMO_RING_CIRC * (1 - progress)).toFixed(2);
  const doneCount = getTodayPomoCount();
  const cyclePos = doneCount % 4;
  const filledDots = doneCount > 0 && cyclePos === 0 ? 4 : cyclePos;
  const steps = getPomoRoutineSteps();
  const totalMin = steps.reduce((s, x) => s + (Number(x.minutes) || 0), 0);

  return `
    <section class="panel panel-hero page-study-studio pomo-widget" id="pomo-widget" style="--pomo-tone:${phase.tone}">
      ${headerHtml || `
        <div class="between" style="gap:8px">
          <div class="row" style="gap:8px">
            <div class="sec-title">Pomodoro</div>
            ${doneCount > 0 ? `<span class="done-pill">${doneCount} ✓</span>` : ''}
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="pomo-config" aria-label="Configurar tempo do Pomodoro">
            ${icon('sliders', 13)} ${phase.minutes}m
          </button>
        </div>`}

      <div class="pomo-stage">
        <div class="pomo-ring-wrap">
          <svg class="pomo-ring-svg" viewBox="0 0 160 160" aria-hidden="true">
            <circle class="pomo-ring-track" cx="80" cy="80" r="68"></circle>
            <circle
              class="pomo-ring-fill"
              id="pomo-ring-fill"
              cx="80"
              cy="80"
              r="68"
              stroke-dasharray="${POMO_RING_CIRC.toFixed(2)}"
              stroke-dashoffset="${dashOffset}"
            ></circle>
          </svg>
          <div class="pomo-ring-center">
            <div class="pomo-time" id="pomo-time">${fmtTimer(rem)}</div>
            <div class="pomo-phase-lbl" id="pomo-phase-lbl">${esc(phase.label)}</div>
            <div class="pomo-cycles" aria-label="Ciclos concluídos hoje">
              ${[0, 1, 2, 3].map(i => `<span class="pomo-dot ${i < filledDots ? 'filled' : ''}"></span>`).join('')}
            </div>
          </div>
        </div>

        <div class="pomo-controls">
          <button type="button" class="btn btn-icon" data-action="pomo-reset" aria-label="Reiniciar" title="Reiniciar">${icon('refresh', 16)}</button>
          <button type="button" class="btn btn-primary pomo-main-btn" data-action="pomo-toggle">
            ${icon(pomo.running ? 'pause' : 'play', 14)} ${pomo.running ? 'Pausar' : 'Iniciar'}
          </button>
          <button type="button" class="btn btn-icon" data-action="pomo-skip" aria-label="${phase.isBreak ? 'Ir para o foco' : 'Ir para a pausa'}" title="${phase.isBreak ? 'Ir para o foco' : 'Ir para a pausa'}">${icon('chevronRight', 16)}</button>
        </div>
      </div>
    </section>

    <section class="panel col" style="gap:10px" aria-label="Rotina Pomodoro configurável">
      <div class="between" style="gap:8px">
        <div>
          <strong class="small">Rotina Pomodoro</strong>
          <div class="tiny muted">${steps.length} blocos · ${totalMin} min no total</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="pomo-routine-start">${icon('play', 13)} Rodar rotina</button>
      </div>

      <div class="fill-chips" role="group" aria-label="Modelos prontos de rotina Pomodoro">
        ${POMO_ROUTINE_TEMPLATES.map((t) => `<button type="button" class="fill-chip" data-action="pomo-routine-tpl" data-id="${t.id}">${esc(t.label)}</button>`).join('')}
      </div>

      <div class="list-stack">
        ${steps.map((s, idx) => `
          <button type="button" class="diet-pick-row" data-action="pomo-routine-step-edit" data-id="${esc(s.id)}">
            <span class="hub-tile-ico" data-tone="${s.isBreak ? 'emerald' : 'violet'}">${icon(s.isBreak ? 'coffee' : 'clock', 14)}</span>
            <span class="flex-1" style="min-width:0;text-align:left">
              <strong class="small trunc-1" style="display:block">${idx + 1}. ${esc(s.title)}</strong>
              <span class="tiny muted">${s.isBreak ? 'Pausa' : 'Foco'} · ${s.minutes} min</span>
            </span>
            <span class="dim">${icon('edit', 14)}</span>
          </button>`).join('')}
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-action="pomo-routine-step-add">+ Adicionar bloco</button>
    </section>
  `;
}

function renderStudyTodaySection() {
  restorePomo();
  const phase = getPomoPhaseMeta();
  const rem = getPomoRemainingSec();
  const progress = pomo.totalSec > 0 ? Math.max(0, Math.min(1, (pomo.totalSec - rem) / pomo.totalSec)) : 0;
  const dashOffset = (POMO_RING_CIRC * (1 - progress)).toFixed(2);
  const doneCount = getTodayPomoCount();
  const cyclePos = doneCount % 4;
  const filledDots = doneCount > 0 && cyclePos === 0 ? 4 : cyclePos;
  const est = estView();
  const openExtrasCount = (state.extraStudies || []).filter(e => !e.done).length
    + reviewsOn(est.reviews, est.exams, todayISO()).filter(r => !r.done).length;

  return `
    ${renderNearExam()}
    <section class="panel panel-hero page-study-studio pomo-widget" id="pomo-widget" style="--pomo-tone:${phase.tone}">
      <div class="between" style="gap:8px">
        <div class="row" style="gap:8px">
          <button type="button" class="btn btn-icon" data-action="studies-sub" data-sub="cursos" aria-label="Voltar para cadernos de estudo">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Pomodoro</div>
          ${doneCount > 0 ? `<span class="done-pill">${doneCount} ✓</span>` : ''}
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="pomo-config" aria-label="Configurar tempo do Pomodoro">
          ${icon('sliders', 13)} ${phase.minutes}m
        </button>
      </div>

      <div class="pomo-stage">
        <div class="pomo-ring-wrap">
          <svg class="pomo-ring-svg" viewBox="0 0 160 160" aria-hidden="true">
            <circle class="pomo-ring-track" cx="80" cy="80" r="68"></circle>
            <circle
              class="pomo-ring-fill"
              id="pomo-ring-fill"
              cx="80"
              cy="80"
              r="68"
              stroke-dasharray="${POMO_RING_CIRC.toFixed(2)}"
              stroke-dashoffset="${dashOffset}"
            ></circle>
          </svg>
          <div class="pomo-ring-center">
            <div class="pomo-time" id="pomo-time">${fmtTimer(rem)}</div>
            <div class="pomo-phase-lbl" id="pomo-phase-lbl">${esc(phase.label)}</div>
            <div class="pomo-cycles" aria-label="Ciclos concluídos hoje">
              ${[0, 1, 2, 3].map(i => `<span class="pomo-dot ${i < filledDots ? 'filled' : ''}"></span>`).join('')}
            </div>
          </div>
        </div>

        <div class="pomo-controls">
          <button type="button" class="btn btn-icon" data-action="pomo-reset" aria-label="Reiniciar" title="Reiniciar">${icon('refresh', 16)}</button>
          <button type="button" class="btn btn-primary pomo-main-btn" data-action="pomo-toggle">
            ${icon(pomo.running ? 'pause' : 'play', 14)} ${pomo.running ? 'Pausar' : 'Iniciar'}
          </button>
          <button type="button" class="btn btn-icon" data-action="pomo-skip" aria-label="${phase.isBreak ? 'Ir para o foco' : 'Ir para a pausa'}" title="${phase.isBreak ? 'Ir para o foco' : 'Ir para a pausa'}">${icon('chevronRight', 16)}</button>
        </div>
      </div>
    </section>

    <div class="hub-grid">
      <button type="button" class="hub-tile hub-tile-wide" data-tone="violet" data-action="estudos-now">
        <span class="hub-tile-ico">${icon('compass', 15)}</span>
        <span class="hub-tile-body">
          <span class="hub-tile-title">Como estudar agora?</span>
          <span class="tiny muted est-clamp">${esc(studySuggestion().text)}</span>
        </span>
        <span class="dim">${icon('chevronRight', 14)}</span>
      </button>
    </div>
    <div class="hub-grid is-dock mt-2">
      ${[['studies-sub', 'cursos', 'book', 'Cursos', 'sky', 0], ['studies-sub', 'extras', 'check', 'Revisões', 'amber', openExtrasCount], ['studies-sub', 'hobbies', 'music', 'Hobbies', 'pink', 0], ['study-open-session', '', 'play', 'Sessão', 'emerald', 0]].map(([act, sub, ico, label, tone, n]) => `
        <button type="button" class="hub-tile" data-tone="${tone}" data-action="${act}" ${sub ? `data-sub="${sub}"` : ''}>
          <span class="hub-tile-ico">${icon(ico, 16)}</span>
          <span class="hub-tile-title">${label}</span>
          ${n ? `<span class="pending-badge">${n}</span>` : ''}
        </button>`).join('')}
    </div>

    ${renderStudyBlocks()}
  `;
}

/* -------------------- MODAL: SESSÃO DE FOCO & ESTUDOS -------------------- */
export function openStudySessionModal(preselectCourseId = '') {
  const todaySched = getTodayScheduledStudy();
  const courses = state.courses || [];
  let chosenCourseId = preselectCourseId || (todaySched.course?.id || '');
  let chosenSubjectId = (!preselectCourseId && todaySched.subject?.id) || '';
  let chosenMode = todaySched.mode && STUDY_MODES[todaySched.mode] ? todaySched.mode : 'pomodoro';

  const renderBody = () => {
    const body = document.getElementById('modal-body');
    if (!body) return;
    const crs = courses.find(c => c.id === chosenCourseId) || null;
    const subjects = crs?.subjects || [];
    if (subjects.length && !subjects.some(s => s.id === chosenSubjectId)) {
      const nextUnfinished = subjects.find(s => (Number(s.completedLessons) || 0) < (Number(s.totalLessons) || 1)) || subjects[0];
      chosenSubjectId = nextUnfinished?.id || '';
    }

    body.innerHTML = `
      <div class="col">
        <div class="field mb-0">
          <label class="label">O que você vai estudar?</label>
          <select class="select" id="st-ses-crs">
            <option value="">Foco livre</option>
            ${courses.map(c => `<option value="${esc(c.id)}" ${chosenCourseId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        ${crs && subjects.length ? `
          <div class="field mb-0">
            <label class="label">Matéria</label>
            <select class="select" id="st-ses-sub">
              ${subjects.map(s => `<option value="${esc(s.id)}" ${chosenSubjectId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.completedLessons || 0}/${s.totalLessons || 0})</option>`).join('')}
            </select>
          </div>
        ` : `
          <div class="field mb-0">
            <label class="label">No que focar (opcional)</label>
            <input class="input" id="st-ses-title" placeholder="Ex: Leitura, revisão">
          </div>
        `}

        <div class="col" style="gap:6px">
          <label class="label mb-0">Ritmo</label>
          <div class="grid-2">
            ${Object.entries(STUDY_MODES).map(([k, m]) => `
              <button type="button" class="card ${chosenMode === k ? 'done-card' : ''}" style="text-align:left;cursor:pointer;padding:9px 10px" data-st-mode="${k}">
                <div class="tiny bold ${chosenMode === k ? 'primary' : ''}">${esc(m.label)}</div>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    const crsSel = document.getElementById('st-ses-crs');
    if (crsSel) crsSel.onchange = () => { chosenCourseId = crsSel.value; chosenSubjectId = ''; renderBody(); };
    const subSel = document.getElementById('st-ses-sub');
    if (subSel) subSel.onchange = () => { chosenSubjectId = subSel.value; };
    body.querySelectorAll('[data-st-mode]').forEach(b => {
      b.onclick = () => { chosenMode = b.dataset.stMode; playSfx('click'); renderBody(); };
    });
  };

  openModal(
    'Sessão de estudo',
    `<div id="st-ses-ph"></div>`,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="st-ses-go">${icon('play', 12)} Começar</button>
    `
  );
  renderBody();

  document.getElementById('st-ses-go').onclick = () => {
    const customTitle = document.getElementById('st-ses-title')?.value.trim() || '';
    const steps = buildStudySteps({
      courseId: chosenCourseId,
      subjectId: chosenSubjectId,
      mode: chosenMode,
      customTitle
    });
    closeModal();
    startCustomSession({
      mode: 'study',
      refId: chosenCourseId || 'free',
      title: 'Estudo',
      steps
    });
  };
}

/* -------------------- RENDER: CURSOS & MATÉRIAS (NOTION LEVE + SWIPE) -------------------- */
/** Primeira matéria com aula por fazer. */
const nextSubject = (course) => (course.subjects || []).find((s) => (Number(s.completedLessons) || 0) < (Number(s.totalLessons) || 1)) || null;

function renderCourseDetail(course) {
  const stats = getCourseStats(course);
  const driveHref = safeHref(course.driveUrl);
  const platHref = safeHref(course.platformUrl);

  const next = nextSubject(course);
  const lesson = next ? (Number(next.completedLessons) || 0) + 1 : 0;

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0;flex:1 1 0">
          <button type="button" class="btn btn-icon" data-action="course-back" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title trunc-1 flex-1" style="min-width:0">${esc(course.name)}</div>
        </div>
        <button type="button" class="btn btn-icon" data-action="course-edit" data-id="${esc(course.id)}" aria-label="Editar curso">${icon('edit', 15)}</button>
      </div>

      <div class="foco-course mb-3">
        <div class="foco-course-cover">${renderStudyVisualCover(course, stats, state.courses.indexOf(course))}</div>
        <div class="col flex-1" style="gap:8px;min-width:0">
          <div>
            <div class="small bold">${stats.totalLessons ? `${stats.completedLessons} de ${stats.totalLessons} aulas` : 'Sem aulas ainda'}</div>
            <div class="tiny muted foco-clamp">${stats.completed ? 'Curso concluído' : next ? `Agora: ${esc(next.name)}, aula ${lesson}` : 'Coloque a primeira matéria'}</div>
          </div>
          ${next
    ? `<button type="button" class="btn btn-primary" data-action="course-study" data-id="${esc(course.id)}">${icon('play', 13)} Estudar 25 min</button>`
    : stats.completed ? '' : `<button type="button" class="btn btn-primary" data-action="subject-add" data-cid="${esc(course.id)}">+ Matéria</button>`}
          ${driveHref || platHref ? `<div class="row foco-links">
            ${platHref ? `<a class="btn btn-sm btn-ghost" href="${esc(platHref)}" target="_blank" rel="noopener noreferrer">Aulas ↗</a>` : ''}
            ${driveHref ? `<a class="btn btn-sm btn-ghost" href="${esc(driveHref)}" target="_blank" rel="noopener noreferrer">Materiais ↗</a>` : ''}
          </div>` : ''}
        </div>
      </div>

      ${course.notes ? `<p class="small muted mb-3" style="white-space:pre-line">${esc(course.notes)}</p>` : ''}

      <div class="list-stack">
        ${(course.subjects || []).map(sub => {
          const tot = Math.max(1, Number(sub.totalLessons) || 1);
          const done = Math.max(0, Math.min(tot, Number(sub.completedLessons) || 0));
          const subHref = safeHref(sub.driveUrl);
          const mastered = done >= tot;

          return renderSwipeRow({
            id: sub.id,
            cls: mastered ? 'is-done' : '',
            surfaceAttrs: `data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="1" role="button" tabindex="0"`,
            titleHtml: esc(sub.name),
            metaHtml: `<span class="primary">${done} de ${tot} aulas</span>${sub.notes ? `<span class="meta-sep">·</span><span class="dim">${esc(sub.notes)}</span>` : ''}`,
            trailingHtml: `
              <div class="row" style="gap:4px">
                ${subHref ? `<a class="btn btn-xs btn-ghost" href="${esc(subHref)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir material de ${esc(sub.name)}">↗</a>` : ''}
                <button type="button" class="btn btn-xs btn-ghost" data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="-1" ${done <= 0 ? 'disabled' : ''} aria-label="Reduzir 1 aula">−1</button>
                ${!mastered
                  ? `<button type="button" class="btn btn-xs btn-cyan" data-action="subject-step" data-cid="${esc(course.id)}" data-sid="${esc(sub.id)}" data-delta="1">+1</button>`
                  : `<span class="done-pill">✓</span>`}
              </div>
            `,
            rightSwipe: {
              label: '+1 aula',
              ico: 'plus',
              tone: 'accent',
              action: 'subject-step',
              attrs: { cid: course.id, sid: sub.id, delta: '1' }
            },
            leftActions: [
              ...(!mastered ? [{ label: 'Concluir', ico: 'check', tone: 'accent', action: 'subject-master', attrs: { cid: course.id, sid: sub.id } }] : []),
              { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'subject-edit', attrs: { cid: course.id, sid: sub.id } },
              { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'subject-del', attrs: { cid: course.id, sid: sub.id } }
            ]
          });
        }).join('')}
      </div>
      ${stats.totalSubjects ? `<button type="button" class="btn btn-sm btn-ghost mt-2" data-action="subject-add" data-cid="${esc(course.id)}">+ Matéria</button>` : ''}
      ${renderCourseTopics(course)}
      ${renderCourseSubjectHub(course)}
    </section>
  `;
}

/** Cartões, provas/entregas e revisões diretamente dentro das matérias do curso. */
function renderCourseSubjectHub(course) {
  const subs = course.subjects || [];
  const sids = new Set(subs.map((s) => s.id));
  const d = estView();
  const today = todayISO();
  const myExams = openExams(d.exams, today).filter((e) => sids.has(e.sid));
  const myExamIds = new Set(myExams.map((e) => e.id));
  const myReviews = d.reviews.filter((r) => myExamIds.has(r.examId) && !r.done).sort((a, b) => a.date.localeCompare(b.date));
  const myCards = d.cards.filter((c) => sids.has(c.sid));
  const myDue = dueQueue(myCards, today, d.limit);
  const defaultSid = subs[0]?.id || '';

  return `
    <div class="est-blocks mt-3">
      <details class="vida-details est-block" id="est-crs-exams" ${myExams.length || myReviews.length ? 'open' : ''}>
        <summary><span class="label mb-0">Provas, entregas e revisões</span><span class="tiny muted est-sum">${myExams.length ? `${myExams.length} ${myExams.length === 1 ? 'prova' : 'provas'}` : 'nenhuma'}</span></summary>
        <div class="col mt-2 mb-3">
          ${myExams.map(renderExamRow).join('')}
          ${myReviews.length ? `<div class="label mb-0 mt-1">Revisões agendadas</div>${myReviews.slice(0, 6).map((r) => renderReviewCheck(r, true)).join('')}` : ''}
          <div><button type="button" class="btn btn-sm btn-ghost" data-action="estudos-exam-add" data-sid="${esc(defaultSid)}">+ Prova ou entrega</button></div>
        </div>
      </details>

      <details class="vida-details est-block" id="est-crs-cards" ${myDue.length ? 'open' : ''}>
        <summary><span class="label mb-0">Cartões das matérias</span><span class="tiny muted est-sum">${myDue.length ? `${myDue.length} para rever` : myCards.length ? `${myCards.length} no baralho` : 'vazio'}</span></summary>
        <div class="col mt-2 mb-3">
          ${subs.map((sub) => {
            const subCards = myCards.filter((c) => c.sid === sub.id);
            const subDue = dueQueue(subCards, today, d.limit).length;
            return `
              <div class="card est-row">
                <button type="button" class="est-row-main" data-action="${subCards.length ? 'estudos-deck' : 'estudos-card-add'}" data-sid="${esc(sub.id)}">
                  <span class="small bold trunc-1">${esc(sub.name)}</span>
                  <span class="tiny muted">${subCards.length ? `${subCards.length} ${subCards.length === 1 ? 'cartão' : 'cartões'}${subDue ? ` · ${subDue} para hoje` : ''}` : 'Sem cartões ainda'}</span>
                </button>
                <div class="row" style="gap:4px">
                  ${subCards.length ? `<button type="button" class="btn btn-xs btn-cyan" data-action="estudos-train" data-sid="${esc(sub.id)}">Rever</button>` : ''}
                  <button type="button" class="btn btn-xs btn-ghost" data-action="estudos-card-add" data-sid="${esc(sub.id)}">+</button>
                </div>
              </div>`;
          }).join('')}
          ${!subs.length ? `<p class="tiny muted">Adicione uma matéria acima para organizar seus cartões.</p>` : ''}
        </div>
      </details>
    </div>`;
}

function renderCoursesList() {
  const est = estView();
  const openExtrasCount = (state.extraStudies || []).filter(e => !e.done).length
    + reviewsOn(est.reviews, est.exams, todayISO()).filter(r => !r.done).length;

  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="sec-title">Estudos</div>
        <button type="button" class="btn btn-sm btn-primary" data-action="course-add">${icon('plus', 14)} Novo</button>
      </div>

      <div class="prj-shelf-grid">
        ${state.courses.map((course, idx) => `
          <div class="prj-card-wrap">
            <button type="button" class="prj-card-hit" data-action="course-open" data-id="${esc(course.id)}" aria-label="Abrir curso ${esc(course.name)}">
              ${renderStudyVisualCover(course, getCourseStats(course), idx)}
            </button>
          </div>`).join('')}
        <button type="button" class="prj-add-card" data-action="course-add" aria-label="Criar novo curso">
          <span class="nb-add-plus">${icon('plus', 24)}</span>
          <span class="tiny mono muted">Novo</span>
        </button>
      </div>
      ${renderWishes()}
    </section>

    <div class="hub-grid is-dock cols-3 mt-2">
      ${[['studies-sub', 'extras', 'check', 'Revisões', 'amber', openExtrasCount], ['studies-sub', 'hobbies', 'music', 'Hobbies', 'pink', 0], ['study-open-session', '', 'play', 'Sessão', 'emerald', 0]].map(([act, sub, ico, label, tone, n]) => `
        <button type="button" class="hub-tile" data-tone="${tone}" data-action="${act}" ${sub ? `data-sub="${sub}"` : ''}>
          <span class="hub-tile-ico">${icon(ico, 16)}</span>
          <span class="hub-tile-title">${label}</span>
          ${n ? `<span class="pending-badge">${n}</span>` : ''}
        </button>`).join('')}
    </div>
  `;
}

/* -------------------- RENDER: HOBBIES & HABILIDADES (LIMPO + SWIPE) -------------------- */
function renderHobbiesSection() {
  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="studies-sub" data-sub="cursos" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Hobbies</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="hobby-add">+ Hobby</button>
      </div>

      <div class="list-stack">
        ${state.hobbies.map(renderHobbyRow).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum hobby ainda</div>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- RENDER: EXTRAS (LIMPO + SWIPE) -------------------- */
function renderExtrasSection() {
  const est = estView();
  const openIds = new Set(openExams(est.exams, todayISO()).map(e => e.id));
  const dated = est.reviews.filter(r => openIds.has(r.examId)).sort((a, b) => a.date.localeCompare(b.date));
  return `
    <section class="panel">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <button type="button" class="btn btn-icon" data-action="studies-sub" data-sub="cursos" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Revisões</div>
        </div>
        <button type="button" class="btn btn-xs btn-primary" data-action="extra-add">+ Revisão</button>
      </div>

      ${dated.length ? `
        <div class="label">Para a prova</div>
        <div class="list-stack mb-3">
          ${dated.map(r => renderSwipeRow({
            id: r.id,
            cls: r.done ? 'is-done' : '',
            surfaceAttrs: `data-action="estudos-review" data-id="${esc(r.id)}" role="button" tabindex="0"`,
            leadingHtml: `<span class="chk ${r.done ? 'on' : ''}" aria-hidden="true">${r.done ? '✓' : ''}</span>`,
            titleHtml: esc(r.title),
            metaHtml: `<span class="primary">${fmtShortDate(r.date)}</span><span class="meta-sep">·</span><span>${esc(titleOfExam(byItemId(est.exams, r.examId)))}</span>`,
            leftActions: [{ label: 'Apagar', ico: 'trash', tone: 'danger', action: 'estudos-review-del', attrs: { id: r.id } }]
          })).join('')}
        </div>
        <div class="label">Outras</div>` : ''}
      <div class="list-stack">
        ${state.extraStudies.map(renderExtraRow).join('') || `<p class="tiny muted">Nada para revisar.</p>`}
      </div>
    </section>
  `;
}

export function renderEstudos() {
  const rawSub = state.subTabs.studies || 'cursos';

  if (rawSub === 'cursos' || rawSub === 'acervo') {
    const activeCourse = state.ui.activeCourseId
      ? state.courses.find(c => c.id === state.ui.activeCourseId)
      : null;
    if (activeCourse) return renderCourseDetail(activeCourse);
    return renderCoursesList();
  }

  if (rawSub === 'hobbies') return renderHobbiesSection();
  if (rawSub === 'extras') return renderExtrasSection();

  return renderStudyTodaySection();
}

/* -------------------- MODAIS -------------------- */
function removeCourse(course, render) {
  const idx = state.courses.indexOf(course);
  if (idx < 0) return;
  const subs = course.subjects || [];
  const undoKeep = keepSubjects(subs);
  const d = estData();
  const gone = d.topics.filter((t) => subs.some((s) => s.id === t.sid));
  d.topics = d.topics.filter((t) => !gone.includes(t));
  state.courses.splice(idx, 1);
  state.ui.activeCourseId = '';
  haptic('warning');
  saveState();
  render();
  toastUndo(`"${course.name}" apagado`, () => {
    state.courses.splice(Math.min(idx, state.courses.length), 0, course);
    undoKeep();
    estData().topics.push(...gone);
    saveState();
    render();
  });
}

function openCourseModal(course, render) {
  openModal(
    course ? 'Editar curso' : 'Novo curso',
    `
      <div class="field">
        <label class="label" for="fcrs-n">Nome</label>
        <input class="input" id="fcrs-n" maxlength="90" value="${esc(course ? course.name : '')}" placeholder="Ex: Japonês, Preparatório">
      </div>
      ${studyCoverPicker(course, course ? state.courses.indexOf(course) : state.courses.length)}
      <details class="vida-details foco-details" ${course?.platformUrl || course?.driveUrl || course?.notes ? 'open' : ''}><summary><span class="label mb-0">Links e anotações</span></summary><div class="mt-2">
      <div class="field">
        <label class="label" for="fcrs-p">Link das aulas (opcional)</label>
        <input class="input" id="fcrs-p" inputmode="url" value="${esc(course ? course.platformUrl : '')}" placeholder="https://...">
      </div>
      <div class="field">
        <label class="label" for="fcrs-d">Link dos materiais (opcional)</label>
        <input class="input" id="fcrs-d" inputmode="url" value="${esc(course ? course.driveUrl : '')}" placeholder="https://...">
      </div>
      <div class="field mb-0">
        <label class="label" for="fcrs-no">Anotações (opcional)</label>
        <textarea class="textarea" id="fcrs-no" rows="2">${esc(course ? course.notes : '')}</textarea>
      </div></div></details>
    `,
    `
      ${course ? '<button type="button" class="btn btn-ghost" id="fcrs-del">Apagar</button>' : ''}
      <button type="button" class="btn btn-primary" id="fcrs-save">Salvar</button>
    `
  );

  if (course) document.getElementById('fcrs-del').onclick = () => { closeModal(); removeCourse(course, render); };
  const look = bindStudyCoverPicker();
  document.getElementById('fcrs-save').onclick = () => {
    const name = document.getElementById('fcrs-n').value.trim();
    if (!name) return toast('Dê um nome ao curso.', 'amber');

    const payload = {
      name,
      driveUrl: document.getElementById('fcrs-d').value.trim(),
      platformUrl: document.getElementById('fcrs-p').value.trim(),
      notes: document.getElementById('fcrs-no').value.trim(),
      ...look()
    };

    if (course) {
      Object.assign(course, payload);
    } else {
      const id = uid('crs');
      state.courses.push({ id, category: 'Curso', schedule: '', ...payload, subjects: [] });
      state.ui.activeCourseId = id;
      state.subTabs.studies = 'cursos';
    }

    saveState();
    closeModal();
    render();
    if (course) toast('Curso salvo', 'emerald');
  };
}

function openSubjectModal(course, subject, render) {
  openModal(
    subject ? 'Editar matéria' : 'Nova matéria',
    `
      <div class="field">
        <label class="label">Nome</label>
        <input class="input" id="fsub-n" value="${esc(subject ? subject.name : '')}" placeholder="Ex: Gramática, Módulo 1">
      </div>
      <div class="grid-2 foco-two">
        <div class="field">
          <label class="label">Aulas feitas</label>
          <input class="input" type="number" min="0" inputmode="numeric" id="fsub-c" value="${esc(subject ? subject.completedLessons : 0)}">
        </div>
        <div class="field">
          <label class="label">Total de aulas</label>
          <input class="input" type="number" min="1" inputmode="numeric" id="fsub-t" value="${esc(subject ? subject.totalLessons : 10)}">
        </div>
      </div>
      <div class="field">
        <label class="label">Link do material (opcional)</label>
        <input class="input" id="fsub-d" value="${esc(subject ? subject.driveUrl : '')}" placeholder="https://...">
      </div>
      <div class="field mb-0">
        <label class="label">Anotação (opcional)</label>
        <input class="input" id="fsub-no" value="${esc(subject ? subject.notes : '')}" placeholder="Ex: começar pelos exercícios">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fsub-save">Salvar</button>
    `
  );

  // Tocar no número já escolhe tudo: digitar troca em vez de emendar.
  ['fsub-c', 'fsub-t'].forEach((id) => { byId(id).onfocus = (e) => e.target.select(); });
  document.getElementById('fsub-save').onclick = () => {
    const name = document.getElementById('fsub-n').value.trim();
    if (!name) return toast('Dê um nome à matéria.', 'amber');

    const totalLessons = Math.max(1, Number(document.getElementById('fsub-t').value) || 1);
    const completedLessons = Math.max(0, Math.min(totalLessons, Number(document.getElementById('fsub-c').value) || 0));
    const payload = {
      name,
      completedLessons,
      totalLessons,
      driveUrl: document.getElementById('fsub-d').value.trim(),
      notes: document.getElementById('fsub-no').value.trim()
    };

    if (subject) Object.assign(subject, payload);
    else course.subjects.push({ id: uid('sub'), ...payload });

    saveState();
    closeModal();
    render();
  };
}

function openHobbyModal(hobby, render) {
  openModal(
    hobby ? 'Editar hobby' : 'Novo hobby',
    `
      <div class="grid-2">
        <div class="field">
          <label class="label">Nome</label>
          <input class="input" id="fhb-n" value="${esc(hobby ? hobby.name : '')}" placeholder="Ex: Violão, desenho">
        </div>
        <div class="field">
          <label class="label">Situação</label>
          <select class="select" id="fhb-s">
            ${['Ativo', 'Leve', 'Em espera'].map(val => `<option ${hobby?.status === val ? 'selected' : ''}>${val}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Dias por semana</label>
          <input class="input" type="number" min="1" max="7" id="fhb-g" value="${esc(hobby ? hobby.weeklyGoal : 3)}">
        </div>
        <div class="field">
          <label class="label">Minutos já praticados</label>
          <input class="input" type="number" min="0" id="fhb-m" value="${esc(hobby ? hobby.totalMinutes : 0)}">
        </div>
      </div>
      <div class="field">
        <label class="label">O que praticar agora (opcional)</label>
        <input class="input" id="fhb-f" value="${esc(hobby ? hobby.currentFocus : '')}" placeholder="Ex: Troca de acordes">
      </div>
      <div class="grid-2">
        <div class="field mb-0">
          <label class="label">Materiais (opcional)</label>
          <input class="input" id="fhb-d" value="${esc(hobby ? hobby.driveUrl : '')}" placeholder="https://...">
        </div>
        <div class="field mb-0">
          <label class="label">Aulas (opcional)</label>
          <input class="input" id="fhb-r" value="${esc(hobby ? hobby.resourcesUrl : '')}" placeholder="https://...">
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fhb-save">Salvar</button>
    `
  );

  document.getElementById('fhb-save').onclick = () => {
    const name = document.getElementById('fhb-n').value.trim();
    if (!name) return;

    const payload = {
      name,
      status: document.getElementById('fhb-s').value,
      weeklyGoal: Math.max(1, Math.min(7, Number(document.getElementById('fhb-g').value) || 3)),
      totalMinutes: Math.max(0, Number(document.getElementById('fhb-m').value) || 0),
      currentFocus: document.getElementById('fhb-f').value.trim(),
      driveUrl: document.getElementById('fhb-d').value.trim(),
      resourcesUrl: document.getElementById('fhb-r').value.trim()
    };

    if (hobby) Object.assign(hobby, payload);
    else state.hobbies.push({ id: uid('hb'), practiceDates: [], note: '', ...payload });

    saveState();
    closeModal();
    render();
  };
}

function openHobbyTimerModal(hobby, render) {
  let elapsedSec = 0;
  let running = true;
  let timerId = null;

  openModal(
    hobby.name,
    `
      <div style="text-align:center;padding:10px 0">
        ${hobby.currentFocus ? `<div class="tiny muted mb-2">${esc(hobby.currentFocus)}</div>` : ''}
        <div class="session-timer" id="hb-timer-val" style="margin:8px 0">00:00</div>
        <div class="row" style="justify-content:center">
          <button type="button" class="btn btn-sm btn-cyan" id="hb-timer-toggle">Pausar</button>
          <button type="button" class="btn btn-sm btn-ghost" id="hb-timer-add">+5 min</button>
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="hb-timer-finish">Concluir</button>
    `,
    {
      onClose: () => {
        if (timerId) clearInterval(timerId);
      }
    }
  );

  let startMs = Date.now();
  const updateView = () => {
    const el = document.getElementById('hb-timer-val');
    if (el) el.textContent = fmtTimer(elapsedSec);
  };

  timerId = setInterval(() => {
    if (!running) return;
    elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
    updateView();
  }, 250);

  document.getElementById('hb-timer-toggle').onclick = (e) => {
    running = !running;
    if (running) startMs = Date.now() - elapsedSec * 1000;
    e.target.textContent = running ? 'Pausar' : 'Retomar';
  };
  document.getElementById('hb-timer-add').onclick = () => {
    elapsedSec += 300;
    startMs -= 300000;
    updateView();
  };
  document.getElementById('hb-timer-finish').onclick = () => {
    const mins = Math.max(1, Math.round(elapsedSec / 60));
    hobby.totalMinutes = (Number(hobby.totalMinutes) || 0) + mins;
    hobby.practiceDates = hobby.practiceDates || [];
    const today = todayISO();
    if (!hobby.practiceDates.includes(today)) hobby.practiceDates.push(today);
    markStudyToday();
    safeBeep(780, 0.16);
    saveState();
    closeModal();
    render();
    toast(`+${mins} min registrados em ${hobby.name}!`, 'emerald');
  };
}

function openExtraModal(extra, render) {
  openModal(
    extra ? 'Editar revisão' : 'Nova revisão',
    `
      <div class="field"><label class="label" for="fx-t">O que revisar</label><input class="input" id="fx-t" value="${esc(extra ? extra.title : '')}"></div>
      <div class="grid-2">
        <div class="field"><label class="label" for="fx-g">Tipo</label><input class="input" id="fx-g" value="${esc(extra ? extra.tag : 'Revisão')}"></div>
        <div class="field"><label class="label">Link (opcional)</label><input class="input" id="fx-u" value="${esc(extra ? extra.url : '')}" placeholder="https://..."></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fx-save">Salvar</button>`
  );

  document.getElementById('fx-save').onclick = () => {
    const title = document.getElementById('fx-t').value.trim();
    if (!title) return;

    const payload = {
      title,
      tag: document.getElementById('fx-g').value.trim() || 'Extra',
      url: document.getElementById('fx-u').value.trim()
    };
    if (extra) Object.assign(extra, payload);
    else state.extraStudies.push({ id: uid('xe'), ...payload, done: false });

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- DADOS NOVOS (state.mods.estudos): PROVAS, CARTÕES, EXPLICAÇÕES, LEITURAS, DESEJOS -------------------- */
const EST_DEFAULTS = { subjects: [], exams: [], reviews: [], cards: [], explains: [], topics: [], wish: [], limit: DAILY_LIMIT };
const estView = () => modView('estudos', EST_DEFAULTS);
const estData = () => modData('estudos', EST_DEFAULTS);
const EXAM_TYPES = ['Prova', 'Entrega', 'Apresentação'];
const byItemId = (list, id) => list.find((x) => x.id === id);

/** Apaga com desfazer; `also` devolve uma função que desfaz o que mais foi mexido junto. */
function removeEst(list, item, label, render, also = null) {
  const idx = list.indexOf(item);
  if (idx < 0) return;
  list.splice(idx, 1);
  const undoAlso = also?.();
  haptic('warning');
  saveState();
  render();
  toastUndo(`"${label}" apagado`, () => {
    list.splice(Math.min(idx, list.length), 0, item);
    undoAlso?.();
    saveState();
    render();
  });
}

/* ---------- matérias: as dos cursos mais as avulsas criadas aqui ---------- */
const allSubjects = () => (state.courses || []).flatMap((c) => (c.subjects || []).map((s) => ({ ...s, course: c })));
const subjectName = (sid) => (sid && (byItemId(allSubjects(), sid) || byItemId(estView().subjects, sid))?.name) || '';
const subjectUsed = (d, sid) => [d.cards, d.exams, d.explains].some((l) => l.some((x) => x.sid === sid));

function subjectField(id, current = '') {
  const d = estView();
  const opt = (s) => `<option value="${esc(s.id)}" ${s.id === current ? 'selected' : ''}>${esc(s.name)}</option>`;
  const own = d.subjects.filter((s) => s.id === current || subjectUsed(d, s.id));
  return `
    <div class="field">
      <label class="label" for="${id}">Matéria</label>
      <select class="select" id="${id}">
        <option value="">Sem matéria</option>
        ${(state.courses || []).filter((c) => c.subjects?.length).map((c) => `<optgroup label="${esc(c.name)}">${c.subjects.map(opt).join('')}</optgroup>`).join('')}
        ${own.length ? `<optgroup label="Outras">${own.map(opt).join('')}</optgroup>` : ''}
        <optgroup label="Criar"><option value="__new">+ Outra matéria</option></optgroup>
      </select>
      <input class="input mt-2 hidden" id="${id}-new" maxlength="60" placeholder="Nome da matéria" aria-label="Nome da matéria">
    </div>`;
}

function bindSubjectField(id) {
  const sel = byId(id);
  sel.addEventListener('change', () => {
    const isNew = sel.value === '__new';
    byId(`${id}-new`).classList.toggle('hidden', !isNew);
    if (isNew) byId(`${id}-new`).focus();
  });
}

/** Matéria escolhida; se for nova, cria (ou reaproveita a que já tem esse nome). */
function readSubject(id) {
  const v = byId(id)?.value || '';
  if (v !== '__new') return v;
  const name = val(`${id}-new`);
  if (!name) return '';
  const d = estData();
  const same = [...allSubjects(), ...d.subjects].find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
  if (same) return same.id;
  const sub = { id: uid('es'), name };
  d.subjects.push(sub);
  return sub.id;
}

/** Matéria apagada do curso não leva junto os cartões e as provas: o nome fica guardado. */
function keepSubjects(subs) {
  const d = estData();
  const kept = subs.filter((s) => subjectUsed(d, s.id)).map(({ id, name }) => ({ id, name }));
  d.subjects.push(...kept);
  return () => { d.subjects = d.subjects.filter((s) => !kept.includes(s)); };
}

/* ---------- provas e entregas ---------- */
const titleOfExam = (e) => examTitle(e, subjectName(e.sid));

function renderReviewCheck(r, withExam) {
  const exam = byItemId(estView().exams, r.examId);
  const late = !r.done && r.date < todayISO();
  return `
    <button type="button" class="est-check" data-action="estudos-review" data-id="${esc(r.id)}" aria-pressed="${!!r.done}">
      <span class="chk ${r.done ? 'on' : ''}" aria-hidden="true">${r.done ? '✓' : ''}</span>
      <span class="est-row-txt">
        <span class="small">${esc(r.title)}</span>
        <span class="tiny muted trunc-1">${[r.date === todayISO() || late ? 'Revisão de hoje' : fmtShortDate(r.date), withExam && exam ? esc(titleOfExam(exam)) : ''].filter(Boolean).join(' · ')}</span>
      </span>
    </button>`;
}

function renderExamRow(e) {
  const today = todayISO();
  const days = daysBetween(today, e.date);
  const reviews = estView().reviews.filter((r) => r.examId === e.id);
  const when = e.done ? fmtShortDate(e.date) : `${days < 0 ? 'prazo foi' : countdownLabel(days)} · ${fmtShortDate(e.date)}${e.time ? ` às ${esc(e.time)}` : ''}`;
  let side;
  if (e.type === 'Entrega' || days <= 0 || e.done) {
    side = `<button type="button" class="est-chk-btn" data-action="estudos-exam-done" data-id="${esc(e.id)}" aria-pressed="${!!e.done}" aria-label="Marcar ${esc(titleOfExam(e))} como feita"><span class="chk ${e.done ? 'on' : ''}" aria-hidden="true">${e.done ? '✓' : ''}</span></button>`;
  } else if (reviews.length) {
    side = `<button type="button" class="btn btn-sm btn-ghost" data-action="studies-sub" data-sub="extras">${reviews.filter((r) => r.done).length}/${reviews.length} revisões</button>`;
  } else {
    side = `<button type="button" class="btn btn-sm btn-cyan" data-action="estudos-split" data-id="${esc(e.id)}">Dividir revisão</button>`;
  }
  return `
    <div class="card est-row">
      <button type="button" class="est-row-main" data-action="estudos-exam-edit" data-id="${esc(e.id)}">
        <span class="small bold est-clamp">${esc(titleOfExam(e))}</span>
        <span class="tiny ${days <= 1 && !e.done ? 'amber' : 'muted'}">${when}</span>
        ${e.topics ? `<span class="tiny muted trunc-1">${esc(splitTopics(e.topics).join(', '))}</span>` : ''}
      </button>
      ${side}
    </div>`;
}

/** Topo da tela: só existe com prova perto ou revisão para hoje. */
function renderNearExam() {
  const today = todayISO();
  const d = estView();
  const near = nearExams(d.exams, today)[0];
  const reviews = reviewsOn(d.reviews, d.exams, today).slice(0, 3);
  if (!near && !reviews.length) return '';
  return `<section class="est-near" aria-label="Prova perto">${near ? renderExamRow(near) : ''}${reviews.map((r) => renderReviewCheck(r, r.examId !== near?.id)).join('')}</section>`;
}

function openExamForm(item, render, defaultSid = '') {
  const d = estData();
  openForm({
    title: item ? 'Editar prova ou entrega' : 'Nova prova ou entrega',
    body: `
      <div class="grid-2 foco-two">
        ${field('Tipo', select('ex-k', EXAM_TYPES, item?.type))}
        ${field('Data', input('ex-d', item?.date, 'type="date"'))}
      </div>
      ${subjectField('ex-s', item?.sid || defaultSid)}
      ${field('O que cai (opcional, um por linha)', `<textarea class="textarea" id="ex-t" rows="3">${esc(item?.topics || '')}</textarea>`)}
      ${field('Hora (opcional)', input('ex-h', item?.time, 'type="time"'), true)}`,
    list: d.exams, item, make: { done: '' }, render,
    read: () => {
      const date = val('ex-d');
      if (!date) return 'Escolha a data.';
      if (item && item.date !== date) {
        const open = d.reviews.filter((r) => r.examId === item.id && !r.done);
        const dates = spreadDates(open.length, date, todayISO());
        open.forEach((r, i) => { r.date = dates[i] || r.date; });
      }
      return { type: val('ex-k'), date, time: val('ex-h'), topics: val('ex-t'), sid: readSubject('ex-s') };
    }
  });
  bindSubjectField('ex-s');
  const del = byId('vg-del');
  if (del) del.onclick = () => {
    closeModal();
    removeEst(d.exams, item, titleOfExam(item), render, () => {
      const gone = d.reviews.filter((r) => r.examId === item.id);
      d.reviews = d.reviews.filter((r) => r.examId !== item.id);
      return () => { d.reviews.push(...gone); };
    });
  };
}

function toggleReview(id) {
  const r = byItemId(estData().reviews, id);
  if (!r) return;
  r.done = r.done ? '' : todayISO();
  if (r.done) markStudyToday();
}

function toggleExam(id) {
  const e = byItemId(estData().exams, id);
  if (e) e.done = e.done ? '' : todayISO();
}

/* ---------- cartões ---------- */
const examSids = (d, today) => nearExams(d.exams, today).filter((e) => e.type !== 'Entrega' && e.sid).map((e) => e.sid);
/** Prova marcada mais próxima da matéria (hoje não conta: o que falta é para depois dela). */
const nextExamDate = (sid) => (sid && openExams(estView().exams, todayISO()).find((e) => e.type !== 'Entrega' && e.sid === sid && e.date > todayISO())?.date) || '';
const todayQueue = (d = estView(), today = todayISO()) => dueQueue(d.cards, today, d.limit, examSids(d, today));
const nCards = (n) => plural(n, 'cartão', 'cartões');

function openQuickCard(sid, render) {
  let made = 0;
  const save = (closing = false) => {
    const front = val('fc-f');
    const back = val('fc-b');
    // Fechou só com a frente: guarda assim mesmo, a resposta é escrita na revisão.
    if (!front || (!back && !closing)) return false;
    estData().cards.push({ id: uid('fc'), ...newCard(todayISO(), { front, back, sid: readSubject('fc-s') }) });
    made++;
    saveState();
    return true;
  };
  openModal('Novo cartão', `
    ${subjectField('fc-s', sid)}
    ${field('Frente', input('fc-f', '', 'autocomplete="off" enterkeyhint="next" placeholder="Pergunta ou palavra"'))}
    ${field('Verso', input('fc-b', '', 'autocomplete="off" enterkeyhint="done" placeholder="Resposta curta"'), true)}
    <div class="tiny muted mt-2" id="fc-n" role="status"></div>`, `
    <button type="button" class="btn btn-ghost" id="fc-many">Colar vários</button>
    <button type="button" class="btn btn-primary" id="fc-save">Salvar e abrir outro</button>`,
  { noAutoFocus: true, onClose: () => { save(true); render(); } });
  bindSubjectField('fc-s');
  const next = () => {
    if (!save()) {
      toast('Preencha a frente e o verso.', 'amber');
      return byId(val('fc-f') ? 'fc-b' : 'fc-f').focus();
    }
    haptic('light');
    playSfx('pop');
    byId('fc-f').value = '';
    byId('fc-b').value = '';
    byId('fc-n').textContent = made === 1 ? '1 cartão criado' : `${made} cartões criados`;
    byId('fc-f').focus();
  };
  byId('fc-save').onclick = next;
  byId('fc-f').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); byId('fc-b').focus(); } };
  byId('fc-b').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
  byId('fc-many').onclick = () => openPasteCards(readSubject('fc-s'), render);
  byId('fc-f')?.focus();
}

function openPasteCards(sid, render) {
  openModal('Colar cartões', `
    ${subjectField('fp-s', sid)}
    ${field('Um por linha: frente ; verso', '<textarea class="textarea" id="fp-t" rows="8" placeholder="Capital da França ; Paris"></textarea>', true)}
    <div class="tiny amber mt-2" id="fp-n" role="status"></div>`,
  '<button type="button" class="btn btn-primary" id="fp-save">Criar cartões</button>', { noAutoFocus: true });
  bindSubjectField('fp-s');
  byId('fp-save').onclick = () => {
    const { ok, rest } = parseCards(byId('fp-t').value);
    if (!ok.length && !rest.length) return toast('Cole pelo menos uma linha.', 'amber');
    if (ok.length) {
      const to = readSubject('fp-s');
      const d = estData();
      const has = new Set(d.cards.filter((c) => c.sid === to).map((c) => `${c.front}\n${c.back}`));
      const fresh = ok.filter((c) => { const k = `${c.front}\n${c.back}`; return !has.has(k) && has.add(k); });
      d.cards.push(...fresh.map((c) => ({ id: uid('fc'), ...newCard(todayISO(), { ...c, sid: to }) })));
      saveState();
      render();
      const dup = ok.length - fresh.length;
      toast(`${nCards(fresh.length)} no baralho${dup ? `, ${dup} já ${dup === 1 ? 'existia' : 'existiam'}` : ''}`, 'emerald');
    }
    if (!rest.length) return closeModal();
    byId('fp-t').value = rest.join('\n');
    byId('fp-n').textContent = `${rest.length === 1 ? 'Falta' : 'Faltam'} frente ou verso ${rest.length === 1 ? 'nesta linha' : 'nestas linhas'}.`;
  };
}

function openCardForm(card, render) {
  const d = estData();
  openForm({
    title: 'Editar cartão',
    body: `
      ${subjectField('fe-s', card.sid)}
      ${field('Frente', `<textarea class="textarea" id="fe-f" rows="2">${esc(card.front)}</textarea>`)}
      ${field('Verso', `<textarea class="textarea" id="fe-b" rows="3">${esc(card.back)}</textarea>`, true)}`,
    list: d.cards, item: card, render,
    read: () => (val('fe-f') ? { front: val('fe-f'), back: val('fe-b'), sid: readSubject('fe-s') } : 'Escreva a frente do cartão.')
  });
  bindSubjectField('fe-s');
  byId('vg-del').onclick = () => { closeModal(); removeEst(d.cards, card, card.front, render); };
}

function openDeck(sid) {
  const cards = estView().cards.filter((c) => c.sid === sid);
  if (!cards.length) return;
  openModal(subjectName(sid) || 'Sem matéria', `
    <div class="list-stack">
      ${cards.map((c) => `
        <button type="button" class="diet-pick-row" data-action="estudos-card-edit" data-id="${esc(c.id)}">
          <span class="est-row-txt"><span class="small bold trunc-1">${esc(c.front)}</span><span class="tiny muted trunc-1">${esc(c.back || 'Sem resposta ainda')}</span></span>
        </button>`).join('')}
    </div>`, `
    <button type="button" class="btn btn-ghost" data-action="estudos-card-add" data-sid="${esc(sid)}">+ Cartão</button>
    <button type="button" class="btn btn-primary" data-action="estudos-train" data-sid="${esc(sid)}">Treinar todos</button>`, { noAutoFocus: true });
}

/* ---------- revisão em tela cheia (usa o modal: voltar, Esc e foco já funcionam) ---------- */
let rev = null;

function startReview(cards, render) {
  if (!cards.length) return toast('Nenhum cartão para agora.');
  openModal('Cartões', '<div class="est-rev" id="est-rev"></div>', '', {
    noAutoFocus: true,
    onClose: () => { if (rev?.seen.size) markStudyToday(); rev = null; saveState(); render(); }
  });
  rev = { queue: cards.map((c) => c.id), total: cards.length, seen: new Set(), misses: {}, flipped: false };
  haptic('light');
  paintReview();
}

function paintReview() {
  const box = byId('est-rev');
  if (!box || !rev) return;
  while (rev.queue.length && !byItemId(estView().cards, rev.queue[0])) { rev.queue.shift(); rev.total--; }
  const card = byItemId(estView().cards, rev.queue[0]);
  if (!card) {
    haptic('success');
    playSfx('complete');
    box.innerHTML = `
      <div class="est-rev-end">
        <div class="sec-title">Pronto por agora</div>
        <p class="small muted">${rev.seen.size === 1 ? '1 cartão revisto' : `${rev.seen.size} cartões revistos`}</p>
        <button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>
      </div>`;
    box.querySelector('button').focus({ preventScroll: true });
    return;
  }
  const done = rev.total - new Set(rev.queue).size;
  const today = todayISO();
  const wait = (g) => { const n = daysBetween(today, gradeCard(card, g, today, nextExamDate(card.sid)).due); return n <= 1 ? 'amanhã' : `${n} dias`; };
  const grade = (g, label, cls) => `<button type="button" class="btn ${cls}" data-action="estudos-grade" data-g="${g}"><span>${label}</span><span class="tiny">${wait(g)}</span></button>`;
  const front = `<span class="tiny muted">${esc(subjectName(card.sid))}</span><span class="est-rev-front">${esc(card.front)}</span>`;
  box.innerHTML = `
    <div class="row" style="gap:10px"><div class="prog flex-1"><i style="width:${Math.round((done / rev.total) * 100)}%"></i></div><span class="tiny mono muted">${done + 1}/${rev.total}</span></div>
    ${rev.flipped
      ? `<div class="est-rev-card">${front}<hr>${card.back ? `<span class="est-rev-back" tabindex="-1">${esc(card.back)}</span>` : '<textarea class="textarea" id="est-rev-ans" rows="4" placeholder="Escreva a resposta com suas palavras" aria-label="Resposta"></textarea>'}</div>`
      : `<button type="button" class="est-rev-card" data-action="estudos-flip">${front}<span class="tiny muted est-rev-hint">Toque para ver a resposta</span></button>`}
    <div class="est-rev-btns" ${rev.flipped ? '' : 'style="visibility:hidden"'}>
      ${grade('errei', 'Errei', 'btn-ghost')}${grade('dificil', 'Difícil', 'btn-ghost')}${grade('bom', 'Bom', 'btn-primary')}
    </div>`;
  (box.querySelector('#est-rev-ans, .est-rev-back') || box.querySelector('.est-rev-card')).focus({ preventScroll: true });
}

function gradeReview(g) {
  const card = rev?.flipped && byItemId(estData().cards, rev.queue[0]);
  if (!card) return;
  const answer = val('est-rev-ans');
  if (answer) card.back = answer;
  Object.assign(card, gradeCard(card, g, todayISO(), nextExamDate(card.sid)));
  rev.seen.add(card.id);
  rev.queue.shift();
  // Errou: volta no fim da fila, no máximo duas vezes. Depois disso, só amanhã.
  if (g === 'errei' && (rev.misses[card.id] = (rev.misses[card.id] || 0) + 1) <= 2) rev.queue.push(card.id);
  rev.flipped = false;
  haptic('light');
  playSfx(g === 'errei' ? 'click' : 'pop');
  saveState();
  paintReview();
}

/* ---------- explicar com suas palavras ---------- */
const openStucks = (x) => (x.stuck || []).filter((s) => !s.card).length;

function openExplain(item, render, preset = {}) {
  const base = item || { sid: '', title: '', text: '', stuck: [], ...preset };
  let cur = item;
  let stuck = [...(base.stuck || [])];
  let timer = null;
  let gone = false;

  const store = (final = false) => {
    clearTimeout(timer);
    if (gone) return;
    const isNew = byId('xp-s')?.value === '__new';
    const data = { title: val('xp-t'), text: byId('xp-x')?.value.trim() || '', stuck, sid: isNew && !final ? (cur?.sid || '') : readSubject('xp-s') };
    if (!cur && !data.text && !stuck.length) return;
    if (!cur) { cur = { id: uid('xp'), date: todayISO() }; estData().explains.unshift(cur); markStudyToday(); }
    Object.assign(cur, data);
    saveState();
  };
  const addStuck = () => {
    const text = val('xp-w');
    if (!text) return;
    stuck.push({ id: uid('tr'), text, card: '' });
    byId('xp-w').value = '';
    store();
    paint();
  };
  const paint = () => {
    byId('xp-l').innerHTML = stuck.map((s) => `
      <div class="est-stuck">
        <span class="small flex-1">${esc(s.text)}</span>
        ${s.card ? '<span class="tiny primary">Virou cartão ✓</span>' : `
          <button type="button" class="btn btn-sm btn-cyan" data-card="${esc(s.id)}">Virar cartão</button>
          <button type="button" class="btn btn-icon" data-off="${esc(s.id)}" aria-label="Tirar ${esc(s.text)}">${icon('x', 14)}</button>`}
      </div>`).join('');
    byId('xp-l').querySelectorAll('[data-card]').forEach((b) => { b.onclick = () => {
      const s = byItemId(stuck, b.dataset.card);
      s.card = uid('fc');
      estData().cards.push({ id: s.card, ...newCard(todayISO(), { front: s.text, back: '', sid: readSubject('xp-s') }) });
      haptic('success');
      playSfx('pop');
      store();
      paint();
    }; });
    byId('xp-l').querySelectorAll('[data-off]').forEach((b) => { b.onclick = () => { stuck = stuck.filter((s) => s.id !== b.dataset.off); store(); paint(); }; });
  };

  openModal('Explique com suas palavras', `
    ${subjectField('xp-s', base.sid)}
    ${field('Assunto', input('xp-t', base.title, 'maxlength="120" placeholder="Ex: Fotossíntese"'))}
    ${field('Como você explicaria para alguém que nunca viu?', `<textarea class="textarea" id="xp-x" rows="6">${esc(base.text)}</textarea>`)}
    <div class="field mb-0">
      <label class="label" for="xp-w">Onde travou?</label>
      <div id="xp-l" class="col" style="gap:6px"></div>
      <div class="row mt-2" style="gap:6px">
        <input class="input flex-1" id="xp-w" autocomplete="off" enterkeyhint="done" placeholder="O que faltou saber">
        <button type="button" class="btn btn-primary" id="xp-add" aria-label="Adicionar">${icon('plus', 16)}</button>
      </div>
    </div>`, `
    ${item ? '<button type="button" class="btn btn-ghost" id="xp-del">Apagar</button>' : ''}
    <button type="button" class="btn btn-primary" data-action="close-modal">Pronto</button>`,
  { noAutoFocus: true, onClose: () => { if (!gone && val('xp-w')) { stuck.push({ id: uid('tr'), text: val('xp-w'), card: '' }); } store(true); render(); } });
  bindSubjectField('xp-s');
  paint();
  ['xp-t', 'xp-x'].forEach((id) => { byId(id).oninput = () => { clearTimeout(timer); timer = setTimeout(store, 700); }; });
  byId('xp-add').onclick = addStuck;
  byId('xp-w').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addStuck(); } };
  if (item) byId('xp-del').onclick = () => {
    gone = true;
    clearTimeout(timer);
    closeModal();
    removeEst(estData().explains, item, item.title || 'Explicação', render);
  };
}

/* ---------- como estudar agora ---------- */
function studySuggestion() {
  const today = todayISO();
  const d = estView();
  const energy = wellnessDay(state, today).energy;
  const sched = getTodayScheduledStudy();
  const open = (s) => (Number(s.completedLessons) || 0) < (Number(s.totalLessons) || 1);
  const planned = sched.subject && byItemId(allSubjects(), sched.subject.id);
  const subject = planned && open(planned) ? planned : (allSubjects().find(open) || planned || null);

  // Prova perto que ainda não teve revisão hoje.
  let exam = null;
  for (const e of nearExams(d.exams, today).filter((x) => x.type !== 'Entrega')) {
    const deck = d.cards.filter((c) => e.sid && c.sid === e.sid);
    const due = deck.filter((c) => c.due <= today && c.last !== today);
    const did = deck.some((c) => c.last === today) || d.explains.some((x) => x.sid === e.sid && x.date === today);
    if (did && !due.length) continue;
    exam = { ref: e, title: titleOfExam(e), sid: e.sid, days: daysBetween(today, e.date), deck: due.length ? due : deck, cards: deck.length };
    break;
  }
  const queue = todayQueue(d, today);
  const tip = suggestStudy({ tired: !!state.ui.lowBattery || (energy > 0 && energy <= 2), exam, due: queue.length, subject: subject && { name: subject.name, unfinished: open(subject) } });
  return { ...tip, exam, queue, subject };
}

function startSuggestion(render) {
  const { kind, exam, queue, subject } = studySuggestion();
  if (kind === 'cartoes-prova') return startReview(exam.deck.slice(0, 30), render);
  if (kind === 'cartoes') return startReview(queue, render);
  if (kind === 'explicar') return openExplain(null, render, { sid: exam.sid, title: splitTopics(exam.ref.topics)[0] || '' });
  const base = { courseId: subject?.course.id || '', subjectId: subject?.id || '' };
  const [step] = buildStudySteps({ ...base, mode: 'pomodoro' });
  const steps = kind === 'curto' ? [{ ...step, badge: 'Só 10 minutos', durationSec: 600 }]
    : kind === 'ler' ? [{ ...step, badge: 'Ler', durationSec: 900 }, { ...step, id: 'st_explica', badge: 'Explicar', title: 'Feche o material e explique em voz alta', subtitle: subject.name, durationSec: 300 }]
      : [{ ...step, badge: 'Bloco de Foco' }];
  haptic('medium');
  startCustomSession({ mode: 'study', refId: base.courseId || 'free', title: subject?.name || 'Foco', steps });
}

/* ---------- blocos fechados da tela principal ---------- */
const estBlock = (title, summary, body) => `
  <details class="vida-details est-block">
    <summary><span class="label mb-0">${title}</span><span class="tiny muted trunc-1 est-sum">${summary}</span></summary>
    <div class="col mt-2" style="gap:8px">${body}</div>
  </details>`;

/** Curso de cada dia: é o que aparece como "Estudos de hoje" na tela inicial. */
function renderWeek() {
  const courses = state.courses || [];
  if (!courses.length) return estBlock('Semana', 'sem curso', `<div>${addBtn('course-add', 'Curso')}</div>`);
  const off = (d) => getTodayScheduledStudy(d).isOff;
  const days = DAYS_PT.filter((d) => !off(d)).length;
  return estBlock('Semana', days ? `${plural(days, 'dia', 'dias')} de estudo` : 'sem dias de estudo', DAYS_PT.map((d) => {
    const cur = off(d) ? 'off' : state.studyWeekSchedule?.[d]?.courseId || '';
    const opt = (id, label) => `<option value="${esc(id)}" ${id === cur ? 'selected' : ''}>${esc(label)}</option>`;
    return `
      <label class="row est-day"><span class="small">${d}</span>
        <select class="select flex-1" data-action="study-sched-course" data-day="${d}" aria-label="Estudo de ${d}">
          ${opt('', `Automático (${courses[0].name})`)}${courses.map((c) => opt(c.id, c.name)).join('')}${opt('off', 'Folga')}
        </select></label>`;
  }).join(''));
}

function renderStudyBlocks() {
  const today = todayISO();
  const d = estView();
  const exams = openExams(d.exams, today);
  const openIds = new Set(exams.map((e) => e.id));
  const past = d.exams.filter((e) => !openIds.has(e.id)).sort((a, b) => b.date.localeCompare(a.date));
  const queue = todayQueue(d, today);
  const decks = [...new Set(d.cards.map((c) => c.sid))]
    .map((sid) => ({ sid, name: subjectName(sid) || 'Sem matéria', total: d.cards.filter((c) => c.sid === sid).length, now: queue.filter((c) => c.sid === sid).length }))
    .sort((a, b) => b.now - a.now || a.name.localeCompare(b.name));
  const stucks = d.explains.reduce((n, x) => n + openStucks(x), 0);
  const nextDays = exams[0] && daysBetween(today, exams[0].date);

  return `
    <section class="panel est-blocks">
      ${estBlock('Provas e entregas', exams[0] ? `${esc(subjectName(exams[0].sid) || exams[0].type)} ${nextDays < 0 ? 'em aberto' : countdownLabel(nextDays)}` : 'nenhuma', `
        ${exams.map(renderExamRow).join('')}
        ${past.length ? `<details class="vida-details"><summary><span class="tiny muted">Anteriores</span><span class="tiny muted est-sum">${past.length}</span></summary><div class="col mt-2" style="gap:8px">${past.slice(0, 20).map(renderExamRow).join('')}</div></details>` : ''}
        <div>${addBtn('estudos-exam-add', 'Prova ou entrega')}</div>`)}
      ${estBlock('Cartões', d.cards.length ? (queue.length ? `${queue.length} para hoje` : `${nCards(d.cards.length)}, em dia`) : 'nenhum', `
        ${decks.map((k) => `
          <div class="card est-row">
            <button type="button" class="est-row-main" data-action="estudos-deck" data-sid="${esc(k.sid)}">
              <span class="small bold est-clamp">${esc(k.name)}</span><span class="tiny muted">${nCards(k.total)}</span>
            </button>
            ${k.now ? `<button type="button" class="btn btn-sm btn-cyan" data-action="estudos-review-deck" data-sid="${esc(k.sid)}">Revisar ${k.now}</button>` : '<span class="tiny muted">em dia</span>'}
          </div>`).join('')}
        <div class="between" style="gap:8px">
          ${addBtn('estudos-card-add', 'Cartão')}
          ${d.cards.length ? `<select class="select est-limit" data-action="estudos-limit" aria-label="Máximo de cartões por dia">${[10, 20, 30, 50].map((n) => `<option value="${n}" ${n === Number(d.limit) ? 'selected' : ''}>até ${n} por dia</option>`).join('')}</select>` : ''}
        </div>`)}
      ${estBlock('Explicar com suas palavras', stucks ? `${stucks} ${stucks === 1 ? 'dúvida' : 'dúvidas'}` : (d.explains.length || 'nenhuma'), `
        ${d.explains.map((x) => `
          <button type="button" class="card est-row est-row-main" data-action="estudos-explain" data-id="${esc(x.id)}">
            <span class="small bold est-clamp">${esc(x.title || x.text.slice(0, 60) || 'Explicação')}</span>
            <span class="tiny muted">${[esc(subjectName(x.sid)), openStucks(x) ? `${openStucks(x)} para virar cartão` : fmtShortDate(x.date)].filter(Boolean).join(' · ')}</span>
          </button>`).join('')}
        <div>${addBtn('estudos-explain', 'Explicação')}</div>`)}
      ${renderWeek()}
    </section>`;
}

/* ---------- dentro de Cursos: leituras por conteúdo e cursos que quero fazer ---------- */
function renderCourseTopics(course) {
  const sids = (course.subjects || []).map((s) => s.id);
  if (!sids.length) return '';
  const topics = estView().topics.filter((t) => sids.includes(t.sid)).sort((a, b) => sids.indexOf(a.sid) - sids.indexOf(b.sid));
  const chip = (t, key, label) => `<button type="button" class="btn btn-sm ${t[key] ? 'btn-cyan' : 'btn-ghost'}" data-action="estudos-topic-mark" data-id="${esc(t.id)}" data-k="${key}" aria-pressed="${!!t[key]}">${label}${t[key] ? ' ✓' : ''}</button>`;
  return `<div class="mt-3">${estBlock('Leituras e resumos', topics.length ? `${topics.filter((t) => t.read).length} de ${topics.length} lidos, ${topics.filter((t) => t.sum).length} resumidos` : 'nenhum conteúdo', `
    ${topics.map((t) => `
      <div class="card est-row">
        <button type="button" class="est-row-main" data-action="estudos-topic-edit" data-id="${esc(t.id)}"><span class="small bold est-clamp">${esc(t.title)}</span><span class="tiny muted trunc-1">${esc(subjectName(t.sid))}</span></button>
        <span class="est-marks">${chip(t, 'read', 'Li')}${chip(t, 'sum', 'Resumi')}</span>
      </div>`).join('')}
    <div><button type="button" class="btn btn-sm btn-primary" data-action="estudos-topic-add" data-cid="${esc(course.id)}">+ Conteúdo</button></div>`)}</div>`;
}

const courseSubjectSelect = (course, current) => `<select class="select" id="tp-s">${course.subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === current ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;

function openTopicsForm(course, render) {
  openModal('Novos conteúdos', `
    ${field('Conteúdos, um por linha', '<textarea class="textarea" id="tp-t" rows="5"></textarea>')}
    ${field('Matéria', courseSubjectSelect(course, ''), true)}`, '<button type="button" class="btn btn-primary" id="tp-save">Salvar</button>');
  byId('tp-save').onclick = () => {
    const lines = val('tp-t').split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return toast('Escreva pelo menos um conteúdo.', 'amber');
    estData().topics.push(...lines.map((title) => ({ id: uid('tp'), sid: byId('tp-s').value, title, read: false, sum: false })));
    saveState();
    closeModal();
    render();
  };
}

function openTopicForm(topic, render) {
  const course = byItemId(allSubjects(), topic?.sid)?.course;
  if (!course) return;
  openForm({
    title: 'Editar conteúdo',
    body: `${field('Conteúdo', input('tp-n', topic.title))}${field('Matéria', courseSubjectSelect(course, topic.sid), true)}`,
    list: estData().topics, item: topic, render,
    read: () => (val('tp-n') ? { title: val('tp-n'), sid: byId('tp-s').value } : 'Escreva o conteúdo.')
  });
}

function renderWishes() {
  const wish = estView().wish;
  return `<div class="mt-3">${estBlock('Quero fazer', wish.length || 'nenhum', `
    ${wish.map((w) => {
      const href = safeHref(w.url);
      return `
      <div class="card est-row">
        <button type="button" class="est-row-main" data-action="estudos-wish-edit" data-id="${esc(w.id)}"><span class="small bold est-clamp">${esc(w.title)}</span></button>
        ${href ? `<a class="btn btn-sm btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir link de ${esc(w.title)}">Ver ↗</a>` : ''}
        <button type="button" class="btn btn-sm btn-cyan" data-action="estudos-wish-start" data-id="${esc(w.id)}">Começar</button>
      </div>`;
    }).join('')}
    <div>${addBtn('estudos-wish-edit', 'Curso para depois')}</div>`)}</div>`;
}

function openWishForm(item, render) {
  openForm({
    title: item ? 'Editar curso' : 'Curso que quero fazer',
    body: `${field('Curso', input('ws-n', item?.title))}${field('Link (opcional)', input('ws-u', item?.url, 'inputmode="url" placeholder="https://..."'), true)}`,
    list: estData().wish, item, make: {}, render,
    read: () => {
      if (!val('ws-n')) return 'Dê um nome para o curso.';
      if (val('ws-u') && !safeHref(val('ws-u'))) return 'Confira o link.';
      return { title: val('ws-n'), url: val('ws-u') };
    }
  });
}

const estReviewDeck = (sid) => todayQueue().filter((c) => c.sid === sid);

const EST_ACTIONS = {
  'estudos-now': (_, render) => startSuggestion(render),
  'estudos-exam-add': (el, render) => openExamForm(null, render, el.dataset.sid || ''),
  'estudos-exam-edit': (el, render) => { const e = byItemId(estData().exams, el.dataset.id); if (e) openExamForm(e, render); },
  'estudos-exam-done': (el, render) => {
    const e = byItemId(estData().exams, el.dataset.id);
    if (!e) return;
    toggleExam(e.id);
    haptic('light');
    playSfx(e.done ? 'check' : 'uncheck');
    saveState();
    render();
    if (e.done) toastUndo(`"${titleOfExam(e)}" feita`, () => { e.done = ''; saveState(); render(); });
  },
  'estudos-split': (el, render) => {
    const d = estData();
    const e = byItemId(d.exams, el.dataset.id);
    if (!e || d.reviews.some((r) => r.examId === e.id)) return;
    const made = planReviews(e, todayISO()).map((r) => ({ id: uid('rv'), examId: e.id, done: '', ...r }));
    if (!made.length) return;
    d.reviews.push(...made);
    haptic('success');
    playSfx('pop');
    saveState();
    render();
    toastUndo(`${plural(made.length, 'revisão criada', 'revisões criadas')} até a véspera`, () => {
      const ids = new Set(made.map((r) => r.id));
      d.reviews = d.reviews.filter((r) => !ids.has(r.id));
      saveState();
      render();
    });
  },
  'estudos-review': (el, render) => {
    toggleReview(el.dataset.id);
    haptic('light');
    playSfx('check');
    saveState();
    render();
  },
  'estudos-review-del': (el, render) => {
    const list = estData().reviews;
    const r = byItemId(list, el.dataset.id);
    if (r) removeEst(list, r, r.title, render);
  },
  'estudos-card-add': (el, render) => openQuickCard(el.dataset.sid || examSids(estView(), todayISO())[0] || getTodayScheduledStudy().subject?.id || '', render),
  'estudos-card-edit': (el, render) => { const c = byItemId(estData().cards, el.dataset.id); if (c) openCardForm(c, render); },
  'estudos-deck': (el) => openDeck(el.dataset.sid),
  'estudos-review-deck': (el, render) => startReview(estReviewDeck(el.dataset.sid), render),
  'estudos-train': (el, render) => startReview(estView().cards.filter((c) => c.sid === el.dataset.sid), render),
  'estudos-flip': () => { if (rev) { rev.flipped = true; playSfx('click'); paintReview(); } },
  'estudos-grade': (el) => gradeReview(el.dataset.g),
  'estudos-explain': (el, render) => openExplain(el.dataset.id ? byItemId(estData().explains, el.dataset.id) : null, render),
  'estudos-topic-add': (el, render) => { const c = findCourse(el.dataset.cid); if (c?.subjects?.length) openTopicsForm(c, render); },
  'estudos-topic-edit': (el, render) => openTopicForm(byItemId(estData().topics, el.dataset.id), render),
  'estudos-topic-mark': (el, render) => {
    const t = byItemId(estData().topics, el.dataset.id);
    if (!t) return;
    const key = el.dataset.k === 'sum' ? 'sum' : 'read';
    t[key] = !t[key];
    if (t[key]) markStudyToday();
    haptic('light');
    playSfx(t[key] ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'estudos-wish-edit': (el, render) => openWishForm(el.dataset.id ? byItemId(estData().wish, el.dataset.id) : null, render),
  'estudos-wish-start': (el, render) => {
    const d = estData();
    const w = byItemId(d.wish, el.dataset.id);
    if (!w) return;
    const at = d.wish.indexOf(w);
    const course = { id: uid('crs'), name: w.title, category: 'Curso', schedule: '', driveUrl: '', platformUrl: w.url || '', notes: '', subjects: [] };
    d.wish.splice(at, 1);
    state.courses.push(course);
    haptic('success');
    saveState();
    render();
    toastUndo(`"${w.title}" foi para os seus cursos`, () => {
      state.courses = state.courses.filter((c) => c !== course);
      d.wish.splice(at, 0, w);
      saveState();
      render();
    });
  }
};

/** O que Estudos leva para a tela inicial e para a Agenda. A tela em si é a aba 03, por isso não há `render`. */
export const estudosModule = {
  id: 'estudos',
  label: 'Estudos',
  ico: 'book',
  today: (iso) => {
    const d = estView();
    const out = [];
    const add = (list, single, many) => {
      if (list.length === 1) out.push(single(list[0]));
      else if (list.length) {
        const n = list.filter((x) => x.done).length;
        out.push({ ...many, sub: `${n}/${list.length}`, part: n / list.length, done: n === list.length, open: true, tab: '03' });
      }
    };
    const open = new Set(openExams(d.exams, iso).map((e) => e.id));
    add(d.exams.filter((e) => e.date <= iso && (e.done ? e.done === iso : open.has(e.id))),
      (e) => ({ id: `exam:${e.id}`, title: titleOfExam(e), sub: e.date < iso ? `prazo foi ${fmtShortDate(e.date)}` : `hoje${e.time ? ` às ${e.time}` : ''}`, done: !!e.done, open: false }),
      { id: 'exams', title: 'Provas e entregas' });
    add(reviewsOn(d.reviews, d.exams, iso),
      (r) => ({ id: `rev:${r.id}`, title: `Revisar: ${r.title}`, sub: titleOfExam(byItemId(d.exams, r.examId) || { type: 'Prova' }), done: !!r.done, open: false }),
      { id: 'reviews', title: 'Revisões para a prova' });
    const left = todayQueue(d, iso).length;
    const did = reviewedToday(d.cards, iso);
    if (left || did) out.push({ id: 'cards', title: 'Revisar cartões', sub: `${did}/${did + left}`, part: did / (did + left), done: !left, open: true, tab: '03' });
    return out;
  },
  toggle: (id) => {
    const [kind, ref] = String(id).split(':');
    if (kind === 'exam') toggleExam(ref);
    if (kind === 'rev') toggleReview(ref);
  },
  agenda: (iso, days) => openExams(estView().exams, iso)
    .filter((e) => daysBetween(iso, e.date) <= days)
    .map((e) => ({ id: e.id, date: e.date, time: e.time || '', title: titleOfExam(e), remind: true, tab: '03' }))
};

/* -------------------- EVENTOS -------------------- */
const findCourse = (id) => state.courses.find(c => c.id === id);

const CLICK_ACTIONS = {
  'pomo-routine-tpl': (el, render) => {
    const tpl = POMO_ROUTINE_TEMPLATES.find((t) => t.id === el.dataset.id);
    if (!tpl) return;
    savePomoRoutineSteps(tpl.steps.map((s) => ({ ...s, id: uid('pr') })));
    haptic('light');
    playSfx('pop');
    render();
    toast(`Modelo "${tpl.label}" aplicado.`, 'emerald');
  },
  'pomo-routine-step-add': (_, render) => openPomoRoutineStepModal(null, render),
  'pomo-routine-step-edit': (el, render) => {
    const step = getPomoRoutineSteps().find((s) => s.id === el.dataset.id);
    if (step) openPomoRoutineStepModal(step, render);
  },
  'pomo-routine-start': () => {
    const steps = getPomoRoutineSteps();
    if (!steps.length) return toast('Adicione pelo menos um bloco na rotina Pomodoro.', 'amber');
    playSfx('timer_start');
    startCustomSession({
      mode: 'study',
      refId: 'pomo_routine',
      title: 'Rotina Pomodoro',
      steps: steps.map((s) => ({
        id: s.id,
        kind: s.isBreak ? 'break' : 'study',
        badge: s.isBreak ? 'Pausa' : 'Foco',
        title: s.title,
        durationSec: Math.max(60, (Number(s.minutes) || 25) * 60)
      }))
    });
  },
  'pomo-config': (_, render) => {
    playSfx('panel_open');
    openPomoConfigModal(render);
  },
  'pomo-toggle': (_, render) => {
    if (pomo.running) {
      pomo.remainingSec = getPomoRemainingSec();
      pomo.running = false;
      pomo.endAt = 0;
      stopPomoInterval();
      playSfx('toggle_off');
      haptic('light');
    } else {
      if (pomo.remainingSec <= 0) {
        const meta = getPomoPhaseMeta();
        pomo.totalSec = meta.minutes * 60;
        pomo.remainingSec = meta.minutes * 60;
      }
      pomo.running = true;
      pomo.endAt = Date.now() + pomo.remainingSec * 1000;
      playSfx('timer_start');
      haptic('medium');
      ensurePomoTicker(render);
    }
    savePomo();
    render();
  },
  'pomo-reset': (_, render) => {
    setPomoPhase(pomo.phase, true);
    savePomo();
    haptic('light');
    render();
  },
  'pomo-skip': (_, render) => {
    const meta = getPomoPhaseMeta();
    setPomoPhase(!meta.isBreak ? 'short' : lastFocusPhase(), true);
    savePomo();
    haptic('light');
    render();
  },
  'studies-sub': (el, render) => {
    state.subTabs.studies = el.dataset.sub;
    saveState();
    render();
  },
  'course-open': (el, render) => {
    state.ui.activeCourseId = el.dataset.id;
    saveState();
    render();
  },
  'course-back': (_, render) => {
    state.ui.activeCourseId = '';
    saveState();
    render();
  },
  'course-add': (_, render) => openCourseModal(null, render),
  'course-edit': (el, render) => openCourseModal(findCourse(el.dataset.id), render),
  'course-study': (el) => {
    const course = findCourse(el.dataset.id);
    const subject = course && nextSubject(course);
    if (!subject) return;
    const [step] = buildStudySteps({ courseId: course.id, subjectId: subject.id, mode: 'pomodoro' });
    haptic('medium');
    startCustomSession({ mode: 'study', refId: course.id, title: subject.name, steps: [{ ...step, badge: 'Foco, 25 min' }] });
  },
  'subject-add': (el, render) => {
    const course = findCourse(el.dataset.cid);
    if (course) openSubjectModal(course, null, render);
  },
  'subject-edit': (el, render) => {
    const course = findCourse(el.dataset.cid);
    const subject = course?.subjects.find(s => s.id === el.dataset.sid);
    if (course && subject) openSubjectModal(course, subject, render);
  },
  'subject-del': (el, render) => {
    const course = findCourse(el.dataset.cid);
    if (!course) return;
    const idx = course.subjects.findIndex(s => s.id === el.dataset.sid);
    if (idx < 0) return;
    const [removed] = course.subjects.splice(idx, 1);
    const undoKeep = keepSubjects([removed]);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removida`, () => {
      course.subjects.splice(Math.min(idx, course.subjects.length), 0, removed);
      undoKeep();
      saveState();
      render();
    });
  },
  'subject-step': (el, render) => {
    const course = findCourse(el.dataset.cid);
    const subject = course?.subjects.find(s => s.id === el.dataset.sid);
    if (!subject) return;
    const delta = Number(el.dataset.delta) || 0;
    const tot = Math.max(1, Number(subject.totalLessons) || 1);
    const prev = Number(subject.completedLessons) || 0;
    subject.completedLessons = Math.max(0, Math.min(tot, prev + delta));
    if (delta > 0) {
      markStudyToday();
      if (subject.completedLessons >= tot && prev < tot) {
        safeBeep(860, 0.2);
        const courseStats = getCourseStats(course);
        toast(
          courseStats.completed
            ? `Curso "${course.name}" concluído!`
            : `"${subject.name}" concluída!`,
          'emerald'
        );
      }
    }
    saveState();
    render();
  },
  'subject-master': (el, render) => {
    const course = findCourse(el.dataset.cid);
    const subject = course?.subjects.find(s => s.id === el.dataset.sid);
    if (!subject) return;
    subject.completedLessons = Math.max(1, Number(subject.totalLessons) || 1);
    markStudyToday();
    safeBeep(860, 0.2);
    saveState();
    render();
    const courseStats = getCourseStats(course);
    toast(
      courseStats.completed ? `Curso "${course.name}" concluído!` : `"${subject.name}" concluída!`,
      'emerald'
    );
  },
  'hobby-add': (_, render) => openHobbyModal(null, render),
  'hobby-edit': (el, render) => openHobbyModal(state.hobbies.find(x => x.id === el.dataset.id), render),
  'hobby-del': (el, render) => {
    const idx = state.hobbies.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.hobbies.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removido`, () => {
      state.hobbies.splice(Math.min(idx, state.hobbies.length), 0, removed);
      saveState();
      render();
    });
  },
  'hobby-log-min': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (!hobby) return;
    const mins = Number(el.dataset.min) || 15;
    hobby.totalMinutes = (Number(hobby.totalMinutes) || 0) + mins;
    hobby.practiceDates = hobby.practiceDates || [];
    const today = todayISO();
    if (!hobby.practiceDates.includes(today)) hobby.practiceDates.push(today);
    markStudyToday();
    safeBeep(720, 0.1);
    saveState();
    render();
    toast(`+${mins} min em ${hobby.name}!`, 'emerald');
  },
  'hobby-timer': (el, render) => {
    const hobby = state.hobbies.find(x => x.id === el.dataset.id);
    if (hobby) openHobbyTimerModal(hobby, render);
  },
  'extra-toggle': (el, render) => {
    const extra = state.extraStudies.find(x => x.id === el.dataset.id);
    if (!extra) return;
    extra.done = !extra.done;
    if (extra.done) markStudyToday();
    saveState();
    render();
  },
  'extra-add': (_, render) => openExtraModal(null, render),
  'extra-edit': (el, render) => openExtraModal(state.extraStudies.find(x => x.id === el.dataset.id), render),
  'study-open-session': (el) => openStudySessionModal(el?.dataset?.cid || ''),
  'extra-del': (el, render) => {
    const idx = state.extraStudies.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.extraStudies.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      state.extraStudies.splice(Math.min(idx, state.extraStudies.length), 0, removed);
      saveState();
      render();
    });
  }
};

export function handleEstudosClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render) || dispatchAction(EST_ACTIONS, act, el, render);
}

export function handleEstudosChange(act, el, render) {
  if (act === 'estudos-limit') {
    estData().limit = Number(el.value) || DAILY_LIMIT;
    saveState();
    render();
    return true;
  }
  if (act === 'study-sched-course') {
    const { day } = el.dataset;
    state.studyWeekSchedule = state.studyWeekSchedule || {};
    const cur = { minutes: 25, mode: 'pomodoro', ...state.studyWeekSchedule[day], courseId: el.value, subjectId: '' };
    if (el.value === 'off') cur.mode = 'off';
    else if (cur.mode === 'off') Object.assign(cur, { mode: 'pomodoro', minutes: 25 });
    state.studyWeekSchedule[day] = cur;
    saveState();
    playSfx('click');
    render();
    return true;
  }
  return false;
}
