/**
 * Dados de EXEMPLO para os testes: uma pessoa que já usa o app (rotinas, remédios, cursos, projetos, contas).
 * O app em si nasce limpo (www/js/defaultState.js); o que falta aqui normalizeState completa.
 */
export const STORAGE_KEY = 'hollowos_v30_state';

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function exampleState() {
  const today = isoDaysAgo(0);
  return {
    version: '6.0',
    lastDate: today,
    ui: { themeId: 'dark-default' },
    tracker: {
      waterBlocks: 2,
      history: {
        [isoDaysAgo(2)]: { water: 5, sleep: 7.5, routines: 2, meds: 2, meals: 4, workout: false, study: true },
        [isoDaysAgo(1)]: { water: 6, sleep: 8, routines: 3, meds: 3, meals: 3, workout: false, study: true }
      }
    },
    routines: [
      {
        id: 'rt_manha',
        name: 'Manhã',
        reminderTime: '07:30',
        completedDate: null,
        tasks: [
          {
            id: 't_w1',
            title: 'Beber 500ml de água ao acordar',
            durationSec: 90,
            essential: true,
            done: false,
            syncType: 'water',
            syncTargetId: '',
            preTasks: [{ id: 'p1', text: 'Encher a garrafa', done: false }],
            subTasks: [{ id: 's1', text: 'Beber antes do café', done: false }]
          },
          {
            id: 't_bed',
            title: 'Arrumar a cama e abrir a janela',
            durationSec: 180,
            essential: false,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: []
          },
          {
            id: 't_sk1',
            title: 'Higiene & Skincare da manhã',
            durationSec: 240,
            essential: true,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: [
              { id: 's3', text: 'Limpeza facial', done: false },
              { id: 's4', text: 'Hidratante', done: false },
              { id: 's5', text: 'Protetor solar', done: false }
            ]
          },
          {
            id: 't_med1',
            title: 'Tomar medicação / suplementos da manhã',
            durationSec: 60,
            essential: true,
            done: false,
            syncType: 'health',
            syncTargetId: 'm_eu1',
            preTasks: [],
            subTasks: []
          },
          {
            id: 't_bf',
            title: 'Café da manhã + Briefing do dia',
            durationSec: 600,
            essential: true,
            done: false,
            syncType: 'meal',
            syncTargetId: 'ml_1',
            preTasks: [],
            subTasks: [{ id: 's6', text: 'Ver resumo de notícias sem cair no scroll', done: false }]
          }
        ]
      },
      {
        id: 'rt_foco',
        name: 'Bloco de Foco',
        reminderTime: '14:00',
        completedDate: null,
        tasks: [
          {
            id: 't_es1',
            title: 'Preparar mesa (água + silenciar notificações)',
            durationSec: 180,
            essential: true,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: []
          },
          {
            id: 't_es2',
            title: 'Sessão principal de estudo ou trabalho profundo',
            durationSec: 1500,
            essential: true,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: [
              { id: 'se1', text: 'Registrar aulas concluídas na aba Estudos', done: false },
              { id: 'se2', text: 'Revisão ativa / flashcards (10 min)', done: false }
            ]
          }
        ]
      },
      {
        id: 'rt_noite',
        name: 'Noite',
        reminderTime: '21:30',
        completedDate: null,
        tasks: [
          {
            id: 't_no1',
            title: 'Banho + Skincare noturno',
            durationSec: 600,
            essential: true,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: []
          },
          {
            id: 't_no2',
            title: 'Separar roupa e itens do dia seguinte',
            durationSec: 240,
            essential: false,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: []
          },
          {
            id: 't_no3',
            title: 'Registro rápido no Diário',
            durationSec: 360,
            essential: false,
            done: false,
            syncType: '',
            syncTargetId: '',
            preTasks: [],
            subTasks: []
          }
        ]
      }
    ],
    healthGroups: [
      {
        id: 'hg_meds',
        name: 'Medicação',
        items: [
          { id: 'm_eu1', name: 'Remédio diário (manhã)', dose: '1 cp', timeHint: '08:00', taken: false, takenAt: null },
          { id: 'm_eu2', name: 'Remédio diário (noite)', dose: '1 cp', timeHint: '21:00', taken: false, takenAt: null }
        ]
      },
      {
        id: 'hg_sup',
        name: 'Suplementos',
        items: [
          { id: 'm_s1', name: 'Creatina', dose: '5g', timeHint: '12:30', taken: false, takenAt: null },
          { id: 'm_s2', name: 'Ômega 3 + Vitamina D', dose: '2 caps', timeHint: '12:30', taken: false, takenAt: null }
        ]
      },
      {
        id: 'hg_fam',
        name: 'Família / Cuidados',
        items: [
          { id: 'm_f1', name: 'Lembrete de cuidado diário', dose: '1x', timeHint: '20:00', taken: false, takenAt: null }
        ]
      }
    ],
    radar: [
      { id: 'rad_cabelo', name: 'Lavar cabelo', category: 'Beleza', intervalDays: 2, history: [isoDaysAgo(4), isoDaysAgo(2)] },
      { id: 'rad_pessoal', name: 'Cortar unhas / cuidados pessoais', category: 'Beleza', intervalDays: 10, history: [isoDaysAgo(8)] },
      { id: 'rad_quarto', name: 'Limpar quarto e mesa', category: 'Casa', intervalDays: 7, history: [isoDaysAgo(6)] },
      { id: 'rad_lencol', name: 'Trocar lençol e fronha', category: 'Casa', intervalDays: 7, history: [isoDaysAgo(8)] },
      { id: 'rad_pet1', name: 'Higiene / cuidados do pet', category: 'Pets', intervalDays: 1, history: [isoDaysAgo(1)] },
      { id: 'rad_pet2', name: 'Repor ração e itens do pet', category: 'Pets', intervalDays: 25, history: [isoDaysAgo(18)] }
    ],
    news: {
      items: [
        {
          id: 'br1',
          category: 'TI & IA',
          title: 'Resumo do dia sem scroll infinito',
          summary: 'Defina sua cidade acima para clima completo, eventos do dia e briefing automático às 06:00. Clique em "Fixar" em qualquer manchete para salvá-la aqui.',
          url: ''
        }
      ]
    },
    diet: {
      combos: [
        {
          id: 'cb_cafe1',
          name: 'Ovos mexidos + Pão + Café',
          category: 'cafe',
          kcal: 380,
          proteinG: 22,
          prepNote: 'Fazer na hora em 5 min com pouco azeite.',
          ingredients: [
            { name: 'Ovos', qty: 3, unit: 'un', batch: false },
            { name: 'Pão integral', qty: 2, unit: 'fatias', batch: false },
            { name: 'Café coado', qty: 200, unit: 'ml', batch: false }
          ]
        },
        {
          id: 'cb_cafe2',
          name: 'Iogurte + Aveia + Banana + Mel',
          category: 'cafe',
          kcal: 340,
          proteinG: 15,
          prepNote: 'Pronto em 2 min; ótimo para dias corridos.',
          ingredients: [
            { name: 'Iogurte natural', qty: 170, unit: 'g', batch: false },
            { name: 'Aveia em flocos', qty: 40, unit: 'g', batch: false },
            { name: 'Banana', qty: 1, unit: 'un', batch: false }
          ]
        },
        {
          id: 'cb_princ1',
          name: 'Frango grelhado + Arroz + Feijão + Brócolis',
          category: 'principal',
          kcal: 540,
          proteinG: 48,
          prepNote: 'Pode cozinhar arroz, feijão e frango em lote para a semana.',
          ingredients: [
            { name: 'Peito de frango', qty: 150, unit: 'g', batch: true },
            { name: 'Arroz branco', qty: 130, unit: 'g', batch: true },
            { name: 'Feijão cozido', qty: 100, unit: 'g', batch: true },
            { name: 'Brócolis / legumes', qty: 80, unit: 'g', batch: true }
          ]
        },
        {
          id: 'cb_princ2',
          name: 'Patinho moído + Purê de batata + Legumes',
          category: 'principal',
          kcal: 520,
          proteinG: 44,
          prepNote: 'Refogar o patinho bem soltinho com alho e cebola.',
          ingredients: [
            { name: 'Patinho moído', qty: 140, unit: 'g', batch: true },
            { name: 'Batata inglesa', qty: 180, unit: 'g', batch: true },
            { name: 'Legumes variados', qty: 90, unit: 'g', batch: true }
          ]
        },
        {
          id: 'cb_lanche1',
          name: 'Sanduíche natural de queijo + Fruta',
          category: 'lanche',
          kcal: 320,
          proteinG: 20,
          prepNote: 'Leve e fácil de levar para o trabalho ou pré-treino.',
          ingredients: [
            { name: 'Pão integral', qty: 2, unit: 'fatias', batch: false },
            { name: 'Queijo minas / ricota', qty: 40, unit: 'g', batch: false },
            { name: 'Maçã ou banana', qty: 1, unit: 'un', batch: false }
          ]
        },
        {
          id: 'cb_lanche2',
          name: 'Vitamina de Banana + Aveia + Leite/Whey',
          category: 'lanche',
          kcal: 350,
          proteinG: 26,
          prepNote: 'Bater tudo por 30s; excelente pré ou pós-treino.',
          ingredients: [
            { name: 'Leite ou bebida vegetal', qty: 250, unit: 'ml', batch: false },
            { name: 'Banana', qty: 1, unit: 'un', batch: false },
            { name: 'Aveia em flocos', qty: 30, unit: 'g', batch: false },
            { name: 'Whey / proteína (opcional)', qty: 30, unit: 'g', batch: false }
          ]
        }
      ],
      weekPlan: {
        Seg: { cafe: 'cb_cafe1', almoco: 'cb_princ1', lanche: 'cb_lanche1', jantar: 'cb_princ2' },
        Ter: { cafe: 'cb_cafe2', almoco: 'cb_princ1', lanche: 'cb_lanche2', jantar: 'cb_princ2' },
        Qua: { cafe: 'cb_cafe1', almoco: 'cb_princ1', lanche: 'cb_lanche1', jantar: 'cb_princ2' },
        Qui: { cafe: 'cb_cafe2', almoco: 'cb_princ1', lanche: 'cb_lanche2', jantar: 'cb_princ2' },
        Sex: { cafe: 'cb_cafe1', almoco: 'cb_princ1', lanche: 'cb_lanche1', jantar: 'cb_princ2' },
        Sáb: { cafe: 'cb_cafe2', almoco: '', lanche: 'cb_lanche2', jantar: '' },
        Dom: { cafe: 'cb_cafe1', almoco: '', lanche: '', jantar: '' }
      },
      shoppingManual: [
        { id: 'sm1', text: 'Azeite, alho, cebola e temperos secos', done: false }
      ]
    },
    courses: [
      {
        id: 'crs_1',
        name: 'Curso Preparatório / Trilha Principal',
        category: 'Concurso / Carreira',
        schedule: 'Diário · 1h30',
        driveUrl: '',
        platformUrl: '',
        notes: 'Foco em completar uma aula por dia e revisar com exercícios.',
        subjects: [
          { id: 'sub_1', name: 'Língua Portuguesa', completedLessons: 8, totalLessons: 20, driveUrl: '', notes: 'Interpretação e gramática' },
          { id: 'sub_2', name: 'Raciocínio Lógico', completedLessons: 5, totalLessons: 15, driveUrl: '', notes: 'Proposições e tabelas-verdade' },
          { id: 'sub_3', name: 'Informática / Tecnologia', completedLessons: 12, totalLessons: 12, driveUrl: '', notes: 'Dominada — manter revisões' }
        ]
      },
      {
        id: 'crs_2',
        name: 'Idioma (Conversação & Gramática)',
        category: 'Idiomas',
        schedule: '4x por semana',
        driveUrl: '',
        platformUrl: '',
        notes: 'Combinar aulas + revisão diária de vocabulário.',
        subjects: [
          { id: 'sub_4', name: 'Módulo 1 — Fundamentos', completedLessons: 10, totalLessons: 10, driveUrl: '', notes: '' },
          { id: 'sub_5', name: 'Módulo 2 — Estruturas Intermediárias', completedLessons: 4, totalLessons: 16, driveUrl: '', notes: '' }
        ]
      }
    ],
    extraStudies: [
      { id: 'xe1', title: 'Revisão de questões erradas da semana', tag: 'Revisão', url: '', done: false },
      { id: 'xe2', title: 'Prática de escuta / shadowing (15 min)', tag: 'Idiomas', url: '', done: false }
    ],
    hobbies: [
      {
        id: 'hb1',
        name: 'Instrumento Musical',
        status: 'Ativo',
        weeklyGoal: 4,
        totalMinutes: 210,
        practiceDates: [isoDaysAgo(3), isoDaysAgo(1)],
        currentFocus: 'Troca limpa de acordes e ritmo constante com metrônomo',
        driveUrl: '',
        resourcesUrl: '',
        note: '15 min bem feitos valem mais que 2h uma vez por mês'
      },
      {
        id: 'hb2',
        name: 'Desenho / Ilustração',
        status: 'Leve',
        weeklyGoal: 3,
        totalMinutes: 120,
        practiceDates: [isoDaysAgo(2)],
        currentFocus: 'Formas básicas, perspectiva e gestual rápido (5 min)',
        driveUrl: '',
        resourcesUrl: '',
        note: 'Sem perfeccionismo — foco em constância'
      },
      {
        id: 'hb3',
        name: 'Arte Marcial / Dança',
        status: 'Em espera',
        weeklyGoal: 2,
        totalMinutes: 0,
        practiceDates: [],
        currentFocus: 'Definir turma ou rotina básica em casa',
        driveUrl: '',
        resourcesUrl: '',
        note: 'Ativar quando estabilizar a agenda'
      }
    ],
    workout: {
      weekSchedule: {
        Seg: { loc: 'academia', splitId: 'sp_ac_a' },
        Ter: { loc: 'academia', splitId: 'sp_ac_b' },
        Qua: { loc: 'academia', splitId: 'sp_ac_c' },
        Qui: { loc: 'off', splitId: '' },
        Sex: { loc: 'academia', splitId: 'sp_ac_a' },
        Sab: { loc: 'praca', splitId: 'sp_pr_a' },
        Dom: { loc: 'off', splitId: '' }
      }
    },
    diary: [
      {
        id: 'd1',
        book: 'noite',
        title: 'Bem-vindo ao HollowOS',
        mood: 'Inspirado',
        tags: ['sistema', 'começo'],
        favorite: true,
        content: 'Clique em qualquer página para ler em tela cheia, organize com cadernos editáveis, tags, favoritos e acompanhe o Mapa de Humor dos últimos 30 dias.',
        date: today,
        updatedAt: today
      }
    ],
    projects: [
      {
        id: 'prj_cnh',
        name: 'Tirar a CNH',
        category: 'Pessoal',
        status: 'Ativo',
        deadline: '',
        goal: 'Concluir todo o processo sem esquecer prazos, taxas e aulas.',
        notes: 'Anotar contatos da autoescola e datas das provas aqui.',
        driveUrl: '',
        milestones: [
          {
            id: 'ms_1',
            title: '1. Documentação e Exames',
            tasks: [
              { id: 'pt_1', text: 'Pesquisar e escolher autoescola', done: true, priority: 'Alta' },
              { id: 'pt_2', text: 'Fazer exame médico e psicotécnico', done: false, priority: 'Alta' }
            ]
          },
          {
            id: 'ms_2',
            title: '2. Aulas Teóricas e Prova',
            tasks: [
              { id: 'pt_3', text: 'Completar carga horária teórica', done: false, priority: 'Média' },
              { id: 'pt_4', text: 'Fazer 5 simulados acima de 80%', done: false, priority: 'Média' },
              { id: 'pt_5', text: 'Realizar prova teórica do Detran', done: false, priority: 'Alta' }
            ]
          },
          {
            id: 'ms_3',
            title: '3. Aulas Práticas e Exame Final',
            tasks: [
              { id: 'pt_6', text: 'Agendar e concluir aulas práticas', done: false, priority: 'Média' },
              { id: 'pt_7', text: 'Prova prática de direção', done: false, priority: 'Alta' }
            ]
          }
        ],
        budget: [
          { id: 'pb_1', item: 'Taxas Detran + Exames', estimated: 450, paid: 0, done: false },
          { id: 'pb_2', item: 'Autoescola (pacote)', estimated: 1800, paid: 0, done: false }
        ]
      },
      {
        id: 'prj_saude',
        name: 'Check-up & Saúde em Dia',
        category: 'Saúde',
        status: 'Ativo',
        deadline: '',
        goal: 'Colocar exames, consultas e hábitos preventivos em ordem.',
        notes: '',
        driveUrl: '',
        milestones: [
          {
            id: 'ms_s1',
            title: '1. Consultas Iniciais',
            tasks: [
              { id: 'pt_s1', text: 'Agendar clínico geral e pedir exames de sangue', done: false, priority: 'Alta' },
              { id: 'pt_s2', text: 'Agendar dentista (limpeza semestral)', done: false, priority: 'Média' }
            ]
          }
        ],
        budget: [
          { id: 'pb_s1', item: 'Consultas / Coparticipação', estimated: 250, paid: 0, done: false }
        ]
      },
      {
        id: 'prj_casa',
        name: 'Organizar Casa & Itens do Pet',
        category: 'Casa / Pets',
        status: 'Planejando',
        deadline: '',
        goal: 'Listar melhorias da casa e compras essenciais sem impulso.',
        notes: '',
        driveUrl: '',
        milestones: [
          {
            id: 'ms_c1',
            title: '1. Levantamento e Pesquisa de Preços',
            tasks: [
              { id: 'pt_c1', text: 'Listar itens essenciais do quarto/escritório', done: false, priority: 'Média' },
              { id: 'pt_c2', text: 'Comparar preços de acessórios do pet', done: false, priority: 'Baixa' }
            ]
          }
        ],
        budget: [
          { id: 'pb_c1', item: 'Organizadores de mesa', estimated: 120, paid: 0, done: false },
          { id: 'pb_c2', item: 'Acessórios de enriquecimento do pet', estimated: 150, paid: 0, done: false }
        ]
      }
    ],
    inbox: [
      { id: 'in1', text: 'Separar documentos para resolver pendência da semana', tag: 'Pessoal', priority: 'Alta', done: false },
      { id: 'in2', text: 'Pesquisar preço de item para casa', tag: 'Casa', priority: 'Média', done: false }
    ],
    ideaBank: [
      {
        id: 'ct1',
        title: 'Ideia de post, vídeo ou projeto criativo',
        stage: 'Ideia',
        category: 'Conteúdo',
        notes: 'Anote aqui tópicos, roteiros rápidos ou referências para desenvolver depois.',
        url: ''
      }
    ],
    vida: {
      selfKnowledge: [
        {
          id: 'sk_mantra',
          kind: 'mantra',
          title: 'Mantra da Fase Atual',
          color: '#40eac4',
          content: 'Consistência imperfeita vence perfeição paralisada. Um passo pequeno por vez já muda a direção.',
          tags: [],
          leftLabel: '',
          leftItems: [],
          rightLabel: '',
          rightItems: []
        },
        {
          id: 'sk_valores',
          kind: 'chips',
          title: 'Meus Valores Fundamentais',
          color: '#38bdf8',
          content: 'O que importa de verdade na hora de tomar decisões difíceis.',
          tags: ['Autonomia', 'Curiosidade', 'Saúde', 'Honestidade', 'Criatividade', 'Presença'],
          leftLabel: '',
          leftItems: [],
          rightLabel: '',
          rightItems: []
        },
        {
          id: 'sk_energia',
          kind: 'split',
          title: 'Manual de Mim Mesmo (Energia)',
          color: '#4ade80',
          content: '',
          tags: [],
          leftLabel: 'O que me recarrega',
          leftItems: ['Caminhada ou treino com música boa', 'Criar algo sem pressão', 'Silêncio / pausas curtas sem tela', 'Conversa profunda com quem importa'],
          rightLabel: 'O que drena minha energia',
          rightItems: ['Scroll infinito ao acordar', 'Muitas abas e decisões sem lista', 'Dormir tarde sem desligar a mente', 'Cobrança perfeccionista']
        },
        {
          id: 'sk_gatilhos',
          kind: 'split',
          title: 'Gatilhos TDAH & Plano de Resgate',
          color: '#f59e0b',
          content: '',
          tags: [],
          leftLabel: 'Quando travo ou procrastino',
          leftItems: ['Tarefa parece grande demais', 'Ambiente bagunçado ou barulhento', 'Fome / sede ignorada'],
          rightLabel: 'O que destrava rápido',
          rightItems: ['Quebrar em 1 micro-passo de 5 min', 'Ativar Modo Lite + Lo-fi', 'Beber água e fazer 3 respirações fundas']
        },
        {
          id: 'sk_forcas',
          kind: 'chips',
          title: 'Forças, Talentos & Curiosidades',
          color: '#a855f7',
          content: 'Coisas em que sou naturalmente bom ou que me dão hiperfoco positivo.',
          tags: ['Resolver problemas', 'Aprender visualmente', 'Estética & Design', 'Liderança gentil'],
          leftLabel: '',
          leftItems: [],
          rightLabel: '',
          rightItems: []
        }
      ],
      events: [
        {
          id: 'ev_1',
          title: 'Café especial + Caminhada no parque',
          occasion: 'Encontro',
          type: 'Passeio',
          date: '',
          time: '15:30',
          status: 'Planejando',
          placeName: 'Escolher cafeteria bem avaliada',
          address: '',
          mapsUrl: '',
          linkUrl: '',
          imageUrl: '',
          budget: 100,
          notes: 'Checar a previsão do tempo para a data e manter uma opção coberta de Plano B.',
          checklist: [
            { id: 'ec1', text: 'Confirmar horário de funcionamento no Maps', done: false },
            { id: 'ec2', text: 'Definir transporte / estacionamento', done: false },
            { id: 'ec3', text: 'Separar Plano B caso chova', done: false }
          ]
        },
        {
          id: 'ev_2',
          title: 'Ideia de presente memorável (Aniversário / Data especial)',
          occasion: 'Presente',
          type: 'Presente',
          date: '',
          time: '',
          status: 'Ideia',
          placeName: '',
          address: '',
          mapsUrl: '',
          linkUrl: '',
          imageUrl: '',
          budget: 150,
          notes: 'Anotar pistas que a pessoa mencionou nas conversas + link do produto.',
          checklist: [
            { id: 'ec4', text: 'Pesquisar e salvar link da loja', done: false },
            { id: 'ec5', text: 'Comprar com antecedência e incluir cartão escrito à mão', done: false }
          ]
        }
      ],
      mediaItems: [
        {
          id: 'mi_1',
          type: 'Livro',
          title: 'Hábitos Atômicos',
          status: 'Consumindo',
          progress: 4,
          total: 20,
          unit: 'cap',
          rating: 9,
          coverUrl: 'https://covers.openlibrary.org/b/isbn/9780735211292-M.jpg',
          url: '',
          source: 'manual',
          notes: 'Use o botão "+ Adicionar / Buscar" para puxar capas reais de livros, animes, mangás e séries.'
        },
        {
          id: 'mi_2',
          type: 'Filme',
          title: 'Duna: Parte Dois',
          status: 'Na fila',
          progress: 0,
          total: 1,
          unit: 'filme',
          rating: 0,
          coverUrl: '',
          url: '',
          source: 'manual',
          notes: ''
        }
      ]
    },
    subs: [
      { id: 'sb1', name: 'Plataforma de Cursos', price: 89.90, day: 10, category: 'Educação', using: true },
      { id: 'sb2', name: 'Música / Streaming', price: 19.90, day: 15, category: 'Entretenimento', using: true }
    ]
  };
}
