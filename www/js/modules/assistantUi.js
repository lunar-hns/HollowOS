/**
 * Interface modal do Assistente HollowOS (voz e texto):
 * - Mostra prévia com checkboxes e botão Aplicar (padrão) ou aplica direto com Desfazer.
 * - Integra TTS (ouvir resposta) e STT (botão microfone) da Fase 1.
 */
import { state } from '../state.js';
import { esc, toast, dispatchAction } from '../utils.js';
import { openModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';
import { hasAiConfigured, getActiveAiConfig } from '../services/aiClient.js';
import { executeAiActions } from '../services/aiActions.js';
import { askAssistant } from '../services/aiAssistant.js';
import { speakSegments, stopSpeaking, getSpeechState, listenOnce, isSttSupported, isTtsSupported } from '../services/speech.js';

const QUICK_CHIPS = [
  'Tema escuro e modo vidro',
  'Meta de água 3L',
  'O que falta hoje?',
  'Criar rotina da tarde às 15h'
];

let msgSeq = 0;
let messages = []; // { id, role: 'user'|'assistant', text, actions: [], applied: false, autoApplied: false }
const undoMap = new Map();
let busy = false;
let listening = false;

function scrollChatBottom() {
  const list = document.getElementById('ai-chat-list');
  if (list) list.scrollTop = list.scrollHeight;
}

function renderActionCard(msg) {
  if (!msg.actions?.length) return '';
  const hasUndo = undoMap.has(msg.id);
  if (msg.applied) {
    return `
      <div class="ai-action-card is-done">
        <div class="between" style="gap:8px">
          <span class="tiny bold primary">${msg.autoApplied ? 'Aplicado automaticamente ✓' : 'Aplicado ✓'}</span>
          ${hasUndo ? `<button type="button" class="btn btn-xs btn-ghost" data-action="ai-undo-batch" data-id="${esc(msg.id)}">Desfazer</button>` : ''}
        </div>
        <div class="col" style="gap:3px">
          ${msg.actions.map((a) => `<span class="tiny muted">• ${esc(a.summary)}</span>`).join('')}
        </div>
      </div>`;
  }
  return `
    <div class="ai-action-card">
      <div class="tiny bold mb-1">Alterações propostas</div>
      <div class="col" style="gap:5px">
        ${msg.actions.map((a, idx) => `
          <label class="ai-action-item">
            <input type="checkbox" checked data-ai-chk="${esc(msg.id)}" value="${idx}">
            <span class="small">${esc(a.summary)}</span>
          </label>`).join('')}
      </div>
      <div class="row mt-2" style="gap:6px">
        <button type="button" class="btn btn-sm btn-primary flex-1" data-action="ai-apply-actions" data-id="${esc(msg.id)}">${icon('check', 13)} Aplicar (${msg.actions.length})</button>
      </div>
    </div>`;
}

export function openAssistantModal(render = () => {}) {
  const aiOn = hasAiConfigured();
  const cfg = getActiveAiConfig();
  const provLabel = cfg.provider === 'gemini' ? 'Gemini' : (cfg.provider === 'groq' ? 'Groq' : 'OpenRouter');
  const sp = getSpeechState();

  const statusBar = `
    <div class="between mb-2" style="gap:8px">
      <button type="button" class="badge ${aiOn ? 'badge-emerald' : ''}" style="cursor:pointer;border:none" data-action="open-ia-settings">
        ${aiOn ? `IA ativa · ${esc(provLabel)}` : 'Modo local · Ativar IA'}
      </button>
      ${messages.length ? '<button type="button" class="btn btn-xs btn-ghost" data-action="ai-chat-clear">Limpar</button>' : ''}
    </div>`;

  const emptyHtml = `
    <div class="col" style="gap:10px;padding:8px 0">
      <p class="small muted">${aiOn
        ? 'Peça para configurar o app, criar rotinas, registrar água/gastos ou tirar dúvidas sobre o seu dia.'
        : 'Mesmo sem chave, entendo comandos diretos como "tema escuro", "modo vidro", "água +500" ou "abrir biblioteca".'}</p>
      <div class="ai-quick-chips">
        ${QUICK_CHIPS.map((c) => `<button type="button" class="seg-chip" data-action="ai-quick-chip" data-text="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
    </div>`;

  const listHtml = messages.length ? messages.map((m) => `
    <div class="ai-bubble ${m.role === 'user' ? 'is-user' : 'is-bot'}">
      <div class="small" style="white-space:pre-line">${esc(m.text)}</div>
      ${m.role === 'assistant' && isTtsSupported() && m.text ? `
        <button type="button" class="btn btn-xs btn-ghost ai-listen-btn" data-action="ai-speak-reply" data-id="${esc(m.id)}">
          ${icon(sp.speaking ? 'square' : 'volume', 11)} ${sp.speaking ? 'Parar' : 'Ouvir'}
        </button>` : ''}
      ${renderActionCard(m)}
    </div>`).join('') : emptyHtml;

  const composer = `
    <div class="ai-composer">
      ${isSttSupported() ? `<button type="button" class="btn btn-icon ${listening ? 'btn-cyan' : 'btn-ghost'}" data-action="ai-mic-listen" aria-label="Falar comando" ${busy ? 'disabled' : ''}>${icon('mic', 15)}</button>` : ''}
      <input class="input flex-1" id="ai-chat-input" placeholder="${listening ? 'Ouvindo…' : 'Fale ou digite o que configurar...'}" autocomplete="off" data-enter-action="ai-chat-send" ${busy ? 'disabled' : ''}>
      <button type="button" class="btn btn-primary btn-sm" data-action="ai-chat-send" ${busy ? 'disabled' : ''}>${busy ? '…' : 'Enviar'}</button>
    </div>`;

  openModal(
    'Assistente IA',
    `<div class="ai-chat-wrap">${statusBar}<div class="ai-chat-list" id="ai-chat-list">${listHtml}${busy ? '<div class="ai-bubble is-bot"><span class="tiny muted">Pensando…</span></div>' : ''}</div></div>`,
    composer,
    { noAutoFocus: true }
  );
  setTimeout(scrollChatBottom, 20);
}

async function sendMessage(text, render) {
  const clean = String(text || '').trim();
  if (!clean || busy) return;
  messages.push({ id: `m_${++msgSeq}`, role: 'user', text: clean, actions: [], applied: false });
  busy = true;
  openAssistantModal(render);
  try {
    const res = await askAssistant(clean, messages);
    const botMsg = {
      id: `m_${++msgSeq}`,
      role: 'assistant',
      text: res.reply || 'Pronto!',
      actions: res.actions || [],
      applied: false,
      autoApplied: false
    };
    if (botMsg.actions.length && state.ai?.assistantAutoApply) {
      const out = executeAiActions(botMsg.actions, { render, withUndo: true });
      if (out.applied.length) {
        botMsg.applied = true;
        botMsg.autoApplied = true;
        undoMap.set(botMsg.id, out.undo);
      }
    }
    messages.push(botMsg);
  } finally {
    busy = false;
    openAssistantModal(render);
  }
}

const CLICK_ACTIONS = {
  'open-ai-assistant': (_, render) => {
    playSfx('click');
    openAssistantModal(render);
  },
  'ai-chat-clear': (_, render) => {
    messages = [];
    undoMap.clear();
    openAssistantModal(render);
  },
  'ai-quick-chip': (el, render) => {
    playSfx('click');
    sendMessage(el.dataset.text || '', render);
  },
  'ai-chat-send': (_, render) => {
    const inp = document.getElementById('ai-chat-input');
    const txt = inp?.value || '';
    if (inp) inp.value = '';
    sendMessage(txt, render);
  },
  'ai-mic-listen': async (_, render) => {
    if (listening || busy) return;
    listening = true;
    openAssistantModal(render);
    try {
      const res = await listenOnce({ lang: 'pt-BR', prompt: 'O que você quer configurar?' });
      listening = false;
      if (res.text) await sendMessage(res.text, render);
      else openAssistantModal(render);
    } catch (err) {
      listening = false;
      toast(err?.message || 'Não foi possível usar o microfone.', 'amber');
      openAssistantModal(render);
    }
  },
  'ai-apply-actions': (el, render) => {
    const msg = messages.find((m) => m.id === el.dataset.id);
    if (!msg || msg.applied) return;
    const checks = Array.from(document.querySelectorAll(`[data-ai-chk="${msg.id}"]:checked`))
      .map((c) => Number(c.value))
      .filter((n) => Number.isInteger(n));
    const chosen = checks.map((i) => msg.actions[i]).filter(Boolean);
    if (!chosen.length) {
      toast('Marque pelo menos 1 alteração.', 'amber');
      return;
    }
    const out = executeAiActions(chosen, { render, withUndo: true });
    if (out.applied.length) {
      msg.applied = true;
      undoMap.set(msg.id, out.undo);
      playSfx('complete');
    }
    openAssistantModal(render);
  },
  'ai-undo-batch': (el, render) => {
    const undo = undoMap.get(el.dataset.id);
    if (!undo) return;
    undo();
    undoMap.delete(el.dataset.id);
    const msg = messages.find((m) => m.id === el.dataset.id);
    if (msg) msg.applied = false;
    toast('Alterações desfeitas.', '');
    openAssistantModal(render);
  },
  'ai-speak-reply': async (el) => {
    const sp = getSpeechState();
    if (sp.speaking) {
      await stopSpeaking();
      return;
    }
    const msg = messages.find((m) => m.id === el.dataset.id);
    if (!msg?.text) return;
    await speakSegments([{ title: 'Assistente', text: msg.text }], {
      rate: Number(state.ai?.voiceRate) || 1.0,
      onError: (err) => toast(err?.message || 'Falha ao ler resposta.', 'amber')
    });
  }
};

export function handleAssistantClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
