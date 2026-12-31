/**
 * Catálogo fechado de ações tipadas que o Assistente de IA pode propor/executar,
 * com validação estrita, snapshot reversível (Desfazer) e parser local offline.
 */
import { state, saveState } from '../state.js';
import { uid, todayISO, toastUndo } from '../utils.js';
import { getAllThemes, applyThemePreferences } from './themes.js';
import { audioManager, SFX_PROFILES } from './audioManager.js';
import { APP_ICONS, applyAppIcon } from './appIcons.js';
import { addWaterMl } from './dayPlan.js';
import { parseTask } from './standaloneTasks.js';
import { editableHabits } from './habits.js';
import { defaultUnit, setProgress } from './models/biblioteca.js';
import { scheduleNativeRemindersSoon } from './notifications.js';

export const AI_TOOL_SPECS = [
  { tool: 'set_theme', args: '{ mode?: "auto"|"manual", themeId?: string }', desc: 'Muda tema ou modo automático/manual.' },
  { tool: 'set_nav_mode', args: '{ navMode: "hub"|"tabs" }', desc: 'hub=Minimalista, tabs=Clássico.' },
  { tool: 'set_surface', args: '{ surface: "solid"|"glass" }', desc: 'Superfície sólida ou vidro.' },
  { tool: 'set_geometry', args: '{ geometry: "sharp"|"balanced"|"rounded" }', desc: 'Cantos dos cards.' },
  { tool: 'set_icon_tones', args: '{ tones: "harmonioso"|"tema"|"pastel"|"quente"|"frio"|"vivas" }', desc: 'Pack de cores dos ícones.' },
  { tool: 'set_hide_checkins', args: '{ hide: boolean }', desc: 'Oculta ou exibe check-ins na Home.' },
  { tool: 'set_audio', args: '{ sfxEnabled?: boolean, sfxProfile?: "soft"|"subtle"|"original", sfxVolume?: number, musicVolume?: number }', desc: 'Configura som e timbre.' },
  { tool: 'set_app_icon', args: '{ iconId: string }', desc: 'Ícone do app (default, light, mono, violet, ember, gold, emerald, sky).' },
  { tool: 'set_profile', args: '{ name?: string, city?: string }', desc: 'Atualiza nome ou cidade.' },
  { tool: 'set_news_categories', args: '{ add?: string[], remove?: string[] }', desc: 'Adiciona ou remove categorias de notícias.' },
  { tool: 'set_auto_brief_hour', args: '{ hour: number }', desc: 'Hora do briefing diário (0..23).' },
  { tool: 'add_task', args: '{ text: string, time?: string }', desc: 'Cria uma tarefa avulsa.' },
  { tool: 'create_routine', args: '{ name: string, reminderTime?: string, steps?: string[] }', desc: 'Cria uma nova rotina.' },
  { tool: 'add_routine_step', args: '{ routineName?: string, title: string, durationSec?: number, essential?: boolean }', desc: 'Adiciona passo a uma rotina.' },
  { tool: 'add_habit', args: '{ name: string, days?: string[] }', desc: 'Cria um hábito.' },
  { tool: 'set_goals', args: '{ waterGoalMl?: number, sleepGoal?: number }', desc: 'Define metas de água (ml) e sono (h).' },
  { tool: 'log_water', args: '{ deltaMl: number }', desc: 'Registra água ingerida em ml.' },
  { tool: 'log_sleep', args: '{ hours: number }', desc: 'Registra horas de sono de hoje.' },
  { tool: 'add_medication', args: '{ name: string, timeHint?: string, dose?: string }', desc: 'Adiciona remédio ou suplemento.' },
  { tool: 'add_expense', args: '{ amount: number, category?: string, title?: string, type?: "saida"|"entrada" }', desc: 'Registra gasto ou entrada em Dinheiro.' },
  { tool: 'add_note', args: '{ title: string, content?: string, tags?: string[] }', desc: 'Salva nota nos Cadernos.' },
  { tool: 'add_idea', args: '{ title: string, category?: string, notes?: string }', desc: 'Salva ideia em Projetos.' },
  { tool: 'add_library_item', args: '{ title: string, type?: "Livro"|"Filme"|"Série"|"Anime"|"Mangá"|"Jogo", status?: "Consumindo"|"Na fila"|"Concluído"|"Pausado", total?: number }', desc: 'Adiciona item na Biblioteca.' },
  { tool: 'advance_library_item', args: '{ title: string, delta?: number }', desc: 'Avança progresso de uma obra na Biblioteca.' },
  { tool: 'navigate_to', args: '{ target: string }', desc: 'Abre uma tela (hoje, dieta, estudos, treino, cadernos, projetos, mente, vida, noticias, biblioteca, dinheiro, saude, casa, relacoes, pet, eu, carreira, viagens, metas, ia).' }
];

