/**
 * Corpo (tab '09') — página dedicada ao físico e saúde geral.
 * Reúne marcador de água configurável (+250ml / +500ml), sono rápido,
 * remédios de hoje, peso/medidas e acesso direto a Autocuidado e Saúde.
 * Treino ('04'), Dieta ('02') e Mente ('08') vivem em páginas próprias independentes.
 */
import { state, saveState } from '../state.js';
import { esc, todayISO, toast, uid } from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal } from '../ui.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { addWaterMl, waterProgress } from '../services/dayPlan.js';
import { latest, bmi } from '../services/models/saude.js';
import { autocuidadoModule } from './mod/autocuidado.js';
import { saudeModule } from './mod/saude.js';
import { isHidden } from '../services/registry.js';

const WATER_GOAL_PRESETS = [2000, 2500, 3000, 3500, 4000];
const SLEEP_PRESETS = [6, 7, 7.5, 8];

const dec = (n) => String(n).replace('.', ',');
const fmtL = (ml) => (ml / 1000).toFixed(ml % 500 === 0 ? 1 : 2).replace('.', ',');

function renderWaterCard() {
  const w = waterProgress(state.tracker);
  return `
    <div class="corpo-tracker-card ${w.done ? 'is-done' : ''}" data-tone="sky">
      <div class="between mb-2" style="gap:8px">
        <div class="row" style="gap:8px;min-width:0">
          <span class="hub-tile-ico">${icon('droplet', 16)}</span>
          <div style="min-width:0">
            <strong class="small" style="display:block">Água</strong>
            <span class="tiny mono muted">${fmtL(w.ml)} / ${fmtL(w.goalMl)} L · ${w.pct}%</span>
          </div>
        </div>
        <div class="row" style="gap:6px;flex-shrink:0">
          ${w.done ? '<span class="done-pill">Meta ✓</span>' : ''}
          <button type="button" class="btn btn-xs btn-ghost" data-action="corpo-water-goal-open" aria-label="Configurar meta de água">Meta</button>
        </div>
      </div>

      <div class="water-prog-bar mb-3" role="progressbar" aria-valuenow="${w.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Hidratação do dia: ${w.pct}%">
        <i style="width:${w.pct}%"></i>
      </div>

      <div class="water-quick-row" role="group" aria-label="Registrar água">
        <button type="button" class="water-inc-btn is-minus" data-action="corpo-water-add" data-ml="-250" ${w.ml <= 0 ? 'disabled' : ''} aria-label="Remover 250 ml">−250 ml</button>
        <button type="button" class="water-inc-btn" data-action="corpo-water-add" data-ml="250" aria-label="Somar 250 ml">+250 ml</button>
        <button type="button" class="water-inc-btn is-primary" data-action="corpo-water-add" data-ml="500" aria-label="Somar 500 ml">+500 ml</button>
      </div>
    </div>`;
}

function renderSleepCard() {
  const hours = Math.max(0, Number(state.tracker?.sleepHours) || 0);
  const goal = Math.max(4, Math.min(12, Number(state.tracker?.sleepGoal) || 8));
  const done = hours >= goal;
  const pct = Math.min(100, Math.round((hours / goal) * 100));
  return `
    <div class="corpo-tracker-card ${done ? 'is-done' : ''}" data-tone="violet">
      <div class="between mb-2">
        <div class="row" style="gap:8px">
          <span class="hub-tile-ico">${icon('moon', 16)}</span>
          <div>
            <strong class="small" style="display:block">Sono</strong>
            <span class="tiny mono muted">${hours > 0 ? `${dec(hours)}h de ${goal}h · ${pct}%` : `Meta de ${goal}h`}</span>
          </div>
        </div>
        <button type="button" class="btn btn-xs" data-action="sleep-log-open">${hours > 0 ? 'Ajustar' : 'Anotar'}</button>
      </div>
      <div class="sleep-presets-row" role="group" aria-label="Atalhos de sono">
        ${SLEEP_PRESETS.map((h) => {
          const active = Math.abs(hours - h) < 0.05;
          return `<button type="button" class="sleep-preset-btn ${active ? 'active' : ''}" data-action="corpo-sleep-set" data-hours="${h}" aria-pressed="${active}">${dec(h)}h</button>`;
        }).join('')}
      </div>
    </div>`;
}

