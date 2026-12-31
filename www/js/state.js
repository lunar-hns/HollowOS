import { WEEK_DAYS, migrateWeekPlan } from './services/dietModel.js';
import { ensureRefBoardState } from './services/refBoard.js';
import { logError } from './services/logger.js';
import { todayISO, uid } from './utils.js';
import { createDefaultState } from './defaultState.js';
import { getDefaultPoolEntryForName } from './services/exercisePool.js';
import { putMedia, getMedia, listMediaKeys, deleteMedia } from './services/mediaStore.js';


/** Garante o plano da Dieta em formato válido; converte o weekPlan antigo quando não há plano. */
function normalizeDietPlan(plan, weekPlan) {
  if (!plan || typeof plan !== 'object') return migrateWeekPlan(weekPlan);
  const out = {};
  WEEK_DAYS.forEach((day) => {
    const d = plan[day] && typeof plan[day] === 'object' ? plan[day] : {};
    const slots = {};
    Object.entries(d.slots || {}).forEach(([key, v]) => {
      if (v?.free) slots[key] = { free: true };
      else if (v?.dishId) slots[key] = { dishId: String(v.dishId), portion: Number(v.portion) > 0 ? Number(v.portion) : 1 };
    });
    out[day] = { free: !!d.free, slots };
  });
  return out;
}

export { createDefaultState };

export const STORAGE_KEY = 'hollowos_v30_state';
const LEGACY_STORAGE_KEY = 'hollowos_v26_state';

/** % do dia: calculado em services/dayPlan.js, ligado por app.js (evita import circular). Fica no topo porque o carregamento já tira a foto do dia. */
let scoreProvider = null;

const saveListeners = [];
export function onStateSaved(cb) {
  if (typeof cb === 'function') saveListeners.push(cb);
}

/* -------------------- MIGRAÇÃO & NORMALIZAÇÃO ÚNICA -------------------- */
function migrateLegacyToV3(parsed, defaults) {
  const out = { ...parsed };

  if (!Array.isArray(out.courses) && Array.isArray(parsed.studies)) {
    out.courses = parsed.studies.map(st => ({
      id: st.id || uid('crs'),
      name: st.name || 'Trilha',
      category: 'Estudos',
      schedule: st.schedule || 'Diário',
      driveUrl: '',
      platformUrl: '',
      notes: '',
      subjects: (st.steps || []).length
        ? st.steps.map(s => ({
            id: s.id || uid('sub'),
            name: s.text || 'Matéria',
            completedLessons: s.done ? 1 : 0,
            totalLessons: 1,
            driveUrl: '',
            notes: ''
          }))
        : [{ id: uid('sub'), name: 'Aulas Gerais', completedLessons: Math.round((st.progress || 0) / 10), totalLessons: 10, driveUrl: '', notes: '' }]
    }));
  }

  if (Array.isArray(parsed.hobbies)) {
    out.hobbies = parsed.hobbies.map(hb => ({
      id: hb.id || uid('hb'),
      name: hb.name || 'Hobby',
      status: hb.status === 'Lite' ? 'Leve' : (hb.status || 'Ativo'),
      weeklyGoal: Number(hb.weeklyGoal) || 3,
      totalMinutes: Number(hb.totalMinutes) || 0,
      practiceDates: Array.isArray(hb.practiceDates)
        ? hb.practiceDates
        : (hb.doneToday ? [todayISO()] : []),
      currentFocus: hb.currentFocus || hb.note || '',
      driveUrl: hb.driveUrl || '',
      resourcesUrl: hb.resourcesUrl || '',
      note: hb.note || ''
    }));
  }

  if (!out.workout && Array.isArray(parsed.splits)) {
    out.workout = structuredClone(defaults.workout);
  }

  if (!Array.isArray(out.ideaBank) && Array.isArray(parsed.contentBoard)) {
    out.ideaBank = parsed.contentBoard.map(item => ({
      id: item.id || uid('ct'),
      title: item.title || 'Ideia',
      stage: item.stage === 'Publicado' ? 'Concluído' : (item.stage === 'Fazendo' ? 'Em andamento' : 'Ideia'),
      category: item.channel || 'Conteúdo',
      notes: '',
      url: ''
    }));
  }

  if (!out.vida && Array.isArray(parsed.dates)) {
    out.vida = structuredClone(defaults.vida);
    out.vida.events = parsed.dates.map(d => ({
      id: d.id || uid('ev'),
      title: d.title || 'Evento',
      occasion: 'Encontro',
      type: d.category || 'Passeio',
      date: '',
      time: '',
      status: d.status === 'Planejado' ? 'Planejando' : (d.status || 'Ideia'),
      placeName: '',
      address: '',
      mapsUrl: '',
      linkUrl: '',
      imageUrl: '',
      budget: Number(d.budget) || 0,
      notes: '',
      checklist: []
    }));
  }

  if (!out.news && Array.isArray(parsed.briefing)) {
    out.news = {
      ...defaults.news,
      items: parsed.briefing.map(b => ({
        id: b.id || uid('br'),
        category: 'Geral',
        title: b.title || 'Tópico',
        summary: b.summary || '',
        url: b.url || ''
      }))
    };
  }

  if (parsed.diet && Array.isArray(parsed.diet.combos)) {
    const needsUpgrade = parsed.diet.combos.some(c => !Array.isArray(c.ingredients));
    if (needsUpgrade) {
      out.diet = {
        ...defaults.diet,
        ...parsed.diet,
        combos: parsed.diet.combos.map(c => {
          if (Array.isArray(c.ingredients)) return c;
          const ingredients = [];
          if (c.protein && c.gProt) ingredients.push({ name: c.protein, qty: Number(c.gProt), unit: 'g', batch: true });
          if (c.carb && c.gCarb) ingredients.push({ name: c.carb, qty: Number(c.gCarb), unit: 'g', batch: true });
          if (c.gBean) ingredients.push({ name: 'Feijão cozido', qty: Number(c.gBean), unit: 'g', batch: true });
          if (c.gVeg) ingredients.push({ name: 'Legumes variados', qty: Number(c.gVeg), unit: 'g', batch: true });
          return {
            id: c.id || uid('cb'),
            name: c.name || 'Refeição',
            category: 'principal',
            kcal: 0,
            proteinG: 0,
            prepNote: '',
            ingredients
          };
        })
      };
    }
  }

  if (Array.isArray(parsed.diary)) {
    out.diary = parsed.diary.map(entry => ({
      tags: [],
      favorite: false,
      updatedAt: entry.date || todayISO(),
      ...entry
    }));
  }

  return out;
}

