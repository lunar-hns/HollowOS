/**
 * Ponte única entre as Rotinas e toda a Vida do HollowOS:
 * coleta pendências reais do dia (por área/turno/tudo) e executa a resolução de forma idempotente,
 * sem duplicar estado nem desmarcar acidentalmente o que já foi feito.
 */
import { state } from '../state.js';
import { nowHHMM, todayDayPT, todayISO } from '../utils.js';
import { areaById, areaOf } from './areas.js';
import { byUrgency, collectNonRoutineDayItems, minutesOf, urgency, waterProgress, addWaterMl } from './dayPlan.js';
import { habitsOn, toggleHabit } from './habits.js';
import { getModule, isHidden } from './registry.js';
import { logDose } from './models/saude.js';
import { currentTurn, shiftMatches } from './models/autocuidado.js';
import { findHealthItem, reflectAutocuidadoToRoutines, reflectSyncToTasks } from './sync.js';

export const AUTO_SLOT_PRESETS = [
  { id: 'all', label: 'Tudo pendente hoje', sub: 'Remédios, contas, casa, tarefas, hábitos e mais', config: { areas: [], shift: 'any', maxItems: 15, includeUndated: true, includeExtras: true } },
  { id: 'manha', label: 'Pendências da manhã', sub: 'Corpo, comida, hábitos e tarefas do turno', config: { areas: ['corpo', 'comida', 'habitos', 'tarefas'], shift: 'manha', maxItems: 8, includeUndated: true, includeExtras: false } },
  { id: 'tarde', label: 'Pendências da tarde', sub: 'Foco, casa, dinheiro, pet e tarefas', config: { areas: ['foco', 'casa', 'tarefas', 'comida'], shift: 'tarde', maxItems: 8, includeUndated: true, includeExtras: true } },
  { id: 'noite', label: 'Pendências da noite', sub: 'Autocuidado, pessoas, lazer, casa e hábitos', config: { areas: ['corpo', 'casa', 'lazer', 'habitos', 'comida'], shift: 'noite', maxItems: 8, includeUndated: true, includeExtras: false } },
  { id: 'casa', label: 'Casa, Dinheiro e Pet', sub: 'Contas vencendo, limpeza, manutenção e pets', config: { areas: ['casa'], shift: 'any', maxItems: 10, includeUndated: true, includeExtras: false } },
  { id: 'corpo', label: 'Saúde, Remédios e Comida', sub: 'Remédios, refeições, água, sono e autocuidado', config: { areas: ['corpo', 'comida'], shift: 'any', maxItems: 10, includeUndated: true, includeExtras: false } },
  { id: 'foco', label: 'Foco, Estudos e Projetos', sub: 'Estudos, flashcards, carreira, tarefas e projetos', config: { areas: ['foco', 'tarefas'], shift: 'any', maxItems: 10, includeUndated: true, includeExtras: true } },
  { id: 'lazer', label: 'Pessoas, Leitura e Lazer', sub: 'Aniversários, conversas, viagens e leitura', config: { areas: ['lazer'], shift: 'any', maxItems: 8, includeUndated: true, includeExtras: false } }
];

const SHIFT_RANGES = {
  manha: [5 * 60, 12 * 60],
  tarde: [12 * 60, 18 * 60],
  noite: [18 * 60, 29 * 60]
};

export function matchesShift(item, shift, includeUndated = true, now = new Date()) {
  const effectiveShift = shift === 'now' ? currentTurn(now.getHours()) : shift;
  if (!effectiveShift || effectiveShift === 'any' || effectiveShift === 'all') return true;
  // Turno explícito (ex.: Autocuidado Manhã/Dia vs. Noite) prevalece sempre e nunca vaza para outro turno.
  const explicit = shiftMatches(item?.shift, effectiveShift);
  if (explicit !== null) return explicit;
  if (urgency(item, now).late) return true;
  const at = minutesOf(item.time || item.sub);
  if (at === null) return includeUndated !== false;
  const norm = at < 5 * 60 ? at + 24 * 60 : at;
  const [start, end] = SHIFT_RANGES[effectiveShift] || [0, 29 * 60];
  return norm >= start && norm < end;
}

/** Coleta extras leves que não entram no % do dia, mas fazem sentido resolver rodando a rotina. */
function collectRoutineExtras(today) {
  const out = [];
  if (!isHidden('eventos')) {
    (state.vida?.events || [])
      .filter((e) => e && e.date === today && !e.done)
      .forEach((e) => {
        out.push({
          key: `event_${e.id}`,
          sourceKind: 'event',
          refId: e.id,
          area: 'tarefas',
          ico: 'calendar',
          group: 'Eventos',
          title: e.title,
          sub: e.time || e.placeName || 'Hoje',
          time: e.time || '',
          done: false,
          nav: false
        });
      });
  }
  (state.projects || [])
    .filter((p) => p.status === 'Ativo' && p.tracked)
    .forEach((p) => {
      for (const ms of (p.milestones || [])) {
        const task = (ms.tasks || []).find((t) => !t.done);
        if (task) {
          out.push({
            key: `ptask_${p.id}_${task.id}`,
            sourceKind: 'ptask',
            refId: task.id,
            pid: p.id,
            mid: ms.id,
            area: 'foco',
            ico: 'folder',
            group: 'Projetos',
            title: task.text,
            sub: p.name,
            done: false,
            nav: false
          });
          break;
        }
      }
    });
  return out;
}

