import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { startCustomSession } from '../services/session.js';
import { renderSwipeRow } from '../services/swipe.js';
import { renderBodyStreakWidget } from './dados.js';
import { healthShell, healthSub, healthTool, heroRow } from './healthShell.js';

function markMindToday() {
  const today = todayISO();
  state.tracker.history[today] = state.tracker.history[today] || {
    water: state.tracker.waterBlocks,
    routines: 0,
    meds: 0,
    meals: 0,
    workout: state.tracker.workoutDoneDate === today,
    study: false
  };
  state.tracker.history[today].mind = true;
  saveState({ notify: false });
}

const ORB_PALETTES = [
  { glow: '#3ee8c0', ring: '#2dd4bf', bg: 'rgba(62, 232, 192, 0.16)' },
  { glow: '#38bdf8', ring: '#60a5fa', bg: 'rgba(56, 189, 248, 0.16)' },
  { glow: '#c084fc', ring: '#a855f7', bg: 'rgba(192, 132, 252, 0.16)' },
  { glow: '#fbbf24', ring: '#f59e0b', bg: 'rgba(251, 191, 36, 0.15)' },
  { glow: '#fb7185', ring: '#f43f5e', bg: 'rgba(251, 113, 133, 0.15)' }
];

/** Quanto tempo respirar: 0 usa os ciclos de cada prática; 5 e 10 calculam os ciclos sozinhos. */
const BREATH_TIMES = [[0, 'Curta'], [5, '5 min'], [10, '10 min']];
const breathMin = () => (BREATH_TIMES.some(([m]) => m === state.ui.breathMin) ? state.ui.breathMin : 0);
const beatsOf = (pat) => [pat.inhale, pat.hold1, pat.exhale, pat.hold2].map(Number).filter((n) => n > 0);
function breathCycles(pat) {
  const beat = beatsOf(pat).reduce((a, b) => a + b, 0);
  return breathMin() && beat ? Math.max(1, Math.round((breathMin() * 60) / beat)) : pat.cycles;
}

/* -------------------- SUB-TELA: CONTEÚDOS / REFERÊNCIAS -------------------- */
function renderVideosScreen() {
  const links = state.workout?.mind?.meditationLinks || [];
  return `
    <section class="panel page-mind-calm">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px">
          <button type="button" class="btn btn-icon" data-action="mind-view-home" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div class="sec-title">Conteúdos</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="mind-video-add">+ Conteúdo</button>
      </div>

      <div class="list-stack">
        ${links.map(item => renderSwipeRow({
          id: item.id,
          titleHtml: esc(item.title),
          metaHtml: item.durationMin ? `${item.durationMin} min` : 'Link',
          trailingHtml: `<a class="btn btn-xs btn-cyan" href="${esc(safeHref(item.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>`,
          leftActions: [
            { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'mind-video-edit', attrs: { id: item.id } },
            { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'mind-video-del', attrs: { id: item.id } }
          ]
        })).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum conteúdo salvo</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="mind-video-add">+ Adicionar referência</button>
          </div>
        `}
      </div>
    </section>
  `;
}

/** Prática sugerida pela hora: manhã ativa, tarde com foco, noite para acalmar e dormir. */
const SUGGEST_BY_HOUR = [
  [5, 11, 'manhã', /energ|foco|clar|despert/i],
  [11, 17, 'tarde', /foco|clar|calm|alív|aliv/i],
  [17, 21, 'fim do dia', /calm|alív|aliv|relax/i],
  [21, 29, 'noite', /sono|dorm|4.?7.?8|relax/i]
];
function suggestedPractice(patterns, hour = new Date().getHours()) {
  const h = hour < 5 ? hour + 24 : hour;
  const [, , when, re] = SUGGEST_BY_HOUR.find(([a, b]) => h >= a && h < b) || SUGGEST_BY_HOUR[0];
  const pat = patterns.find((p) => re.test(p.name || '')) || patterns[0] || null;
  return { pat, when };
}

