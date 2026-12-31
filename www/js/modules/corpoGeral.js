/**
 * Corpo (tab '09') — página dedicada ao físico e saúde geral.
 * Segue a moldura da fileira Saúde (healthShell.js): hero com água e sono de hoje,
 * registro rápido (+250ml / +500ml, horas de sono), remédios de hoje e a doca com
 * Autocuidado, Saúde, Medidas e Bem-estar.
 * Treino ('04'), Dieta ('02') e Mente ('08') vivem em páginas próprias independentes.
 */
import { state, saveState } from '../state.js';
import { esc, todayISO, toast, uid } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { addWaterMl, waterProgress } from '../services/dayPlan.js';
import { latest, bmi } from '../services/models/saude.js';
import { autocuidadoModule } from './mod/autocuidado.js';
import { saudeModule } from './mod/saude.js';
import { isHidden } from '../services/registry.js';
import { renderBodyStreakWidget } from './dados.js';
import { healthShell, healthTool, heroBar, heroRow } from './healthShell.js';

const WATER_GOAL_PRESETS = [2000, 2500, 3000, 3500, 4000];
const SLEEP_PRESETS = [6, 7, 7.5, 8];

const dec = (n) => String(n).replace('.', ',');
const fmtL = (ml) => (ml / 1000).toFixed(ml % 500 === 0 ? 1 : 2).replace('.', ',');

function sleepInfo() {
  const hours = Math.max(0, Number(state.tracker?.sleepHours) || 0);
  const goal = Math.max(4, Math.min(12, Number(state.tracker?.sleepGoal) || 8));
  return { hours, goal, done: hours >= goal, pct: Math.min(100, Math.round((hours / goal) * 100)) };
}

/** Hero: o resumo do dia (água e sono), com a mesma barra das outras telas da fileira. */
function renderCorpoHero() {
  const w = waterProgress(state.tracker);
  const sl = sleepInfo();
  return `
    ${heroRow({
      ico: 'droplet', tone: 'sky', kicker: 'Água', cls: w.done ? 'is-done' : '',
      title: `${fmtL(w.ml)} <span class="hh-dim">/ ${fmtL(w.goalMl)} L</span>`,
      value: w.done ? '<span class="done-pill">Meta ✓</span>' : `<span class="mono">${w.pct}%</span>`,
      bar: heroBar(w.pct, { label: `Hidratação do dia: ${w.pct}%` })
    })}
    ${heroRow({
      ico: 'moon', tone: 'violet', kicker: 'Sono', cls: sl.done ? 'is-done' : '',
      title: sl.hours > 0 ? `${dec(sl.hours)}h <span class="hh-dim">/ ${sl.goal}h</span>` : `<span class="hh-dim">Meta de ${sl.goal}h</span>`,
      action: `<button type="button" class="btn btn-xs" data-action="sleep-log-open">${sl.hours > 0 ? 'Ajustar' : 'Anotar'}</button>`,
      bar: heroBar(sl.pct, { label: `Sono: ${sl.pct}% da meta` })
    })}`;
}

/** Registrar rápido: água em ml e horas de sono, um toque cada. */
function renderQuickLog() {
  const w = waterProgress(state.tracker);
  const { hours } = sleepInfo();
  return `
    <div class="corpo-log">
      <div class="water-quick-row" role="group" aria-label="Registrar água">
        <button type="button" class="water-inc-btn is-minus" data-action="corpo-water-add" data-ml="-250" ${w.ml <= 0 ? 'disabled' : ''} aria-label="Remover 250 ml">−250 ml</button>
        <button type="button" class="water-inc-btn" data-action="corpo-water-add" data-ml="250" aria-label="Somar 250 ml">+250 ml</button>
        <button type="button" class="water-inc-btn is-primary" data-action="corpo-water-add" data-ml="500" aria-label="Somar 500 ml">+500 ml</button>
      </div>
      <div class="sleep-presets-row" role="group" aria-label="Atalhos de sono">
        ${SLEEP_PRESETS.map((h) => {
          const active = Math.abs(hours - h) < 0.05;
          return `<button type="button" class="sleep-preset-btn ${active ? 'active' : ''}" data-action="corpo-sleep-set" data-hours="${h}" aria-pressed="${active}">${dec(h)}h</button>`;
        }).join('')}
      </div>
    </div>`;
}

function renderQuickMeds() {
  const meds = (state.healthGroups || []).flatMap((g) =>
    (g.items || []).map((item) => ({ gid: g.id, group: g.name, item }))
  );
  if (!meds.length) return '';
  const taken = meds.filter((m) => m.item.taken).length;
  return `
    <div class="corpo-meds" data-tone="rose">
      <div class="between mb-2">
        <div class="row" style="gap:8px">
          <span class="label mb-0">Remédios & Suplementos</span>
          <span class="${taken === meds.length ? 'done-pill' : 'badge'}">${taken === meds.length ? 'Tudo ✓' : `${taken}/${meds.length}`}</span>
        </div>
        ${isHidden('saude') ? '<button type="button" class="btn btn-xs btn-ghost" data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="saude">Abrir Saúde</button>' : ''}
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
    </div>`;
}

/** Doca: Autocuidado, Saúde & Exames, Medidas e Bem-estar (os que não estão ocultos). */
function corpoDock() {
  const list = state.diet?.bioimpedance || [];
  const lastW = latest(list, 'weightKg');
  const imc = bmi(list);
  const weightText = lastW ? `${dec(lastW.v)} kg${imc ? ` · IMC ${dec(imc)}` : ''}` : 'Peso e medidas';
  const acSt = isHidden('autocuidado') ? null : autocuidadoModule.status();
  const sdSt = isHidden('saude') ? null : saudeModule.status();
  const go = (sub) => `data-action="goto-tab-sub" data-tab="07" data-mod="vida" data-sub="${sub}"`;
  return [
    acSt && { ico: 'sparkles', label: 'Autocuidado', tone: 'pink', attrs: go('autocuidado'), hint: acSt.text || 'Manhã e noite', badge: acSt.badge },
    sdSt && { ico: 'heart', label: 'Saúde', tone: 'rose', attrs: go('saude'), hint: sdSt.text || 'Consultas e vacinas', badge: sdSt.badge },
    { ico: 'activity', label: 'Medidas', tone: 'emerald', attrs: 'data-action="corpo-weight-quick"', hint: weightText },
    !isHidden('bemestar') && { ico: 'sun', label: 'Bem-estar', tone: 'lime', attrs: go('bemestar'), hint: 'Energia, humor e hábitos' }
  ];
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
  return healthShell({
    id: 'corpo',
    title: 'Corpo',
    tool: healthTool({ action: 'corpo-water-goal-open', ico: 'target', label: 'Meta de água' }),
    hero: renderCorpoHero(),
    body: renderQuickLog() + renderQuickMeds(),
    dock: corpoDock(),
    streak: renderBodyStreakWidget('body')
  });
}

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
