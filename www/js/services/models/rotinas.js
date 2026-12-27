/** Modelos de rotina: um toque cria, e tudo dá para mudar depois. Passo = [nome, minutos, essencial no modo Lite]. */
export const ROUTINE_MODELS = [
  { name: 'Manhã leve', ico: 'sun', time: '07:00', steps: [['Beber água', 1, 1], ['Abrir a janela', 1], ['Escovar os dentes', 3, 1], ['Tomar café', 15, 1], ['Ver o dia no app', 2]] },
  { name: 'Sair de casa', ico: 'layers', time: '08:00', steps: [['Chaves, carteira e celular', 1, 1], ['Garrafa de água', 1], ['Conferir gás e luzes', 2, 1], ['Mochila', 3]] },
  { name: 'Começar a trabalhar', ico: 'target', time: '09:00', steps: [['Escolher uma tarefa', 2, 1], ['Mesa livre', 3], ['Celular longe', 1, 1], ['25 min de foco', 25, 1]] },
  { name: 'Voltar para casa', ico: 'coffee', time: '18:00', steps: [['Guardar as coisas no lugar', 3, 1], ['Trocar de roupa', 3], ['Lanche e água', 10, 1], ['10 min sem tela', 10]] },
  { name: 'Arrumar em 15 min', ico: 'sparkles', time: '19:00', steps: [['Louça', 6, 1], ['Lixo', 2, 1], ['Roupas no cesto', 2], ['Superfícies', 5]] },
  { name: 'Noite tranquila', ico: 'moon', time: '22:00', steps: [['Separar a roupa de amanhã', 3], ['Escovar os dentes', 3, 1], ['Celular longe da cama', 1, 1], ['Luz baixa e respirar', 5]] }
];
export const modelMinutes = (m) => m.steps.reduce((n, s) => n + s[1], 0);

export function buildRoutine(model, makeId) {
  return {
    id: makeId('rt'), name: model.name, icon: model.ico, reminderTime: model.time, completedDate: null,
    tasks: model.steps.map(([title, min, essential]) => ({
      id: makeId('t'), title, durationSec: min * 60, essential: !!essential, done: false,
      syncType: '', syncTargetId: '', preTasks: [], subTasks: []
    }))
  };
}
