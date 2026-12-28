/**
 * Corpo › Geral (tab '09') e Corpo › Cuidados (tab '10').
 * Centraliza tudo que é físico fora da Home: água em bolinhas/gotas de 1 toque,
 * sono rápido, peso/medidas, remédios de hoje, mente/respiração e autocuidado.
 */
import { state, saveState } from '../state.js';
import { esc, todayISO, toast, uid } from '../utils.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { latest, bmi } from '../services/models/saude.js';
import { autocuidadoModule } from './mod/autocuidado.js';
import { saudeModule } from './mod/saude.js';
import { renderMente } from './mente.js';

const WATER_DROPS = [1, 2, 3, 4, 5, 6]; // 6 x 500ml = 3,0L
const SLEEP_PRESETS = [6, 7, 7.5, 8];

const dec = (n) => String(n).replace('.', ',');

function renderWaterCard() {
  const blocks = Math.max(0, Math.min(6, Number(state.tracker?.waterBlocks) || 0));
  const liters = (blocks * 0.5).toFixed(1).replace('.', ',');
  const pct = Math.round((blocks / 6) * 100);
  const done = blocks >= 6;
  return `
    <div class="corpo-tracker-card ${done ? 'is-done' : ''}" data-tone="sky">
      <div class="between mb-2">
        <div class="row" style="gap:8px">
          <span class="hub-tile-ico">${icon('droplet', 16)}</span>
          <div>
            <strong class="small" style="display:block">Água</strong>
            <span class="tiny mono muted">${liters} / 3,0 L · ${pct}%</span>
          </div>
        </div>
        ${done ? '<span class="done-pill">Meta ✓</span>' : `<button type="button" class="btn btn-xs" data-action="water-quick-inc">+ 500 ml</button>`}
      </div>
      <div class="water-drops-row" role="group" aria-label="Copos de água de 500 ml">
        ${WATER_DROPS.map((n) => {
          const filled = n <= blocks;
          return `
            <button
              type="button"
              class="water-drop-btn ${filled ? 'is-filled' : ''}"
              data-action="corpo-water-set"
              data-blocks="${n}"
              aria-pressed="${filled}"
              aria-label="${(n * 0.5).toFixed(1).replace('.', ',')} litros"
              title="${(n * 0.5).toFixed(1).replace('.', ',')} L"
            >
              <span class="water-drop-ico" aria-hidden="true">${icon('droplet', 16)}</span>
              <span class="water-drop-lbl mono">${(n * 0.5).toFixed(1).replace('.', ',')}L</span>
            </button>`;
        }).join('')}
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
        <button type="button" class="btn btn-xs btn-ghost" data-action="corpo-cuidados-sub" data-sub="saude">Abrir Saúde</button>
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

function renderWeightAndMindRow() {
  const list = state.diet?.bioimpedance || [];
  const lastW = latest(list, 'weightKg');
  const imc = bmi(list);
  const weightText = lastW ? `${dec(lastW.v)} kg${imc ? ` · IMC ${dec(imc)}` : ''}` : 'Sem registro recente';
  return `
    <section class="panel">
      <div class="corpo-quick-grid">
        <button type="button" class="corpo-quick-tile" data-tone="emerald" data-action="corpo-weight-quick">
          <span class="hub-tile-ico">${icon('activity', 16)}</span>
          <span class="col" style="gap:2px;min-width:0;text-align:left">
            <strong class="small trunc-1">Peso & Medidas</strong>
            <span class="tiny muted trunc-1">${esc(weightText)}</span>
          </span>
        </button>
        <button type="button" class="corpo-quick-tile" data-tone="sky" data-action="switch-tab" data-tab="08">
          <span class="hub-tile-ico">${icon('compass', 16)}</span>
          <span class="col" style="gap:2px;min-width:0;text-align:left">
            <strong class="small trunc-1">Mente & Respiração</strong>
            <span class="tiny muted trunc-1">Pausa guiada 2–10 min</span>
          </span>
        </button>
      </div>
    </section>`;
}

export function renderCorpoGeral() {
  const today = todayISO();
  const workoutDone = state.tracker?.workoutDoneDate === today;
  const meals = state.diet?.meals || [];
  const mealsDone = meals.filter((m) => m.done).length;
  return `
    <section class="panel panel-hero corpo-hero" data-tone="rose">
      <div class="between mb-3" style="gap:8px">
        <div>
          <div class="sec-title">Corpo</div>
          <p class="tiny muted mt-1">Água, sono, dieta, treino e cuidados em um só lugar.</p>
        </div>
        <div class="row" style="gap:6px;flex-shrink:0">
          ${workoutDone ? '<span class="done-pill">Treino ✓</span>' : ''}
        </div>
      </div>

      <div class="col" style="gap:10px">
        ${renderWaterCard()}
        ${renderSleepCard()}
      </div>

      <div class="corpo-summary-shortcuts mt-3">
        <button type="button" class="corpo-shortcut-pill" data-tone="orange" data-action="switch-tab" data-tab="02">
          ${icon('utensils', 14)}<span>Dieta ${mealsDone}/${meals.length}</span>
        </button>
        <button type="button" class="corpo-shortcut-pill" data-tone="amber" data-action="switch-tab" data-tab="04">
          ${icon('dumbbell', 14)}<span>${workoutDone ? 'Treino feito' : 'Treino'}</span>
        </button>
        <button type="button" class="corpo-shortcut-pill" data-tone="rose" data-action="switch-tab" data-tab="10">
          ${icon('sparkles', 14)}<span>Cuidados</span>
        </button>
      </div>
    </section>
    ${renderQuickMedsCard()}
    ${renderWeightAndMindRow()}
  `;
}

export function renderCorpoCuidados(render) {
  const sub = state.ui.corpoCuidadosSub || 'autocuidado';
  const tabs = [
    { id: 'autocuidado', label: 'Autocuidado' },
    { id: 'saude', label: 'Saúde' },
    { id: 'mente', label: 'Mente' }
  ];
  const content = sub === 'saude'
    ? saudeModule.render(render)
    : sub === 'mente'
      ? renderMente()
      : autocuidadoModule.render(render);
  return `
    <div class="corpo-sub-pills mb-2" role="tablist" aria-label="Cuidados do corpo">
      ${tabs.map((t) => `
        <button
          type="button"
          role="tab"
          aria-selected="${sub === t.id}"
          class="corpo-sub-pill ${sub === t.id ? 'active' : ''}"
          data-action="corpo-cuidados-sub"
          data-sub="${t.id}"
        >${t.label}</button>`).join('')}
    </div>
    <div class="corpo-cuidados-body">
      ${content}
    </div>
  `;
}

export function handleCorpoGeralClick(act, el, render) {
  if (act === 'corpo-water-set') {
    const target = Math.max(0, Math.min(6, Number(el.dataset.blocks) || 0));
    const current = Math.max(0, Math.min(6, Number(state.tracker.waterBlocks) || 0));
    state.tracker.waterBlocks = target === current ? Math.max(0, target - 1) : target;
    saveState();
    haptic('light');
    playSfx('water');
    render();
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
    state.ui.corpoCuidadosSub = sub;
    state.activeTab = '10';
    state.ui.groupLastTab = { ...(state.ui.groupLastTab || {}), corpo: '10' };
    saveState({ silent: true });
    playSfx('click');
    render();
    return true;
  }
  if (act === 'corpo-weight-quick') {
    // Atalho direto para Saúde › Medidas ou registro rápido de peso
    const lastW = latest(state.diet?.bioimpedance || [], 'weightKg')?.v;
    state.ui.corpoCuidadosSub = 'saude';
    state.activeTab = '10';
    state.ui.groupLastTab = { ...(state.ui.groupLastTab || {}), corpo: '10' };
    saveState({ silent: true });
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
