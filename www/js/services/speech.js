/**
 * Camada unificada de voz (leitura em voz alta / TTS e ditado / STT):
 * - Android nativo: SpeechPlugin.java (TextToSpeech + RecognizerIntent)
 * - Web PWA: window.speechSynthesis + window.SpeechRecognition / webkitSpeechRecognition
 */
import { isMusicPlaying, stopMusic } from './musicPlayer.js';
import { logError } from './logger.js';

let speechState = {
  speaking: false,
  segmentIndex: -1,
  totalSegments: 0,
  currentTitle: '',
  rate: 1.0
};

const listeners = new Set();
let nativeBound = false;
let activeSegments = [];
let webRunId = 0;

function emit() {
  const snap = { ...speechState };
  listeners.forEach((fn) => {
    try { fn(snap); } catch (err) { logError('speech.js:emit', err); }
  });
}

function getNativeSpeech() {
  try {
    if (typeof window === 'undefined') return null;
    if (!window.Capacitor?.isNativePlatform?.()) return null;
    return window.Capacitor?.Plugins?.Speech || null;
  } catch {
    return null;
  }
}

function bindNativeListeners(plugin) {
  if (nativeBound || !plugin?.addListener) return;
  nativeBound = true;
  plugin.addListener('speechProgress', (ev) => {
    const idx = Number(ev?.index);
    if (!Number.isFinite(idx) || idx < 0) return;
    speechState = {
      ...speechState,
      speaking: true,
      segmentIndex: idx,
      currentTitle: activeSegments[idx]?.title || ''
    };
    emit();
  });
  plugin.addListener('speechDone', () => {
    speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
    emit();
  });
  plugin.addListener('speechError', () => {
    speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
    emit();
  });
}

export function onSpeechChange(fn) {
  if (typeof fn === 'function') listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getSpeechState() {
  return { ...speechState };
}

export function isTtsSupported() {
  if (getNativeSpeech()) return true;
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

export function isSttSupported() {
  if (getNativeSpeech()) return true;
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function normalizeSegments(segments) {
  return (Array.isArray(segments) ? segments : [segments])
    .map((s) => (typeof s === 'string'
      ? { title: '', text: s.trim() }
      : { title: String(s?.title || '').trim(), text: String(s?.text || '').trim() }))
    .filter((s) => s.text.length > 0);
}

function pickPtBrVoice() {
  try {
    const voices = window.speechSynthesis?.getVoices?.() || [];
    return voices.find((v) => /^pt-BR/i.test(v.lang)) || voices.find((v) => /^pt/i.test(v.lang)) || null;
  } catch {
    return null;
  }
}

export async function speakSegments(segments, { rate = 1.0, onEnd, onError } = {}) {
  const list = normalizeSegments(segments);
  if (!list.length) return false;
  if (!isTtsSupported()) {
    onError?.(new Error('Leitura em voz alta não disponível neste aparelho.'));
    return false;
  }

  const safeRate = Math.max(0.75, Math.min(1.5, Number(rate) || 1.0));
  if (isMusicPlaying()) stopMusic(250);

  activeSegments = list;
  speechState = {
    speaking: true,
    segmentIndex: 0,
    totalSegments: list.length,
    currentTitle: list[0].title || '',
    rate: safeRate
  };
  emit();

  const native = getNativeSpeech();
  if (native?.speak) {
    bindNativeListeners(native);
    try {
      await native.speak({ segments: list.map((s) => s.text), rate: safeRate, lang: 'pt-BR' });
      return true;
    } catch (err) {
      logError('speech.js:nativeSpeak', err);
      speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
      emit();
      onError?.(err);
      return false;
    }
  }

  const runId = ++webRunId;
  try {
    window.speechSynthesis.cancel();
    const voice = pickPtBrVoice();
    const speakAt = (idx) => {
      if (runId !== webRunId) return;
      if (idx >= list.length) {
        speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
        emit();
        onEnd?.();
        return;
      }
      speechState = {
        ...speechState,
        speaking: true,
        segmentIndex: idx,
        currentTitle: list[idx].title || ''
      };
      emit();
      const utt = new window.SpeechSynthesisUtterance(list[idx].text);
      utt.lang = 'pt-BR';
      utt.rate = safeRate;
      if (voice) utt.voice = voice;
      utt.onend = () => speakAt(idx + 1);
      utt.onerror = () => {
        if (runId !== webRunId) return;
        speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
        emit();
        onError?.(new Error('Falha ao reproduzir voz.'));
      };
      window.speechSynthesis.speak(utt);
    };
    speakAt(0);
    return true;
  } catch (err) {
    logError('speech.js:webSpeak', err);
    speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
    emit();
    onError?.(err);
    return false;
  }
}

export async function stopSpeaking() {
  webRunId += 1;
  const native = getNativeSpeech();
  if (native?.stop) {
    try { await native.stop(); } catch { /* ignora */ }
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch { /* ignora */ }
  }
  speechState = { ...speechState, speaking: false, segmentIndex: -1, currentTitle: '' };
  emit();
}

export async function listenOnce({ lang = 'pt-BR', prompt = 'Fale agora...' } = {}) {
  const native = getNativeSpeech();
  if (native?.listen) {
    const res = await native.listen({ lang, prompt });
    return { text: String(res?.text || '').trim(), cancelled: Boolean(res?.cancelled) };
  }
  const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  if (!SR) throw new Error('Ditado por voz não disponível neste navegador.');
  return new Promise((resolve, reject) => {
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let settled = false;
    rec.onresult = (e) => {
      if (settled) return;
      settled = true;
      resolve({ text: String(e.results?.[0]?.[0]?.transcript || '').trim(), cancelled: false });
    };
    rec.onerror = (e) => {
      if (settled) return;
      settled = true;
      if (e.error === 'no-speech' || e.error === 'aborted') resolve({ text: '', cancelled: true });
      else reject(new Error('Não foi possível ouvir agora.'));
    };
    rec.onend = () => {
      if (settled) return;
      settled = true;
      resolve({ text: '', cancelled: true });
    };
    rec.start();
  });
}