/**
 * Se o usuário ainda estava com os splits padrão v3.0 não modificados ("sp_ac_push", "sp_ca_push", "sp_pr_push"),
 * atualiza automaticamente para os novos treinos v3.5 (Laércio ABC 3x1 + Casa sem equipamento + Praça Calistenia).
 */
function upgradeDefaultWorkoutsV30ToV35(migrated, defaults) {
  if (!migrated.workout?.locations) return;
  const ac = migrated.workout.locations.academia;
  const ca = migrated.workout.locations.casa;
  const pr = migrated.workout.locations.praca;

  if (ac?.splits?.some(s => s.id === 'sp_ac_push') && !ac.splits.some(s => s.id === 'sp_ac_a')) {
    migrated.workout.locations.academia = structuredClone(defaults.workout.locations.academia);
    if (migrated.ui?.activeSplitIds) migrated.ui.activeSplitIds.academia = 'sp_ac_a';
  }
  if (ca?.splits?.some(s => s.id === 'sp_ca_push') && !ca.splits.some(s => s.id === 'sp_ca_a')) {
    migrated.workout.locations.casa = structuredClone(defaults.workout.locations.casa);
    if (migrated.ui?.activeSplitIds) migrated.ui.activeSplitIds.casa = 'sp_ca_a';
  }
  if (pr?.splits?.some(s => s.id === 'sp_pr_push') && !pr.splits.some(s => s.id === 'sp_pr_a')) {
    migrated.workout.locations.praca = structuredClone(defaults.workout.locations.praca);
    if (migrated.ui?.activeSplitIds) migrated.ui.activeSplitIds.praca = 'sp_pr_a';
  }
}

/** Dados dos módulos: tira itens nulos das listas (backup torto), sem mexer no resto. */
function cleanMods(node) {
  if (Array.isArray(node)) return node.filter((v) => v !== null && v !== undefined).map(cleanMods);
  if (!node || typeof node !== 'object') return node;
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, cleanMods(v)]));
}

const VALID_STEP_TURNS = new Set(['manha', 'dia', 'noite', 'ambos']);
const VALID_CARE_TURNS = new Set(['qualquer', 'manha', 'dia', 'noite', 'ambos']);

/** Migração segura de Autocuidado: preserva dados antigos e garante turno explícito. */
function normalizeAutocuidadoMod(mods) {
  if (!mods?.autocuidado || typeof mods.autocuidado !== 'object') return mods;
  const ac = mods.autocuidado;
  if (Array.isArray(ac.steps)) {
    ac.steps = ac.steps.map((s) => (s && typeof s === 'object'
      ? { ...s, turn: VALID_STEP_TURNS.has(s.turn) ? s.turn : 'manha' }
      : s));
  }
  if (Array.isArray(ac.cares)) {
    ac.cares = ac.cares.map((c) => (c && typeof c === 'object'
      ? { ...c, turn: VALID_CARE_TURNS.has(c.turn) ? c.turn : 'qualquer' }
      : c));
  }
  return mods;
}

