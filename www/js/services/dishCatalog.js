/**
 * Catálogo de pratos da Dieta, organizado por categoria.
 * Ingredientes apontam para a base (foodDb.js) com a quantidade da RECEITA INTEIRA, na unidade
 * do alimento; `sv` é o número de porções. A nutrição por porção é calculada, nunca digitada.
 */

export const DISH_CATEGORIES = [
  { id: 'cafe', label: 'Café da manhã', short: 'Café', icon: 'coffee', color: '#f2b544' },
  { id: 'prato', label: 'Pratos do dia', short: 'Pratos', icon: 'utensils', color: '#3ecf8e' },
  { id: 'fit', label: 'Fit & saladas', short: 'Fit', icon: 'heart', color: '#7bd389' },
  { id: 'massa', label: 'Massas & risotos', short: 'Massas', icon: 'layers', color: '#f0a35e' },
  { id: 'burger', label: 'Hambúrgueres & sanduíches', short: 'Burgers', icon: 'flame', color: '#ef7a5a' },
  { id: 'lanche', label: 'Lanches', short: 'Lanches', icon: 'clock', color: '#5fb4f0' },
  { id: 'sopa', label: 'Sopas & caldos', short: 'Sopas', icon: 'droplet', color: '#e0b06b' },
  { id: 'petisco', label: 'Petiscos', short: 'Petiscos', icon: 'star', color: '#c79bf2' },
  { id: 'doce', label: 'Doces & sobremesas', short: 'Doces', icon: 'sparkles', color: '#f28bb5' },
  { id: 'drink', label: 'Drinks & sucos', short: 'Drinks', icon: 'globe', color: '#4fd1c5' }
];

const D = (id, n, cat, min, sv, i, s) => ({ id, name: n, category: cat, timeMin: min, servings: sv, ingredients: i.map(([foodId, amount]) => ({ foodId, amount })), steps: s, source: 'catalog' });