const THEME_ALIASES = {
  escuro: 'dark-default',
  dark: 'dark-default',
  padrao: 'dark-default',
  claro: 'light-default',
  light: 'light-default',
  preto: 'black',
  amoled: 'black',
  'meia-noite': 'midnight',
  meianoite: 'midnight',
  midnight: 'midnight',
  floresta: 'forest',
  forest: 'forest',
  papel: 'paper',
  paper: 'paper',
  latte: 'latte',
  ametista: 'amethyst',
  roxo: 'amethyst',
  amethyst: 'amethyst',
  brasa: 'ember',
  ember: 'ember',
  petala: 'petal',
  petal: 'petal',
  rosa: 'rose-dark'
};

const NAV_TARGETS = {
  hoje: { tab: '01', sub: 'hoje' },
  rotina: { tab: '01', sub: 'hoje' },
  inicio: { tab: '01', sub: 'hoje' },
  noticias: { tab: '01', sub: 'noticias', key: 'routine' },
  dieta: { tab: '02' },
  estudos: { tab: '03' },
  treino: { tab: '04' },
  cadernos: { tab: '05' },
  diario: { tab: '05' },
  projetos: { tab: '06' },
  mente: { tab: '08' },
  vida: { tab: '07', sub: 'hoje', key: 'vida' },
  biblioteca: { tab: '07', sub: 'biblioteca', key: 'vida' },
  dinheiro: { tab: '07', sub: 'dinheiro', key: 'vida' },
  gastos: { tab: '07', sub: 'dinheiro', key: 'vida' },
  saude: { tab: '07', sub: 'saude', key: 'vida' },
  casa: { tab: '07', sub: 'casa', key: 'vida' },
  relacoes: { tab: '07', sub: 'relacoes', key: 'vida' },
  pessoas: { tab: '07', sub: 'relacoes', key: 'vida' },
  pet: { tab: '07', sub: 'pet', key: 'vida' },
  pets: { tab: '07', sub: 'pet', key: 'vida' },
  eu: { tab: '07', sub: 'eu', key: 'vida' },
  perfil: { tab: '07', sub: 'eu', key: 'vida' },
  carreira: { tab: '07', sub: 'carreira', key: 'vida' },
  viagens: { tab: '07', sub: 'viagens', key: 'vida' },
  metas: { tab: '07', sub: 'metas', key: 'vida' },
  ia: { settingsTab: 'ia' }
};

const LIB_TYPES = new Set(['Livro', 'Filme', 'Série', 'Anime', 'Mangá', 'Jogo']);
const LIB_STATUS = new Set(['Consumindo', 'Na fila', 'Concluído', 'Pausado']);

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function resolveThemeIdInput(raw) {
  const key = norm(raw);
  if (!key) return '';
  if (THEME_ALIASES[key]) return THEME_ALIASES[key];
  const all = getAllThemes();
  const exact = all.find((t) => norm(t.id) === key || norm(t.name) === key);
  return exact ? exact.id : '';
}

