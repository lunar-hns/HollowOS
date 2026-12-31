/**
 * Dieta: telas Hoje, Semana e Pratos (catálogo), mais as janelas de prato, escolha,
 * adicionar à semana e criar/editar prato.
 *
 * Regra de interação do app: sem o lápis, as telas são para ver e marcar o que foi feito;
 * com o lápis (state.ui.dietEditMode), o plano pode ser alterado.
 */
import { state, saveState } from '../state.js';
import { compressImageFileToDataUrl, esc, uid, todayDayPT, todayISO, nowHHMM, fmtShortDate, safeHref, safeImageUrl, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { haptic } from '../services/permissions.js';
import { FOODS, FOOD_LIST, formatAmount } from '../services/foodDb.js';
import { DISH_CATALOG, DISH_CATEGORIES, DISH_COLLECTIONS } from '../services/dishCatalog.js';
import {
  WEEK_DAYS, PORTIONS, PORTION_PROFILES, DIET_TAGS,
  findDish, userDishes, dishNutrition, dishTags, dishBenefits, dishFlags,
  getDay, dayMeals, dayNutrition, dayFilled, searchDishes, resolveIngredient, portionScale, swapIdeas
} from '../services/dietModel.js';
import { dishPhoto, dishThumb } from '../services/dishArt.js';
import { openKitchenMode } from '../services/kitchen.js';
import { importRecipeFromUrl, parseFreeTextRecipe } from '../services/recipeImporter.js';
import { byId, field, input, openForm, val } from './formKit.js';

const DAY_FULL = { Seg: 'Segunda', Ter: 'Terça', Qua: 'Quarta', Qui: 'Quinta', Sex: 'Sexta', Sáb: 'Sábado', Dom: 'Domingo' };
const SLOT_CATEGORY = { cafe: 'cafe', almoco: 'prato', jantar: 'prato', lanche: 'lanche' };
const CAT_BY_ID = Object.fromEntries(DISH_CATEGORIES.map((c) => [c.id, c]));
const COL_BY_ID = Object.fromEntries(DISH_COLLECTIONS.map((c) => [c.id, c]));
const TAG_LABEL = Object.fromEntries(DIET_TAGS.map((t) => [t.id, t.label]));
const FILTER_TAGS = ['proteico', 'leve', 'lowcarb', 'fibras', 'vegetariano', 'vegano', 'semgluten', 'semlactose'];

export function fmtPortion(p) {
  const map = { 0.5: '½×', 0.75: '¾×', 1: '1×', 1.25: '1¼×', 1.5: '1½×', 2: '2×' };
  return map[p] || `${Math.round(p * 100) / 100}×`;
}

function editMode() {
  return !!state.ui.dietEditMode;
}

function ensurePlan() {
  if (!state.diet.plan || typeof state.diet.plan !== 'object') state.diet.plan = {};
  WEEK_DAYS.forEach((d) => {
    if (!state.diet.plan[d]) state.diet.plan[d] = { free: false, slots: {} };
    if (!state.diet.plan[d].slots) state.diet.plan[d].slots = {};
  });
  return state.diet.plan;
}

export function setSlot(day, slotKey, value) {
  const plan = ensurePlan();
  if (!value) delete plan[day].slots[slotKey];
  else plan[day].slots[slotKey] = value;
}

/** Muda uma refeição do plano (value nulo tira o prato) e oferece desfazer. */
function changeSlot(day, slotKey, value, message, render) {
  const plan = ensurePlan();
  const before = { free: plan[day].free, entry: plan[day].slots[slotKey] };
  plan[day].free = false;
  setSlot(day, slotKey, value);
  haptic('light');
  playSfx('pop');
  saveState();
  closeModal();
  render();
  toastUndo(message, () => {
    ensurePlan()[day].free = before.free;
    setSlot(day, slotKey, before.entry);
    saveState();
    render();
  });
}

function catOf(dish) {
  return CAT_BY_ID[dish?.category] || CAT_BY_ID.prato;
}

function mealOf(slotKey) {
  return state.diet.meals.find((m) => m.slotKey === slotKey) || null;
}

/* ==================== CABEÇALHO E NAVEGAÇÃO ==================== */
const SECTION_TITLES = { plan: 'Semana', cardapio: 'Pratos', prep: 'Compras' };

export function renderDietHeader(sub, { pencil = true, badge = '' } = {}) {
  const title = SECTION_TITLES[sub];
  return `
    <div class="between mb-3" style="gap:8px">
      <div class="row" style="gap:8px;min-width:0">
        ${title ? `<button type="button" class="btn btn-icon" data-action="diet-sub" data-sub="today" aria-label="Voltar para Dieta">${icon('chevronLeft', 18)}</button>` : ''}
        <div class="sec-title">${title || 'Dieta'}</div>
        ${badge}
      </div>
      <div class="row" style="gap:6px;flex-shrink:0">
        ${pencil ? `<button type="button" class="btn btn-xs edit-pencil-btn ${editMode() ? 'active' : ''}" data-action="diet-toggle-edit" aria-pressed="${editMode()}" aria-label="Modo edição" title="Editar">${icon('edit', 14)}<span>${editMode() ? 'Concluir' : 'Editar'}</span></button>` : ''}
        <button type="button" class="btn btn-icon" data-action="diet-more" aria-label="Mais opções da dieta" title="Mais">${icon('moreVert', 16)}</button>
      </div>
    </div>
  `;
}

/* ==================== HOJE ==================== */
function renderSummary(consumed) {
  const t = state.diet.targets || {};
  const goal = Number(t.kcal) || 0;
  const pct = goal ? Math.min(100, Math.round((consumed.kcal / goal) * 100)) : 0;
  const over = goal && consumed.kcal > goal ? consumed.kcal - goal : 0;
  const circ = 2 * Math.PI * 42;
  const macro = (label, val, target, color) => `
    <div class="diet-macro-row">
      <div class="between">
        <span class="diet-macro-lbl"><i style="background:${color}"></i>${label}</span>
        <span class="tiny mono"><strong>${val}</strong><span class="muted">/${target || '—'}g</span></span>
      </div>
      <div class="diet-macro-bar"><i style="width:${target ? Math.min(100, Math.round((val / target) * 100)) : 0}%;background:${color}"></i></div>
    </div>`;
  return `
    <div class="diet-hero-stage mb-2">
      <div class="diet-hero-grid">
        <button type="button" class="diet-kcal-ring-wrap diet-kcal-ring-btn" data-action="diet-open-goals" aria-label="${consumed.kcal} de ${goal || 0} calorias. Editar metas" title="Editar metas">
          <svg class="diet-kcal-svg" viewBox="0 0 104 104" aria-hidden="true">
            <circle class="diet-ring-track" cx="52" cy="52" r="42" />
            <circle class="diet-ring-fill ${over ? 'over' : ''}" cx="52" cy="52" r="42" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${(circ * (1 - pct / 100)).toFixed(2)}" ${pct ? '' : 'style="stroke:none"'} />
          </svg>
          <span class="diet-kcal-center">
            <strong class="diet-kcal-val">${consumed.kcal}</strong>
            <span class="diet-kcal-unit">de ${goal || '—'}</span>
            <span class="diet-kcal-rem ${over ? 'amber' : 'primary'}">${over ? `+${over}` : goal ? (goal === consumed.kcal ? 'Meta ✓' : `−${goal - consumed.kcal}`) : 'kcal'}</span>
          </span>
        </button>
        <div class="diet-macros-stack">
          ${macro('Proteína', consumed.proteinG, t.proteinG, '#3ee8c0')}
          ${macro('Carbo', consumed.carbsG, t.carbsG, '#38bdf8')}
          ${macro('Gordura', consumed.fatG, t.fatG, '#fbbf24')}
        </div>
      </div>
    </div>
  `;
}

const MEAL_LOOK = {
  cafe: { ico: 'coffee', rgb: '251, 191, 36' },
  almoco: { ico: 'sun', rgb: '62, 232, 192' },
  lanche: { ico: 'sparkles', rgb: '56, 189, 248' },
  jantar: { ico: 'moon', rgb: '192, 132, 252' }
};

/** Linha da linha do tempo de refeições do dia: sem pratos vazios, limpa, rápida de marcar e com presets. */
function renderMealCard(item, day) {
  const { meal, dish, free, portion, nutrition } = item;
  const look = MEAL_LOOK[meal.slotKey] || { ico: 'utensils', rgb: '251, 113, 133' };
  const hasDish = !!(dish && !free);
  const summary = free ? 'Refeição livre' : hasDish ? esc(dish.name) : 'Toque para escolher ou montar';
  return `
    <article class="diet-meal-card diet-tl-row ${meal.done ? 'is-done' : ''} ${!hasDish && !free ? 'is-unplanned' : ''}" style="--meal-color:rgb(${look.rgb});--meal-bg:rgba(${look.rgb}, 0.14)">
      <div class="diet-tl-rail" aria-hidden="true">
        <span class="diet-tl-dot">${icon(meal.done ? 'check' : look.ico, 13)}</span>
        <span class="diet-tl-time mono">${esc(meal.time || '--:--')}</span>
      </div>
      <div class="diet-tl-content">
        <button type="button" class="diet-meal-main" data-action="diet-slot-open" data-day="${esc(day)}" data-slot="${esc(meal.slotKey)}">
          <span class="diet-meal-head">
            <strong class="diet-meal-title trunc-1">${esc(meal.name)}</strong>
            ${free ? '<span class="diet-status-tag">Livre</span>' : ''}
          </span>
          <span class="diet-meal-summary ${!hasDish && !free ? 'muted' : ''}">${summary}</span>
          ${hasDish ? `
            <span class="diet-meal-macros">
              <span class="diet-kcal-chip">${nutrition.kcal} kcal</span>
              <span class="diet-prot-chip">${nutrition.proteinG}g P</span>
              <span class="diet-carb-chip">${nutrition.carbsG}g C</span>
              ${portion !== 1 ? `<span class="tiny mono muted">${fmtPortion(portion)}</span>` : ''}
            </span>` : ''}
        </button>
        ${!hasDish && !free && !editMode() ? `
          <div class="diet-quick-presets">
            <button type="button" class="diet-preset-chip" data-action="diet-slot-open" data-day="${esc(day)}" data-slot="${esc(meal.slotKey)}">${icon('plus', 11)} Escolher prato</button>
            <button type="button" class="diet-preset-chip" data-action="diet-autofill-open">${icon('sparkles', 11)} Montar dia</button>
          </div>` : ''}
      </div>
      <div class="diet-tl-actions">
        <button type="button" class="diet-meal-check-wrap" data-action="meal-toggle" data-id="${esc(meal.id)}" aria-pressed="${!!meal.done}" aria-label="${meal.done ? 'Desmarcar' : 'Marcar'} ${esc(meal.name)}">
          <span class="chk ${meal.done ? 'on' : ''}" aria-hidden="true">${meal.done ? '✓' : ''}</span>
        </button>
        ${editMode() ? `
          <div class="diet-meal-side">
            <button type="button" class="btn btn-icon" data-action="meal-edit" data-id="${esc(meal.id)}" aria-label="Editar refeição ${esc(meal.name)}">${icon('edit', 13)}</button>
            <button type="button" class="btn btn-icon danger" data-action="meal-del" data-id="${esc(meal.id)}" aria-label="Remover refeição ${esc(meal.name)}">${icon('trash', 13)}</button>
          </div>` : ''}
      </div>
    </article>`;
}

function renderDietTiles() {
  const filled = WEEK_DAYS.filter((d) => getDay(state, d).free || dayFilled(state, d).filled > 0).length;
  const offToday = (state.diet.offPlan || []).filter((x) => x.date === todayISO()).length;
  const tiles = [
    ['utensils', 'Pratos', 'amber', `${DISH_CATALOG.length + userDishes(state).length} receitas`, 'data-action="diet-sub" data-sub="cardapio"'],
    ['calendar', 'Semana', 'sky', `${filled} de 7 dias`, 'data-action="diet-sub" data-sub="plan"'],
    ['check', 'Compras', 'emerald', 'lista pronta', 'data-action="diet-sub" data-sub="prep"'],
    ['target', 'Metas', 'rose', 'calorias e macros', 'data-action="diet-open-goals"'],
    ['sparkles', 'Montar', 'violet', 'preenche a semana', 'data-action="diet-autofill-open"'],
    ['edit', 'Extras', 'orange', offToday ? `${offToday} fora do plano hoje` : 'anotar o que comeu fora do plano', 'data-action="diet-off-all"', offToday]
  ];
  return `
    <div class="hub-grid is-dock diet-utils-grid mt-3" role="group" aria-label="Utilitários da dieta">
      ${tiles.map(([ico, title, tone, sub, attrs, badge]) => `
        <button type="button" class="hub-tile" data-tone="${tone}" aria-label="${title}: ${sub}" ${attrs}>
          <span class="hub-tile-ico">${icon(ico, 16)}</span>
          <span class="hub-tile-title">${title}</span>
          ${badge ? `<span class="pending-badge is-soft">${badge}</span>` : ''}
        </button>`).join('')}
    </div>`;
}

/** O que comeu fora do plano: só texto. state.diet.offPlan = [{ id, date, time, title }]. */
const OFF_MAX = 300;
function openOffForm(item, render) {
  if (!Array.isArray(state.diet.offPlan)) state.diet.offPlan = [];
  const list = state.diet.offPlan;
  openForm({
    title: item ? 'Editar anotação' : 'Fora do plano',
    list, item, make: {}, render,
    body: field('O que você comeu', input('do-t', item?.title, 'maxlength="200" placeholder="Ex.: pastel na feira"'))
      + `<div class="grid-2">${field('Dia', input('do-d', item?.date || todayISO(), `type="date" max="${todayISO()}"`), true)}${field('Hora (opcional)', input('do-h', item ? item.time : nowHHMM(), 'type="time"'), true)}</div>`,
    read: () => {
      if (!val('do-t')) return 'Escreva o que você comeu.';
      if (!item) while (list.length >= OFF_MAX) list.pop();
      return { title: val('do-t'), date: val('do-d') || todayISO(), time: val('do-h') };
    }
  });
}

/** Linha de refeição da tela Semana. */
function renderMealRow(item, day) {
  const { meal, dish, free, portion, nutrition } = item;
  const cat = dish ? catOf(dish) : null;
  const what = free
    ? '<span class="diet-row-dish muted">Refeição livre</span>'
    : dish
      ? `<span class="diet-row-dish trunc-1">${esc(dish.name)}</span>`
      : '<span class="diet-row-dish dim">Escolher prato</span>';
  const kcal = dish ? `${nutrition.kcal} kcal${portion !== 1 ? ` · ${fmtPortion(portion)}` : ''}` : '';
  return `
    <article class="diet-row" style="--cat:${cat ? cat.color : 'var(--border-strong)'}">
      ${dish && !free ? dishThumb(dish, 40) : `<span class="diet-row-dot" aria-hidden="true">${icon(free ? 'utensils' : 'plus', 14)}</span>`}
      <button type="button" class="diet-row-main" data-action="diet-slot-open" data-day="${esc(day)}" data-slot="${esc(meal.slotKey)}">
        <span class="diet-row-meal">${esc(meal.name)}${meal.time ? ` · ${esc(meal.time)}` : ''}${kcal ? ` · <span class="mono">${esc(kcal)}</span>` : ''}</span>
        ${what}
      </button>
      ${editMode() && dish && !free ? `
        <div class="diet-portion" role="group" aria-label="Porção">
          <button type="button" class="btn btn-icon" data-action="diet-portion" data-day="${esc(day)}" data-slot="${esc(meal.slotKey)}" data-dir="-1" aria-label="Diminuir porção">−</button>
          <span class="tiny mono">${fmtPortion(Number(item.entry?.portion) || 1)}</span>
          <button type="button" class="btn btn-icon" data-action="diet-portion" data-day="${esc(day)}" data-slot="${esc(meal.slotKey)}" data-dir="1" aria-label="Aumentar porção">+</button>
        </div>` : ''}
    </article>
  `;
}

export function renderDietToday({ loggedNutrition = () => null } = {}) {
  const day = todayDayPT();
  const list = dayMeals(state, day);
  const consumed = list.filter((m) => m.meal.done).reduce((acc, m) => {
    const n = m.free ? (loggedNutrition(m.meal) || m.nutrition) : m.nutrition;
    return { kcal: acc.kcal + n.kcal, proteinG: acc.proteinG + n.proteinG, carbsG: acc.carbsG + n.carbsG, fatG: acc.fatG + n.fatG };
  }, { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  const planned = dayNutrition(state, day);
  const done = list.filter((m) => m.meal.done).length;
  const dayInfo = getDay(state, day);

  return `
    <section class="panel panel-hero page-diet-panel page-diet-luminous fit-panel">
      ${renderDietHeader('today', { badge: `<span class="${list.length && done === list.length ? 'done-pill' : 'badge'}">${list.length && done === list.length ? 'Concluído ✓' : `${done}/${list.length}`}</span>` })}
      ${renderSummary(consumed)}
      <div class="between mb-2">
        <span class="label mb-0">${esc(DAY_FULL[day] || day)}${dayInfo.free ? ' · dia livre' : ''}</span>
        ${editMode() ? '' : `<span class="tiny muted">Planejado: <b class="mono">${planned.kcal}</b> kcal</span>`}
        ${editMode() ? '<button type="button" class="btn btn-xs btn-primary" data-action="meal-add">+ Refeição</button>' : ''}
      </div>
      <div class="diet-meal-list">
        ${list.map((m) => renderMealCard(m, day)).join('')}
      </div>
      ${renderDietTiles()}
    </section>
  `;
}

/* ==================== SEMANA ==================== */
export function renderDietWeek() {
  const today = todayDayPT();
  const day = WEEK_DAYS.includes(state.ui.dietWeekDay) ? state.ui.dietWeekDay : today;
  const info = getDay(state, day);
  const list = dayMeals(state, day);
  const n = dayNutrition(state, day);

  return `
    <section class="panel page-diet-panel">
      ${renderDietHeader('plan')}
      <div class="diet-week-days" role="tablist" aria-label="Dias da semana">
        ${WEEK_DAYS.map((d) => {
          const f = dayFilled(state, d);
          const free = getDay(state, d).free;
          return `
            <button type="button" role="tab" aria-selected="${d === day}" class="diet-week-day ${d === day ? 'active' : ''} ${d === today ? 'is-today' : ''}" data-action="diet-week-day" data-day="${d}">
              <span class="diet-week-day-name">${d}</span>
              <span class="diet-week-day-fill">${free ? 'livre' : `${f.filled}/${f.total}`}</span>
            </button>`;
        }).join('')}
      </div>

      <div class="between mt-3 mb-2" style="gap:8px;flex-wrap:wrap">
        <div>
          <div class="small bold">${esc(DAY_FULL[day])}${day === today ? ' · hoje' : ''}</div>
          <div class="tiny muted mono">${info.free ? 'Dia livre' : `${n.kcal} kcal · ${n.proteinG} g proteína`}</div>
        </div>
        ${editMode() ? `
          <div class="row" style="gap:4px;flex-wrap:wrap">
            <button type="button" class="btn btn-xs ${info.free ? 'btn-cyan' : 'btn-ghost'}" data-action="diet-day-free" data-day="${day}" aria-pressed="${info.free}">Dia livre</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="diet-day-copy" data-day="${day}">Copiar</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="diet-day-clear" data-day="${day}">Limpar</button>
          </div>` : ''}
      </div>

      ${info.free ? `
        <div class="diet-empty">
          <div class="small">Dia livre, sem plano.</div>
          <div class="tiny muted">Coma com atenção à fome e à saciedade.</div>
        </div>` : `
        <div class="diet-day-list">
          ${list.map((m) => renderMealRow(m, day)).join('')}
        </div>`}

      ${!editMode() ? '' : `
        <button type="button" class="btn btn-sm btn-ghost mt-3" data-action="diet-autofill-open" style="width:100%">${icon('sparkles', 13)} Preencher a semana automaticamente</button>`}
    </section>
  `;
}

/* ==================== PRATOS (CATÁLOGO) ==================== */
function dishCard(dish) {
  const cat = catOf(dish);
  const n = dishNutrition(dish, 1);
  return `
    <button type="button" class="dish-card is-photo-card" data-action="diet-dish-open" data-id="${esc(dish.id)}" style="--cat:${cat.color}">
      <span class="dish-card-media">
        ${dishThumb(dish, 84, { variant: 'card' })}
        ${dish.source === 'mine' ? '<span class="dish-mine" title="Seu prato">★</span>' : ''}
      </span>
      <span class="dish-card-body">
        <span class="dish-name">${esc(dish.name)}</span>
        <span class="dish-meta mono">${[n.kcal || dish.source !== 'mine' ? `${n.kcal} kcal · ${n.proteinG}g P` : '', dish.timeMin ? `${dish.timeMin} min` : ''].filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  `;
}

function dishMosaicTile(dish, idx) {
  const cat = catOf(dish);
  const n = dishNutrition(dish, 1);
  const spanCls = idx % 7 === 0 ? 'is-big' : (idx % 7 === 4 ? 'is-tall' : '');
  return `
    <button type="button" class="dish-mosaic-tile ${spanCls}" data-action="diet-dish-open" data-id="${esc(dish.id)}" style="--cat:${cat.color}" aria-label="${esc(dish.name)}">
      ${dishThumb(dish, 96, { variant: 'card' })}
      <span class="dish-mosaic-cap">
        <span class="dish-mosaic-name">${esc(dish.name)}</span>
        <span class="tiny mono">${n.kcal} kcal</span>
      </span>
      ${dish.source === 'mine' ? '<span class="dish-mine" title="Seu prato">★</span>' : ''}
    </button>
  `;
}

function dishListRow(dish) {
  const cat = catOf(dish);
  const n = dishNutrition(dish, 1);
  return `
    <button type="button" class="dish-list-row" data-action="diet-dish-open" data-id="${esc(dish.id)}" style="--cat:${cat.color}">
      <span class="dish-list-media">${dishThumb(dish, 52, { variant: 'card' })}</span>
      <span class="col flex-1" style="gap:2px;min-width:0;text-align:left">
        <span class="small bold trunc-1">${esc(dish.name)}${dish.source === 'mine' ? ' ★' : ''}</span>
        <span class="tiny muted mono">${[n.kcal || dish.source !== 'mine' ? `${n.kcal} kcal · ${n.proteinG}g prot` : '', dish.timeMin ? `${dish.timeMin} min` : ''].filter(Boolean).join(' · ')}</span>
      </span>
      <span class="dim" aria-hidden="true">${icon('chevronRight', 14)}</span>
    </button>
  `;
}

function renderShelves() {
  return DISH_CATEGORIES.map((c) => {
    const list = DISH_CATALOG.filter((d) => d.category === c.id);
    return `
      <div class="dish-shelf">
        <div class="between">
          <span class="row" style="gap:8px"><span class="dish-ico sm" style="--cat:${c.color}">${icon(c.icon, 13)}</span><span class="small bold">${esc(c.label)}</span></span>
          <button type="button" class="btn btn-xs btn-ghost" data-action="diet-cat" data-cat="${c.id}" aria-label="Ver todos: ${esc(c.label)}">Ver todos (${list.length}) ›</button>
        </div>
        <div class="dish-shelf-row">${list.slice(0, 8).map(dishCard).join('')}</div>
      </div>`;
  }).join('');
}

export function renderDietCatalog() {
  const source = state.ui.dietSource === 'mine' ? 'mine' : 'catalog';
  const viewMode = ['shelf', 'mosaic', 'list'].includes(state.ui.dietView) ? state.ui.dietView : 'shelf';
  const col = source === 'catalog' && COL_BY_ID[state.ui.dietCollection] ? state.ui.dietCollection : '';
  const cat = CAT_BY_ID[state.ui.dietCat] ? state.ui.dietCat : '';
  const tag = FILTER_TAGS.includes(state.ui.dietTag) ? state.ui.dietTag : '';
  const query = String(state.ui.dietQuery || '');
  const results = searchDishes(state, { category: cat, query, tag, source }).filter((d) => !col || d.collection === col);
  const mineCount = (state.diet.combos || []).length;
  const showShelves = viewMode === 'shelf' && source === 'catalog' && !col && !cat && !tag && !query.trim();
  const heading = cat && col
    ? `${CAT_BY_ID[cat].label} · ${COL_BY_ID[col].short}`
    : cat ? CAT_BY_ID[cat].label
      : col ? COL_BY_ID[col].label
        : (source === 'mine' ? 'Meus pratos' : (showShelves ? '' : 'Resultados'));

  return `
    <section class="panel page-diet-panel">
      ${renderDietHeader('cardapio', { pencil: false })}
      <div class="row mb-2" style="gap:6px;min-width:0">
        <label class="search-field flex-1" style="min-width:0">
          <span class="dim" aria-hidden="true">${icon('search', 14)}</span>
          <input class="input" id="diet-search" type="search" placeholder="Buscar prato ou ingrediente" value="${esc(query)}" data-action="diet-search" aria-label="Buscar prato ou ingrediente" autocomplete="off">
        </label>
        <button type="button" class="btn btn-sm btn-ghost" data-action="diet-dish-import" title="Importar receita de site">${icon('globe', 13)} Link</button>
        <button type="button" class="btn btn-sm btn-primary" data-action="diet-dish-new">+ Criar</button>
      </div>

      <div class="between mb-2" style="gap:6px">
        <div class="seg-control flex-1" role="tablist" aria-label="Origem">
          <button type="button" role="tab" aria-selected="${source === 'catalog'}" class="seg-option ${source === 'catalog' ? 'active' : ''}" data-action="diet-source" data-source="catalog">Catálogo (${DISH_CATALOG.length})</button>
          <button type="button" role="tab" aria-selected="${source === 'mine'}" class="seg-option ${source === 'mine' ? 'active' : ''}" data-action="diet-source" data-source="mine">Meus (${mineCount})</button>
        </div>
        <div class="diet-view-switch" role="group" aria-label="Modo de visualização">
          <button type="button" class="btn btn-icon ${viewMode === 'shelf' ? 'is-on' : ''}" data-action="diet-view" data-view="shelf" aria-pressed="${viewMode === 'shelf'}" title="Vitrine">${icon('layers', 14)}</button>
          <button type="button" class="btn btn-icon ${viewMode === 'mosaic' ? 'is-on' : ''}" data-action="diet-view" data-view="mosaic" aria-pressed="${viewMode === 'mosaic'}" title="Mosaico 3x">${icon('grid', 14)}</button>
          <button type="button" class="btn btn-icon ${viewMode === 'list' ? 'is-on' : ''}" data-action="diet-view" data-view="list" aria-pressed="${viewMode === 'list'}" title="Lista">${icon('list', 14)}</button>
        </div>
      </div>

      <div class="diet-cats compact mb-1" role="tablist" aria-label="Categorias">
        <button type="button" role="tab" aria-selected="${!cat}" class="diet-cat ${!cat ? 'active' : ''}" data-action="diet-cat" data-cat="" style="--cat:var(--accent)"><span>Todos</span></button>
        ${DISH_CATEGORIES.map((c) => `
          <button type="button" role="tab" aria-selected="${cat === c.id}" class="diet-cat ${cat === c.id ? 'active' : ''}" data-action="diet-cat" data-cat="${c.id}" style="--cat:${c.color}"><span>${esc(c.short)}</span></button>`).join('')}
      </div>

      <div class="diet-tags-row mb-2" aria-label="Filtros e coleções">
        ${source === 'catalog' ? DISH_COLLECTIONS.map((c) => `<button type="button" class="notes-tag-pill ${col === c.id ? 'active' : ''}" data-action="diet-col" data-col="${col === c.id ? '' : c.id}" aria-pressed="${col === c.id}">${esc(c.short)}</button>`).join('') : ''}
        ${FILTER_TAGS.map((t) => `<button type="button" class="notes-tag-pill ${tag === t ? 'active' : ''}" data-action="diet-tag" data-tag="${t}" aria-pressed="${tag === t}">${esc(TAG_LABEL[t])}</button>`).join('')}
      </div>

      <div class="between mt-1 mb-2">
        <span class="label mb-0">${esc(heading)}</span>
        ${showShelves ? '' : `<span class="tiny muted">${results.length} ${results.length === 1 ? 'prato' : 'pratos'}</span>`}
      </div>

      ${showShelves ? renderShelves() : results.length ? (
        viewMode === 'mosaic'
          ? `<div class="dish-mosaic-grid">${results.map(dishMosaicTile).join('')}</div>`
          : viewMode === 'list'
            ? `<div class="dish-list-stack">${results.map(dishListRow).join('')}</div>`
            : `<div class="dish-grid">${results.map(dishCard).join('')}</div>`
      ) : `
        <div class="diet-empty">
          <div class="small">${source === 'mine' && !mineCount ? 'Você ainda não criou pratos.' : 'Nenhum prato encontrado.'}</div>
          ${source === 'mine' && !mineCount ? '<button type="button" class="btn btn-sm btn-primary" data-action="diet-dish-new">Criar meu primeiro prato</button>' : ''}
        </div>`}
      <p class="tiny muted mt-3">Valores por porção, estimados a partir das tabelas TACO e USDA. Não substituem orientação de um nutricionista.</p>
    </section>
  `;
}

/* ==================== JANELA DO PRATO ==================== */


function openDishSheet(id, ctx = {}) {
  const dish = findDish(state, id);
  if (!dish) return;

  const cat = catOf(dish);
  const portion = ctx.slot ? (Number(getDay(state, ctx.day).slots[ctx.slot]?.portion) || 1) * portionScale(state) : 1;
  const n = dishNutrition(dish, portion);
  const tags = dishTags(dish);
  const benefits = dishBenefits(dish);
  const f = dishFlags(dish);
  const inSlot = ctx.slot && mealOf(ctx.slot);
  const ideas = inSlot ? swapIdeas(state, ctx.day, ctx.slot, { turn: new Date().getDate() }) : [];
  const stat = (v, unit, label) => `<div class="dish-stat"><b class="mono">${v}</b><span class="tiny muted">${unit ? `${unit} ` : ''}${label}</span></div>`;

  const body = `
    <div class="dish-sheet" style="--cat:${cat.color}">
      <div class="dish-sheet-head">
        ${dishThumb(dish, 84)}
        <div class="col" style="gap:2px">
          <span class="tiny muted">${esc(cat.label)}${dish.collection && COL_BY_ID[dish.collection] ? ` · ${esc(COL_BY_ID[dish.collection].label)}` : ''}${dish.source === 'mine' ? ' · seu prato' : ''}</span>
          <span class="tiny muted">${dish.timeMin ? `${dish.timeMin} min · ` : ''}rende ${dish.servings} ${dish.servings === 1 ? 'porção' : 'porções'}</span>
          <span class="row" style="gap:6px;flex-wrap:wrap">
            <label class="btn btn-xs btn-ghost" style="cursor:pointer">${icon('image', 12)} ${dishPhoto(dish.id) ? 'Trocar foto' : 'Minha foto'}<input type="file" accept="image/*" class="hidden" data-action="diet-dish-photo" data-id="${esc(dish.id)}"></label>
            ${dishPhoto(dish.id) ? `<button type="button" class="btn btn-xs btn-ghost" data-action="diet-dish-photo-del" data-id="${esc(dish.id)}">Tirar</button>` : ''}
            ${safeHref(dish.sourceUrl) ? `<a class="btn btn-xs btn-ghost" href="${esc(safeHref(dish.sourceUrl))}" target="_blank" rel="noopener noreferrer">${icon('globe', 12)} Original ↗</a>` : ''}
          </span>
        </div>
      </div>
      <div class="dish-stats" aria-label="Nutrição ${portion !== 1 ? `para ${fmtPortion(portion)} porção` : 'por porção'}">
        ${stat(n.kcal, '', 'kcal')}${stat(n.proteinG, 'g', 'proteína')}${stat(n.carbsG, 'g', 'carbo')}${stat(n.fatG, 'g', 'gordura')}${stat(String(n.fiberG).replace('.', ','), 'g', 'fibras')}
      </div>
      <div class="tiny muted" style="margin-top:-4px">${portion !== 1 ? `Para ${fmtPortion(portion)} porção` : 'Por porção'}</div>
      ${ideas.length ? `
        <div>
          <div class="label">Trocar por</div>
          <div class="diet-swaps">
            ${ideas.map((d) => `
              <button type="button" class="diet-swap" data-action="diet-swap-to" data-day="${esc(ctx.day)}" data-slot="${esc(ctx.slot)}" data-id="${esc(d.id)}" aria-label="Trocar por ${esc(d.name)}">
                ${dishThumb(d, 52)}<span class="diet-swap-name">${esc(d.name)}</span>
              </button>`).join('')}
          </div>
        </div>` : ''}
      ${tags.length ? `<div class="dish-tags">${tags.map((t) => `<span class="dish-tag ${t === 'alcool' ? 'warn' : ''}">${esc(TAG_LABEL[t])}</span>`).join('')}</div>` : ''}
      ${benefits.length ? `
        <div>
          <div class="label">Benefícios</div>
          <ul class="dish-benefits">${benefits.map((b) => `<li>${icon('check', 12)}<span>${esc(b.text)}</span></li>`).join('')}</ul>
        </div>` : ''}
      ${f.alcohol ? '<div class="tiny amber">Contém álcool: não recomendado para menores, gestantes ou quem vai dirigir.</div>' : ''}
      <div>
        <div class="label">Ingredientes${dish.servings > 1 ? ` (receita inteira, ${dish.servings} porções)` : ''}</div>
        <ul class="dish-ings">
          ${dish.ingredients.map((ing) => {
            const r = resolveIngredient(ing);
            const food = FOODS[r.foodId];
            return `<li><span class="mono muted">${esc(food ? formatAmount(food, r.amount) : r.label)}</span><span>${esc(food ? food.n : r.name)}</span></li>`;
          }).join('')}
        </ul>
      </div>
      ${dish.steps.length ? `
        <div>
          <div class="label">Modo de preparo</div>
          <ol class="dish-steps">${dish.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        </div>` : ''}
    </div>
  `;
  const foot = `
    ${inSlot ? '' : dish.source === 'mine'
      ? `<button type="button" class="btn btn-ghost btn-sm" data-action="diet-dish-edit" data-id="${esc(dish.id)}">Editar</button>`
      : `<button type="button" class="btn btn-ghost btn-sm" data-action="diet-dish-copy" data-id="${esc(dish.id)}" title="Salvar uma cópia editável em Meus pratos">Salvar cópia</button>`}
    <button type="button" class="btn btn-ghost btn-sm" data-action="diet-dish-cook" data-id="${esc(dish.id)}">${icon('flame', 13)} Cozinhar</button>
    ${inSlot
      ? `<button type="button" class="btn btn-primary btn-sm" data-action="diet-slot-swap" data-day="${esc(ctx.day)}" data-slot="${esc(ctx.slot)}">Ver outros pratos</button>`
      : `<button type="button" class="btn btn-primary btn-sm" data-action="diet-dish-plan" data-id="${esc(dish.id)}">Adicionar à semana</button>`}
  `;
  openModal(dish.name, body, foot, { noAutoFocus: true });
}

/* ==================== ESCOLHER PRATO PARA UMA REFEIÇÃO ==================== */
let pickCtx = null; // { day, slot, cat, col, q }

function renderPickerBody() {
  const { day, slot } = pickCtx;
  const results = searchDishes(state, { category: pickCtx.cat, query: pickCtx.q }).filter((d) => !pickCtx.col || d.collection === pickCtx.col);
  const current = getDay(state, day).slots[slot];
  return `
    <div class="col" style="gap:10px">
      <label class="search-field">
        <span class="dim" aria-hidden="true">${icon('search', 14)}</span>
        <input class="input" id="diet-pick-q" type="search" placeholder="Buscar" value="${esc(pickCtx.q)}" data-action="diet-pick-search" aria-label="Buscar prato" autocomplete="off">
      </label>
      <div class="diet-tags-row" aria-label="Coleções">
        <button type="button" class="notes-tag-pill ${!pickCtx.col ? 'active' : ''}" data-action="diet-pick-col" data-col="">Todos</button>
        ${DISH_COLLECTIONS.map((c) => `<button type="button" class="notes-tag-pill ${pickCtx.col === c.id ? 'active' : ''}" data-action="diet-pick-col" data-col="${c.id}">${esc(c.short)}</button>`).join('')}
      </div>
      <div class="diet-cats compact">
        <button type="button" class="diet-cat ${!pickCtx.cat ? 'active' : ''}" data-action="diet-pick-cat" data-cat="" style="--cat:var(--accent)"><span>Todos</span></button>
        ${DISH_CATEGORIES.map((c) => `<button type="button" class="diet-cat ${pickCtx.cat === c.id ? 'active' : ''}" data-action="diet-pick-cat" data-cat="${c.id}" style="--cat:${c.color}"><span>${esc(c.short)}</span></button>`).join('')}
      </div>
      <div class="list-stack">
        <button type="button" class="diet-pick-row" data-action="diet-pick-free">
          <span class="dish-ico sm" style="--cat:var(--border-strong)">${icon('star', 13)}</span>
          <span class="flex-1"><span class="small">Refeição livre</span><span class="tiny muted" style="display:block">Sem prato definido</span></span>
          ${current?.free ? icon('check', 14) : ''}
        </button>
        ${results.map((d) => {
          const n = dishNutrition(d, 1);
          const c = catOf(d);
          return `
            <button type="button" class="diet-pick-row" data-action="diet-pick" data-id="${esc(d.id)}" style="--cat:${c.color}">
              ${dishThumb(d, 42)}
              <span class="flex-1" style="min-width:0"><span class="small trunc-1" style="display:block">${esc(d.name)}${d.source === 'mine' ? ' ★' : ''}</span><span class="tiny muted mono">${n.kcal} kcal · ${n.proteinG} g prot</span></span>
              ${current?.dishId === d.id ? icon('check', 14) : ''}
            </button>`;
        }).join('') || '<div class="tiny muted" style="padding:8px">Nada encontrado.</div>'}
      </div>
    </div>
  `;
}

function pickerTitle() {
  return `${mealOf(pickCtx.slot)?.name || 'Refeição'} · ${DAY_FULL[pickCtx.day]}`;
}

function openPicker(day, slot) {
  pickCtx = { day, slot, cat: SLOT_CATEGORY[slot] || '', col: '', q: '' };
  const current = getDay(state, day).slots[slot];
  openModal(pickerTitle(), renderPickerBody(), current?.dishId || current?.free
    ? `<button type="button" class="btn btn-ghost btn-sm" data-action="diet-pick-clear">Remover</button><button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Fechar</button>`
    : '<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Fechar</button>', { noAutoFocus: true });
}

function refreshPicker() {
  openModal(pickerTitle(), renderPickerBody(), document.querySelector('#modal-box .modal-foot')?.innerHTML || '', { preserveScroll: true, noAutoFocus: true });
}

/* ==================== ADICIONAR À SEMANA ==================== */
let planCtx = null; // { id, days:Set, slot, portion }

function renderPlanBody() {
  const dish = findDish(state, planCtx.id);
  return `
    <div class="col" style="gap:12px">
      <div class="small">${esc(dish?.name || '')}</div>
      <div>
        <div class="label">Dias</div>
        <div class="diet-week-days">
          ${WEEK_DAYS.map((d) => `<button type="button" class="diet-week-day ${planCtx.days.has(d) ? 'active' : ''}" data-action="diet-plan-toggle-day" data-day="${d}" aria-pressed="${planCtx.days.has(d)}"><span class="diet-week-day-name">${d}</span></button>`).join('')}
        </div>
      </div>
      <label class="field" style="margin:0">
        <span class="label">Refeição</span>
        <select class="select" id="diet-plan-slot" data-action="diet-plan-slot">
          ${state.diet.meals.map((m) => `<option value="${esc(m.slotKey)}" ${m.slotKey === planCtx.slot ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
        </select>
      </label>
      <div>
        <div class="label">Porção</div>
        <div class="diet-tags-row">
          ${PORTIONS.map((p) => `<button type="button" class="notes-tag-pill ${planCtx.portion === p ? 'active' : ''}" data-action="diet-plan-portion" data-p="${p}" aria-pressed="${planCtx.portion === p}">${fmtPortion(p)}</button>`).join('')}
        </div>
      </div>
    </div>
  `;
}

function openPlanModal(id) {
  const dish = findDish(state, id);
  if (!dish) return;
  const bySlot = Object.entries(SLOT_CATEGORY).find(([, c]) => c === dish.category)?.[0];
  const slot = state.diet.meals.some((m) => m.slotKey === bySlot) ? bySlot : state.diet.meals[0]?.slotKey;
  planCtx = { id, days: new Set([todayDayPT()]), slot, portion: 1 };
  openModal('Adicionar à semana', renderPlanBody(), `
    <button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button>
    <button type="button" class="btn btn-primary btn-sm" data-action="diet-plan-save">Adicionar</button>
  `, { noAutoFocus: true });
}

/* ==================== CRIAR / EDITAR PRATO ==================== */
let draft = null;

const AISLE_ORDER = [...new Set(FOOD_LIST.map((f) => f.aisle))];

function renderEditorBody() {
  const n = dishNutrition({ ...draft, ingredients: draft.ingredients }, 1);
  return `
    <div class="col" style="gap:10px">
      <label class="field" style="margin:0"><span class="label">Nome</span>
        <input class="input" id="dd-name" value="${esc(draft.name)}" placeholder="Ex.: Omelete da casa" data-action="diet-draft" data-field="name" maxlength="80"></label>
      <div class="row" style="gap:8px">
        <label class="field flex-1" style="margin:0"><span class="label">Categoria</span>
          <select class="select" id="dd-cat" data-action="diet-draft" data-field="category">
            ${DISH_CATEGORIES.map((c) => `<option value="${c.id}" ${draft.category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
          </select></label>
        <label class="field" style="margin:0;width:84px"><span class="label">Porções</span>
          <input class="input" id="dd-sv" type="number" min="1" max="20" value="${draft.servings}" data-action="diet-draft" data-field="servings"></label>
        <label class="field" style="margin:0;width:84px"><span class="label">Minutos</span>
          <input class="input" id="dd-min" type="number" min="0" max="600" value="${draft.timeMin || ''}" data-action="diet-draft" data-field="timeMin"></label>
      </div>

      <div>
        <div class="label">Ingredientes</div>
        <div class="row" style="gap:6px">
          <select class="select flex-1" id="dd-food" data-action="diet-draft-food" aria-label="Alimento">
            <option value="_free">Outro (escrever)</option>
            ${AISLE_ORDER.map((a, ai) => `<optgroup label="${esc(a)}">${FOOD_LIST.filter((f) => f.aisle === a).map((f, fi) => `<option value="${f.id}" ${!ai && !fi ? 'selected' : ''}>${esc(f.n)} (${f.u === 'un' ? 'un' : f.u})</option>`).join('')}</optgroup>`).join('')}
          </select>
          <input class="input" id="dd-amount" type="number" min="0" step="any" placeholder="Qtd" style="width:80px" aria-label="Quantidade">
          <button type="button" class="btn btn-sm btn-primary" data-action="diet-draft-add" aria-label="Adicionar ingrediente">+</button>
        </div>
        <div class="row mt-1 hidden" id="dd-free" style="gap:6px">
          <input class="input flex-1" id="dd-free-name" placeholder="Nome do ingrediente" maxlength="60" aria-label="Nome do ingrediente">
          <input class="input" id="dd-free-unit" placeholder="g, colher" maxlength="16" style="width:104px" aria-label="Medida">
        </div>
        <ul class="dish-ings mt-2">
          ${draft.ingredients.map((ing, i) => {
            const r = resolveIngredient(ing);
            const food = FOODS[r.foodId];
            return `<li><span class="mono muted">${esc(food ? formatAmount(food, r.amount) : r.label)}</span><span class="flex-1">${esc(food ? food.n : r.name)}${food ? '' : ' <span class="tiny muted">(fora da conta)</span>'}</span>
              <button type="button" class="btn btn-icon" data-action="diet-draft-del" data-i="${i}" aria-label="Remover ${esc(food ? food.n : r.name)}">${icon('x', 12)}</button></li>`;
          }).join('') || '<li class="tiny muted">Adicione os ingredientes da receita inteira.</li>'}
        </ul>
        <div class="tiny muted mono mt-1">Por porção: ${n.kcal} kcal · ${n.proteinG} g prot · ${n.carbsG} g carbo · ${n.fatG} g gord</div>
      </div>

      <label class="field" style="margin:0"><span class="label">Modo de preparo (um passo por linha)</span>
        <textarea class="input" id="dd-steps" rows="4" data-action="diet-draft" data-field="steps">${esc(draft.steps.join('\n'))}</textarea></label>
    </div>
  `;
}

function openEditor(dish = null) {
  draft = dish
    ? { id: dish.id, name: dish.name, category: dish.category, servings: dish.servings, timeMin: dish.timeMin, ingredients: dish.ingredients.map((i) => ({ ...i })), steps: [...(dish.steps || [])], sourceUrl: dish.sourceUrl || '', photoUrl: dish.photoUrl || '', fromCatalog: dish.source === 'catalog' }
    : { id: '', name: '', category: state.ui.dietCat && CAT_BY_ID[state.ui.dietCat] ? state.ui.dietCat : 'prato', servings: 1, timeMin: 0, ingredients: [], steps: [], sourceUrl: '', photoUrl: '' };
  const editing = dish && !draft.fromCatalog;
  openModal(editing ? 'Editar prato' : 'Novo prato', renderEditorBody(), `
    ${editing ? `<button type="button" class="btn btn-ghost btn-sm danger" data-action="diet-dish-del" data-id="${esc(dish.id)}">Excluir</button>` : ''}
    <button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button>
    <button type="button" class="btn btn-primary btn-sm" data-action="diet-draft-save">Salvar</button>
  `);
}

function refreshEditor() {
  openModal(document.querySelector('#modal-box .modal-title')?.textContent || 'Prato', renderEditorBody(), document.querySelector('#modal-box .modal-foot')?.innerHTML || '', { preserveScroll: true, noAutoFocus: true });
}

/* ==================== PREENCHER A SEMANA ==================== */
export const AUTOFILL_STYLES = [
  { id: '', label: 'Equilibrado' },
  { id: 'rapido', label: 'Pouco tempo (até 20 min)' },
  { id: 'proteico', label: 'Mais proteína' },
  { id: 'leve', label: 'Mais leve' },
  { id: 'vegetariano', label: 'Vegetariano' },
  { id: 'lowcarb', label: 'Low carb' }
];

export function autofillWeek(style = '', { onlyEmpty = true } = {}) {
  ensurePlan();
  const pools = {};
  const pick = (slotKey, idx, used) => {
    const cat = SLOT_CATEGORY[slotKey] || 'lanche';
    if (!pools[cat]) {
      const all = [...userDishes(state), ...DISH_CATALOG].filter((d) => d.category === cat || (cat === 'prato' && d.category === 'fit'));
      const styled = style ? all.filter((d) => {
        if (style === 'rapido') return d.timeMin > 0 && d.timeMin <= 20;
        const t = dishTags(d);
        return style === 'vegetariano' ? (t.includes('vegetariano') || t.includes('vegano')) : t.includes(style);
      }) : all;
      pools[cat] = (styled.length >= 3 ? styled : all).filter((d) => !dishFlags(d).alcohol);
    }
    const pool = pools[cat];
    // Passo que não divide o tamanho da lista: todos os pratos entram no rodízio.
    const stride = pool.length % 3 ? 3 : pool.length % 5 ? 5 : 7;
    const from = idx * stride + slotKey.length;
    // Almoço e jantar do mesmo dia não repetem o prato.
    for (let k = 0; k < pool.length; k++) {
      const dish = pool[(from + k) % pool.length];
      if (!used.has(dish.id)) return dish;
    }
    return pool[from % pool.length] || null;
  };
  let filled = 0;
  WEEK_DAYS.forEach((day, di) => {
    const d = state.diet.plan[day];
    if (d.free) return;
    const used = new Set(onlyEmpty ? Object.values(d.slots).map((x) => x?.dishId) : []);
    state.diet.meals.forEach((m, mi) => {
      if (onlyEmpty && (d.slots[m.slotKey]?.dishId || d.slots[m.slotKey]?.free)) return;
      const dish = pick(m.slotKey, di + mi * 2, used);
      if (dish) { used.add(dish.id); d.slots[m.slotKey] = { dishId: dish.id, portion: 1 }; filled++; }
    });
  });
  return filled;
}

function openAutofill() {
  openModal('Preencher a semana', `
    <div class="col" style="gap:10px">
      <p class="small muted" style="margin:0">Escolhe pratos do catálogo e dos seus pratos para as refeições vazias. Depois você troca o que quiser.</p>
      <div class="list-stack">
        ${AUTOFILL_STYLES.map((s) => `<button type="button" class="diet-pick-row" data-action="diet-autofill" data-style="${s.id}"><span class="flex-1 small">${esc(s.label)}</span>${icon('chevronRight', 14)}</button>`).join('')}
      </div>
      <label class="row tiny" style="gap:6px"><input type="checkbox" id="diet-autofill-all"> Substituir também o que já está planejado</label>
    </div>
  `, '<button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button>', { noAutoFocus: true });
}

/* ==================== MAIS OPÇÕES ==================== */
function openMore() {
  const scale = portionScale(state);
  const people = Math.max(1, Number(state.diet.household) || 1);
  openModal('Dieta', `
    <div class="col" style="gap:14px">
      <div>
        <div class="label">Tamanho das suas porções</div>
        <div class="diet-tags-row">
          ${PORTION_PROFILES.map((p) => `<button type="button" class="notes-tag-pill ${scale === p.value ? 'active' : ''}" data-action="diet-scale" data-v="${p.value}" aria-pressed="${scale === p.value}" title="${esc(p.desc)}">${esc(p.label)} · ${fmtPortion(p.value)}</button>`).join('')}
        </div>
        <div class="tiny muted mt-1">Multiplica todas as porções do plano. Cada refeição ainda pode ter a sua porção.</div>
      </div>
      <div class="between">
        <div><div class="label mb-0">Pessoas na casa</div><div class="tiny muted">Para calcular a lista de compras</div></div>
        <div class="diet-portion">
          <button type="button" class="btn btn-icon" data-action="diet-people" data-dir="-1" aria-label="Menos pessoas">−</button>
          <span class="mono">${people}</span>
          <button type="button" class="btn btn-icon" data-action="diet-people" data-dir="1" aria-label="Mais pessoas">+</button>
        </div>
      </div>
      <div class="list-stack">
        <button type="button" class="diet-pick-row" data-action="diet-autofill-open"><span class="flex-1 small">Preencher a semana automaticamente</span>${icon('chevronRight', 14)}</button>
        <button type="button" class="diet-pick-row" data-action="diet-open-goals"><span class="flex-1 small">Metas de calorias e macros</span>${icon('chevronRight', 14)}</button>
        <button type="button" class="diet-pick-row" data-action="diet-sub" data-sub="conteudos"><span class="flex-1 small">Conteúdos e links</span>${icon('chevronRight', 14)}</button>
      </div>
    </div>
  `, '<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Fechar</button>', { noAutoFocus: true });
}

function openImportRecipeModal(render) {
  let parsed = null;
  openModal('Importar receita de site', `
    <div class="col" style="gap:10px">
      <div class="field mb-0">
        <label class="label" for="di-url">Link da receita</label>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <input class="input flex-1" style="min-width:160px" id="di-url" type="url" placeholder="https://www.tudogostoso.com.br/receita/..." autocomplete="off">
          <button type="button" class="btn btn-sm btn-primary" id="di-fetch">Converter</button>
        </div>
        <span class="tiny muted mt-1" style="display:block">Lê automaticamente ingredientes, passos, tempo, porções e foto de sites com schema Recipe.</span>
      </div>
      <details class="vida-details">
        <summary><span class="tiny muted">Ou colar texto da receita</span></summary>
        <div class="col mt-2" style="gap:6px">
          <textarea class="textarea" id="di-text" rows="5" placeholder="Nome da receita&#10;Ingredientes:&#10;- 200 g de frango&#10;Modo de preparo:&#10;1. Grelhe..."></textarea>
          <button type="button" class="btn btn-sm btn-ghost" id="di-parse-text">Converter texto</button>
        </div>
      </details>
      <div id="di-preview"></div>
    </div>`,
  '<button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Fechar</button>',
  { noAutoFocus: true });

  const showPreview = (rec) => {
    parsed = rec;
    const box = document.getElementById('di-preview');
    if (!box) return;
    const n = dishNutrition(rec, 1);
    const img = safeImageUrl(rec.photoUrl);
    box.innerHTML = `
      <div class="card col" style="gap:8px">
        <div class="row" style="gap:10px;align-items:center">
          ${img ? `<img src="${esc(img)}" alt="" style="width:60px;height:60px;border-radius:10px;object-fit:cover;flex-shrink:0" referrerpolicy="no-referrer">` : ''}
          <div class="col flex-1" style="min-width:0;gap:2px">
            <strong class="small trunc-1">${esc(rec.name)}</strong>
            <span class="tiny muted">${esc(CAT_BY_ID[rec.category]?.label || 'Prato')} · ${rec.timeMin ? `${rec.timeMin} min · ` : ''}${rec.servings} ${rec.servings === 1 ? 'porção' : 'porções'}</span>
            <span class="tiny mono primary">${n.kcal} kcal · ${n.proteinG}g prot · ${n.carbsG}g carbo · ${n.fatG}g gord</span>
          </div>
        </div>
        <span class="tiny muted">${rec.matchedCount} de ${rec.totalIngredients} ingrediente(s) reconhecido(s) na base nutricional · ${rec.steps.length} passo(s)</span>
        <div class="row-wrap" style="gap:6px">
          <button type="button" class="btn btn-sm btn-primary" id="di-save">Salvar em Meus pratos</button>
          <button type="button" class="btn btn-sm btn-ghost" id="di-edit">Ajustar no editor</button>
        </div>
      </div>`;
    document.getElementById('di-save').onclick = () => {
      if (!parsed) return;
      const saved = {
        id: uid('cb'),
        name: parsed.name,
        category: parsed.category,
        servings: parsed.servings,
        timeMin: parsed.timeMin,
        ingredients: parsed.ingredients,
        steps: parsed.steps,
        ...(parsed.sourceUrl ? { sourceUrl: parsed.sourceUrl } : {}),
        ...(parsed.photoUrl ? { photoUrl: parsed.photoUrl } : {})
      };
      state.diet.combos.push(saved);
      state.ui.dietSource = 'mine';
      saveState();
      playSfx('complete');
      closeModal();
      render();
      openDishSheet(saved.id);
      toast('Receita importada para Meus pratos!', 'emerald');
    };
    document.getElementById('di-edit').onclick = () => {
      if (parsed) openEditor({ ...parsed, id: '', source: 'mine' });
    };
  };

  document.getElementById('di-fetch').onclick = async (e) => {
    const btn = e.currentTarget;
    const url = document.getElementById('di-url')?.value.trim();
    const box = document.getElementById('di-preview');
    if (!url) return toast('Cole o link da receita.', 'amber');
    btn.disabled = true;
    btn.textContent = 'Convertendo…';
    if (box) box.innerHTML = '<p class="tiny muted">Buscando e convertendo receita em tempo real…</p>';
    try {
      showPreview(await importRecipeFromUrl(url));
    } catch (err) {
      if (box) box.innerHTML = `<p class="tiny amber">${esc(err?.message || 'Não foi possível importar esta receita.')}</p>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Converter';
    }
  };

  document.getElementById('di-parse-text').onclick = () => {
    const txt = document.getElementById('di-text')?.value.trim();
    const rec = parseFreeTextRecipe(txt);
    if (!rec) return toast('Cole o texto da receita.', 'amber');
    showPreview(rec);
  };
}

function openGoals(render) {
  const t = state.diet.targets || {};
  const field = (id, label, v) => `<label class="field" style="margin:0"><span class="label">${label}</span><input class="input" id="${id}" type="number" min="0" value="${Number(v) || ''}"></label>`;
  openModal('Metas diárias', `
    <div class="grid-2" style="gap:8px">
      ${field('dg-kcal', 'Calorias (kcal)', t.kcal)}${field('dg-p', 'Proteína (g)', t.proteinG)}
      ${field('dg-c', 'Carboidratos (g)', t.carbsG)}${field('dg-f', 'Gorduras (g)', t.fatG)}
      ${field('dg-fib', 'Fibras (g)', t.fiberG)}
    </div>
    <p class="tiny muted mt-2">Dica: um nutricionista pode definir metas adequadas para você.</p>
  `, '<button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button><button type="button" class="btn btn-primary btn-sm" id="dg-save">Salvar</button>');
  document.getElementById('dg-save')?.addEventListener('click', () => {
    const num = (id) => Math.max(0, Math.round(Number(document.getElementById(id)?.value) || 0));
    state.diet.targets = { ...t, kcal: num('dg-kcal'), proteinG: num('dg-p'), carbsG: num('dg-c'), fatG: num('dg-f'), fiberG: num('dg-fib') };
    saveState();
    closeModal();
    render();
    toast('Metas salvas.', 'emerald');
  }, { once: true });
}

/* ==================== AÇÕES ==================== */
const CLICK = {
  'diet-more': () => openMore(),
  'diet-open-goals': (_, render) => openGoals(render),
  'diet-source': (el, render) => { state.ui.dietSource = el.dataset.source; saveState(); render(); },
  'diet-view': (el, render) => { state.ui.dietView = el.dataset.view || 'shelf'; saveState({ notify: false }); render(); },
  'diet-col': (el, render) => { state.ui.dietCollection = el.dataset.col || ''; saveState(); render(); },
  'diet-cat': (el, render) => { state.ui.dietCat = el.dataset.cat || ''; saveState(); render(); },
  'diet-tag': (el, render) => { state.ui.dietTag = state.ui.dietTag === el.dataset.tag ? '' : el.dataset.tag; saveState(); render(); },
  'diet-week-day': (el, render) => { state.ui.dietWeekDay = el.dataset.day; saveState(); render(); },
  'diet-dish-open': (el) => openDishSheet(el.dataset.id),
  'diet-dish-photo-del': (el, render) => {
    delete state.diet.dishPhotos?.[el.dataset.id];
    saveState();
    render();
    openDishSheet(el.dataset.id);
  },
  'diet-dish-new': () => openEditor(null),
  'diet-dish-import': (_, render) => openImportRecipeModal(render),
  'diet-dish-edit': (el) => { const d = findDish(state, el.dataset.id); if (d) openEditor(d); },
  'diet-dish-copy': (el) => { const d = findDish(state, el.dataset.id); if (d) openEditor({ ...d, name: `${d.name} (minha versão)` }); },
  'diet-dish-cook': (el) => { closeModal(); openKitchenMode(el.dataset.id); },
  'diet-dish-plan': (el) => openPlanModal(el.dataset.id),
  'diet-dish-del': (el, render) => {
    const idx = state.diet.combos.findIndex((c) => c.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.diet.combos.splice(idx, 1);
    saveState();
    closeModal();
    render();
    toastUndo(`"${removed.name}" excluído.`, () => { state.diet.combos.splice(idx, 0, removed); saveState(); render(); });
  },

  'diet-slot-open': (el, render) => {
    const { day, slot } = el.dataset;
    const entry = getDay(state, day).slots[slot];
    const dayFree = getDay(state, day).free;
    if (entry?.dishId && findDish(state, entry.dishId) && !dayFree) return openDishSheet(entry.dishId, { day, slot });
    if (!editMode() && (entry?.free || dayFree)) return CLICK_FALLBACK.freeMeal?.(mealOf(slot), render);
    openPicker(day, slot);
  },
  'diet-swap-to': (el, render) => {
    const { day, slot, id } = el.dataset;
    const dish = findDish(state, id);
    if (dish) changeSlot(day, slot, { dishId: id, portion: Number(getDay(state, day).slots[slot]?.portion) || 1 }, `${mealOf(slot)?.name || 'Refeição'}: ${dish.name}`, render);
  },
  'diet-slot-swap': (el) => openPicker(el.dataset.day, el.dataset.slot),
  'diet-pick-cat': (el) => { pickCtx.cat = el.dataset.cat || ''; refreshPicker(); },
  'diet-pick-col': (el) => { pickCtx.col = el.dataset.col || ''; refreshPicker(); },
  'diet-pick': (el, render) => {
    const { day, slot } = pickCtx;
    changeSlot(day, slot, { dishId: el.dataset.id, portion: Number(getDay(state, day).slots[slot]?.portion) || 1 }, `${mealOf(slot)?.name || 'Refeição'}: ${findDish(state, el.dataset.id)?.name || ''}`, render);
  },
  'diet-pick-free': (_, render) => changeSlot(pickCtx.day, pickCtx.slot, { free: true }, 'Refeição livre', render),
  'diet-pick-clear': (_, render) => changeSlot(pickCtx.day, pickCtx.slot, null, 'Prato tirado do plano', render),
  'diet-portion': (el, render) => {
    const { day, slot } = el.dataset;
    const entry = getDay(state, day).slots[slot];
    if (!entry?.dishId) return;
    const i = Math.max(0, PORTIONS.indexOf(Number(entry.portion) || 1));
    const next = PORTIONS[Math.min(PORTIONS.length - 1, Math.max(0, i + Number(el.dataset.dir)))];
    setSlot(day, slot, { ...entry, portion: next });
    saveState(); render();
  },
  'diet-off-add': (_, render) => openOffForm(null, render),
  'diet-off-edit': (el, render) => { const it = (state.diet.offPlan || []).find((x) => x.id === el.dataset.id); if (it) openOffForm(it, render); },
  'diet-off-all': () => {
    const list = [...(state.diet.offPlan || [])].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    openModal('Fora do plano', `<div class="list-stack">${list.map((x) => `
      <button type="button" class="diet-pick-row" data-action="diet-off-edit" data-id="${esc(x.id)}">
        <span class="small flex-1 diet-off-txt">${esc(x.title)}</span><span class="tiny mono muted">${fmtShortDate(x.date)}</span>
      </button>`).join('') || '<p class="small muted">Comeu algo fora do cardápio? Anote em uma linha.</p>'}</div>`, '<button type="button" class="btn btn-primary" data-action="diet-off-add">+ Anotar</button>', { noAutoFocus: true });
  },
  'diet-day-free': (el, render) => { const plan = ensurePlan(); plan[el.dataset.day].free = !plan[el.dataset.day].free; saveState(); render(); },
  'diet-day-clear': (el, render) => {
    const plan = ensurePlan();
    const day = el.dataset.day;
    const backup = JSON.parse(JSON.stringify(plan[day]));
    plan[day] = { free: false, slots: {} };
    saveState(); render();
    toastUndo(`${DAY_FULL[day]} limpo.`, () => { ensurePlan()[day] = backup; saveState(); render(); });
  },
  'diet-day-copy': (el) => {
    const from = el.dataset.day;
    openModal(`Copiar ${DAY_FULL[from]} para…`, `
      <div class="list-stack">
        ${WEEK_DAYS.filter((d) => d !== from).map((d) => `<label class="diet-pick-row"><input type="checkbox" class="diet-copy-day" value="${d}"><span class="flex-1 small">${DAY_FULL[d]}</span></label>`).join('')}
      </div>
    `, `<button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">Cancelar</button><button type="button" class="btn btn-primary btn-sm" data-action="diet-day-copy-go" data-day="${from}">Copiar</button>`, { noAutoFocus: true });
  },
  'diet-day-copy-go': (el, render) => {
    const plan = ensurePlan();
    const days = [...document.querySelectorAll('.diet-copy-day:checked')].map((i) => i.value);
    if (!days.length) return toast('Escolha pelo menos um dia.', 'amber');
    const backup = days.map((d) => [d, JSON.parse(JSON.stringify(plan[d]))]);
    days.forEach((d) => { plan[d] = JSON.parse(JSON.stringify(plan[el.dataset.day])); });
    saveState(); closeModal(); render();
    toastUndo(`Copiado para ${days.length} ${days.length === 1 ? 'dia' : 'dias'}.`, () => {
      backup.forEach(([d, old]) => { ensurePlan()[d] = old; });
      saveState(); render();
    });
  },

  'diet-plan-toggle-day': (el) => {
    const d = el.dataset.day;
    if (planCtx.days.has(d)) planCtx.days.delete(d); else planCtx.days.add(d);
    openModal('Adicionar à semana', renderPlanBody(), document.querySelector('#modal-box .modal-foot')?.innerHTML || '', { preserveScroll: true, noAutoFocus: true });
  },
  'diet-plan-portion': (el) => {
    planCtx.portion = Number(el.dataset.p) || 1;
    openModal('Adicionar à semana', renderPlanBody(), document.querySelector('#modal-box .modal-foot')?.innerHTML || '', { preserveScroll: true, noAutoFocus: true });
  },
  'diet-plan-save': (_, render) => {
    if (!planCtx.days.size) return toast('Escolha pelo menos um dia.', 'amber');
    const slot = document.getElementById('diet-plan-slot')?.value || planCtx.slot;
    const plan = ensurePlan();
    const before = [...planCtx.days].map((d) => [d, structuredClone(plan[d])]);
    planCtx.days.forEach((d) => { plan[d].free = false; setSlot(d, slot, { dishId: planCtx.id, portion: planCtx.portion }); });
    saveState(); playSfx('pop'); closeModal(); render();
    toastUndo(`Adicionado em ${before.length} ${before.length === 1 ? 'dia' : 'dias'}.`, () => {
      before.forEach(([d, old]) => { ensurePlan()[d] = old; });
      saveState(); render();
    });
  },

  'diet-draft-add': () => {
    const foodId = document.getElementById('dd-food')?.value;
    const amount = Number(document.getElementById('dd-amount')?.value);
    if (foodId === '_free') {
      const name = val('dd-free-name');
      if (!name) return toast('Escreva o nome do ingrediente.', 'amber');
      readDraftFields();
      draft.ingredients.push({ name, qty: amount > 0 ? amount : '', unit: val('dd-free-unit') });
      refreshEditor();
      return;
    }
    if (!FOODS[foodId] || !(amount > 0)) return toast('Escolha o alimento e a quantidade.', 'amber');
    readDraftFields();
    draft.ingredients.push({ foodId, amount });
    refreshEditor();
    document.getElementById('dd-amount')?.focus();
  },
  'diet-draft-del': (el) => { readDraftFields(); draft.ingredients.splice(Number(el.dataset.i), 1); refreshEditor(); },
  'diet-draft-save': (_, render) => {
    readDraftFields();
    if (!draft.name.trim()) return toast('Dê um nome ao prato.', 'amber');
    if (!draft.ingredients.length) return toast('Adicione pelo menos um ingrediente.', 'amber');
    const data = {
      name: draft.name.trim().slice(0, 80),
      category: draft.category,
      servings: Math.max(1, Math.min(20, Math.round(Number(draft.servings) || 1))),
      timeMin: Math.max(0, Math.round(Number(draft.timeMin) || 0)),
      ingredients: draft.ingredients,
      steps: draft.steps.filter(Boolean),
      ...(draft.sourceUrl ? { sourceUrl: draft.sourceUrl } : {}),
      ...(draft.photoUrl ? { photoUrl: draft.photoUrl } : {})
    };
    const existing = !draft.fromCatalog && draft.id ? state.diet.combos.find((c) => c.id === draft.id) : null;
    if (existing) {
      Object.keys(existing).forEach((k) => { if (!['id'].includes(k)) delete existing[k]; });
      Object.assign(existing, data);
    } else {
      state.diet.combos.push({ id: uid('cb'), ...data });
      state.ui.dietSource = 'mine';
    }
    saveState(); playSfx('complete'); closeModal(); render();
    toast(existing ? 'Prato atualizado.' : 'Prato salvo em Meus pratos.', 'emerald');
  },

  'diet-autofill-open': () => openAutofill(),
  'diet-open-generator': () => openAutofill(),
  'diet-autofill': (el, render) => {
    const replace = !!document.getElementById('diet-autofill-all')?.checked;
    const before = structuredClone(ensurePlan());
    const n = autofillWeek(el.dataset.style || '', { onlyEmpty: !replace });
    saveState(); closeModal(); render();
    if (!n) return toast('A semana já estava completa.', '');
    toastUndo(`${n} refeições planejadas.`, () => { state.diet.plan = before; saveState(); render(); });
  },
  'diet-scale': (el, render) => { state.diet.portionScale = Number(el.dataset.v) || 1; saveState(); render(); openMore(); },
  'diet-people': (el, render) => {
    state.diet.household = Math.max(1, Math.min(12, (Number(state.diet.household) || 1) + Number(el.dataset.dir)));
    saveState(); render(); openMore();
  }
};

/** Hooks preenchidos pelo dieta.js (evita import circular). */
export const CLICK_FALLBACK = { freeMeal: null };

function readDraftFields() {
  if (!draft) return;
  const v = (id) => document.getElementById(id)?.value;
  if (v('dd-name') != null) draft.name = v('dd-name');
  if (v('dd-cat')) draft.category = v('dd-cat');
  if (v('dd-sv') != null) draft.servings = Number(v('dd-sv')) || 1;
  if (v('dd-min') != null) draft.timeMin = Number(v('dd-min')) || 0;
  if (v('dd-steps') != null) draft.steps = String(v('dd-steps')).split('\n').map((s) => s.trim()).filter(Boolean);
}

export function handleDietPlannerClick(act, el, render) {
  return dispatchAction(CLICK, act, el, render);
}

let searchTimer = 0;
export function handleDietPlannerInput(act, el, render) {
  if (act === 'diet-search') {
    state.ui.dietQuery = el.value.slice(0, 60);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => render(), 120);
    return true;
  }
  if (act === 'diet-pick-search') {
    pickCtx.q = el.value.slice(0, 60);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const list = document.querySelector('#modal-body .list-stack');
      const tmp = document.createElement('div');
      tmp.innerHTML = renderPickerBody();
      const fresh = tmp.querySelector('.list-stack');
      if (list && fresh) list.replaceWith(fresh); // só a lista: o campo de busca mantém foco e cursor
    }, 120);
    return true;
  }
  if (act === 'diet-draft') return true;
  return false;
}

export function handleDietPlannerChange(act, el, render) {
  if (act === 'diet-dish-photo') {
    const { id } = el.dataset;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return true;
    compressImageFileToDataUrl(file, 480, 0.82, { aspect: '1:1', round: true, title: 'Ajustar foto do prato' }).then((url) => {
      if (!state.diet.dishPhotos || typeof state.diet.dishPhotos !== 'object') state.diet.dishPhotos = {};
      state.diet.dishPhotos[id] = url;
      saveState();
      render();
      openDishSheet(id);
    }).catch((err) => { if (!err?.cancelled) toast('Não consegui abrir essa foto.', 'amber'); });
    return true;
  }
  if (act === 'diet-draft') { readDraftFields(); if (el.dataset.field === 'servings') refreshEditor(); return true; }
  if (act === 'diet-draft-food') { byId('dd-free')?.classList.toggle('hidden', el.value !== '_free'); return true; }
  if (act === 'diet-plan-slot') { planCtx.slot = el.value; return true; }
  return false;
}
