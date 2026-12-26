import { logError } from './logger.js';
/**
 * Catálogo de exercícios e alongamentos (Academia, Casa, Praça e Mobilidade).
 * - Fotos de início e fim embutidas no app (assets/exercises, do free-exercise-db, domínio público):
 *   a animação de 2 quadros funciona sempre, inclusive offline.
 * - GIF contínuo do ExerciseDB v1, quando há internet.
 */

const FDB_IMG_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const FDB_JSON_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';
const EXERCISEDB_ENDPOINTS = [
  'https://oss.exercisedb.dev/api/v1/exercises',
  'https://exercisedb-api.vercel.app/api/v1/exercises'
];

/** Exercícios com fotos embutidas no app. */
let bundledIds = null;
function isBundled(folderId) {
  if (!bundledIds) bundledIds = new Set(EXERCISE_POOL.map(p => p.fdbId).filter(Boolean));
  return bundledIds.has(folderId);
}

export function fdbFrames(folderId) {
  if (!folderId) return [];
  if (isBundled(folderId)) {
    return [`./assets/exercises/${folderId}-0.webp`, `./assets/exercises/${folderId}-1.webp`];
  }
  return [
    `${FDB_IMG_BASE}${folderId}/0.jpg`,
    `${FDB_IMG_BASE}${folderId}/1.jpg`
  ];
}