function normalizeAction(item) {
  if (!item || typeof item !== 'object') return null;
  const tool = String(item.tool || '').trim();
  const a = item.args && typeof item.args === 'object' ? item.args : {};

  switch (tool) {
    case 'set_theme': {
      const mode = a.mode === 'auto' || a.mode === 'manual' ? a.mode : (a.themeId ? 'manual' : '');
      const themeId = a.themeId ? resolveThemeIdInput(a.themeId) : '';
      if (!mode && !themeId) return null;
      return {
        tool,
        args: { ...(mode ? { mode } : {}), ...(themeId ? { themeId } : {}) },
        summary: themeId ? `Mudar tema para "${themeId}"` : (mode === 'auto' ? 'Tema automático (sistema)' : 'Tema manual')
      };
    }
    case 'set_nav_mode': {
      const navMode = a.navMode === 'tabs' ? 'tabs' : (a.navMode === 'hub' ? 'hub' : '');
      if (!navMode) return null;
      return { tool, args: { navMode }, summary: navMode === 'hub' ? 'Ativar modo Minimalista' : 'Ativar modo Clássico' };
    }
    case 'set_surface': {
      const surface = a.surface === 'glass' ? 'glass' : (a.surface === 'solid' ? 'solid' : '');
      if (!surface) return null;
      return { tool, args: { surface }, summary: surface === 'glass' ? 'Ativar modo Vidro' : 'Ativar modo Sólido' };
    }
    case 'set_geometry': {
      if (!['sharp', 'balanced', 'rounded'].includes(a.geometry)) return null;
      return { tool, args: { geometry: a.geometry }, summary: `Cantos: ${a.geometry}` };
    }
    case 'set_icon_tones': {
      if (!['harmonioso', 'suaves', 'tema', 'pastel', 'quente', 'frio', 'vivas'].includes(a.tones)) return null;
      return { tool, args: { tones: a.tones }, summary: `Cores dos ícones: ${a.tones}` };
    }
    case 'set_hide_checkins': {
      const hide = Boolean(a.hide);
      return { tool, args: { hide }, summary: hide ? 'Ocultar check-ins na Home' : 'Mostrar check-ins na Home' };
    }
    case 'set_audio': {
      const args = {};
      if (typeof a.sfxEnabled === 'boolean') args.sfxEnabled = a.sfxEnabled;
      if (SFX_PROFILES.some((p) => p.id === a.sfxProfile)) args.sfxProfile = a.sfxProfile;
      if (Number.isFinite(Number(a.sfxVolume))) args.sfxVolume = clamp(Number(a.sfxVolume), 0, 1);
      if (Number.isFinite(Number(a.musicVolume))) args.musicVolume = clamp(Number(a.musicVolume), 0, 1);
      if (!Object.keys(args).length) return null;
      const parts = [];
      if (args.sfxProfile) parts.push(`timbre ${args.sfxProfile}`);
      if (typeof args.sfxEnabled === 'boolean') parts.push(args.sfxEnabled ? 'sons ligados' : 'sons desligados');
      if (args.sfxVolume !== undefined) parts.push(`SFX ${Math.round(args.sfxVolume * 100)}%`);
      if (args.musicVolume !== undefined) parts.push(`música ${Math.round(args.musicVolume * 100)}%`);
      return { tool, args, summary: `Áudio: ${parts.join(', ')}` };
    }
    case 'set_app_icon': {
      const iconId = String(a.iconId || '').trim().toLowerCase();
      if (!APP_ICONS.some((i) => i.id === iconId)) return null;
      return { tool, args: { iconId }, summary: `Ícone do app: ${iconId}` };
    }
    case 'set_profile': {
      const args = {};
      if (typeof a.name === 'string' && a.name.trim()) args.name = a.name.trim().slice(0, 40);
      if (typeof a.city === 'string' && a.city.trim()) args.city = a.city.trim().slice(0, 80);
      if (!Object.keys(args).length) return null;
      return { tool, args, summary: `Perfil: ${[args.name && `nome "${args.name}"`, args.city && `cidade "${args.city}"`].filter(Boolean).join(', ')}` };
    }
    case 'set_news_categories': {
      const add = Array.isArray(a.add) ? a.add.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8) : [];
      const remove = Array.isArray(a.remove) ? a.remove.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8) : [];
      if (!add.length && !remove.length) return null;
      return { tool, args: { add, remove }, summary: `Categorias de notícias (${[add.length && `+${add.join(', ')}`, remove.length && `−${remove.join(', ')}`].filter(Boolean).join(' ')})` };
    }
    case 'set_auto_brief_hour': {
      const h = Number(a.hour);
      if (!Number.isFinite(h)) return null;
      const hour = clamp(Math.round(h), 0, 23);
      return { tool, args: { hour }, summary: `Briefing automático às ${String(hour).padStart(2, '0')}:00` };
    }
    case 'add_task': {
      const text = String(a.text || '').trim().slice(0, 140);
      if (!text) return null;
      const time = typeof a.time === 'string' && /^\d{1,2}:\d{2}$/.test(a.time.trim()) ? a.time.trim() : '';
      return { tool, args: { text, ...(time ? { time } : {}) }, summary: `Adicionar tarefa: "${text}"` };
    }
    case 'create_routine': {
      const name = String(a.name || '').trim().slice(0, 60);
      if (!name) return null;
      const reminderTime = typeof a.reminderTime === 'string' && /^\d{1,2}:\d{2}$/.test(a.reminderTime.trim()) ? a.reminderTime.trim() : '';
      const steps = Array.isArray(a.steps)
        ? a.steps.map((s) => (typeof s === 'string' ? { title: s.trim(), durationSec: 180 } : { title: String(s?.title || '').trim(), durationSec: Number(s?.durationSec) || 180 })).filter((s) => s.title).slice(0, 12)
        : [];
      return { tool, args: { name, reminderTime, steps }, summary: `Criar rotina "${name}"${reminderTime ? ` (${reminderTime})` : ''}` };
    }
    case 'add_routine_step': {
      const title = String(a.title || '').trim().slice(0, 80);
      if (!title) return null;
      const durationSec = clamp(Math.round(Number(a.durationSec) || 180), 0, 7200);
      return { tool, args: { routineName: String(a.routineName || '').trim(), title, durationSec, essential: Boolean(a.essential) }, summary: `Adicionar passo "${title}"` };
    }
    case 'add_habit': {
      const name = String(a.name || '').trim().slice(0, 60);
      if (!name) return null;
      const days = Array.isArray(a.days) ? a.days.map((d) => String(d).trim()).filter(Boolean).slice(0, 7) : [];
      return { tool, args: { name, days }, summary: `Criar hábito "${name}"` };
    }
    case 'set_goals': {
      const args = {};
      if (Number.isFinite(Number(a.waterGoalMl)) && Number(a.waterGoalMl) > 0) {
        args.waterGoalMl = clamp(Math.round(Number(a.waterGoalMl) / 50) * 50, 500, 8000);
      }
      if (Number.isFinite(Number(a.sleepGoal)) && Number(a.sleepGoal) > 0) {
        args.sleepGoal = clamp(Number(a.sleepGoal), 4, 12);
      }
      if (!Object.keys(args).length) return null;
      const parts = [];
      if (args.waterGoalMl) parts.push(`água ${args.waterGoalMl} ml`);
      if (args.sleepGoal) parts.push(`sono ${args.sleepGoal} h`);
      return { tool, args, summary: `Meta: ${parts.join(' · ')}` };
    }
    case 'log_water': {
      const raw = Number(a.deltaMl);
      if (!Number.isFinite(raw) || raw <= 0) return null;
      const deltaMl = clamp(Math.round(raw / 50) * 50, 50, 4000);
      return { tool, args: { deltaMl }, summary: `Registrar +${deltaMl} ml de água` };
    }
    case 'log_sleep': {
      const hours = Number(a.hours);
      if (!Number.isFinite(hours) || hours < 0) return null;
      const safe = clamp(Math.round(hours * 2) / 2, 0, 24);
      return { tool, args: { hours: safe }, summary: `Registrar ${safe} h de sono` };
    }
    case 'add_medication': {
      const name = String(a.name || '').trim().slice(0, 80);
      if (!name) return null;
      return { tool, args: { name, timeHint: String(a.timeHint || '').trim().slice(0, 20), dose: String(a.dose || '').trim().slice(0, 40) }, summary: `Adicionar remédio "${name}"` };
    }
    case 'add_expense': {
      const amount = Number(a.amount);
      if (!Number.isFinite(amount) || amount <= 0) return null;
      const type = a.type === 'entrada' ? 'entrada' : 'saida';
      const category = String(a.category || 'Outros').trim().slice(0, 32) || 'Outros';
      const title = String(a.title || category).trim().slice(0, 80);
      return { tool, args: { amount: Math.round(amount * 100) / 100, category, title, type }, summary: `Registrar ${type === 'entrada' ? 'entrada' : 'gasto'} R$ ${amount.toFixed(2).replace('.', ',')} (${title})` };
    }
    case 'add_note': {
      const title = String(a.title || '').trim().slice(0, 120);
      if (!title) return null;
      const content = String(a.content || '').trim().slice(0, 2000);
      const tags = Array.isArray(a.tags) ? a.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6) : [];
      return { tool, args: { title, content, tags }, summary: `Anotar nos Cadernos: "${title}"` };
    }
    case 'add_idea': {
      const title = String(a.title || '').trim().slice(0, 120);
      if (!title) return null;
      return { tool, args: { title, category: String(a.category || 'Geral').trim().slice(0, 32), notes: String(a.notes || '').trim().slice(0, 500) }, summary: `Salvar ideia: "${title}"` };
    }
    case 'add_library_item': {
      const title = String(a.title || '').trim().slice(0, 120);
      if (!title) return null;
      const type = LIB_TYPES.has(a.type) ? a.type : 'Livro';
      const status = LIB_STATUS.has(a.status) ? a.status : 'Na fila';
      const total = Math.max(0, Math.round(Number(a.total) || 0));
      return { tool, args: { title, type, status, total }, summary: `Biblioteca: "${title}" (${type})` };
    }
    case 'advance_library_item': {
      const title = String(a.title || '').trim().slice(0, 120);
      if (!title) return null;
      const delta = clamp(Math.round(Number(a.delta) || 1), 1, 200);
      return { tool, args: { title, delta }, summary: `Avançar "${title}" em +${delta}` };
    }
    case 'navigate_to': {
      const key = norm(a.target);
      if (!NAV_TARGETS[key]) return null;
      return { tool, args: { target: key }, summary: `Abrir "${key}"` };
    }
    default:
      return null;
  }
}

