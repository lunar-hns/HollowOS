package com.hollowns.hollowos;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Plugin Capacitor 8 nativo para leitura em voz alta (TextToSpeech) e
 * reconhecimento de voz (RecognizerIntent) sem dependências externas.
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private int lastIndex = -1;
    private final List<String> pendingSegments = new ArrayList<>();
    private float pendingRate = 1.0f;
    private String pendingLang = "pt-BR";

    private void ensureTts(Runnable onReady) {
        if (tts != null && ttsReady) {
            onReady.run();
            return;
        }
        if (tts != null) return;
        getActivity().runOnUiThread(() -> {
            tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (!ttsReady) {
                    JSObject err = new JSObject();
                    err.put("message", "Motor de voz indisponível neste aparelho.");
                    notifyListeners("speechError", err);
                    return;
                }
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {
                        int idx = parseIdx(utteranceId);
                        if (idx >= 0) {
                            JSObject ev = new JSObject();
                            ev.put("index", idx);
                            notifyListeners("speechProgress", ev);
                        }
                    }

                    @Override
                    public void onDone(String utteranceId) {
                        int idx = parseIdx(utteranceId);
                        if (idx == lastIndex) {
                            JSObject ev = new JSObject();
                            ev.put("completed", true);
                            notifyListeners("speechDone", ev);
                        }
                    }

                    @Override
                    @SuppressWarnings("deprecation")
                    public void onError(String utteranceId) {
                        JSObject ev = new JSObject();
                        ev.put("message", "Erro durante a leitura em voz alta.");
                        notifyListeners("speechError", ev);
                    }
                });
                onReady.run();
            });
        });
    }

    private int parseIdx(String id) {
        if (id == null || !id.startsWith("seg_")) return -1;
        try {
            return Integer.parseInt(id.substring(4));
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private void speakQueued(List<String> segments, float rate, String lang) {
        if (tts == null || !ttsReady || segments.isEmpty()) return;
        Locale locale = "pt-BR".equalsIgnoreCase(lang) ? new Locale("pt", "BR") : Locale.forLanguageTag(lang);
        int langRes = tts.setLanguage(locale);
        if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
            tts.setLanguage(Locale.getDefault());
        }
        float clampedRate = Math.max(0.5f, Math.min(2.0f, rate));
        tts.setSpeechRate(clampedRate);
        tts.stop();
        lastIndex = segments.size() - 1;
        for (int i = 0; i < segments.size(); i++) {
            String seg = segments.get(i);
            if (seg == null || seg.trim().isEmpty()) continue;
            Bundle params = new Bundle();
            params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, "seg_" + i);
            tts.speak(seg, i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, params, "seg_" + i);
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        List<String> list = new ArrayList<>();
        JSArray arr = call.getArray("segments");
        if (arr != null) {
            try {
                for (int i = 0; i < arr.length(); i++) {
                    String s = arr.getString(i);
                    if (s != null && !s.trim().isEmpty()) list.add(s.trim());
                }
            } catch (Exception ignored) {}
        } else {
            String text = call.getString("text", "");
            if (text != null && !text.trim().isEmpty()) list.add(text.trim());
        }
        if (list.isEmpty()) {
            call.resolve(new JSObject().put("started", false));
            return;
        }
        float rate = call.getFloat("rate", 1.0f);
        String lang = call.getString("lang", "pt-BR");

        synchronized (pendingSegments) {
            pendingSegments.clear();
            pendingSegments.addAll(list);
            pendingRate = rate;
            pendingLang = lang;
        }

        ensureTts(() -> {
            List<String> copy;
            float r;
            String l;
            synchronized (pendingSegments) {
                copy = new ArrayList<>(pendingSegments);
                r = pendingRate;
                l = pendingLang;
            }
            speakQueued(copy, r, l);
        });
        call.resolve(new JSObject().put("started", true));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (tts != null) {
            try {
                tts.stop();
            } catch (Exception ignored) {}
        }
        lastIndex = -1;
        call.resolve(new JSObject().put("stopped", true));
    }

    @PluginMethod
    public void isSpeaking(PluginCall call) {
        boolean speaking = false;
        if (tts != null && ttsReady) {
            try {
                speaking = tts.isSpeaking();
            } catch (Exception ignored) {}
        }
        call.resolve(new JSObject().put("speaking", speaking));
    }

    @PluginMethod
    public void listen(PluginCall call) {
        String lang = call.getString("lang", "pt-BR");
        String prompt = call.getString("prompt", "Fale agora...");
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
            startActivityForResult(call, intent, "handleSpeechResult");
        } catch (Exception e) {
            call.reject("Reconhecimento de voz indisponível neste aparelho.");
        }
    }

    @ActivityCallback
    private void handleSpeechResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true).put("text", ""));
            return;
        }
        ArrayList<String> matches = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
        call.resolve(new JSObject().put("cancelled", false).put("text", text));
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
            ttsReady = false;
        }
        super.handleOnDestroy();
    }
}