function renderQuickMedsCard() {
  const meds = (state.healthGroups || []).flatMap((g) =>
    (g.items || []).map((item) => ({ gid: g.id, group: g.name, item }))
  );
  if (!meds.length) return '';
  const taken = meds.filter((m) => m.item.taken).length;
  return `
    <section class="panel" data-tone="rose">
      <div class="between mb-2">
        <div class="row" style="gap:8px">
          <strong class="small">Remédios & Suplementos</strong>
          <span class="badge">${taken}/${meds.length}</span>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="saude">Abrir Saúde</button>
      </div>
      <div class="list-stack">
        ${meds.map(({ gid, item }) => `
          <button type="button" class="diet-pick-row ${item.taken ? 'is-done' : ''}" data-action="med-toggle" data-gid="${esc(gid)}" data-id="${esc(item.id)}" aria-pressed="${!!item.taken}">
            <span class="chk ${item.taken ? 'on' : ''}" aria-hidden="true">${item.taken ? '✓' : ''}</span>
            <span class="flex-1" style="min-width:0;text-align:left">
              <strong class="small trunc-1">${esc(item.name)}</strong>
              ${item.dose || item.timeHint ? `<span class="tiny muted">${esc([item.dose, item.timeHint].filter(Boolean).join(' · '))}</span>` : ''}
            </span>
          </button>`).join('')}
      </div>
    </section>`;
}

function renderCareAndHealthLinks() {
  const list = state.diet?.bioimpedance || [];
  const lastW = latest(list, 'weightKg');
  const imc = bmi(list);
  const weightText = lastW ? `${dec(lastW.v)} kg${imc ? ` · IMC ${dec(imc)}` : ''}` : 'Peso e medidas';
  const acSt = isHidden('autocuidado') ? null : autocuidadoModule.status();
  const sdSt = isHidden('saude') ? null : saudeModule.status();
  return `
    <section class="panel">
      <div class="corpo-quick-grid">
        ${acSt ? `
          <button type="button" class="corpo-quick-tile" data-tone="pink" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="autocuidado">
            <span class="hub-tile-ico">${icon('sparkles', 16)}</span>
            <span class="col" style="gap:2px;min-width:0;text-align:left">
              <strong class="small trunc-1">Autocuidado</strong>
              <span class="tiny muted trunc-1">${esc(acSt.text || 'Manhã e noite')}</span>
            </span>
          </button>` : ''}
        ${sdSt ? `
          <button type="button" class="corpo-quick-tile" data-tone="rose" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="saude">
            <span class="hub-tile-ico">${icon('heart', 16)}</span>
            <span class="col" style="gap:2px;min-width:0;text-align:left">
              <strong class="small trunc-1">Saúde & Exames</strong>
              <span class="tiny muted trunc-1">${esc(sdSt.text || 'Consultas e vacinas')}</span>
            </span>
          </button>` : ''}
        <button type="button" class="corpo-quick-tile" data-tone="emerald" data-action="corpo-weight-quick">
          <span class="hub-tile-ico">${icon('activity', 16)}</span>
          <span class="col" style="gap:2px;min-width:0;text-align:left">
            <strong class="small trunc-1">Medidas</strong>
            <span class="tiny muted trunc-1">${esc(weightText)}</span>
          </span>
        </button>
        ${!isHidden('bemestar') ? `
          <button type="button" class="corpo-quick-tile" data-tone="lime" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="bemestar">
            <span class="hub-tile-ico">${icon('sun', 16)}</span>
            <span class="col" style="gap:2px;min-width:0;text-align:left">
              <strong class="small trunc-1">Bem-estar</strong>
              <span class="tiny muted trunc-1">Energia, humor e hábitos</span>
            </span>
          </button>` : ''}
      </div>
    </section>`;
}

function openWaterGoalModal(render) {
  const cur = waterProgress(state.tracker).goalMl;
  openModal(
    'Meta diária de água',
    `
      <div class="col" style="gap:12px">
        <div class="fill-chips" role="group" aria-label="Metas prontas">
          ${WATER_GOAL_PRESETS.map((ml) => `
            <button type="button" class="fill-chip ${cur === ml ? 'on' : ''}" data-action="corpo-water-goal-set" data-ml="${ml}" aria-pressed="${cur === ml}">${fmtL(ml)} L</button>
          `).join('')}
        </div>
        <div class="field mb-0">
          <label class="label" for="corpo-water-goal-input">Ou defina em ml (500 a 8000)</label>
          <div class="row" style="gap:8px">
            <input class="input flex-1" type="number" min="500" max="8000" step="50" inputmode="numeric" id="corpo-water-goal-input" value="${cur}">
            <button type="button" class="btn btn-primary" data-action="corpo-water-goal-save">Salvar</button>
          </div>
        </div>
      </div>
    `,
    '<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>',
    { noAutoFocus: true }
  );
  // garante que o render esteja acessível nos handlers globais via closure não necessária
  void render;
}

