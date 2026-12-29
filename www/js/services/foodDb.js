/**
 * Base de alimentos da Dieta.
 *
 * Valores por 100 g (ou 100 ml), aproximados das tabelas TACO (Unicamp) e USDA FoodData
 * Central, para o alimento no ponto em que é consumido (ex.: arroz cozido, frango grelhado).
 * São estimativas para planejamento — não substituem orientação de nutricionista.
 *
 * Campos: n nome · u unidade de medida da receita ('g' | 'ml' | 'un') · gu gramas por unidade
 * k kcal · p proteína · c carboidrato · f gordura · fb fibra (g)
 * fl flags: m carne/peixe · a outro de origem animal (ovo, laticínio, mel) · g glúten
 *           l lactose · k álcool
 * b benefícios (chaves de BENEFITS) · s seção do mercado
 */

export const BENEFITS = {
  protein: 'Proteína de alto valor biológico: saciedade e manutenção muscular',
  plantProtein: 'Proteína vegetal',
  fiber: 'Fonte de fibras: mais saciedade e bom funcionamento do intestino',
  complexCarb: 'Carboidrato de absorção mais lenta: energia mais estável',
  omega3: 'Fonte de ômega-3',
  goodFat: 'Gorduras boas (insaturadas)',
  iron: 'Fonte de ferro',
  calcium: 'Fonte de cálcio',
  potassium: 'Fonte de potássio',
  vitC: 'Rico em vitamina C',
  vitA: 'Fonte de vitamina A (betacaroteno)',
  antioxidant: 'Rico em antioxidantes',
  probiotic: 'Contém culturas vivas (probióticos)',
  hydration: 'Hidratante',
  energy: 'Energia rápida (bom antes do treino)'
};