/**
 * Resolve as pendências reais para um bloco dinâmico (`auto_slot`) ou para o fluxo "Resolver o dia".
 * Retorna itens enriquecidos e prontos para virar passos de sessão.
 */
export function collectSlotPendingItems(slotConfig = {}, today = todayISO(), dayKey = todayDayPT(), now = new Date()) {
  const cfg = {
    areas: Array.isArray(slotConfig.areas) ? slotConfig.areas : [],
    shift: slotConfig.shift || 'any',
    maxItems: Math.max(1, Math.min(30, Number(slotConfig.maxItems) || 12)),
    onlyPending: slotConfig.onlyPending !== false,
    includeUndated: slotConfig.includeUndated !== false,
    includeExtras: slotConfig.includeExtras !== false
  };
  const base = collectNonRoutineDayItems(today, dayKey, { applyLite: true });
  const extras = cfg.includeExtras && !state.ui.lowBattery ? collectRoutineExtras(today) : [];
  const all = [...base, ...extras];
  const areaSet = cfg.areas.length ? new Set(cfg.areas) : null;

  const filtered = all.filter((it) => {
    if (cfg.onlyPending && it.done) return false;
    if (areaSet && !areaSet.has(areaOf(it))) return false;
    if (!matchesShift(it, cfg.shift, cfg.includeUndated, now)) return false;
    return true;
  });

  return byUrgency(filtered, now).slice(0, cfg.maxItems);
}

/** Descrição legível da configuração de um bloco dinâmico. */
export function describeSlotConfig(slotConfig = {}) {
  const areas = Array.isArray(slotConfig.areas) ? slotConfig.areas : [];
  const shiftMap = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
  const shiftLbl = shiftMap[slotConfig.shift] || '';
  const areaLbl = areas.length
    ? areas.map((id) => areaById(id)?.label || id).join(', ')
    : 'Todas as áreas';
  return [shiftLbl, areaLbl].filter(Boolean).join(' · ');
}

/** Monta referência serializável (JSON-safe para localStorage) a partir de um item de `collectSlotPendingItems`. */
export function makeLifeRef(item) {
  return {
    key: item.key,
    sourceKind: item.sourceKind || (item.mod ? 'mod' : item.kind || ''),
    refId: item.refId || '',
    gid: item.gid || '',
    mod: item.mod || '',
    modId: item.modId || '',
    pid: item.pid || '',
    mid: item.mid || '',
    open: !!item.open,
    nav: !!item.nav,
    tab: item.tab || '',
    group: item.group || '',
    ico: item.ico || 'check'
  };
}

/** Consulta ao vivo se uma referência da vida já está concluída hoje. */
export function isLifeRefDone(ref, today = todayISO()) {
  if (!ref) return false;
  switch (ref.sourceKind) {
    case 'task': {
      const t = (state.standaloneTasks || []).find((x) => x.id === ref.refId);
      if (!t) return true;
      return t.recurrence === 'daily' || t.recurrence === 'weekdays' ? t.completedDate === today : !!t.done;
    }
    case 'med': {
      const found = findHealthItem(ref.refId);
      return !!found?.item?.taken;
    }
    case 'maint': {
      const r = (state.radar || []).find((x) => x.id === ref.refId);
      return r?.history?.at(-1) === today;
    }
    case 'meal': {
      const m = (state.diet?.meals || []).find((x) => x.id === ref.refId);
      return !!m?.done;
    }
    case 'habit': {
      const h = habitsOn(today).find((x) => x.id === ref.refId);
      return !!h?.done;
    }
    case 'hobby': {
      const hb = (state.hobbies || []).find((x) => x.id === ref.refId);
      return Array.isArray(hb?.practiceDates) && hb.practiceDates.includes(today);
    }
    case 'water':
      return waterProgress(state.tracker).done;
    case 'sleep':
      return (Number(state.tracker.sleepHours) || 0) > 0;
    case 'workout':
      return state.tracker.workoutDoneDate === today;
    case 'study':
      return !!state.tracker.history?.[today]?.study;
    case 'news':
      return state.news?.lastReadDate === today;
    case 'event': {
      const ev = (state.vida?.events || []).find((x) => x.id === ref.refId);
      return !!ev?.done;
    }
    case 'ptask': {
      const p = (state.projects || []).find((x) => x.id === ref.pid);
      const ms = p?.milestones?.find((x) => x.id === ref.mid);
      const t = ms?.tasks?.find((x) => x.id === ref.refId);
      return !!t?.done;
    }
    case 'mod': {
      const mod = getModule(ref.mod);
      if (!mod?.today) return false;
      const list = mod.today(today) || [];
      const found = list.find((x) => String(x.id) === String(ref.modId));
      return found ? !!found.done : true;
    }
    default:
      return false;
  }
}