export function validateActions(rawActions) {
  if (!Array.isArray(rawActions)) return [];
  const out = [];
  for (const item of rawActions) {
    const clean = normalizeAction(item);
    if (clean) out.push(clean);
    if (out.length >= 8) break;
  }
  return out;
}

function captureSnapshot() {
  return {
    activeTab: state.activeTab,
    subTabs: structuredClone(state.subTabs || {}),
    ui: structuredClone(state.ui || {}),
    profile: structuredClone(state.profile || {}),
    userCity: state.userCity || '',
    audio: structuredClone(state.audio || {}),
    tracker: structuredClone(state.tracker || {}),
    routines: structuredClone(state.routines || []),
    standaloneTasks: structuredClone(state.standaloneTasks || []),
    healthGroups: structuredClone(state.healthGroups || []),
    newsMeta: structuredClone({
      selectedCategories: state.news?.selectedCategories || [],
      customCategories: state.news?.customCategories || [],
      autoBriefHour: state.news?.autoBriefHour ?? 6
    }),
    diary: structuredClone(state.diary || []),
    ideaBank: structuredClone(state.ideaBank || []),
    money: structuredClone(state.vida?.money || { budget: 0, entries: [] }),
    mediaItems: structuredClone(state.vida?.mediaItems || []),
    habits: structuredClone(state.vida?.habits || []),
    bemestar: structuredClone(state.mods?.bemestar || null)
  };
}