const ROWS = [
  // id, nome, unidade, g/un, kcal, p, c, f, fibra, flags, benefícios, seção
  /* Carnes, aves e peixes */
  ['frango_peito', 'Peito de frango', 'g', 0, 159, 32, 0, 2.5, 0, 'm', 'protein', 'Açougue'],
  ['frango_coxa', 'Coxa/sobrecoxa de frango sem pele', 'g', 0, 215, 27, 0, 11, 0, 'm', 'protein', 'Açougue'],
  ['patinho', 'Patinho moído', 'g', 0, 219, 35.9, 0, 7.3, 0, 'm', 'protein iron', 'Açougue'],
  ['alcatra', 'Alcatra', 'g', 0, 241, 31.9, 0, 11.6, 0, 'm', 'protein iron', 'Açougue'],
  ['acem', 'Acém / carne de panela', 'g', 0, 215, 27.3, 0, 10.9, 0, 'm', 'protein iron', 'Açougue'],
  ['blend', 'Hambúrguer bovino (blend)', 'g', 0, 250, 25, 0, 16, 0, 'm', 'protein iron', 'Açougue'],
  ['bacon', 'Bacon', 'g', 0, 541, 37, 1.4, 42, 0, 'm', '', 'Açougue'],
  ['calabresa', 'Linguiça calabresa', 'g', 0, 296, 16, 2, 25, 0, 'm', '', 'Açougue'],
  ['presunto', 'Presunto', 'g', 0, 110, 16, 2, 4, 0, 'm', '', 'Frios'],
  ['peito_peru', 'Peito de peru', 'g', 0, 100, 18, 3, 1.5, 0, 'm', 'protein', 'Frios'],
  ['tilapia', 'Filé de tilápia', 'g', 0, 128, 26, 0, 2.7, 0, 'm', 'protein', 'Peixaria'],
  ['salmao', 'Salmão', 'g', 0, 208, 22, 0, 13, 0, 'm', 'protein omega3', 'Peixaria'],
  ['atum', 'Atum em água (lata)', 'g', 0, 116, 25.5, 0, 1, 0, 'm', 'protein', 'Mercearia'],
  ['sardinha', 'Sardinha em lata', 'g', 0, 208, 24.6, 0, 11.5, 0, 'm', 'protein omega3 calcium', 'Mercearia'],
  ['camarao', 'Camarão', 'g', 0, 99, 24, 0.2, 0.3, 0, 'm', 'protein', 'Peixaria'],
  ['lombo_suino', 'Lombo suíno', 'g', 0, 195, 27.3, 0, 8.8, 0, 'm', 'protein', 'Açougue'],
  ['costela_suina', 'Costelinha suína', 'g', 0, 290, 24, 0, 21, 0, 'm', 'protein', 'Açougue'],
  ['carne_seca', 'Carne-seca dessalgada', 'g', 0, 269, 36.9, 0, 13.5, 0, 'm', 'protein iron', 'Açougue'],
  ['picanha', 'Picanha bovina', 'g', 0, 268, 26.5, 0, 17.8, 0, 'm', 'protein iron', 'Açougue'],
  ['lula', 'Lula', 'g', 0, 92, 15.6, 3.1, 1.4, 0, 'm', 'protein', 'Peixaria'],
  ['caranguejo', 'Carne de caranguejo / siri', 'g', 0, 87, 18.1, 0, 1.1, 0, 'm', 'protein', 'Peixaria'],
  ['lagosta', 'Lagosta', 'g', 0, 89, 19, 0, 0.9, 0, 'm', 'protein', 'Peixaria'],
  ['cavala', 'Cavala / peixe azul', 'g', 0, 205, 19, 0, 13.9, 0, 'm', 'protein omega3', 'Peixaria'],
  ['atum_fresco', 'Atum fresco (postas / sashimi)', 'g', 0, 132, 28.2, 0, 1.3, 0, 'm', 'protein omega3', 'Peixaria'],
  ['peixe_branco', 'Peixe branco (robalo / pargo / linguado)', 'g', 0, 105, 21.5, 0, 1.7, 0, 'm', 'protein', 'Peixaria'],
  ['marisco', 'Marisco / abalone / vieira', 'g', 0, 105, 17.1, 6, 0.8, 0, 'm', 'protein iron', 'Peixaria'],
  ['katsuobushi', 'Flocos de bonito seco (katsuobushi)', 'g', 0, 345, 77, 0.5, 2.9, 0, 'm', 'protein', 'Mercearia'],

  /* Ovos e laticínios */
  ['ovo', 'Ovo', 'un', 50, 146, 13.3, 0.6, 9.5, 0, 'a', 'protein', 'Hortifrúti'],
  ['clara', 'Clara de ovo', 'un', 33, 52, 10.9, 0.7, 0.2, 0, 'a', 'protein', 'Hortifrúti'],
  ['leite', 'Leite integral', 'ml', 0, 61, 3.2, 4.7, 3.3, 0, 'a l', 'calcium', 'Laticínios'],
  ['leite_desnatado', 'Leite desnatado', 'ml', 0, 35, 3.4, 4.9, 0.1, 0, 'a l', 'calcium', 'Laticínios'],
  ['bebida_aveia', 'Bebida vegetal de aveia', 'ml', 0, 45, 1, 7, 1.5, 0.8, 'g', '', 'Laticínios'],
  ['iogurte', 'Iogurte natural', 'g', 0, 61, 3.5, 4.7, 3.3, 0, 'a l', 'probiotic calcium', 'Laticínios'],
  ['iogurte_grego', 'Iogurte grego natural', 'g', 0, 97, 9, 4, 5, 0, 'a l', 'protein probiotic calcium', 'Laticínios'],
  ['queijo_minas', 'Queijo minas frescal', 'g', 0, 264, 17.4, 3.2, 20.2, 0, 'a l', 'calcium', 'Laticínios'],
  ['mussarela', 'Mussarela', 'g', 0, 330, 22.6, 3, 25.2, 0, 'a l', 'calcium', 'Laticínios'],
  ['parmesao', 'Parmesão', 'g', 0, 453, 35.6, 1.7, 33.5, 0, 'a', 'calcium', 'Laticínios'],
  ['requeijao', 'Requeijão', 'g', 0, 257, 9.6, 2.4, 23.4, 0, 'a l', '', 'Laticínios'],
  ['cottage', 'Queijo cottage', 'g', 0, 98, 11, 3.4, 4.3, 0, 'a l', 'protein calcium', 'Laticínios'],
  ['ricota', 'Ricota', 'g', 0, 140, 12.6, 3.8, 8.1, 0, 'a l', 'protein calcium', 'Laticínios'],
  ['queijo_coalho', 'Queijo coalho', 'g', 0, 318, 22.5, 1.5, 24.6, 0, 'a l', 'calcium', 'Laticínios'],
  ['cream_cheese', 'Cream cheese', 'g', 0, 342, 6.2, 4.1, 34.2, 0, 'a l', '', 'Laticínios'],
  ['manteiga', 'Manteiga', 'g', 0, 726, 0.4, 0.1, 82.4, 0, 'a l', '', 'Laticínios'],
  ['creme_leite', 'Creme de leite', 'g', 0, 221, 1.5, 4.5, 22.5, 0, 'a l', '', 'Laticínios'],
  ['leite_condensado', 'Leite condensado', 'g', 0, 313, 7.7, 57, 6.7, 0, 'a l', '', 'Mercearia'],
  ['sorvete', 'Sorvete de creme', 'g', 0, 207, 3.5, 24, 11, 0, 'a l', '', 'Congelados'],
  ['whey', 'Whey protein', 'g', 0, 400, 80, 8, 6, 0, 'a l', 'protein', 'Suplementos'],

  /* Leguminosas e proteínas vegetais */
  ['feijao', 'Feijão carioca cozido', 'g', 0, 76, 4.8, 13.6, 0.5, 8.5, '', 'fiber iron plantProtein', 'Mercearia'],
  ['feijao_preto', 'Feijão preto cozido', 'g', 0, 77, 4.5, 14, 0.5, 8.4, '', 'fiber iron plantProtein', 'Mercearia'],
  ['grao_bico', 'Grão-de-bico cozido', 'g', 0, 164, 8.9, 27.4, 2.6, 7.6, '', 'fiber plantProtein', 'Mercearia'],
  ['lentilha', 'Lentilha cozida', 'g', 0, 116, 9, 20, 0.4, 7.9, '', 'fiber iron plantProtein', 'Mercearia'],
  ['ervilha', 'Ervilha', 'g', 0, 84, 5.4, 15, 0.4, 5.5, '', 'fiber plantProtein', 'Mercearia'],
  ['tofu', 'Tofu firme', 'g', 0, 120, 13, 2, 7, 1, '', 'plantProtein calcium', 'Hortifrúti'],
  ['tofu_frito', 'Tofu frito (aburaage)', 'g', 0, 271, 17.2, 4.3, 20.2, 1.5, '', 'plantProtein calcium', 'Hortifrúti'],
  ['feijao_azuki', 'Feijão azuki cozido (anko)', 'g', 0, 128, 7.5, 24.8, 0.1, 7.3, '', 'fiber iron plantProtein', 'Mercearia'],
  ['feijao_fradinho', 'Feijão-fradinho cozido', 'g', 0, 116, 7.7, 20.8, 0.5, 6.5, '', 'fiber iron plantProtein', 'Mercearia'],
  ['feijao_verde', 'Feijão-verde cozido', 'g', 0, 115, 7.5, 20.5, 0.5, 6, '', 'fiber plantProtein', 'Mercearia'],

  /* Cereais, pães e tubérculos */
  ['arroz', 'Arroz branco cozido', 'g', 0, 128, 2.5, 28.1, 0.2, 1.6, '', '', 'Mercearia'],
  ['arroz_integral', 'Arroz integral cozido', 'g', 0, 124, 2.6, 25.8, 1, 2.7, '', 'complexCarb fiber', 'Mercearia'],
  ['quinoa', 'Quinoa cozida', 'g', 0, 120, 4.4, 21.3, 1.9, 2.8, '', 'complexCarb plantProtein', 'Mercearia'],
  ['macarrao', 'Macarrão cozido', 'g', 0, 158, 5.8, 31, 0.9, 1.8, 'g', '', 'Mercearia'],
  ['macarrao_integral', 'Macarrão integral cozido', 'g', 0, 149, 6, 30, 1.7, 3.9, 'g', 'complexCarb fiber', 'Mercearia'],
  ['aveia', 'Aveia em flocos', 'g', 0, 394, 13.9, 66.6, 8.5, 9.1, 'g', 'fiber complexCarb', 'Mercearia'],
  ['granola', 'Granola', 'g', 0, 450, 10, 64, 17, 7, 'g', 'fiber', 'Mercearia'],
  ['pao_frances', 'Pão francês', 'un', 50, 300, 8, 58.6, 3.1, 2.3, 'g', 'energy', 'Padaria'],
  ['pao_integral', 'Pão integral (fatia)', 'un', 25, 253, 9.4, 49.9, 3.7, 6.9, 'g', 'fiber', 'Padaria'],
  ['pao_hamburguer', 'Pão de hambúrguer', 'un', 60, 270, 9, 49, 4, 2, 'g', '', 'Padaria'],
  ['tortilha', 'Tortilha / pão folha', 'un', 40, 300, 8.5, 51, 7, 3.5, 'g', '', 'Padaria'],
  ['tapioca', 'Goma de tapioca', 'g', 0, 242, 0.2, 60, 0, 0.6, '', 'energy', 'Mercearia'],
  ['cuscuz', 'Cuscuz de milho cozido', 'g', 0, 113, 2.2, 25.3, 0.7, 2.1, '', 'energy', 'Mercearia'],
  ['farinha_trigo', 'Farinha de trigo', 'g', 0, 360, 9.8, 75, 1.4, 2.3, 'g', '', 'Mercearia'],
  ['farinha_mandioca', 'Farinha de mandioca', 'g', 0, 365, 1.6, 87.9, 0.3, 6.4, '', '', 'Mercearia'],
  ['batata', 'Batata inglesa cozida', 'g', 0, 52, 1.2, 11.9, 0.1, 1.3, '', 'potassium', 'Hortifrúti'],
  ['batata_doce', 'Batata-doce cozida', 'g', 0, 77, 0.6, 18.4, 0.1, 2.2, '', 'complexCarb vitA', 'Hortifrúti'],
  ['mandioca', 'Mandioca cozida', 'g', 0, 125, 0.6, 30.1, 0.3, 1.6, '', 'energy', 'Hortifrúti'],
  ['milho', 'Milho verde', 'g', 0, 86, 3.3, 19, 1.4, 2.7, '', 'fiber', 'Mercearia'],
  ['pipoca', 'Milho de pipoca (estourado)', 'g', 0, 400, 12, 72, 8, 13, '', 'fiber', 'Mercearia'],
  ['arroz_japones', 'Arroz japonês cozido (gohan)', 'g', 0, 130, 2.4, 28.7, 0.2, 0.4, '', 'energy', 'Mercearia'],
  ['udon', 'Macarrão udon cozido', 'g', 0, 105, 2.6, 21.6, 0.4, 0.8, 'g', 'energy', 'Mercearia'],
  ['farinha_arroz', 'Farinha de arroz glutinoso (mochiko)', 'g', 0, 366, 6, 80.1, 1.4, 2.4, '', 'energy', 'Mercearia'],
  ['polvilho', 'Polvilho (doce / azedo)', 'g', 0, 351, 0.4, 86.8, 0.2, 0.5, '', 'energy', 'Mercearia'],
  ['pao_forma', 'Pão de forma (fatia)', 'un', 25, 266, 8.4, 50, 3.4, 2.5, 'g', 'energy', 'Padaria'],
  ['farinha_rosca', 'Farinha de rosca / panko', 'g', 0, 395, 13.4, 72, 5.3, 4.5, 'g', '', 'Mercearia'],
  ['milho_canjica', 'Milho para canjica cozido', 'g', 0, 114, 2.7, 24.8, 0.5, 2.8, '', 'complexCarb fiber', 'Mercearia'],
  ['fuba', 'Fubá de milho', 'g', 0, 353, 7.2, 78.9, 1.9, 4.7, '', 'energy', 'Mercearia'],

  /* Verduras e legumes */
  ['alface', 'Alface', 'g', 0, 11, 1.3, 1.7, 0.2, 1.8, '', 'hydration', 'Hortifrúti'],
  ['rucula', 'Rúcula', 'g', 0, 25, 2.6, 3.7, 0.7, 1.6, '', 'calcium', 'Hortifrúti'],
  ['tomate', 'Tomate', 'g', 0, 15, 1.1, 3.1, 0.2, 1.2, '', 'antioxidant', 'Hortifrúti'],
  ['cebola', 'Cebola', 'g', 0, 39, 1.7, 8.9, 0.1, 2.2, '', '', 'Hortifrúti'],
  ['alho', 'Alho', 'g', 0, 113, 7, 23.9, 0.2, 4.3, '', '', 'Hortifrúti'],
  ['cenoura', 'Cenoura', 'g', 0, 34, 1.3, 7.7, 0.2, 3.2, '', 'vitA fiber', 'Hortifrúti'],
  ['brocolis', 'Brócolis', 'g', 0, 25, 2.1, 4.4, 0.5, 3.4, '', 'vitC fiber', 'Hortifrúti'],
  ['abobrinha', 'Abobrinha', 'g', 0, 15, 1.1, 3, 0.2, 1.6, '', 'hydration', 'Hortifrúti'],
  ['abobora', 'Abóbora cabotiá', 'g', 0, 48, 1.4, 10.8, 0.7, 2.5, '', 'vitA fiber', 'Hortifrúti'],
  ['espinafre', 'Espinafre', 'g', 0, 23, 2.9, 3.6, 0.4, 2.2, '', 'iron vitA', 'Hortifrúti'],
  ['couve', 'Couve', 'g', 0, 27, 2.9, 4.3, 0.5, 3.1, '', 'calcium vitC fiber', 'Hortifrúti'],
  ['pepino', 'Pepino', 'g', 0, 10, 0.9, 2, 0.1, 1, '', 'hydration', 'Hortifrúti'],
  ['pimentao', 'Pimentão', 'g', 0, 21, 1.1, 4.9, 0.2, 2.6, '', 'vitC', 'Hortifrúti'],
  ['cogumelo', 'Cogumelo (champignon)', 'g', 0, 22, 3.1, 3.3, 0.3, 1, '', '', 'Hortifrúti'],
  ['beterraba', 'Beterraba', 'g', 0, 49, 1.9, 11.1, 0.1, 3.4, '', 'fiber antioxidant', 'Hortifrúti'],
  ['repolho', 'Repolho', 'g', 0, 25, 1.3, 5.8, 0.1, 2.5, '', 'vitC fiber', 'Hortifrúti'],
  ['vagem', 'Vagem', 'g', 0, 31, 1.8, 7, 0.2, 2.7, '', 'fiber', 'Hortifrúti'],
  ['azeitona', 'Azeitona', 'g', 0, 145, 1, 3.8, 15.3, 3.3, '', 'goodFat', 'Mercearia'],
  ['ervas', 'Ervas frescas (salsa, manjericão, hortelã)', 'g', 0, 36, 3, 6, 0.8, 3.3, '', '', 'Hortifrúti'],
  ['gengibre', 'Gengibre', 'g', 0, 80, 1.8, 18, 0.8, 2, '', '', 'Hortifrúti'],
  ['nabo', 'Nabo / daikon', 'g', 0, 24, 0.9, 5.3, 0.1, 1.8, '', 'vitC hydration', 'Hortifrúti'],
  ['alho_poro', 'Alho-poró / cebolinha (negi)', 'g', 0, 45, 1.5, 9.8, 0.3, 1.8, '', 'fiber', 'Hortifrúti'],
  ['broto_bambu', 'Broto de bambu', 'g', 0, 27, 2.6, 5.2, 0.3, 2.2, '', 'fiber potassium', 'Hortifrúti'],
  ['nori', 'Alga nori', 'g', 0, 200, 35, 15, 1.5, 7, '', 'iron fiber', 'Mercearia'],

  /* Frutas */
  ['banana', 'Banana', 'un', 70, 98, 1.3, 26, 0.1, 2, '', 'potassium energy', 'Hortifrúti'],
  ['maca', 'Maçã', 'un', 130, 56, 0.3, 15.2, 0, 1.3, '', 'fiber', 'Hortifrúti'],
  ['morango', 'Morango', 'g', 0, 30, 0.9, 6.8, 0.3, 1.7, '', 'vitC antioxidant', 'Hortifrúti'],
  ['frutas_vermelhas', 'Frutas vermelhas (mix)', 'g', 0, 45, 0.8, 10, 0.4, 3.5, '', 'antioxidant fiber', 'Congelados'],
  ['mamao', 'Mamão', 'g', 0, 40, 0.5, 10.4, 0.1, 1, '', 'vitC', 'Hortifrúti'],
  ['manga', 'Manga', 'g', 0, 64, 0.4, 16.7, 0.3, 1.6, '', 'vitA vitC', 'Hortifrúti'],
  ['abacaxi', 'Abacaxi', 'g', 0, 48, 0.9, 12.3, 0.1, 1, '', 'vitC', 'Hortifrúti'],
  ['melancia', 'Melancia', 'g', 0, 33, 0.9, 8.1, 0, 0.1, '', 'hydration', 'Hortifrúti'],
  ['uva', 'Uva', 'g', 0, 69, 0.7, 18, 0.2, 0.9, '', 'antioxidant', 'Hortifrúti'],
  ['laranja', 'Laranja', 'un', 150, 37, 1, 8.9, 0.1, 0.8, '', 'vitC', 'Hortifrúti'],
  ['suco_laranja', 'Suco de laranja natural', 'ml', 0, 36, 0.7, 8.2, 0.1, 0.2, '', 'vitC', 'Hortifrúti'],
  ['limao', 'Limão', 'un', 60, 22, 0.4, 7, 0.2, 1, '', 'vitC', 'Hortifrúti'],
  ['abacate', 'Abacate', 'g', 0, 96, 1.2, 6, 8.4, 6.3, '', 'goodFat fiber potassium', 'Hortifrúti'],
  ['acai', 'Polpa de açaí sem açúcar', 'g', 0, 58, 0.8, 6.2, 3.9, 2.6, '', 'antioxidant', 'Congelados'],
  ['leite_coco', 'Leite de coco', 'ml', 0, 166, 1.6, 3, 17, 0, '', '', 'Mercearia'],
  ['pessego', 'Pêssego', 'g', 0, 39, 0.9, 9.5, 0.3, 1.5, '', 'vitC vitA', 'Hortifrúti'],
  ['ameixa', 'Ameixa / umeboshi', 'g', 0, 46, 0.7, 11.4, 0.3, 1.4, '', 'antioxidant', 'Hortifrúti'],
  ['melao', 'Melão', 'g', 0, 34, 0.8, 8.2, 0.2, 0.9, '', 'hydration vitC', 'Hortifrúti'],
  ['uva_passa', 'Uva-passa', 'g', 0, 299, 3.1, 79.2, 0.5, 3.7, '', 'energy potassium', 'Mercearia'],
  ['castanha_portuguesa', 'Castanha portuguesa cozida', 'g', 0, 196, 2, 44.2, 1.4, 5.1, '', 'complexCarb fiber', 'Hortifrúti'],
  ['coco_ralado', 'Coco ralado', 'g', 0, 406, 3.7, 23.7, 35.5, 9, '', 'fiber', 'Mercearia'],

  /* Gorduras, oleaginosas e sementes */
  ['azeite', 'Azeite de oliva', 'g', 0, 884, 0, 0, 100, 0, '', 'goodFat', 'Mercearia'],
  ['oleo', 'Óleo vegetal', 'g', 0, 884, 0, 0, 100, 0, '', '', 'Mercearia'],
  ['pasta_amendoim', 'Pasta de amendoim', 'g', 0, 589, 25, 20, 50, 8, '', 'goodFat plantProtein', 'Mercearia'],
  ['castanhas', 'Mix de castanhas', 'g', 0, 600, 18, 22, 52, 7, '', 'goodFat', 'Mercearia'],
  ['chia', 'Chia', 'g', 0, 486, 16.5, 42, 30.7, 34.4, '', 'fiber omega3', 'Mercearia'],
  ['amendoim', 'Amendoim torrado', 'g', 0, 585, 25.8, 16.1, 49.2, 8.5, '', 'goodFat plantProtein', 'Mercearia'],
  ['castanha_caju', 'Castanha-de-caju', 'g', 0, 574, 18.2, 30.2, 46.4, 3.3, '', 'goodFat', 'Mercearia'],
  ['azeite_dende', 'Azeite de dendê', 'g', 0, 884, 0, 0, 100, 0, '', 'vitA', 'Mercearia'],

  /* Doces, temperos e bebidas */
  ['mel', 'Mel', 'g', 0, 309, 0, 84, 0, 0, 'a', 'energy', 'Mercearia'],
  ['acucar', 'Açúcar', 'g', 0, 387, 0, 99.8, 0, 0, '', '', 'Mercearia'],
  ['chocolate_amargo', 'Chocolate 70% cacau', 'g', 0, 598, 7.8, 46, 43, 10.9, '', 'antioxidant', 'Mercearia'],
  ['chocolate_leite', 'Chocolate ao leite', 'g', 0, 540, 7.2, 59, 30, 3, 'a l', '', 'Mercearia'],
  ['cacau', 'Cacau em pó 100%', 'g', 0, 228, 19.6, 57.9, 13.7, 37, '', 'antioxidant fiber', 'Mercearia'],
  ['canela', 'Canela em pó', 'g', 0, 247, 4, 81, 1.2, 53, '', '', 'Mercearia'],
  ['molho_tomate', 'Molho de tomate', 'g', 0, 30, 1.4, 5.8, 0.2, 1.5, '', 'antioxidant', 'Mercearia'],
  ['shoyu', 'Shoyu', 'ml', 0, 53, 8, 4.9, 0.1, 0.8, 'g', '', 'Mercearia'],
  ['maionese', 'Maionese', 'g', 0, 680, 1, 1, 75, 0, 'a', '', 'Mercearia'],
  ['ketchup', 'Ketchup', 'g', 0, 112, 1.2, 26, 0.1, 0.3, '', '', 'Mercearia'],
  ['mostarda', 'Mostarda', 'g', 0, 66, 4.4, 5.8, 3.3, 3.3, '', '', 'Mercearia'],
  ['cafe', 'Café coado', 'ml', 0, 2, 0.1, 0, 0, 0, '', '', 'Mercearia'],
  ['cha', 'Chá (infusão)', 'ml', 0, 1, 0, 0.2, 0, 0, '', 'hydration', 'Mercearia'],
  ['agua', 'Água / água com gás', 'ml', 0, 0, 0, 0, 0, 0, '', 'hydration', 'Mercearia'],
  ['cachaca', 'Cachaça', 'ml', 0, 231, 0, 0, 0, 0, 'k', '', 'Bebidas'],
  ['vinho', 'Vinho tinto', 'ml', 0, 85, 0.1, 2.6, 0, 0, 'k', '', 'Bebidas'],
  ['misso', 'Missô (pasta de soja)', 'g', 0, 199, 11.7, 26.5, 6, 5.4, '', 'probiotic', 'Mercearia'],
  ['curry_po', 'Curry em pó / roux de curry', 'g', 0, 325, 12.7, 58.2, 13.8, 33.2, '', 'antioxidant', 'Mercearia'],
  ['matcha', 'Matchá (chá verde em pó)', 'g', 0, 324, 29.6, 38.5, 5.3, 38.5, '', 'antioxidant', 'Mercearia'],
  ['vinagre_arroz', 'Vinagre de arroz', 'ml', 0, 18, 0, 4.5, 0, 0, '', '', 'Mercearia'],
  ['agar', 'Ágar-ágar / gelatina vegetal', 'g', 0, 306, 6.2, 80.9, 0.3, 7.7, '', 'fiber', 'Mercearia'],
  ['saque', 'Saquê japonês', 'ml', 0, 134, 0.5, 5, 0, 0, 'k', '', 'Bebidas'],
  ['goiabada', 'Goiabada', 'g', 0, 272, 0.4, 68, 0.1, 3.2, '', 'energy', 'Mercearia']
];

