import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFreeTextRecipe,
  parseIngredientLine,
  parseIsoDurationMinutes,
  parseRecipeHtml,
  parseServings
} from '../../www/js/services/recipeImporter.js';
import { dishNutrition } from '../../www/js/services/dietModel.js';

test('recipeImporter: parseIsoDurationMinutes e parseServings', () => {
  assert.equal(parseIsoDurationMinutes('PT45M'), 45);
  assert.equal(parseIsoDurationMinutes('PT1H30M'), 90);
  assert.equal(parseIsoDurationMinutes('P0DT0H20M'), 20);
  assert.equal(parseIsoDurationMinutes(''), 0);
  assert.equal(parseServings('4 porções'), 4);
  assert.equal(parseServings(['6 servings']), 6);
  assert.equal(parseServings(8), 8);
});

test('recipeImporter: parseIngredientLine reconhece alimentos e preserva desconhecidos', () => {
  const frango = parseIngredientLine('200 g de peito de frango');
  assert.equal(frango.matched, true);
  assert.equal(frango.amount, 200);

  const leite = parseIngredientLine('1/2 xícara de leite');
  assert.equal(leite.matched, true);
  assert.ok(leite.amount > 0);

  const exotico = parseIngredientLine('1 pitada de açafrão raro');
  assert.equal(exotico.matched, false);
  assert.ok(exotico.name.includes('açafrão'));
});

test('recipeImporter: parseRecipeHtml extrai JSON-LD @graph + HowToSection + calcula calorias', () => {
  const html = `
    <html><head>
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebPage", "name": "Site" },
          {
            "@type": "Recipe",
            "name": "Omelete Especial de Frango",
            "image": ["https://example.com/omelete.jpg"],
            "prepTime": "PT10M",
            "cookTime": "PT10M",
            "recipeYield": "2 porções",
            "recipeCategory": "Café da manhã",
            "recipeIngredient": [
              "3 ovos",
              "150 g de peito de frango",
              "1 colher de sopa de azeite"
            ],
            "recipeInstructions": [
              {
                "@type": "HowToSection",
                "name": "Preparo",
                "itemListElement": [
                  { "@type": "HowToStep", "text": "Bata os ovos com sal." },
                  { "@type": "HowToStep", "text": "Cozinhe com o frango em fogo baixo." }
                ]
              }
            ]
          }
        ]
      }
      </script>
    </head></html>`;
  const rec = parseRecipeHtml(html, 'https://example.com/receita');
  assert.equal(rec.usedSchema, true);
  assert.equal(rec.name, 'Omelete Especial de Frango');
  assert.equal(rec.timeMin, 20);
  assert.equal(rec.servings, 2);
  assert.equal(rec.photoUrl, 'https://example.com/omelete.jpg');
  assert.equal(rec.steps.length, 2);
  assert.ok(rec.matchedCount >= 2);
  const n = dishNutrition(rec, 1);
  assert.ok(n.kcal > 100);
});

test('recipeImporter: parseFreeTextRecipe converte texto livre em português', () => {
  const txt = `
    Panqueca de Banana
    Ingredientes:
    - 1 banana
    - 2 ovos
    - 30 g de aveia
    Modo de preparo:
    1. Amasse a banana com os ovos.
    2. Doure na frigideira por 2 min de cada lado.
  `;
  const rec = parseFreeTextRecipe(txt);
  assert.equal(rec.name, 'Panqueca de Banana');
  assert.equal(rec.category, 'cafe');
  assert.equal(rec.ingredients.length, 3);
  assert.equal(rec.steps.length, 2);
});
