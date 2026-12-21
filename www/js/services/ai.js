import { state } from '../state.js';
import { todayISO, fmtFullDateBR, safeCopy } from '../utils.js';

const GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.5-pro'
];

const NON_TEXT_MODEL_RE = /(tts|audio|image|embedding|aqa|imagen|veo|live|robotics|computer-use|transcribe|dialog|banana|lyria|chirp)/i;

let discoveredGeminiModel = '';

export function hasGeminiKey() {
  return !!String(state.geminiApiKey || '').trim();
}

export function openGeminiWebWithPrompt(prompt, toastMsg = 'Prompt copiado! Cole no Gemini.') {
  safeCopy(prompt, toastMsg);
  window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
}

function scoreGeminiTextModel(name) {
  const n = name.toLowerCase();
  if (/^gemini-flash-latest$/.test(n)) return 100;
  if (/^gemini-2\.5-flash$/.test(n)) return 95;
  if (/^gemini-3(\.\d+)?-flash/.test(n)) return 92;
  if (/^gemini-2\.5-flash-lite$/.test(n)) return 88;
  if (/^gemini-2\.0-flash$/.test(n)) return 84;
  if (/flash/.test(n) && !/preview|exp/.test(n)) return 80;
  if (/flash/.test(n)) return 70;
  if (/pro/.test(n) && !/preview|exp/.test(n)) return 65;
  if (/pro/.test(n)) return 55;
  return 40;
}

async function discoverAvailableGeminiModels(apiKey) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) return [];
    const data = await res.json();
    const names = (data.models || [])
      .filter(m =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        /gemini/i.test(m.name || '') &&
        !NON_TEXT_MODEL_RE.test(m.name || '')
      )
      .map(m => String(m.name).replace(/^models\//, ''))
      .sort((a, b) => scoreGeminiTextModel(b) - scoreGeminiTextModel(a));

    return Array.from(new Set(names));
  } catch (err) {
    return [];
  }
}

async function requestGeminiModel(model, apiKey, prompt, { expectJson, useSearch }) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: expectJson ? { responseMimeType: 'application/json' } : {}
  };
  if (useSearch && !expectJson) {
    body.tools = [{ google_search: {} }];
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  );

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch (e) {}
    const err = new Error(detail ? `Gemini (${res.status}): ${detail}` : `Gemini API (${res.status})`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n').trim() || '';
  if (!raw) throw new Error('Resposta vazia da IA.');

  if (expectJson) {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  }
  return raw;
}

export async function callGeminiAPI(prompt, { expectJson = false, useSearch = false } = {}) {
  const apiKey = String(state.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Adicione sua chave gratuita do Google AI Studio em Config → Sync & IA.');
  }

  const tried = new Set();
  const initialCandidates = discoveredGeminiModel
    ? [discoveredGeminiModel, ...GEMINI_MODELS.filter(m => m !== discoveredGeminiModel)]
    : [...GEMINI_MODELS];

  let lastErr = null;
  let authError = false;

  const tryList = async (list, allowSearch) => {
    for (const model of list) {
      if (tried.has(model)) continue;
      tried.add(model);
      try {
        const res = await requestGeminiModel(model, apiKey, prompt, { expectJson, useSearch: allowSearch });
        discoveredGeminiModel = model;
        return { ok: true, value: res };
      } catch (err) {
        lastErr = err;
        if (allowSearch && (err.status === 400 || err.status === 404)) {
          try {
            const res2 = await requestGeminiModel(model, apiKey, prompt, { expectJson, useSearch: false });
            discoveredGeminiModel = model;
            return { ok: true, value: res2 };
          } catch (err2) {
            lastErr = err2;
          }
        }
        if (err.status === 401 || err.status === 403) {
          authError = true;
          break;
        }
      }
    }
    return { ok: false };
  };

  const firstPass = await tryList(initialCandidates, useSearch);
  if (firstPass.ok) return firstPass.value;

  if (!authError) {
    const autoModels = await discoverAvailableGeminiModels(apiKey);
    const secondPass = await tryList(autoModels.slice(0, 6), false);
    if (secondPass.ok) return secondPass.value;
  }

  throw lastErr || new Error('Não foi possível consultar a IA agora. Verifique sua chave em Config → Sync & IA.');
}