/**
 * Marca ou desmarca uma referência real da vida de forma IDEMPOTENTE.
 * Retorna true se houve mudança real de estado.
 */
export function setLifeRefDone(ref, targetDone = true, today = todayISO()) {
  if (!ref) return false;
  // Água é incremental (+500ml por conclusão na rotina, sem estourar meta)
  if (ref.sourceKind === 'water') {
    const cur = waterProgress(state.tracker);
    if (targetDone && !cur.done) {
      addWaterMl(500, state.tracker);
      return true;
    }
    if (!targetDone && cur.ml > 0) {
      addWaterMl(-500, state.tracker);
      return true;
    }
    return false;
  }

  if (isLifeRefDone(ref, today) === !!targetDone) return false;

  switch (ref.sourceKind) {
    case 'task': {
      const t = (state.standaloneTasks || []).find((x) => x.id === ref.refId);
      if (!t) return false;
      if (t.recurrence === 'daily' || t.recurrence === 'weekdays') {
        t.completedDate = targetDone ? today : '';
      } else {
        t.done = !!targetDone;
        t.completedDate = targetDone ? today : '';
      }
      return true;
    }
    case 'med': {
      const found = findHealthItem(ref.refId);
      if (!found) return false;
      found.item.taken = !!targetDone;
      found.item.takenAt = targetDone ? nowHHMM() : null;
      logDose(found.item, today, !!targetDone);
      reflectSyncToTasks('health', found.item.id, !!targetDone);
      return true;
    }
    case 'maint': {
      const entry = (state.radar || []).find((x) => x.id === ref.refId);
      if (!entry) return false;
      if (!Array.isArray(entry.history)) entry.history = [];
      if (targetDone && entry.history.at(-1) !== today) entry.history.push(today);
      if (!targetDone && entry.history.at(-1) === today) entry.history.pop();
      reflectSyncToTasks('radar', entry.id, !!targetDone);
      return true;
    }
    case 'meal': {
      const meal = (state.diet?.meals || []).find((x) => x.id === ref.refId);
      if (!meal) return false;
      meal.done = !!targetDone;
      meal.doneAt = targetDone ? nowHHMM() : null;
      reflectSyncToTasks('meal', meal.id, !!targetDone);
      return true;
    }
    case 'habit': {
      toggleHabit(ref.refId, today);
      return true;
    }
    case 'hobby': {
      const hb = (state.hobbies || []).find((x) => x.id === ref.refId);
      if (!hb) return false;
      if (!Array.isArray(hb.practiceDates)) hb.practiceDates = [];
      if (targetDone) {
        if (!hb.practiceDates.includes(today)) hb.practiceDates.push(today);
        hb.totalMinutes = (Number(hb.totalMinutes) || 0) + 15;
      } else {
        hb.practiceDates = hb.practiceDates.filter((d) => d !== today);
      }
      return true;
    }
    case 'workout': {
      state.tracker.workoutDoneDate = targetDone ? today : null;
      return true;
    }
    case 'study': {
      state.tracker.history[today] = state.tracker.history[today] || {
        water: state.tracker.waterBlocks, routines: 0, meds: 0, meals: 0, workout: false, study: false
      };
      state.tracker.history[today].study = !!targetDone;
      return true;
    }
    case 'news': {
      state.news = state.news || {};
      state.news.lastReadDate = targetDone ? today : '';
      return true;
    }
    case 'event': {
      const ev = (state.vida?.events || []).find((x) => x.id === ref.refId);
      if (!ev) return false;
      ev.done = !!targetDone;
      return true;
    }
    case 'ptask': {
      const p = (state.projects || []).find((x) => x.id === ref.pid);
      const ms = p?.milestones?.find((x) => x.id === ref.mid);
      const t = ms?.tasks?.find((x) => x.id === ref.refId);
      if (!t) return false;
      t.done = !!targetDone;
      t.completedDate = targetDone ? today : '';
      return true;
    }
    case 'mod': {
      const mod = getModule(ref.mod);
      if (!mod?.toggle || ref.open) return false;
      mod.toggle(ref.modId, today);
      if (ref.mod === 'autocuidado') reflectAutocuidadoToRoutines(today);
      return true;
    }
    default:
      return false;
  }
}

/** Destino de navegação quando um item da vida precisa abrir sua tela (com rotina minimizada). */
export function lifeRefNavigation(ref) {
  if (!ref) return null;
  if (ref.sourceKind === 'workout') return { tab: '04' };
  if (ref.sourceKind === 'study') return { tab: '03' };
  if (ref.sourceKind === 'news') return { tab: '07', mod: 'vida', sub: 'noticias' };
  if (ref.sourceKind === 'ptask') return { tab: '06', projectId: ref.pid };
  if (ref.sourceKind === 'event') return { tab: '07', mod: 'vida', sub: 'eventos' };
  if (ref.sourceKind === 'mod') {
    if (ref.tab) return { tab: ref.tab };
    return { tab: '07', mod: 'vida', sub: ref.mod };
  }
  return null;
}
