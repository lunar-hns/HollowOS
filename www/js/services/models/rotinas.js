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
