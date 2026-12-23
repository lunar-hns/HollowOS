import { state, saveState } from '../state.js';
import { uid, esc, safeHref, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { startCustomSession } from '../services/session.js';
import { renderSwipeRow } from '../services/swipe.js';
import {
  OFFLINE_STATIONS,
  FREE_STREAM_STATIONS,
  startAtmosphere,
  stopMusic,
  isMusicPlaying,
  openMusicModal
} from '../services/musicPlayer.js';

const ORB_PALETTES = [
  { glow: '#3ee8c0', ring: '#2dd4bf', bg: 'rgba(62, 232, 192, 0.16)' },
  { glow: '#38bdf8', ring: '#60a5fa', bg: 'rgba(56, 189, 248, 0.16)' },
  { glow: '#c084fc', ring: '#a855f7', bg: 'rgba(192, 132, 252, 0.16)' },
  { glow: '#fbbf24', ring: '#f59e0b', bg: 'rgba(251, 191, 36, 0.15)' },
  { glow: '#fb7185', ring: '#f43f5e', bg: 'rgba(251, 113, 133, 0.15)' }
];

const ATMOSPHERES = [
  { id: 'none', label: 'Silêncio', tag: 'Puro' },
  { id: 'rain', label: 'Chuva', tag: 'Offline' },
  { id: 'brown-noise', label: 'Ruído Marrom', tag: 'Foco' },
  { id: 'ambient-pad', label: 'Pad Zen', tag: 'Offline' },
  { id: 'lofi-synth', label: 'Lo-fi', tag: 'Offline' },
  { id: 'somafm-dronezone', label: 'Drone Zone', tag: 'Rádio' },
  { id: 'somafm-groovesalad', label: 'Groove Salad', tag: 'Rádio' },
  { id: 'somafm-deepspace', label: 'Deep Space', tag: 'Rádio' }
];

function getActiveAtmosphere() {
  return state.ui.mindAtmosphere || 'none';
}

function maybeStartMindAtmosphere() {
  const atmo = getActiveAtmosphere();
  if (atmo && atmo !== 'none') {
    startAtmosphere(atmo);
  }
}

/* -------------------- SUB-TELA: SESSÕES EM VÍDEO (ANTIGO "OPCIONAL") -------------------- */
function renderVideosScreen() {
  const links = state.workout?.mind?.meditationLinks || [];
  return `
    <section class="panel page-mind-calm">
      <div class="between mb-3" style="gap:8px">
        <div class="row" style="gap:8px">
          <button type="button" class="btn btn-icon" data-action="mind-view-home" aria-label="Voltar">${icon('chevronLeft', 18)}</button>
          <div>
            <div class="sec-kicker">Mente</div>
            <div class="sec-title">Sessões em Vídeo</div>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="mind-video-add">+ Vídeo</button>
      </div>

      <div class="list-stack">
        ${links.map(item => renderSwipeRow({
          id: item.id,
          titleHtml: esc(item.title),
          metaHtml: `${item.durationMin || 10} min · YouTube`,
          trailingHtml: `<a class="btn btn-xs btn-cyan" href="${esc(safeHref(item.url) || '#')}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>`,
          leftActions: [
            { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'mind-video-edit', attrs: { id: item.id } },
            { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'mind-video-del', attrs: { id: item.id } }
          ]
        })).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhum vídeo salvo</div>
            <div class="empty-state-desc">Adicione seus vídeos ou áudios guiados favoritos para abrir rápido quando quiser.</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="mind-video-add">+ Adicionar Vídeo</button>
          </div>
        `}
      </div>
    </section>
  `;
}