export function normalizeState(parsed) {
  const defaults = createDefaultState();
  if (!parsed || typeof parsed !== 'object') return defaults;

  const isOldV2 = !parsed.version || String(parsed.version).startsWith('2.');
  const migrated = isOldV2 ? migrateLegacyToV3(parsed, defaults) : { ...parsed };
  if (migrated.version === '3.0') {
    upgradeDefaultWorkoutsV30ToV35(migrated, defaults);
  }

  const weekPlan = { ...defaults.diet.weekPlan };
  if (migrated.diet?.weekPlan) {
    Object.keys(weekPlan).forEach(day => {
      weekPlan[day] = {
        cafe: '',
        almoco: '',
        lanche: '',
        jantar: '',
        ...(migrated.diet.weekPlan[day] || {})
      };
    });
  }

  const legacyBreathNames = {
    'Box Breathing (4-4-4-4)': 'Calma',
    'Respiração 4-7-8': 'Sono',
    'Suspiro Fisiológico': 'Alívio Rápido',
    'Coerência Cardíaca (5-5)': 'Foco & Clareza'
  };
  const cleanMind = {
    meditationLinks: Array.isArray(migrated.workout?.mind?.meditationLinks)
      ? migrated.workout.mind.meditationLinks
      : defaults.workout.mind.meditationLinks,
    breathingPatterns: (Array.isArray(migrated.workout?.mind?.breathingPatterns)
      ? migrated.workout.mind.breathingPatterns
      : defaults.workout.mind.breathingPatterns
    ).map(p => (p && legacyBreathNames[p.name] ? { ...p, name: legacyBreathNames[p.name] } : p))
  };

  const customLocations = {};
  if (migrated.workout?.locations && typeof migrated.workout.locations === 'object') {
    Object.entries(migrated.workout.locations).forEach(([k, v]) => {
      if (!['academia', 'casa', 'praca', 'alongamento'].includes(k) && v && typeof v === 'object') {
        customLocations[k] = {
          label: v.label || k,
          subtitle: v.subtitle || '',
          rules: v.rules || '',
          coverTone: v.coverTone || 'emerald',
          icon: v.icon || 'dumbbell',
          splits: Array.isArray(v.splits) ? v.splits : []
        };
      }
    });
  }

  const migratedCasa = migrated.workout?.locations?.casa ? { ...migrated.workout.locations.casa } : {};
  if (migratedCasa.label === 'Casa (Sem Equipamentos)' || migratedCasa.label === 'Casa') {
    migratedCasa.label = 'Sem Equipamento';
  }
  const migratedPraca = migrated.workout?.locations?.praca ? { ...migrated.workout.locations.praca } : {};
  if (migratedPraca.label === 'Praça (Calistenia)' || migratedPraca.label === 'Praça') {
    migratedPraca.label = 'Calistênicos';
  }

  // Migra alongamentos antigos (stretching.routines) para o grupo normal locations.alongamento se ainda não existir
  let migratedAlongamento = migrated.workout?.locations?.alongamento || null;
  if (!migratedAlongamento && Array.isArray(migrated.workout?.stretching?.routines) && migrated.workout.stretching.routines.length) {
    migratedAlongamento = {
      ...defaults.workout.locations.alongamento,
      splits: migrated.workout.stretching.routines.map((rt, idx) => ({
        id: rt.id || `sp_al_${idx}`,
        name: rt.name || 'Alongamento',
        coverTone: idx % 2 === 0 ? 'amber' : 'emerald',
        exercises: (rt.items || []).map(it => ({
          id: it.id || `ex_al_${Math.random().toString(36).slice(2, 6)}`,
          name: it.name || 'Movimento',
          nameEn: it.nameEn || '',
          group: 'Alongamento',
          sets: 2,
          reps: it.durationSec ? `${it.durationSec}s` : '45s',
          restSec: 15,
          note: it.note || '',
          load: 'Peso corporal',
          demoKey: it.demoKey || 'stretch',
          fdbId: it.fdbId || '',
          mediaUrl: it.mediaUrl || '',
          history: []
        }))
      }))
    };
  }

  const workout = {
    poolMediaOverrides: migrated.workout?.poolMediaOverrides || {},
    poolCustomMeta: migrated.workout?.poolCustomMeta || {},
    gifCache: migrated.workout?.gifCache || {},
    mediaMigratedV3: !!migrated.workout?.mediaMigratedV3,
    log: migrated.workout?.log && typeof migrated.workout.log === 'object' && !Array.isArray(migrated.workout.log) ? migrated.workout.log : {},
    weekGoal: Math.max(0, Math.min(7, Number(migrated.workout?.weekGoal) || 0)),
    contentLinks: Array.isArray(migrated.workout?.contentLinks)
      ? migrated.workout.contentLinks
      : defaults.workout.contentLinks,
    weekSchedule: {
      ...defaults.workout.weekSchedule,
      ...(migrated.workout?.weekSchedule || {})
    },
    sessionTemplate: Array.isArray(migrated.workout?.sessionTemplate) && migrated.workout.sessionTemplate.length
      ? migrated.workout.sessionTemplate
      : defaults.workout.sessionTemplate,
    mind: cleanMind,
    stretching: {
      ...defaults.workout.stretching,
      ...(migrated.workout?.stretching || {})
    },
    locations: {
      academia: {
        ...defaults.workout.locations.academia,
        ...(migrated.workout?.locations?.academia || {})
      },
      casa: {
        ...defaults.workout.locations.casa,
        ...migratedCasa
      },
      praca: {
        ...defaults.workout.locations.praca,
        ...migratedPraca
      },
      alongamento: {
        ...defaults.workout.locations.alongamento,
        ...(migratedAlongamento || {})
      },
      ...customLocations
    }
  };

  // Garante fdbId auditado + nome em inglês (nameEn) sem apagar GIFs fluidos do ExerciseDB
  const FDB_FIX_MAP = {
    World_s_Greatest_Stretch: 'Worlds_Greatest_Stretch',
    Split_Squats: 'One_Leg_Barbell_Squat',
    All_Fours_Quad_Stretch: 'Quad_Stretch',
    Dynamic_Chest_Stretch: 'Chest_And_Front_Of_Shoulder_Stretch'
  };
  Object.values(workout.locations).forEach(loc => {
    (loc?.splits || []).forEach(sp => {
      (sp?.exercises || []).forEach(ex => {
        if (ex.fdbId && FDB_FIX_MAP[ex.fdbId]) ex.fdbId = FDB_FIX_MAP[ex.fdbId];
        const pool = getDefaultPoolEntryForName(ex.name, ex.fdbId);
        if (pool) {
          if (!ex.nameEn) ex.nameEn = pool.nameEn;
          if (!ex.fdbId) ex.fdbId = pool.fdbId;
        }
      });
    });
  });
  (workout.stretching?.routines || []).forEach(rt => {
    (rt?.items || []).forEach(item => {
      if (item.fdbId && FDB_FIX_MAP[item.fdbId]) item.fdbId = FDB_FIX_MAP[item.fdbId];
      const pool = getDefaultPoolEntryForName(item.name, item.fdbId);
      if (pool) {
        if (!item.nameEn) item.nameEn = pool.nameEn;
        if (!item.fdbId) item.fdbId = pool.fdbId;
      }
    });
  });
  workout.mediaMigratedV3 = true;

  return {
    ...defaults,
    ...migrated,
    activeTab: migrated.activeTab === '10'
      ? (migrated.ui?.corpoCuidadosSub === 'mente' ? '08' : (migrated.ui?.corpoCuidadosSub === 'autocuidado' || migrated.ui?.corpoCuidadosSub === 'saude' ? '07' : '09'))
      : (migrated.activeTab || defaults.activeTab),
    version: '6.0',
    // Estados antigos não tinham dataUpdatedAt: usa updatedAt para não parecer "aparelho vazio" no sync.
    dataUpdatedAt: String(migrated.dataUpdatedAt || migrated.updatedAt || ''),
    syncMeta: { ...defaults.syncMeta, ...(migrated.syncMeta || {}) },
    weeklyReviews: Array.isArray(migrated.weeklyReviews) ? migrated.weeklyReviews : [],
    routineRouting: {
      rules: Array.isArray(migrated.routineRouting?.rules) ? migrated.routineRouting.rules : [],
      todayOverrides: {
        date: migrated.routineRouting?.todayOverrides?.date || '',
        map: migrated.routineRouting?.todayOverrides?.map || {}
      }
    },
    studyWeekSchedule: {
      ...defaults.studyWeekSchedule,
      ...(migrated.studyWeekSchedule || {})
    },
    profile: {
      ...defaults.profile,
      ...(migrated.profile || {})
    },
    audio: {
      ...defaults.audio,
      ...(migrated.audio || {}),
      sfxProfile: ['soft', 'subtle', 'original'].includes(migrated.audio?.sfxProfile) ? migrated.audio.sfxProfile : 'soft',
      customSoundThemes: Array.isArray(migrated.audio?.customSoundThemes) ? migrated.audio.customSoundThemes : [],
      customPlaylists: Array.isArray(migrated.audio?.customPlaylists) ? migrated.audio.customPlaylists : []
    },
    notifications: {
      ...defaults.notifications,
      ...(migrated.notifications || {})
    },
    subTabs: {
      ...defaults.subTabs,
      ...(migrated.subTabs || {}),
      routine: migrated.subTabs?.routine === 'stats' ? 'hoje' : (migrated.subTabs?.routine || 'hoje'),
      vida: migrated.subTabs?.vida || 'hoje'
    },
    ui: {
      ...defaults.ui,
      ...(migrated.ui || {}),
      navOrder: Array.isArray(migrated.ui?.navOrder) && migrated.ui.navOrder.length
        ? migrated.ui.navOrder
        : defaults.ui.navOrder,
      navGroupOrder: (() => {
        const raw = Array.isArray(migrated.ui?.navGroupOrder) && migrated.ui.navGroupOrder.length
          ? migrated.ui.navGroupOrder
          : defaults.ui.navGroupOrder;
        const key = raw.join(',');
        if (key === 'hoje,corpo,foco' || key === 'hoje,corpo,treino,dieta,mente,foco') {
          return defaults.ui.navGroupOrder;
        }
        return raw;
      })(),
      appIcon: typeof migrated.ui?.appIcon === 'string' && migrated.ui.appIcon ? migrated.ui.appIcon : 'default',
      groupLastTab: {
        ...defaults.ui.groupLastTab,
        ...(migrated.ui?.groupLastTab || {})
      },
      quickActions: Array.isArray(migrated.ui?.quickActions) ? migrated.ui.quickActions : undefined,
      hiddenMods: Array.isArray(migrated.ui?.hiddenMods) ? migrated.ui.hiddenMods : [],
      routineEditMode: false,
      themeId: migrated.ui?.themeId === 'topo-aqua' ? 'hollowns-aqua' : (migrated.ui?.themeId || 'hollowns-aqua'),
      geometry: ['sharp', 'balanced', 'rounded'].includes(migrated.ui?.geometry)
        ? migrated.ui.geometry
        : defaults.ui.geometry,
      surface: ['solid', 'glass'].includes(migrated.ui?.surface)
        ? migrated.ui.surface
        : defaults.ui.surface,
      glass: {
        ...defaults.ui.glass,
        ...(migrated.ui?.glass || {})
      },
      wallpaper: {
        ...defaults.ui.wallpaper,
        ...(migrated.ui?.wallpaper || {})
      },
      sessionBg: {
        ...defaults.ui.sessionBg,
        ...(migrated.ui?.sessionBg || {})
      },
      permissions: {
        ...defaults.ui.permissions,
        ...(migrated.ui?.permissions || {})
      },
      customThemes: Array.isArray(migrated.ui?.customThemes) ? migrated.ui.customThemes : [],
      activeSplitIds: {
        ...defaults.ui.activeSplitIds,
        ...(migrated.ui?.activeSplitIds || {})
      },
      expandedTasks: migrated.ui?.expandedTasks || {},
      iconColors: (migrated.ui?.iconColors && typeof migrated.ui.iconColors === 'object' && !Array.isArray(migrated.ui.iconColors))
        ? migrated.ui.iconColors
        : {},
      tones: migrated.ui?.tones || 'harmonioso'
    },
    tracker: (() => {
      const rawGoal = Number(migrated.tracker?.waterGoalMl);
      const waterGoalMl = Number.isFinite(rawGoal) && rawGoal >= 500
        ? Math.min(8000, Math.round(rawGoal / 50) * 50)
        : 3000;
      const hasMl = migrated.tracker && migrated.tracker.waterMl !== undefined && migrated.tracker.waterMl !== null && migrated.tracker.waterMl !== '';
      const rawMl = hasMl ? Number(migrated.tracker.waterMl) : (Number(migrated.tracker?.waterBlocks) || 0) * 500;
      const waterMl = Math.max(0, Math.min(12000, Math.round((Number.isFinite(rawMl) ? rawMl : 0) / 50) * 50));
      return {
        ...defaults.tracker,
        ...(migrated.tracker || {}),
        waterMl,
        waterGoalMl,
        waterBlocks: Math.floor(waterMl / 500),
        sleepHours: Math.max(0, Math.min(24, Number(migrated.tracker?.sleepHours) || 0)),
        sleepGoal: Math.max(4, Math.min(12, Number(migrated.tracker?.sleepGoal) || 8)),
        history: migrated.tracker?.history || {}
      };
    })(),
    news: {
      ...defaults.news,
      ...(migrated.news || {}),
      todayBrief: migrated.news?.todayBrief || (migrated.news?.lastSummary || migrated.news?.feedItems?.length
        ? {
            date: migrated.news.lastSummaryDate || todayISO(),
            fetchAt: migrated.news.lastFetchAt || '',
            summary: migrated.news.lastSummary || '',
            feedItems: migrated.news.feedItems || []
          }
        : null),
      yesterdayBrief: migrated.news?.yesterdayBrief || null,
      todayEventsCache: {
        ...defaults.news.todayEventsCache,
        ...(migrated.news?.todayEventsCache || {})
      }
    },
    inspiration: {
      collections: Array.isArray(migrated.inspiration?.collections) && migrated.inspiration.collections.length
        ? migrated.inspiration.collections
        : defaults.inspiration.collections,
      saved: Array.isArray(migrated.inspiration?.saved) ? migrated.inspiration.saved : [],
      cache: migrated.inspiration?.cache && typeof migrated.inspiration.cache === 'object'
        ? migrated.inspiration.cache
        : { fetchedAtMs: 0, items: [] }
    },
    refBoard: ensureRefBoardState(migrated.refBoard),
    diet: {
      ...defaults.diet,
      ...(migrated.diet || {}),
      targets: { ...defaults.diet.targets, ...(migrated.diet?.targets || {}) },
      contentLinks: Array.isArray(migrated.diet?.contentLinks) ? migrated.diet.contentLinks : [],
      bioimpedance: Array.isArray(migrated.diet?.bioimpedance) ? migrated.diet.bioimpedance : [],
      weekPlan,
      // Plano novo (porções, refeições livres); quem vem do weekPlan antigo é convertido.
      plan: normalizeDietPlan(migrated.diet?.plan, weekPlan),
      portionScale: Number(migrated.diet?.portionScale) > 0 ? Number(migrated.diet.portionScale) : 1,
      household: Math.max(1, Math.min(12, Number(migrated.diet?.household) || 1)),
      meals: Array.isArray(migrated.diet?.meals) && migrated.diet.meals.length
        ? migrated.diet.meals.map((m, i) => ({
            slotKey: m.slotKey || ['cafe', 'almoco', 'lanche', 'jantar'][i] || '',
            customDesc: m.customDesc ?? m.desc ?? '',
            ...m
          }))
        : defaults.diet.meals
    },
    courses: Array.isArray(migrated.courses) ? migrated.courses : defaults.courses,
    extraStudies: Array.isArray(migrated.extraStudies) ? migrated.extraStudies : defaults.extraStudies,
    hobbies: Array.isArray(migrated.hobbies) ? migrated.hobbies : defaults.hobbies,
    workout,
    diaryBooks: (Array.isArray(migrated.diaryBooks) && migrated.diaryBooks.length
      ? migrated.diaryBooks
      : defaults.diaryBooks
    ).map((b, i) => ({
      color: ['#40eac4', '#ff5cb8', '#f8cd00', '#2b95e8', '#58d68d', '#a78bfa'][i % 6],
      ...b
    })),
    diary: Array.isArray(migrated.diary) ? migrated.diary : defaults.diary,
    projects: Array.isArray(migrated.projects) ? migrated.projects : defaults.projects,
    inbox: Array.isArray(migrated.inbox) ? migrated.inbox : defaults.inbox,
    standaloneTasks: Array.isArray(migrated.standaloneTasks) ? migrated.standaloneTasks : [],
    ideaBank: Array.isArray(migrated.ideaBank) ? migrated.ideaBank : defaults.ideaBank,
    mods: migrated.mods && typeof migrated.mods === 'object' && !Array.isArray(migrated.mods)
      ? normalizeAutocuidadoMod(cleanMods(migrated.mods))
      : {},
    driveClientId: migrated.driveClientId || '',
    ai: {
      ...defaults.ai,
      ...(migrated.ai || {}),
      voiceRate: Math.max(0.75, Math.min(1.5, Number(migrated.ai?.voiceRate) || 1.0))
    },
    aiSecrets: (() => {
      const s = { ...defaults.aiSecrets, ...(migrated.aiSecrets || {}) };
      if (!s.geminiKey && migrated.geminiApiKey) s.geminiKey = String(migrated.geminiApiKey).trim();
      return s;
    })(),
    trackerSecrets: {
      ...defaults.trackerSecrets,
      ...(migrated.trackerSecrets || {})
    },
    vida: {
      ...defaults.vida,
      ...(migrated.vida || {}),
      selfKnowledge: Array.isArray(migrated.vida?.selfKnowledge) && migrated.vida.selfKnowledge.length
        ? migrated.vida.selfKnowledge
        : defaults.vida.selfKnowledge,
      selfReflectionLog: Array.isArray(migrated.vida?.selfReflectionLog) ? migrated.vida.selfReflectionLog : [],
      trackerConfig: {
        ...defaults.vida.trackerConfig,
        ...(migrated.vida?.trackerConfig || {}),
        lastSyncBySource: { ...(migrated.vida?.trackerConfig?.lastSyncBySource || {}) }
      }
    },
    subs: Array.isArray(migrated.subs) ? migrated.subs : defaults.subs,
    impulseHistory: Array.isArray(migrated.impulseHistory) ? migrated.impulseHistory : defaults.impulseHistory
  };
}