/** Hero: a sessão sugerida para agora, com o tempo de respiração ao lado. */
function renderMindHero(patterns) {
  const { pat, when } = suggestedPractice(patterns);
  const beats = pat ? beatsOf(pat) : [];
  const min = pat ? Math.max(1, Math.round((beats.reduce((a, b) => a + b, 0) * breathCycles(pat)) / 60)) : 0;
  const pal = ORB_PALETTES[pat ? (patterns.indexOf(pat) + 1) % ORB_PALETTES.length : 0];
  return `
    <div class="mind-hero" style="--orb-glow:${pal.glow};--orb-ring:${pal.ring};--orb-bg:${pal.bg}">
      ${heroRow({
        kicker: `Sugerida · ${when}`,
        title: pat ? esc(pat.name) : 'Meditação Livre',
        meta: pat ? `<span class="mono">${beats.join('·')} · ${min} min</span>` : '<span class="mono">no seu ritmo, sem hora</span>',
        action: pat
          ? `<button type="button" class="calm-orb-cta hh-cta" data-action="mind-start-breath" data-id="${esc(pat.id)}">${icon('play', 11)} Respirar</button>`
          : `<button type="button" class="calm-orb-cta hh-cta" data-action="mind-start-free">${icon('play', 11)} Iniciar</button>`,
        cls: 'mind-hero-row'
      })}
      ${patterns.length ? `<div class="mind-times" role="group" aria-label="Tempo de respiração">${BREATH_TIMES.map(([m, label]) => `<button type="button" class="notes-tag-pill ${breathMin() === m ? 'active' : ''}" data-action="mind-time" data-min="${m}" aria-pressed="${breathMin() === m}">${label}</button>`).join('')}</div>` : ''}
    </div>`;
}