/* -------------------- NOTÍCIAS REAIS AO VIVO (SEM PRECISAR DE API KEY) -------------------- */
const CATEGORY_QUERIES = {
  'TI & IA': 'tecnologia inteligencia artificial',
  'Games': 'games jogos video game lancamento',
  'Cultura Pop & Fofocas': 'entretenimento famosos viral internet',
  'Política & Economia': 'brasil politica economia hoje',
  'Esportes': 'esportes futebol hoje brasil',
  'Ciência': 'ciencia descoberta espaco',
  'Cinema & Séries': 'cinema filmes series streaming',
  'Mercado & Carreira': 'carreira mercado de trabalho tecnologia'
};

async function fetchGoogleNewsRssJson(query) {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
  const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
  const res = await fetch(apiUrl);
  if (!res.ok) return [];
  const data = await res.json();
  if (data.status !== 'ok' || !Array.isArray(data.items)) return [];
  return data.items.slice(0, 3).map(it => {
    const cleanTitle = String(it.title || '').replace(/\s+-\s+[^-]+$/, '').trim();
    const sourceMatch = String(it.title || '').match(/\s+-\s+([^-]+)$/);
    return {
      title: cleanTitle || it.title || 'Notícia',
      source: sourceMatch ? sourceMatch[1].trim() : (it.author || 'Notícias'),
      url: it.link || '',
      pubDate: it.pubDate || ''
    };
  });
}

async function fetchHackerNewsFallback() {
  const res = await fetch('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=4');
  if (!res.ok) return [];
  const data = await res.json();
  return (data.hits || []).map(h => ({
    category: 'TI & IA',
    title: h.title || 'Destaque Tech',
    source: 'Hacker News',
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    pubDate: h.created_at || ''
  }));
}

/**
 * Busca manchetes reais de hoje direto no navegador para todas as categorias ativas.
 */
export async function fetchLiveNewsForCategories(categories, city = '') {
  const active = (categories || []).filter(c => c !== 'Clima').slice(0, 6);
  const allItems = [];

  await Promise.all(
    active.map(async (cat) => {
      try {
        let q = CATEGORY_QUERIES[cat] || cat;
        if (cat === 'Sua Cidade') {
          if (!city) return;
          q = `${city} noticias hoje`;
        }
        const items = await fetchGoogleNewsRssJson(q);
        items.forEach(it => allItems.push({ category: cat, ...it }));
      } catch (err) {}
    })
  );

  if (!allItems.length) {
    try {
      const hn = await fetchHackerNewsFallback();
      allItems.push(...hn);
    } catch (err) {}
  }

  return allItems;
}

/**
 * Gera resumo real dentro do app a partir das manchetes baixadas:
 * - Com chave Gemini: síntese editorial completa + 3 puxadores de assunto.
 * - Sem chave Gemini: resumo estruturado instantâneo das manchetes reais + 3 puxadores de assunto.
 */
