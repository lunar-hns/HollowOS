import { state } from '../state.js';
import { toast } from '../utils.js';
import { callGeminiAPI } from './ai.js';

/* -------------------- ESTADO DA FOTO PENDENTE -------------------- */
export const pendingPhoto = {
  base64: '',
  mime: 'image/png',
  dataUrl: ''
};

export function setPendingPhoto(base64, mime, dataUrl) {
  pendingPhoto.base64 = base64;
  pendingPhoto.mime = mime;
  pendingPhoto.dataUrl = dataUrl;
}

export function clearPendingPhoto() {
  pendingPhoto.base64 = '';
  pendingPhoto.mime = 'image/png';
  pendingPhoto.dataUrl = '';
}

/* -------------------- LEITURA OCR VIA GEMINI -------------------- */
const OCR_PROMPT =
  'Transcreva o texto manuscrito desta foto em português e responda APENAS JSON válido: ' +
  '{"title":"título curto","mood":"Inspirado|Bem|Neutro|Cansado|Ansioso","tags":["tag1","tag2"],"content":"texto transcrito e tópicos"}';

const GEMINI_OCR_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

export async function readDiaryPhotoWithAI(onResult) {
  if (!pendingPhoto.base64) {
    toast('Escolha uma foto primeiro.', 'amber');
    return;
  }

  const apiKey = String(state.geminiApiKey || '').trim();
  if (!apiKey) {
    toast('Configure sua chave Gemini em Config para OCR automático.', 'amber');
    onResult({ title: 'Página do caderno', mood: 'Neutro', tags: [], content: '' });
    return;
  }

  toast('Lendo foto com IA...', '');

  for (const model of GEMINI_OCR_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: OCR_PROMPT },
                  {
                    inlineData: {
                      mimeType: pendingPhoto.mime,
                      data: pendingPhoto.base64
                    }
                  }
                ]
              }
            ],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );

      if (!res.ok) continue;

      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      onResult(parsed);
      return;
    } catch (err) {
      // tenta próximo modelo
    }
  }

  toast('IA indisponível agora — preencha manualmente.', 'amber');
  onResult({ title: 'Página do caderno', mood: 'Neutro', tags: [], content: '' });
}

export { callGeminiAPI };
