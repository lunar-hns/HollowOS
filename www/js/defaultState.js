import { todayISO, isoDaysAgo } from './utils.js';

/**
 * Estado inicial universal do HollowOS v3.0 (pronto para qualquer pessoa usar).
 * Inclui treinos pré-montados nos 3 ambientes (Academia, Casa e Praça) inspirados
 * na metodologia PPL/UL de hipertrofia do Laércio Refundini.
 */
export function createDefaultState() {
  const today = todayISO();

  return {
    version: '3.0',
    updatedAt: new Date().toISOString(),
    lastDate: today,
    activeTab: '01',
    subTabs: {
      routine: 'hoje',
      diet: 'today',
      studies: 'cursos',
      workout: 'treinar',
      diary: 'noite',
      projects: 'ativos',
      vida: 'eventos'
    },
    ui: {
      accent: 'aqua',
      animations: true,
      activeRoutineId: 'rt_manha',
      lowBattery: false,
      autoTimer: true,
      radarFilter: 'Todos',
      activeWorkoutLoc: 'academia',
      activeSplitIds: {
        academia: 'sp_ac_push',
        casa: 'sp_ca_push',
        praca: 'sp_pr_push'
      },
      activeCourseId: '',
      activeProjectId: '',
      projectFilter: 'Ativo',
      inboxFilter: 'Todos',
      diaryMoodFilter: 'Todos',
      diaryTagFilter: 'Todas',
      diaryFavOnly: false,
      diarySearch: '',
      shelfTypeFilter: 'Todos',
      shelfStatusFilter: 'Todos',
      eventFilter: 'Todos',
      expandedTasks: {}
    },
    driveClientId: '',
    driveAutoSync: false,
    driveLastSync: null,
    geminiApiKey: '',
    userCity: '',

    /* -------------------- TRACKER DIÁRIO & HISTÓRICO -------------------- */
    tracker: {
      waterBlocks: 2, // 0..6 (cada bloco = 500ml)
      workoutDoneDate: null,
      history: {
        [isoDaysAgo(2)]: { water: 5, routines: 2, meds: 2, meals: 4, workout: true, study: true },
        [isoDaysAgo(1)]: { water: 6, routines: 3, meds: 3, meals: 3, workout: false, study: true }
      }
    },

    /* -------------------- ABA 01: ROTINAS -------------------- */
    routines: [
      {
        id: 'rt_manha',
        name: 'Manhã',
        emoji: '🌅',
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
        emoji: '📚',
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
        emoji: '🌙',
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

    /* -------------------- ABA 01: SAÚDE, RADAR & NOTÍCIAS -------------------- */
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
          { id: 'm_f1', name: 'Lembrar cuidado recorrente (opcional)', dose: '1x', timeHint: '20:00', taken: false, takenAt: null }
        ]
      }
    ],
    radar: [
      { id: 'rad_cabelo', name: 'Lavar cabelo', category: 'Beleza', intervalDays: 2, history: [isoDaysAgo(4), isoDaysAgo(2)] },
      { id: 'rad_pessoal', name: 'Cortar unhas / cuidados pessoais', category: 'Beleza', intervalDays: 10, history: [isoDaysAgo(8)] },
      { id: 'rad_quarto', name: 'Limpar quarto e mesa', category: 'Casa', intervalDays: 7, history: [isoDaysAgo(6)] },
      { id: 'rad_lencol', name: 'Trocar lençol e fronha', category: 'Casa', intervalDays: 7, history: [isoDaysAgo(8)] },
      { id: 'rad_pet1', name: 'Higiene / caixa de areia do pet', category: 'Pets', intervalDays: 1, history: [isoDaysAgo(1)] },
      { id: 'rad_pet2', name: 'Repor ração e itens do pet', category: 'Pets', intervalDays: 25, history: [isoDaysAgo(18)] }
    ],
    news: {
      selectedCategories: ['TI & IA', 'Games', 'Cultura Pop & Fofocas', 'Política & Economia', 'Clima', 'Sua Cidade'],
      customCategories: [],
      lastSummary: '',
      lastSummaryDate: '',
      items: [
        {
          id: 'br1',
          category: 'TI & IA',
          title: 'Resumo do dia sem scroll infinito',
          summary: 'Clique em "Abrir Resumo no Gemini" acima para gerar o apanhado diário das categorias escolhidas e ter sempre assunto atualizado.',
          url: ''
        }
      ]
    },

    /* -------------------- ABA 02: DIETA & PREPARO SEMANAL -------------------- */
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
          name: 'Sanduíche natural de frango ou queijo + Fruta',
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
      meals: [
        { id: 'ml_1', slotKey: 'cafe', name: 'Café da Manhã', time: '07:30', customDesc: '', done: false, doneAt: null },
        { id: 'ml_2', slotKey: 'almoco', name: 'Almoço', time: '12:30', customDesc: '', done: false, doneAt: null },
        { id: 'ml_3', slotKey: 'lanche', name: 'Lanche da Tarde', time: '16:30', customDesc: '', done: false, doneAt: null },
        { id: 'ml_4', slotKey: 'jantar', name: 'Jantar', time: '20:30', customDesc: '', done: false, doneAt: null }
      ],
      shoppingManual: [
        { id: 'sm1', text: 'Azeite, alho, cebola e temperos secos', done: false }
      ],
      shoppingAutoDone: {},
      prepSteps: [
        {
          id: 'ps1',
          title: 'Deixar feijão de molho e cozinhar na pressão',
          durationSec: 1800,
          done: false,
          preTasks: [],
          subTasks: [{ id: 'pss1', text: 'Temperar com alho e louro', done: false }]
        },
        { id: 'ps2', title: 'Cozinhar arroz e batatas da semana', durationSec: 1200, done: false, preTasks: [], subTasks: [] },
        { id: 'ps3', title: 'Temperar e grelhar/refogar proteínas', durationSec: 1500, done: false, preTasks: [], subTasks: [] },
        { id: 'ps4', title: 'Cozinhar legumes no vapor e higienizar frutas', durationSec: 900, done: false, preTasks: [], subTasks: [] }
      ]
    },

    /* -------------------- ABA 03: ESTUDOS & HABILIDADES -------------------- */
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

    /* -------------------- ABA 04: TREINO (MENTE + ALONGAMENTO + LOCAIS LAÉRCIO) -------------------- */
    workout: {
      mind: {
        meditationLinks: [
          { id: 'med_1', title: 'Meditação Guiada — Foco e Presença (10 min)', url: 'https://www.youtube.com/results?search_query=meditacao+guiada+foco+10+minutos', durationMin: 10 },
          { id: 'med_2', title: 'Mindfulness para Ansiedade e Clareza Mental', url: 'https://www.youtube.com/results?search_query=mindfulness+guiado+ansiedade+portugues', durationMin: 10 }
        ],
        hypnosisLinks: [
          { id: 'hyp_1', title: 'Auto-hipnose para Foco, Disciplina e Energia', url: 'https://www.youtube.com/results?search_query=auto+hipnose+foco+disciplina+portugues', durationMin: 15 },
          { id: 'hyp_2', title: 'Relaxamento Profundo / Hipnose Guiada', url: 'https://www.youtube.com/results?search_query=hipnose+guiada+relaxamento+profundo', durationMin: 15 }
        ],
        breathingPatterns: [
          { id: 'br_box', name: 'Box Breathing (4-4-4-4)', desc: 'Equilíbrio mental e foco imediato (técnica usada por atletas e Navy SEALs).', inhale: 4, hold1: 4, exhale: 4, hold2: 4, cycles: 6 },
          { id: 'br_478', name: 'Respiração 4-7-8', desc: 'Ativa o sistema parassimpático para reduzir ansiedade e tensão.', inhale: 4, hold1: 7, exhale: 8, hold2: 0, cycles: 5 },
          { id: 'br_sigh', name: 'Suspiro Fisiológico', desc: 'Inspire fundo + puxe um pouco mais no topo e solte bem devagar. Alívio rápido.', inhale: 4, hold1: 1, exhale: 7, hold2: 1, cycles: 6 },
          { id: 'br_coh', name: 'Coerência Cardíaca (5-5)', desc: 'Ritmo contínuo e suave para clareza antes de treinar ou estudar.', inhale: 5, hold1: 0, exhale: 5, hold2: 0, cycles: 8 }
        ]
      },
      stretching: {
        routines: [
          {
            id: 'str_din',
            name: 'Mobilidade Dinâmica (Pré-Treino Geral)',
            items: [
              { id: 'si1', name: 'Rotação de ombros e braços', durationSec: 45, note: 'Círculos amplos para frente e para trás, sem pressa.', demoKey: 'stretch', mediaUrl: '' },
              { id: 'si2', name: 'Rotação torácica (Gato-Camelo / Open Book)', durationSec: 60, note: 'Mobilize a coluna torácica acompanhando a respiração.', demoKey: 'stretch', mediaUrl: '' },
              { id: 'si3', name: 'Mobilidade de quadril (90/90 ou Avanço)', durationSec: 60, note: 'Abra o peito e empurre o quadril levemente à frente.', demoKey: 'stretch', mediaUrl: '' },
              { id: 'si4', name: 'Agachamento profundo de mobilidade', durationSec: 45, note: 'Mantenha calcanhares no chão e empurre os joelhos para fora.', demoKey: 'squat', mediaUrl: '' }
            ]
          },
          {
            id: 'str_pos',
            name: 'Alongamento Completo (Relaxamento)',
            items: [
              { id: 'si5', name: 'Alongamento de peitoral na parede', durationSec: 45, note: 'Braço a 90° apoiado, gire o tronco suavemente.', demoKey: 'stretch', mediaUrl: '' },
              { id: 'si6', name: 'Alongamento de posterior de coxa', durationSec: 60, note: 'Coluna alinhada, incline o tronco a partir do quadril.', demoKey: 'hinge', mediaUrl: '' },
              { id: 'si7', name: 'Postura da criança (Lombar e Dorsal)', durationSec: 60, note: 'Respire fundo expandindo as costelas.', demoKey: 'core', mediaUrl: '' }
            ]
          }
        ],
        playlists: [
          { id: 'spl_1', title: 'Alongamento & Mobilidade Pré-Treino (10 min)', url: 'https://www.youtube.com/results?search_query=alongamento+dinamico+mobilidade+pre+treino+10+minutos', durationMin: 10 },
          { id: 'spl_2', title: 'Mobilidade Completa de Corpo Todo (Laércio / Yoga)', url: 'https://www.youtube.com/results?search_query=mobilidade+articular+completa+laercio+refundini', durationMin: 12 }
        ]
      },
      locations: {
        academia: {
          label: 'Academia',
          splits: [
            {
              id: 'sp_ac_push',
              name: 'Push (Empurrar)',
              exercises: [
                { id: 'ex_ac1', name: 'Supino Inclinado com Halteres', sets: 4, reps: '8-12', restSec: 90, note: 'Banco 30°, escápulas retraídas, descida controlada de 2–3s.', load: '20kg', demoKey: 'push', mediaUrl: '', history: [] },
                { id: 'ex_ac2', name: 'Supino Reto (Barra ou Máquina)', sets: 3, reps: '8-10', restSec: 90, note: 'Amplitude completa sem quicar no peito.', load: '25kg', demoKey: 'push', mediaUrl: '', history: [] },
                { id: 'ex_ac3', name: 'Crossover Polia Alta / Crucifixo', sets: 3, reps: '12-15', restSec: 60, note: 'Foco em pico de contração do peitoral.', load: '15kg', demoKey: 'push', mediaUrl: '', history: [] },
                { id: 'ex_ac4', name: 'Desenvolvimento com Halteres', sets: 3, reps: '8-12', restSec: 90, note: 'Cotovelos levemente à frente do tronco (plano escapular).', load: '14kg', demoKey: 'shoulder', mediaUrl: '', history: [] },
                { id: 'ex_ac5', name: 'Elevação Lateral', sets: 4, reps: '12-15', restSec: 60, note: 'Subir até linha dos ombros sem jogar o tronco.', load: '8kg', demoKey: 'shoulder', mediaUrl: '', history: [] },
                { id: 'ex_ac6', name: 'Tríceps Pulley Corda', sets: 3, reps: '10-15', restSec: 60, note: 'Cotovelos fixos, abrir a corda no final.', load: '25kg', demoKey: 'curl', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ac_pull',
              name: 'Pull (Puxar)',
              exercises: [
                { id: 'ex_ac7', name: 'Puxada Frente Aberta (Pulley)', sets: 4, reps: '8-12', restSec: 90, note: 'Deprimir escápulas antes de puxar até o alto do peito.', load: '45kg', demoKey: 'pull', mediaUrl: '', history: [] },
                { id: 'ex_ac8', name: 'Remada Curvada ou Máquina Articulada', sets: 4, reps: '8-10', restSec: 90, note: 'Coluna neutra, esmagar o meio das costas.', load: '40kg', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_ac9', name: 'Remada Baixa Triângulo', sets: 3, reps: '10-12', restSec: 75, note: 'Alongar bem na frente sem perder a postura.', load: '40kg', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_ac10', name: 'Crucifixo Inverso / Face Pull', sets: 3, reps: '12-15', restSec: 60, note: 'Foco em deltoide posterior e saúde dos ombros.', load: '15kg', demoKey: 'shoulder', mediaUrl: '', history: [] },
                { id: 'ex_ac11', name: 'Rosca Direta Barra W ou Halteres', sets: 3, reps: '8-12', restSec: 60, note: 'Zero balanço de lombar, descida controlada.', load: '12kg', demoKey: 'curl', mediaUrl: '', history: [] },
                { id: 'ex_ac12', name: 'Rosca Martelo', sets: 3, reps: '10-12', restSec: 60, note: 'Foco em braquial e antebraço.', load: '12kg', demoKey: 'curl', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ac_legs',
              name: 'Legs (Pernas)',
              exercises: [
                { id: 'ex_ac13', name: 'Agachamento Livre ou Hack', sets: 4, reps: '6-10', restSec: 120, note: 'Bracing abdominal firme, descer o máximo com coluna neutra.', load: '60kg', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ac14', name: 'Leg Press 45°', sets: 3, reps: '10-12', restSec: 90, note: 'Não tirar o quadril do encosto no fundo do movimento.', load: '120kg', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ac15', name: 'Cadeira Extensora', sets: 3, reps: '12-15', restSec: 60, note: 'Segurar 1s no topo para máxima ativação do quadríceps.', load: '45kg', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ac16', name: 'Mesa ou Cadeira Flexora', sets: 4, reps: '10-12', restSec: 75, note: 'Quadril colado no banco, controle na volta.', load: '40kg', demoKey: 'hinge', mediaUrl: '', history: [] },
                { id: 'ex_ac17', name: 'Panturrilha em Pé / Sentado', sets: 4, reps: '12-15', restSec: 45, note: 'Pausa de 1s alongando embaixo e 1s contraindo em cima.', load: '40kg', demoKey: 'squat', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ac_upper',
              name: 'Upper (Superiores)',
              exercises: [
                { id: 'ex_ac18', name: 'Supino Inclinado', sets: 3, reps: '8-10', restSec: 90, note: 'Carga desafiadora próxima à falha.', load: '20kg', demoKey: 'push', mediaUrl: '', history: [] },
                { id: 'ex_ac19', name: 'Puxada Neutra / Barra Fixa', sets: 3, reps: '8-10', restSec: 90, note: 'Amplitude completa.', load: '45kg', demoKey: 'pull', mediaUrl: '', history: [] },
                { id: 'ex_ac20', name: 'Remada Unilateral (Serrote)', sets: 3, reps: '10-12', restSec: 75, note: 'Puxar em direção ao quadril.', load: '22kg', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_ac21', name: 'Elevação Lateral na Polia', sets: 3, reps: '12-15', restSec: 60, note: 'Tensão constante.', load: '8kg', demoKey: 'shoulder', mediaUrl: '', history: [] },
                { id: 'ex_ac22', name: 'Tríceps Testa + Rosca Inclinada', sets: 3, reps: '10-12', restSec: 60, note: 'Pode fazer em bi-set para otimizar tempo.', load: '10kg', demoKey: 'curl', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ac_lower',
              name: 'Lower (Inferiores)',
              exercises: [
                { id: 'ex_ac23', name: 'Stiff com Barra ou Halteres', sets: 4, reps: '8-10', restSec: 90, note: 'Barra rente às pernas, quadril para trás.', load: '40kg', demoKey: 'hinge', mediaUrl: '', history: [] },
                { id: 'ex_ac24', name: 'Agachamento Búlgaro', sets: 3, reps: '8-12', restSec: 90, note: 'Tronco levemente inclinado para ativar glúteos.', load: '12kg', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ac25', name: 'Cadeira Flexora', sets: 3, reps: '12-15', restSec: 60, note: 'Cadência controlada.', load: '40kg', demoKey: 'hinge', mediaUrl: '', history: [] },
                { id: 'ex_ac26', name: 'Prancha Abdominal / Infra', sets: 3, reps: '45-60s', restSec: 45, note: 'Core rígido sem deixar o quadril cair.', load: 'Peso corporal', demoKey: 'core', mediaUrl: '', history: [] }
              ]
            }
          ]
        },
        casa: {
          label: 'Casa',
          splits: [
            {
              id: 'sp_ca_push',
              name: 'Push Casa',
              exercises: [
                { id: 'ex_ca1', name: 'Flexão de Braço Tradicional', sets: 4, reps: '10-20', restSec: 75, note: 'Descida lenta de 3s para compensar falta de carga externa.', load: 'Peso corporal', demoKey: 'pushup', mediaUrl: '', history: [] },
                { id: 'ex_ca2', name: 'Flexão Declinada (Pés no Sofá/Cadeira)', sets: 3, reps: '8-15', restSec: 75, note: 'Ênfase em peitoral superior e ombros.', load: 'Peso corporal', demoKey: 'pushup', mediaUrl: '', history: [] },
                { id: 'ex_ca3', name: 'Flexão Pike (Quadril Alto)', sets: 3, reps: '8-12', restSec: 75, note: 'Simula desenvolvimento para deltoides.', load: 'Peso corporal', demoKey: 'shoulder', mediaUrl: '', history: [] },
                { id: 'ex_ca4', name: 'Mergulho no Banco / Cadeira (Tríceps)', sets: 3, reps: '12-15', restSec: 60, note: 'Desça com costas próximas ao apoio.', load: 'Peso corporal', demoKey: 'pushup', mediaUrl: '', history: [] },
                { id: 'ex_ca5', name: 'Elevação Lateral com Mochila/Garrafas', sets: 3, reps: '15-20', restSec: 45, note: 'Pausa no topo para maior tensão.', load: 'Mochila', demoKey: 'shoulder', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ca_pull',
              name: 'Pull Casa',
              exercises: [
                { id: 'ex_ca6', name: 'Remada Australiana sob Mesa Firme', sets: 4, reps: '8-15', restSec: 75, note: 'Verifique estabilidade da mesa; puxe o peito ao tampo.', load: 'Peso corporal', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_ca7', name: 'Remada com Lençol/Toalha na Porta', sets: 4, reps: '12-15', restSec: 60, note: 'Trave bem a porta (puxe do lado que fecha).', load: 'Peso corporal', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_ca8', name: 'Remada Unilateral com Mochila Pesada', sets: 3, reps: '12-15', restSec: 60, note: 'Encha com livros/garrafas e controle a descida.', load: 'Mochila', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_ca9', name: 'Superman / Y-T-W no Solo', sets: 3, reps: '12-15', restSec: 45, note: 'Fortalece posterior de ombro e paravertebrais.', load: 'Peso corporal', demoKey: 'core', mediaUrl: '', history: [] },
                { id: 'ex_ca10', name: 'Rosca Bíceps com Mochila', sets: 3, reps: '12-15', restSec: 60, note: 'Cotovelos fixos, 2s na subida e 3s na descida.', load: 'Mochila', demoKey: 'curl', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ca_legs',
              name: 'Legs & Core Casa',
              exercises: [
                { id: 'ex_ca11', name: 'Agachamento Livre Cadenciado (3-1-1)', sets: 4, reps: '15-20', restSec: 75, note: '3s descendo, 1s embaixo, sobe firme.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ca12', name: 'Agachamento Búlgaro (Pé no Sofá)', sets: 4, reps: '10-12', restSec: 75, note: 'Um dos melhores exercícios unilaterais em casa.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ca13', name: 'Elevação Pélvica Unilateral', sets: 3, reps: '12-15', restSec: 60, note: 'Contraia forte o glúteo por 1s no topo.', load: 'Peso corporal', demoKey: 'hinge', mediaUrl: '', history: [] },
                { id: 'ex_ca14', name: 'Panturrilha Unilateral no Degrau', sets: 4, reps: '15-20', restSec: 45, note: 'Alongamento máximo embaixo.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_ca15', name: 'Prancha Isométrica', sets: 3, reps: '45-60s', restSec: 45, note: 'Glúteos e abdômen contraídos.', load: 'Peso corporal', demoKey: 'core', mediaUrl: '', history: [] }
              ]
            }
          ]
        },
        praca: {
          label: 'Praça',
          splits: [
            {
              id: 'sp_pr_push',
              name: 'Push Praça',
              exercises: [
                { id: 'ex_pr1', name: 'Paralelas (Dips)', sets: 4, reps: '6-12', restSec: 90, note: 'Incline levemente o tronco à frente para mais peito; mais reto para tríceps.', load: 'Peso corporal', demoKey: 'pushup', mediaUrl: '', history: [] },
                { id: 'ex_pr2', name: 'Flexão Declinada no Banco', sets: 3, reps: '10-15', restSec: 75, note: 'Pés no banco, controle total na descida.', load: 'Peso corporal', demoKey: 'pushup', mediaUrl: '', history: [] },
                { id: 'ex_pr3', name: 'Flexão Diamante / Fechada', sets: 3, reps: '8-12', restSec: 75, note: 'Excelente sobrecarga de tríceps e miolo do peito.', load: 'Peso corporal', demoKey: 'pushup', mediaUrl: '', history: [] },
                { id: 'ex_pr4', name: 'Flexão Pike (Ombros)', sets: 3, reps: '8-12', restSec: 75, note: 'Cabeça descendo à frente da linha das mãos.', load: 'Peso corporal', demoKey: 'shoulder', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_pr_pull',
              name: 'Pull Praça',
              exercises: [
                { id: 'ex_pr5', name: 'Barra Fixa Pronada (Pull-up)', sets: 4, reps: '5-10', restSec: 120, note: 'Peito em direção à barra, sem dar tranco com as pernas.', load: 'Peso corporal', demoKey: 'pull', mediaUrl: '', history: [] },
                { id: 'ex_pr6', name: 'Barra Fixa Supinada (Chin-up)', sets: 3, reps: '6-12', restSec: 90, note: 'Ótimo estímulo de dorsais e bíceps.', load: 'Peso corporal', demoKey: 'pull', mediaUrl: '', history: [] },
                { id: 'ex_pr7', name: 'Remada Australiana na Barra Baixa', sets: 4, reps: '10-15', restSec: 75, note: 'Corpo reto como prancha, puxar o peito até a barra.', load: 'Peso corporal', demoKey: 'row', mediaUrl: '', history: [] },
                { id: 'ex_pr8', name: 'Elevação de Joelhos na Barra (Abs)', sets: 3, reps: '10-15', restSec: 60, note: 'Enrole a pelve para cima sem balançar.', load: 'Peso corporal', demoKey: 'core', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_pr_legs',
              name: 'Legs Praça',
              exercises: [
                { id: 'ex_pr9', name: 'Agachamento Búlgaro no Banco', sets: 4, reps: '10-12', restSec: 90, note: 'Controle na descida e explosão controlada na subida.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_pr10', name: 'Step-up (Subida no Banco)', sets: 3, reps: '12 cada', restSec: 75, note: 'Empurre o banco com o calcanhar sem impulsionar com o pé de baixo.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_pr11', name: 'Agachamento Pistol Assistido (no Poste)', sets: 3, reps: '6-10', restSec: 90, note: 'Use a barra vertical só para equilíbrio.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] },
                { id: 'ex_pr12', name: 'Panturrilha no Degrau/Meio-fio', sets: 4, reps: '15-20', restSec: 45, note: 'Amplitude completa.', load: 'Peso corporal', demoKey: 'squat', mediaUrl: '', history: [] }
              ]
            }
          ]
        }
      }
    },

    /* -------------------- ABA 05: DIÁRIO -------------------- */
    diaryBooks: [
      { id: 'noite', name: 'Diário' },
      { id: 'ideias', name: 'Ideias' },
      { id: 'reflexoes', name: 'Reflexões' }
    ],
    diary: [
      {
        id: 'd1',
        book: 'noite',
        title: 'Bem-vindo ao HollowOS v3.0',
        mood: 'Inspirado',
        tags: ['sistema', 'começo'],
        favorite: true,
        content: 'Agora você pode clicar em qualquer página para abrir em modo leitura, organizar por cadernos, tags, favoritos e linha do tempo mensal — além de transcrever páginas de caderno físico por foto.',
        date: today,
        updatedAt: today
      }
    ],

    /* -------------------- ABA 06: PROJETOS, INBOX & BANCO DE IDEIAS -------------------- */
    projects: [
      {
        id: 'prj_cnh',
        name: 'Tirar a CNH',
        category: 'Pessoal',
        status: 'Ativo',
        deadline: '',
        goal: 'Concluir todo o processo sem esquecer prazos, taxas e aulas.',
        notes: 'Anotar telefones da autoescola e datas das provas aqui.',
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
          },
          {
            id: 'ms_s2',
            title: '2. Exames & Retorno',
            tasks: [
              { id: 'pt_s3', text: 'Coletar exames em jejum', done: false, priority: 'Média' },
              { id: 'pt_s4', text: 'Salvar PDFs dos resultados no Drive', done: false, priority: 'Baixa' }
            ]
          }
        ],
        budget: [
          { id: 'pb_s1', item: 'Consultas / Coparticipação', estimated: 250, paid: 0, done: false }
        ]
      },
      {
        id: 'prj_casa',
        name: 'Organizar Casa & Compras do Pet',
        category: 'Casa / Pets',
        status: 'Planejando',
        deadline: '',
        goal: 'Montar lista de melhorias de casa e itens essenciais sem compras por impulso.',
        notes: '',
        driveUrl: '',
        milestones: [
          {
            id: 'ms_c1',
            title: '1. Levantamento e Pesquisa de Preços',
            tasks: [
              { id: 'pt_c1', text: 'Listar itens essenciais do quarto/escritório', done: false, priority: 'Média' },
              { id: 'pt_c2', text: 'Comparar preços de fonte de água / brinquedos do pet', done: false, priority: 'Baixa' }
            ]
          }
        ],
        budget: [
          { id: 'pb_c1', item: 'Organizadores de mesa', estimated: 120, paid: 0, done: false },
          { id: 'pb_c2', item: 'Itens de enriquecimento do pet', estimated: 150, paid: 0, done: false }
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
        title: 'Ideia de post / artigo ou vídeo',
        stage: 'Ideia',
        category: 'Conteúdo',
        notes: 'Anote aqui tópicos, roteiros rápidos ou referências para desenvolver depois.',
        url: ''
      }
    ],

    /* -------------------- ABA 07: VIDA (EVENTOS + ESTANTES + FINANÇAS) -------------------- */
    vida: {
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
          notes: 'Checar previsão do tempo antes e ter uma opção coberta de Plano B.',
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
      shelfLinks: [
        { id: 'sl_1', label: 'Filmes (Letterboxd / Estante)', type: 'Filme', url: 'https://letterboxd.com' },
        { id: 'sl_2', label: 'Animes & Mangás (AniList)', type: 'Anime', url: 'https://anilist.co' },
        { id: 'sl_3', label: 'Livros (Goodreads / Skoob)', type: 'Livro', url: 'https://www.skoob.com.br' },
        { id: 'sl_4', label: 'Jogos (Backloggd)', type: 'Jogo', url: 'https://www.backloggd.com' }
      ],
      trackerConfig: {
        anilistUser: '',
        malUser: '',
        corsProxy: ''
      },
      mediaItems: [
        {
          id: 'mi_1',
          type: 'Livro',
          title: 'Exemplo: Hábitos Atômicos',
          status: 'Consumindo',
          progress: 4,
          total: 20,
          unit: 'cap',
          rating: 0,
          coverUrl: '',
          url: '',
          source: 'manual',
          notes: 'Conecte seu AniList/MAL ou adicione suas mídias atuais aqui.'
        }
      ]
    },
    subs: [
      { id: 'sb1', name: 'Plataforma de Cursos', price: 99.90, day: 10, category: 'Educação', using: true },
      { id: 'sb2', name: 'Música / Streaming', price: 21.90, day: 15, category: 'Entretenimento', using: true }
    ],
    impulseHistory: []
  };
}
