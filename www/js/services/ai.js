import { state } from '../state.js';
import { todayISO, fmtFullDateBR, safeCopy, toast } from '../utils.js';

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash'
];

export function hasGeminiKey() {
  return !!String(state.geminiApiKey || '').trim();
}

/**
 * Copia um prompt pronto e abre o Gemini Web em uma nova aba.
 * Funciona 100% gratuito e sem precisar de chave de API!
 */
export function openGeminiWebWithPrompt(prompt, toastMsg = 'Prompt copiado! Cole no Gemini que acabou de abrir.') {
  safeCopy(prompt, toastMsg);
  window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
}

/**
 * Chama a API Gemini diretamente (quando o usuário configurou a chave em Config).
 */
export async function callGeminiAPI(prompt, { expectJson = false, useSearch = false } = {}) {
  const apiKey = String(state.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Configure sua chave Gemini em Config ou use o botão Abrir no Gemini.');
  }

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    try {
      const body = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: expectJson ? { responseMimeType: 'application/json' } : {}
      };
      if (useSearch && !expectJson) {
        body.tools = [{ google_search: {} }];
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      );

      if (!res.ok) {
        lastErr = new Error(`Gemini API (${res.status})`);
        continue;
      }

      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n').trim() || '';
      if (!raw) {
        lastErr = new Error('Resposta vazia da IA.');
        continue;
      }

      if (expectJson) {
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return JSON.parse(cleaned);
      }
      return raw;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Não foi possível consultar a IA agora.');
}

/* -------------------- PROMPTS ESPECIALIZADOS -------------------- */
export function buildNewsBriefingPrompt(categories, city) {
  const dateBR = fmtFullDateBR(todayISO());
  const cats = (categories && categories.length ? categories : ['TI & IA', 'Games', 'Cultura Pop & Fofocas', 'Política & Economia']).join(', ');
  const cityLine = city ? `Cidade do usuário: ${city} (inclua resumo do clima de hoje e notícias locais relevantes).` : 'Se houver categoria de clima/cidade, dê um panorama geral do Brasil.';

  return [
    `Faça um briefing matinal direto, atualizado e divertido para hoje (${dateBR}) em português do Brasil.`,
    cityLine,
    `Categorias selecionadas: ${cats}.`,
    '',
    'Estruture assim:',
    '1. Resumo em tópicos curtos (2 a 3 destaques por categoria) do que realmente importa hoje.',
    '2. O que está bombando na internet / fofocas e memes do momento para eu não ficar por fora.',
    '3. 3 "puxadores de assunto" prontos e naturais para eu conseguir conversar com qualquer pessoa hoje.',
    '',
    'Seja objetivo, sem enrolação e fácil de ler em 2 minutos.'
  ].join('\n');
}

export function buildEventPlannerPrompt({ city, occasion, type, vibe, budget, who }) {
  return [
    'Atue como um concierge e consultor de roteiros/presentes para me ajudar a assumir o protagonismo, liderar o rolê com confiança e surpreender positivamente.',
    `Cidade/Região: ${city || 'Não informada (sugira estilos de locais fáceis de achar no Google Maps)'}`,
    `Ocasião: ${occasion || 'Encontro / Saída'}`,
    `Tipo: ${type || 'Passeio'}`,
    `Para quem / Grupo: ${who || 'Companhia especial / Amigos'}`,
    `Vibe / Estilo desejado: ${vibe || 'Agradável, memorável e bem planejado'}`,
    `Orçamento aproximado: R$ ${budget || '150'}`,
    '',
    'Me entregue 3 opções concretas com:',
    '- Nome do local ou ideia de presente específica',
    '- Endereço/bairro ou onde encontrar + termo exato para buscar no Google Maps',
    '- Roteiro passo a passo de como conduzir (chegada, o que pedir/fazer, plano B se chover)',
    '- Estimativa de custo e checklist do que resolver antes.'
  ].join('\n');
}

export function buildEventPlannerJsonPrompt(params) {
  return (
    buildEventPlannerPrompt(params) +
    '\n\nResponda APENAS JSON válido no formato:\n' +
    '{"suggestions":[{"title":"Nome curto do plano","placeName":"Nome do local ou loja","address":"Bairro / Cidade","budget":120,"notes":"Resumo do roteiro + Plano B","searchQuery":"termo exato para Google Maps","checklist":["passo 1","passo 2","passo 3"]}]}'
  );
}

export function buildTaskBreakdownPrompt(projectName, goal, milestoneTitle) {
  return (
    `Você é especialista em produtividade anti-TDAH. Quebre a etapa "${milestoneTitle}" do projeto "${projectName}" (objetivo: ${goal || 'concluir o projeto'}) em 4 a 6 micro-tarefas concretas, curtas e fáceis de iniciar.\n` +
    'Responda APENAS JSON válido: {"tasks":["micro tarefa 1","micro tarefa 2"]}'
  );
}

export function buildDietSuggestionPrompt(categoryLabel, preferences) {
  return (
    `Sugira 3 opções práticas, saudáveis e acessíveis de "${categoryLabel}" para o dia a dia brasileiro. Preferências/restrições: ${preferences || 'Nenhuma especial, comida simples e gostosa'}.\n` +
    'Responda APENAS JSON válido no formato:\n' +
    '{"combos":[{"name":"Nome do combo","kcal":400,"proteinG":28,"prepNote":"dica rápida","ingredients":[{"name":"Ingrediente","qty":150,"unit":"g","batch":true}]}]}'
  );
}
