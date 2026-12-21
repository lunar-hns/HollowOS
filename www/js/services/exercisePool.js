/**
 * Piscina completa de Exercícios & Alongamentos (Academia, Casa, Praça e Mobilidade)
 * + Buscador dinâmico online gratuito (ExerciseDB OSS GIFs + free-exercise-db)
 * para permitir rebuscar outra imagem/GIF a qualquer momento caso algum link saia do ar.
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

/**
 * Catálogo curado de exercícios e alongamentos prontos para adicionar aos treinos.
 * Cada item tem: grupo muscular, ambiente, termo de busca em inglês (enQuery),
 * pasta no free-exercise-db (fdbId), demoKey (SVG offline) e instrução técnica.
 */
export const EXERCISE_POOL = [
  /* ==================== PEITO ==================== */
  { id: 'pl_sup_maq', name: 'Supino máquina', group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'machine chest press', fdbId: 'Machine_Bench_Press', note: 'Escápulas encaixadas, controle na volta, leve próximo da falha.' },
  { id: 'pl_db_inc', name: 'Dumbbell press 30° (Supino inclinado)', group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'incline dumbbell press', fdbId: 'Incline_Dumbbell_Press', note: 'Banco a 30°, cotovelos levemente fechados, amplitude completa.' },
  { id: 'pl_cruc_maq', name: 'Crucifixo na máquina (Peck Deck)', group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'butterfly machine fly', fdbId: 'Butterfly', note: 'Foco em pico de contração do peitoral sem curvar os ombros.' },
  { id: 'pl_sup_reto', name: 'Supino reto com barra', group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'barbell bench press', fdbId: 'Barbell_Bench_Press_-_Medium_Grip', note: 'Pés firmes no chão, barra descendo até tocar a linha do peito.' },
  { id: 'pl_cross', name: 'Crossover na polia', group: 'Peitoral', env: 'academia', demoKey: 'push', enQuery: 'cable crossover', fdbId: 'Cable_Crossover', note: 'Tronco estável, feche os braços à frente contraindo o peitoral.' },

  /* ==================== OMBROS ==================== */
  { id: 'pl_el_front', name: 'Elevação frontal', group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'front dumbbell raise', fdbId: 'Front_Dumbbell_Raise', note: 'Suba até a linha dos ombros sem jogar o tronco.' },
  { id: 'pl_el_lat', name: 'Elevação lateral', group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'side lateral raise', fdbId: 'Side_Lateral_Raise', note: 'Cotovelos levemente flexionados; pode variar entre halteres, máquina e polia.' },
  { id: 'pl_desenv', name: 'Desenvolvimento com halteres', group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'dumbbell shoulder press', fdbId: 'Dumbbell_Shoulder_Press', note: 'Empurre acima da cabeça mantendo o core estável.' },
  { id: 'pl_cruc_inv', name: 'Crucifixo inverso (Posterior de ombro)', group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'reverse flyes', fdbId: 'Reverse_Flyes', note: 'Opcional para ênfase extra em deltoide posterior.' },
  { id: 'pl_facepull', name: 'Face Pull na polia', group: 'Ombro', env: 'academia', demoKey: 'shoulder', enQuery: 'face pull', fdbId: 'Face_Pull', note: 'Puxe a corda em direção à testa abrindo os cotovelos.' },

  /* ==================== TRÍCEPS ==================== */
  { id: 'pl_tri_testa', name: 'Tríceps testa na polia', group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'cable lying triceps extension', fdbId: 'Cable_Lying_Triceps_Extension', note: 'Menor sobrecarga nos cotovelos, tensão constante na polia.' },
  { id: 'pl_tri_corda', name: 'Tríceps pulley (corda)', group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'triceps pushdown rope', fdbId: 'Triceps_Pushdown_-_Rope_Attachment', note: 'Cotovelos colados ao tronco, abra a corda no final.' },
  { id: 'pl_tri_frances', name: 'Tríceps francês', group: 'Tríceps', env: 'academia', demoKey: 'curl', enQuery: 'overhead triceps extension', fdbId: 'Standing_Dumbbell_Triceps_Extension', note: 'Foco na cabeça longa do tríceps com alongamento máximo.' },

  /* ==================== COSTAS ==================== */
  { id: 'pl_pulley_fr', name: 'Pulley frente (Puxada aberta)', group: 'Costas', env: 'academia', demoKey: 'pull', enQuery: 'wide grip lat pulldown', fdbId: 'Wide-Grip_Lat_Pulldown', note: 'Deprima as escápulas e puxe em direção ao alto do peito.' },
  { id: 'pl_rem_baixa', name: 'Remada baixa', group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'seated cable rows', fdbId: 'Seated_Cable_Rows', note: 'Ênfase na lateral das costas, coluna alinhada.' },
  { id: 'pl_pux_alta', name: 'Puxada alta (Triângulo / Neutra)', group: 'Costas', env: 'academia', demoKey: 'pull', enQuery: 'close grip front lat pulldown', fdbId: 'Close-Grip_Front_Lat_Pulldown', note: 'Foco em alongar bem a dorsal no topo do movimento.' },
  { id: 'pl_rem_aberta', name: 'Remada aberta (Máquina / Cavalinho)', group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'leverage iso row', fdbId: 'Leverage_Iso_Row', note: 'Esmagando o centro das costas (trapézio médio e romboides).' },
  { id: 'pl_serrote', name: 'Remada unilateral (Serrote)', group: 'Costas', env: 'academia', demoKey: 'row', enQuery: 'one arm dumbbell row', fdbId: 'One-Arm_Dumbbell_Row', note: 'Puxe o halter em direção ao quadril mantendo o tronco firme.' },

  /* ==================== BÍCEPS ==================== */
  { id: 'pl_rosca_dir', name: 'Rosca direta', group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'barbell curl', fdbId: 'Barbell_Curl', note: 'Sem roubar com a lombar, controle total na descida.' },
  { id: 'pl_rosca_45', name: 'Rosca 45° (Banco inclinado)', group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'incline dumbbell curl', fdbId: 'Incline_Dumbbell_Curl', note: 'Braços atrás da linha do tronco para alongar bem o bíceps.' },
  { id: 'pl_rosca_mart', name: 'Rosca martelo', group: 'Bíceps', env: 'academia', demoKey: 'curl', enQuery: 'hammer curls', fdbId: 'Hammer_Curls', note: 'Foco em braquial e antebraços.' },

  /* ==================== PERNAS & PANTURRILHA ==================== */
  { id: 'pl_agach_liv', name: 'Agachamento livre', group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'barbell squat', fdbId: 'Barbell_Squat', note: 'Descontar séries de aquecimento; desça profundo mantendo coluna neutra.' },
  { id: 'pl_legpress', name: 'Leg press 45°', group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'leg press', fdbId: 'Leg_Press', note: 'Mantém carga alta poupando a lombar; não tire o quadril do banco.' },
  { id: 'pl_extensora', name: 'Cadeira extensora', group: 'Quadríceps', env: 'academia', demoKey: 'squat', enQuery: 'leg extensions', fdbId: 'Leg_Extensions', note: 'Foco no reto femoral; segure 1s no topo.' },
  { id: 'pl_mesa_flex', name: 'Mesa flexora', group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'lying leg curls', fdbId: 'Lying_Leg_Curls', note: 'Quadril firme na mesa sem levantar na contração.' },
  { id: 'pl_cad_flex', name: 'Cadeira flexora', group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'seated leg curl', fdbId: 'Seated_Leg_Curl', note: 'Excelente alongamento inicial do posterior de coxa.' },
  { id: 'pl_stiff', name: 'Stiff', group: 'Posterior', env: 'academia', demoKey: 'hinge', enQuery: 'stiff legged barbell deadlift', fdbId: 'Stiff-Legged_Barbell_Deadlift', note: 'Barra rente às pernas, quadril para trás; trabalha posterior e glúteo.' },
  { id: 'pl_pant_pe', name: 'Panturrilha em pé (máquina)', group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'standing calf raises', fdbId: 'Standing_Calf_Raises', note: 'Pausa de 1s embaixo alongando e 1s em cima contraindo.' },
  { id: 'pl_pant_sent', name: 'Panturrilha sentada', group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'seated calf raise', fdbId: 'Seated_Calf_Raise', note: 'Ênfase maior no sóleo com amplitude máxima.' },
  { id: 'pl_pant_leg', name: 'Panturrilha no leg press', group: 'Panturrilha', env: 'academia', demoKey: 'squat', enQuery: 'calf press on leg press', fdbId: 'Calf_Press_On_The_Leg_Press_Machine', note: 'Alternativa: fazer em pé unilateral.' },

  /* ==================== CASA (SEM EQUIPAMENTOS) ==================== */
  { id: 'pl_flex_trad', name: 'Flexão de braço tradicional', group: 'Peitoral', env: 'casa', demoKey: 'pushup', enQuery: 'pushups', fdbId: 'Pushups', note: 'Corpo em prancha rígida, descida lenta em 3s.' },
  { id: 'pl_flex_decl', name: 'Flexão declinada (pés elevados)', group: 'Peitoral', env: 'casa', demoKey: 'pushup', enQuery: 'decline push-up', fdbId: 'Decline_Push-Up', note: 'Pés no sofá ou cadeira para maior ênfase superior.' },
  { id: 'pl_flex_diam', name: 'Flexão diamante', group: 'Tríceps', env: 'casa', demoKey: 'pushup', enQuery: 'close grip pushup', fdbId: 'Push-Ups_-_Close_Triceps_Position', note: 'Mãos próximas formando um triângulo; foco forte em tríceps.' },
  { id: 'pl_flex_pike', name: 'Flexão Pike (Ombros)', group: 'Ombro', env: 'casa', demoKey: 'shoulder', enQuery: 'pike push up', fdbId: 'Handstand_Push-Ups', note: 'Quadril elevado em V invertido simulando desenvolvimento.' },
  { id: 'pl_agach_bw', name: 'Agachamento livre cadenciado (3-1-1)', group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'bodyweight squat', fdbId: 'Bodyweight_Squat', note: '3s descendo, 1s embaixo, sobe firme.' },
  { id: 'pl_avanco', name: 'Avanço / Afundo alternado', group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'bodyweight walking lunge', fdbId: 'Bodyweight_Walking_Lunge', note: 'Passada controlada mantendo o tronco ereto.' },
  { id: 'pl_ponte_glut', name: 'Ponte de glúteo unilateral', group: 'Posterior', env: 'casa', demoKey: 'hinge', enQuery: 'single leg glute bridge', fdbId: 'Single_Leg_Glute_Bridge', note: 'Contraia forte o glúteo por 1s no topo.' },
  { id: 'pl_superman', name: 'Superman / Prone Cobra', group: 'Costas', env: 'casa', demoKey: 'core', enQuery: 'superman', fdbId: 'Superman', note: 'Fortalece cadeia posterior e lombar sem equipamentos.' },
  { id: 'pl_walkout', name: 'Walkout (Minhoca / Inchworm)', group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'inchworm', fdbId: 'Inchworm', note: 'Caminhe com as mãos até prancha estendida e retorne.' },
  { id: 'pl_prancha', name: 'Prancha isométrica', group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'plank', fdbId: 'Plank', note: 'Abdômen e glúteos contraídos, sem deixar o quadril cair.' },
  { id: 'pl_prancha_lat', name: 'Prancha lateral', group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'side bridge', fdbId: 'Side_Bridge', note: 'Estabilidade de oblíquos e quadril.' },
  { id: 'pl_mclimber', name: 'Mountain Climbers (Escalador)', group: 'Core', env: 'casa', demoKey: 'core', enQuery: 'mountain climbers', fdbId: 'Mountain_Climbers', note: 'Ritmo constante mantendo o quadril estável.' },
  { id: 'pl_jump_sq', name: 'Agachamento com salto', group: 'Quadríceps', env: 'casa', demoKey: 'squat', enQuery: 'freehand jump squat', fdbId: 'Freehand_Jump_Squat', note: 'Aterrisse suavemente absorvendo o impacto.' },

  /* ==================== PRAÇA (CALISTENIA) ==================== */
  { id: 'pl_pullup', name: 'Barra fixa pronada (Pull-up)', group: 'Costas', env: 'praca', demoKey: 'pull', enQuery: 'pullups', fdbId: 'Pullups', note: 'Peito em direção à barra, sem balançar as pernas.' },
  { id: 'pl_chinup', name: 'Barra fixa supinada (Chin-up)', group: 'Bíceps', env: 'praca', demoKey: 'pull', enQuery: 'chin-up', fdbId: 'Chin-Up', note: 'Palmas voltadas para você; excelente para dorsais e bíceps.' },
  { id: 'pl_dips', name: 'Paralelas (Dips)', group: 'Peitoral', env: 'praca', demoKey: 'pushup', enQuery: 'dips chest version', fdbId: 'Dips_-_Chest_Version', note: 'Incline o tronco levemente à frente para mais peito.' },
  { id: 'pl_inv_row', name: 'Remada australiana na barra baixa', group: 'Costas', env: 'praca', demoKey: 'row', enQuery: 'inverted row', fdbId: 'Inverted_Row', note: 'Corpo reto como prancha, puxe o peito até tocar a barra.' },
  { id: 'pl_bulgarian', name: 'Agachamento búlgaro no banco', group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'single leg squat', fdbId: 'Split_Squats', note: 'Pé de trás apoiado no banco; máximo trabalho unilateral.' },
  { id: 'pl_pistol', name: 'Agachamento Pistol assistido', group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'pistol squat', fdbId: 'One_Leg_Barbell_Squat', note: 'Segure levemente no poste apenas para equilíbrio.' },
  { id: 'pl_boxjump', name: 'Salto no banco (Box Jump)', group: 'Quadríceps', env: 'praca', demoKey: 'squat', enQuery: 'front box jump', fdbId: 'Front_Box_Jump', note: 'Aterrissagem macia com os dois pés no banco.' },
  { id: 'pl_hleg', name: 'Elevação de pernas na barra (Hanging Leg Raise)', group: 'Core', env: 'praca', demoKey: 'core', enQuery: 'hanging leg raise', fdbId: 'Hanging_Leg_Raise', note: 'Enrole a pelve para cima com controle, sem embalo.' },

  /* ==================== ALONGAMENTOS & MOBILIDADE ==================== */
  { id: 'pl_st_ombro', name: 'Rotação de ombros e braços', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'arm circles', fdbId: 'Arm_Circles', note: 'Círculos amplos para frente e para trás soltando as articulações.' },
  { id: 'pl_st_gato', name: 'Gato-Camelo (Mobilidade torácica)', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'cat stretch', fdbId: 'Cat_Stretch', note: 'Alterne arredondando e arqueando a coluna no ritmo da respiração.' },
  { id: 'pl_st_peito', name: 'Alongamento de peitoral na parede', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'chest stretch', fdbId: 'Dynamic_Chest_Stretch', note: 'Braço apoiado a 90°, abra o peito suavemente.' },
  { id: 'pl_st_quadril', name: 'Mobilidade de flexores do quadril (Avanço)', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'kneeling hip flexor', fdbId: 'Kneeling_Hip_Flexor', note: 'Empurre o quadril à frente mantendo o abdômen firme.' },
  { id: 'pl_st_post', name: 'Alongamento de posterior de coxa', group: 'Alongamento', env: 'alongamento', demoKey: 'hinge', enQuery: 'hamstring stretch', fdbId: 'Hamstring_Stretch', note: 'Coluna neutra inclinando o tronco a partir do quadril.' },
  { id: 'pl_st_crianca', name: 'Postura da criança (Dorsal & Lombar)', group: 'Alongamento', env: 'alongamento', demoKey: 'core', enQuery: 'childs pose', fdbId: 'Childs_Pose', note: 'Braços estendidos à frente, respire fundo expandindo as costelas.' },
  { id: 'pl_st_gluteo', name: 'Alongamento de glúteo / piriforme (Figura 4)', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'piriformis stretch', fdbId: 'Seated_Glute', note: 'Cruze o tornozelo sobre o joelho oposto e aproxime com suavidade.' },
  { id: 'pl_st_pant', name: 'Alongamento de panturrilha na parede', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'calf stretch', fdbId: 'Calf_Stretch_Hands_Against_Wall', note: 'Calcanhar de trás firme no solo.' },
  { id: 'pl_st_quad', name: 'Alongamento de quadríceps em pé', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'quad stretch', fdbId: 'All_Fours_Quad_Stretch', note: 'Segure o pé atrás mantendo os joelhos alinhados.' },
  { id: 'pl_st_triceps', name: 'Alongamento de tríceps acima da cabeça', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'triceps stretch', fdbId: 'Triceps_Stretch', note: 'Puxe suavemente o cotovelo atrás da cabeça.' },
  { id: 'pl_st_mundo', name: 'World\'s Greatest Stretch (Mobilidade Global)', group: 'Alongamento', env: 'alongamento', demoKey: 'stretch', enQuery: 'worlds greatest stretch', fdbId: 'World_s_Greatest_Stretch', note: 'Avanço fundo + rotação torácica abrindo o braço para o teto.' }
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

/**
 * Busca imagens/GIFs alternativos gratuitos na internet (ExerciseDB OSS GIFs + free-exercise-db).
 * Usado pelo botão "↻ Rebuscar outra imagem/GIF" quando o usuário quer trocar ou recuperar uma mídia fora do ar.
 */
export async function searchExerciseMediaOnline(queryPtOrEn) {
  const raw = String(queryPtOrEn || '').trim();
  if (!raw) return [];

  // Tenta encontrar enQuery equivalente na nossa piscina se o usuário passou nome em português
  const poolMatch = EXERCISE_POOL.find(
    p => p.name.toLowerCase() === raw.toLowerCase() || raw.toLowerCase().includes(p.name.toLowerCase())
  );
  const searchTerm = poolMatch ? poolMatch.enQuery : raw;
  const words = searchTerm.toLowerCase().split(/\s+/).filter(w => w.length > 2);

  const candidates = [];
  const seen = new Set();

  // 1. ExerciseDB V1 OSS (GIFs animados reais)
  try {
    const res = await fetch(`${EXERCISEDB_OSS_SEARCH}${encodeURIComponent(searchTerm)}&limit=8`);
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
    // fallback silencioso para a próxima fonte
  }

  // 2. free-exercise-db (GitHub open-source — 800+ exercícios com fotos 0.jpg / 1.jpg)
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

  return candidates;
}

export function getDefaultPoolEntryForName(name) {
  const lower = String(name || '').toLowerCase();
  return EXERCISE_POOL.find(
    p => p.name.toLowerCase() === lower || lower.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(lower)
  ) || null;
}