/* -------------------- HUB PRINCIPAL DE MENTE (ESTILO CALM: ESFERAS) -------------------- */
export function renderMente() {
  if (state.ui.mindView === 'videos') {
    return healthSub('mente', renderVideosScreen());
  }

  const mind = state.workout?.mind || { breathingPatterns: [], meditationLinks: [] };
  const patterns = mind.breathingPatterns || [];
  const links = mind.meditationLinks || [];
  const editMode = !!state.ui.mindEditMode;

  const grid = `
      <!-- Todas as práticas à vista (1ª = Meditação Livre) -->
      <div class="calm-grid ${patterns.length + 1 > 6 ? `cols-3 rest-${(patterns.length + 1) % 3}` : ''}" role="region" aria-label="Práticas de respiração e meditação">
        <!-- Esfera 1: Meditação Livre -->
        <div class="calm-slide">
          <button
            type="button"
            class="calm-orb-card"
            style="--orb-glow:${ORB_PALETTES[0].glow};--orb-ring:${ORB_PALETTES[0].ring};--orb-bg:${ORB_PALETTES[0].bg}"
            data-action="mind-start-free"
          >
            <div class="calm-orb-visual" aria-hidden="true">
              <span class="calm-orb-ring outer"></span>
              <span class="calm-orb-ring inner"></span>
              <span class="calm-orb-core">
                <span class="mono bold" style="font-size:13px">LIVRE</span>
                <span class="tiny dim mono">sem hora</span>
              </span>
            </div>
            <div class="calm-orb-name">Meditação Livre</div>
            ${!editMode ? `<span class="calm-orb-cta">${icon('play', 12)} Iniciar</span>` : ''}
          </button>
        </div>

        <!-- Demais Esferas: Respirações -->
        ${patterns.map((pat, idx) => {
          const pal = ORB_PALETTES[(idx + 1) % ORB_PALETTES.length];
          // Pausa de zero segundo não aparece: "5·5" em vez de "5·0·5".
          const beats = beatsOf(pat);
          const min = Math.max(1, Math.round((beats.reduce((a, b) => a + b, 0) * breathCycles(pat)) / 60));
          return `
            <div class="calm-slide">
              <div class="calm-orb-wrap">
                <button
                  type="button"
                  class="calm-orb-card"
                  style="--orb-glow:${pal.glow};--orb-ring:${pal.ring};--orb-bg:${pal.bg}"
                  data-action="mind-start-breath"
                  data-id="${esc(pat.id)}"
                >
                  <div class="calm-orb-visual" aria-hidden="true">
                    <span class="calm-orb-ring outer"></span>
                    <span class="calm-orb-ring inner"></span>
                    <span class="calm-orb-core">
                      <span class="mono bold" style="font-size:16px;font-variant-numeric:tabular-nums">${beats.join('·')}</span>
                      <span class="tiny dim mono">${min} min</span>
                    </span>
                  </div>
                  <div class="calm-orb-name">${esc(pat.name)}</div>
                  ${!editMode ? `<span class="calm-orb-cta">${icon('play', 12)} Respirar</span>` : ''}
                </button>
                ${editMode ? `
                  <div class="calm-orb-tools">
                    <button type="button" class="btn btn-icon" data-action="mind-breath-edit" data-id="${esc(pat.id)}" aria-label="Editar">${icon('edit', 13)}</button>
                    <button type="button" class="btn btn-icon danger" data-action="mind-breath-del" data-id="${esc(pat.id)}" aria-label="Apagar">${icon('trash', 13)}</button>
                  </div>
                ` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>`;

  return healthShell({
    id: 'mente',
    title: 'Mente',
    cls: 'page-mind-calm',
    primary: editMode ? '<button type="button" class="btn btn-xs btn-primary" data-action="mind-breath-add">+ Respiração</button>' : '',
    tool: healthTool({ action: 'mind-toggle-edit', pressed: editMode }),
    hero: editMode ? '' : renderMindHero(patterns),
    body: grid,
    dock: [
      { ico: 'play', label: 'Livre', tone: 'teal', attrs: 'data-action="mind-start-free"', hint: 'Meditação livre, sem hora' },
      { ico: 'link', label: 'Conteúdos', tone: 'sky', attrs: 'data-action="mind-view-videos"', hint: links.length ? `${links.length} salvos` : 'Links e referências' },
      { ico: 'plus', label: 'Nova', tone: 'violet', attrs: 'data-action="mind-breath-add"', hint: 'Nova respiração' }
    ],
    streak: renderBodyStreakWidget('mind')
  });
}

/* -------------------- MODAIS DE MENTE -------------------- */
function openMindBreathingModal(pat, render) {
  openModal(
    pat ? 'Editar Respiração' : 'Nova Respiração',
    `
      <div class="field"><label class="label">Nome</label><input class="input" id="fb-n" value="${esc(pat?.name || '')}" placeholder="Ex: Box Breathing, 4-7-8"></div>
      <div class="grid-2">
        <div class="field"><label class="label">Inspirar (s)</label><input class="input" type="number" min="1" id="fb-in" value="${esc(pat?.inhale ?? 4)}"></div>
        <div class="field"><label class="label">Segurar cheio (s)</label><input class="input" type="number" min="0" id="fb-h1" value="${esc(pat?.hold1 ?? 4)}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Expirar (s)</label><input class="input" type="number" min="1" id="fb-ex" value="${esc(pat?.exhale ?? 4)}"></div>
        <div class="field"><label class="label">Segurar vazio (s)</label><input class="input" type="number" min="0" id="fb-h2" value="${esc(pat?.hold2 ?? 4)}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Ciclos</label><input class="input" type="number" min="1" id="fb-cy" value="${esc(pat?.cycles ?? 6)}"></div>
        <div class="field"><label class="label">Descrição (opcional)</label><input class="input" id="fb-ds" value="${esc(pat?.desc || '')}" placeholder="Ex: Acalma mente acelerada"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fb-save">Salvar</button>`
  );

  document.getElementById('fb-save').onclick = () => {
    const name = document.getElementById('fb-n').value.trim();
    if (!name) return toast('Dê um nome à respiração.', 'amber');
    const data = {
      name,
      inhale: Math.max(1, Number(document.getElementById('fb-in').value) || 4),
      hold1: Math.max(0, Number(document.getElementById('fb-h1').value) || 0),
      exhale: Math.max(1, Number(document.getElementById('fb-ex').value) || 4),
      hold2: Math.max(0, Number(document.getElementById('fb-h2').value) || 0),
      cycles: Math.max(1, Number(document.getElementById('fb-cy').value) || 6),
      desc: document.getElementById('fb-ds').value.trim()
    };
    state.workout.mind.breathingPatterns = state.workout.mind.breathingPatterns || [];
    if (pat) Object.assign(pat, data);
    else state.workout.mind.breathingPatterns.push({ id: uid('br'), ...data });
    saveState();
    closeModal();
    render();
    toast('Respiração salva!', 'emerald');
  };
}