/* -------------------- DADOS x ESTADO DO APARELHO -------------------- */
/**
 * Chaves de topo que pertencem a ESTE aparelho: não vão para o Drive,
 * não contam como "dado alterado" e são preservadas ao baixar da nuvem.
 */
const LOCAL_ONLY_TOP_KEYS = ['activeTab', 'subTabs', 'updatedAt', 'dataUpdatedAt', 'driveLastSync', 'driveLastSyncAt', 'driveAccount', 'syncMeta', 'driveAutoSync'];
/** Segredos: nunca saem do aparelho (nem no Drive, nem em backups exportados). */
const SECRET_TOP_KEYS = ['geminiApiKey', 'driveClientId', 'aiSecrets', 'trackerSecrets'];
/** Conta Google ligada a este aparelho: não sai em backups e sobrevive a importar/resetar. */
const DEVICE_LINK_KEYS = ['driveAccount', 'driveAutoSync', 'driveLastSync', 'driveLastSyncAt'];
/** Preferências de `ui` que são do usuário (sincronizam). O resto de `ui` é estado de navegação local. */
const SYNCED_UI_KEYS = [
  'navMode', 'navOrder', 'navGroupOrder', 'themeId', 'themeMode', 'themeDarkId', 'themeLightId',
  'geometry', 'surface', 'glass', 'wallpaper', 'sessionBg', 'animations', 'customThemes',
  'activeSplitIds', 'onboardingSeen', 'autoTimer', 'showCompletedTasksToday',
  'quickActions', 'hiddenMods', 'tones', 'hideCheckins', 'appIcon', 'iconColors'
];

