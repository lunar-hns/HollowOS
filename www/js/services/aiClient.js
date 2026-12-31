/**
 * Cliente unificado de IA multi-provedor (local-first, chave do próprio usuário):
 * - Google Gemini (padrão, tier grátis no Google AI Studio)
 * - Groq (Llama 3.3, ultra-rápido, tier grátis)
 * - OpenRouter / qualquer endpoint compatível com OpenAI (ex.: Ollama local)
 *
 * Usa CapacitorHttp no Android (sem CORS) e fetch com AbortController na Web.
 */
import { state } from '../state.js';

export const AI_PROVIDERS = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    keyField: 'geminiKey',
    helpUrl: 'https://aistudio.google.com/apikey',
    helpLabel: 'Chave grátis no Google AI Studio'
  },
  groq: {
    id: 'groq',
    label: 'Groq (Llama 3.3)',
    defaultModel: 'llama-3.3-70b-versatile',
    keyField: 'groqKey',
    helpUrl: 'https://console.groq.com/keys',
    helpLabel: 'Chave grátis no Groq Console'
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter / OpenAI',
    defaultModel: 'google/gemini-2.0-flash-exp:free',
    keyField: 'openrouterKey',
    helpUrl: 'https://openrouter.ai/keys',
    helpLabel: 'Chave no OpenRouter ou URL compatível'
  }
};

export function getActiveAiConfig(src = state) {
  const ai = src?.ai || {};
  const secrets = src?.aiSecrets || {};
  const provider = AI_PROVIDERS[ai.provider] ? ai.provider : 'gemini';
  const meta = AI_PROVIDERS[provider];
  const model = String(ai.model || '').trim() || meta.defaultModel;
  const apiKey = String(secrets[meta.keyField] || (provider === 'gemini' ? src?.geminiApiKey || '' : '')).trim();
  const baseUrl = String(secrets.customBaseUrl || '').trim();
  return { provider, model, apiKey, baseUrl, meta };
}

export function hasAiConfigured(src = state) {
  const cfg = getActiveAiConfig(src);
  if (cfg.apiKey) return true;
  if (cfg.provider === 'openrouter' && /^https?:\/\//i.test(cfg.baseUrl)) return true;
  return false;
}

/** Extrai JSON tolerando cercas ```json ... ``` ou texto antes/depois do objeto/array. */
export function extractJsonBlock(rawText) {
  const s = String(rawText || '').trim();
  if (!s) throw new Error('Resposta vazia da IA.');
  try {
    return JSON.parse(s);
  } catch { /* tenta remover cerca markdown / texto em volta */ }

  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    try {
      return JSON.parse(fence[1].trim());
    } catch { /* segue para busca de delimitadores */ }
  }

  const firstObj = s.indexOf('{');
  const firstArr = s.indexOf('[');
  let start = -1;
  let end = -1;
  if (firstObj >= 0 && (firstArr < 0 || firstObj < firstArr)) {
    start = firstObj;
    end = s.lastIndexOf('}');
  } else if (firstArr >= 0) {
    start = firstArr;
    end = s.lastIndexOf(']');
  }
  if (start >= 0 && end > start) {
    return JSON.parse(s.slice(start, end + 1));
  }
  throw new Error('A IA não retornou um JSON válido.');
}

