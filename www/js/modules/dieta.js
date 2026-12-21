import { state, saveState } from '../state.js';
import { DAYS_PT, uid, esc, todayISO, todayDayPT, fmtShortDate, nowHHMM, fmtDurationShort, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { reflectSyncToTasks } from '../services/sync.js';
import { playSfx } from '../services/sound.js';
import { RECIPE_POOL } from '../services/recipePool.js';
import { openKitchenMode } from '../services/kitchen.js';
import { tabGearButton } from '../services/tabConfig.js';
import {
  hasGeminiKey,
  callGeminiAPI,
  openGeminiWebWithPrompt,
  buildDietSuggestionPrompt,
  buildFullDietPlanPrompt
} from '../services/ai.js';

const MEAL_SLOTS = [
  { key: 'cafe', label: 'Café', fullLabel: 'Café da Manhã', category: 'cafe' },
  { key: 'almoco', label: 'Almoço', fullLabel: 'Almoço', category: 'principal' },
  { key: 'lanche', label: 'Lanche', fullLabel: 'Lanche', category: 'lanche' },
  { key: 'jantar', label: 'Jantar', fullLabel: 'Jantar', category: 'principal' }
];

const CATEGORY_LABELS = {
  cafe: 'Café da Manhã',
  principal: 'Almoço / Jantar',
  lanche: 'Lanche'
};

/* -------------------- CÁLCULO AUTOMÁTICO DO QUE PREPARAR E COMPRAR -------------------- */
function formatQty(qty, unit) {
  const n = Math.round(qty * 10) / 10;
  const u = String(unit || '').trim().toLowerCase();
  if (u === 'g' && n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, '').replace('.', ',')} kg`;
  if (u === 'ml' && n >= 1000) return `${(n / 1000).toFixed(2).replace(/\.00$/, '').replace('.', ',')} L`;
  return `${String(n).replace('.', ',')} ${unit || 'un'}`;
}

export function calcWeeklyPrepAndShopping() {
  const batchMap = new Map();
  const freshMap = new Map();
  let plannedMealsCount = 0;

  DAYS_PT.forEach(day => {
    const plan = state.diet.weekPlan[day];
    if (!plan) return;
    MEAL_SLOTS.forEach(slot => {
      const comboId = plan[slot.key];
      if (!comboId) return;
      const combo = state.diet.combos.find(c => c.id === comboId);
      if (!combo) return;
      plannedMealsCount++;

      (combo.ingredients || []).forEach(ing => {
        const name = String(ing.name || '').trim();
        const qty = Number(ing.qty) || 0;
        const unit = String(ing.unit || 'g').trim();
        if (!name || qty <= 0) return;

        const key = `${name.toLowerCase()}__${unit.toLowerCase()}`;
        const targetMap = ing.batch ? batchMap : freshMap;
        const prev = targetMap.get(key) || { key, name, unit, qty: 0, batch: !!ing.batch };
        prev.qty += qty;
        targetMap.set(key, prev);
      });
    });
  });

  return {
    plannedMealsCount,
    batchItems: Array.from(batchMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    freshItems: Array.from(freshMap.values()).sort((a, b) => a.name.localeCompare(b.name))
  };
}

function getComboForTodaySlot(slotKey) {
  const todayKey = todayDayPT();
  const comboId = state.diet.weekPlan?.[todayKey]?.[slotKey] || '';
  if (!comboId) return null;
  return state.diet.combos.find(c => c.id === comboId) || null;
}

function getLatestBio() {
  const list = state.diet.bioimpedance || [];
  return list.length ? list[0] : null;
}

function calcImc(weightKg, heightCm) {
  const w = Number(weightKg) || 0;
  const h = (Number(heightCm) || 0) / 100;
  if (!w || !h) return null;
  const val = w / (h * h);
  let cls = 'Normal';
  if (val < 18.5) cls = 'Abaixo';
  else if (val >= 30) cls = 'Obesidade';
  else if (val >= 25) cls = 'Sobrepeso';
  return { val: val.toFixed(1), cls };
}

function estimateTargetsFromBio(bio, goal = 'manter') {
  const w = Number(bio?.weightKg) || 75;
  const bmr = Number(bio?.bmr) || Math.round(w * 23);
  const tdee = Math.round(bmr * 1.45);
  let kcal = tdee;
  if (goal === 'secar') kcal = Math.max(1400, tdee - 400);
  else if (goal === 'ganhar') kcal = tdee + 300;
  const proteinG = Math.round(w * (goal === 'ganhar' ? 2.0 : 1.8));
  return { kcal, proteinG };
}

/* -------------------- RENDER DAS SUB-ABAS -------------------- */
function renderSubNav(activeSubTab) {
  const tabs = [
    ['today', 'Hoje'],
    ['plan', 'Semana'],
    ['recipes', 'Receitas'],
    ['bio', 'Bioimpedância'],
    ['prep', 'Preparo & Compras']
  ];
  return `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões da dieta">
        ${tabs.map(([id, lbl]) => `
          <button type="button" role="tab" aria-selected="${activeSubTab === id}" class="sub-tab ${activeSubTab === id ? 'active' : ''}" data-action="diet-sub" data-sub="${id}">${lbl}</button>
        `).join('')}
      </div>
      ${tabGearButton('02')}
    </div>
  `;
}

function renderTodaySubTab(subNav) {
  const todayDay = todayDayPT();
  const doneCount = state.diet.meals.filter(m => m.done).length;
  let totalKcal = 0;
  let totalProt = 0;

  state.diet.meals.forEach(meal => {
    const combo = meal.slotKey ? getComboForTodaySlot(meal.slotKey) : null;
    if (combo) {
      totalKcal += Number(combo.kcal) || 0;
      totalProt += Number(combo.proteinG) || 0;
    }
  });

  return `
    ${subNav}
    <div class="kpi-strip">
      <div class="kpi-cell">
        <span class="kpi-label">Hoje (${todayDay})</span>
        <span class="kpi-val primary">${doneCount} / ${state.diet.meals.length}</span>
        <div class="prog"><i style="width:${state.diet.meals.length ? Math.round((doneCount / state.diet.meals.length) * 100) : 0}%"></i></div>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Calorias do dia</span>
        <span class="kpi-val">${totalKcal ? `${totalKcal} kcal` : 'Livre'}</span>
        <span class="tiny dim mono">Da grade atual</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Proteína aprox.</span>
        <span class="kpi-val ${totalProt >= 100 ? 'primary' : ''}">${totalProt ? `${totalProt}g` : '—'}</span>
        <span class="tiny dim mono">Estimativa</span>
      </div>
    </div>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Cardápio de ${todayDay}</div>
          <div class="sec-title">Refeições de Hoje</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="open-kitchen-mode">${icon('flame', 13)} Modo Cozinha</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-generator">${icon('sparkles', 13)} Gerar Dieta</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="meal-add">+ Refeição</button>
        </div>
      </div>

      <div class="grid-2">
        ${state.diet.meals.map(meal => {
          const slotInfo = MEAL_SLOTS.find(s => s.key === meal.slotKey);
          const plannedCombo = meal.slotKey ? getComboForTodaySlot(meal.slotKey) : null;
          const matchingCombos = slotInfo
            ? state.diet.combos.filter(c => c.category === slotInfo.category)
            : state.diet.combos;
          const ingredientsText = plannedCombo?.ingredients?.length
            ? plannedCombo.ingredients.map(i => `${i.name} (${formatQty(i.qty, i.unit)})`).join(' · ')
            : '';

          return `
            <div class="card ${meal.done ? 'done-card' : ''} col">
              <div class="between">
                <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:10px" data-action="meal-toggle" data-id="${esc(meal.id)}" aria-pressed="${meal.done}">
                  <span class="chk ${meal.done ? 'on' : ''}" aria-hidden="true">${meal.done ? '✓' : ''}</span>
                  <div>
                    <div class="small bold ${meal.done ? 'strike' : ''}">${esc(meal.name)}</div>
                    <div class="tiny mono muted">${esc(meal.time)}${meal.doneAt ? ` · <span class="primary">feita ${esc(meal.doneAt)}</span>` : ''}</div>
                  </div>
                </button>
                <div class="row" style="gap:2px">
                  ${plannedCombo ? `<button type="button" class="btn btn-xs btn-ghost" data-action="open-kitchen-mode" data-id="${esc(plannedCombo.id)}" title="Abrir no Modo Cozinha">${icon('flame', 12)}</button>` : ''}
                  <button type="button" class="btn btn-icon" data-action="meal-edit" data-id="${esc(meal.id)}" aria-label="Editar refeição">${icon('edit', 12)}</button>
                  <button type="button" class="btn btn-icon danger" data-action="meal-del" data-id="${esc(meal.id)}" aria-label="Excluir refeição">${icon('trash', 12)}</button>
                </div>
              </div>

              ${plannedCombo ? `
                <div>
                  <div class="small primary bold">${esc(plannedCombo.name)}</div>
                  ${ingredientsText ? `<div class="tiny muted mt-1">${esc(ingredientsText)}</div>` : ''}
                  ${plannedCombo.prepNote ? `<div class="tiny dim mt-1">${esc(plannedCombo.prepNote)}</div>` : ''}
                  ${(plannedCombo.kcal || plannedCombo.proteinG) ? `
                    <div class="row-wrap mt-2">
                      ${plannedCombo.kcal ? `<span class="badge">${plannedCombo.kcal} kcal</span>` : ''}
                      ${plannedCombo.proteinG ? `<span class="badge badge-cyan">${plannedCombo.proteinG}g prot</span>` : ''}
                    </div>
                  ` : ''}
                </div>
              ` : `
                <p class="small muted">${esc(meal.customDesc || 'Refeição livre hoje — escolha abaixo ou gere um cardápio.')}</p>
              `}

              ${meal.slotKey ? `
                <div class="row mt-1">
                  <select class="select tiny flex-1" style="padding:5px 8px" aria-label="Trocar opção de ${esc(meal.name)}" data-action="diet-slot" data-day="${todayDay}" data-meal="${esc(meal.slotKey)}">
                    <option value="">Livre / Sem combo</option>
                    ${(matchingCombos.length ? matchingCombos : state.diet.combos).map(c =>
                      `<option value="${esc(c.id)}" ${plannedCombo?.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`
                    ).join('')}
                  </select>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

function renderPlanSubTab(subNav) {
  const calc = calcWeeklyPrepAndShopping();

  const comboOptionsForCategory = (category, selectedId) => {
    const primary = state.diet.combos.filter(c => c.category === category);
    const others = state.diet.combos.filter(c => c.category !== category);
    return (
      `<option value="">Livre</option>` +
      primary.map(c => `<option value="${esc(c.id)}" ${selectedId === c.id ? 'selected' : ''}>${esc(c.name.split('+')[0].trim())}</option>`).join('') +
      (others.length
        ? `<optgroup label="Outras categorias">${others.map(c => `<option value="${esc(c.id)}" ${selectedId === c.id ? 'selected' : ''}>${esc(c.name.split('+')[0].trim())}</option>`).join('')}</optgroup>`
        : '')
    );
  };

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Café · Almoço · Lanche · Jantar</div>
          <div class="sec-title">Grade Semanal</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-primary" data-action="diet-open-generator">${icon('sparkles', 12)} Gerador de Dieta</button>
          <button type="button" class="btn btn-xs btn-cyan" data-action="diet-autofill" data-mode="weekdays">Seg–Sex</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="week">Semana Toda</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="random">↻ Variar</button>
          <span class="badge">${calc.plannedMealsCount} ref.</span>
        </div>
      </div>

      <div class="grid-7 mb-4">
        ${DAYS_PT.map(day => {
          const slot = state.diet.weekPlan[day] || { cafe: '', almoco: '', lanche: '', jantar: '' };
          const isToday = day === todayDayPT();
          return `
            <div class="day-col" style="${isToday ? 'border-color:var(--primary)' : ''}">
              <h4>${day}${isToday ? ' ·' : ''}</h4>
              ${MEAL_SLOTS.map(ms => `
                <span class="slot-lbl">${ms.label}</span>
                <select class="select tiny" style="padding:4px" aria-label="${ms.fullLabel} ${day}" data-action="diet-slot" data-day="${day}" data-meal="${ms.key}">
                  ${comboOptionsForCategory(ms.category, slot[ms.key])}
                </select>
              `).join('')}
            </div>
          `;
        }).join('')}
      </div>

      <div class="between mb-2">
        <div class="small bold">Suas opções de cardápio (${state.diet.combos.length})</div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-action="diet-sub" data-sub="recipes">Ver Pool de Receitas</button>
          <button type="button" class="btn btn-xs btn-primary" data-action="combo-add">+ Nova Opção</button>
        </div>
      </div>

      ${['cafe', 'principal', 'lanche'].map(cat => {
        const list = state.diet.combos.filter(c => c.category === cat);
        return `
          <div class="mt-3">
            <div class="label">${CATEGORY_LABELS[cat]} (${list.length})</div>
            <div class="grid-2">
              ${list.map(combo => `
                <div class="card col" style="gap:6px">
                  <div class="between">
                    <div class="small bold">${esc(combo.name)}</div>
                    <div class="row" style="gap:2px">
                      <button type="button" class="btn btn-xs btn-ghost" data-action="open-kitchen-mode" data-id="${esc(combo.id)}" title="Cozinhar">${icon('flame', 12)}</button>
                      <button type="button" class="btn btn-icon" data-action="combo-edit" data-id="${esc(combo.id)}" aria-label="Editar opção">${icon('edit', 12)}</button>
                      <button type="button" class="btn btn-icon danger" data-action="combo-del" data-id="${esc(combo.id)}" aria-label="Excluir opção">${icon('trash', 12)}</button>
                    </div>
                  </div>
                  <div class="tiny muted">
                    ${(combo.ingredients || []).map(i => `${esc(i.name)} ${esc(formatQty(i.qty, i.unit))}`).join(' · ') || 'Sem ingredientes'}
                  </div>
                  <div class="row-wrap">
                    ${combo.kcal ? `<span class="badge">${combo.kcal} kcal</span>` : ''}
                    ${combo.proteinG ? `<span class="badge badge-cyan">${combo.proteinG}g prot</span>` : ''}
                  </div>
                </div>
              `).join('') || `<p class="tiny dim">Nenhuma opção cadastrada.</p>`}
            </div>
          </div>
        `;
      }).join('')}
    </section>
  `;
}

function renderRecipesSubTab(subNav) {
  const catFilter = state.ui.recipeCatFilter || 'all';
  const search = String(state.ui.recipeSearch || '').trim().toLowerCase();

  const filtered = RECIPE_POOL.filter(r => {
    if (catFilter !== 'all' && r.category !== catFilter) return false;
    if (search) {
      const hay = `${r.name} ${r.prepNote} ${(r.ingredients || []).map(i => i.name).join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Catálogo prático com passos & timers</div>
          <div class="sec-title">Pool de Receitas (${filtered.length})</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="open-kitchen-mode">${icon('flame', 13)} Abrir Cozinha</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-generator">${icon('sparkles', 13)} Gerar com IA</button>
        </div>
      </div>

      <div class="row-wrap mb-3" style="gap:6px">
        <input class="input flex-1" style="min-width:190px" id="diet-rec-search" value="${esc(state.ui.recipeSearch || '')}" placeholder="Buscar por frango, ovo, tapioca, airfryer..." data-action="diet-rec-search">
        ${[['all', 'Todas'], ['cafe', 'Café'], ['principal', 'Almoço/Jantar'], ['lanche', 'Lanches']].map(([id, lbl]) => `
          <button type="button" class="btn btn-xs ${catFilter === id ? 'btn-primary' : 'btn-ghost'}" data-action="diet-rec-cat" data-cat="${id}">${lbl}</button>
        `).join('')}
      </div>

      <div class="grid-2">
        ${filtered.map(r => {
          const alreadyAdded = state.diet.combos.some(c => c.name.toLowerCase() === r.name.toLowerCase());
          return `
            <div class="card col" style="gap:7px">
              <div class="between">
                <span class="badge">${CATEGORY_LABELS[r.category]}</span>
                <span class="tiny mono muted">${r.timeMin} min · ${r.kcal} kcal · <strong class="primary">${r.proteinG}g prot</strong></span>
              </div>
              <div class="small bold">${esc(r.name)}</div>
              <div class="tiny muted">${esc(r.prepNote)}</div>
              <div class="tiny dim">
                <strong>Ingredientes:</strong> ${(r.ingredients || []).map(i => `${esc(i.name)} (${i.qty}${i.unit})`).join(', ')}
              </div>
              <div class="row-wrap mt-1">
                <button type="button" class="btn btn-xs btn-primary" data-action="open-kitchen-mode" data-id="${esc(r.id)}">${icon('flame', 12)} Cozinhar agora</button>
                <button type="button" class="btn btn-xs ${alreadyAdded ? 'btn-ghost' : 'btn-cyan'}" data-action="recipe-add-combo" data-id="${esc(r.id)}">${alreadyAdded ? '✓ No Cardápio' : '+ Add ao Cardápio'}</button>
              </div>
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhuma receita encontrada para esse filtro.</p>`}
      </div>
    </section>
  `;
}

function renderBioSubTab(subNav) {
  const list = state.diet.bioimpedance || [];
  const latest = list[0] || null;
  const prev = list[1] || null;
  const imc = latest ? calcImc(latest.weightKg, latest.heightCm) : null;
  const delta = (curr, old, unit = '', lowerIsBetter = false) => {
    if (curr == null || old == null || curr === '' || old === '') return '';
    const diff = Math.round((Number(curr) - Number(old)) * 10) / 10;
    if (!diff) return '<span class="tiny dim">0</span>';
    const good = lowerIsBetter ? diff < 0 : diff > 0;
    return `<span class="tiny mono ${good ? 'bio-delta-good' : 'bio-delta-warn'}">${diff > 0 ? '+' : ''}${diff}${unit}</span>`;
  };

  const tCut = latest ? estimateTargetsFromBio(latest, 'secar') : null;
  const tMaint = latest ? estimateTargetsFromBio(latest, 'manter') : null;
  const tBulk = latest ? estimateTargetsFromBio(latest, 'ganhar') : null;

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Acompanhamento corporal</div>
          <div class="sec-title">Bioimpedância</div>
          <div class="sec-sub">Registre peso, % gordura, massa muscular e TMB — o Gerador de Dieta usa esses números automaticamente.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="bio-add">+ Nova Medição</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-generator">${icon('sparkles', 13)} Gerar Dieta com estes dados</button>
        </div>
      </div>

      ${latest ? `
        <div class="bio-grid mb-3">
          <div class="card col" style="gap:3px">
            <span class="kpi-label">Peso</span>
            <div class="row" style="gap:6px"><strong class="kpi-val primary">${latest.weightKg} kg</strong>${delta(latest.weightKg, prev?.weightKg, 'kg', false)}</div>
            <span class="tiny dim">${latest.heightCm ? `${latest.heightCm} cm` : '—'}</span>
          </div>
          <div class="card col" style="gap:3px">
            <span class="kpi-label">Gordura Corporal</span>
            <div class="row" style="gap:6px"><strong class="kpi-val">${latest.bodyFatPct ? `${latest.bodyFatPct}%` : '—'}</strong>${delta(latest.bodyFatPct, prev?.bodyFatPct, '%', true)}</div>
            <span class="tiny dim">Visceral: ${latest.visceralFat || '—'}</span>
          </div>
          <div class="card col" style="gap:3px">
            <span class="kpi-label">Massa Muscular</span>
            <div class="row" style="gap:6px"><strong class="kpi-val primary">${latest.muscleKg ? `${latest.muscleKg} kg` : '—'}</strong>${delta(latest.muscleKg, prev?.muscleKg, 'kg', false)}</div>
            <span class="tiny dim">Água: ${latest.waterPct ? `${latest.waterPct}%` : '—'}</span>
          </div>
          <div class="card col" style="gap:3px">
            <span class="kpi-label">IMC & TMB</span>
            <strong class="kpi-val">${imc ? imc.val : '—'}</strong>
            <span class="tiny dim">${imc ? imc.cls : ''}${latest.bmr ? ` · ${latest.bmr} kcal/dia` : ''}</span>
          </div>
        </div>

        <div class="card col mb-3">
          <div class="small bold">Metas Diárias Estimadas (baseadas na sua última bioimpedância)</div>
          <div class="grid-3">
            <div class="card" style="padding:8px 10px">
              <div class="tiny mono muted">SECAR (DÉFICIT)</div>
              <div class="small bold primary">${tCut.kcal} kcal · ${tCut.proteinG}g prot</div>
            </div>
            <div class="card" style="padding:8px 10px">
              <div class="tiny mono muted">MANTER</div>
              <div class="small bold">${tMaint.kcal} kcal · ${tMaint.proteinG}g prot</div>
            </div>
            <div class="card" style="padding:8px 10px">
              <div class="tiny mono muted">GANHAR MASSA</div>
              <div class="small bold primary">${tBulk.kcal} kcal · ${tBulk.proteinG}g prot</div>
            </div>
          </div>
        </div>
      ` : `
        <div class="card mb-3">
          <p class="small muted">Nenhuma medição registrada ainda. Clique em <strong>+ Nova Medição</strong> para anotar os dados da sua balança de bioimpedância ou avaliação física.</p>
        </div>
      `}

      <div class="label">Histórico de Medições (${list.length})</div>
      <div class="col" style="gap:6px">
        ${list.map(entry => {
          const entryImc = calcImc(entry.weightKg, entry.heightCm);
          return `
            <div class="card between">
              <div>
                <div class="small bold">${fmtShortDate(entry.date)} — <span class="primary">${entry.weightKg} kg</span>${entry.bodyFatPct ? ` · ${entry.bodyFatPct}% gord` : ''}${entry.muscleKg ? ` · ${entry.muscleKg} kg músc` : ''}</div>
                <div class="tiny muted">
                  ${entryImc ? `IMC ${entryImc.val} (${entryImc.cls})` : ''}
                  ${entry.waterPct ? ` · Água ${entry.waterPct}%` : ''}
                  ${entry.visceralFat ? ` · Visceral ${entry.visceralFat}` : ''}
                  ${entry.bmr ? ` · TMB ${entry.bmr} kcal` : ''}
                  ${entry.note ? ` · ${esc(entry.note)}` : ''}
                </div>
              </div>
              <button type="button" class="btn btn-icon danger" data-action="bio-del" data-id="${esc(entry.id)}" aria-label="Excluir medição">${icon('trash', 13)}</button>
            </div>
          `;
        }).join('') || `<p class="tiny dim">Sem histórico ainda.</p>`}
      </div>
    </section>
  `;
}

function renderPrepSubTab(subNav) {
  const calc = calcWeeklyPrepAndShopping();

  const renderAutoItemRow = (item) => {
    const done = !!state.diet.shoppingAutoDone[item.key];
    return `
      <button type="button" class="sub-row" data-action="shop-auto-toggle" data-name="${esc(item.key)}" style="justify-content:space-between;width:100%">
        <span class="row">
          <span class="chk ${done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${done ? '✓' : ''}</span>
          <span class="small ${done ? 'strike' : ''}">${esc(item.name)}</span>
        </span>
        <span class="tiny mono primary">${esc(formatQty(item.qty, item.unit))}</span>
      </button>
    `;
  };

  return `
    ${subNav}
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Calculado da sua grade semanal</div>
          <div class="sec-title">Quanto Preparar & Comprar</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-ghost" data-action="shop-reset-checks">Limpar checks</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="open-kitchen-mode">${icon('flame', 13)} Abrir Modo Cozinha</button>
        </div>
      </div>

      <div class="grid-2 mb-3">
        <div class="card col">
          <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
            <div>
              <strong class="small primary">Cozinhar em Lote</strong>
              <div class="tiny dim">Totais para a semana</div>
            </div>
            <span class="badge badge-cyan">${calc.batchItems.length} itens</span>
          </div>
          ${calc.batchItems.map(renderAutoItemRow).join('') || `<p class="tiny dim">Marque ingredientes como "lote" nos combos.</p>`}
        </div>

        <div class="card col">
          <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
            <div>
              <strong class="small">Mercado / Frescos & Extras</strong>
              <div class="tiny dim">Café, lanches e itens manuais</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="shop-add">+ Extra</button>
          </div>

          ${calc.freshItems.map(renderAutoItemRow).join('') || `<p class="tiny dim">Preencha cafés e lanches na Grade.</p>`}

          ${state.diet.shoppingManual.length ? `<div class="label mt-2 mb-0">Extras manuais</div>` : ''}
          ${state.diet.shoppingManual.map(item => `
            <div class="row between">
              <button type="button" class="sub-row flex-1" data-action="shop-man-toggle" data-id="${esc(item.id)}">
                <span class="chk ${item.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
                <span class="small ${item.done ? 'strike' : ''}">${esc(item.text)}</span>
              </button>
              <button type="button" class="btn btn-icon danger" data-action="shop-man-del" data-id="${esc(item.id)}" aria-label="Remover item">${icon('trash', 12)}</button>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card col">
        <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
          <div>
            <strong class="small">Roteiro de Cozinha</strong>
            <div class="tiny dim">Também aparece no Modo Cozinha para disparar timers simultâneos</div>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="prep-add">+ Passo</button>
        </div>

        ${state.diet.prepSteps.map(step => `
          <div class="health-row">
            <button type="button" class="row flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:9px" data-action="prep-toggle" data-id="${esc(step.id)}">
              <span class="chk ${step.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${step.done ? '✓' : ''}</span>
              <div>
                <div class="small ${step.done ? 'strike' : ''}">${esc(step.title)}</div>
                ${step.durationSec ? `<div class="tiny dim mono">${fmtDurationShort(step.durationSec)}</div>` : ''}
              </div>
            </button>
            <div class="row" style="gap:0">
              <button type="button" class="btn btn-icon" data-action="prep-edit" data-id="${esc(step.id)}" aria-label="Editar passo">${icon('edit', 12)}</button>
              <button type="button" class="btn btn-icon danger" data-action="prep-del" data-id="${esc(step.id)}" aria-label="Excluir passo">${icon('trash', 12)}</button>
            </div>
          </div>
        `).join('')}
      </div>
    </section>
  `;
}

export function renderDieta() {
  const activeSubTab = state.subTabs.diet || 'today';
  const subNav = renderSubNav(activeSubTab);

  if (activeSubTab === 'plan') return renderPlanSubTab(subNav);
  if (activeSubTab === 'recipes') return renderRecipesSubTab(subNav);
  if (activeSubTab === 'bio') return renderBioSubTab(subNav);
  if (activeSubTab === 'prep') return renderPrepSubTab(subNav);
  return renderTodaySubTab(subNav);
}

/* -------------------- MODAIS: GERADOR DE DIETA (IA + OFFLINE) -------------------- */
function applyGeneratedCombosAndFillWeek(combos, render) {
  const addedIds = { cafe: [], principal: [], lanche: [] };
  combos.forEach(item => {
    const cat = ['cafe', 'principal', 'lanche'].includes(item.category) ? item.category : 'principal';
    const id = uid('cb');
    state.diet.combos.push({
      id,
      name: item.name || 'Refeição',
      category: cat,
      kcal: Number(item.kcal) || 0,
      proteinG: Number(item.proteinG) || 0,
      prepNote: item.prepNote || '',
      steps: Array.isArray(item.steps) ? item.steps : [],
      timers: Array.isArray(item.timers) ? item.timers : [],
      ingredients: Array.isArray(item.ingredients) ? item.ingredients : []
    });
    addedIds[cat].push(id);
  });

  DAYS_PT.forEach((day, idx) => {
    state.diet.weekPlan[day] = {
      cafe: addedIds.cafe.length ? addedIds.cafe[idx % addedIds.cafe.length] : (state.diet.weekPlan[day]?.cafe || ''),
      almoco: addedIds.principal.length ? addedIds.principal[idx % addedIds.principal.length] : (state.diet.weekPlan[day]?.almoco || ''),
      lanche: addedIds.lanche.length ? addedIds.lanche[idx % addedIds.lanche.length] : (state.diet.weekPlan[day]?.lanche || ''),
      jantar: addedIds.principal.length ? addedIds.principal[(idx + 1) % addedIds.principal.length] : (state.diet.weekPlan[day]?.jantar || '')
    };
  });

  saveState();
  playSfx('complete');
  closeModal();
  render();
}

function openDietGeneratorModal(render) {
  const latestBio = getLatestBio();
  const est = estimateTargetsFromBio(latestBio, 'manter');
  const bioSummary = latestBio
    ? `Peso ${latestBio.weightKg}kg, altura ${latestBio.heightCm || '?'}cm, gordura ${latestBio.bodyFatPct || '?'}%, músculo ${latestBio.muscleKg || '?'}kg, TMB ${latestBio.bmr || '?'}kcal.`
    : '';

  openModal(
    'Gerador de Dieta (IA + Offline)',
    `
      <div class="col">
        ${latestBio ? `
          <div class="card" style="border-color:var(--primary-line);background:var(--primary-soft)">
            <div class="tiny bold primary">Bioimpedância carregada automaticamente</div>
            <div class="tiny muted">${esc(bioSummary)}</div>
          </div>
        ` : `
          <div class="tiny muted">Dica: registre sua bioimpedância na aba <strong>Bioimpedância</strong> para metas ainda mais precisas.</div>
        `}

        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Objetivo</label>
            <select class="select" id="dg-goal">
              <option value="secar">Perder Gordura (Déficit)</option>
              <option value="manter" selected>Manter Peso & Saúde</option>
              <option value="ganhar">Ganhar Massa Muscular</option>
            </select>
          </div>
          <div class="field mb-0">
            <label class="label">Orçamento</label>
            <select class="select" id="dg-budget">
              <option value="econômico">Econômico (ovos, frango, arroz)</option>
              <option value="equilibrado" selected>Equilibrado</option>
              <option value="livre">Livre / Variado</option>
            </select>
          </div>
        </div>

        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Meta Calórica (kcal/dia)</label>
            <input class="input" type="number" id="dg-kcal" value="${est.kcal}">
          </div>
          <div class="field mb-0">
            <label class="label">Meta Proteína (g/dia)</label>
            <input class="input" type="number" id="dg-prot" value="${est.proteinG}">
          </div>
        </div>

        <div class="field mb-0">
          <label class="label">Restrições ou preferências</label>
          <input class="input" id="dg-rest" placeholder="Ex: sem lactose, não gosto de peixe, prático para marmita">
        </div>

        <div class="col mt-1" style="gap:6px">
          <button type="button" class="btn btn-primary" id="dg-run-offline">⚡ Gerar Dieta Pronta Agora (Offline — do Pool)</button>
          ${hasGeminiKey()
            ? `<button type="button" class="btn btn-cyan" id="dg-run-ai">✦ Gerar Dieta Personalizada com Gemini IA</button>`
            : `<button type="button" class="btn btn-cyan" id="dg-run-web">✦ Gerar Prompt e Abrir no Gemini Web</button>`
          }
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

  const goalSel = document.getElementById('dg-goal');
  goalSel.onchange = () => {
    const next = estimateTargetsFromBio(latestBio, goalSel.value);
    document.getElementById('dg-kcal').value = next.kcal;
    document.getElementById('dg-prot').value = next.proteinG;
  };

  document.getElementById('dg-run-offline').onclick = () => {
    const goal = goalSel.value;
    const rest = document.getElementById('dg-rest').value.toLowerCase();
    const excludeWords = rest.split(/[,;]+/).map(s => s.replace(/sem|não gosto de|nao gosto de/gi, '').trim()).filter(w => w.length > 2);

    const eligible = RECIPE_POOL.filter(r => {
      const hay = `${r.name} ${(r.ingredients || []).map(i => i.name).join(' ')}`.toLowerCase();
      return !excludeWords.some(w => hay.includes(w));
    });

    const sortByGoal = (arr) => [...arr].sort((a, b) => {
      if (goal === 'secar') return (a.kcal - b.kcal) || (b.proteinG - a.proteinG);
      if (goal === 'ganhar') return (b.proteinG - a.proteinG) || (b.kcal - a.kcal);
      return b.proteinG - a.proteinG;
    });

    const picked = [
      ...sortByGoal(eligible.filter(r => r.category === 'cafe')).slice(0, 2),
      ...sortByGoal(eligible.filter(r => r.category === 'principal')).slice(0, 3),
      ...sortByGoal(eligible.filter(r => r.category === 'lanche')).slice(0, 2)
    ];

    if (!picked.length) return toast('Nenhuma receita compatível com as restrições.', 'amber');
    applyGeneratedCombosAndFillWeek(picked, render);
    toast(`Dieta gerada com ${picked.length} receitas e grade preenchida!`, 'emerald');
  };

  const aiBtn = document.getElementById('dg-run-ai');
  if (aiBtn) {
    aiBtn.onclick = async () => {
      aiBtn.disabled = true;
      aiBtn.textContent = 'Gerando dieta com Gemini...';
      try {
        const prompt = buildFullDietPlanPrompt({
          goal: goalSel.options[goalSel.selectedIndex].text,
          kcalTarget: document.getElementById('dg-kcal').value,
          proteinTarget: document.getElementById('dg-prot').value,
          restrictions: document.getElementById('dg-rest').value.trim(),
          budget: document.getElementById('dg-budget').value,
          bioSummary
        });
        const res = await callGeminiAPI(prompt, { expectJson: true });
        const list = Array.isArray(res?.combos) ? res.combos : [];
        if (!list.length) throw new Error('A IA não retornou opções válidas.');
        applyGeneratedCombosAndFillWeek(list, render);
        toast(res.summary || `Dieta IA gerada com ${list.length} opções!`, 'emerald');
      } catch (err) {
        toast(err.message || 'Erro ao gerar com IA.', 'rose');
        aiBtn.disabled = false;
        aiBtn.textContent = '✦ Gerar Dieta Personalizada com Gemini IA';
      }
    };
  }

  const webBtn = document.getElementById('dg-run-web');
  if (webBtn) {
    webBtn.onclick = () => {
      const prompt = buildFullDietPlanPrompt({
        goal: goalSel.options[goalSel.selectedIndex].text,
        kcalTarget: document.getElementById('dg-kcal').value,
        proteinTarget: document.getElementById('dg-prot').value,
        restrictions: document.getElementById('dg-rest').value.trim(),
        budget: document.getElementById('dg-budget').value,
        bioSummary
      });
      openGeminiWebWithPrompt(prompt);
    };
  }
}

/* -------------------- MODAL BIOIMPEDÂNCIA -------------------- */
function openBioModal(render) {
  const prev = getLatestBio();
  openModal(
    'Nova Medição de Bioimpedância',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Data</label><input class="input" type="date" id="fb-date" value="${todayISO()}"></div>
        <div class="field"><label class="label">Peso (kg) *</label><input class="input" type="number" step="0.1" id="fb-w" value="${esc(prev?.weightKg || '')}" placeholder="Ex: 74.5"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Altura (cm)</label><input class="input" type="number" id="fb-h" value="${esc(prev?.heightCm || '')}" placeholder="Ex: 175"></div>
        <div class="field"><label class="label">Gordura Corporal (%)</label><input class="input" type="number" step="0.1" id="fb-bf" placeholder="Ex: 18.5"></div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label">Massa Muscular (kg)</label><input class="input" type="number" step="0.1" id="fb-ms" placeholder="Ex: 34.2"></div>
        <div class="field"><label class="label">Água Corporal (%)</label><input class="input" type="number" step="0.1" id="fb-wat" placeholder="Ex: 58.0"></div>
        <div class="field"><label class="label">Gordura Visceral</label><input class="input" type="number" step="1" id="fb-vis" placeholder="Ex: 6"></div>
      </div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">TMB (kcal/dia)</label><input class="input" type="number" id="fb-bmr" placeholder="Ex: 1720"></div>
        <div class="field mb-0"><label class="label">Observação</label><input class="input" id="fb-note" placeholder="Ex: Em jejum pela manhã"></div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fb-save">Salvar Medição</button>
    `
  );

  document.getElementById('fb-save').onclick = () => {
    const weightKg = Number(document.getElementById('fb-w').value);
    if (!weightKg || weightKg <= 0) return toast('Informe o peso em kg.', 'amber');
    state.diet.bioimpedance = state.diet.bioimpedance || [];
    state.diet.bioimpedance.unshift({
      id: uid('bio'),
      date: document.getElementById('fb-date').value || todayISO(),
      weightKg,
      heightCm: Number(document.getElementById('fb-h').value) || 0,
      bodyFatPct: Number(document.getElementById('fb-bf').value) || 0,
      muscleKg: Number(document.getElementById('fb-ms').value) || 0,
      waterPct: Number(document.getElementById('fb-wat').value) || 0,
      visceralFat: Number(document.getElementById('fb-vis').value) || 0,
      bmr: Number(document.getElementById('fb-bmr').value) || 0,
      note: document.getElementById('fb-note').value.trim()
    });
    saveState();
    playSfx('check');
    closeModal();
    render();
    toast('Bioimpedância registrada!', 'emerald');
  };
}

/* -------------------- MODAIS DE COMBO / PASSO / REFEIÇÃO -------------------- */
function serializeIngredients(ingredients) {
  return (ingredients || [])
    .map(i => `${i.name} | ${i.qty} | ${i.unit || 'g'}${i.batch ? ' | lote' : ''}`)
    .join('\n');
}

function parseIngredientsText(text, defaultBatch) {
  return String(text || '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const parts = line.split('|').map(p => p.trim());
      const name = parts[0] || '';
      const qty = Math.max(0, Number(String(parts[1] || '1').replace(',', '.')) || 1);
      const unit = parts[2] || 'g';
      const batchFlag = parts[3] ? /lote|prep|sim|true/i.test(parts[3]) : defaultBatch;
      return { name, qty, unit, batch: batchFlag };
    })
    .filter(i => i.name);
}

function openComboModal(combo, render) {
  const cat = combo?.category || 'principal';
  openModal(
    combo ? 'Editar Opção de Refeição' : 'Nova Opção de Refeição',
    `
      <div class="grid-2">
        <div class="field">
          <label class="label">Nome da refeição</label>
          <input class="input" id="fc-nm" value="${esc(combo ? combo.name : '')}" placeholder="Ex: Frango + Arroz + Legumes">
        </div>
        <div class="field">
          <label class="label">Categoria</label>
          <select class="select" id="fc-cat">
            <option value="cafe" ${cat === 'cafe' ? 'selected' : ''}>Café da Manhã</option>
            <option value="principal" ${cat === 'principal' ? 'selected' : ''}>Almoço / Jantar</option>
            <option value="lanche" ${cat === 'lanche' ? 'selected' : ''}>Lanche</option>
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Calorias aprox.</label><input class="input" type="number" min="0" id="fc-kcal" value="${esc(combo ? combo.kcal : 0)}"></div>
        <div class="field"><label class="label">Proteína (g)</label><input class="input" type="number" min="0" id="fc-prot" value="${esc(combo ? combo.proteinG : 0)}"></div>
      </div>
      <div class="field">
        <label class="label">Ingredientes (Nome | Qtd | Unidade | lote)</label>
        <textarea class="textarea mono" style="min-height:95px;font-size:12px" id="fc-ing">${esc(combo ? serializeIngredients(combo.ingredients) : '')}</textarea>
      </div>
      <div class="field">
        <label class="label">Passos da receita (um por linha — aparecem no Modo Cozinha)</label>
        <textarea class="textarea" style="min-height:70px" id="fc-steps">${esc(combo && Array.isArray(combo.steps) ? combo.steps.join('\n') : '')}</textarea>
      </div>
      <div class="field mb-0">
        <label class="label">Dica rápida</label>
        <input class="input" id="fc-note" value="${esc(combo ? combo.prepNote : '')}">
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fc-save">Salvar</button>
    `
  );

  document.getElementById('fc-save').onclick = () => {
    const name = document.getElementById('fc-nm').value.trim();
    if (!name) return toast('Informe o nome da opção.', 'amber');
    const category = document.getElementById('fc-cat').value;
    const steps = document.getElementById('fc-steps').value.split('\n').map(s => s.trim()).filter(Boolean);
    const payload = {
      name,
      category,
      kcal: Math.max(0, Number(document.getElementById('fc-kcal').value) || 0),
      proteinG: Math.max(0, Number(document.getElementById('fc-prot').value) || 0),
      prepNote: document.getElementById('fc-note').value.trim(),
      steps,
      ingredients: parseIngredientsText(document.getElementById('fc-ing').value, category === 'principal')
    };
    if (combo) Object.assign(combo, payload);
    else state.diet.combos.push({ id: uid('cb'), timers: [], ...payload });

    saveState();
    playSfx('pop');
    closeModal();
    render();
    toast('Opção salva!', 'emerald');
  };
}

function openPrepStepModal(step, render) {
  openModal(
    step ? 'Editar Passo' : 'Novo Passo de Preparo',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fp-t" value="${esc(step ? step.title : '')}"></div>
      <div class="field"><label class="label">Duração (segundos)</label><input class="input" type="number" min="0" id="fp-s" value="${esc(step ? step.durationSec : 900)}"></div>
    `,
    `<button type="button" class="btn btn-primary" id="fp-save">Salvar</button>`
  );

  document.getElementById('fp-save').onclick = () => {
    const title = document.getElementById('fp-t').value.trim();
    if (!title) return;
    const durationSec = Math.max(0, Number(document.getElementById('fp-s').value) || 0);
    if (step) {
      step.title = title;
      step.durationSec = durationSec;
    } else {
      state.diet.prepSteps.push({ id: uid('ps'), title, durationSec, done: false, preTasks: [], subTasks: [] });
    }
    saveState();
    closeModal();
    render();
  };
}

function openMealModal(meal, render) {
  openModal(
    meal ? 'Editar Refeição' : 'Nova Refeição',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome</label><input class="input" id="fml-n" value="${esc(meal ? meal.name : '')}"></div>
        <div class="field"><label class="label">Horário</label><input class="input" id="fml-h" value="${esc(meal ? meal.time : '12:00')}"></div>
      </div>
      <div class="field">
        <label class="label">Vínculo com a Grade Semanal</label>
        <select class="select" id="fml-slot">
          <option value="" ${!meal?.slotKey ? 'selected' : ''}>— Sem vínculo —</option>
          ${MEAL_SLOTS.map(s => `<option value="${s.key}" ${meal?.slotKey === s.key ? 'selected' : ''}>${s.fullLabel}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label class="label">Descrição quando estiver Livre</label><textarea class="textarea" id="fml-d">${esc(meal ? meal.customDesc : '')}</textarea></div>
    `,
    `<button type="button" class="btn btn-primary" id="fml-save">Salvar</button>`
  );

  document.getElementById('fml-save').onclick = () => {
    const name = document.getElementById('fml-n').value.trim();
    if (!name) return;
    const payload = {
      name,
      time: document.getElementById('fml-h').value.trim(),
      slotKey: document.getElementById('fml-slot').value,
      customDesc: document.getElementById('fml-d').value.trim()
    };
    if (meal) Object.assign(meal, payload);
    else state.diet.meals.push({ id: uid('ml'), ...payload, done: false, doneAt: null });
    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'diet-sub': (el, render) => {
    state.subTabs.diet = el.dataset.sub;
    playSfx('click');
    saveState();
    render();
  },
  'diet-open-generator': (_, render) => openDietGeneratorModal(render),
  'diet-open-ideas': (_, render) => openDietGeneratorModal(render),
  'diet-rec-cat': (el, render) => {
    state.ui.recipeCatFilter = el.dataset.cat;
    render();
  },
  'recipe-add-combo': (el, render) => {
    const rec = RECIPE_POOL.find(r => r.id === el.dataset.id);
    if (!rec) return;
    state.diet.combos.push({ id: uid('cb'), ...structuredClone(rec) });
    saveState();
    playSfx('pop');
    render();
    toast(`"${rec.name}" adicionada ao cardápio!`, 'emerald');
  },
  'bio-add': (_, render) => openBioModal(render),
  'bio-del': (el, render) => {
    state.diet.bioimpedance = (state.diet.bioimpedance || []).filter(b => b.id !== el.dataset.id);
    saveState();
    render();
  },
  'diet-autofill': (el, render) => {
    const mode = el.dataset.mode;
    const cafes = state.diet.combos.filter(c => c.category === 'cafe');
    const princs = state.diet.combos.filter(c => c.category === 'principal');
    const lanches = state.diet.combos.filter(c => c.category === 'lanche');
    const pick = (arr, idx) => {
      if (!arr.length) return '';
      if (mode === 'random') return arr[Math.floor(Math.random() * arr.length)].id;
      return arr[idx % arr.length].id;
    };
    const daysToFill = mode === 'weekdays' ? 5 : 7;
    DAYS_PT.forEach((day, idx) => {
      if (idx < daysToFill) {
        state.diet.weekPlan[day] = {
          cafe: pick(cafes, idx),
          almoco: pick(princs, idx),
          lanche: pick(lanches, idx),
          jantar: pick(princs, idx + 1)
        };
      } else {
        state.diet.weekPlan[day] = { cafe: pick(cafes, idx), almoco: '', lanche: '', jantar: '' };
      }
    });
    saveState();
    playSfx('pop');
    render();
    toast('Grade semanal preenchida!', 'emerald');
  },
  'combo-add': (_, render) => openComboModal(null, render),
  'combo-edit': (el, render) => openComboModal(state.diet.combos.find(c => c.id === el.dataset.id), render),
  'combo-del': (el, render) => {
    state.diet.combos = state.diet.combos.filter(c => c.id !== el.dataset.id);
    saveState();
    render();
  },
  'shop-auto-toggle': (el, render) => {
    const key = el.dataset.name;
    state.diet.shoppingAutoDone[key] = !state.diet.shoppingAutoDone[key];
    playSfx(state.diet.shoppingAutoDone[key] ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'shop-reset-checks': (_, render) => {
    state.diet.shoppingAutoDone = {};
    state.diet.shoppingManual.forEach(item => { item.done = false; });
    state.diet.prepSteps.forEach(step => { step.done = false; });
    saveState();
    render();
    toast('Checks limpos!', 'emerald');
  },
  'shop-add': (_, render) => {
    openModal(
      'Adicionar Item Extra de Mercado',
      `<input class="input" id="fs-txt" placeholder="Ex: Azeite, temperos, papel toalha">`,
      `<button type="button" class="btn btn-primary" id="fs-save">Adicionar</button>`
    );
    document.getElementById('fs-save').onclick = () => {
      const text = document.getElementById('fs-txt').value.trim();
      if (!text) return;
      state.diet.shoppingManual.push({ id: uid('sm'), text, done: false });
      saveState();
      closeModal();
      render();
    };
  },
  'shop-man-toggle': (el, render) => {
    const item = state.diet.shoppingManual.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.done = !item.done;
    playSfx(item.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'shop-man-del': (el, render) => {
    state.diet.shoppingManual = state.diet.shoppingManual.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  },
  'prep-toggle': (el, render) => {
    const step = state.diet.prepSteps.find(x => x.id === el.dataset.id);
    if (!step) return;
    step.done = !step.done;
    playSfx(step.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'prep-add': (_, render) => openPrepStepModal(null, render),
  'prep-edit': (el, render) => openPrepStepModal(state.diet.prepSteps.find(x => x.id === el.dataset.id), render),
  'prep-del': (el, render) => {
    state.diet.prepSteps = state.diet.prepSteps.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  },
  'meal-toggle': (el, render) => {
    const meal = state.diet.meals.find(x => x.id === el.dataset.id);
    if (!meal) return;
    meal.done = !meal.done;
    meal.doneAt = meal.done ? nowHHMM() : null;
    reflectSyncToTasks('meal', meal.id, meal.done);
    playSfx(meal.done ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'meal-add': (_, render) => openMealModal(null, render),
  'meal-edit': (el, render) => openMealModal(state.diet.meals.find(x => x.id === el.dataset.id), render),
  'meal-del': (el, render) => {
    state.diet.meals = state.diet.meals.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  }
};

export function handleDietaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleDietaChange(act, el, render) {
  if (act === 'diet-slot') {
    const day = el.dataset.day;
    const meal = el.dataset.meal;
    state.diet.weekPlan[day] = state.diet.weekPlan[day] || { cafe: '', almoco: '', lanche: '', jantar: '' };
    state.diet.weekPlan[day][meal] = el.value;
    saveState();
    render();
    return true;
  }
  return false;
}

export function handleDietaInput(act, el, render) {
  if (act === 'diet-rec-search') {
    state.ui.recipeSearch = el.value;
    render();
    const next = document.getElementById('diet-rec-search');
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
    return true;
  }
  return false;
}