export function renderCorpoGeral() {
  return `
    <section class="panel panel-hero corpo-hero" data-tone="rose">
      <div class="between mb-3" style="gap:8px">
        <div>
          <div class="sec-title">Corpo</div>
          <p class="tiny muted mt-1">Hidratação, sono, remédios e cuidados físicos.</p>
        </div>
      </div>

      <div class="col" style="gap:10px">
        ${renderWaterCard()}
        ${renderSleepCard()}
      </div>
    </section>
    ${renderQuickMedsCard()}
    ${renderCareAndHealthLinks()}
  `;
}

/** Mantido por compatibilidade caso algum import antigo aponte para renderCorpoCuidados. */
export const renderCorpoCuidados = () => renderCorpoGeral();

export function handleCorpoGeralClick(act, el, render) {
  if (act === 'corpo-water-add') {
    const delta = Number(el.dataset.ml) || 0;
    if (!delta) return true;
    const prev = waterProgress(state.tracker);
    const next = addWaterMl(delta, state.tracker);
    saveState();
    haptic(!prev.done && next.done ? 'success' : 'light');
    playSfx(!prev.done && next.done ? 'task_complete' : 'water');
    render();
    if (!prev.done && next.done) toast(`Meta de água atingida: ${fmtL(next.goalMl)} L`, 'emerald');
    return true;
  }
  if (act === 'corpo-water-set') {
    const targetBlocks = Math.max(0, Math.min(12, Number(el.dataset.blocks) || 0));
    const curBlocks = Math.floor(waterProgress(state.tracker).ml / 500);
    const nextBlocks = targetBlocks === curBlocks ? Math.max(0, targetBlocks - 1) : targetBlocks;
    state.tracker.waterMl = nextBlocks * 500;
    state.tracker.waterBlocks = nextBlocks;
    saveState();
    haptic('light');
    playSfx('water');
    render();
    return true;
  }
  if (act === 'corpo-water-goal-open') {
    playSfx('click');
    openWaterGoalModal(render);
    return true;
  }
  if (act === 'corpo-water-goal-set') {
    const ml = Math.max(500, Math.min(8000, Math.round((Number(el.dataset.ml) || 3000) / 50) * 50));
    state.tracker.waterGoalMl = ml;
    saveState();
    closeModal();
    haptic('light');
    playSfx('pop');
    render();
    toast(`Meta de água: ${fmtL(ml)} L`, 'emerald');
    return true;
  }
  if (act === 'corpo-water-goal-save') {
    const raw = Number(document.getElementById('corpo-water-goal-input')?.value);
    if (!Number.isFinite(raw) || raw < 500 || raw > 8000) {
      toast('Informe uma meta entre 500 e 8000 ml.', 'amber');
      return true;
    }
    const ml = Math.round(raw / 50) * 50;
    state.tracker.waterGoalMl = ml;
    saveState();
    closeModal();
    haptic('light');
    playSfx('pop');
    render();
    toast(`Meta de água: ${fmtL(ml)} L`, 'emerald');
    return true;
  }
  if (act === 'corpo-sleep-set') {
    const hours = Number(el.dataset.hours) || 0;
    if (hours > 0) {
      state.tracker.sleepHours = hours;
      saveState();
      haptic('light');
      playSfx('pop');
      render();
      toast(`Sono registrado: ${dec(hours)}h`, 'emerald');
    }
    return true;
  }
  if (act === 'corpo-cuidados-sub') {
    const sub = el.dataset.sub || 'autocuidado';
    if (sub === 'mente') {
      state.activeTab = '08';
    } else {
      state.activeTab = '07';
      state.subTabs.vida = sub === 'saude' ? 'saude' : 'autocuidado';
      state.ui.vidaReturnTo = 'home';
    }
    saveState({ notify: false });
    playSfx('click');
    render();
    return true;
  }
  if (act === 'corpo-weight-quick') {
    const lastW = latest(state.diet?.bioimpedance || [], 'weightKg')?.v;
    state.activeTab = '07';
    state.subTabs.vida = 'saude';
    state.ui.vidaReturnTo = 'home';
    saveState({ notify: false });
    playSfx('click');
    render();
    if (!lastW) toast('Registre seu peso em Medidas', '');
    return true;
  }
  if (act === 'checkin-weight-save') {
    const input = document.getElementById('ck-weight-input');
    const raw = String(input?.value || '').replace(',', '.').trim();
    const kg = Number(raw);
    if (!Number.isFinite(kg) || kg < 20 || kg > 350) {
      toast('Digite um peso válido em kg.', 'amber');
      return true;
    }
    if (!Array.isArray(state.diet.bioimpedance)) state.diet.bioimpedance = [];
    state.diet.bioimpedance.push({
      id: uid('bio'),
      date: todayISO(),
      weightKg: Math.round(kg * 10) / 10
    });
    saveState();
    haptic('light');
    playSfx('complete');
    toast(`Peso salvo: ${dec(Math.round(kg * 10) / 10)} kg`, 'emerald');
    render();
    return true;
  }
  return false;
}