export const FOODS = Object.fromEntries(ROWS.map(([id, n, u, gu, k, p, c, f, fb, fl, b, s]) => [id, {
  id, n, u, gu, k, p, c, f, fb,
  flags: new Set(fl.split(' ').filter(Boolean)),
  benefits: b.split(' ').filter(Boolean),
  aisle: s
}]));

export const FOOD_LIST = Object.values(FOODS);

/** Gramas (ou ml) correspondentes a `amount` na unidade do alimento. */
export function foodGrams(food, amount) {
  const qty = Number(amount) || 0;
  return food.u === 'un' ? qty * (food.gu || 0) : qty;
}

/** Nutrição de `amount` (na unidade do alimento). */
export function foodNutrition(foodId, amount) {
  const food = FOODS[foodId];
  const out = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
  if (!food) return out;
  const factor = foodGrams(food, amount) / 100;
  return { kcal: food.k * factor, proteinG: food.p * factor, carbsG: food.c * factor, fatG: food.f * factor, fiberG: food.fb * factor };
}

/** Texto curto da quantidade: "60 g", "200 ml", "1,5 kg", "2 un". */
export function formatAmount(food, amount) {
  const qty = Math.round((Number(amount) || 0) * 10) / 10;
  const br = (n) => String(n).replace('.', ',');
  if (!food) return br(qty);
  if (food.u !== 'un' && qty >= 1000) return `${br(Math.round(qty / 10) / 100)} ${food.u === 'ml' ? 'L' : 'kg'}`;
  return `${br(qty)} ${food.u}`;
}

