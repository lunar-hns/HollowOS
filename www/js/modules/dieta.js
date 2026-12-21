import { state, saveState } from '../state.js';
import { DAYS_PT, uid, esc, todayDayPT, nowHHMM, fmtDurationShort, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { reflectSyncToTasks } from '../services/sync.js';
import { hasGeminiKey, callGeminiAPI, openGeminiWebWithPrompt, buildDietSuggestionPrompt } from '../services/ai.js';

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

/** Ideias prontas para quem não tem dieta montada ainda */
const IDEA_CATALOG = [
  {
    name: 'Tapioca com ovos e queijo + Café',
    category: 'cafe',
    kcal: 360,
    proteinG: 20,
    prepNote: 'Rápida na frigideira em 5 min.',
    ingredients: [
      { name: 'Goma de tapioca', qty: 60, unit: 'g', batch: false },
      { name: 'Ovos', qty: 2, unit: 'un', batch: false },
      { name: 'Queijo muçarela / minas', qty: 30, unit: 'g', batch: false }
    ]
  },
  {
    name: 'Panqueca de banana com aveia e ovos',
    category: 'cafe',
    kcal: 330,
    proteinG: 16,
    prepNote: 'Amasse 1 banana + 2 ovos + 30g aveia e doure na frigideira.',
    ingredients: [
      { name: 'Banana', qty: 1, unit: 'un', batch: false },
      { name: 'Ovos', qty: 2, unit: 'un', batch: false },
      { name: 'Aveia em flocos', qty: 30, unit: 'g', batch: false }
    ]
  },
  {
    name: 'Carne de panela / desfiada + Arroz + Salada',
    category: 'principal',
    kcal: 540,
    proteinG: 42,
    prepNote: 'Excelente para fazer em grande quantidade na pressão.',
    ingredients: [
      { name: 'Acém ou músculo', qty: 160, unit: 'g', batch: true },
      { name: 'Arroz branco', qty: 140, unit: 'g', batch: true },
      { name: 'Salada / tomate / folhas', qty: 90, unit: 'g', batch: false }
    ]
  },
  {
    name: 'Filé de tilápia / peixe + Batata doce + Legumes',
    category: 'principal',
    kcal: 470,
    proteinG: 38,
    prepNote: 'Peixe na airfryer ou frigideira em 10 min.',
    ingredients: [
      { name: 'Filé de tilápia', qty: 160, unit: 'g', batch: true },
      { name: 'Batata doce', qty: 160, unit: 'g', batch: true },
      { name: 'Legumes variados', qty: 90, unit: 'g', batch: true }
    ]
  },
  {
    name: 'Macarrão com frango desfiado ao molho de tomate',
    category: 'principal',
    kcal: 560,
    proteinG: 42,
    prepNote: 'Prático para variar do arroz e feijão.',
    ingredients: [
      { name: 'Peito de frango', qty: 150, unit: 'g', batch: true },
      { name: 'Macarrão', qty: 110, unit: 'g', batch: true },
      { name: 'Molho de tomate', qty: 80, unit: 'g', batch: true }
    ]
  },
  {
    name: 'Crepioca de frango ou atum',
    category: 'lanche',
    kcal: 310,
    proteinG: 26,
    prepNote: '1 ovo + 2 colheres de tapioca + recheio proteico.',
    ingredients: [
      { name: 'Ovos', qty: 1, unit: 'un', batch: false },
      { name: 'Goma de tapioca', qty: 30, unit: 'g', batch: false },
      { name: 'Frango desfiado ou atum', qty: 80, unit: 'g', batch: true }
    ]
  },
  {
    name: 'Mix de Frutas + Pasta de Amendoim + Iogurte',
    category: 'lanche',
    kcal: 310,
    proteinG: 14,
    prepNote: 'Zero fogão, mata vontade de doce.',
    ingredients: [
      { name: 'Iogurte natural', qty: 170, unit: 'g', batch: false },
      { name: 'Maçã ou banana', qty: 1, unit: 'un', batch: false },
      { name: 'Pasta de amendoim', qty: 15, unit: 'g', batch: false }
    ]
  }
];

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

/* -------------------- RENDER DAS SUB-ABAS -------------------- */
function renderSubNav(activeSubTab) {
  return `
    <div class="sub-tabs" role="tablist" aria-label="Visões da dieta">
      <button type="button" role="tab" aria-selected="${activeSubTab === 'today'}" class="sub-tab ${activeSubTab === 'today' ? 'active' : ''}" data-action="diet-sub" data-sub="today">Hoje</button>
      <button type="button" role="tab" aria-selected="${activeSubTab === 'plan'}" class="sub-tab ${activeSubTab === 'plan' ? 'active' : ''}" data-action="diet-sub" data-sub="plan">Grade & Combos</button>
      <button type="button" role="tab" aria-selected="${activeSubTab === 'prep'}" class="sub-tab ${activeSubTab === 'prep' ? 'active' : ''}" data-action="diet-sub" data-sub="prep">Quanto Preparar & Compras</button>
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
        <span class="kpi-val primary">${doneCount} / ${state.diet.meals.length} feitas</span>
        <div class="prog"><i style="width:${state.diet.meals.length ? Math.round((doneCount / state.diet.meals.length) * 100) : 0}%"></i></div>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Estimativa do dia</span>
        <span class="kpi-val">${totalKcal ? `${totalKcal} kcal` : 'Livre'}</span>
        <span class="tiny dim mono">Baseado na Grade</span>
      </div>
      <div class="kpi-cell">
        <span class="kpi-label">Proteína aprox.</span>
        <span class="kpi-val ${totalProt >= 100 ? 'primary' : ''}">${totalProt ? `${totalProt}g` : '—'}</span>
        <span class="tiny dim mono">Opcional</span>
      </div>
    </div>

    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Cardápio de ${todayDay}</div>
          <div class="sec-title">Refeições de Hoje</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-ideas">✦ Ideias do que comer</button>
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
                <div class="row" style="gap:0">
                  <button type="button" class="btn btn-icon" data-action="meal-edit" data-id="${esc(meal.id)}" aria-label="Editar refeição">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="meal-del" data-id="${esc(meal.id)}" aria-label="Excluir refeição">✕</button>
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
                <p class="small muted">${esc(meal.customDesc || 'Refeição livre hoje — escolha uma opção abaixo ou na Grade.')}</p>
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
          <div class="sec-title">Grade Semanal Completa</div>
          <div class="sec-sub">Escolha o que quer comer na semana — o app calcula automaticamente quanto comprar e preparar.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-xs btn-cyan" data-action="diet-autofill" data-mode="weekdays">Preencher Seg–Sex</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="week">Semana Toda</button>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="random">↻ Variar</button>
          <span class="badge">${calc.plannedMealsCount} refeições</span>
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
        <div>
          <div class="sec-kicker" style="margin:0">Suas opções de cardápio</div>
          <div class="small muted">Cadastre pratos, cafés da manhã e lanches com ingredientes reais.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-cyan" data-action="diet-open-ideas">✦ Ideias prontas / IA</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="combo-add">+ Nova Opção</button>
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
                      <button type="button" class="btn btn-icon" data-action="combo-edit" data-id="${esc(combo.id)}" aria-label="Editar opção">✎</button>
                      <button type="button" class="btn btn-icon danger" data-action="combo-del" data-id="${esc(combo.id)}" aria-label="Excluir opção">✕</button>
                    </div>
                  </div>
                  <div class="tiny muted">
                    ${(combo.ingredients || []).map(i => `${esc(i.name)} ${esc(formatQty(i.qty, i.unit))}`).join(' · ') || 'Sem ingredientes cadastrados'}
                  </div>
                  ${(combo.kcal || combo.proteinG || combo.prepNote) ? `
                    <div class="row-wrap">
                      ${combo.kcal ? `<span class="badge">${combo.kcal} kcal</span>` : ''}
                      ${combo.proteinG ? `<span class="badge badge-cyan">${combo.proteinG}g prot</span>` : ''}
                      ${combo.prepNote ? `<span class="tiny dim">${esc(combo.prepNote)}</span>` : ''}
                    </div>
                  ` : ''}
                </div>
              `).join('') || `<p class="tiny dim">Nenhuma opção cadastrada nesta categoria.</p>`}
            </div>
          </div>
        `;
      }).join('')}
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
          <div class="sec-sub">Sem controle de estoque ou potes: apenas o volume exato de comida que sua semana precisa.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-ghost" data-action="shop-reset-checks">Limpar checks</button>
          <button type="button" class="btn btn-sm btn-primary" data-action="session-start-prep">▶ Preparo guiado</button>
        </div>
      </div>

      <div class="grid-2 mb-3">
        <div class="card col">
          <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
            <div>
              <strong class="small primary">Cozinhar / Preparar em Lote</strong>
              <div class="tiny dim">Quantidades totais para a semana</div>
            </div>
            <span class="badge badge-cyan">${calc.batchItems.length} itens</span>
          </div>
          ${calc.batchItems.map(renderAutoItemRow).join('') || `<p class="tiny dim">Marque ingredientes como "Preparar em lote" nos combos da Grade.</p>`}
        </div>

        <div class="card col">
          <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
            <div>
              <strong class="small">Mercado / Itens Frescos & Extras</strong>
              <div class="tiny dim">Café, lanches e itens manuais</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="shop-add">+ Extra</button>
          </div>

          ${calc.freshItems.map(renderAutoItemRow).join('') || `<p class="tiny dim">Preencha cafés e lanches na Grade para somar itens frescos.</p>`}

          ${state.diet.shoppingManual.length ? `<div class="label mt-2 mb-0">Extras manuais</div>` : ''}
          ${state.diet.shoppingManual.map(item => `
            <div class="row between">
              <button type="button" class="sub-row flex-1" data-action="shop-man-toggle" data-id="${esc(item.id)}">
                <span class="chk ${item.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${item.done ? '✓' : ''}</span>
                <span class="small ${item.done ? 'strike' : ''}">${esc(item.text)}</span>
              </button>
              <button type="button" class="btn btn-icon danger" data-action="shop-man-del" data-id="${esc(item.id)}" aria-label="Remover item">✕</button>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card col">
        <div class="between" style="padding-bottom:6px;border-bottom:1px solid var(--border-soft)">
          <div>
            <strong class="small">Roteiro de Cozinha</strong>
            <div class="tiny dim">Ordem prática para preparar tudo sem estresse</div>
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
              <button type="button" class="btn btn-icon" data-action="prep-edit" data-id="${esc(step.id)}" aria-label="Editar passo">✎</button>
              <button type="button" class="btn btn-icon danger" data-action="prep-del" data-id="${esc(step.id)}" aria-label="Excluir passo">✕</button>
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
  if (activeSubTab === 'prep') return renderPrepSubTab(subNav);
  return renderTodaySubTab(subNav);
}

