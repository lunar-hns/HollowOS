/**
 * Piscina completa de Exercícios & Alongamentos (Academia, Casa, Praça e Mobilidade)
 * Todos os fdbId foram auditados contra o catálogo oficial yuhonas/free-exercise-db (dist/exercises.json).
 * Cada exercício inclui nome em português (name) e inglês (nameEn).
 */

const FDB_IMG_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const FDB_JSON_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';
const EXERCISEDB_OSS_SEARCH = 'https://oss.exercisedb.dev/api/v1/exercises?search=';

export function fdbFrames(folderId) {
  if (!folderId) return [];
  return [
    `${FDB_IMG_BASE}${folderId}/0.jpg`,
    `${FDB_IMG_BASE}${folderId}/1.jpg`
  ];
}

export const EXERCISE_POOL = [
  /* ==================== PEITO ==================== */
  { id: 'pl_sup_maq', name: 'Supino máquina', nameEn: 'Machine Bench Press', aliases: ['Supino articulado', 'Chest Press'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'machine bench press', fdbId: 'Machine_Bench_Press', note: 'Escápulas encaixadas, controle na volta, leve próximo da falha.' },
  { id: 'pl_db_inc', name: 'Supino inclinado 30°', nameEn: 'Incline Dumbbell Press', aliases: ['Supino inclinado halter', 'Incline Chest Press'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'incline dumbbell press', fdbId: 'Incline_Dumbbell_Press', note: 'Banco a 30°, cotovelos levemente fechados, amplitude completa.' },
  { id: 'pl_cruc_maq', name: 'Crucifixo na máquina', nameEn: 'Peck Deck / Butterfly', aliases: ['Voador', 'Pec Deck Fly'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'butterfly machine fly', fdbId: 'Butterfly', note: 'Foco em pico de contração do peitoral sem curvar os ombros.' },
  { id: 'pl_sup_reto', name: 'Supino reto com barra', nameEn: 'Barbell Bench Press', aliases: ['Supino livre', 'Flat Bench Press'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'barbell bench press', fdbId: 'Barbell_Bench_Press_-_Medium_Grip', note: 'Pés firmes no chão, barra descendo até tocar a linha do peito.' },
  { id: 'pl_cross', name: 'Crossover na polia', nameEn: 'Cable Crossover', aliases: ['Crucifixo polia', 'Cable Fly'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'cable crossover', fdbId: 'Cable_Crossover', note: 'Tronco estável, feche os braços à frente contraindo o peitoral.' },

  /* ==================== OMBROS ==================== */
  { id: 'pl_el_front', name: 'Elevação frontal', nameEn: 'Front Dumbbell Raise', aliases: ['Elevação anterior', 'Front Raise'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'front dumbbell raise', fdbId: 'Front_Dumbbell_Raise', note: 'Suba até a linha dos ombros sem jogar o tronco.' },
  { id: 'pl_el_lat', name: 'Elevação lateral', nameEn: 'Side Lateral Raise', aliases: ['Abdução de ombro', 'Lateral Raise'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'side lateral raise', fdbId: 'Side_Lateral_Raise', note: 'Cotovelos levemente flexionados; pode variar entre halteres, máquina e polia.' },
  { id: 'pl_desenv', name: 'Desenvolvimento com halteres', nameEn: 'Dumbbell Shoulder Press', aliases: ['Desenvolvimento ombro', 'Overhead Press'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'dumbbell shoulder press', fdbId: 'Dumbbell_Shoulder_Press', note: 'Empurre acima da cabeça mantendo o core estável.' },
  { id: 'pl_cruc_inv', name: 'Crucifixo inverso', nameEn: 'Reverse Flyes', aliases: ['Voador inverso', 'Rear Delt Fly'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'reverse flyes', fdbId: 'Reverse_Flyes', note: 'Ênfase em deltoide posterior sem encolher os ombros.' },
  { id: 'pl_facepull', name: 'Face Pull na polia', nameEn: 'Cable Face Pull', aliases: ['Puxada para o rosto', 'Rope Face Pull'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'face pull', fdbId: 'Face_Pull', note: 'Puxe a corda em direção à testa abrindo os cotovelos.' },

  /* ==================== TRÍCEPS ==================== */
  { id: 'pl_tri_testa', name: 'Tríceps testa na polia', nameEn: 'Cable Lying Triceps Extension', aliases: ['Tríceps testa', 'Skull Crusher'], group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'cable lying triceps extension', fdbId: 'Cable_Lying_Triceps_Extension', note: 'Menor sobrecarga nos cotovelos, tensão constante na polia.' },
  { id: 'pl_tri_corda', name: 'Tríceps pulley corda', nameEn: 'Triceps Rope Pushdown', aliases: ['Tríceps corda', 'Cable Pushdown'], group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'triceps pushdown rope', fdbId: 'Triceps_Pushdown_-_Rope_Attachment', note: 'Cotovelos colados ao tronco, abra a corda no final.' },
  { id: 'pl_tri_frances', name: 'Tríceps francês', nameEn: 'Overhead Dumbbell Triceps Extension', aliases: ['Extensão acima da cabeça', 'French Press'], group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'standing dumbbell triceps extension', fdbId: 'Standing_Dumbbell_Triceps_Extension', note: 'Foco na cabeça longa do tríceps com alongamento máximo.' },

  /* ==================== COSTAS ==================== */
  { id: 'pl_pulley_fr', name: 'Pulley frente aberto', nameEn: 'Wide-Grip Lat Pulldown', aliases: ['Puxador frente', 'Puxada aberta'], group: 'Costas', env: 'academia', demoKey: 'pull', enQuery: 'wide grip lat pulldown', fdbId: 'Wide-Grip_Lat_Pulldown', note: 'Deprima as escápulas e puxe em direção ao alto do peito.' },
  { id: 'pl_rem_baixa', name: 'Remada baixa', nameEn: 'Seated Cable Row', aliases: ['Remada triângulo', 'Cable Row'], group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'seated cable rows', fdbId: 'Seated_Cable_Rows', note: 'Ênfase na lateral das costas, coluna alinhada.' },
  { id: 'pl_pux_alta', name: 'Puxada alta neutra', nameEn: 'Close-Grip Lat Pulldown', aliases: ['Puxador triângulo', 'Neutral Lat Pulldown'], group: 'Costas', env: 'academia', demoKey: 'pull', enQuery: 'close grip front lat pulldown', fdbId: 'Close-Grip_Front_Lat_Pulldown', note: 'Foco em alongar bem a dorsal no topo do movimento.' },
  { id: 'pl_rem_aberta', name: 'Remada aberta máquina', nameEn: 'Leverage Iso Row', aliases: ['Remada articulada', 'Machine Row'], group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'leverage iso row', fdbId: 'Leverage_Iso_Row', note: 'Esmagando o centro das costas (trapézio médio e romboides).' },
  { id: 'pl_serrote', name: 'Remada unilateral serrote', nameEn: 'One-Arm Dumbbell Row', aliases: ['Remada serrote', 'Single-Arm Row'], group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'one arm dumbbell row', fdbId: 'One-Arm_Dumbbell_Row', note: 'Puxe o halter em direção ao quadril mantendo o tronco firme.' },

  /* ==================== BÍCEPS ==================== */
  { id: 'pl_rosca_dir', name: 'Rosca direta', nameEn: 'Barbell Curl', aliases: ['Rosca barra', 'Standing Bicep Curl'], group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'barbell curl', fdbId: 'Barbell_Curl', note: 'Sem roubar com a lombar, controle total na descida.' },
  { id: 'pl_rosca_45', name: 'Rosca 45° inclinado', nameEn: 'Incline Dumbbell Curl', aliases: ['Rosca banco inclinado', 'Incline Curl'], group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'incline dumbbell curl', fdbId: 'Incline_Dumbbell_Curl', note: 'Braços atrás da linha do tronco para alongar bem o bíceps.' },
  { id: 'pl_rosca_mart', name: 'Rosca martelo', nameEn: 'Hammer Curls', aliases: ['Martelo halter', 'Neutral Grip Curl'], group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'hammer curls', fdbId: 'Hammer_Curls', note: 'Foco em braquial e antebraços.' },

  /* ==================== PERNAS & PANTURRILHA ==================== */
  { id: 'pl_agach_liv', name: 'Agachamento livre', nameEn: 'Barbell Squat', aliases: ['Agachamento barra', 'Back Squat'], group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'barbell squat', fdbId: 'Barbell_Squat', note: 'Descontar séries de aquecimento; desça profundo mantendo coluna neutra.' },
  { id: 'pl_legpress', name: 'Leg press 45°', nameEn: 'Leg Press', aliases: ['Prensa de pernas', '45° Leg Press'], group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'leg press', fdbId: 'Leg_Press', note: 'Mantém carga alta poupando a lombar; não tire o quadril do banco.' },
  { id: 'pl_extensora', name: 'Cadeira extensora', nameEn: 'Leg Extensions', aliases: ['Extensora', 'Quad Extension'], group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'leg extensions', fdbId: 'Leg_Extensions', note: 'Foco no reto femoral; segure 1s no topo.' },
  { id: 'pl_mesa_flex', name: 'Mesa flexora', nameEn: 'Lying Leg Curls', aliases: ['Flexora deitada', 'Prone Leg Curl'], group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'lying leg curls', fdbId: 'Lying_Leg_Curls', note: 'Quadril firme na mesa sem levantar na contração.' },
  { id: 'pl_cad_flex', name: 'Cadeira flexora', nameEn: 'Seated Leg Curl', aliases: ['Flexora sentada', 'Hamstring Curl'], group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'seated leg curl', fdbId: 'Seated_Leg_Curl', note: 'Excelente alongamento inicial do posterior de coxa.' },
  { id: 'pl_stiff', name: 'Stiff com barra', nameEn: 'Stiff-Legged Barbell Deadlift', aliases: ['Levantamento Stiff', 'Romanian Deadlift / RDL'], group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'stiff legged barbell deadlift', fdbId: 'Stiff-Legged_Barbell_Deadlift', note: 'Barra rente às pernas, quadril para trás; trabalha posterior e glúteo.' },
  { id: 'pl_pant_pe', name: 'Panturrilha em pé', nameEn: 'Standing Calf Raises', aliases: ['Gêmeos em pé', 'Calf Raise'], group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'standing calf raises', fdbId: 'Standing_Calf_Raises', note: 'Pausa de 1s embaixo alongando e 1s em cima contraindo.' },
  { id: 'pl_pant_sent', name: 'Panturrilha sentada', nameEn: 'Seated Calf Raise', aliases: ['Gêmeos sentado', 'Soleus Raise'], group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'seated calf raise', fdbId: 'Seated_Calf_Raise', note: 'Ênfase maior no sóleo com amplitude máxima.' },
  { id: 'pl_pant_leg', name: 'Panturrilha no leg press', nameEn: 'Calf Press on Leg Press', aliases: ['Flexão plantar leg', 'Leg Press Calf Raise'], group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'calf press on leg press machine', fdbId: 'Calf_Press_On_The_Leg_Press_Machine', note: 'Alternativa: fazer em pé unilateral.' },

  /* ==================== CASA (SEM EQUIPAMENTOS) ==================== */
  { id: 'pl_flex_trad', name: 'Flexão tradicional', nameEn: 'Push-Ups', aliases: ['Flexão de braço', 'Standard Push-Up'], group: 'Peitoral', env: 'casa', demoKey: 'pushup', enQuery: 'pushups', fdbId: 'Pushups', note: 'Corpo em prancha rígida, descida lenta em 3s.' },
  { id: 'pl_flex_decl', name: 'Flexão declinada', nameEn: 'Decline Push-Up', aliases: ['Flexão pés elevados', 'Elevated Push-Up'], group: 'Peitoral', env: 'casa', demoKey: 'pushup', enQuery: 'decline push-up', fdbId: 'Decline_Push-Up', note: 'Pés no sofá ou cadeira para maior ênfase superior.' },
  { id: 'pl_flex_diam', name: 'Flexão diamante', nameEn: 'Close-Grip Diamond Push-Up', aliases: ['Flexão fechada', 'Diamond Push-Up'], group: 'Tríceps', env: 'casa', demoKey: 'pushup', enQuery: 'close triceps pushup', fdbId: 'Push-Ups_-_Close_Triceps_Position', note: 'Mãos próximas formando um triângulo; foco forte em tríceps.' },
  { id: 'pl_flex_pike', name: 'Flexão Pike (Ombros)', nameEn: 'Pike / Handstand Push-Up', aliases: ['Flexão invertida', 'Pike Push-Up'], group: 'Ombro', env: 'casa', demoKey: 'shoulder', enQuery: 'handstand push-ups', fdbId: 'Handstand_Push-Ups', note: 'Quadril elevado em V invertido simulando desenvolvimento.' },
  { id: 'pl_agach_bw', name: 'Agachamento cadenciado', nameEn: 'Bodyweight Squat', aliases: ['Agachamento livre peso corporal', 'Air Squat'], group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'bodyweight squat', fdbId: 'Bodyweight_Squat', note: '3s descendo, 1s embaixo, sobe firme.' },
  { id: 'pl_avanco', name: 'Avanço alternado', nameEn: 'Bodyweight Walking Lunge', aliases: ['Afundo caminhando', 'Walking Lunges'], group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'bodyweight walking lunge', fdbId: 'Bodyweight_Walking_Lunge', note: 'Passada controlada mantendo o tronco ereto.' },
  { id: 'pl_ponte_glut', name: 'Ponte de glúteo unilateral', nameEn: 'Single-Leg Glute Bridge', aliases: ['Elevação pélvica unilateral', 'Glute Bridge'], group: 'Posterior', env: 'casa', demoKey: 'hinge', enQuery: 'single leg glute bridge', fdbId: 'Single_Leg_Glute_Bridge', note: 'Contraia forte o glúteo por 1s no topo.' },
  { id: 'pl_superman', name: 'Superman / Prone Cobra', nameEn: 'Superman Back Extension', aliases: ['Extensão lombar solo', 'Superman Hold'], group: 'Costas', env: 'casa', demoKey: 'core', enQuery: 'superman', fdbId: 'Superman', note: 'Fortalece cadeia posterior e lombar sem equipamentos.' },
  { id: 'pl_walkout', name: 'Walkout (Minhoca)', nameEn: 'Inchworm Walkout', aliases: ['Caminhada das mãos', 'Inchworm'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'inchworm', fdbId: 'Inchworm', note: 'Caminhe com as mãos até prancha estendida e retorne.' },
  { id: 'pl_prancha', name: 'Prancha isométrica', nameEn: 'Plank', aliases: ['Prancha abdominal', 'Forearm Plank'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'plank', fdbId: 'Plank', note: 'Abdômen e glúteos contraídos, sem deixar o quadril cair.' },
  { id: 'pl_prancha_lat', name: 'Prancha lateral', nameEn: 'Side Plank / Side Bridge', aliases: ['Prancha oblíqua', 'Side Plank'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'side bridge', fdbId: 'Side_Bridge', note: 'Estabilidade de oblíquos e quadril.' },
  { id: 'pl_mclimber', name: 'Escalador', nameEn: 'Mountain Climbers', aliases: ['Alpinista', 'Core Climber'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'mountain climbers', fdbId: 'Mountain_Climbers', note: 'Ritmo constante mantendo o quadril estável.' },
  { id: 'pl_jump_sq', name: 'Agachamento com salto', nameEn: 'Freehand Jump Squat', aliases: ['Agachamento pliométrico', 'Jump Squat'], group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'freehand jump squat', fdbId: 'Freehand_Jump_Squat', note: 'Aterrisse suavemente absorvendo o impacto.' },

  /* ==================== PRAÇA (CALISTENIA) ==================== */
  { id: 'pl_pullup', name: 'Barra fixa pronada', nameEn: 'Pull-Up', aliases: ['Barra fixa aberta', 'Overhand Pull-Up'], group: 'Costas', env: 'praca', demoKey: 'pull', enQuery: 'pullups', fdbId: 'Pullups', note: 'Peito em direção à barra, sem balançar as pernas.' },
  { id: 'pl_chinup', name: 'Barra fixa supinada', nameEn: 'Chin-Up', aliases: ['Barra pegada invertida', 'Underhand Pull-Up'], group: 'Bíceps', env: 'praca', demoKey: 'pull', enQuery: 'chin-up', fdbId: 'Chin-Up', note: 'Palmas voltadas para você; excelente para dorsais e bíceps.' },
  { id: 'pl_dips', name: 'Paralelas', nameEn: 'Chest Dips', aliases: ['Mergulho nas paralelas', 'Parallel Bar Dips'], group: 'Peitoral', env: 'praca', demoKey: 'pushup', enQuery: 'dips chest version', fdbId: 'Dips_-_Chest_Version', note: 'Incline o tronco levemente à frente para mais peito.' },
  { id: 'pl_inv_row', name: 'Remada australiana', nameEn: 'Inverted Row', aliases: ['Remada barra baixa', 'Bodyweight Row'], group: 'Costas', env: 'praca', demoKey: 'row', enQuery: 'inverted row', fdbId: 'Inverted_Row', note: 'Corpo reto como prancha, puxe o peito até tocar a barra.' },
  { id: 'pl_bulgarian', name: 'Agachamento búlgaro', nameEn: 'Bulgarian Split Squat', aliases: ['Afundo búlgaro', 'Rear Foot Elevated Split Squat'], group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'one leg barbell squat', fdbId: 'One_Leg_Barbell_Squat', note: 'Pé de trás apoiado no banco; máximo trabalho unilateral.' },
  { id: 'pl_pistol', name: 'Agachamento Pistol', nameEn: 'Pistol Squat', aliases: ['Agachamento unilateral', 'Single-Leg Squat'], group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'kettlebell pistol squat', fdbId: 'Kettlebell_Pistol_Squat', note: 'Segure levemente no poste para equilíbrio se precisar.' },
  { id: 'pl_boxjump', name: 'Salto no banco', nameEn: 'Front Box Jump', aliases: ['Salto na caixa', 'Box Jump'], group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'front box jump', fdbId: 'Front_Box_Jump', note: 'Aterrissagem macia com os dois pés no banco.' },
  { id: 'pl_hleg', name: 'Elevação de pernas na barra', nameEn: 'Hanging Leg Raise', aliases: ['Abdominal na barra', 'Toes to Bar'], group: 'Core', env: 'praca', demoKey: 'core', enQuery: 'hanging leg raise', fdbId: 'Hanging_Leg_Raise', note: 'Enrole a pelve para cima com controle, sem embalo.' },

  /* ==================== ALONGAMENTOS & MOBILIDADE ==================== */
  { id: 'pl_st_ombro', name: 'Rotação de ombros', nameEn: 'Arm Circles', aliases: ['Círculos com braços', 'Shoulder Circles'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'arm circles', fdbId: 'Arm_Circles', note: 'Círculos amplos para frente e para trás soltando as articulações.' },
  { id: 'pl_st_gato', name: 'Gato-Camelo', nameEn: 'Cat Stretch', aliases: ['Gato e Vaca', 'Cat-Cow Mobility'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'cat stretch', fdbId: 'Cat_Stretch', note: 'Alterne arredondando e arqueando a coluna no ritmo da respiração.' },
  { id: 'pl_st_peito', name: 'Peitoral na parede', nameEn: 'Chest & Shoulder Stretch', aliases: ['Abertura de peito', 'Doorway Chest Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'chest and front of shoulder stretch', fdbId: 'Chest_And_Front_Of_Shoulder_Stretch', note: 'Braço apoiado a 90°, abra o peito suavemente.' },
  { id: 'pl_st_quadril', name: 'Flexores do quadril', nameEn: 'Kneeling Hip Flexor Stretch', aliases: ['Alongamento iliopsoas', 'Half-Kneeling Lunge Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'kneeling hip flexor', fdbId: 'Kneeling_Hip_Flexor', note: 'Empurre o quadril à frente mantendo o abdômen firme.' },
  { id: 'pl_st_post', name: 'Posterior de coxa', nameEn: 'Hamstring Stretch', aliases: ['Alongamento isquiotibiais', 'Seated Hamstring Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'hinge', enQuery: 'hamstring stretch', fdbId: 'Hamstring_Stretch', note: 'Coluna neutra inclinando o tronco a partir do quadril.' },
  { id: 'pl_st_crianca', name: 'Postura da criança', nameEn: 'Child\'s Pose', aliases: ['Balasana', 'Relaxamento lombar'], group: 'Alongamento', env: 'alongamento', demoKey: 'core', enQuery: 'childs pose', fdbId: 'Childs_Pose', note: 'Braços estendidos à frente, respire fundo expandindo as costelas.' },
  { id: 'pl_st_gluteo', name: 'Glúteo / Piriforme', nameEn: 'Seated Glute Stretch', aliases: ['Alongamento piriforme', 'Figure-4 Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'seated glute stretch', fdbId: 'Seated_Glute', note: 'Cruze o tornozelo sobre o joelho oposto e aproxime com suavidade.' },
  { id: 'pl_st_pant', name: 'Panturrilha na parede', nameEn: 'Wall Calf Stretch', aliases: ['Alongamento panturrilha', 'Calf Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'calf stretch hands against wall', fdbId: 'Calf_Stretch_Hands_Against_Wall', note: 'Calcanhar de trás firme no solo.' },
  { id: 'pl_st_quad', name: 'Quadríceps em pé', nameEn: 'Standing Quad Stretch', aliases: ['Alongamento coxa anterior', 'Quad Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'quad stretch', fdbId: 'Quad_Stretch', note: 'Segure o pé atrás mantendo os joelhos alinhados.' },
  { id: 'pl_st_triceps', name: 'Tríceps acima da cabeça', nameEn: 'Overhead Triceps Stretch', aliases: ['Alongamento tríceps', 'Triceps Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'triceps stretch', fdbId: 'Triceps_Stretch', note: 'Puxe suavemente o cotovelo atrás da cabeça.' },
  { id: 'pl_st_mundo', name: 'Mobilidade Global', nameEn: 'World\'s Greatest Stretch', aliases: ['Maior alongamento do mundo', 'Thoracic Lunge Rotation'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'worlds greatest stretch', fdbId: 'Worlds_Greatest_Stretch', note: 'Avanço fundo + rotação torácica abrindo o braço para o teto.' }
];

/* -------------------- BUSCA DINÂMICA ONLINE DE GIFS E IMAGENS -------------------- */
let cachedFdbList = null;

async function getFreeExerciseDbIndex() {
  if (cachedFdbList) return cachedFdbList;
  const res = await fetch(FDB_JSON_URL);
  if (!res.ok) throw new Error('Catálogo free-exercise-db indisponível.');
  cachedFdbList = await res.json();
  return cachedFdbList;
}

export async function searchExerciseMediaOnline(queryPtOrEn) {
  const raw = String(queryPtOrEn || '').trim();
  if (!raw) return [];

  const poolMatch = getDefaultPoolEntryForName(raw);
  const searchTerm = poolMatch ? (poolMatch.enQuery || poolMatch.nameEn) : raw;
  const words = searchTerm.toLowerCase().split(/\s+/).filter(w => w.length > 2);

  const candidates = [];
  const seen = new Set();

  // 1. free-exercise-db primeiro (fotos precisas e auditadas de 2 frames)
  try {
    const index = await getFreeExerciseDbIndex();
    const scored = index
      .map(ex => {
        const hay = `${ex.name} ${(ex.primaryMuscles || []).join(' ')} ${ex.category || ''}`.toLowerCase();
        let score = 0;
        words.forEach(w => {
          if (hay.includes(w)) score += 2;
        });
        if (hay.includes(searchTerm.toLowerCase())) score += 5;
        return { ex, score };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    scored.forEach(({ ex }) => {
      const imgs = (ex.images || []).map(p => `${FDB_IMG_BASE}${p}`);
      if (imgs.length && !seen.has(imgs[0])) {
        seen.add(imgs[0]);
        candidates.push({
          title: ex.name,
          url: imgs[0],
          frames: imgs,
          source: 'Free Exercise DB'
        });
      }
    });
  } catch (err) {
    // fallback silencioso
  }

  // 2. ExerciseDB V1 OSS (opcional para busca manual de GIF)
  try {
    const res = await fetch(`${EXERCISEDB_OSS_SEARCH}${encodeURIComponent(searchTerm)}&limit=6`);
    if (res.ok) {
      const json = await res.json();
      const list = json?.data?.exercises || json?.data || (Array.isArray(json) ? json : []);
      list.forEach(item => {
        const url = item.gifUrl || item.imageUrl || '';
        if (url && !seen.has(url)) {
          seen.add(url);
          candidates.push({
            title: item.name || searchTerm,
            url,
            frames: [],
            source: 'ExerciseDB GIF'
          });
        }
      });
    }
  } catch (err) {
    // fallback silencioso
  }

  return candidates;
}

export function getDefaultPoolEntryForName(name, fdbId = '') {
  if (fdbId) {
    const byFdb = EXERCISE_POOL.find(p => p.fdbId === fdbId);
    if (byFdb) return byFdb;
  }
  const lower = String(name || '').toLowerCase().trim();
  if (!lower) return null;
  const exact = EXERCISE_POOL.find(
    p => p.name.toLowerCase() === lower ||
      p.nameEn.toLowerCase() === lower ||
      (p.aliases || []).some(a => a.toLowerCase() === lower)
  );
  if (exact) return exact;
  return EXERCISE_POOL.find(
    p => lower.includes(p.name.toLowerCase()) ||
      p.name.toLowerCase().includes(lower) ||
      lower.includes(p.nameEn.toLowerCase()) ||
      (p.aliases || []).some(a => lower.includes(a.toLowerCase()) || a.toLowerCase().includes(lower))
  ) || null;
}