/**
 * No mercado se compra o cru: { alimento: [quanto do cru dá 1 do pronto, nome na lista, unidade] }.
 * O peso das receitas continua sendo o do prato pronto.
 */
export const RAW_BUY = {
  arroz: [0.4, 'Arroz branco'], arroz_integral: [0.4, 'Arroz integral'], feijao: [0.4, 'Feijão carioca'], feijao_preto: [0.4, 'Feijão preto'],
  grao_bico: [0.45, 'Grão-de-bico'], lentilha: [0.4, 'Lentilha'], quinoa: [0.35, 'Quinoa'], macarrao: [0.45, 'Macarrão'], macarrao_integral: [0.45, 'Macarrão integral'],
  cuscuz: [0.4, 'Flocão de milho (cuscuz)'], cafe: [0.1, 'Café em pó', 'g'], pipoca: [1, 'Milho de pipoca'],
  batata: [1, 'Batata inglesa'], batata_doce: [1, 'Batata-doce'], mandioca: [1, 'Mandioca'],
  arroz_japones: [0.4, 'Arroz japonês'], udon: [0.45, 'Macarrão udon'], feijao_azuki: [0.4, 'Feijão azuki'],
  feijao_fradinho: [0.4, 'Feijão-fradinho'], feijao_verde: [0.4, 'Feijão-verde'], milho_canjica: [0.45, 'Milho para canjica']
};