export const DISH_CATALOG = [
  /* ---------- Café da manhã ---------- */
  D('c_tapioca_ovo', 'Tapioca com ovo e queijo', 'cafe', 10, 1, [['tapioca', 60], ['ovo', 2], ['queijo_minas', 30]], ['Espalhe a goma na frigideira quente e deixe firmar.', 'Mexa os ovos com sal até ficarem cremosos.', 'Recheie com ovos e queijo e dobre.']),
  D('c_panqueca_banana', 'Panqueca de banana e aveia', 'cafe', 10, 1, [['banana', 1], ['ovo', 2], ['aveia', 30], ['canela', 1]], ['Amasse a banana e misture com ovos, aveia e canela.', 'Doure porções na frigideira antiaderente, 2 min de cada lado.']),
  D('c_ovos_torrada', 'Ovos mexidos com torrada integral', 'cafe', 8, 1, [['ovo', 3], ['pao_integral', 2], ['manteiga', 5]], ['Bata os ovos com sal.', 'Mexa em fogo baixo com a manteiga até ficarem cremosos.', 'Sirva com as torradas.']),
  D('c_mingau', 'Mingau de aveia com banana e canela', 'cafe', 8, 1, [['aveia', 40], ['leite', 200], ['banana', 1], ['canela', 1]], ['Cozinhe a aveia no leite mexendo por 4 min.', 'Sirva com banana em rodelas e canela.']),
  D('c_iogurte_granola', 'Iogurte com granola e frutas vermelhas', 'cafe', 3, 1, [['iogurte', 170], ['granola', 30], ['frutas_vermelhas', 80]], ['Monte em camadas: iogurte, frutas e granola por cima.']),
  D('c_pao_queijo_cafe', 'Pão francês com queijo e café com leite', 'cafe', 5, 1, [['pao_frances', 1], ['queijo_minas', 30], ['leite', 100], ['cafe', 100]], ['Abra o pão e recheie com o queijo.', 'Sirva com café com leite.']),
  D('c_cuscuz_ovo', 'Cuscuz nordestino com ovo', 'cafe', 12, 1, [['cuscuz', 150], ['ovo', 2], ['manteiga', 5]], ['Hidrate o flocão com água e sal e cozinhe no vapor por 10 min.', 'Frite ou cozinhe os ovos.', 'Sirva o cuscuz com manteiga e os ovos.']),
  D('c_omelete_espinafre', 'Omelete de espinafre e queijo', 'cafe', 10, 1, [['ovo', 3], ['espinafre', 40], ['mussarela', 20], ['azeite', 5]], ['Refogue o espinafre no azeite.', 'Junte os ovos batidos e o queijo, tampe e cozinhe em fogo baixo.']),
  D('c_crepioca', 'Crepioca de frango', 'cafe', 10, 1, [['ovo', 1], ['tapioca', 30], ['frango_peito', 60], ['requeijao', 15]], ['Bata ovo e tapioca e despeje na frigideira.', 'Vire, recheie com frango desfiado e requeijão e dobre.']),
  D('c_overnight', 'Overnight oats com chia e manga', 'cafe', 5, 1, [['aveia', 40], ['chia', 10], ['iogurte', 100], ['leite', 100], ['manga', 80]], ['Misture aveia, chia, iogurte e leite num pote.', 'Leve à geladeira de um dia para o outro.', 'Cubra com manga picada.']),
  D('c_torrada_abacate', 'Torrada com abacate e ovo', 'cafe', 10, 1, [['pao_integral', 2], ['abacate', 60], ['ovo', 1], ['limao', 0.25]], ['Amasse o abacate com limão e sal.', 'Espalhe nas torradas e cubra com o ovo cozido ou pochê.']),
  D('c_iogurte_mel_frutas', 'Bowl de frutas com iogurte e mel', 'cafe', 5, 1, [['iogurte', 170], ['mamao', 100], ['banana', 0.5], ['mel', 10], ['aveia', 15]], ['Pique as frutas.', 'Sirva sobre o iogurte com aveia e um fio de mel.']),

  /* ---------- Pratos do dia ---------- */
  D('p_frango_arroz_feijao', 'Frango grelhado, arroz, feijão e salada', 'prato', 30, 1, [['frango_peito', 130], ['arroz', 120], ['feijao', 100], ['alface', 40], ['tomate', 60], ['azeite', 5]], ['Tempere e grelhe o frango.', 'Sirva com arroz, feijão e salada temperada com azeite.']),
  D('p_patinho_legumes', 'Patinho moído com legumes, arroz integral e feijão', 'prato', 30, 1, [['patinho', 120], ['arroz_integral', 120], ['feijao', 100], ['cenoura', 40], ['abobrinha', 60], ['cebola', 20], ['azeite', 5]], ['Refogue cebola no azeite e doure a carne.', 'Junte cenoura e abobrinha em cubos e cozinhe 8 min.', 'Sirva com arroz integral e feijão.']),
  D('p_strogonoff', 'Strogonoff de frango', 'prato', 30, 4, [['frango_peito', 600], ['creme_leite', 200], ['molho_tomate', 150], ['cogumelo', 150], ['cebola', 80], ['azeite', 10], ['arroz', 480]], ['Doure o frango em cubos no azeite com cebola.', 'Junte cogumelos e molho de tomate e cozinhe 10 min.', 'Desligue, misture o creme de leite e sirva com arroz.']),
  D('p_escondidinho', 'Escondidinho de mandioca com carne', 'prato', 50, 4, [['mandioca', 800], ['patinho', 500], ['leite', 150], ['manteiga', 20], ['mussarela', 80], ['cebola', 80]], ['Cozinhe a mandioca e amasse com leite e manteiga.', 'Refogue a carne com cebola.', 'Monte carne por baixo e purê por cima, cubra com queijo e gratine 15 min.']),
  D('p_peixe_assado', 'Peixe assado com batatas e legumes', 'prato', 40, 2, [['tilapia', 300], ['batata', 300], ['brocolis', 200], ['tomate', 120], ['azeite', 15], ['limao', 1]], ['Tempere o peixe com limão e sal.', 'Arrume batatas em rodelas, legumes e peixe na assadeira com azeite.', 'Asse a 200 °C por 30 min.']),
  D('p_salmao_abobora', 'Salmão com purê de abóbora e brócolis', 'prato', 30, 2, [['salmao', 300], ['abobora', 400], ['brocolis', 200], ['azeite', 10]], ['Cozinhe e amasse a abóbora com sal.', 'Grelhe o salmão 4 min de cada lado.', 'Sirva com brócolis no vapor.']),
  D('p_frango_xadrez', 'Frango xadrez com arroz', 'prato', 25, 3, [['frango_peito', 450], ['pimentao', 200], ['cebola', 100], ['shoyu', 40], ['castanhas', 30], ['oleo', 10], ['arroz', 360]], ['Doure o frango em cubos.', 'Junte pimentão e cebola, refogue rápido.', 'Adicione shoyu e castanhas; sirva com arroz.']),
  D('p_carne_panela', 'Carne de panela com batata e cenoura', 'prato', 60, 4, [['acem', 600], ['batata', 400], ['cenoura', 200], ['cebola', 100], ['molho_tomate', 100], ['oleo', 10]], ['Sele a carne em cubos.', 'Junte cebola, molho e água e cozinhe na pressão 30 min.', 'Acrescente batata e cenoura e cozinhe mais 10 min.']),
  D('p_moqueca', 'Moqueca de peixe', 'prato', 35, 3, [['tilapia', 450], ['leite_coco', 200], ['tomate', 200], ['pimentao', 150], ['cebola', 100], ['azeite', 10], ['arroz', 360]], ['Faça camadas de cebola, tomate, pimentão e peixe temperado.', 'Regue com leite de coco e azeite e cozinhe tampado 20 min.', 'Sirva com arroz.']),
  D('p_bife_acebolado', 'Bife acebolado com arroz, feijão e salada', 'prato', 25, 1, [['alcatra', 130], ['cebola', 60], ['arroz', 120], ['feijao', 100], ['alface', 40], ['tomate', 60], ['oleo', 5]], ['Grelhe o bife e reserve.', 'Na mesma frigideira, doure a cebola em rodelas.', 'Sirva com arroz, feijão e salada.']),
  D('p_lentilha_arroz', 'Lentilha com arroz e legumes', 'prato', 35, 3, [['lentilha', 450], ['arroz_integral', 360], ['cenoura', 120], ['cebola', 80], ['azeite', 15]], ['Cozinhe a lentilha até ficar macia.', 'Refogue cebola e cenoura no azeite e junte a lentilha.', 'Sirva com arroz integral.']),
  D('p_curry_grao', 'Curry de grão-de-bico com leite de coco', 'prato', 30, 3, [['grao_bico', 450], ['leite_coco', 200], ['tomate', 200], ['espinafre', 100], ['cebola', 80], ['arroz', 360]], ['Refogue cebola, junte tomate e curry em pó.', 'Adicione grão-de-bico e leite de coco e cozinhe 15 min.', 'Junte espinafre no final e sirva com arroz.']),
  D('p_frango_assado', 'Coxa de frango assada com batata-doce', 'prato', 50, 2, [['frango_coxa', 300], ['batata_doce', 300], ['azeite', 10], ['alho', 6]], ['Tempere o frango com alho e sal.', 'Asse com a batata-doce em gomos a 200 °C por 40 min.']),
  D('p_feijao_tropeiro', 'Feijão tropeiro', 'prato', 30, 4, [['feijao', 500], ['farinha_mandioca', 80], ['bacon', 60], ['calabresa', 120], ['ovo', 2], ['couve', 100], ['cebola', 80]], ['Doure bacon e calabresa, junte cebola.', 'Acrescente os ovos mexidos e o feijão escorrido.', 'Misture a farinha e sirva com couve refogada.']),

  /* ---------- Fit & saladas ---------- */
  D('f_marmita_frango', 'Marmita de frango, batata-doce e brócolis', 'fit', 30, 1, [['frango_peito', 150], ['batata_doce', 150], ['brocolis', 100], ['azeite', 5]], ['Grelhe o frango temperado.', 'Cozinhe a batata-doce e o brócolis no vapor.', 'Monte a marmita.']),
  D('f_caesar', 'Salada Caesar de frango (leve)', 'fit', 20, 1, [['frango_peito', 120], ['alface', 100], ['parmesao', 15], ['iogurte', 40], ['pao_integral', 1], ['limao', 0.5]], ['Grelhe o frango e corte em tiras.', 'Faça o molho com iogurte, limão e parmesão.', 'Misture com a alface e croutons da torrada.']),
  D('f_bowl_quinoa', 'Bowl de quinoa com grão-de-bico e legumes', 'fit', 25, 1, [['quinoa', 120], ['grao_bico', 80], ['pepino', 60], ['tomate', 60], ['cenoura', 40], ['azeite', 10], ['limao', 0.5]], ['Cozinhe a quinoa.', 'Monte com grão-de-bico e legumes picados.', 'Tempere com azeite, limão e sal.']),
  D('f_salada_atum', 'Salada de atum com grão-de-bico', 'fit', 10, 1, [['atum', 100], ['grao_bico', 80], ['tomate', 80], ['cebola', 20], ['rucula', 30], ['azeite', 8]], ['Misture todos os ingredientes.', 'Tempere com azeite, limão e sal.']),
  D('f_poke', 'Poke de salmão', 'fit', 20, 1, [['salmao', 100], ['arroz', 120], ['pepino', 50], ['manga', 50], ['abacate', 40], ['shoyu', 10]], ['Corte o salmão cru (próprio para consumo cru) em cubos.', 'Monte sobre o arroz com pepino, manga e abacate.', 'Regue com shoyu.']),
  D('f_wrap_frango', 'Wrap de frango com salada', 'fit', 15, 1, [['tortilha', 1], ['frango_peito', 100], ['alface', 30], ['tomate', 40], ['cenoura', 30], ['requeijao', 15]], ['Espalhe o requeijão na tortilha.', 'Recheie com frango desfiado e salada e enrole.']),
  D('f_caprese', 'Salada caprese', 'fit', 10, 1, [['tomate', 150], ['mussarela', 60], ['ervas', 5], ['azeite', 10]], ['Intercale rodelas de tomate e mussarela.', 'Finalize com manjericão, azeite e sal.']),
  D('f_tofu_legumes', 'Tofu grelhado com legumes salteados', 'fit', 20, 1, [['tofu', 150], ['brocolis', 100], ['pimentao', 60], ['cenoura', 50], ['shoyu', 10], ['azeite', 8]], ['Grelhe o tofu em cubos até dourar.', 'Salteie os legumes no azeite.', 'Junte tudo com shoyu.']),
  D('f_omelete_claras', 'Omelete de claras com legumes', 'fit', 10, 1, [['clara', 4], ['ovo', 1], ['tomate', 50], ['espinafre', 30], ['azeite', 3]], ['Bata claras e ovo com sal.', 'Cozinhe com tomate e espinafre em fogo baixo, tampado.']),
  D('f_salada_lentilha', 'Salada de lentilha com legumes', 'fit', 15, 1, [['lentilha', 150], ['tomate', 60], ['pepino', 60], ['cebola', 20], ['ervas', 5], ['azeite', 8]], ['Misture a lentilha cozida e fria com os legumes.', 'Tempere com azeite, limão e salsinha.']),
  D('f_frango_abobrinha', 'Frango com espaguete de abobrinha', 'fit', 20, 1, [['frango_peito', 130], ['abobrinha', 200], ['molho_tomate', 80], ['parmesao', 10], ['azeite', 5]], ['Corte a abobrinha em fitas e salteie 2 min.', 'Grelhe o frango em cubos e junte o molho.', 'Sirva sobre a abobrinha com parmesão.']),

  /* ---------- Massas & risotos ---------- */
  D('m_sugo', 'Espaguete ao sugo com manjericão', 'massa', 20, 2, [['macarrao', 360], ['molho_tomate', 250], ['alho', 6], ['azeite', 10], ['ervas', 5], ['parmesao', 15]], ['Cozinhe o macarrão al dente.', 'Refogue alho no azeite e junte o molho.', 'Misture com a massa, manjericão e parmesão.']),
  D('m_bolonhesa', 'Macarrão integral à bolonhesa', 'massa', 30, 3, [['macarrao_integral', 540], ['patinho', 350], ['molho_tomate', 300], ['cebola', 80], ['cenoura', 60], ['azeite', 10]], ['Refogue cebola e cenoura ralada, doure a carne.', 'Junte o molho e cozinhe 15 min.', 'Sirva sobre o macarrão.']),
  D('m_penne_frango', 'Penne com frango e brócolis', 'massa', 25, 2, [['macarrao', 360], ['frango_peito', 250], ['brocolis', 200], ['alho', 6], ['azeite', 10], ['parmesao', 20]], ['Cozinhe o penne e, nos 3 últimos minutos, o brócolis junto.', 'Doure o frango com alho.', 'Misture tudo com azeite e parmesão.']),
  D('m_lasanha_abobrinha', 'Lasanha de abobrinha', 'massa', 45, 4, [['abobrinha', 600], ['patinho', 400], ['molho_tomate', 300], ['mussarela', 150], ['ricota', 150]], ['Fatie a abobrinha no comprimento.', 'Monte camadas de abobrinha, carne ao molho e ricota.', 'Cubra com mussarela e asse 30 min a 200 °C.']),
  D('m_risoto_cogumelos', 'Risoto de cogumelos', 'massa', 35, 3, [['arroz', 450], ['cogumelo', 250], ['cebola', 60], ['manteiga', 20], ['parmesao', 40]], ['Refogue cebola e arroz arbóreo na manteiga.', 'Adicione caldo aos poucos, mexendo, por 18 min.', 'Junte os cogumelos salteados e o parmesão.']),
  D('m_alho_oleo', 'Macarrão ao alho e óleo', 'massa', 15, 2, [['macarrao', 360], ['alho', 12], ['azeite', 25], ['ervas', 5]], ['Cozinhe a massa.', 'Doure o alho fatiado no azeite em fogo baixo.', 'Misture com a massa e salsinha.']),
  D('m_carbonara', 'Carbonara', 'massa', 20, 2, [['macarrao', 360], ['bacon', 80], ['ovo', 2], ['parmesao', 40]], ['Doure o bacon.', 'Misture ovos e parmesão.', 'Fora do fogo, junte a massa quente ao bacon e aos ovos, mexendo até cremoso.']),
  D('m_camarao', 'Talharim com camarão', 'massa', 25, 2, [['macarrao', 360], ['camarao', 250], ['tomate', 150], ['alho', 6], ['azeite', 15], ['ervas', 5]], ['Salteie o camarão com alho no azeite.', 'Junte o tomate picado e cozinhe 3 min.', 'Misture com a massa e salsinha.']),

  /* ---------- Hambúrgueres & sanduíches ---------- */
  D('b_classico', 'Hambúrguer clássico', 'burger', 20, 1, [['pao_hamburguer', 1], ['blend', 150], ['mussarela', 25], ['alface', 15], ['tomate', 30], ['ketchup', 10]], ['Grelhe o hambúrguer 3–4 min de cada lado e derreta o queijo.', 'Monte no pão com alface, tomate e molho.']),
  D('b_bacon', 'Cheeseburger com bacon', 'burger', 20, 1, [['pao_hamburguer', 1], ['blend', 150], ['mussarela', 30], ['bacon', 20], ['maionese', 10]], ['Doure o bacon.', 'Grelhe o hambúrguer e derreta o queijo.', 'Monte com bacon e maionese.']),
  D('b_frango', 'Hambúrguer de frango grelhado', 'burger', 20, 1, [['pao_hamburguer', 1], ['frango_peito', 130], ['alface', 15], ['tomate', 30], ['iogurte', 20]], ['Grelhe o filé de frango aberto.', 'Monte com salada e molho de iogurte.']),
  D('b_veggie', 'Hambúrguer de grão-de-bico', 'burger', 30, 2, [['pao_hamburguer', 2], ['grao_bico', 250], ['aveia', 30], ['cebola', 30], ['alface', 30], ['tomate', 60]], ['Processe grão-de-bico, aveia, cebola e temperos.', 'Modele e doure 4 min de cada lado.', 'Monte com salada.']),
  D('b_natural', 'Sanduíche natural de frango', 'burger', 10, 1, [['pao_integral', 2], ['frango_peito', 70], ['requeijao', 15], ['cenoura', 30], ['alface', 15]], ['Misture frango desfiado com requeijão e cenoura ralada.', 'Recheie o pão com alface.']),
  D('b_misto', 'Misto quente', 'burger', 8, 1, [['pao_frances', 1], ['presunto', 30], ['mussarela', 30], ['manteiga', 5]], ['Recheie o pão com presunto e queijo.', 'Toste na frigideira ou sanduicheira com manteiga.']),
  D('b_atum', 'Sanduíche de atum', 'burger', 8, 1, [['pao_integral', 2], ['atum', 60], ['iogurte', 20], ['tomate', 30], ['alface', 15]], ['Misture o atum com iogurte e sal.', 'Monte com tomate e alface.']),
  D('b_xsalada', 'X-salada', 'burger', 20, 1, [['pao_hamburguer', 1], ['blend', 120], ['mussarela', 25], ['ovo', 1], ['alface', 20], ['tomate', 40], ['maionese', 10]], ['Grelhe o hambúrguer e o ovo.', 'Monte com queijo, salada e maionese.']),

  /* ---------- Lanches ---------- */
  D('l_peru', 'Sanduíche de peito de peru e queijo', 'lanche', 5, 1, [['pao_integral', 2], ['peito_peru', 40], ['queijo_minas', 30], ['tomate', 30]], ['Monte o sanduíche e, se quiser, toste.']),
  D('l_iogurte_castanhas', 'Iogurte com mel e castanhas', 'lanche', 3, 1, [['iogurte_grego', 150], ['mel', 10], ['castanhas', 20]], ['Cubra o iogurte com castanhas picadas e mel.']),
  D('l_banana_amendoim', 'Banana com pasta de amendoim', 'lanche', 2, 1, [['banana', 1], ['pasta_amendoim', 15]], ['Fatie a banana e sirva com a pasta.']),
  D('l_frutas_aveia', 'Salada de frutas com aveia', 'lanche', 5, 1, [['mamao', 100], ['maca', 0.5], ['banana', 0.5], ['aveia', 20]], ['Pique as frutas e polvilhe aveia.']),
  D('l_pipoca', 'Pipoca caseira', 'lanche', 8, 1, [['pipoca', 30], ['oleo', 5]], ['Estoure o milho com pouco óleo, tampado.', 'Tempere com sal ou ervas.']),
  D('l_torrada_ricota', 'Torrada com ricota e tomate', 'lanche', 5, 1, [['pao_integral', 2], ['ricota', 50], ['tomate', 50], ['azeite', 3]], ['Espalhe a ricota temperada nas torradas.', 'Cubra com tomate, orégano e um fio de azeite.']),
  D('l_castanhas_fruta', 'Mix de castanhas e uma fruta', 'lanche', 1, 1, [['castanhas', 25], ['maca', 1]], ['Uma porção pequena de castanhas com a fruta.']),
  D('l_cottage_frutas', 'Cottage com frutas vermelhas', 'lanche', 3, 1, [['cottage', 120], ['frutas_vermelhas', 80], ['mel', 5]], ['Sirva o cottage com as frutas e um fio de mel.']),
  D('l_ovo_fruta', 'Ovos cozidos e fruta', 'lanche', 12, 1, [['ovo', 2], ['laranja', 1]], ['Cozinhe os ovos por 9 min.', 'Sirva com a fruta.']),
  D('l_crepioca_queijo', 'Crepioca de queijo', 'lanche', 8, 1, [['ovo', 1], ['tapioca', 30], ['queijo_minas', 30]], ['Bata ovo e tapioca e cozinhe na frigideira.', 'Recheie com queijo e dobre.']),

  /* ---------- Sopas & caldos ---------- */
  D('s_legumes_frango', 'Sopa de legumes com frango', 'sopa', 35, 4, [['frango_peito', 300], ['batata', 300], ['cenoura', 150], ['abobrinha', 150], ['cebola', 80], ['azeite', 10]], ['Refogue cebola e frango em cubos.', 'Junte os legumes e água e cozinhe 25 min.']),
  D('s_caldo_verde', 'Caldo verde', 'sopa', 35, 4, [['batata', 600], ['couve', 150], ['calabresa', 150], ['cebola', 80], ['azeite', 10]], ['Cozinhe a batata com cebola e bata até virar creme.', 'Junte calabresa dourada e couve fatiada fina, ferva 3 min.']),
  D('s_abobora', 'Creme de abóbora com gengibre', 'sopa', 30, 4, [['abobora', 800], ['cebola', 80], ['gengibre', 10], ['creme_leite', 60], ['azeite', 10]], ['Refogue cebola e gengibre.', 'Cozinhe a abóbora em água até desmanchar e bata.', 'Finalize com creme de leite.']),
  D('s_lentilha', 'Sopa de lentilha', 'sopa', 35, 4, [['lentilha', 500], ['cenoura', 120], ['tomate', 150], ['cebola', 80], ['azeite', 10]], ['Refogue cebola, cenoura e tomate.', 'Junte lentilha e água e cozinhe até engrossar.']),
  D('s_canja', 'Canja de galinha', 'sopa', 40, 4, [['frango_peito', 400], ['arroz', 300], ['cenoura', 120], ['cebola', 80], ['ervas', 5]], ['Cozinhe o frango, desfie e reserve o caldo.', 'Cozinhe arroz e cenoura no caldo, volte o frango.', 'Finalize com salsinha.']),
  D('s_ervilha', 'Creme de ervilha', 'sopa', 30, 4, [['ervilha', 600], ['batata', 200], ['cebola', 80], ['bacon', 40]], ['Doure o bacon e a cebola.', 'Cozinhe ervilha e batata em água e bata.']),
  D('s_feijao', 'Sopa de feijão com macarrão', 'sopa', 30, 4, [['feijao', 600], ['macarrao', 200], ['cenoura', 100], ['cebola', 80], ['azeite', 10]], ['Bata o feijão com o caldo.', 'Cozinhe com cenoura e o macarrão até ficar macio.']),

  /* ---------- Petiscos ---------- */
  D('t_batata_rustica', 'Batata rústica assada', 'petisco', 40, 2, [['batata', 400], ['azeite', 15], ['alho', 6], ['ervas', 3]], ['Corte as batatas em gomos com casca.', 'Tempere com azeite, alho e alecrim e asse 35 min a 220 °C.']),
  D('t_frango_passarinho', 'Frango à passarinho na air fryer', 'petisco', 30, 3, [['frango_coxa', 500], ['alho', 10], ['limao', 1], ['oleo', 5]], ['Tempere com alho, limão e sal.', 'Asse na air fryer a 200 °C por 25 min, virando na metade.']),
  D('t_guacamole', 'Guacamole com chips de tortilha', 'petisco', 15, 2, [['abacate', 200], ['tomate', 80], ['cebola', 30], ['limao', 1], ['tortilha', 2]], ['Amasse o abacate com limão e sal, misture tomate e cebola.', 'Corte as tortilhas em triângulos e toste no forno.']),
  D('t_homus', 'Homus com palitos de cenoura', 'petisco', 10, 3, [['grao_bico', 300], ['azeite', 20], ['limao', 1], ['alho', 4], ['cenoura', 200]], ['Bata grão-de-bico, azeite, limão e alho até ficar liso.', 'Sirva com cenoura em palitos.']),
  D('t_bruschetta', 'Bruschetta de tomate', 'petisco', 15, 2, [['pao_frances', 2], ['tomate', 150], ['ervas', 5], ['alho', 3], ['azeite', 10]], ['Toste fatias de pão esfregadas com alho.', 'Cubra com tomate picado, manjericão e azeite.']),
  D('t_espetinho', 'Espetinho de carne com legumes', 'petisco', 25, 3, [['alcatra', 400], ['pimentao', 150], ['cebola', 100], ['oleo', 5]], ['Monte espetos alternando carne e legumes.', 'Grelhe 10–12 min virando.']),
  D('t_tabua', 'Tábua de frios', 'petisco', 10, 3, [['queijo_minas', 120], ['presunto', 100], ['azeitona', 60], ['uva', 150], ['castanhas', 30]], ['Arrume tudo numa tábua.']),

  /* ---------- Doces & sobremesas ---------- */
  D('d_salada_frutas', 'Salada de frutas', 'doce', 10, 2, [['mamao', 150], ['banana', 1], ['maca', 1], ['laranja', 1], ['uva', 100]], ['Pique as frutas e regue com o suco da laranja.']),
  D('d_banana_canela', 'Banana assada com canela', 'doce', 15, 1, [['banana', 1], ['canela', 1], ['mel', 5]], ['Asse a banana com casca 12 min ou na air fryer.', 'Abra e polvilhe canela com mel.']),
  D('d_acai', 'Açaí na tigela com banana e granola', 'doce', 5, 1, [['acai', 200], ['banana', 1], ['granola', 30], ['mel', 10]], ['Bata a polpa com metade da banana.', 'Cubra com banana e granola.']),
  D('d_nice_cream', 'Sorvete de banana (nice cream)', 'doce', 5, 1, [['banana', 2], ['cacau', 5]], ['Congele bananas em rodelas.', 'Bata no processador até ficar cremoso, com cacau se quiser.']),
  D('d_pudim_chia', 'Pudim de chia com cacau', 'doce', 5, 1, [['chia', 25], ['leite', 200], ['cacau', 8], ['mel', 10]], ['Misture tudo e leve à geladeira por 4 h.']),
  D('d_bolo_caneca', 'Bolo de caneca de banana', 'doce', 5, 1, [['banana', 1], ['ovo', 1], ['aveia', 30], ['cacau', 5]], ['Amasse a banana e misture tudo na caneca.', 'Micro-ondas por 2 min.']),
  D('d_morango_chocolate', 'Morangos com chocolate amargo', 'doce', 10, 1, [['morango', 150], ['chocolate_amargo', 20]], ['Derreta o chocolate e mergulhe os morangos.']),
  D('d_brigadeiro', 'Brigadeiro de colher', 'doce', 15, 4, [['leite_condensado', 395], ['cacau', 20], ['manteiga', 15]], ['Cozinhe tudo em fogo baixo mexendo até desgrudar da panela.']),
  D('d_mousse_abacate', 'Mousse de chocolate com abacate', 'doce', 10, 2, [['abacate', 200], ['cacau', 20], ['mel', 25], ['leite', 50]], ['Bata tudo até ficar liso.', 'Gele por 1 h.']),

  /* ---------- Drinks & sucos ---------- */
  D('r_suco_verde', 'Suco verde', 'drink', 5, 1, [['couve', 30], ['maca', 1], ['limao', 0.5], ['gengibre', 3], ['agua', 250]], ['Bata tudo com gelo e beba em seguida (sem coar, para manter as fibras).']),
  D('r_limonada_suica', 'Limonada suíça', 'drink', 5, 2, [['limao', 2], ['acucar', 30], ['agua', 500]], ['Bata limões com casca, água e açúcar por 5 s e coe na hora.']),
  D('r_suco_laranja', 'Suco de laranja natural', 'drink', 5, 1, [['suco_laranja', 300]], ['Esprema as laranjas e sirva gelado.']),
  D('r_smoothie_vermelho', 'Smoothie de frutas vermelhas', 'drink', 5, 1, [['frutas_vermelhas', 120], ['iogurte', 150], ['banana', 0.5], ['mel', 10]], ['Bata tudo até ficar cremoso.']),
  D('r_vitamina_whey', 'Vitamina de banana com whey', 'drink', 5, 1, [['banana', 1], ['leite', 250], ['whey', 30], ['aveia', 20]], ['Bata tudo com gelo.']),
  D('r_cafe_gelado', 'Café gelado com leite', 'drink', 5, 1, [['cafe', 150], ['leite', 100], ['acucar', 5]], ['Prepare o café forte e deixe esfriar.', 'Sirva com gelo e leite.']),
  D('r_cha_gelado', 'Chá gelado de hibisco com limão', 'drink', 10, 2, [['cha', 500], ['limao', 1], ['mel', 10]], ['Prepare a infusão, adoce e gele.', 'Sirva com rodelas de limão.']),
  D('r_agua_saborizada', 'Água saborizada de frutas', 'drink', 5, 2, [['agua', 1000], ['morango', 60], ['limao', 0.5], ['ervas', 3]], ['Deixe frutas e hortelã na água por 2 h na geladeira.']),
  D('r_milkshake', 'Milkshake de chocolate', 'drink', 5, 1, [['sorvete', 120], ['leite', 150], ['cacau', 8]], ['Bata tudo e sirva gelado.']),
  D('r_tropical', 'Smoothie tropical de manga e abacaxi', 'drink', 5, 1, [['manga', 120], ['abacaxi', 100], ['agua', 150], ['gengibre', 2]], ['Bata as frutas com água e gelo.']),
  D('r_vitamina_abacate', 'Vitamina de abacate', 'drink', 5, 1, [['abacate', 100], ['leite', 250], ['mel', 10]], ['Bata tudo até ficar cremoso.']),
  D('r_mojito_zero', 'Mojito sem álcool', 'drink', 5, 1, [['limao', 1], ['ervas', 5], ['acucar', 10], ['agua', 250]], ['Amasse limão, hortelã e açúcar no copo.', 'Complete com gelo e água com gás.']),
  D('r_caipirinha', 'Caipirinha de limão', 'drink', 5, 1, [['limao', 1], ['acucar', 15], ['cachaca', 50]], ['Amasse o limão com açúcar.', 'Junte gelo e a cachaça. Beba com moderação.']),
  D('r_sangria', 'Sangria de frutas', 'drink', 10, 4, [['vinho', 600], ['laranja', 1], ['maca', 1], ['suco_laranja', 200], ['acucar', 20]], ['Pique as frutas e misture com vinho, suco e açúcar.', 'Gele por 1 h. Beba com moderação.'])
];