export async function buildInAppNewsSummary(feedItems, city = '', weather = null) {
  const dateBR = fmtFullDateBR(todayISO());
  const weatherLine = weather
    ? `Clima em ${weather.city}: ${weather.icon} ${weather.temp}°C (${weather.label}, mín ${weather.min}° / máx ${weather.max}°, chuva ${weather.rainProb}%).`
    : '';

  if (hasGeminiKey()) {
    const headlinesBlock = feedItems.length
      ? feedItems.map(i => `[${i.category}] ${i.title} (${i.source})`).join('\n')
      : 'Sem manchetes pré-carregadas — use seu conhecimento e busca.';

    const prompt = [
      `Crie um resumo editorial direto para hoje (${dateBR}) em português do Brasil.`,
      weatherLine,
      '',
      'Manchetes reais coletadas agora:',
      headlinesBlock,
      '',
      'Entregue:',
      '1. Resumo direto por categoria (2 linhas por tema, linguagem natural e fácil de ler).',
      '2. 3 "puxadores de assunto" naturais para conversar com colegas ou amigos hoje.'
    ].join('\n');

    return callGeminiAPI(prompt, { expectJson: false, useSearch: !feedItems.length });
  }

  // Modo instantâneo sem chave API (100% funcional no app!)
  const byCat = new Map();
  feedItems.forEach(item => {
    if (!byCat.has(item.category)) byCat.set(item.category, []);
    byCat.get(item.category).push(item);
  });

  const lines = [`Briefing de ${dateBR}${city ? ` · ${city}` : ''}`];
  if (weatherLine) lines.push(weatherLine);
  lines.push('');

  if (!feedItems.length) {
    lines.push('Não foi possível puxar manchetes agora (verifique sua conexão). Você pode tentar atualizar novamente ou configurar sua chave gratuita do Gemini em Config → Sync & IA.');
    return lines.join('\n');
  }

  byCat.forEach((items, cat) => {
    lines.push(`▸ ${cat.toUpperCase()}`);
    items.slice(0, 3).forEach(it => {
      lines.push(`  • ${it.title} (${it.source})`);
    });
    lines.push('');
  });

  const starters = feedItems.slice(0, 3).map(it => `• "Você viu sobre '${it.title}'?"`);
  if (starters.length) {
    lines.push('▸ PUXADORES DE ASSUNTO PARA HOJE');
    lines.push(...starters);
  }

  return lines.join('\n');
}

/* -------------------- BUSCA REAL DE LUGARES (SEM CHAVE API VIA OPENSTREETMAP) -------------------- */
const PLACE_TYPE_TERMS = {
  Passeio: 'parque mirante museu praca',
  Jantar: 'restaurante',
  Evento: 'teatro cinema centro cultural',
  Surpresa: 'cafeteria doceria restaurante',
  Viagem: 'pousada mirante parque',
  Presente: 'livraria shopping loja'
};