/** Monta { url, headers, body } para o provedor escolhido. */
export function buildProviderRequest(cfg, { system = '', messages = null, prompt = '', jsonMode = false, temperature = 0.3 } = {}) {
  const provider = AI_PROVIDERS[cfg?.provider] ? cfg.provider : 'gemini';
  const model = String(cfg?.model || AI_PROVIDERS[provider].defaultModel).trim();
  const apiKey = String(cfg?.apiKey || '').trim();

  const chatList = Array.isArray(messages) && messages.length
    ? messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') }))
    : [{ role: 'user', content: String(prompt || '') }];

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: chatList.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      generationConfig: {
        temperature,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {})
      }
    };
    if (system) {
      body.systemInstruction = { parts: [{ text: String(system) }] };
    }
    return { url, headers: { 'Content-Type': 'application/json' }, body };
  }

  const openaiMessages = [
    ...(system ? [{ role: 'system', content: String(system) }] : []),
    ...chatList
  ];
  const body = {
    model,
    messages: openaiMessages,
    temperature,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
  };

  if (provider === 'groq') {
    return {
      url: 'https://api.groq.com/openai/v1/chat/completions',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
      },
      body
    };
  }

  const customUrl = String(cfg?.baseUrl || '').trim();
  const url = customUrl || 'https://openrouter.ai/api/v1/chat/completions';
  const headers = {
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://hollowns.com',
    'X-Title': 'HollowOS'
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return { url, headers, body };
}

/** Extrai o texto de resposta do payload JSON do provedor. */
export function parseProviderResponse(provider, data) {
  if (!data || typeof data !== 'object') throw new Error('Resposta inválida do provedor de IA.');
  if (provider === 'gemini') {
    const parts = data.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.map((p) => p?.text || '').join('').trim() : '';
    if (!text) {
      const reason = data.candidates?.[0]?.finishReason || data.promptFeedback?.blockReason || '';
      throw new Error(reason ? `Gemini não respondeu (${reason}).` : 'Resposta vazia do Gemini.');
    }
    return text;
  }
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const joined = content.map((c) => c?.text || '').join('').trim();
    if (joined) return joined;
  }
  throw new Error('Resposta vazia do provedor de IA.');
}

function friendlyHttpError(status, providerLabel) {
  if (status === 401 || status === 403) return `Chave de API inválida ou sem permissão (${providerLabel}).`;
  if (status === 429) return 'Limite temporário da IA atingido. Tente novamente em instantes.';
  if (status === 404) return `Modelo não encontrado em ${providerLabel}. Confira o nome do modelo.`;
  return `Erro ${status} ao consultar ${providerLabel}.`;
}

async function postJson(url, headers, body, timeoutMs = 25000) {
  const http = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()
    ? window.Capacitor.Plugins?.CapacitorHttp
    : null;
  if (http?.request) {
    const res = await http.request({
      url,
      method: 'POST',
      headers,
      data: body,
      connectTimeout: 15000,
      readTimeout: timeoutMs
    });
    const parsed = typeof res.data === 'string' ? JSON.parse(res.data || '{}') : (res.data || {});
    return { status: Number(res.status) || 0, ok: res.status >= 200 && res.status < 300, data: parsed };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    const text = await res.text();
    let parsed = {};
    try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = {}; }
    return { status: res.status, ok: res.ok, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

export async function callAiText(opts = {}) {
  const cfg = opts.config || getActiveAiConfig();
  if (!cfg.apiKey && !(cfg.provider === 'openrouter' && /^https?:\/\//i.test(cfg.baseUrl))) {
    throw new Error('Configure sua chave de API em Configurações › IA.');
  }
  const req = buildProviderRequest(cfg, opts);
  const res = await postJson(req.url, req.headers, req.body, opts.timeoutMs || 25000);
  if (!res.ok) {
    throw new Error(friendlyHttpError(res.status, cfg.meta?.label || cfg.provider));
  }
  return parseProviderResponse(cfg.provider, res.data);
}

export async function callAiJson(opts = {}) {
  const raw = await callAiText({ ...opts, jsonMode: true });
  return extractJsonBlock(raw);
}

export async function testAiConnection(config = null) {
  const cfg = config || getActiveAiConfig();
  const t0 = Date.now();
  const text = await callAiText({
    config: cfg,
    system: 'Responda apenas: OK',
    prompt: 'Teste de conexão.',
    temperature: 0,
    timeoutMs: 15000
  });
  return { ok: true, latencyMs: Date.now() - t0, model: cfg.model, provider: cfg.provider, sample: text.slice(0, 60) };
}