/* -------------------- MODAIS -------------------- */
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
        <div class="field">
          <label class="label">Calorias aprox. (opcional)</label>
          <input class="input" type="number" min="0" id="fc-kcal" value="${esc(combo ? combo.kcal : 0)}">
        </div>
        <div class="field">
          <label class="label">Proteína g (opcional)</label>
          <input class="input" type="number" min="0" id="fc-prot" value="${esc(combo ? combo.proteinG : 0)}">
        </div>
      </div>
      <div class="field">
        <label class="label">Ingredientes (um por linha: Nome | Qtd | Unidade | lote)</label>
        <textarea class="textarea mono" style="min-height:110px;font-size:12px" id="fc-ing" placeholder="Peito de frango | 150 | g | lote&#10;Arroz branco | 130 | g | lote&#10;Banana | 1 | un">${esc(combo ? serializeIngredients(combo.ingredients) : '')}</textarea>
        <div class="tiny dim mt-1">Adicione <code>| lote</code> no final da linha para ingredientes que você cozinha de uma vez para a semana.</div>
      </div>
      <div class="field mb-0">
        <label class="label">Dica rápida de preparo</label>
        <input class="input" id="fc-note" value="${esc(combo ? combo.prepNote : '')}" placeholder="Ex: Temperar com limão e grelhar">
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
    const payload = {
      name,
      category,
      kcal: Math.max(0, Number(document.getElementById('fc-kcal').value) || 0),
      proteinG: Math.max(0, Number(document.getElementById('fc-prot').value) || 0),
      prepNote: document.getElementById('fc-note').value.trim(),
      ingredients: parseIngredientsText(document.getElementById('fc-ing').value, category === 'principal')
    };

    if (combo) Object.assign(combo, payload);
    else state.diet.combos.push({ id: uid('cb'), ...payload });

    saveState();
    closeModal();
    render();
    toast('Opção salva no cardápio!', 'emerald');
  };
}

