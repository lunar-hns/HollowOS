/** Modelos de rotina: um toque cria, e tudo dá para mudar depois. Passo = [nome, minutos, essencial no modo Lite]. */
export const ROUTINE_MODELS = [
  { name: 'Manhã leve', ico: 'sun', time: '07:00', steps: [['Beber água', 1, 1], ['Abrir a janela', 1], ['Escovar os dentes', 3, 1], ['Tomar café', 15, 1], ['Ver o dia no app', 2]] },
  { name: 'Sair de casa', ico: 'layers', time: '08:00', steps: [['Chaves, carteira e celular', 1, 1], ['Garrafa de água', 1], ['Conferir gás e luzes', 2, 1], ['Mochila', 3]] },
  { name: 'Começar a trabalhar', ico: 'target', time: '09:00', steps: [['Escolher uma tarefa', 2, 1], ['Mesa livre', 3], ['Celular longe', 1, 1], ['25 min de foco', 25, 1]] },
  { name: 'Voltar para casa', ico: 'coffee', time: '18:00', steps: [['Guardar as coisas no lugar', 3, 1], ['Trocar de roupa', 3], ['Lanche e água', 10, 1], ['10 min sem tela', 10]] },
  { name: 'Arrumar em 15 min', ico: 'sparkles', time: '19:00', steps: [['Louça', 6, 1], ['Lixo', 2, 1], ['Roupas no cesto', 2], ['Superfícies', 5]] },
  { name: 'Noite tranquila', ico: 'moon', time: '22:00', steps: [['Separar a roupa de amanhã', 3], ['Escovar os dentes', 3, 1], ['Celular longe da cama', 1, 1], ['Luz baixa e respirar', 5]] }
];
/** Rotina pronta que puxa automaticamente todas as pendências do app em blocos guiados. */
export const LIVE_ROUTINE_MODEL = {
  name: 'Resolver o dia',
  ico: 'sparkles',
  time: '08:00',
  steps: [
    ['Registrar sono', 0, 1, { syncType: 'sleep' }],
    ['Check-in de energia', 0, 1, { syncType: 'energy_mood' }],
    ['Pendências da manhã', 0, 1, { syncType: 'auto_slot', slotConfig: { areas: ['corpo', 'comida', 'habitos', 'tarefas'], shift: 'manha', maxItems: 8, includeUndated: true, includeExtras: false } }],
    ['Foco, Casa e Dinheiro', 0, 0, { syncType: 'auto_slot', slotConfig: { areas: ['foco', 'casa', 'tarefas'], shift: 'any', maxItems: 10, includeUndated: true, includeExtras: true } }],
    ['Pessoas, Leitura e Lazer', 0, 0, { syncType: 'auto_slot', slotConfig: { areas: ['lazer'], shift: 'any', maxItems: 6, includeUndated: true, includeExtras: false } }],
    ['Fechar o dia no Caderno', 5, 0, { syncType: 'session_journal' }]
  ]
};

export const modelMinutes = (m) => m.steps.reduce((n, s) => n + s[1], 0);

export function buildRoutine(model, makeId) {
  return {
    id: makeId('rt'), name: model.name, icon: model.ico, reminderTime: model.time, completedDate: null,
    tasks: model.steps.map(([title, min, essential, extra]) => ({
      id: makeId('t'), title, durationSec: min * 60, essential: !!essential, done: false,
      syncType: '', syncTargetId: '', preTasks: [], subTasks: [],
      ...(extra || {})
    }))
  };
}

/** "Café 10 min" -> { title: 'Café', min: 10 }; sem tempo no texto, min = 0. */
export function parseStep(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  const m = /^(.*?)[\s,(-]+(\d{1,3})\s*(min(?:utos?)?|m|h|horas?)\)?$/i.exec(raw);
  const min = m ? Number(m[2]) * (/^h/i.test(m[3]) ? 60 : 1) : 0;
  const ok = m && min > 0 && min <= 240;
  const title = ok ? m[1].trim() : raw;
  return { title: title.charAt(0).toUpperCase() + title.slice(1), min: ok ? min : 0 };
}

/** Passos prontos que combinam com o nome da rotina e ainda não estão nela: [nome, minutos]. */
export function stepIdeas(name, existing = [], max = 5) {
  const kinds = [/manh|acord/i, /sair/i, /trab|foco|estud/i, /volt|tarde/i, /arrum|casa|limp/i, /noit|dorm/i];
  const at = kinds.findIndex((re) => re.test(name));
  const have = new Set(existing.map((t) => String(t).trim().toLowerCase()));
  const steps = at >= 0 ? ROUTINE_MODELS[at].steps : ROUTINE_MODELS.map((m) => m.steps[0]);
  return steps.filter(([t]) => !have.has(t.toLowerCase())).slice(0, max).map(([t, min]) => [t, min]);
}