const NAME_HINTS = [
  [/frango/i, 'frango_peito'], [/patinho|carne mo[ií]da/i, 'patinho'], [/alcatra|bife|contra.?fil/i, 'alcatra'],
  [/ac[eé]m|m[uú]sculo|carne de panela/i, 'acem'], [/hamb[uú]rguer|blend/i, 'blend'], [/til[aá]pia|peixe/i, 'tilapia'],
  [/salm[aã]o/i, 'salmao'], [/atum/i, 'atum'], [/sardinha/i, 'sardinha'], [/camar[aã]o/i, 'camarao'],
  [/clara/i, 'clara'], [/ovo/i, 'ovo'], [/whey/i, 'whey'], [/iogurte grego/i, 'iogurte_grego'], [/iogurte/i, 'iogurte'],
  [/leite de coco/i, 'leite_coco'], [/leite condensado/i, 'leite_condensado'], [/leite/i, 'leite'],
  [/requeij[aã]o/i, 'requeijao'], [/cottage/i, 'cottage'], [/ricota/i, 'ricota'], [/parmes/i, 'parmesao'],
  [/mussarela|mu[cç]arela/i, 'mussarela'], [/queijo/i, 'queijo_minas'], [/peito de peru/i, 'peito_peru'], [/presunto/i, 'presunto'],
  [/feij[aã]o preto/i, 'feijao_preto'], [/feij[aã]o/i, 'feijao'], [/gr[aã]o.?de.?bico/i, 'grao_bico'], [/lentilha/i, 'lentilha'],
  [/arroz integral/i, 'arroz_integral'], [/arroz/i, 'arroz'], [/quinoa/i, 'quinoa'], [/macarr[aã]o integral/i, 'macarrao_integral'],
  [/macarr[aã]o|espaguete|penne|massa/i, 'macarrao'], [/aveia/i, 'aveia'], [/granola/i, 'granola'], [/p[aã]o franc[eê]s/i, 'pao_frances'],
  [/p[aã]o de hamb/i, 'pao_hamburguer'], [/p[aã]o|torrada/i, 'pao_integral'], [/tortilha|rap10|wrap/i, 'tortilha'], [/tapioca/i, 'tapioca'],
  [/cuscuz/i, 'cuscuz'], [/batata.?doce/i, 'batata_doce'], [/batata|pur[eê]/i, 'batata'], [/mandioca|aipim/i, 'mandioca'],
  [/banana/i, 'banana'], [/ma[cç][aã]/i, 'maca'], [/morango/i, 'morango'], [/mam[aã]o/i, 'mamao'], [/manga/i, 'manga'],
  [/abacate/i, 'abacate'], [/a[cç]a[ií]/i, 'acai'], [/laranja/i, 'laranja'], [/fruta/i, 'mamao'],
  [/br[oó]colis|legume/i, 'brocolis'], [/salada|alface|folhas/i, 'alface'], [/tomate/i, 'tomate'], [/cenoura/i, 'cenoura'],
  [/espinafre/i, 'espinafre'], [/couve/i, 'couve'], [/abobrinha/i, 'abobrinha'], [/ab[oó]bora/i, 'abobora'],
  [/pasta de amendoim|amendoim/i, 'pasta_amendoim'], [/castanha/i, 'castanhas'], [/chia/i, 'chia'], [/azeite/i, 'azeite'],
  [/[oó]leo/i, 'oleo'], [/mel\b/i, 'mel'], [/caf[eé]/i, 'cafe'], [/ch[aá]\b/i, 'cha'],
  [/lombo/i, 'lombo_suino'], [/picanha/i, 'picanha'], [/carne.?seca/i, 'carne_seca'], [/lula/i, 'lula'],
  [/udon/i, 'udon'], [/miss[oô]/i, 'misso'], [/match[aá]/i, 'matcha'], [/polvilho/i, 'polvilho'],
  [/fub[aá]/i, 'fuba'], [/goiabada/i, 'goiabada'], [/saqu[eê]/i, 'saque'], [/dend[eê]/i, 'azeite_dende']
];

