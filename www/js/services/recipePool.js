/**
 * Pool de Receitas curadas e práticas do dia a dia brasileiro.
 * Cada receita inclui ingredientes, passo a passo e timers sugeridos para o Modo Cozinha.
 */
export const RECIPE_POOL = [
  {
    id: 'rc_ovos_tapioca',
    name: 'Tapioca Cremosa com Ovos e Queijo',
    category: 'cafe',
    kcal: 380,
    proteinG: 22,
    timeMin: 8,
    prepNote: 'Rápida na frigideira antiaderente, segura a fome até o almoço.',
    ingredients: [
      { name: 'Goma de tapioca hidratada', qty: 60, unit: 'g', batch: false },
      { name: 'Ovos inteiros', qty: 2, unit: 'un', batch: false },
      { name: 'Queijo minas ou muçarela', qty: 30, unit: 'g', batch: false },
      { name: 'Sal e orégano', qty: 1, unit: 'pitada', batch: false }
    ],
    steps: [
      'Aqueça a frigideira em fogo médio e espalhe a goma de tapioca peneirada.',
      'Quando firmar (1–2 min), vire e abaixe o fogo.',
      'Em outra boca (ou na mesma frigideira antes), mexa os ovos com sal e queijo até ficarem cremosos.',
      'Recheie a tapioca, dobre ao meio e sirva.'
    ],
    timers: [{ label: 'Tapioca na frigideira', minutes: 2 }, { label: 'Ovos mexidos', minutes: 4 }]
  },
  {
    id: 'rc_panqueca_banana',
    name: 'Panqueca Proteica de Banana e Aveia',
    category: 'cafe',
    kcal: 350,
    proteinG: 18,
    timeMin: 10,
    prepNote: 'Sem açúcar refinado; pode adicionar canela ou pasta de amendoim.',
    ingredients: [
      { name: 'Banana madura', qty: 1, unit: 'un', batch: false },
      { name: 'Ovos', qty: 2, unit: 'un', batch: false },
      { name: 'Aveia em flocos finos', qty: 35, unit: 'g', batch: false },
      { name: 'Canela em pó', qty: 1, unit: 'pitada', batch: false }
    ],
    steps: [
      'Amasse bem a banana com um garfo em uma tigela.',
      'Misture os ovos, a aveia e a canela até formar massa homogênea.',
      'Unte levemente a frigideira e despeje em fogo baixo com tampa.',
      'Doure 3 min de cada lado.'
    ],
    timers: [{ label: 'Lado 1 da panqueca', minutes: 3 }, { label: 'Lado 2 da panqueca', minutes: 3 }]
  },
  {
    id: 'rc_overnight_oats',
    name: 'Overnight Oats (Aveia Gelada de Pote)',
    category: 'cafe',
    kcal: 410,
    proteinG: 26,
    timeMin: 5,
    prepNote: 'Monta à noite em 3 minutos e já acorda pronto na geladeira.',
    ingredients: [
      { name: 'Aveia em flocos', qty: 45, unit: 'g', batch: false },
      { name: 'Iogurte natural ou leite', qty: 170, unit: 'ml', batch: false },
      { name: 'Whey ou leite em pó', qty: 25, unit: 'g', batch: false },
      { name: 'Fruta picada (morango/banana)', qty: 80, unit: 'g', batch: false }
    ],
    steps: [
      'Misture a aveia, iogurte e whey em um pote com tampa.',
      'Cubra com a fruta picada e leve à geladeira por pelo menos 4h.',
      'De manhã é só pegar e comer.'
    ],
    timers: [{ label: 'Hidratar aveia rápido', minutes: 10 }]
  },
  {
    id: 'rc_pao_ovo_cafe',
    name: 'Pão Integral na Chapa com Ovos e Requeijão',
    category: 'cafe',
    kcal: 390,
    proteinG: 21,
    timeMin: 7,
    prepNote: 'Clássico prático e econômico.',
    ingredients: [
      { name: 'Pão integral ou francês', qty: 2, unit: 'fatias', batch: false },
      { name: 'Ovos', qty: 2, unit: 'un', batch: false },
      { name: 'Requeijão light', qty: 20, unit: 'g', batch: false }
    ],
    steps: [
      'Prepare os ovos mexidos ou fritos com fio de azeite.',
      'Doure o pão na frigideira ou sanduicheira.',
      'Passe o requeijão e monte o sanduíche.'
    ],
    timers: [{ label: 'Sanduicheira / Chapa', minutes: 4 }]
  },
  {
    id: 'rc_frango_airfryer_arroz',
    name: 'Frango Suculento na Airfryer + Arroz + Brócolis',
    category: 'principal',
    kcal: 510,
    proteinG: 44,
    timeMin: 22,
    prepNote: 'Campeão de preparo em lote: dá para cozinhar tudo ao mesmo tempo.',
    ingredients: [
      { name: 'Peito de frango em cubos ou filé', qty: 160, unit: 'g', batch: true },
      { name: 'Arroz branco ou parboilizado', qty: 130, unit: 'g', batch: true },
      { name: 'Brócolis ou legumes no vapor', qty: 100, unit: 'g', batch: true },
      { name: 'Azeite, alho, páprica e limão', qty: 1, unit: 'colher', batch: false }
    ],
    steps: [
      'Tempere o frango com limão, alho, páprica defumada, sal e um fio de azeite.',
      'Coloque o arroz para refogar e cozinhar (água = 2x volume do arroz) em fogo baixo.',
      'Leve o frango à Airfryer a 190°C por 16–18 min (vire na metade).',
      'Nos últimos 7 minutos, cozinhe o brócolis no vapor ou água fervente com sal.'
    ],
    timers: [
      { label: 'Arroz no fogo', minutes: 15 },
      { label: 'Frango Airfryer (virar em 9m)', minutes: 18 },
      { label: 'Brócolis no vapor', minutes: 7 }
    ]
  },
  {
    id: 'rc_patinho_mandioquinha',
    name: 'Patinho Moído Refogado + Purê de Batata/Mandioquinha',
    category: 'principal',
    kcal: 520,
    proteinG: 40,
    timeMin: 25,
    prepNote: 'Super fácil de digerir e congela/requenta muito bem.',
    ingredients: [
      { name: 'Patinho moído', qty: 150, unit: 'g', batch: true },
      { name: 'Batata inglesa ou mandioquinha', qty: 180, unit: 'g', batch: true },
      { name: 'Cebola, alho e molho de tomate', qty: 50, unit: 'g', batch: true },
      { name: 'Salada verde', qty: 70, unit: 'g', batch: false }
    ],
    steps: [
      'Coloque a batata/mandioquinha descascada em cubos para ferver com sal (18 min).',
      'Enquanto isso, doure cebola e alho e refogue o patinho moído até secar bem.',
      'Adicione molho de tomate e deixe apurar 5 min.',
      'Escorra a batata e amasse com um pouco da água do cozimento e fio de azeite.'
    ],
    timers: [
      { label: 'Batata fervendo', minutes: 18 },
      { label: 'Carne refogando', minutes: 12 }
    ]
  },
  {
    id: 'rc_carne_panela',
    name: 'Carne de Panela Desfiada + Arroz + Feijão',
    category: 'principal',
    kcal: 560,
    proteinG: 42,
    timeMin: 40,
    prepNote: 'Faz na pressão uma vez e rende para 4–5 refeições da semana.',
    ingredients: [
      { name: 'Acém ou músculo em cubos', qty: 160, unit: 'g', batch: true },
      { name: 'Arroz cozido', qty: 130, unit: 'g', batch: true },
      { name: 'Feijão carioca cozido', qty: 90, unit: 'g', batch: true },
      { name: 'Cebola, alho, tomate e louro', qty: 60, unit: 'g', batch: true }
    ],
    steps: [
      'Sele os cubos de carne na panela de pressão bem quente até dourar.',
      'Refogue cebola, alho e tomate, cubra parcialmente com água e feche a pressão (30 min após chiar).',
      'Enquanto a pressão trabalha, faça o arroz e aqueça/tempere o feijão.',
      'Retire a pressão com segurança e desfie ou ajuste o molho.'
    ],
    timers: [
      { label: 'Carne na pressão', minutes: 30 },
      { label: 'Arroz', minutes: 15 },
      { label: 'Feijão temperando', minutes: 10 }
    ]
  },
  {
    id: 'rc_tilapia_batata',
    name: 'Filé de Tilápia Grelhado + Batata Doce Assada',
    category: 'principal',
    kcal: 460,
    proteinG: 39,
    timeMin: 20,
    prepNote: 'Leve, rico em proteína e excelente para o jantar.',
    ingredients: [
      { name: 'Filé de tilápia', qty: 170, unit: 'g', batch: true },
      { name: 'Batata doce em rodelas', qty: 160, unit: 'g', batch: true },
      { name: 'Abobrinha ou cenoura', qty: 90, unit: 'g', batch: true },
      { name: 'Limão e ervas finas', qty: 1, unit: 'porção', batch: false }
    ],
    steps: [
      'Corte a batata doce em rodelas finas, passe azeite/sal e coloque na Airfryer (18 min a 190°C).',
      'Tempere a tilápia com limão, sal e pimenta.',
      'Grelhe o peixe na frigideira antiaderente por 4 min de cada lado (não mexa para não desmanchar).',
      'Salteie a abobrinha rapidamente na mesma frigideira.'
    ],
    timers: [
      { label: 'Batata doce Airfryer', minutes: 18 },
      { label: 'Tilápia lado 1', minutes: 4 },
      { label: 'Tilápia lado 2', minutes: 4 }
    ]
  },
  {
    id: 'rc_macarrao_frango',
    name: 'Macarrão Integral com Frango Desfiado ao Molho',
    category: 'principal',
    kcal: 550,
    proteinG: 41,
    timeMin: 18,
    prepNote: 'Ótima opção pré ou pós-treino com carboidrato rápido.',
    ingredients: [
      { name: 'Macarrão (penne ou espaguete)', qty: 100, unit: 'g', batch: true },
      { name: 'Peito de frango desfiado', qty: 150, unit: 'g', batch: true },
      { name: 'Molho de tomate pelado/caseiro', qty: 90, unit: 'g', batch: true },
      { name: 'Queijo parmesão ralado', qty: 10, unit: 'g', batch: false }
    ],
    steps: [
      'Ferva água com sal e cozinhe o macarrão pelo tempo da embalagem (8–10 min).',
      'Em outra panela, aqueça o molho de tomate com alho, manjericão e o frango desfiado.',
      'Escorra o macarrão al dente e misture diretamente no molho.'
    ],
    timers: [
      { label: 'Macarrão al dente', minutes: 9 },
      { label: 'Molho apurando', minutes: 7 }
    ]
  },
  {
    id: 'rc_strogonoff_fit',
    name: 'Strogonoff Leve de Frango (com Iogurte/Requeijão)',
    category: 'principal',
    kcal: 530,
    proteinG: 43,
    timeMin: 20,
    prepNote: 'Cremoso sem pesar; usa iogurte natural ou creme de ricota.',
    ingredients: [
      { name: 'Peito de frango em cubos', qty: 160, unit: 'g', batch: true },
      { name: 'Arroz branco', qty: 120, unit: 'g', batch: true },
      { name: 'Molho de tomate + mostarda', qty: 60, unit: 'g', batch: true },
      { name: 'Creme de ricota ou iogurte natural', qty: 50, unit: 'g', batch: true }
    ],
    steps: [
      'Coloque o arroz para cozinhar (15 min).',
      'Doure o frango em cubos bem temperado em fogo alto para selar.',
      'Adicione molho de tomate e 1 colher de chá de mostarda e cozinhe 5 min.',
      'Desligue o fogo e misture o creme de ricota/iogurte para não talhar.'
    ],
    timers: [
      { label: 'Arroz', minutes: 15 },
      { label: 'Frango dourando', minutes: 10 }
    ]
  },
  {
    id: 'rc_omelete_forno',
    name: 'Omelete Turbinado de Frango/Atum e Legumes',
    category: 'principal',
    kcal: 420,
    proteinG: 36,
    timeMin: 12,
    prepNote: 'Salva qualquer jantar em 10 minutos com 1 frigideira só.',
    ingredients: [
      { name: 'Ovos inteiros', qty: 3, unit: 'un', batch: false },
      { name: 'Frango desfiado ou atum', qty: 80, unit: 'g', batch: true },
      { name: 'Tomate, cebola e espinafre', qty: 60, unit: 'g', batch: false },
      { name: 'Queijo muçarela', qty: 25, unit: 'g', batch: false }
    ],
    steps: [
      'Bata os ovos com sal, pimenta e cheiro-verde.',
      'Refogue rapidamente o tomate e a proteína na frigideira.',
      'Despeje os ovos, tampe em fogo baixo por 5 min e dobre com o queijo.'
    ],
    timers: [{ label: 'Omelete tampado', minutes: 5 }]
  },
  {
    id: 'rc_crepioca_frango',
    name: 'Crepioca Proteica de Frango ou Atum',
    category: 'lanche',
    kcal: 310,
    proteinG: 27,
    timeMin: 7,
    prepNote: '1 ovo + 2 colheres de tapioca, super leve para a tarde.',
    ingredients: [
      { name: 'Ovo', qty: 1, unit: 'un', batch: false },
      { name: 'Goma de tapioca', qty: 30, unit: 'g', batch: false },
      { name: 'Frango desfiado ou atum', qty: 80, unit: 'g', batch: true },
      { name: 'Requeijão light', qty: 15, unit: 'g', batch: false }
    ],
    steps: [
      'Bata o ovo com a tapioca e pitada de sal com um garfo.',
      'Doure dos dois lados na frigideira (2 min cada lado).',
      'Recheie com o frango/atum misturado ao requeijão.'
    ],
    timers: [{ label: 'Crepioca (cada lado 2m)', minutes: 4 }]
  },
  {
    id: 'rc_iogurte_whey_fruta',
    name: 'Bowl de Iogurte + Fruta + Granola/Aveia',
    category: 'lanche',
    kcal: 300,
    proteinG: 24,
    timeMin: 3,
    prepNote: 'Zero fogão, pronto em 2 minutos e mata vontade de doce.',
    ingredients: [
      { name: 'Iogurte natural integral ou desnatado', qty: 170, unit: 'g', batch: false },
      { name: 'Whey protein (ou leite em pó)', qty: 20, unit: 'g', batch: false },
      { name: 'Banana ou morangos', qty: 90, unit: 'g', batch: false },
      { name: 'Aveia ou granola sem açúcar', qty: 20, unit: 'g', batch: false }
    ],
    steps: [
      'Misture o iogurte com o whey até ficar cremoso.',
      'Finalize com a fruta picada e aveia/granola por cima.'
    ],
    timers: []
  },
  {
    id: 'rc_sanduiche_natural',
    name: 'Sanduíche Natural de Frango com Cenoura',
    category: 'lanche',
    kcal: 340,
    proteinG: 28,
    timeMin: 6,
    prepNote: 'Excelente para levar na mochila para trabalho ou faculdade.',
    ingredients: [
      { name: 'Pão de forma integral', qty: 2, unit: 'fatias', batch: false },
      { name: 'Frango desfiado', qty: 90, unit: 'g', batch: true },
      { name: 'Cenoura ralada + alface', qty: 45, unit: 'g', batch: false },
      { name: 'Iogurte natural ou requeijão', qty: 25, unit: 'g', batch: false }
    ],
    steps: [
      'Misture o frango desfiado com iogurte/requeijão, cenoura ralada e temperos.',
      'Monte no pão com alface e embrulhe se for levar.'
    ],
    timers: []
  },
  {
    id: 'rc_vitamina_proteica',
    name: 'Vitamina Energética (Banana + Aveia + Amendoim)',
    category: 'lanche',
    kcal: 370,
    proteinG: 25,
    timeMin: 4,
    prepNote: 'Perfeita para quem tem pouco apetite ou pressa.',
    ingredients: [
      { name: 'Leite (ou bebida vegetal)', qty: 250, unit: 'ml', batch: false },
      { name: 'Banana congelada', qty: 1, unit: 'un', batch: false },
      { name: 'Whey protein ou leite em pó', qty: 25, unit: 'g', batch: false },
      { name: 'Pasta de amendoim', qty: 15, unit: 'g', batch: false }
    ],
    steps: [
      'Bata todos os ingredientes no liquidificador por 40 segundos com gelo.',
      'Beba na hora.'
    ],
    timers: []
  },
  {
    id: 'rc_wrap_carne',
    name: 'Wrap / Rap10 Proteico de Carne ou Frango',
    category: 'lanche',
    kcal: 350,
    proteinG: 29,
    timeMin: 8,
    prepNote: 'Crocante na frigideira ou sanduicheira.',
    ingredients: [
      { name: 'Tortilha tipo Rap10', qty: 1, unit: 'un', batch: false },
      { name: 'Carne moída ou frango desfiado', qty: 100, unit: 'g', batch: true },
      { name: 'Queijo muçarela', qty: 25, unit: 'g', batch: false },
      { name: 'Alface e tomate', qty: 40, unit: 'g', batch: false }
    ],
    steps: [
      'Aqueça a proteína, espalhe na tortilha com queijo, alface e tomate.',
      'Enrole firme e sele 2 minutos na frigideira com a dobra para baixo.'
    ],
    timers: [{ label: 'Selar wrap na frigideira', minutes: 3 }]
  }
];