/**
 * Sugestões de Beleza & Autocuidado por turno para adicionar em 1 toque nas rotinas.
 * Formato: [nome, minutos, essencialNoLite].
 */
export const BEAUTY_ROUTINE_SUGGESTIONS = {
  manha: [
    ['Lavar o rosto', 2, true],
    ['Hidratante facial', 1, false],
    ['Protetor solar', 1, true],
    ['Cabelo / Barba', 5, false],
    ['Desodorante e perfume', 1, true]
  ],
  tarde: [
    ['Reaplicar protetor solar', 1, false],
    ['Hidratar lábios e mãos', 1, false],
    ['Refrescar o rosto', 2, false]
  ],
  noite: [
    ['Limpeza facial', 3, true],
    ['Skincare noturno', 3, false],
    ['Hidratar corpo / mãos', 2, false],
    ['Fio dental e escovar', 3, true],
    ['Checar cuidados periódicos (unhas, barba)', 2, false]
  ]
};

/** Detecta o turno da rotina pelo nome ou horário de lembrete. */
export function routineShiftOf(routine) {
  const name = String(routine?.name || '');
  if (/noit|dorm/i.test(name)) return 'noite';
  if (/tarde|almo|foco|trab|volt/i.test(name)) return 'tarde';
  if (/manh|acord|sair/i.test(name)) return 'manha';
  const hh = Number(String(routine?.reminderTime || '').split(':')[0]);
  if (Number.isFinite(hh)) {
    if (hh >= 18 || hh < 5) return 'noite';
    if (hh >= 12) return 'tarde';
  }
  return 'manha';
}

/** Sugestões de autocuidado que ainda não estão na rotina. */
export function beautyIdeasForRoutine(routine, max = 5) {
  const shift = routineShiftOf(routine);
  const have = new Set((routine?.tasks || []).map((t) => String(t.title || '').trim().toLowerCase()));
  return (BEAUTY_ROUTINE_SUGGESTIONS[shift] || BEAUTY_ROUTINE_SUGGESTIONS.manha)
    .filter(([title]) => !have.has(title.toLowerCase()))
    .slice(0, max);
}

/* ==================== ROTINAS ESSENCIAIS VS. OPCIONAIS + FREQUÊNCIA ==================== */

/** Default `true` para rotinas legadas que não possuem o campo `essential`. */
export function isRoutineEssential(rt) {
  if (!rt || typeof rt !== 'object') return false;
  return rt.essential !== false;
}

/** Retorna a chave ISO de segunda-feira da semana de `today` (YYYY-MM-DD). */
function weekStartISO(today) {
  const [y, m, d] = String(today || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Dom .. 6=Sáb
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

/** Conta quantas vezes a rotina foi concluída na semana atual (seg–dom) até `today`. */
export function routineWeekCount(rt, today) {
  if (!rt || !today) return 0;
  const start = weekStartISO(today);
  const dates = new Set(Array.isArray(rt.completedDates) ? rt.completedDates : []);
  if (rt.completedDate && typeof rt.completedDate === 'string') {
    dates.add(rt.completedDate);
  }
  let count = 0;
  for (const d of dates) {
    if (typeof d === 'string' && d >= start && d <= today) count += 1;
  }
  return count;
}

/** Indica se a rotina é obrigatória hoje para os 100% do dia. */
export function isRoutineRequiredToday(rt, dayKey, today) {
  if (!isRoutineEssential(rt)) return false;
  const mode = rt?.scheduleMode || 'daily';
  if (mode === 'days') {
    const days = Array.isArray(rt.scheduleDays) ? rt.scheduleDays : [];
    return days.includes(dayKey);
  }
  if (mode === 'weekly') {
    const target = Math.max(1, Math.min(7, Number(rt.weeklyTarget) || 3));
    return routineWeekCount(rt, today) < target;
  }
  return true;
}

/** Resumo curto para badge na tela de Rotinas (ex.: "Essencial · 2/3 sem" ou "Opcional"). */
export function routineScheduleSummary(rt, today) {
  if (!isRoutineEssential(rt)) return 'Opcional';
  const mode = rt?.scheduleMode || 'daily';
  if (mode === 'days') {
    const days = Array.isArray(rt.scheduleDays) ? rt.scheduleDays : [];
    return days.length ? `Essencial · ${days.join('/')}` : 'Essencial · Sem dias';
  }
  if (mode === 'weekly') {
    const target = Math.max(1, Math.min(7, Number(rt.weeklyTarget) || 3));
    const count = today ? routineWeekCount(rt, today) : 0;
    return `Essencial · ${count}/${target} sem`;
  }
  return 'Essencial · Diária';
}