function pickKeys(obj, keys) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  keys.forEach(k => { if (k in obj) out[k] = obj[k]; });
  return out;
}

function omitKeys(obj, keys) {
  const out = { ...(obj || {}) };
  keys.forEach(k => { delete out[k]; });
  return out;
}

/** Conteúdo que é "dado do usuário" (sem estado de navegação nem segredos). */
function userDataView(src) {
  const out = omitKeys(src, [...LOCAL_ONLY_TOP_KEYS, ...SECRET_TOP_KEYS]);
  out.ui = pickKeys(src?.ui, SYNCED_UI_KEYS);
  return out;
}

/** O que o app baixa sozinho ao abrir: se contasse como edição, dois aparelhos abertos no mesmo dia dariam conflito. */
const NEWS_CACHE_KEYS = ['todayEventsCache', 'todayBrief', 'yesterdayBrief', 'lastFetchAt', 'lastSummary', 'lastSummaryDate', 'feedItems', 'lastAutoBriefDate', 'briefView'];

function computeFingerprint(src) {
  try {
    const view = userDataView(src);
    view.news = omitKeys(view.news, NEWS_CACHE_KEYS);
    if (view.inspiration) view.inspiration = omitKeys(view.inspiration, ['cache']);
    // dayScore é calculado a partir do resto: sozinho não conta como edição.
    return JSON.stringify(view, (k, v) => (k === 'dayScore' ? undefined : v));
  } catch (err) {
    return '';
  }
}

/** Payload enviado ao Google Drive. */
export function buildSyncPayload(src = state) {
  return {
    ...userDataView(src),
    dataUpdatedAt: src.dataUpdatedAt || '',
    updatedAt: src.updatedAt || new Date().toISOString()
  };
}

/** Backup completo para exportar em arquivo (inclui preferências locais, mas nunca segredos). */
export function buildExportPayload(src = state) {
  return omitKeys(src, [...SECRET_TOP_KEYS, ...DEVICE_LINK_KEYS, 'syncMeta']);
}

/** Se o aparelho tem alterações de dados desde a última sincronização com o Drive. */
export function hasLocalChangesSinceSync() {
  return !!state.dataUpdatedAt && state.dataUpdatedAt !== (state.syncMeta?.baseDataTs || '');
}