function restoreSnapshot(snap) {
  state.activeTab = snap.activeTab;
  state.subTabs = snap.subTabs;
  state.ui = snap.ui;
  state.profile = snap.profile;
  state.userCity = snap.userCity;
  state.audio = snap.audio;
  state.tracker = snap.tracker;
  state.routines = snap.routines;
  state.standaloneTasks = snap.standaloneTasks;
  state.healthGroups = snap.healthGroups;
  state.news.selectedCategories = snap.newsMeta.selectedCategories;
  state.news.customCategories = snap.newsMeta.customCategories;
  state.news.autoBriefHour = snap.newsMeta.autoBriefHour;
  state.diary = snap.diary;
  state.ideaBank = snap.ideaBank;
  state.vida.money = snap.money;
  state.vida.mediaItems = snap.mediaItems;
  state.vida.habits = snap.habits;
  if (snap.bemestar !== null) {
    state.mods = state.mods || {};
    state.mods.bemestar = snap.bemestar;
  }
}

export function executeAiActions(rawActions, { render = () => {}, withUndo = true } = {}) {
  const actions = validateActions(rawActions);
  if (!actions.length) return { applied: [], undo: () => {} };

  const snap = captureSnapshot();
  const applied = [];
  let themeDirty = false;
  let audioDirty = false;
  let notifDirty = false;
  let nextIcon = '';

  const today = todayISO();
  for (const act of actions) {
    const a = act.args;
    switch (act.tool) {
      case 'set_theme':
        if (a.mode) state.ui.themeMode = a.mode;
        if (a.themeId) {
          state.ui.themeMode = 'manual';
          state.ui.themeId = a.themeId;
        }
        themeDirty = true;
        applied.push(act);
        break;
      case 'set_nav_mode':
        state.ui.navMode = a.navMode;
        themeDirty = true;
        applied.push(act);
        break;
      case 'set_surface':
        state.ui.surface = a.surface;
        themeDirty = true;
        applied.push(act);
        break;
      case 'set_geometry':
        state.ui.geometry = a.geometry;
        themeDirty = true;
        applied.push(act);
        break;
      case 'set_icon_tones':
        state.ui.tones = a.tones;
        themeDirty = true;
        applied.push(act);
        break;
      case 'set_hide_checkins':
        state.ui.hideCheckins = a.hide;
        applied.push(act);
        break;
      case 'set_audio':
        if (typeof a.sfxEnabled === 'boolean') audioManager.setSfxEnabled(a.sfxEnabled);
        if (a.sfxProfile) audioManager.setSfxProfile(a.sfxProfile);
        if (a.sfxVolume !== undefined) audioManager.setSfxVolume(a.sfxVolume);
        if (a.musicVolume !== undefined) audioManager.setMusicVolume(a.musicVolume);
        audioDirty = true;
        applied.push(act);
        break;
      case 'set_app_icon':
        state.ui.appIcon = a.iconId;
        nextIcon = a.iconId;
        applied.push(act);
        break;
      case 'set_profile':
        state.profile = state.profile || {};
        if (a.name) state.profile.name = a.name;
        if (a.city) state.userCity = a.city;
        applied.push(act);
        break;
      case 'set_news_categories': {
        const list = new Set(state.news.selectedCategories || []);
        (a.add || []).forEach((c) => list.add(c));
        (a.remove || []).forEach((c) => list.delete(c));
        state.news.selectedCategories = Array.from(list);
        applied.push(act);
        break;
      }
      case 'set_auto_brief_hour':
        state.news.autoBriefHour = a.hour;
        applied.push(act);
        break;
      case 'add_task': {
        const parsed = parseTask(a.text, today);
        state.standaloneTasks = state.standaloneTasks || [];
        state.standaloneTasks.unshift({
          id: uid('st'),
          title: parsed.title || a.text,
          recurrence: parsed.recurrence || 'today',
          onlyDate: parsed.onlyDate || today,
          days: parsed.days || [],
          time: a.time || parsed.time || '',
          done: false
        });
        notifDirty = true;
        applied.push(act);
        break;
      }
      case 'create_routine': {
        const rt = {
          id: uid('rt'),
          name: a.name,
          icon: 'sun',
          reminderTime: a.reminderTime || '',
          completedDate: null,
          tasks: (a.steps || []).map((s) => ({
            id: uid('t'),
            title: s.title,
            durationSec: s.durationSec || 180,
            essential: false,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: []
          }))
        };
        state.routines = state.routines || [];
        state.routines.push(rt);
        state.ui.activeRoutineId = rt.id;
        notifDirty = true;
        applied.push(act);
        break;
      }
      case 'add_routine_step': {
        const list = state.routines || [];
        const needle = norm(a.routineName);
        const rt = (needle && list.find((r) => norm(r.name).includes(needle)))
          || list.find((r) => r.id === state.ui.activeRoutineId)
          || list[0];
        if (!rt) break;
        rt.tasks = rt.tasks || [];
        rt.tasks.push({
          id: uid('t'),
          title: a.title,
          durationSec: a.durationSec || 180,
          essential: Boolean(a.essential),
          done: false,
          syncType: '',
          syncTargetId: '',
          preTasks: [],
          subTasks: []
        });
        applied.push(act);
        break;
      }
      case 'add_habit': {
        const list = editableHabits();
        list.unshift({ id: uid('hb'), name: a.name, days: a.days || [], log: {} });
        applied.push(act);
        break;
      }
      case 'set_goals':
        if (a.waterGoalMl) state.tracker.waterGoalMl = a.waterGoalMl;
        if (a.sleepGoal) state.tracker.sleepGoal = a.sleepGoal;
        applied.push(act);
        break;
      case 'log_water':
        addWaterMl(a.deltaMl);
        applied.push(act);
        break;
      case 'log_sleep':
        state.tracker.sleepHours = a.hours;
        applied.push(act);
        break;
      case 'add_medication': {
        state.healthGroups = state.healthGroups || [];
        if (!state.healthGroups.length) state.healthGroups.push({ id: 'hg_meds', name: 'Remédios', items: [] });
        state.healthGroups[0].items.push({ id: uid('med'), name: a.name, timeHint: a.timeHint || '', dose: a.dose || '', taken: false });
        notifDirty = true;
        applied.push(act);
        break;
      }
      case 'add_expense': {
        state.vida.money = state.vida.money || { budget: 0, entries: [] };
        state.vida.money.entries = state.vida.money.entries || [];
        state.vida.money.entries.unshift({
          id: uid('mn'),
          type: a.type,
          amount: a.amount,
          category: a.category,
          title: a.title,
          date: today
        });
        applied.push(act);
        break;
      }
      case 'add_note': {
        state.diary = state.diary || [];
        state.diary.unshift({
          id: uid('d'),
          book: state.diaryBooks?.[0]?.id || 'bk_diario',
          date: today,
          updatedAt: today,
          title: a.title,
          content: a.content || '',
          mood: 'Neutro',
          tags: a.tags || ['IA'],
          favorite: false
        });
        applied.push(act);
        break;
      }
      case 'add_idea': {
        state.ideaBank = state.ideaBank || [];
        state.ideaBank.unshift({
          id: uid('ct'),
          title: a.title,
          stage: 'Ideia',
          category: a.category || 'Geral',
          notes: a.notes || '',
          url: ''
        });
        applied.push(act);
        break;
      }
      case 'add_library_item': {
        state.vida.mediaItems = state.vida.mediaItems || [];
        state.vida.mediaItems.unshift({
          id: uid('mi'),
          type: a.type,
          title: a.title,
          status: a.status,
          progress: a.status === 'Concluído' ? a.total : 0,
          total: a.total || 0,
          unit: defaultUnit(a.type),
          rating: 0,
          coverUrl: '',
          url: '',
          source: 'manual',
          notes: '',
          finishedAt: a.status === 'Concluído' ? today : ''
        });
        applied.push(act);
        break;
      }
      case 'advance_library_item': {
        const needle = norm(a.title);
        const item = (state.vida.mediaItems || []).find((m) => norm(m.title).includes(needle));
        if (!item) break;
        setProgress(item, (Number(item.progress) || 0) + a.delta, today);
        applied.push(act);
        break;
      }
      case 'navigate_to': {
        const dest = NAV_TARGETS[a.target];
        if (!dest) break;
        if (dest.settingsTab) {
          state.ui.settingsTab = dest.settingsTab;
        } else {
          state.activeTab = dest.tab;
          if (dest.sub && dest.key) state.subTabs[dest.key] = dest.sub;
        }
        applied.push(act);
        break;
      }
    }
  }

  if (themeDirty && typeof document !== 'undefined') applyThemePreferences();
  if (nextIcon) applyAppIcon(nextIcon).catch(() => {});
  if (notifDirty) scheduleNativeRemindersSoon();
  saveState();
  render();

  const undo = () => {
    restoreSnapshot(snap);
    if (themeDirty && typeof document !== 'undefined') applyThemePreferences();
    if (audioDirty) audioManager.syncPrefsFromState();
    saveState();
    render();
  };

  if (withUndo && applied.length) {
    const label = applied.length === 1 ? `${applied[0].summary}` : `${applied.length} ações aplicadas`;
    toastUndo(label, undo, 'emerald');
  }
  return { applied, undo };
}