/** Tenta reconhecer um ingrediente escrito à mão ("Peito de frango grelhado") na base. */
export function guessFoodId(name) {
  const hit = NAME_HINTS.find(([re]) => re.test(String(name || '')));
  return hit ? hit[1] : '';
}

/**
 * Converte uma quantidade escrita à mão (qty + unidade livre) para a unidade do alimento.
 * Corrige o bug antigo em que "ml" era lido como litro (/l$/).
 */
export function convertLegacyAmount(food, qty, unit) {
  const q = Number(qty) || 0;
  const u = String(unit || '').trim().toLowerCase();
  if (!food || !q) return 0;
  let grams;
  if (u === 'kg') grams = q * 1000;
  else if (u === 'l' || u === 'litro' || u === 'litros') grams = q * 1000;
  else if (u === 'g' || u === 'ml' || u === 'gr') grams = q;
  else if (/colher/.test(u)) grams = q * 15;
  else if (/x[ií]cara/.test(u)) grams = q * 240;
  else if (/scoop/.test(u)) grams = q * 30;
  else if (/fatia/.test(u)) grams = q * (food.u === 'un' ? food.gu : 25);
  else if (/un|unidade|pitada|por[cç]/.test(u) || !u) {
    if (food.u === 'un') return q;
    grams = q * (food.gu || 50);
  } else grams = q;
  return food.u === 'un' ? grams / (food.gu || 1) : grams;
}
