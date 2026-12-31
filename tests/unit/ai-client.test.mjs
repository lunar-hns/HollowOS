import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  extractJsonBlock,
  buildProviderRequest,
  parseProviderResponse,
  getActiveAiConfig,
  hasAiConfigured
} from '../../www/js/services/aiClient.js';
import { buildSyncPayload, buildExportPayload, state, normalizeState, hasLocalChangesSinceSync, saveState } from '../../www/js/state.js';
import { audioManager } from '../../www/js/services/audioManager.js';
import { handleSettingsInput, handleSettingsChange } from '../../www/js/services/settings.js';

test('aiClient: extractJsonBlock tolera JSON puro, cercas markdown e texto em volta', () => {
  assert.deepEqual(extractJsonBlock('{"ok":true,"n":2}'), { ok: true, n: 2 });
  assert.deepEqual(extractJsonBlock('Aqui está:\n```json\n{"highlights":[1,2]}\n```\nPronto!'), { highlights: [1, 2] });
  assert.deepEqual(extractJsonBlock('Resposta: [{"title":"A"}] fim'), [{ title: 'A' }]);
  assert.throws(() => extractJsonBlock('sem json aqui'), /JSON válido/);
  assert.throws(() => extractJsonBlock(''), /vazia/);
});

test('aiClient: buildProviderRequest e parseProviderResponse suportam Gemini, Groq e OpenRouter', () => {
  const gem = buildProviderRequest(
    { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'gk-123' },
    { system: 'sys', prompt: 'oi', jsonMode: true, temperature: 0.2 }
  );
  assert.ok(gem.url.includes('gemini-2.5-flash:generateContent?key=gk-123'));
  assert.equal(gem.body.generationConfig.responseMimeType, 'application/json');
  assert.equal(parseProviderResponse('gemini', { candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }] }), '{"ok":1}');

  const groq = buildProviderRequest(
    { provider: 'groq', model: 'llama-3.3-70b-versatile', apiKey: 'gq-1' },
    { system: 'sys', prompt: 'oi', jsonMode: true }
  );
  assert.equal(groq.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(groq.headers.Authorization, 'Bearer gq-1');
  assert.deepEqual(groq.body.response_format, { type: 'json_object' });
  assert.equal(parseProviderResponse('groq', { choices: [{ message: { content: 'olá' } }] }), 'olá');

  const local = buildProviderRequest(
    { provider: 'openrouter', model: 'llama3', apiKey: '', baseUrl: 'http://192.168.0.5:11434/v1/chat/completions' },
    { prompt: 'oi' }
  );
  assert.equal(local.url, 'http://192.168.0.5:11434/v1/chat/completions');
  assert.equal(local.headers.Authorization, undefined);
});

test('aiClient: getActiveAiConfig e hasAiConfigured aceitam chave ou URL local customizada', () => {
  assert.equal(hasAiConfigured({ ai: { provider: 'gemini' }, aiSecrets: { geminiKey: '' } }), false);
  assert.equal(hasAiConfigured({ ai: { provider: 'gemini' }, aiSecrets: { geminiKey: 'abc' } }), true);
  assert.equal(hasAiConfigured({ ai: { provider: 'openrouter' }, aiSecrets: { customBaseUrl: 'http://localhost:11434/v1/chat/completions' } }), true);
  const cfg = getActiveAiConfig({ ai: { provider: 'groq', model: '' }, aiSecrets: { groqKey: 'k' } });
  assert.equal(cfg.provider, 'groq');
  assert.equal(cfg.model, 'llama-3.3-70b-versatile');
  assert.equal(cfg.apiKey, 'k');
});

test('state: aiSecrets nunca sai no sync nem no backup e migra geminiApiKey legado', () => {
  const norm = normalizeState({ geminiApiKey: 'legacy-key-99', ai: { provider: 'gemini', voiceRate: 9 } });
  assert.equal(norm.aiSecrets.geminiKey, 'legacy-key-99');
  assert.equal(norm.ai.voiceRate, 1.5);

  const prev = state.aiSecrets;
  state.aiSecrets = { geminiKey: 'secret-1', groqKey: 'secret-2', openrouterKey: '', customBaseUrl: '' };
  try {
    const sync = buildSyncPayload(state);
    const exp = buildExportPayload(state);
    assert.equal('aiSecrets' in sync, false);
    assert.equal('aiSecrets' in exp, false);
    assert.equal(JSON.stringify(sync).includes('secret-1'), false);
    assert.equal(JSON.stringify(exp).includes('secret-2'), false);
  } finally {
    state.aiSecrets = prev;
  }
});

test('regressão v7.9.1: syncPrefsFromState não altera sfxProfile nem gera falso conflito de sync', () => {
  const norm = normalizeState({});
  assert.equal(norm.audio.sfxProfile, 'soft');
  const prevAudio = state.audio;
  const prevTs = state.dataUpdatedAt;
  state.audio = { ...norm.audio };
  try {
    const before = hasLocalChangesSinceSync();
    audioManager.syncPrefsFromState();
    saveState({ notify: false, immediate: true });
    assert.equal(state.audio.sfxProfile, 'soft');
    assert.equal(hasLocalChangesSinceSync(), before);
    assert.equal(state.dataUpdatedAt, prevTs);
  } finally {
    state.audio = prevAudio;
  }
});

test('regressão v7.14.1: inputs da aba IA usam data-action e salvam chave em input/change', () => {
  const src = fs.readFileSync(new URL('../../www/js/services/settings.js', import.meta.url), 'utf8');
  assert.equal(src.includes('data-input-action='), false, 'settings.js não deve usar data-input-action');
  const prevAi = state.ai;
  const prevSec = state.aiSecrets;
  try {
    state.ai = { ...(state.ai || {}), provider: 'gemini' };
    state.aiSecrets = { geminiKey: '', groqKey: '', openrouterKey: '', customBaseUrl: '' };
    assert.equal(handleSettingsInput('ai-secret-input', { value: 'sk-test-123' }), true);
    assert.equal(state.aiSecrets.geminiKey, 'sk-test-123');
    assert.equal(handleSettingsChange('ai-secret-input', { value: 'sk-test-456' }, () => {}), true);
    assert.equal(state.aiSecrets.geminiKey, 'sk-test-456');
  } finally {
    state.ai = prevAi;
    state.aiSecrets = prevSec;
  }
});