function openIdeasCatalogModal(render) {
  openModal(
    'Não sabe o que comer? Ideias Prontas & IA',
    `
      <div class="col">
        <div class="card col">
          <div class="small bold">Sugestões com IA (Gemini)</div>
          <div class="grid-2">
            <select class="select" id="di-ai-cat">
              <option value="cafe">Café da Manhã</option>
              <option value="principal">Almoço / Jantar</option>
              <option value="lanche">Lanche</option>
            </select>
            <input class="input" id="di-ai-pref" placeholder="Ex: barato, rápido, rico em proteína">
          </div>
          <div class="row-wrap">
            ${hasGeminiKey()
              ? `<button type="button" class="btn btn-sm btn-primary" id="di-ai-gen">⚡ Gerar e adicionar opções</button>`
              : ''
            }
            <button type="button" class="btn btn-sm btn-cyan" id="di-ai-web">✨ Pedir ideias no Gemini Web</button>
          </div>
        </div>

        <div class="label mt-1 mb-0">Catálogo pronto (clique para adicionar ao seu cardápio)</div>
        ${IDEA_CATALOG.map((idea, idx) => `
          <div class="card between">
            <div class="flex-1">
              <div class="tiny mono primary">${CATEGORY_LABELS[idea.category]}</div>
              <div class="small bold">${esc(idea.name)}</div>
              <div class="tiny muted">${idea.kcal} kcal · ${idea.proteinG}g prot · ${esc(idea.prepNote)}</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-idea-idx="${idx}">+ Adicionar</button>
          </div>
        `).join('')}
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

  document.querySelectorAll('[data-idea-idx]').forEach(btn => {
    btn.onclick = () => {
      const idea = IDEA_CATALOG[Number(btn.dataset.ideaIdx)];
      if (!idea) return;
      state.diet.combos.push({ id: uid('cb'), ...structuredClone(idea) });
      saveState();
      render();
      btn.textContent = '✓ Adicionado';
      btn.disabled = true;
      toast(`"${idea.name}" adicionado às opções!`, 'emerald');
    };
  });

  document.getElementById('di-ai-web').onclick = () => {
    const cat = document.getElementById('di-ai-cat').value;
    const pref = document.getElementById('di-ai-pref').value.trim();
    const prompt = `Me dê 5 ideias práticas, gostosas e fáceis de ${CATEGORY_LABELS[cat]} para o dia a dia no Brasil, com quantidades aproximadas por porção e uma lista de compras simples. Preferências: ${pref || 'comida prática e equilibrada'}.`;
    openGeminiWebWithPrompt(prompt);
  };

  const genBtn = document.getElementById('di-ai-gen');
  if (genBtn) {
    genBtn.onclick = async () => {
      const cat = document.getElementById('di-ai-cat').value;
      const pref = document.getElementById('di-ai-pref').value.trim();
      genBtn.disabled = true;
      genBtn.textContent = 'Gerando...';
      try {
        const res = await callGeminiAPI(buildDietSuggestionPrompt(CATEGORY_LABELS[cat], pref), { expectJson: true });
        const list = Array.isArray(res?.combos) ? res.combos : [];
        if (!list.length) throw new Error('Sem sugestões retornadas.');
        list.forEach(item => {
          state.diet.combos.push({
            id: uid('cb'),
            name: item.name || 'Sugestão IA',
            category: cat,
            kcal: Number(item.kcal) || 0,
            proteinG: Number(item.proteinG) || 0,
            prepNote: item.prepNote || '',
            ingredients: Array.isArray(item.ingredients) ? item.ingredients : []
          });
        });
        saveState();
        closeModal();
        render();
        toast(`${list.length} opções criadas pela IA!`, 'emerald');
      } catch (err) {
        toast(err.message || 'Falha ao consultar IA.', 'rose');
        genBtn.disabled = false;
        genBtn.textContent = '⚡ Gerar e adicionar opções';
      }
    };
  }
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
          <option value="" ${!meal?.slotKey ? 'selected' : ''}>— Sem vínculo (refeição avulsa) —</option>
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
    if (meal) {
      Object.assign(meal, payload);
    } else {
      state.diet.meals.push({ id: uid('ml'), ...payload, done: false, doneAt: null });
    }

    saveState();
    closeModal();
    render();
  };
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'diet-sub': (el, render) => {
    state.subTabs.diet = el.dataset.sub;
    saveState();
    render();
  },
  'diet-open-ideas': (_, render) => openIdeasCatalogModal(render),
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
    saveState();
    render();
  },
  'shop-reset-checks': (_, render) => {
    state.diet.shoppingAutoDone = {};
    state.diet.shoppingManual.forEach(item => { item.done = false; });
    state.diet.prepSteps.forEach(step => { step.done = false; });
    saveState();
    render();
    toast('Checks de compras e preparo limpos!', 'emerald');
  },
  'shop-add': (_, render) => {
    openModal(
      'Adicionar Item Extra de Mercado',
      `<input class="input" id="fs-txt" placeholder="Ex: Azeite, temperos, guardanapo">`,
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