export const EXERCISE_POOL = [
  /* ==================== PEITO ==================== */
  { id: 'pl_sup_maq', name: 'Supino máquina', nameEn: 'Machine Bench Press', aliases: ['Supino articulado', 'Chest Press'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'lever chest press', gifQuery: 'lever chest press', fdbId: 'Machine_Bench_Press', note: 'Escápulas encaixadas, controle na volta, leve próximo da falha.' },
  { id: 'pl_db_inc', name: 'Supino inclinado 30°', nameEn: 'Incline Dumbbell Press', aliases: ['Supino inclinado halter', 'Incline Chest Press'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'dumbbell incline bench press', gifQuery: 'dumbbell incline bench press', fdbId: 'Incline_Dumbbell_Press', note: 'Banco a 30°, cotovelos levemente fechados, amplitude completa.' },
  { id: 'pl_cruc_maq', name: 'Crucifixo na máquina', nameEn: 'Peck Deck / Butterfly', aliases: ['Voador', 'Pec Deck Fly'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'lever seated fly', gifQuery: 'lever seated fly', fdbId: 'Butterfly', note: 'Foco em pico de contração do peitoral sem curvar os ombros.' },
  { id: 'pl_sup_reto', name: 'Supino reto com barra', nameEn: 'Barbell Bench Press', aliases: ['Supino livre', 'Flat Bench Press'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'barbell bench press', gifQuery: 'barbell bench press', fdbId: 'Barbell_Bench_Press_-_Medium_Grip', note: 'Pés firmes no chão, barra descendo até tocar a linha do peito.' },
  { id: 'pl_cross', name: 'Crossover na polia', nameEn: 'Cable Crossover', aliases: ['Crucifixo polia', 'Cable Fly'], group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'cable standing fly', gifQuery: 'cable standing fly', fdbId: 'Cable_Crossover', note: 'Tronco estável, feche os braços à frente contraindo o peitoral.' },

  /* ==================== OMBROS ==================== */
  { id: 'pl_el_front', name: 'Elevação frontal', nameEn: 'Front Dumbbell Raise', aliases: ['Elevação anterior', 'Front Raise'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'dumbbell front raise', gifQuery: 'dumbbell front raise', fdbId: 'Front_Dumbbell_Raise', note: 'Suba até a linha dos ombros sem jogar o tronco.' },
  { id: 'pl_el_lat', name: 'Elevação lateral', nameEn: 'Side Lateral Raise', aliases: ['Abdução de ombro', 'Lateral Raise'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'dumbbell lateral raise', gifQuery: 'dumbbell lateral raise', fdbId: 'Side_Lateral_Raise', note: 'Cotovelos levemente flexionados; pode variar entre halteres, máquina e polia.' },
  { id: 'pl_desenv', name: 'Desenvolvimento com halteres', nameEn: 'Dumbbell Shoulder Press', aliases: ['Desenvolvimento ombro', 'Overhead Press'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'dumbbell seated shoulder press', gifQuery: 'dumbbell seated shoulder press', fdbId: 'Dumbbell_Shoulder_Press', note: 'Empurre acima da cabeça mantendo o core estável.' },
  { id: 'pl_cruc_inv', name: 'Crucifixo inverso', nameEn: 'Reverse Flyes', aliases: ['Voador inverso', 'Rear Delt Fly'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'dumbbell rear fly', gifQuery: 'dumbbell rear fly', fdbId: 'Reverse_Flyes', note: 'Ênfase em deltoide posterior sem encolher os ombros.' },
  { id: 'pl_facepull', name: 'Face Pull na polia', nameEn: 'Cable Face Pull', aliases: ['Puxada para o rosto', 'Rope Face Pull'], group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'cable rear delt row (with rope)', gifQuery: 'cable rear delt row', fdbId: 'Face_Pull', note: 'Puxe a corda em direção à testa abrindo os cotovelos.' },

  /* ==================== TRÍCEPS ==================== */
  { id: 'pl_tri_testa', name: 'Tríceps testa na polia', nameEn: 'Cable Lying Triceps Extension', aliases: ['Tríceps testa', 'Skull Crusher'], group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'cable lying triceps extension', gifQuery: 'cable lying triceps extension', fdbId: 'Cable_Lying_Triceps_Extension', note: 'Menor sobrecarga nos cotovelos, tensão constante na polia.' },
  { id: 'pl_tri_corda', name: 'Tríceps pulley corda', nameEn: 'Triceps Rope Pushdown', aliases: ['Tríceps corda', 'Cable Pushdown'], group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'cable pushdown (with rope attachment)', gifQuery: 'cable pushdown rope', fdbId: 'Triceps_Pushdown_-_Rope_Attachment', note: 'Cotovelos colados ao tronco, abra a corda no final.' },
  { id: 'pl_tri_frances', name: 'Tríceps francês', nameEn: 'Overhead Dumbbell Triceps Extension', aliases: ['Extensão acima da cabeça', 'French Press'], group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'dumbbell standing triceps extension', gifQuery: 'dumbbell standing triceps extension', fdbId: 'Standing_Dumbbell_Triceps_Extension', note: 'Foco na cabeça longa do tríceps com alongamento máximo.' },

  /* ==================== COSTAS ==================== */
  { id: 'pl_pulley_fr', name: 'Pulley frente aberto', nameEn: 'Wide-Grip Lat Pulldown', aliases: ['Puxador frente', 'Puxada aberta'], group: 'Costas', env: 'academia', demoKey: 'pull', enQuery: 'cable wide grip lat pulldown', gifQuery: 'cable wide grip lat pulldown', fdbId: 'Wide-Grip_Lat_Pulldown', note: 'Deprima as escápulas e puxe em direção ao alto do peito.' },
  { id: 'pl_rem_baixa', name: 'Remada baixa', nameEn: 'Seated Cable Row', aliases: ['Remada triângulo', 'Cable Row'], group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'cable seated row', gifQuery: 'cable seated row', fdbId: 'Seated_Cable_Rows', note: 'Ênfase na lateral das costas, coluna alinhada.' },
  { id: 'pl_pux_alta', name: 'Puxada alta neutra', nameEn: 'Close-Grip Lat Pulldown', aliases: ['Puxador triângulo', 'Neutral Lat Pulldown'], group: 'Costas', env: 'academia', demoKey: 'pull', enQuery: 'cable pulldown', gifQuery: 'cable lat pulldown', fdbId: 'Close-Grip_Front_Lat_Pulldown', note: 'Foco em alongar bem a dorsal no topo do movimento.' },
  { id: 'pl_rem_aberta', name: 'Remada aberta máquina', nameEn: 'Leverage Iso Row', aliases: ['Remada articulada', 'Machine Row'], group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'lever seated row', gifQuery: 'lever seated row', fdbId: 'Leverage_Iso_Row', note: 'Esmagando o centro das costas (trapézio médio e romboides).' },
  { id: 'pl_serrote', name: 'Remada unilateral serrote', nameEn: 'One-Arm Dumbbell Row', aliases: ['Remada serrote', 'Single-Arm Row'], group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'dumbbell one arm bent-over row', gifQuery: 'dumbbell bent over row', fdbId: 'One-Arm_Dumbbell_Row', note: 'Puxe o halter em direção ao quadril mantendo o tronco firme.' },

  /* ==================== BÍCEPS ==================== */
  { id: 'pl_rosca_dir', name: 'Rosca direta', nameEn: 'Barbell Curl', aliases: ['Rosca barra', 'Standing Bicep Curl'], group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'barbell curl', gifQuery: 'barbell curl', fdbId: 'Barbell_Curl', note: 'Sem roubar com a lombar, controle total na descida.' },
  { id: 'pl_rosca_45', name: 'Rosca 45° inclinado', nameEn: 'Incline Dumbbell Curl', aliases: ['Rosca banco inclinado', 'Incline Curl'], group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'dumbbell incline biceps curl', gifQuery: 'dumbbell incline biceps curl', fdbId: 'Incline_Dumbbell_Curl', note: 'Braços atrás da linha do tronco para alongar bem o bíceps.' },
  { id: 'pl_rosca_mart', name: 'Rosca martelo', nameEn: 'Hammer Curls', aliases: ['Martelo halter', 'Neutral Grip Curl'], group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'dumbbell hammer curl', gifQuery: 'dumbbell hammer curl', fdbId: 'Hammer_Curls', note: 'Foco em braquial e antebraços.' },

  /* ==================== PERNAS & PANTURRILHA ==================== */
  { id: 'pl_agach_liv', name: 'Agachamento livre', nameEn: 'Barbell Squat', aliases: ['Agachamento barra', 'Back Squat'], group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'barbell full squat', gifQuery: 'barbell full squat', fdbId: 'Barbell_Squat', note: 'Descontar séries de aquecimento; desça profundo mantendo coluna neutra.' },
  { id: 'pl_legpress', name: 'Leg press 45°', nameEn: 'Leg Press', aliases: ['Prensa de pernas', '45° Leg Press'], group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'sled 45 leg press', gifQuery: 'sled 45 leg press', fdbId: 'Leg_Press', note: 'Mantém carga alta poupando a lombar; não tire o quadril do banco.' },
  { id: 'pl_extensora', name: 'Cadeira extensora', nameEn: 'Leg Extensions', aliases: ['Extensora', 'Quad Extension'], group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'lever leg extension', gifQuery: 'lever leg extension', fdbId: 'Leg_Extensions', note: 'Foco no reto femoral; segure 1s no topo.' },
  { id: 'pl_mesa_flex', name: 'Mesa flexora', nameEn: 'Lying Leg Curls', aliases: ['Flexora deitada', 'Prone Leg Curl'], group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'lever lying leg curl', gifQuery: 'lever lying leg curl', fdbId: 'Lying_Leg_Curls', note: 'Quadril firme na mesa sem levantar na contração.' },
  { id: 'pl_cad_flex', name: 'Cadeira flexora', nameEn: 'Seated Leg Curl', aliases: ['Flexora sentada', 'Hamstring Curl'], group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'lever seated leg curl', gifQuery: 'lever seated leg curl', fdbId: 'Seated_Leg_Curl', note: 'Excelente alongamento inicial do posterior de coxa.' },
  { id: 'pl_stiff', name: 'Stiff com barra', nameEn: 'Stiff-Legged Barbell Deadlift', aliases: ['Levantamento Stiff', 'Romanian Deadlift / RDL'], group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'barbell straight leg deadlift', gifQuery: 'barbell straight leg deadlift', fdbId: 'Stiff-Legged_Barbell_Deadlift', note: 'Barra rente às pernas, quadril para trás; trabalha posterior e glúteo.' },
  { id: 'pl_pant_pe', name: 'Panturrilha em pé', nameEn: 'Standing Calf Raises', aliases: ['Gêmeos em pé', 'Calf Raise'], group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'lever standing calf raise', gifQuery: 'standing calf raise', fdbId: 'Standing_Calf_Raises', note: 'Pausa de 1s embaixo alongando e 1s em cima contraindo.' },
  { id: 'pl_pant_sent', name: 'Panturrilha sentada', nameEn: 'Seated Calf Raise', aliases: ['Gêmeos sentado', 'Soleus Raise'], group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'lever seated calf raise', gifQuery: 'seated calf raise', fdbId: 'Seated_Calf_Raise', note: 'Ênfase maior no sóleo com amplitude máxima.' },
  { id: 'pl_pant_leg', name: 'Panturrilha no leg press', nameEn: 'Calf Press on Leg Press', aliases: ['Flexão plantar leg', 'Leg Press Calf Raise'], group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'sled 45 calf press', gifQuery: 'sled calf press', fdbId: 'Calf_Press_On_The_Leg_Press_Machine', note: 'Alternativa: fazer em pé unilateral.' },

  /* ==================== CASA (SEM EQUIPAMENTOS) ==================== */
  { id: 'pl_flex_trad', name: 'Flexão tradicional', nameEn: 'Push-Ups', aliases: ['Flexão de braço', 'Standard Push-Up'], group: 'Peitoral', env: 'casa', demoKey: 'pushup', enQuery: 'push-up', gifQuery: 'push-up', fdbId: 'Pushups', note: 'Corpo em prancha rígida, descida lenta em 3s.' },
  { id: 'pl_flex_decl', name: 'Flexão declinada', nameEn: 'Decline Push-Up', aliases: ['Flexão pés elevados', 'Elevated Push-Up'], group: 'Peitoral', env: 'casa', demoKey: 'pushup', enQuery: 'decline push-up', gifQuery: 'decline push-up', fdbId: 'Decline_Push-Up', note: 'Pés no sofá ou cadeira para maior ênfase superior.' },
  { id: 'pl_flex_diam', name: 'Flexão diamante', nameEn: 'Close-Grip Diamond Push-Up', aliases: ['Flexão fechada', 'Diamond Push-Up'], group: 'Tríceps', env: 'casa', demoKey: 'pushup', enQuery: 'diamond push-up', gifQuery: 'diamond push-up', fdbId: 'Push-Ups_-_Close_Triceps_Position', note: 'Mãos próximas formando um triângulo; foco forte em tríceps.' },
  { id: 'pl_flex_pike', name: 'Flexão Pike (Ombros)', nameEn: 'Pike / Handstand Push-Up', aliases: ['Flexão invertida', 'Pike Push-Up'], group: 'Ombro', env: 'casa', demoKey: 'shoulder', enQuery: 'pike push-up', gifQuery: 'pike push-up', fdbId: 'Handstand_Push-Ups', note: 'Quadril elevado em V invertido simulando desenvolvimento.' },
  { id: 'pl_agach_bw', name: 'Agachamento cadenciado', nameEn: 'Bodyweight Squat', aliases: ['Agachamento livre peso corporal', 'Air Squat'], group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'bodyweight squat', gifQuery: 'air squat', fdbId: 'Bodyweight_Squat', note: '3s descendo, 1s embaixo, sobe firme.' },
  { id: 'pl_avanco', name: 'Avanço alternado', nameEn: 'Bodyweight Walking Lunge', aliases: ['Afundo caminhando', 'Walking Lunges'], group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'walking lunge', gifQuery: 'walking lunge', fdbId: 'Bodyweight_Walking_Lunge', note: 'Passada controlada mantendo o tronco ereto.' },
  { id: 'pl_ponte_glut', name: 'Ponte de glúteo unilateral', nameEn: 'Single-Leg Glute Bridge', aliases: ['Elevação pélvica unilateral', 'Glute Bridge'], group: 'Posterior', env: 'casa', demoKey: 'hinge', enQuery: 'single leg glute bridge', gifQuery: 'glute bridge', fdbId: 'Single_Leg_Glute_Bridge', note: 'Contraia forte o glúteo por 1s no topo.' },
  { id: 'pl_superman', name: 'Superman / Prone Cobra', nameEn: 'Superman Back Extension', aliases: ['Extensão lombar solo', 'Superman Hold'], group: 'Costas', env: 'casa', demoKey: 'core', enQuery: 'superman', gifQuery: 'superman', fdbId: 'Superman', note: 'Fortalece cadeia posterior e lombar sem equipamentos.' },
  { id: 'pl_walkout', name: 'Walkout (Minhoca)', nameEn: 'Inchworm Walkout', aliases: ['Caminhada das mãos', 'Inchworm'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'inchworm', gifQuery: 'inchworm', fdbId: 'Inchworm', note: 'Caminhe com as mãos até prancha estendida e retorne.' },
  { id: 'pl_prancha', name: 'Prancha isométrica', nameEn: 'Plank', aliases: ['Prancha abdominal', 'Forearm Plank'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'front plank', gifQuery: 'front plank', fdbId: 'Plank', note: 'Abdômen e glúteos contraídos, sem deixar o quadril cair.' },
  { id: 'pl_prancha_lat', name: 'Prancha lateral', nameEn: 'Side Plank / Side Bridge', aliases: ['Prancha oblíqua', 'Side Plank'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'side plank', gifQuery: 'side plank', fdbId: 'Side_Bridge', note: 'Estabilidade de oblíquos e quadril.' },
  { id: 'pl_mclimber', name: 'Escalador', nameEn: 'Mountain Climbers', aliases: ['Alpinista', 'Core Climber'], group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'mountain climber', gifQuery: 'mountain climber', fdbId: 'Mountain_Climbers', note: 'Ritmo constante mantendo o quadril estável.' },
  { id: 'pl_jump_sq', name: 'Agachamento com salto', nameEn: 'Freehand Jump Squat', aliases: ['Agachamento pliométrico', 'Jump Squat'], group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'jump squat', gifQuery: 'jump squat', fdbId: 'Freehand_Jump_Squat', note: 'Aterrisse suavemente absorvendo o impacto.' },

  /* ==================== PRAÇA (CALISTENIA) ==================== */
  { id: 'pl_pullup', name: 'Barra fixa pronada', nameEn: 'Pull-Up', aliases: ['Barra fixa aberta', 'Overhand Pull-Up'], group: 'Costas', env: 'praca', demoKey: 'pull', enQuery: 'pull-up', gifQuery: 'pull-up', fdbId: 'Pullups', note: 'Peito em direção à barra, sem balançar as pernas.' },
  { id: 'pl_chinup', name: 'Barra fixa supinada', nameEn: 'Chin-Up', aliases: ['Barra pegada invertida', 'Underhand Pull-Up'], group: 'Bíceps', env: 'praca', demoKey: 'pull', enQuery: 'chin-up', gifQuery: 'chin-up', fdbId: 'Chin-Up', note: 'Palmas voltadas para você; excelente para dorsais e bíceps.' },
  { id: 'pl_dips', name: 'Paralelas', nameEn: 'Chest Dips', aliases: ['Mergulho nas paralelas', 'Parallel Bar Dips'], group: 'Peitoral', env: 'praca', demoKey: 'pushup', enQuery: 'chest dip', gifQuery: 'chest dip', fdbId: 'Dips_-_Chest_Version', note: 'Incline o tronco levemente à frente para mais peito.' },
  { id: 'pl_inv_row', name: 'Remada australiana', nameEn: 'Inverted Row', aliases: ['Remada barra baixa', 'Bodyweight Row'], group: 'Costas', env: 'praca', demoKey: 'row', enQuery: 'inverted row', gifQuery: 'inverted row', fdbId: 'Inverted_Row', note: 'Corpo reto como prancha, puxe o peito até tocar a barra.' },
  { id: 'pl_bulgarian', name: 'Agachamento búlgaro', nameEn: 'Bulgarian Split Squat', aliases: ['Afundo búlgaro', 'Rear Foot Elevated Split Squat'], group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'bulgarian split squat', gifQuery: 'split squat', fdbId: 'One_Leg_Barbell_Squat', note: 'Pé de trás apoiado no banco; máximo trabalho unilateral.' },
  { id: 'pl_pistol', name: 'Agachamento Pistol', nameEn: 'Pistol Squat', aliases: ['Agachamento unilateral', 'Single-Leg Squat'], group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'single leg squat', gifQuery: 'single leg squat', fdbId: 'Kettlebell_Pistol_Squat', note: 'Segure levemente no poste para equilíbrio se precisar.' },
  { id: 'pl_boxjump', name: 'Salto no banco', nameEn: 'Front Box Jump', aliases: ['Salto na caixa', 'Box Jump'], group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'box jump', gifQuery: 'box jump', fdbId: 'Front_Box_Jump', note: 'Aterrissagem macia com os dois pés no banco.' },
  { id: 'pl_hleg', name: 'Elevação de pernas na barra', nameEn: 'Hanging Leg Raise', aliases: ['Abdominal na barra', 'Toes to Bar'], group: 'Core', env: 'praca', demoKey: 'core', enQuery: 'hanging leg raise', gifQuery: 'hanging leg raise', fdbId: 'Hanging_Leg_Raise', note: 'Enrole a pelve para cima com controle, sem embalo.' },

  /* ==================== ALONGAMENTOS & MOBILIDADE ==================== */
  { id: 'pl_st_ombro', name: 'Rotação de ombros', nameEn: 'Arm Circles', aliases: ['Círculos com braços', 'Shoulder Circles'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'arm circles', gifQuery: 'arm circles', fdbId: 'Arm_Circles', note: 'Círculos amplos para frente e para trás soltando as articulações.' },
  { id: 'pl_st_gato', name: 'Gato-Camelo', nameEn: 'Cat Stretch', aliases: ['Gato e Vaca', 'Cat-Cow Mobility'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'cat stretch', gifQuery: 'spine stretch', fdbId: 'Cat_Stretch', note: 'Alterne arredondando e arqueando a coluna no ritmo da respiração.' },
  { id: 'pl_st_peito', name: 'Peitoral na parede', nameEn: 'Chest & Shoulder Stretch', aliases: ['Abertura de peito', 'Doorway Chest Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'chest stretch', gifQuery: 'chest stretch', fdbId: 'Chest_And_Front_Of_Shoulder_Stretch', note: 'Braço apoiado a 90°, abra o peito suavemente.' },
  { id: 'pl_st_quadril', name: 'Flexores do quadril', nameEn: 'Kneeling Hip Flexor Stretch', aliases: ['Alongamento iliopsoas', 'Half-Kneeling Lunge Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'kneeling hip flexor stretch', gifQuery: 'hip flexor stretch', fdbId: 'Kneeling_Hip_Flexor', note: 'Empurre o quadril à frente mantendo o abdômen firme.' },
  { id: 'pl_st_post', name: 'Posterior de coxa', nameEn: 'Hamstring Stretch', aliases: ['Alongamento isquiotibiais', 'Seated Hamstring Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'hinge', enQuery: 'hamstring stretch', gifQuery: 'hamstring stretch', fdbId: 'Hamstring_Stretch', note: 'Coluna neutra inclinando o tronco a partir do quadril.' },
  { id: 'pl_st_crianca', name: 'Postura da criança', nameEn: 'Child\'s Pose', aliases: ['Balasana', 'Relaxamento lombar'], group: 'Alongamento', env: 'alongamento', demoKey: 'core', enQuery: 'child pose', gifQuery: 'lower back stretch', fdbId: 'Childs_Pose', note: 'Braços estendidos à frente, respire fundo expandindo as costelas.' },
  { id: 'pl_st_gluteo', name: 'Glúteo / Piriforme', nameEn: 'Seated Glute Stretch', aliases: ['Alongamento piriforme', 'Figure-4 Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'seated glute stretch', gifQuery: 'glute stretch', fdbId: 'Seated_Glute', note: 'Cruze o tornozelo sobre o joelho oposto e aproxime com suavidade.' },
  { id: 'pl_st_pant', name: 'Panturrilha na parede', nameEn: 'Wall Calf Stretch', aliases: ['Alongamento panturrilha', 'Calf Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'calf stretch', gifQuery: 'calf stretch', fdbId: 'Calf_Stretch_Hands_Against_Wall', note: 'Calcanhar de trás firme no solo.' },
  { id: 'pl_st_quad', name: 'Quadríceps em pé', nameEn: 'Standing Quad Stretch', aliases: ['Alongamento coxa anterior', 'Quad Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'standing quadriceps stretch', gifQuery: 'quadriceps stretch', fdbId: 'Quad_Stretch', note: 'Segure o pé atrás mantendo os joelhos alinhados.' },
  { id: 'pl_st_triceps', name: 'Tríceps acima da cabeça', nameEn: 'Overhead Triceps Stretch', aliases: ['Alongamento tríceps', 'Triceps Stretch'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'overhead triceps stretch', gifQuery: 'triceps stretch', fdbId: 'Triceps_Stretch', note: 'Puxe suavemente o cotovelo atrás da cabeça.' },
  { id: 'pl_st_mundo', name: 'Mobilidade Global', nameEn: 'World\'s Greatest Stretch', aliases: ['Maior alongamento do mundo', 'Thoracic Lunge Rotation'], group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'lunge twist stretch', gifQuery: 'lunge stretch', fdbId: 'Worlds_Greatest_Stretch', note: 'Avanço fundo + rotação torácica abrindo o braço para o teto.' }
];

/* -------------------- BUSCA DINÂMICA ONLINE DE GIFS FLUIDOS (EXERCISEDB V1 OSS) -------------------- */
let cachedFdbList = null;

async function getFreeExerciseDbIndex() {
  if (cachedFdbList) return cachedFdbList;
  const res = await fetch(FDB_JSON_URL);
  if (!res.ok) throw new Error('Catálogo free-exercise-db indisponível.');
  cachedFdbList = await res.json();
  return cachedFdbList;
}

/** Abaixo disso o resultado é outro exercício. */
const MIN_GIF_SCORE = 38;

function normalizeTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !['the', 'and', 'with', 'for', 'on', 'of', 'in', 'to'].includes(w));
}

function scoreExerciseMatch(candidateName, queryText) {
  const cand = String(candidateName || '').toLowerCase();
  const q = String(queryText || '').toLowerCase().trim();
  if (!cand || !q) return 0;
  if (cand === q) return 100;

  const qTokens = normalizeTokens(q);
  const cTokens = normalizeTokens(cand);
  if (!qTokens.length || !cTokens.length) return 0;

  let hits = 0;
  for (const qt of qTokens) {
    if (cTokens.some(ct => ct === qt || ct.startsWith(qt) || qt.startsWith(ct))) {
      hits += 1;
    }
  }
  const coverage = hits / qTokens.length;
  const precision = hits / cTokens.length;
  let score = coverage * 60 + precision * 30;
  if (cand.includes(q)) score += 20;
  return score;
}

/**
 * Consulta ExerciseDB v1 OSS (GIFs animados fluidos de movimento completo).
 * Tenta o endpoint principal e faz fallback para mirror se necessário.
 */
export async function fetchFluidExerciseGifs(query, limit = 25) {
  const clean = String(query || '').trim();
  if (!clean) return [];

  for (const base of EXERCISEDB_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5500);
      // O ExerciseDB trocou `search` por `name`: com o nome antigo ele ignora a busca e devolve a lista geral.
      const res = await fetch(`${base}?name=${encodeURIComponent(clean)}&limit=${limit}`, {
        signal: controller.signal
      });
      clearTimeout(t);
      if (!res.ok) continue;

      const json = await res.json();
      const rawList = json?.data?.exercises || json?.data || (Array.isArray(json) ? json : []);
      const valid = rawList
        .map(item => {
          const url = item.gifUrl || item.imageUrl || '';
          const title = item.name || clean;
          return {
            title,
            url,
            frames: [],
            isGif: /\.gif(\?|$)/i.test(url),
            source: 'GIF Fluido',
            score: scoreExerciseMatch(title, clean)
          };
        })
        .filter(x => x.url && x.isGif && x.score >= MIN_GIF_SCORE)
        .sort((a, b) => b.score - a.score);

      if (valid.length) return valid;
    } catch (err) {
      // tenta próximo mirror
    }
  }
  return [];
}

/**
 * Resolve o melhor GIF fluido único para um exercício (tenta query específica e depois mais curta).
 */
export async function findBestFluidGifUrl(itemOrQuery) {
  const rawName = typeof itemOrQuery === 'string' ? itemOrQuery : (itemOrQuery?.name || '');
  const poolMatch = typeof itemOrQuery === 'string'
    ? getDefaultPoolEntryForName(rawName)
    : getDefaultPoolEntryForName(itemOrQuery?.name, itemOrQuery?.fdbId);

  const primaryQuery = (
    (typeof itemOrQuery === 'object' && itemOrQuery?.gifQuery) ||
    poolMatch?.gifQuery ||
    poolMatch?.enQuery ||
    (typeof itemOrQuery === 'object' && (itemOrQuery?.nameEn || itemOrQuery?.enQuery)) ||
    rawName
  ).trim();

  if (!primaryQuery) return '';

  const tries = [primaryQuery];
  const tokens = normalizeTokens(primaryQuery);
  if (tokens.length > 2) {
    tries.push(tokens.slice(-2).join(' '));
  }

  for (const q of tries) {
    const gifs = await fetchFluidExerciseGifs(q);
    if (gifs.length) {
      return gifs[0].url;
    }
  }
  return '';
}

export async function searchExerciseMediaOnline(queryPtOrEn) {
  const raw = String(queryPtOrEn || '').trim();
  if (!raw) return [];

  const poolMatch = getDefaultPoolEntryForName(raw);
  const searchTerm = poolMatch ? (poolMatch.gifQuery || poolMatch.enQuery || poolMatch.nameEn) : raw;
  const words = searchTerm.toLowerCase().split(/\s+/).filter(w => w.length > 2);

  const candidates = [];
  const seen = new Set();

  // 1. GIFs animados fluidos (ExerciseDB v1 OSS) SEMPRE EM PRIMEIRO LUGAR!
  try {
    const gifs = await fetchFluidExerciseGifs(searchTerm);
    gifs.forEach(item => {
      if (item.url && !seen.has(item.url)) {
        seen.add(item.url);
        candidates.push(item);
      }
    });
  } catch (err) { logError('exercisePool.js:250', err); }

  // 2. Free Exercise DB como alternativa secundária caso o usuário queira foto estática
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
      .slice(0, 6);

    scored.forEach(({ ex }) => {
      const imgs = (ex.images || []).map(p => `${FDB_IMG_BASE}${p}`);
      if (imgs.length && !seen.has(imgs[0])) {
        seen.add(imgs[0]);
        candidates.push({
          title: ex.name,
          url: imgs[0],
          frames: imgs,
          isGif: false,
          source: 'Fotos (2 quadros)'
        });
      }
    });
  } catch (err) { logError('exercisePool.js:282', err); }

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
