import { migrateWeekPlan } from './services/dietModel.js';
import { todayISO } from './utils.js';

const step = (id, title, durationSec, essential = false, syncType = '', syncTargetId = '') => ({
  id, title, durationSec, essential, done: false, syncType, syncTargetId, preTasks: [], subTasks: []
});

/**
 * Estado inicial: nasce limpo, sem nada que a pessoa não cadastrou. Só o que serve de ferramenta já vem
 * pronto (duas rotinas curtas, treinos, respirações, cadernos). "Preencher aos poucos" cuida do resto.
 * Quem já usa nunca passa por aqui: tudo o que está salvo prevalece (normalizeState).
 * Os dados de exemplo dos testes ficam em tests/helpers/exemplos.mjs.
 * - Academia: Divisão ABC 3x1 cíclica do Laércio Refundini (séries válidas + metodologia No Reps)
 * - Casa: Treinos sem equipamentos (bodyweight)
 * - Praça: Treinos de calistenia (barras & paralelas)
 */
export function createDefaultState() {
  const today = todayISO();

  const state = {
    version: '6.0',
    updatedAt: new Date().toISOString(),
    /** Última alteração REAL de dados (vazio = aparelho nunca editado). Usado no sync. */
    dataUpdatedAt: '',
    /** Referência da última sincronização com o Drive (base da detecção de conflito). */
    syncMeta: { baseDataTs: '', remoteModifiedTime: '' },
    /** Revisões semanais: { week (segunda ISO), worked, blocked, focus, metrics, savedAt } */
    weeklyReviews: [],
    lastDate: today,
    activeTab: '01',
    profile: {
      name: '',
      avatarUrl: '',
      focus: ''
    },
    audio: {
      sfxEnabled: true,
      sfxVolume: 0.7,
      sfxProfile: 'soft',
      musicEnabled: true,
      musicVolume: 0.45,
      customEventNames: {}
    },
    notifications: {
      enabled: false,
      medsEnabled: true,
      waterEveryHours: 2
    },
    subTabs: {
      routine: 'hoje',
      diet: 'today',
      studies: 'cursos',
      workout: 'hoje',
      diary: 'hoje',
      projects: 'ativos',
      vida: 'hoje'
    },
    ui: {
      navMode: 'hub', // 'hub' (tudo pela Hoje) | 'tabs' (barra inferior clássica)
      navOrder: ['01', '02', '03', '04', '05', '06', '07'],
      navGroupOrder: ['corpo', 'hoje', 'foco'],
      appIcon: 'default',
      groupLastTab: { foco: '03' },
      routineEditMode: false,
      routineScreenOpen: false,
      orbBarsOpen: false,
      checkinDismissed: {},
      checkinReopenDate: '',
      hideCheckins: false,
      tones: 'harmonioso',
      iconColors: {},
      corpoCuidadosSub: 'autocuidado',
      pendingShiftFilter: 'now',
      showCompletedTasksToday: false,
      shopRange: 'week',
      themeId: 'dark-default',
      themeMode: 'auto',
      themeDarkId: 'dark-default',
      themeLightId: 'light-default',
      geometry: 'rounded', // 'sharp' | 'balanced' | 'rounded'
      surface: 'solid', // 'solid' | 'glass'
      glass: {
        blur: 16, // px (4..28)
        opacity: 0.64, // opacidade dos cards N1 (0.28..0.88)
        scrim: 0.28, // opacidade da camada scrim sobre wallpaper (0..0.85)
        noise: true // micro-textura de ruído (2%-3%)
      },
      wallpaper: {
        mode: 'topo', // 'custom' | 'topo' | 'solid' | 'preset' | 'image'
        preset: 'obsidian-mesh',
        seed: 42,
        levels: 12,
        opacity: 0.16,
        imageUrl: '',
        dim: 0.28,
        custom: {
          style: 'mesh',
          c1: '#0c2832',
          c2: '#1f4d5e',
          c3: '#070b10',
          angle: 140,
          pattern: 'none',
          patternOpacity: 0.16,
          seed: 42
        },
        saved: []
      },
      sessionBg: {
        mode: 'aurora', // 'aurora' | 'theme' | 'topo' | 'image'
        imageUrl: '',
        dim: 0.72
      },
      settingsTab: 'perfil',
      onboardingSeen: false,
      animations: true,
      permissions: {
        keepScreenAwake: true,
        haptics: true,
        promptedOnce: false
      },
      customThemes: [],
      activeRoutineId: 'rt_manha',
      hojeTasksCollapsed: false,
      hojeRoutineExpanded: false,
      hojeHabitsExpanded: false,
      lowBattery: false,
      autoTimer: true,
      routineWidget: true, // widget do cronômetro na tela inicial (Android)
      activeWorkoutLoc: 'academia',
      openWorkoutGroupId: '',
      activeSplitIds: {
        academia: 'sp_ac_a',
        casa: 'sp_ca_a',
        praca: 'sp_pr_a'
      },
      workoutPickerOpen: false,
      stretchPickerRoutineId: '',
      poolEnvFilter: 'Todos',
      poolGroupFilter: 'Todos',
      poolSearch: '',
      recipeCatFilter: 'all',
      recipeSearch: '',
      activeCourseId: '',
      activeProjectId: '',
      projectFilter: 'Ativo',
      inboxFilter: 'Todos',
      diaryMoodFilter: 'Todos',
      diaryTagFilter: 'Todas',
      diaryFavOnly: false,
      diarySearch: '',
      diaryView: 'shelf',
      openDiaryBookId: '',
      openDiaryEntryId: '',
      editingBookId: '',
      shelfTypeFilter: 'Todos',
      shelfStatusFilter: 'Todos',
      eventFilter: 'Todos',
      expandedTasks: {}
    },
    driveClientId: '',
    driveAutoSync: false,
    driveLastSync: null,
    driveLastSyncAt: '',
    driveAccount: null,
    geminiApiKey: '', // legado: sem uso. Continua na lista de segredos para nunca sair do aparelho
    ai: {
      provider: 'gemini', // 'gemini' | 'groq' | 'openrouter'
      model: '',
      newsCurationEnabled: true,
      assistantAutoApply: false,
      voiceRate: 1.0
    },
    aiSecrets: {
      geminiKey: '',
      groqKey: '',
      openrouterKey: '',
      customBaseUrl: ''
    },
    trackerSecrets: {
      anilistToken: '',
      malToken: '',
      traktClientId: '',
      steamApiKey: ''
    },
    userCity: '',

    /* -------------------- TRACKER DIÁRIO & HISTÓRICO -------------------- */
    tracker: {
      waterMl: 0,
      waterGoalMl: 3000,
      waterBlocks: 0,
      sleepHours: 0,
      sleepGoal: 8,
      workoutDoneDate: null,
      history: {}
    },

    /* -------------------- ABA 01: ROTINAS & ROTEAMENTO DINÂMICO -------------------- */
    routineRouting: {
      rules: [], // { itemKey, routineId, mode: 'always' | 'weekday', days: ['Seg', ...] }
      todayOverrides: { date: '', map: {} } // itemKey -> routineId | 'none'
    },
    routines: [
      {
        id: 'rt_manha', name: 'Manhã', icon: 'sun', reminderTime: '07:30', completedDate: null,
        tasks: [
          step('t_w1', 'Beber água', 60, true, 'water'),
          step('t_sk1', 'Escovar os dentes', 180, true),
          step('t_bf', 'Tomar café', 900, true, 'meal', 'ml_1')
        ]
      },
      {
        id: 'rt_noite', name: 'Noite', icon: 'moon', reminderTime: '21:30', completedDate: null,
        tasks: [
          step('t_no2', 'Separar a roupa de amanhã', 180),
          step('t_no1', 'Escovar os dentes', 180, true),
          step('t_no3', 'Celular longe da cama', 60)
        ]
      }
    ],

    /* -------------------- ABA 01: SAÚDE, RADAR & NOTÍCIAS -------------------- */
    healthGroups: [{ id: 'hg_meds', name: 'Remédios', items: [] }],
    radar: [],
    news: {
      selectedCategories: ['Geral', 'Tecnologia', 'Economia', 'Games', 'Cultura Pop & Fofocas', 'Sua Cidade'],
      customCategories: [],
      autoBriefHour: 6,
      lastAutoBriefDate: '',
      briefView: 'today', // 'today' | 'yesterday'
      todayBrief: null, // { date, fetchAt, summary, feedItems: [] }
      yesterdayBrief: null,
      todayEventsCache: { date: '', holidays: [], history: [] },
      lastSummary: '',
      lastSummaryDate: '',
      feedItems: [],
      lastFetchAt: '',
      items: []
    },
    inspiration: {
      collections: [{ id: 'col_fav', name: 'Favoritas' }],
      saved: [],
      cache: { fetchedAtMs: 0, items: [] }
    },
    refBoard: {
      activeBoardId: 'rb_default',
      boards: [{
        id: 'rb_default',
        name: 'Quadro Principal',
        bg: '#14161b',
        grayscale: false,
        grid: false,
        view: { x: 0, y: 0, zoom: 1 },
        items: []
      }]
    },

    /* -------------------- ABA 02: DIETA & PREPARO SEMANAL -------------------- */
    diet: {
      bioimpedance: [],
      targets: { kcal: 2100, proteinG: 140, carbsG: 220, fatG: 65, fiberG: 28 },
      combos: [],
      weekPlan: {
        Seg: { cafe: '', almoco: '', lanche: '', jantar: '' },
        Ter: { cafe: '', almoco: '', lanche: '', jantar: '' },
        Qua: { cafe: '', almoco: '', lanche: '', jantar: '' },
        Qui: { cafe: '', almoco: '', lanche: '', jantar: '' },
        Sex: { cafe: '', almoco: '', lanche: '', jantar: '' },
        Sáb: { cafe: '', almoco: '', lanche: '', jantar: '' },
        Dom: { cafe: '', almoco: '', lanche: '', jantar: '' }
      },
      plan: null, // preenchido abaixo a partir do weekPlan padrão
      meals: [
        { id: 'ml_1', slotKey: 'cafe', name: 'Café da Manhã', time: '07:30', customDesc: '', done: false, doneAt: null },
        { id: 'ml_2', slotKey: 'almoco', name: 'Almoço', time: '12:30', customDesc: '', done: false, doneAt: null },
        { id: 'ml_3', slotKey: 'lanche', name: 'Lanche da Tarde', time: '16:30', customDesc: '', done: false, doneAt: null },
        { id: 'ml_4', slotKey: 'jantar', name: 'Jantar', time: '20:30', customDesc: '', done: false, doneAt: null }
      ],
      shoppingManual: [],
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
    courses: [],
    extraStudies: [],
    hobbies: [],

    studyWeekSchedule: {
      Seg: { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' },
      Ter: { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' },
      Qua: { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' },
      Qui: { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' },
      Sex: { courseId: '', subjectId: '', minutes: 25, mode: 'pomodoro' },
      Sab: { courseId: '', subjectId: '', minutes: 30, mode: 'free' },
      Dom: { courseId: 'off', subjectId: '', minutes: 0, mode: 'off' }
    },
    /* -------------------- ABA 04: TREINO (LAÉRCIO ABC 3x1 + CASA + PRAÇA CALISTENIA) -------------------- */
    workout: {
      poolMediaOverrides: {},
      weekSchedule: { // sem plano até a pessoa escolher um; os treinos prontos ficam na aba Treino
        Seg: { loc: 'off', splitId: '' },
        Ter: { loc: 'off', splitId: '' },
        Qua: { loc: 'off', splitId: '' },
        Qui: { loc: 'off', splitId: '' },
        Sex: { loc: 'off', splitId: '' },
        Sab: { loc: 'off', splitId: '' },
        Dom: { loc: 'off', splitId: '' }
      },
      sessionTemplate: [
        { id: 'blk_breath', type: 'breathing', enabled: true, refId: 'br_box' },
        { id: 'blk_med', type: 'meditation_guided', enabled: false, refId: 'mg_foco' },
        { id: 'blk_str', type: 'stretch_routine', enabled: true, refId: 'str_din' },
        { id: 'blk_wrk', type: 'workout_auto', enabled: true, loc: 'auto', splitId: '' }
      ],
      mind: {
        meditationLinks: [
          { id: 'med_1', title: 'Meditação Guiada — Foco e Presença (10 min)', url: 'https://www.youtube.com/results?search_query=meditacao+guiada+foco+10+minutos', durationMin: 10 },
          { id: 'med_2', title: 'Mindfulness para Ansiedade e Clareza Mental', url: 'https://www.youtube.com/results?search_query=mindfulness+guiado+ansiedade+portugues', durationMin: 10 }
        ],
        breathingPatterns: [
          { id: 'br_box', name: 'Calma', desc: 'Equilíbrio mental e foco imediato.', inhale: 4, hold1: 4, exhale: 4, hold2: 4, cycles: 6 },
          { id: 'br_478', name: 'Sono', desc: 'Ativa o relaxamento profundo.', inhale: 4, hold1: 7, exhale: 8, hold2: 0, cycles: 5 },
          { id: 'br_sigh', name: 'Alívio Rápido', desc: 'Desacelera tensão e ansiedade.', inhale: 4, hold1: 1, exhale: 7, hold2: 1, cycles: 6 },
          { id: 'br_coh', name: 'Foco & Clareza', desc: 'Ritmo constante para clareza mental.', inhale: 5, hold1: 0, exhale: 5, hold2: 0, cycles: 8 },
          { id: 'br_eng', name: 'Energia', desc: 'Ativa disposição e alerta natural.', inhale: 2, hold1: 0, exhale: 2, hold2: 0, cycles: 10 }
        ]
      },
      stretching: {
        routines: [
          {
            id: 'str_din',
            name: 'Mobilidade Dinâmica (Pré-Treino)',
            items: [
              { id: 'si1', name: 'Rotação de ombros', nameEn: 'Arm Circles', durationSec: 45, note: 'Círculos amplos para frente e para trás.', demoKey: 'stretch', fdbId: 'Arm_Circles', mediaUrl: '' },
              { id: 'si2', name: 'Gato-Camelo', nameEn: 'Cat Stretch', durationSec: 60, note: 'Alterne arredondando e arqueando a coluna.', demoKey: 'stretch', fdbId: 'Cat_Stretch', mediaUrl: '' },
              { id: 'si3', name: 'Flexores do quadril', nameEn: 'Kneeling Hip Flexor Stretch', durationSec: 60, note: 'Empurre o quadril à frente mantendo abdômen firme.', demoKey: 'stretch', fdbId: 'Kneeling_Hip_Flexor', mediaUrl: '' },
              { id: 'si4', name: 'Mobilidade Global', nameEn: 'World\'s Greatest Stretch', durationSec: 60, note: 'Avanço fundo + rotação torácica abrindo o braço.', demoKey: 'stretch', fdbId: 'Worlds_Greatest_Stretch', mediaUrl: '' }
            ]
          },
          {
            id: 'str_pos',
            name: 'Alongamento Completo (Relaxamento)',
            items: [
              { id: 'si5', name: 'Peitoral na parede', nameEn: 'Chest & Shoulder Stretch', durationSec: 45, note: 'Braço a 90° apoiado, abra o peito suavemente.', demoKey: 'stretch', fdbId: 'Chest_And_Front_Of_Shoulder_Stretch', mediaUrl: '' },
              { id: 'si6', name: 'Posterior de coxa', nameEn: 'Hamstring Stretch', durationSec: 60, note: 'Coluna alinhada inclinando a partir do quadril.', demoKey: 'hinge', fdbId: 'Hamstring_Stretch', mediaUrl: '' },
              { id: 'si7', name: 'Glúteo / Piriforme', nameEn: 'Seated Glute Stretch', durationSec: 60, note: 'Solte bem a tensão do quadril.', demoKey: 'stretch', fdbId: 'Seated_Glute', mediaUrl: '' },
              { id: 'si8', name: 'Postura da criança', nameEn: 'Child\'s Pose', durationSec: 60, note: 'Respire fundo expandindo as costelas.', demoKey: 'core', fdbId: 'Childs_Pose', mediaUrl: '' }
            ]
          }
        ],
        playlists: [
          { id: 'spl_1', title: 'Alongamento & Mobilidade Pré-Treino (10 min)', url: 'https://www.youtube.com/results?search_query=alongamento+dinamico+mobilidade+pre+treino+10+minutos', durationMin: 10 },
          { id: 'spl_2', title: 'Mobilidade Articular Completa (Laércio Refundini)', url: 'https://www.youtube.com/results?search_query=mobilidade+articular+completa+laercio+refundini', durationMin: 12 }
        ]
      },
      locations: {
        academia: {
          label: 'Academia',
          subtitle: 'Divisão ABC 3×1 Cíclico — Séries válidas + No Reps',
          rules: 'Séries válidas: não conte aquecimentos; leve próximo à falha (No Reps).',
          splits: [
            {
              id: 'sp_ac_a',
              name: 'Treino A — Peito, Ombro e Tríceps',
              coverTone: 'emerald',
              exercises: [
                { id: 'ex_la1', name: 'Supino máquina', nameEn: 'Machine Bench Press', group: 'Peitoral', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Escápulas encaixadas e controle na volta.', load: '', demoKey: 'push', fdbId: 'Machine_Bench_Press', mediaUrl: '', history: [] },
                { id: 'ex_la2', name: 'Supino inclinado 30°', nameEn: 'Incline Dumbbell Press', group: 'Peitoral', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Supino inclinado com halteres no banco a 30°.', load: '', demoKey: 'push', fdbId: 'Incline_Dumbbell_Press', mediaUrl: '', history: [] },
                { id: 'ex_la3', name: 'Crucifixo na máquina', nameEn: 'Peck Deck / Butterfly', group: 'Peitoral', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Finalização do peitoral.', load: '', demoKey: 'push', fdbId: 'Butterfly', mediaUrl: '', history: [] },
                { id: 'ex_la4', name: 'Elevação frontal', nameEn: 'Front Dumbbell Raise', group: 'Ombro', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Suba até a linha dos ombros sem jogar o tronco.', load: '', demoKey: 'shoulder', fdbId: 'Front_Dumbbell_Raise', mediaUrl: '', history: [] },
                { id: 'ex_la5', name: 'Elevação lateral', nameEn: 'Side Lateral Raise', group: 'Ombro', sets: 9, reps: 'No Reps (até falha)', restSec: 0, note: '9 séries válidas: máquina, halteres ou polia.', load: '', demoKey: 'shoulder', fdbId: 'Side_Lateral_Raise', mediaUrl: '', history: [] },
                { id: 'ex_la6', name: 'Tríceps testa na polia', nameEn: 'Cable Lying Triceps Extension', group: 'Tríceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Menor sobrecarga para os cotovelos.', load: '', demoKey: 'curl', fdbId: 'Cable_Lying_Triceps_Extension', mediaUrl: '', history: [] },
                { id: 'ex_la7', name: 'Tríceps pulley corda', nameEn: 'Triceps Rope Pushdown', group: 'Tríceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Cotovelos fixos, abra a corda no final.', load: '', demoKey: 'curl', fdbId: 'Triceps_Pushdown_-_Rope_Attachment', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ac_b',
              name: 'Treino B — Perna Completa',
              coverTone: 'amber',
              exercises: [
                { id: 'ex_lb1', name: 'Agachamento livre', nameEn: 'Barbell Squat', group: 'Quadríceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Descontar aquecimento; coluna neutra.', load: '', demoKey: 'squat', fdbId: 'Barbell_Squat', mediaUrl: '', history: [] },
                { id: 'ex_lb2', name: 'Leg press 45°', nameEn: 'Leg Press', group: 'Quadríceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Mantém carga alta poupando a lombar.', load: '', demoKey: 'squat', fdbId: 'Leg_Press', mediaUrl: '', history: [] },
                { id: 'ex_lb3', name: 'Cadeira extensora', nameEn: 'Leg Extensions', group: 'Quadríceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Foco no reto femoral.', load: '', demoKey: 'squat', fdbId: 'Leg_Extensions', mediaUrl: '', history: [] },
                { id: 'ex_lb4', name: 'Mesa flexora', nameEn: 'Lying Leg Curls', group: 'Posterior', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Quadril firme na mesa durante a contração.', load: '', demoKey: 'hinge', fdbId: 'Lying_Leg_Curls', mediaUrl: '', history: [] },
                { id: 'ex_lb5', name: 'Cadeira flexora', nameEn: 'Seated Leg Curl', group: 'Posterior', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Segunda variação para equalizar o volume.', load: '', demoKey: 'hinge', fdbId: 'Seated_Leg_Curl', mediaUrl: '', history: [] },
                { id: 'ex_lb6', name: 'Stiff com barra', nameEn: 'Stiff-Legged Barbell Deadlift', group: 'Posterior', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Posterior de coxa e glúteo.', load: '', demoKey: 'hinge', fdbId: 'Stiff-Legged_Barbell_Deadlift', mediaUrl: '', history: [] },
                { id: 'ex_lb7', name: 'Panturrilha em pé', nameEn: 'Standing Calf Raises', group: 'Panturrilha', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Pausa de 1s embaixo e em cima.', load: '', demoKey: 'squat', fdbId: 'Standing_Calf_Raises', mediaUrl: '', history: [] },
                { id: 'ex_lb8', name: 'Panturrilha sentada', nameEn: 'Seated Calf Raise', group: 'Panturrilha', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Variação sentada com pausa.', load: '', demoKey: 'squat', fdbId: 'Seated_Calf_Raise', mediaUrl: '', history: [] },
                { id: 'ex_lb9', name: 'Panturrilha no leg press', nameEn: 'Calf Press on Leg Press', group: 'Panturrilha', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Opcionalmente, fazer unilateral.', load: '', demoKey: 'squat', fdbId: 'Calf_Press_On_The_Leg_Press_Machine', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ac_c',
              name: 'Treino C — Costas e Bíceps',
              coverTone: 'cyan',
              exercises: [
                { id: 'ex_lc1', name: 'Pulley frente aberto', nameEn: 'Wide-Grip Lat Pulldown', group: 'Costas', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Puxe em direção ao alto do peito.', load: '', demoKey: 'pull', fdbId: 'Wide-Grip_Lat_Pulldown', mediaUrl: '', history: [] },
                { id: 'ex_lc2', name: 'Remada baixa', nameEn: 'Seated Cable Row', group: 'Costas', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Ênfase na lateral das costas.', load: '', demoKey: 'row', fdbId: 'Seated_Cable_Rows', mediaUrl: '', history: [] },
                { id: 'ex_lc3', name: 'Puxada alta neutra', nameEn: 'Close-Grip Lat Pulldown', group: 'Costas', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Alongue bem a dorsal no topo.', load: '', demoKey: 'pull', fdbId: 'Close-Grip_Front_Lat_Pulldown', mediaUrl: '', history: [] },
                { id: 'ex_lc4', name: 'Remada aberta máquina', nameEn: 'Leverage Iso Row', group: 'Costas', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Esmagando o centro das costas.', load: '', demoKey: 'row', fdbId: 'Leverage_Iso_Row', mediaUrl: '', history: [] },
                { id: 'ex_lc5', name: 'Rosca direta', nameEn: 'Barbell Curl', group: 'Bíceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Sem balançar a lombar.', load: '', demoKey: 'curl', fdbId: 'Barbell_Curl', mediaUrl: '', history: [] },
                { id: 'ex_lc6', name: 'Rosca 45° inclinado', nameEn: 'Incline Dumbbell Curl', group: 'Bíceps', sets: 3, reps: 'No Reps (até falha)', restSec: 0, note: 'Máximo alongamento no banco inclinado.', load: '', demoKey: 'curl', fdbId: 'Incline_Dumbbell_Curl', mediaUrl: '', history: [] }
              ]
            }
          ]
        },
        casa: {
          label: 'Sem Equipamento',
          subtitle: 'Full Body 3×/semana — Peso corporal',
          rules: 'Controle a fase excêntrica (3s descendo).',
          splits: [
            {
              id: 'sp_ca_a',
              name: 'Dia A — Empurrar & Pernas',
              coverTone: 'violet',
              exercises: [
                { id: 'ex_ca1', name: 'Flexão declinada', nameEn: 'Decline Push-Up', group: 'Peitoral', sets: 3, reps: '10-15', restSec: 75, note: 'Pés no sofá ou cadeira; descida lenta em 3s.', load: 'Peso corporal', demoKey: 'pushup', fdbId: 'Decline_Push-Up', mediaUrl: '', history: [] },
                { id: 'ex_ca2', name: 'Agachamento cadenciado', nameEn: 'Bodyweight Squat', group: 'Quadríceps', sets: 3, reps: '15-20', restSec: 75, note: '3s descendo, 1s embaixo, sobe firme.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Bodyweight_Squat', mediaUrl: '', history: [] },
                { id: 'ex_ca3', name: 'Superman / Prone Cobra', nameEn: 'Superman Back Extension', group: 'Costas', sets: 3, reps: '15', restSec: 60, note: 'Essencial p/ cadeia posterior sem barra em casa.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Superman', mediaUrl: '', history: [] },
                { id: 'ex_ca4', name: 'Avanço alternado', nameEn: 'Bodyweight Walking Lunge', group: 'Pernas', sets: 3, reps: '12 cada', restSec: 60, note: 'Passada firme mantendo o tronco ereto.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Bodyweight_Walking_Lunge', mediaUrl: '', history: [] },
                { id: 'ex_ca5', name: 'Prancha isométrica', nameEn: 'Plank', group: 'Core', sets: 3, reps: '45-60s', restSec: 45, note: 'Abdômen e glúteos contraídos.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Plank', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ca_b',
              name: 'Dia B — Core & Glúteos',
              coverTone: 'rose',
              exercises: [
                { id: 'ex_ca6', name: 'Flexão diamante', nameEn: 'Close-Grip Diamond Push-Up', group: 'Tríceps', sets: 3, reps: '8-12', restSec: 75, note: 'Mãos em triângulo para sobrecarregar tríceps.', load: 'Peso corporal', demoKey: 'pushup', fdbId: 'Push-Ups_-_Close_Triceps_Position', mediaUrl: '', history: [] },
                { id: 'ex_ca7', name: 'Ponte de glúteo unilateral', nameEn: 'Single-Leg Glute Bridge', group: 'Posterior', sets: 3, reps: '12-15 cada', restSec: 60, note: 'Segure 1s no topo contraindo forte.', load: 'Peso corporal', demoKey: 'hinge', fdbId: 'Single_Leg_Glute_Bridge', mediaUrl: '', history: [] },
                { id: 'ex_ca8', name: 'Flexão Pike (Ombros)', nameEn: 'Pike / Handstand Push-Up', group: 'Ombro', sets: 3, reps: '8-12', restSec: 75, note: 'Quadril em V invertido simulando desenvolvimento.', load: 'Peso corporal', demoKey: 'shoulder', fdbId: 'Handstand_Push-Ups', mediaUrl: '', history: [] },
                { id: 'ex_ca9', name: 'Walkout (Minhoca)', nameEn: 'Inchworm Walkout', group: 'Core', sets: 3, reps: '8-10', restSec: 60, note: 'Estenda ao máximo na prancha e volte devagar.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Inchworm', mediaUrl: '', history: [] },
                { id: 'ex_ca10', name: 'Prancha lateral', nameEn: 'Side Plank / Side Bridge', group: 'Core', sets: 3, reps: '30-45s cada', restSec: 45, note: 'Quadril alto sem rotacionar o tronco.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Side_Bridge', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_ca_c',
              name: 'Dia C — Circuito Corpo Todo',
              coverTone: 'emerald',
              exercises: [
                { id: 'ex_ca11', name: 'Flexão tradicional', nameEn: 'Push-Ups', group: 'Peitoral', sets: 3, reps: '12-15', restSec: 45, note: 'Faça em circuito (3–4 voltas).', load: 'Peso corporal', demoKey: 'pushup', fdbId: 'Pushups', mediaUrl: '', history: [] },
                { id: 'ex_ca12', name: 'Agachamento com salto', nameEn: 'Freehand Jump Squat', group: 'Pernas', sets: 3, reps: '12-15', restSec: 45, note: 'Aterrissagem macia absorvendo o impacto.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Freehand_Jump_Squat', mediaUrl: '', history: [] },
                { id: 'ex_ca13', name: 'Avanço alternado', nameEn: 'Bodyweight Walking Lunge', group: 'Pernas', sets: 3, reps: '10 cada', restSec: 45, note: 'Ritmo fluido e postura firme.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Bodyweight_Walking_Lunge', mediaUrl: '', history: [] },
                { id: 'ex_ca14', name: 'Escalador', nameEn: 'Mountain Climbers', group: 'Core', sets: 3, reps: '45s', restSec: 90, note: 'Mantenha o quadril estável durante toda a série.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Mountain_Climbers', mediaUrl: '', history: [] }
              ]
            }
          ]
        },
        praca: {
          label: 'Calistênicos',
          subtitle: 'Barras & Paralelas — Progressão de força',
          rules: 'Descanse ~2 min nos exercícios compostos para técnica limpa.',
          splits: [
            {
              id: 'sp_pr_a',
              name: 'Calistenia A — Barras & Paralelas',
              coverTone: 'cyan',
              exercises: [
                { id: 'ex_pr1', name: 'Barra fixa pronada', nameEn: 'Pull-Up', group: 'Costas', sets: 3, reps: '6-10', restSec: 120, note: 'Peito em direção à barra sem balanço.', load: 'Peso corporal', demoKey: 'pull', fdbId: 'Pullups', mediaUrl: '', history: [] },
                { id: 'ex_pr2', name: 'Paralelas', nameEn: 'Chest Dips', group: 'Peitoral', sets: 3, reps: '8-12', restSec: 120, note: 'Incline o tronco levemente à frente para mais peito.', load: 'Peso corporal', demoKey: 'pushup', fdbId: 'Dips_-_Chest_Version', mediaUrl: '', history: [] },
                { id: 'ex_pr3', name: 'Remada australiana', nameEn: 'Inverted Row', group: 'Costas', sets: 3, reps: '10-12', restSec: 90, note: 'Corpo reto como prancha puxando o peito até a barra.', load: 'Peso corporal', demoKey: 'row', fdbId: 'Inverted_Row', mediaUrl: '', history: [] },
                { id: 'ex_pr4', name: 'Flexão Pike (Ombros)', nameEn: 'Pike / Handstand Push-Up', group: 'Ombro', sets: 3, reps: '8-12', restSec: 90, note: 'Pode elevar os pés no banco da praça.', load: 'Peso corporal', demoKey: 'shoulder', fdbId: 'Handstand_Push-Ups', mediaUrl: '', history: [] },
                { id: 'ex_pr5', name: 'Elevação de pernas na barra', nameEn: 'Hanging Leg Raise', group: 'Core', sets: 3, reps: '10-15', restSec: 75, note: 'Enrole a pelve para cima sem embalar.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Hanging_Leg_Raise', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_pr_b',
              name: 'Calistenia B — Pernas & Explosão',
              coverTone: 'amber',
              exercises: [
                { id: 'ex_pr6', name: 'Agachamento Pistol', nameEn: 'Pistol Squat', group: 'Quadríceps', sets: 3, reps: '6-8 cada', restSec: 120, note: 'Segure no poste apenas para equilíbrio.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Kettlebell_Pistol_Squat', mediaUrl: '', history: [] },
                { id: 'ex_pr7', name: 'Agachamento búlgaro', nameEn: 'Bulgarian Split Squat', group: 'Quadríceps', sets: 3, reps: '10 cada', restSec: 90, note: 'Descida profunda e controlada.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'One_Leg_Barbell_Squat', mediaUrl: '', history: [] },
                { id: 'ex_pr8', name: 'Remada australiana', nameEn: 'Inverted Row', group: 'Costas', sets: 3, reps: '10-12', restSec: 90, note: 'Pegada aberta para foco em parte alta das costas.', load: 'Peso corporal', demoKey: 'row', fdbId: 'Inverted_Row', mediaUrl: '', history: [] },
                { id: 'ex_pr9', name: 'Salto no banco', nameEn: 'Front Box Jump', group: 'Potência', sets: 3, reps: '10-12', restSec: 90, note: 'Aterrisse suave no topo do banco.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Front_Box_Jump', mediaUrl: '', history: [] },
                { id: 'ex_pr10', name: 'Prancha isométrica', nameEn: 'Plank', group: 'Core', sets: 3, reps: '45s', restSec: 60, note: 'Estabilidade máxima de tronco.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Plank', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_pr_c',
              name: 'Calistenia C — Força & Híbrido',
              coverTone: 'violet',
              exercises: [
                { id: 'ex_pr11', name: 'Barra fixa supinada', nameEn: 'Chin-Up', group: 'Costas', sets: 3, reps: '6-10', restSec: 120, note: 'Palmas voltadas para você; forte estímulo de bíceps.', load: 'Peso corporal', demoKey: 'pull', fdbId: 'Chin-Up', mediaUrl: '', history: [] },
                { id: 'ex_pr12', name: 'Flexão diamante', nameEn: 'Close-Grip Diamond Push-Up', group: 'Tríceps', sets: 3, reps: '10-12', restSec: 90, note: 'Ou dips na barra reta.', load: 'Peso corporal', demoKey: 'pushup', fdbId: 'Push-Ups_-_Close_Triceps_Position', mediaUrl: '', history: [] },
                { id: 'ex_pr13', name: 'Avanço alternado', nameEn: 'Bodyweight Walking Lunge', group: 'Pernas', sets: 3, reps: '20 passos', restSec: 90, note: 'Caminhando pela praça.', load: 'Peso corporal', demoKey: 'squat', fdbId: 'Bodyweight_Walking_Lunge', mediaUrl: '', history: [] },
                { id: 'ex_pr14', name: 'Flexão declinada', nameEn: 'Decline Push-Up', group: 'Peitoral', sets: 3, reps: '8-12', restSec: 90, note: 'Pés no banco da praça.', load: 'Peso corporal', demoKey: 'pushup', fdbId: 'Decline_Push-Up', mediaUrl: '', history: [] },
                { id: 'ex_pr15', name: 'Elevação de pernas na barra', nameEn: 'Hanging Leg Raise', group: 'Core', sets: 3, reps: '8-12', restSec: 75, note: 'Progrida até tocar os pés na barra.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Hanging_Leg_Raise', mediaUrl: '', history: [] }
              ]
            }
          ]
        },
        alongamento: {
          label: 'Alongamento',
          subtitle: 'Mobilidade articular & relaxamento',
          icon: 'activity',
          coverTone: 'amber',
          rules: 'Respire fundo e mantenha cada posição sem dor aguda.',
          splits: [
            {
              id: 'sp_al_din',
              name: 'Mobilidade Dinâmica — Pré-Treino',
              coverTone: 'amber',
              exercises: [
                { id: 'ex_al1', name: 'Rotação de ombros', nameEn: 'Arm Circles', group: 'Alongamento', sets: 2, reps: '45s', restSec: 15, note: 'Círculos amplos para frente e para trás.', load: 'Peso corporal', demoKey: 'stretch', fdbId: 'Arm_Circles', mediaUrl: '', history: [] },
                { id: 'ex_al2', name: 'Gato-Camelo', nameEn: 'Cat Stretch', group: 'Alongamento', sets: 2, reps: '60s', restSec: 15, note: 'Alterne arredondando e arqueando a coluna.', load: 'Peso corporal', demoKey: 'stretch', fdbId: 'Cat_Stretch', mediaUrl: '', history: [] },
                { id: 'ex_al3', name: 'Flexores do quadril', nameEn: 'Kneeling Hip Flexor Stretch', group: 'Alongamento', sets: 2, reps: '60s', restSec: 15, note: 'Empurre o quadril à frente mantendo abdômen firme.', load: 'Peso corporal', demoKey: 'stretch', fdbId: 'Kneeling_Hip_Flexor', mediaUrl: '', history: [] },
                { id: 'ex_al4', name: 'Mobilidade Global', nameEn: 'World\'s Greatest Stretch', group: 'Alongamento', sets: 2, reps: '60s', restSec: 15, note: 'Avanço fundo + rotação torácica abrindo o braço.', load: 'Peso corporal', demoKey: 'stretch', fdbId: 'Worlds_Greatest_Stretch', mediaUrl: '', history: [] }
              ]
            },
            {
              id: 'sp_al_pos',
              name: 'Alongamento Completo — Relaxamento',
              coverTone: 'emerald',
              exercises: [
                { id: 'ex_al5', name: 'Peitoral na parede', nameEn: 'Chest & Shoulder Stretch', group: 'Alongamento', sets: 2, reps: '45s', restSec: 15, note: 'Braço a 90° apoiado, abra o peito suavemente.', load: 'Peso corporal', demoKey: 'stretch', fdbId: 'Chest_And_Front_Of_Shoulder_Stretch', mediaUrl: '', history: [] },
                { id: 'ex_al6', name: 'Posterior de coxa', nameEn: 'Hamstring Stretch', group: 'Alongamento', sets: 2, reps: '60s', restSec: 15, note: 'Coluna alinhada inclinando a partir do quadril.', load: 'Peso corporal', demoKey: 'hinge', fdbId: 'Hamstring_Stretch', mediaUrl: '', history: [] },
                { id: 'ex_al7', name: 'Glúteo / Piriforme', nameEn: 'Seated Glute Stretch', group: 'Alongamento', sets: 2, reps: '60s', restSec: 15, note: 'Solte bem a tensão do quadril.', load: 'Peso corporal', demoKey: 'stretch', fdbId: 'Seated_Glute', mediaUrl: '', history: [] },
                { id: 'ex_al8', name: 'Postura da criança', nameEn: 'Child\'s Pose', group: 'Alongamento', sets: 2, reps: '60s', restSec: 15, note: 'Respire fundo expandindo as costelas.', load: 'Peso corporal', demoKey: 'core', fdbId: 'Childs_Pose', mediaUrl: '', history: [] }
              ]
            }
          ]
        }
      },
      contentLinks: [
        { id: 'wlk_1', title: 'Mobilidade Articular Completa', url: 'https://www.youtube.com/results?search_query=mobilidade+articular+completa', tag: 'Mobilidade' }
      ]
    },

    /* -------------------- ABA 05: CADERNOS & NOTAS -------------------- */
    diaryBooks: [
      { id: 'noite', name: 'Diário', color: '#40eac4', coverStyle: 'classic', coverBg: 'emerald', coverPattern: 'dots' },
      { id: 'ideias', name: 'Ideias', color: '#fb7185', coverStyle: 'spiral', coverBg: 'rose', coverPattern: 'grid' },
      { id: 'reflexoes', name: 'Reflexões', color: '#fbbf24', coverStyle: 'leather', coverBg: 'amber', coverPattern: 'none' }
    ],
    diary: [],

    /* -------------------- ABA 06: PROJETOS, INBOX & BANCO DE IDEIAS -------------------- */
    projects: [],
    standaloneTasks: [],
    inbox: [],
    ideaBank: [],

    /* -------------------- ABA 07: VIDA (AUTOCONHECIMENTO + EVENTOS + ESTANTES + FINANÇAS) -------------------- */
    mods: {}, // dados dos módulos da Vida: { [id]: {...} } (docs/MODULOS.md)
    vida: {
      money: { budget: 0, entries: [] },
      wellness: {}, // { [data]: { energy, mood, moveMin, habits: [] } }
      goals: [],
      lists: [],
      people: [],
      documents: [],
      selfKnowledge: [],
      selfReflectionLog: [],
      events: [],
      shelfLinks: [
        { id: 'sl_1', label: 'Letterboxd (Filmes)', type: 'Filme', url: 'https://letterboxd.com' },
        { id: 'sl_2', label: 'AniList (Animes & Mangás)', type: 'Anime', url: 'https://anilist.co' },
        { id: 'sl_3', label: 'Skoob / Goodreads (Livros)', type: 'Livro', url: 'https://www.skoob.com.br' },
        { id: 'sl_4', label: 'Backloggd (Jogos)', type: 'Jogo', url: 'https://www.backloggd.com' }
      ],
      trackerConfig: {
        anilistUser: '',
        malUser: '',
        letterboxdUser: '',
        goodreadsFeed: '',
        traktUser: '',
        steamId: '',
        autoSync: true,
        lastSyncAt: '',
        lastSyncBySource: {}
      },
      mediaItems: []
    },
    subs: [],
    impulseHistory: []
  };
  state.diet.plan = migrateWeekPlan(state.diet.weekPlan);
  return state;
}
