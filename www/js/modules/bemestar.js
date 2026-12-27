/** Vida › Bem-estar: energia, humor, movimento e hábitos, com a semana ao lado das referências. */
import { state, saveState } from '../state.js';
import { DAYS_PT, esc, todayISO } from '../utils.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { playSfx } from '../services/sound.js';
import { editableHabits, habitActiveOn, habitHeat, habitList } from '../services/habits.js';
import { addBtn, empty, field, input, openForm, val } from './formKit.js';
import { LEVELS, WEEK_GOALS, wellnessDay, weekWellness } from '../services/wellness.js';
import { fillChips } from './saude.js';
import { renderVidaHeader } from './vidaShell.js';

const HABIT_IDEAS = [['Beber água', 'droplet'], ['Ler 5 minutos', 'book'], ['Caminhar', 'activity'], ['Arrumar a cama', 'home'], ['Sem telas à noite', 'moon'], ['Alongar', 'sun']];
const HABIT_ICONS = ['target', 'sun', 'moon', 'trees', 'coffee', 'droplet', 'book', 'notebook', 'heart', 'user', 'sparkles', 'activity', 'music', 'home', 'paw', 'star'];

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
  const weekSum = [w.moveMin && `${w.moveMin} min de movimento`, w.sleepAvg && `sono ${String(w.sleepAvg).replace('.', ',')} h`].filter(Boolean).join(' · ');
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
          <button type="button" class="btn btn-sm" data-action="toggle-low-battery">Ligar Lite</button>
        </div>` : ''}

      <div class="label">Movimento de hoje</div>
      <div class="between card mb-3" style="gap:8px">
        <span class="small"><b class="mono">${d.moveMin}</b> min</span>
        <div class="row" style="gap:6px">
          ${d.moveMin ? '<button type="button" class="btn btn-sm btn-ghost" data-action="wl-move" data-min="0" aria-label="Zerar movimento de hoje">Zerar</button>' : ''}
          ${[5, 10, 30].map((m) => `<button type="button" class="btn btn-sm btn-ghost" data-action="wl-move" data-min="${m}">+${m}</button>`).join('')}
        </div>
      </div>

      <div class="between mb-2"><div class="label mb-0">Hábitos</div>${habitList().length ? addBtn('habit-edit', 'Hábito') : ''}</div>
      <div class="list-stack mb-3">
        ${habitList().map((h) => {
          const on = d.habits.includes(h.id);
          const active = habitActiveOn(h, today);
          return `
          <div class="card habit-row">
            <button type="button" class="habit-row-main" data-action="habit-edit" data-id="${esc(h.id)}" aria-label="Editar ${esc(h.label)}">
              <span class="hub-tile-ico">${icon(h.ico, 15)}</span>
              <span style="min-width:0"><span class="small bold trunc-1">${esc(h.label)}</span><span class="tiny muted">${h.days?.length ? esc(h.days.join(', ')) : 'Todo dia'}</span></span>
            </button>
            <span class="habit-dots" aria-hidden="true">${w.days.map((x) => `<i class="${x.habits.includes(h.id) ? 'on' : ''}"></i>`).join('')}</span>
            ${active ? `<button type="button" class="chk ${on ? 'on' : ''}" data-action="habit-toggle" data-id="${esc(h.id)}" aria-pressed="${on}" aria-label="${esc(h.label)} hoje">${on ? '✓' : ''}</button>` : '<span class="tiny dim">folga</span>'}
          </div>`;
        }).join('') || empty('Nenhum hábito', 'Comece com um só, bem pequeno.', 'habit-edit', 'Hábito')}
      </div>

      <details class="vida-details" id="wl-week">
        <summary><span class="label mb-0">Minha semana</span><span class="tiny muted trunc-1">${weekSum || 'movimento, sono, constância'}</span></summary>
        <div class="card col mb-3" style="gap:8px">
          <div class="between"><span class="small bold">Constância</span><span class="tiny muted">16 semanas</span></div>
          <div class="heat" role="img" aria-label="Dias com hábitos marcados nas últimas 16 semanas">${habitHeat(state, today).map((x) => `<i data-l="${x.level}"></i>`).join('')}</div>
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
        <p class="tiny muted mt-3">Metas gerais para adultos (OMS). Não substituem um profissional.</p>
      </details>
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
  'habit-edit': (el, render) => {
    const item = habitList().find((h) => h.id === el.dataset.id);
    openForm({
      title: item ? 'Editar hábito' : 'Novo hábito',
      body: `
        ${field('Hábito', input('hb-n', item?.label, 'maxlength="30" placeholder="Ex: Ler 5 minutos"'))}
        ${item ? '' : fillChips(HABIT_IDEAS.filter(([n]) => !habitList().some((h) => h.label === n)).map(([n, ico]) => [n, { 'hb-n': n, 'hb-i': ico }]))}
        <div class="field"><span class="label">Dias (nenhum marcado = todo dia)</span>
          <div class="habit-days">${DAYS_PT.map((x) => `<label><input type="checkbox" value="${x}" ${item?.days?.includes(x) ? 'checked' : ''}><span>${x}</span></label>`).join('')}</div></div>
        <div class="field mb-0"><span class="label">Ícone</span>
          <div class="habit-icos">${HABIT_ICONS.map((x) => `<label><input type="radio" name="hb-i" value="${x}" ${(item?.ico || 'target') === x ? 'checked' : ''}><span>${icon(x, 18)}</span></label>`).join('')}</div></div>`,
      list: editableHabits(), item: item && editableHabits().find((h) => h.id === item.id), make: {}, render,
      read: () => {
        if (!val('hb-n')) return 'Dê um nome para o hábito.';
        const days = [...document.querySelectorAll('.habit-days input:checked')].map((x) => x.value);
        return { label: val('hb-n'), days: days.length === 7 ? [] : days, ico: document.querySelector('.habit-icos input:checked')?.value || 'target' };
      }
    });
  }
};
