/**
 * Motor conversacional do Assistente HollowOS:
 * - Resume o contexto atual sem expor segredos, fotos base64 ou texto íntimo do diário.
 * - Com chave configurada e online: usa callAiJson com catálogo fechado AI_TOOL_SPECS.
 * - Sem chave ou offline: usa parseLocalCommand (respostas e ações rápidas instantâneas).
 */
import { state } from '../state.js';
import { todayISO, nowHHMM } from '../utils.js';
import { dayItems } from './dayPlan.js';
import { callAiJson, hasAiConfigured, getActiveAiConfig } from './aiClient.js';
import { AI_TOOL_SPECS, validateActions, parseLocalCommand } from './aiActions.js';

/** Contexto compacto e privado enviado ao assistente (nunca inclui segredos, imagens ou diário). */
export function buildAssistantContext(src = state) {
  const today = todayISO();
  const month = today.slice(0, 7);
  const pending = [];
  try {
    for (const it of dayItems(today)) {
      if (!it.done && it.title) pending.push(String(it.title).slice(0, 60));
      if (pending.length >= 12) break;
    }
  } catch { /* mantém lista vazia em testes isolados */ }

  const entries = Array.isArray(src?.vida?.money?.entries) ? src.vida.money.entries : [];
  const spentMonth = entries
    .filter((e) => e.type !== 'entrada' && String(e.date || '').startsWith(month))
    .reduce((n, e) => n + (Number(e.amount) || 0), 0);

  return {
    data: today,
    hora: nowHHMM(),
    nome: String(src?.profile?.name || '').slice(0, 40),
    cidade: String(src?.userCity || '').slice(0, 60),
    tema: src?.ui?.themeMode === 'auto' ? 'auto' : (src?.ui?.themeId || 'dark-default'),
    modoNav: src?.ui?.navMode || 'hub',
    superficie: src?.ui?.surface || 'solid',
    icones: src?.ui?.tones || 'suaves',
    somPerfil: src?.audio?.sfxProfile || 'soft',
    agua: {
      atualMl: Number(src?.tracker?.waterMl) || 0,
      metaMl: Number(src?.tracker?.waterGoalMl) || 3000
    },
    sono: {
      atual: Number(src?.tracker?.sleepHours) || 0,
      meta: Number(src?.tracker?.sleepGoal) || 8
    },
    pendentesHoje: pending,
    rotinas: (src?.routines || []).slice(0, 8).map((r) => ({ nome: r.name, hora: r.reminderTime || '' })),
    bibliotecaEmAndamento: (src?.vida?.mediaItems || [])
      .filter((m) => m.status === 'Consumindo')
      .slice(0, 6)
      .map((m) => ({ titulo: m.title, progresso: m.progress || 0, total: m.total || 0 })),
    gastosMesTotal: Math.round(spentMonth * 100) / 100
  };
}

export async function askAssistant(userText, history = []) {
  const text = String(userText || '').trim();
  if (!text) return { mode: 'local', reply: '', actions: [] };

  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!hasAiConfigured() || !online) {
    const local = parseLocalCommand(text);
    if (local.actions.length) return { mode: 'local', ...local };
    return {
      mode: 'local',
      reply: 'No modo offline/sem chave entendo comandos diretos como "tema escuro", "modo vidro", "modo minimalista", "água +500", "meta de água 3L", "adicionar tarefa ...", "gastei 30 em café" ou "abrir biblioteca". Para conversa livre, ative uma chave gratuita em Configurações › IA.',
      actions: []
    };
  }

  const toolsDoc = AI_TOOL_SPECS.map((t) => `- ${t.tool} ${t.args}: ${t.desc}`).join('\n');
  const system = [
    'Você é o Assistente do HollowOS (app pessoal local-first em português brasileiro).',
    'Responda de forma curta, direta e amigável.',
    'Quando o usuário pedir para mudar configurações ou registrar algo, proponha ações usando SOMENTE estas ferramentas:',
    toolsDoc,
    'Nunca invente ferramentas e nunca tente apagar dados.',
    'Responda SOMENTE em JSON no formato: {"reply":"sua resposta curta","actions":[{"tool":"...","args":{...}}]}'
  ].join('\n');

  const recent = (Array.isArray(history) ? history : [])
    .slice(-6)
    .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || m.content || '') }));

  const cfg = getActiveAiConfig();
  try {
    const raw = await callAiJson({
      config: cfg,
      system,
      messages: [
        ...recent,
        { role: 'user', content: `Contexto atual: ${JSON.stringify(buildAssistantContext())}\nPedido: ${text}` }
      ],
      temperature: 0.25
    });
    const actions = validateActions(raw?.actions);
    const reply = String(raw?.reply || '').trim() || (actions.length ? 'Preparei estas alterações para você.' : 'Entendido!');
    return { mode: 'ai', provider: cfg.provider, reply, actions };
  } catch (err) {
    const local = parseLocalCommand(text);
    if (local.actions.length) return { mode: 'local', ...local };
    return {
      mode: 'error',
      reply: err?.message || 'Não consegui falar com a IA agora. Tente novamente em instantes.',
      actions: []
    };
  }
}