/** Parser determinístico offline (sem API key e sem internet). */
export function parseLocalCommand(rawText) {
  const original = String(rawText || '').trim();
  const s = norm(original);
  if (!s) return { reply: '', actions: [] };

  const raw = [];
  const replies = [];

  if (/\b(modo\s+)?vidro\b|\bglass\b/.test(s)) {
    raw.push({ tool: 'set_surface', args: { surface: 'glass' } });
  } else if (/\b(modo\s+)?solido\b|\bsolid\b/.test(s)) {
    raw.push({ tool: 'set_surface', args: { surface: 'solid' } });
  }

  if (/\bminimalista\b|\bmodo\s+hub\b/.test(s)) {
    raw.push({ tool: 'set_nav_mode', args: { navMode: 'hub' } });
  } else if (/\bclassico\b|\bbarra\s+inferior\b/.test(s)) {
    raw.push({ tool: 'set_nav_mode', args: { navMode: 'tabs' } });
  }

  if (/\btema\s+auto(matico)?\b/.test(s)) {
    raw.push({ tool: 'set_theme', args: { mode: 'auto' } });
  } else {
    const themeMatch = s.match(/\btema\s+([a-z-]+)\b/);
    if (themeMatch && resolveThemeIdInput(themeMatch[1])) {
      raw.push({ tool: 'set_theme', args: { mode: 'manual', themeId: themeMatch[1] } });
    }
  }

  if (/\bocultar\s+check/.test(s) || /\besconder\s+check/.test(s)) {
    raw.push({ tool: 'set_hide_checkins', args: { hide: true } });
  } else if (/\bmostrar\s+check/.test(s) || /\bexibir\s+check/.test(s)) {
    raw.push({ tool: 'set_hide_checkins', args: { hide: false } });
  }

  if (/\bicones?\s+(harmoniosos?|suaves?)\b/.test(s)) raw.push({ tool: 'set_icon_tones', args: { tones: 'harmonioso' } });
  if (/\bicones?\s+do\s+tema\b/.test(s)) raw.push({ tool: 'set_icon_tones', args: { tones: 'tema' } });
  if (/\bicones?\s+pastel\b/.test(s)) raw.push({ tool: 'set_icon_tones', args: { tones: 'pastel' } });
  if (/\bicones?\s+quentes?\b/.test(s)) raw.push({ tool: 'set_icon_tones', args: { tones: 'quente' } });
  if (/\bicones?\s+frios?\b/.test(s)) raw.push({ tool: 'set_icon_tones', args: { tones: 'frio' } });
  if (/\bicones?\s+vivos?\b|\bvivas?\b/.test(s)) raw.push({ tool: 'set_icon_tones', args: { tones: 'vivas' } });

  if (/\bsom\s+suave\b|\bsons\s+suaves\b/.test(s)) raw.push({ tool: 'set_audio', args: { sfxProfile: 'soft' } });
  if (/\bsom\s+discreto\b/.test(s)) raw.push({ tool: 'set_audio', args: { sfxProfile: 'subtle' } });
  if (/\bsom\s+original\b/.test(s)) raw.push({ tool: 'set_audio', args: { sfxProfile: 'original' } });

  // Meta de água: "meta de agua 3l" / "meta agua 2500"
  const waterGoalM = s.match(/meta\s+(?:de\s+)?agua\s+(\d+(?:[.,]\d+)?)\s*(l|ml)?/);
  if (waterGoalM) {
    const num = Number(waterGoalM[1].replace(',', '.'));
    const unit = waterGoalM[2] || (num <= 10 ? 'l' : 'ml');
    raw.push({ tool: 'set_goals', args: { waterGoalMl: unit === 'l' ? num * 1000 : num } });
  } else {
    const drinkM = s.match(/(?:agua|beber|bebi)\s*\+?\s*(\d+(?:[.,]\d+)?)\s*(l|ml)?/);
    if (drinkM) {
      const num = Number(drinkM[1].replace(',', '.'));
      const unit = drinkM[2] || (num <= 10 ? 'l' : 'ml');
      raw.push({ tool: 'log_water', args: { deltaMl: unit === 'l' ? num * 1000 : num } });
    }
  }

  const sleepGoalM = s.match(/meta\s+(?:de\s+)?sono\s+(\d+(?:[.,]\d+)?)/);
  if (sleepGoalM) {
    raw.push({ tool: 'set_goals', args: { sleepGoal: Number(sleepGoalM[1].replace(',', '.')) } });
  } else {
    const sleepM = s.match(/dormi\s+(\d+(?:[.,]\d+)?)\s*h?/);
    if (sleepM) raw.push({ tool: 'log_sleep', args: { hours: Number(sleepM[1].replace(',', '.')) } });
  }

  // Tarefa: "adicionar tarefa ...", "criar tarefa ...", "lembrar de ..."
  const taskM = original.match(/^(?:adicionar|criar|nova)?\s*(?:tarefa|lembrete)\s*:?\s+(.+)/i)
    || original.match(/^lembrar\s+de\s+(.+)/i);
  if (taskM?.[1]) {
    raw.push({ tool: 'add_task', args: { text: taskM[1].trim() } });
  }

  // Gasto: "gastei 45,90 em cafe"
  const expM = original.match(/^gastei\s+(?:r\$\s*)?(\d+(?:[.,]\d+)?)(?:\s+(?:em|no|na|com)\s+(.+))?$/i);
  if (expM) {
    raw.push({
      tool: 'add_expense',
      args: { amount: Number(expM[1].replace(',', '.')), title: (expM[2] || 'Gasto').trim(), category: 'Outros', type: 'saida' }
    });
  }

  // Hábito: "criar habito ..."
  const habM = original.match(/^(?:criar|novo|adicionar)\s+h[aá]bito\s*:?\s+(.+)/i);
  if (habM?.[1]) {
    raw.push({ tool: 'add_habit', args: { name: habM[1].trim() } });
  }

  // Navegação: "abrir biblioteca"
  const navM = s.match(/^(?:abrir|ir\s+para|mostrar)\s+([a-z]+)$/);
  if (navM && NAV_TARGETS[navM[1]]) {
    raw.push({ tool: 'navigate_to', args: { target: navM[1] } });
  }

  const actions = validateActions(raw);
  if (actions.length) {
    replies.push(`Preparei ${actions.length === 1 ? '1 alteração' : `${actions.length} alterações`} para você.`);
  }
  return { reply: replies.join(' '), actions };
}