function openMindVideoModal(item, render) {
  openModal(
    item ? 'Editar Conteúdo' : 'Novo Conteúdo',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="mv-t" value="${esc(item?.title || '')}" placeholder="Ex: Meditação guiada, Artigo, Podcast..."></div>
      <div class="field"><label class="label">Link (URL)</label><input class="input" id="mv-u" value="${esc(item?.url || '')}" placeholder="https://..."></div>
      <div class="field mb-0"><label class="label">Duração em min (opcional)</label><input class="input" type="number" min="0" id="mv-d" value="${esc(item?.durationMin || '')}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="mv-save">Salvar</button>`
  );

  document.getElementById('mv-save').onclick = () => {
    const title = document.getElementById('mv-t').value.trim();
    const url = document.getElementById('mv-u').value.trim();
    if (!title) return toast('Informe o título.', 'amber');
    const data = { title, url, durationMin: Math.max(0, Number(document.getElementById('mv-d').value) || 0) };
    state.workout.mind.meditationLinks = state.workout.mind.meditationLinks || [];
    if (item) Object.assign(item, data);
    else state.workout.mind.meditationLinks.push({ id: uid('ml'), ...data });
    saveState();
    closeModal();
    render();
    toast('Conteúdo salvo!', 'emerald');
  };
}

const CLICK_ACTIONS = {
  'mind-toggle-edit': (_, render) => {
    state.ui.mindEditMode = !state.ui.mindEditMode;
    playSfx(state.ui.mindEditMode ? 'toggle_on' : 'toggle_off');
    haptic('light');
    render();
  },
  'mind-time': (el, render) => {
    state.ui.breathMin = Number(el.dataset.min) || 0;
    haptic('light');
    playSfx('click');
    saveState();
    render();
  },
  'mind-view-videos': (_, render) => {
    state.ui.mindView = 'videos';
    playSfx('click');
    render();
  },
  'mind-view-home': (_, render) => {
    state.ui.mindView = 'home';
    playSfx('click');
    render();
  },
  'mind-start-free': () => {
    if (state.ui.mindEditMode) return;
    haptic('medium');
    markMindToday();
    startCustomSession({
      mode: 'mind',
      refId: 'free',
      title: 'Meditação Livre',
      steps: [{
        id: 'mind_free',
        kind: 'mind-free',
        badge: 'Meditação Livre',
        title: 'Meditação Livre',
        subtitle: 'Respire no seu ritmo, sem pressa.',
        stopwatch: true
      }]
    });
  },
  'mind-start-breath': (el) => {
    if (state.ui.mindEditMode) return;
    const pat = (state.workout?.mind?.breathingPatterns || []).find(p => p.id === el.dataset.id);
    if (!pat) return;
    haptic('medium');
    markMindToday();
    startCustomSession({
      mode: 'mind',
      refId: pat.id,
      title: pat.name,
      steps: [{
        id: pat.id,
        kind: 'breathing',
        badge: 'Respiração Guiada',
        title: pat.name,
        note: pat.desc,
        pattern: { ...pat, cycles: breathCycles(pat) }
      }]
    });
  },
  'mind-breath-add': (_, render) => openMindBreathingModal(null, render),
  'mind-breath-edit': (el, render) => {
    const pat = (state.workout?.mind?.breathingPatterns || []).find(p => p.id === el.dataset.id);
    if (pat) openMindBreathingModal(pat, render);
  },
  'mind-breath-del': (el, render) => {
    const list = state.workout?.mind?.breathingPatterns || [];
    const idx = list.findIndex(p => p.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = list.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removida`, () => {
      list.splice(Math.min(idx, list.length), 0, removed);
      saveState();
      render();
    });
  },
  'mind-video-add': (_, render) => openMindVideoModal(null, render),
  'mind-video-edit': (el, render) => {
    const item = (state.workout?.mind?.meditationLinks || []).find(x => x.id === el.dataset.id);
    if (item) openMindVideoModal(item, render);
  },
  'mind-video-del': (el, render) => {
    const list = state.workout?.mind?.meditationLinks || [];
    const idx = list.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = list.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      list.splice(Math.min(idx, list.length), 0, removed);
      saveState();
      render();
    });
  }
};

export function handleMenteClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
