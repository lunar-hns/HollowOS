/** Vida › Bem-estar: energia, humor, movimento e hábitos base, com a semana ao lado das referências. */
import { state, saveState } from '../state.js';
import { esc, todayISO } from '../utils.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { BASE_HABITS, LEVELS, WEEK_GOALS, wellnessDay, weekWellness } from '../services/wellness.js';
import { renderVidaHeader } from './vidaShell.js';

function editDay() {
  const iso = todayISO();
  if (!state.vida.wellness || typeof state.vida.wellness !== 'object') state.vida.wellness = {};
  state.vida.wellness[iso] = { ...wellnessDay(state, iso) };
  return state.vida.wellness[iso];
}

/** Escala de 5 toques (energia ou humor). */
export function renderScale(field, value, label) {
  return `
    <div class="wl-scale" role="group" aria-label="${label}">
      ${LEVELS.map((name, i) => `
        <button type="button" class="wl-dot ${value === i + 1 ? 'on' : ''}" data-action="wl-set" data-field="${field}" data-v="${i + 1}" aria-pressed="${value === i + 1}" aria-label="${label}: ${name}">
          <i style="height:${20 + i * 20}%"></i>
        </button>`).join('')}
    </div>`;
}

const weekday = (iso) => ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][new Date(`${iso}T12:00:00`).getDay()];

export function renderBemEstar() {
  const today = todayISO();
  const d = wellnessDay(state, today);
  const w = weekWellness(state, today);
  const goal = (label, value, target, text) => `
    <div>
      <div class="between"><span class="small">${label}</span><span class="tiny mono muted">${text}</span></div>
      <div class="prog"><i style="width:${Math.min(100, Math.round((value / target) * 100))}%"></i></div>
    </div>`;
  return `
    <section class="panel">
      ${renderVidaHeader('bemestar', { pencil: false })}
      <div class="grid-2 mb-3">
        <div class="card col" style="gap:8px"><div class="between"><span class="small bold">Energia</span><span class="tiny muted">${d.energy ? LEVELS[d.energy - 1] : 'Como está?'}</span></div>${renderScale('energy', d.energy, 'Energia')}</div>
        <div class="card col" style="gap:8px"><div class="between"><span class="small bold">Humor</span><span class="tiny muted">${d.mood ? ['Péssimo', 'Baixo', 'Neutro', 'Bom', 'Ótimo'][d.mood - 1] : 'Como está?'}</span></div>${renderScale('mood', d.mood, 'Humor')}</div>
      </div>
      ${d.energy && d.energy <= 2 && !state.ui.lowBattery ? `
        <div class="card between mb-3" style="gap:10px">
          <span class="small flex-1">Dia de pouca energia. O modo Lite deixa só o essencial.</span>
          <button type="button" class="btn btn-sm btn-primary" data-action="toggle-low-battery">Ligar Lite</button>
        </div>` : ''}

      <div class="label">Movimento de hoje</div>
      <div class="between card mb-3" style="gap:8px">
        <span class="small"><b class="mono">${d.moveMin}</b> min</span>
        <div class="row" style="gap:6px">
          ${d.moveMin ? '<button type="button" class="btn btn-sm btn-ghost" data-action="wl-move" data-min="0" aria-label="Zerar movimento de hoje">Zerar</button>' : ''}
          ${[5, 10, 30].map((m) => `<button type="button" class="btn btn-sm btn-ghost" data-action="wl-move" data-min="${m}">+${m}</button>`).join('')}
        </div>
      </div>

      <div class="label">Hábitos base</div>
      <div class="hub-grid mb-3">
        ${BASE_HABITS.map((h) => {
          const on = d.habits.includes(h.id);
          return `
          <button type="button" class="hub-tile" data-action="wl-habit" data-id="${h.id}" aria-pressed="${on}">
            <span class="hub-tile-ico">${icon(on ? 'check' : h.ico, 15)}</span>
            <span class="hub-tile-body"><span class="hub-tile-title">${esc(h.label)}</span><span class="hub-tile-sub">${w.habitCount[h.id]} de 7 dias</span></span>
          </button>`;
        }).join('')}
      </div>

      <div class="card col" style="gap:12px">
        <div class="small bold">Últimos 7 dias</div>
        ${goal('Movimento', w.moveMin, WEEK_GOALS.moveMin, `${w.moveMin} de ${WEEK_GOALS.moveMin} min`)}
        ${goal('Treino de força', w.strengthDays, WEEK_GOALS.strengthDays, `${w.strengthDays} de ${WEEK_GOALS.strengthDays} dias`)}
        ${goal('Sono médio', w.sleepAvg, WEEK_GOALS.sleepHours, w.sleepAvg ? `${String(w.sleepAvg).replace('.', ',')} h de ${WEEK_GOALS.sleepHours} h` : 'sem registro')}
        <div>
          <div class="between"><span class="small">Energia</span><span class="tiny mono muted">${w.energyAvg ? `média ${String(w.energyAvg).replace('.', ',')}` : 'sem registro'}</span></div>
          <div class="wl-week" aria-hidden="true">${w.days.map((x) => `<span><i style="height:${x.energy * 20}%"></i><b>${weekday(x.iso)}</b></span>`).join('')}</div>
        </div>
      </div>
      <p class="tiny muted mt-3">Referências gerais para adultos: OMS (movimento e força) e pelo menos 7 h de sono. Este registro não faz diagnóstico nem substitui o acompanhamento de um profissional.</p>
    </section>`;
}

export function bemEstarStatus() {
  const d = wellnessDay(state, todayISO());
  return { text: d.energy ? `Energia ${LEVELS[d.energy - 1].toLowerCase()}` : 'Como você está?' };
}

export const BEMESTAR_ACTIONS = {
  'wl-set': (el, render) => {
    const day = editDay();
    const v = Number(el.dataset.v);
    day[el.dataset.field === 'mood' ? 'mood' : 'energy'] = v;
    haptic('light');
    playSfx('click');
    saveState();
    render();
  },
  'wl-move': (el, render) => {
    const day = editDay();
    const add = Number(el.dataset.min);
    day.moveMin = add ? Math.min(600, day.moveMin + add) : 0;
    haptic('light');
    playSfx(add ? 'pop' : 'uncheck');
    saveState();
    render();
  },
  'wl-habit': (el, render) => {
    const day = editDay();
    const on = day.habits.includes(el.dataset.id);
    day.habits = on ? day.habits.filter((h) => h !== el.dataset.id) : [...day.habits, el.dataset.id];
    haptic('light');
    playSfx(on ? 'uncheck' : 'check');
    saveState();
    render();
  }
};