/* -------------------- IMAGENS GRANDES FORA DO LOCALSTORAGE -------------------- */
const MEDIA_REF_PREFIX = 'hmedia:';
const MEDIA_MIN_LEN = 4096;
/** Chaves já confirmadas no IndexedDB (só essas viram referência no localStorage). */
const persistedMedia = new Set();
/** Gravações em andamento: a imagem continua inline até o IndexedDB confirmar. */
const pendingMedia = new Set();
const mediaKeyCache = new Map();
let mediaHydrated = false;
let mediaHydratePromise = null;
/**
 * Referências ainda não restauradas: o campo fica '' na memória (nada tenta carregar
 * "hmedia:..." como URL) e volta a ser gravado como referência enquanto continuar vazio.
 * holder (objeto/array) -> Map(prop -> chave)
 */
let unresolvedRefs = new WeakMap();
let unresolvedList = [];

function isInlineImage(v) {
  return typeof v === 'string' && v.length >= MEDIA_MIN_LEN && v.startsWith('data:image/');
}

/** Chave estável por conteúdo (FNV-1a 2x32 bits + tamanho). */
function mediaKeyFor(str) {
  const cached = mediaKeyCache.get(str);
  if (cached) return cached;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  const key = `m_${str.length.toString(36)}_${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
  mediaKeyCache.set(str, key);
  return key;
}

function queueMediaWrite(key, dataUrl) {
  pendingMedia.add(key);
  putMedia(key, dataUrl)
    .then(() => {
      persistedMedia.add(key);
      // Regrava já com a referência no lugar da imagem (libera espaço no localStorage).
      writeStorage(false);
    })
    .catch(err => { console.warn('HollowOS: imagem mantida no localStorage (IndexedDB falhou)', err); })
    .finally(() => { pendingMedia.delete(key); });
}

/** Se o campo ainda aguarda a imagem do IndexedDB, devolve a referência original. */
function pendingRefFor(holder, k, v) {
  const refs = holder && typeof holder === 'object' ? unresolvedRefs.get(holder) : null;
  if (!refs || !refs.has(k)) return null;
  if (v === '' || v == null) return MEDIA_REF_PREFIX + refs.get(k);
  refs.delete(k); // usuário trocou a imagem: vale o valor novo
  return null;
}

/** Desliga as referências do estado em memória (ver unresolvedRefs). */
function detachMediaRefs(target) {
  unresolvedRefs = new WeakMap();
  unresolvedList = collectMediaRefs(target, []);
  unresolvedList.forEach(({ parent, prop, key }) => {
    parent[prop] = '';
    if (!unresolvedRefs.has(parent)) unresolvedRefs.set(parent, new Map());
    unresolvedRefs.get(parent).set(String(prop), key);
  });
}

/** JSON para o localStorage, com imagens grandes trocadas por referências já confirmadas. */
function serializeForStorage(src) {
  return JSON.stringify(src, function (k, v) {
    const ref = pendingRefFor(this, k, v);
    if (ref) return ref;
    if (!isInlineImage(v)) return v;
    const key = mediaKeyFor(v);
    if (persistedMedia.has(key)) return MEDIA_REF_PREFIX + key;
    if (!pendingMedia.has(key)) queueMediaWrite(key, v);
    return v;
  });
}

function collectMediaRefs(node, out, parent = null, prop = null) {
  if (typeof node === 'string') {
    if (node.startsWith(MEDIA_REF_PREFIX) && parent) out.push({ parent, prop, key: node.slice(MEDIA_REF_PREFIX.length) });
    return out;
  }
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) node.forEach((v, i) => collectMediaRefs(v, out, node, i));
  else Object.keys(node).forEach(k => collectMediaRefs(node[k], out, node, k));
  return out;
}

/**
 * Devolve as imagens do IndexedDB para o estado em memória. Chamado uma vez na abertura
 * (e depois de trocar o estado inteiro). Retorna true se alguma imagem foi restaurada.
 */
export function hydrateStateMedia() {
  const target = state;
  const pending = unresolvedList;
  const run = (async () => {
    if (!pending.length) return false;
    const fpBefore = computeFingerprint(target);
    let restored = 0;
    await Promise.all(pending.map(async (ref) => {
      try {
        const dataUrl = await getMedia(ref.key);
        const refs = unresolvedRefs.get(ref.parent);
        const stillWaiting = refs?.get(String(ref.prop)) === ref.key && !ref.parent[ref.prop];
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          persistedMedia.add(ref.key);
          mediaKeyCache.set(dataUrl, ref.key);
          if (stillWaiting) {
            ref.parent[ref.prop] = dataUrl;
            refs.delete(String(ref.prop));
            restored++;
          }
        } else {
          // Continua como referência (nunca é apagada); a imagem fica em branco.
          console.warn('HollowOS: imagem não encontrada no IndexedDB', ref.key);
        }
      } catch (err) {
        console.warn('HollowOS: falha ao ler imagem do IndexedDB', ref.key, err);
      }
    }));
    // Restaurar imagens não é edição do usuário.
    if (target === state && lastFingerprint === fpBefore) lastFingerprint = computeFingerprint(state);
    return restored > 0;
  })();
  mediaHydratePromise = run.finally(() => { if (target === state) mediaHydrated = true; });
  return mediaHydratePromise;
}

/** Aguarda as imagens estarem de volta na memória (antes de enviar ao Drive ou exportar). */
export function whenMediaReady() {
  if (mediaHydrated) return Promise.resolve();
  return (mediaHydratePromise || hydrateStateMedia()).then(() => {}, () => {});
}

/**
 * Remove do IndexedDB imagens que não são mais usadas (troca de wallpaper, capa apagada...).
 * `extraRaw`: textos (ex.: cópias de segurança) cujas referências também devem ser mantidas.
 */
export async function pruneUnusedMedia(extraRaw = []) {
  if (!mediaHydrated) return 0;
  let keys;
  try { keys = await listMediaKeys(); } catch (err) { return 0; }
  let stored = '';
  try { stored = localStorage.getItem(STORAGE_KEY) || ''; } catch (err) { logError('state.js:705', err); }
  const inUse = new Set();
  keys.forEach(k => {
    const ref = MEDIA_REF_PREFIX + k;
    if (k === RESERVE_KEY || stored.includes(ref) || pendingMedia.has(k) || extraRaw.some(r => String(r).includes(ref))) inUse.add(k);
  });
  // Imagens ainda presentes no estado vivo (por conteúdo).
  collectInlineKeys(state).forEach(k => inUse.add(k));
  let removed = 0;
  for (const k of keys) {
    if (inUse.has(k)) continue;
    try { await deleteMedia(k); persistedMedia.delete(k); removed++; } catch (err) { logError('state.js:716', err); }
  }
  return removed;
}

function collectInlineKeys(node, out = new Set()) {
  if (isInlineImage(node)) out.add(mediaKeyFor(node));
  else if (node && typeof node === 'object') Object.values(node).forEach(v => collectInlineKeys(v, out));
  return out;
}

/* -------------------- ESTADO ÚNICO EM MEMÓRIA -------------------- */
let startupIssue = null;
/** Enquanto true, nada é gravado no localStorage (protege dados corrompidos de serem sobrescritos). */
let storageWriteBlocked = false;

/** Data da última gravação que o localStorage aceitou (comparada com a da reserva). */
let storedUpdatedAt = '';

export let state = loadState();
detachMediaRefs(state);
// O resumo diário (tracker.history) é derivado: aplica antes da referência para não contar como edição.
snapshotToday();
let lastFingerprint = computeFingerprint(state);

export function loadState() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch (err) {
    startupIssue = { type: 'storage-unavailable', error: String(err?.message || err) };
    storageWriteBlocked = true;
    return normalizeState(null);
  }
  if (!raw) return normalizeState(null);
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('Formato inesperado');
    storedUpdatedAt = String(parsed.updatedAt || '');
    return normalizeState(parsed);
  } catch (err) {
    // NUNCA sobrescreve silenciosamente: bloqueia gravação até a cópia ser guardada.
    console.error('HollowOS: estado salvo está corrompido', err);
    startupIssue = { type: 'corrupt', raw, error: String(err?.message || err) };
    storageWriteBlocked = true;
    return normalizeState(null);
  }
}

/** Problema detectado ao carregar (ou null). Consumido pelo app.js na inicialização. */
export function getStartupIssue() {
  return startupIssue;
}

/** Libera gravação depois que o problema de inicialização foi tratado. */
export function resolveStartupIssue() {
  startupIssue = null;
  storageWriteBlocked = false;
}

export function replaceState(parsed) {
  state = normalizeState(parsed);
  snapshotToday();
  lastFingerprint = computeFingerprint(state);
  // Cópias locais podem trazer referências hmedia: — devolve as imagens.
  detachMediaRefs(state);
  if (unresolvedList.length) {
    mediaHydrated = false;
    hydrateStateMedia();
  }
}

/**
 * Aplica dados vindos do Drive mantendo o que é deste aparelho
 * (aba aberta, navegação, segredos, metadados de sync).
 */
export function applyRemoteData(remote) {
  const local = state;
  const merged = {
    ...omitKeys(remote, [...LOCAL_ONLY_TOP_KEYS, ...SECRET_TOP_KEYS]),
    ...pickKeys(local, [...LOCAL_ONLY_TOP_KEYS, ...SECRET_TOP_KEYS]),
    dataUpdatedAt: remote.dataUpdatedAt || remote.updatedAt || '',
    ui: {
      ...omitKeys(local.ui, SYNCED_UI_KEYS),
      ...pickKeys(remote.ui, SYNCED_UI_KEYS)
    }
  };
  // Backups antigos guardavam a chave junto: usa só se este aparelho não tiver nenhuma.
  SECRET_TOP_KEYS.forEach(k => {
    if (!String(merged[k] || '').trim() && String(remote[k] || '').trim()) merged[k] = remote[k];
  });
  replaceState(merged);
}

/** Substitui o estado por um backup completo (importação/restauração), preservando os segredos locais. */
export function applyBackupData(parsed) {
  const secrets = pickKeys(state, SECRET_TOP_KEYS);
  // Mantém a referência de sync deste aparelho: o próximo sync envia o conteúdo importado.
  const next = { ...parsed, syncMeta: state.syncMeta, ...pickKeys(state, DEVICE_LINK_KEYS) };
  SECRET_TOP_KEYS.forEach(k => {
    if (!String(next[k] || '').trim()) next[k] = secrets[k] || '';
  });
  replaceState(next);
  // Conteúdo novo: marca como alteração local para o próximo sync não descartá-lo.
  state.dataUpdatedAt = new Date().toISOString();
  lastFingerprint = computeFingerprint(state);
}

export function resetState() {
  // Sem a referência da última sincronização: o próximo sync pergunta, em vez de limpar a nuvem sozinho.
  const keep = pickKeys(state, [...SECRET_TOP_KEYS, ...DEVICE_LINK_KEYS]);
  state = normalizeState(null);
  Object.assign(state, keep);
  state.dataUpdatedAt = new Date().toISOString();
  lastFingerprint = computeFingerprint(state);
}

/** Estado atual em texto, para guardar como cópia de segurança. */
export function serializeState() {
  // Mantém referências de imagens ainda não restauradas (não grava '' no lugar delas).
  return JSON.stringify(state, function (k, v) {
    return pendingRefFor(this, k, v) ?? v;
  });
}

export function setScoreProvider(fn) { scoreProvider = fn; }

/* -------------------- SNAPSHOT & PERSISTÊNCIA -------------------- */
export function snapshotToday() {
  const today = todayISO();
  const totalMeds = state.healthGroups.reduce((sum, group) => sum + group.items.length, 0);
  const doneMeds = state.healthGroups.reduce((sum, group) => sum + group.items.filter(item => item.taken).length, 0);
  const doneRoutines = state.routines.filter(routine => routine.completedDate === today).length;
  const doneMeals = state.diet.meals.filter(meal => meal.done).length;
  const prevTodayStudy = !!state.tracker.history[today]?.study;
  const doneStudy =
    prevTodayStudy ||
    // Antes da virada ser aplicada, esses checks ainda são de ontem.
    (state.lastDate === today && state.extraStudies.some(extra => extra.done)) ||
    state.hobbies.some(hb => (hb.practiceDates || []).includes(today));

  const curWaterMl = state.tracker.waterMl != null
    ? Math.max(0, Number(state.tracker.waterMl) || 0)
    : (Number(state.tracker.waterBlocks) || 0) * 500;
  state.tracker.waterBlocks = Math.floor(curWaterMl / 500);
  state.tracker.history[today] = {
    water: Number((curWaterMl / 500).toFixed(2)),
    waterMl: curWaterMl,
    sleep: Math.max(0, Number(state.tracker.sleepHours) || 0),
    routines: doneRoutines,
    meds: doneMeds,
    medsTotal: totalMeds,
    meals: doneMeals,
    workout: state.tracker.workoutDoneDate === today,
    study: doneStudy
  };
  if (scoreProvider) state.tracker.history[today].dayScore = scoreProvider(today);
}

/*
 * Memória cheia: o localStorage (~5 MB) recusa a gravação, mas o IndexedDB costuma ter espaço.
 * O estado vai inteiro para lá e a próxima abertura usa a versão mais nova das duas.
 */
const RESERVE_KEY = 'estado_reserva';
let storageFailing = false;
let reserveChain = Promise.resolve();
let troubleListener = null;
/** Avisa `cb({ reserved })` quando o armazenamento falha: true = guardado na reserva; false = nada está sendo salvo. */
export function onStorageTrouble(cb) { troubleListener = cb; }

function saveReserve() {
  const json = serializeForStorage(state);
  reserveChain = reserveChain.then(() => putMedia(RESERVE_KEY, json)).then(
    () => troubleListener?.({ reserved: true }),
    (err) => { logError('state.js:reserva', err); troubleListener?.({ reserved: false }); }
  );
}

/** Na abertura: se a reserva é mais nova que o localStorage, ela vale. Retorna true se foi usada. */
export async function restoreReserve() {
  let raw;
  try { raw = await getMedia(RESERVE_KEY); } catch (err) { return false; }
  if (!raw || startupIssue) return false;
  try {
    const parsed = JSON.parse(raw);
    if (String(parsed?.updatedAt || '') > storedUpdatedAt) {
      storageFailing = true; // a próxima gravação que couber no localStorage apaga a reserva
      replaceState(parsed);
      return true;
    }
    await deleteMedia(RESERVE_KEY);
  } catch (err) { logError('state.js:reserva', err); }
  return false;
}

let saveTimer = null;
let pendingNotify = false;
let pendingKeepDataTs = false;

function flushStorageNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const shouldNotify = pendingNotify;
  const keepDataTs = pendingKeepDataTs;
  pendingNotify = false;
  pendingKeepDataTs = false;
  if (storageWriteBlocked) return;
  let notifyNow = false;
  try {
    const nowIso = new Date().toISOString();
    const fingerprint = computeFingerprint(state);
    const dataChanged = fingerprint !== lastFingerprint;
    lastFingerprint = fingerprint;
    // Só alterações reais de dados mudam dataUpdatedAt (trocar de aba ou a virada do dia não contam).
    if (dataChanged && !keepDataTs) state.dataUpdatedAt = nowIso;
    state.updatedAt = nowIso;
    notifyNow = shouldNotify && dataChanged && !keepDataTs;
    localStorage.setItem(STORAGE_KEY, serializeForStorage(state));
    if (storageFailing) {
      storageFailing = false;
      reserveChain = reserveChain.then(() => deleteMedia(RESERVE_KEY)).catch((err) => logError('state.js:reserva', err));
    }
  } catch (err) {
    logError('state.js:gravar', err);
    storageFailing = true;
    saveReserve();
  }
  // Mesmo sem espaço aqui, a sincronização e os lembretes seguem com o que mudou.
  if (notifyNow) saveListeners.forEach(cb => {
    try { cb(); } catch (err) { logError('state.js:881', err); }
  });
}

function writeStorage(notify = true, immediate = false, keepDataTs = false) {
  // Uma edição ainda na fila é gravada antes, como edição: senão a sincronização não a enviaria.
  if (keepDataTs && saveTimer && !pendingKeepDataTs) flushStorageNow();
  if (notify) pendingNotify = true;
  if (keepDataTs) pendingKeepDataTs = true;
  if (immediate) {
    flushStorageNow();
    return;
  }
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushStorageNow, 220);
}

if (typeof window !== 'undefined') {
  const flushIfPending = () => {
    if (saveTimer) flushStorageNow();
  };
  window.addEventListener('pagehide', flushIfPending, { passive: true });
  window.addEventListener('beforeunload', flushIfPending);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushIfPending();
  }, { passive: true });
}

export function saveState(options = {}) {
  snapshotToday();
  writeStorage(options.notify !== false, !!options.immediate, !!options.keepDataTs);
}

export function persistRawState(options = {}) {
  writeStorage(options.notify !== false, !!options.immediate, !!options.keepDataTs);
}

/* -------------------- VIRADA DE DIA (ROLLOVER) -------------------- */
/**
 * Zera os checks diários quando o dia muda. Seguro para chamar a qualquer momento
 * (relógio, volta ao app). Retorna true se houve virada.
 */
export function checkRollover() {
  const today = todayISO();
  if (state.lastDate === today) return false;

  // Grava antes qualquer alteração pendente do dia anterior (com o snapshot daquele dia).
  if (saveTimer) flushStorageNow();

  const prevDate = state.lastDate;
  state.lastDate = today;
  state.tracker.waterMl = 0;
  state.tracker.waterBlocks = 0;
  state.tracker.sleepHours = 0;
  state.ui.lowBattery = false; // o Lite vale só no dia
  state.ui.routineScreenOpen = false;
  state.ui.routineEditMode = false;

  state.routines.forEach(routine => {
    routine.completedDate = null;
    routine.tasks.forEach(task => {
      task.done = false;
      task._waterCredited = false;
      (task.preTasks || []).forEach(pre => { pre.done = false; });
      (task.subTasks || []).forEach(sub => { sub.done = false; });
    });
  });

  state.healthGroups.forEach(group => {
    group.items.forEach(item => {
      // Estoque: o que foi tomado ontem por qualquer caminho (rotina, sessão) entra no registro uma vez.
      if (item.taken && Array.isArray(item.stock?.log) && !item.stock.log.includes(prevDate)) item.stock.log.push(prevDate);
      item.taken = false;
      item.takenAt = null;
    });
  });

  state.diet.meals.forEach(meal => {
    meal.done = false;
    meal.doneAt = null;
    meal.todayFoods = [];
    meal.todayFoodsDate = '';
  });

  state.extraStudies.forEach(extra => { extra.done = false; });

  if (Array.isArray(state.standaloneTasks)) {
    state.standaloneTasks = state.standaloneTasks.filter(t => {
      if (t.recurrence === 'today' && t.onlyDate && t.onlyDate < today && t.done) return false;
      return true;
    });
    state.standaloneTasks.forEach(t => {
      if (t.recurrence === 'daily' || t.recurrence === 'weekdays') {
        t.done = false;
      }
    });
  }

  // A virada é automática e acontece igual em todo aparelho: não conta como edição do usuário.
  saveState({ notify: false, immediate: true, keepDataTs: true });
  return true;
}
