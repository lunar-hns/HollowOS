package com.hollowns.hollowos;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.widget.RemoteViews;
import org.json.JSONObject;
import java.util.Locale;

/**
 * Widget de tela inicial com o cronômetro da rotina em andamento.
 *
 * O WebView manda uma foto do estado (via HollowWidget.update) a cada mudança:
 * início, pausa, troca de passo ou fim. O tempo corre num Chronometer nativo,
 * então o widget continua contando com o app em segundo plano ou fechado.
 *
 * Copiado para android/app/src/main/java/... por scripts/patch-android-manifest.mjs.
 */
public class RoutineTimerWidget extends AppWidgetProvider {
    private static final String PREFS = "hollowos_routine_widget";
    private static final String KEY_STATE = "state";
    private static final String ACTION_REFRESH = "com.hollowns.hollowos.ROUTINE_WIDGET_REFRESH";
    /** Sessão sem notícias do app há mais que isso é tratada como encerrada. */
    private static final long STALE_MS = 6L * 3600 * 1000;

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        refreshAll(ctx);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        if (ACTION_REFRESH.equals(intent.getAction())) refreshAll(ctx);
    }

    @Override
    public void onDisabled(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(refreshIntent(ctx));
    }

    static void saveState(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_STATE, json).apply();
        refreshAll(ctx);
    }

    static int[] widgetIds(Context ctx) {
        return AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, RoutineTimerWidget.class));
    }

    static void refreshAll(Context ctx) {
        int[] ids = widgetIds(ctx);
        if (ids == null || ids.length == 0) return;
        AppWidgetManager.getInstance(ctx).updateAppWidget(ids, build(ctx));
    }

    private static PendingIntent refreshIntent(Context ctx) {
        Intent i = new Intent(ctx, RoutineTimerWidget.class).setAction(ACTION_REFRESH);
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String fmt(long sec) {
        if (sec < 0) sec = 0;
        long h = sec / 3600, m = (sec % 3600) / 60, s = sec % 60;
        return h > 0
            ? String.format(Locale.US, "%d:%02d:%02d", h, m, s)
            : String.format(Locale.US, "%02d:%02d", m, s);
    }

    private static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.hollow_routine_widget);

        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch != null) {
            launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            v.setOnClickPendingIntent(R.id.hw_root, PendingIntent.getActivity(
                ctx, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }

        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(refreshIntent(ctx));

        JSONObject st;
        try {
            st = new JSONObject(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_STATE, "{}"));
        } catch (Exception e) {
            st = new JSONObject();
        }

        long now = System.currentTimeMillis();
        boolean enabled = st.optBoolean("enabled", true);
        boolean active = st.optBoolean("active", false)
            && now - st.optLong("savedAt", 0) < STALE_MS;

        // Estado neutro (sem rotina, ou desligado nas configurações)
        v.setViewVisibility(R.id.hw_chrono, View.GONE);
        v.setChronometer(R.id.hw_chrono, SystemClock.elapsedRealtime(), null, false);
        v.setViewVisibility(R.id.hw_time, View.VISIBLE);
        v.setTextColor(R.id.hw_time, 0xFF5C7570);
        v.setViewVisibility(R.id.hw_progress, View.GONE);
        v.setViewVisibility(R.id.hw_next, View.GONE);
        v.setTextViewText(R.id.hw_pos, "");
        v.setTextViewText(R.id.hw_title, "HollowOS");
        v.setTextViewText(R.id.hw_time, "--:--");

        if (!enabled) {
            v.setTextViewText(R.id.hw_step, "Widget desligado");
            v.setTextViewText(R.id.hw_status, "Ative nas Configurações");
            return v;
        }
        if (!active) {
            v.setTextViewText(R.id.hw_step, "Nenhuma rotina em andamento");
            v.setTextViewText(R.id.hw_status, "Toque para abrir");
            return v;
        }

        int pos = st.optInt("pos", 1), total = Math.max(1, st.optInt("total", 1));
        v.setTextViewText(R.id.hw_title, st.optString("title", "HollowOS"));
        v.setTextViewText(R.id.hw_pos, pos + "/" + total);
        v.setTextViewText(R.id.hw_step, st.optString("step", ""));
        v.setViewVisibility(R.id.hw_progress, View.VISIBLE);
        v.setProgressBar(R.id.hw_progress, total, pos, false);
        String next = st.optString("next", "");
        if (!next.isEmpty()) {
            v.setViewVisibility(R.id.hw_next, View.VISIBLE);
            v.setTextViewText(R.id.hw_next, "A seguir: " + next);
        }

        boolean running = st.optBoolean("running", false);
        String timer = st.optString("timer", "none");
        long endAt = st.optLong("endAt", 0), startAt = st.optLong("startAt", 0), sec = st.optLong("sec", 0);
        long elapsedNow = SystemClock.elapsedRealtime();

        if ("countdown".equals(timer) && running && endAt > now && Build.VERSION.SDK_INT >= 24) {
            showChrono(v, elapsedNow + (endAt - now), true);
            v.setTextViewText(R.id.hw_status, "Em andamento");
            // Ao zerar, redesenha mostrando "concluída" em vez de tempo negativo
            if (am != null) am.set(AlarmManager.RTC, endAt + 500, refreshIntent(ctx));
        } else if ("countdown".equals(timer) && running && endAt > now) {
            setStatic(v, fmt((endAt - now) / 1000), true);
            v.setTextViewText(R.id.hw_status, "Em andamento");
        } else if ("countdown".equals(timer) && (running || sec <= 0)) {
            setStatic(v, "00:00", true);
            v.setTextViewText(R.id.hw_status, "Etapa concluída");
        } else if ("countdown".equals(timer)) {
            setStatic(v, fmt(sec), false);
            v.setTextViewText(R.id.hw_status, "Pausado");
        } else if ("stopwatch".equals(timer) && running && startAt > 0) {
            showChrono(v, elapsedNow - Math.max(0, now - startAt), false);
            v.setTextViewText(R.id.hw_status, "Cronômetro");
        } else if ("stopwatch".equals(timer)) {
            setStatic(v, fmt(sec), false);
            v.setTextViewText(R.id.hw_status, "Pausado");
        } else {
            setStatic(v, "—", false);
            v.setTextViewText(R.id.hw_status, running ? "Em andamento" : "Sem cronômetro");
        }
        return v;
    }

    private static void showChrono(RemoteViews v, long base, boolean countDown) {
        v.setViewVisibility(R.id.hw_time, View.GONE);
        v.setViewVisibility(R.id.hw_chrono, View.VISIBLE);
        if (Build.VERSION.SDK_INT >= 24) v.setChronometerCountDown(R.id.hw_chrono, countDown);
        v.setChronometer(R.id.hw_chrono, base, null, true);
    }

    private static void setStatic(RemoteViews v, String text, boolean accent) {
        v.setTextViewText(R.id.hw_time, text);
        v.setTextColor(R.id.hw_time, accent ? 0xFF40EAC4 : 0xFFB8CCC7);
    }

    /** Ponte para o WebView: window.HollowWidget */
    public static class JsBridge {
        private final Context ctx;

        public JsBridge(Context context) {
            ctx = context.getApplicationContext();
        }

        @JavascriptInterface
        public void update(String json) {
            try { saveState(ctx, json); } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public int count() {
            try { return widgetIds(ctx).length; } catch (Exception e) { return 0; }
        }

        @JavascriptInterface
        public boolean canPin() {
            if (Build.VERSION.SDK_INT < 26) return false;
            try { return AppWidgetManager.getInstance(ctx).isRequestPinAppWidgetSupported(); } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean requestPin() {
            if (!canPin()) return false;
            try {
                return AppWidgetManager.getInstance(ctx)
                    .requestPinAppWidget(new ComponentName(ctx, RoutineTimerWidget.class), null, null);
            } catch (Exception e) {
                return false;
            }
        }
    }
}