/* -------------------- HUB PRINCIPAL DE MENTE (ESTILO CALM: ESFERAS + ATMOSFERAS) -------------------- */
export function renderMente() {
  if (state.ui.mindView === 'videos') {
    return renderVideosScreen();
  }

  const mind = state.workout?.mind || { breathingPatterns: [], meditationLinks: [] };
  const patterns = mind.breathingPatterns || [];
  const videosCount = (mind.meditationLinks || []).length;
  const activeAtmo = getActiveAtmosphere();
  const playing = isMusicPlaying();

  return `
    <section class="panel panel-hero page-mind-calm">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Deslize entre as esferas</div>
          <div class="sec-title">Mente</div>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="mind-breath-add">+ Respiração</button>
      </div>

      <!-- Carrossel estilo Calm: Esferas translúcidas (1ª = Meditação Livre) -->
      <div class="calm-carousel" role="region" aria-label="Práticas de respiração e meditação">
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
                <span class="tiny dim mono">∞ min</span>
              </span>
            </div>
            <div class="calm-orb-name">Meditação Livre</div>
            <div class="calm-orb-desc">Silêncio ou atmosfera · cronômetro sem pressa</div>
            <span class="calm-orb-cta">${icon('play', 12)} Iniciar</span>
          </button>
        </div>

        <!-- Demais Esferas: Respirações -->
        ${patterns.map((pat, idx) => {
          const pal = ORB_PALETTES[(idx + 1) % ORB_PALETTES.length];
          const rhythm = `${pat.inhale}·${pat.hold1}·${pat.exhale}${pat.hold2 ? `·${pat.hold2}` : ''}`;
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
                      <span class="mono bold" style="font-size:16px;font-variant-numeric:tabular-nums">${rhythm}</span>
                      <span class="tiny dim mono">${pat.cycles} ciclos</span>
                    </span>
                  </div>
                  <div class="calm-orb-name">${esc(pat.name)}</div>
                  <div class="calm-orb-desc">${esc(pat.desc || 'Respiração guiada')}</div>
                  <span class="calm-orb-cta">${icon('play', 12)} Respirar</span>
                </button>
                <div class="calm-orb-tools">
                  <button type="button" class="btn btn-icon" data-action="mind-breath-edit" data-id="${esc(pat.id)}" aria-label="Editar">${icon('edit', 13)}</button>
                  <button type="button" class="btn btn-icon danger" data-action="mind-breath-del" data-id="${esc(pat.id)}" aria-label="Apagar">${icon('trash', 13)}</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Atmosferas Sonoras Personalizadas para as Sessões -->
      <div class="col mt-4" style="gap:8px">
        <div class="between">
          <div>
            <div class="small bold">Atmosfera da Sessão</div>
            <div class="tiny muted">Toca automaticamente ao iniciar a meditação ou respiração.</div>
          </div>
          <div class="row" style="gap:4px">
            ${playing ? `<button type="button" class="btn btn-xs btn-rose" data-action="mind-atmo-stop">■ Parar</button>` : ''}
            <button type="button" class="btn btn-xs btn-ghost" data-action="open-music-modal">♪ Músicas</button>
          </div>
        </div>

        <div class="notes-tags-strip" role="radiogroup" aria-label="Atmosfera sonora">
          ${ATMOSPHERES.map(a => `
            <button
              type="button"
              class="notes-tag-pill ${activeAtmo === a.id ? 'active' : ''}"
              data-action="mind-pick-atmo"
              data-atmo="${a.id}"
            >${esc(a.label)}</button>
          `).join('')}
        </div>
      </div>

      <!-- Hub de Atalhos (Botão dedicado para Vídeos — antigo Opcional) -->
      <div class="hub-grid mt-4">
        <button type="button" class="hub-tile" data-action="mind-view-videos">
          <span class="hub-tile-ico">${icon('play', 16)}</span>
          <div class="col" style="gap:1px;text-align:left">
            <strong class="small">Sessões em Vídeo</strong>
            <span class="tiny dim">${videosCount} ${videosCount === 1 ? 'vídeo salvo' : 'vídeos salvos'}</span>
          </div>
          <span class="dim" style="margin-left:auto">${icon('chevronRight', 15)}</span>
        </button>

        <button type="button" class="hub-tile" data-action="open-music-modal">
          <span class="hub-tile-ico">${icon('music', 16)}</span>
          <div class="col" style="gap:1px;text-align:left">
            <strong class="small">Meus Áudios & Rádios</strong>
            <span class="tiny dim">Subir MP3 ou ouvir rádios livres</span>
          </div>
          <span class="dim" style="margin-left:auto">${icon('chevronRight', 15)}</span>
        </button>
      </div>
    </section>
  `;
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
        <div class="field"><label class="label">Descrição</label><input class="input" id="fb-ds" value="${esc(pat?.desc || '')}" placeholder="Ex: Acalma mente acelerada"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fb-save">Salvar</button>`
  );

  document.getElementById('fb-save').onclick = () => {
    const name = document.getElementById('fb-n').value.trim();
    if (!name) return;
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
    item ? 'Editar Vídeo' : 'Novo Vídeo',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="mv-t" value="${esc(item?.title || '')}" placeholder="Ex: Relaxamento guiado 10m"></div>
      <div class="field"><label class="label">Link (YouTube)</label><input class="input" id="mv-u" value="${esc(item?.url || '')}" placeholder="https://www.youtube.com/watch?v=..."></div>
      <div class="field mb-0"><label class="label">Duração (min)</label><input class="input" type="number" min="1" id="mv-d" value="${esc(item?.durationMin || 10)}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="mv-save">Salvar</button>`
  );

  document.getElementById('mv-save').onclick = () => {
    const title = document.getElementById('mv-t').value.trim();
    const url = document.getElementById('mv-u').value.trim();
    if (!title) return;
    const data = { title, url, durationMin: Math.max(1, Number(document.getElementById('mv-d').value) || 10) };
    state.workout.mind.meditationLinks = state.workout.mind.meditationLinks || [];
    if (item) Object.assign(item, data);
    else state.workout.mind.meditationLinks.push({ id: uid('ml'), ...data });
    saveState();
    closeModal();
    render();
    toast('Vídeo salvo!', 'emerald');
  };
}

const CLICK_ACTIONS = {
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
  'mind-pick-atmo': (el, render) => {
    const atmo = el.dataset.atmo || 'none';
    state.ui.mindAtmosphere = atmo;
    haptic('light');
    if (atmo === 'none') stopMusic();
    else startAtmosphere(atmo);
    saveState({ notify: false });
    render();
  },
  'mind-atmo-stop': (_, render) => {
    stopMusic();
    render();
  },
  'mind-start-free': () => {
    haptic('medium');
    maybeStartMindAtmosphere();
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
    const pat = (state.workout?.mind?.breathingPatterns || []).find(p => p.id === el.dataset.id);
    if (!pat) return;
    haptic('medium');
    maybeStartMindAtmosphere();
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
        pattern: pat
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