export async function searchRealPlacesInCity({ city, type, vibe }) {
  const cleanCity = String(city || '').trim();
  if (!cleanCity) throw new Error('Informe sua cidade para buscar lugares reais.');

  const term = vibe ? `${vibe} ${cleanCity}` : `${PLACE_TYPE_TERMS[type] || 'cafeteria restaurante'} ${cleanCity}`;
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(term)}&format=json&addressdetails=1&limit=6&accept-language=pt-BR`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Serviço de lugares indisponível no momento.');
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(`Nenhum lugar encontrado para "${term}". Tente um termo mais amplo como "cafeteria" ou "restaurante".`);
  }

  return rows.map(r => {
    const title = r.name || String(r.display_name || '').split(',')[0] || 'Local';
    const addr = r.address || {};
    const shortAddr = [addr.road, addr.suburb || addr.neighbourhood, addr.city || addr.town || cleanCity]
      .filter(Boolean)
      .join(', ');
    return {
      title: `${type || 'Saída'} em ${title}`,
      placeName: title,
      address: shortAddr || cleanCity,
      budget: 120,
      notes: `Local real encontrado em ${cleanCity}. Confira avaliações, horário de funcionamento e fotos no Google Maps antes de ir.`,
      searchQuery: `${title} ${cleanCity}`,
      checklist: [
        `Confirmar horário de ${title} no Google Maps`,
        'Checar estacionamento ou rota',
        'Separar Plano B próximo caso esteja cheio'
      ]
    };
  });
}

/* -------------------- PROMPTS PARA GEMINI API / WEB -------------------- */
export function buildNewsBriefingPrompt(categories, city) {
  const dateBR = fmtFullDateBR(todayISO());
  const cats = (categories && categories.length ? categories : ['TI & IA', 'Games', 'Cultura Pop & Fofocas']).join(', ');
  return [
    `Faça um briefing direto de hoje (${dateBR}) em português do Brasil.`,
    city ? `Cidade: ${city} (inclua clima e notícias locais).` : '',
    `Categorias: ${cats}.`,
    'Inclua: 2–3 destaques por categoria, o que está viralizando online e 3 puxadores de assunto para conversar com qualquer pessoa.'
  ].filter(Boolean).join('\n');
}

export function buildEventPlannerPrompt({ city, occasion, type, vibe, budget }) {
  return [
    'Atue como concierge para me ajudar a liderar um plano com protagonismo.',
    `Cidade: ${city || 'Não informada'}`,
    `Ocasião: ${occasion || 'Encontro'} · Tipo: ${type || 'Passeio'}`,
    `Estilo: ${vibe || 'Agradável e bem planejado'} · Orçamento: R$ ${budget || '150'}`,
    'Entregue 3 opções concretas com local, bairro, roteiro, Plano B e checklist.'
  ].join('\n');
}

export function buildEventPlannerJsonPrompt(params) {
  return (
    buildEventPlannerPrompt(params) +
    '\n\nResponda APENAS JSON válido:\n' +
    '{"suggestions":[{"title":"Nome do plano","placeName":"Local","address":"Bairro/Cidade","budget":120,"notes":"Roteiro + Plano B","searchQuery":"busca Google Maps","checklist":["passo 1","passo 2"]}]}'
  );
}

export function buildTaskBreakdownPrompt(projectName, goal, milestoneTitle) {
  return (
    `Quebre a etapa "${milestoneTitle}" do projeto "${projectName}" (${goal || ''}) em 4 a 6 micro-tarefas concretas anti-TDAH.\n` +
    'Responda APENAS JSON válido: {"tasks":["micro tarefa 1","micro tarefa 2"]}'
  );
}

export function buildDietSuggestionPrompt(categoryLabel, preferences) {
  return (
    `Sugira 3 opções práticas de "${categoryLabel}" para o dia a dia brasileiro. Preferências: ${preferences || 'simples e equilibrado'}.\n` +
    'Responda APENAS JSON válido:\n' +
    '{"combos":[{"name":"Nome","kcal":400,"proteinG":28,"prepNote":"dica","steps":["Passo 1","Passo 2"],"timers":[{"label":"Fogo","minutes":10}],"ingredients":[{"name":"Ingrediente","qty":150,"unit":"g","batch":true}]}]}'
  );
}

export function buildFullDietPlanPrompt({ goal, kcalTarget, proteinTarget, restrictions, budget, bioSummary }) {
  return [
    'Atue como nutricionista prático brasileiro montando um cardápio simples, gostoso e fácil de preparar em lote.',
    `Objetivo: ${goal}`,
    kcalTarget ? `Meta diária aproximada: ${kcalTarget} kcal e ${proteinTarget || 120}g de proteína.` : '',
    bioSummary ? `Dados de bioimpedância do usuário: ${bioSummary}` : '',
    restrictions ? `Restrições / não gosta: ${restrictions}` : '',
    budget ? `Orçamento: ${budget}` : '',
    'Crie 6 opções prontas (2 de café da manhã [category:"cafe"], 2 de almoço/jantar [category:"principal"], 2 de lanche [category:"lanche"]).',
    'Responda APENAS JSON válido:',
    '{"summary":"Resumo curto da estratégia","combos":[{"name":"Nome da refeição","category":"cafe|principal|lanche","kcal":450,"proteinG":32,"prepNote":"Modo de preparo prático","steps":["Passo 1","Passo 2"],"timers":[{"label":"Nome do timer","minutes":15}],"ingredients":[{"name":"Ingrediente","qty":150,"unit":"g","batch":true}]}]}'
  ].filter(Boolean).join('\n');
}
