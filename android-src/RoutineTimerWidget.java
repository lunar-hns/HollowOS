package com.hollowns.hollowos;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.RemoteViews;
import java.lang.ref.WeakReference;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Widget de tela inicial com o cronômetro da rotina em andamento, com botões Pausar e Pular.
 *
 * O WebView manda uma foto do estado (via HollowWidget.update) a cada mudança:
 * início, pausa, troca de passo ou fim. O tempo corre num Chronometer nativo,
 * então o widget continua contando com o app em segundo plano ou fechado.
 *
 * Botões: o widget atualiza na hora por conta própria (otimista) e, se o app está vivo,
 * repassa o comando ao JS (window.hollowWidgetCommand), que aplica de verdade e devolve
 * o estado oficial. Com o app fechado, o estado calculado fica marcado como pendente e o
 * app o adota ao abrir (HollowWidget.takePending).
 *
 * Copiado para android/app/src/main/java/... por scripts/patch-android-manifest.mjs.
 */
public class RoutineTimerWidget extends AppWidgetProvider {
    private static final String PREFS = "hollowos_routine_widget";
    private static final String KEY_STATE = "state";
    private static final String KEY_DIRTY = "dirty";
    private static final String ACTION_REFRESH = "com.hollowns.hollowos.ROUTINE_WIDGET_REFRESH";
    private static final String ACTION_TOGGLE = "com.hollowns.hollowos.ROUTINE_WIDGET_TOGGLE";
    private static final String ACTION_SKIP = "com.hollowns.hollowos.ROUTINE_WIDGET_SKIP";
    /** Ids das notificações da sessão em notifications.js / session.js */
    private static final int SESSION_END_NOTIF_ID = 9001;
    private static final int ONGOING_NOTIF_ID = 9002;
    /** Sessão sem notícias do app há mais que isso é tratada como encerrada. */
    private static final long STALE_MS = 6L * 3600 * 1000;

    private static WeakReference<WebView> liveWebView = new WeakReference<>(null);

    /** MainActivity registra o WebView vivo. */
    public static void attachWebView(WebView webView) {
        liveWebView = new WeakReference<>(webView);
    }

    /** Só solta o próprio WebView: ao recriar a tela, a nova pode nascer antes de a antiga morrer. */
    public static void detachWebView(WebView webView) {
        if (liveWebView.get() == webView) liveWebView = new WeakReference<>(null);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        refreshAll(ctx);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        String action = intent.getAction();
        if (ACTION_REFRESH.equals(action)) {
            refreshAll(ctx);
        } else if (ACTION_TOGGLE.equals(action)) {
            handleButton(ctx, "toggle");
        } else if (ACTION_SKIP.equals(action)) {
            handleButton(ctx, "skip");
        }
    }

    @Override
    public void onDisabled(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(actionIntent(ctx, ACTION_REFRESH, 0));
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject loadState(Context ctx) {
        try {
            return new JSONObject(prefs(ctx).getString(KEY_STATE, "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** Estado oficial vindo do app: limpa qualquer mudança pendente feita pelo widget. */
    static void saveState(Context ctx, String json) {
        prefs(ctx).edit().putString(KEY_STATE, json).putBoolean(KEY_DIRTY, false).apply();
        refreshAll(ctx);
    }

    static String takePending(Context ctx) {
        SharedPreferences p = prefs(ctx);
        if (!p.getBoolean(KEY_DIRTY, false)) return "";
        p.edit().putBoolean(KEY_DIRTY, false).apply();
        return p.getString(KEY_STATE, "");
    }

    static int[] widgetIds(Context ctx) {
        return AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, RoutineTimerWidget.class));
    }

    static void refreshAll(Context ctx) {
        int[] ids = widgetIds(ctx);
        if (ids == null || ids.length == 0) return;
        AppWidgetManager.getInstance(ctx).updateAppWidget(ids, build(ctx));
    }

    private static PendingIntent actionIntent(Context ctx, String action, int requestCode) {
        Intent i = new Intent(ctx, RoutineTimerWidget.class).setAction(action);
        return PendingIntent.getBroadcast(ctx, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /* ---------------------------- BOTÕES ---------------------------- */

    private static void handleButton(Context ctx, String cmd) {
        JSONObject st = loadState(ctx);
        if (!st.optBoolean("enabled", true) || !st.optBoolean("active", false)) return;
        try {
            if (!applyCommand(st, cmd)) return;
        } catch (Exception e) {
            return;
        }
        prefs(ctx).edit().putString(KEY_STATE, st.toString()).putBoolean(KEY_DIRTY, true).apply();
        // O aviso "tempo encerrado" agendado pelo app ficou errado; o app reagenda se estiver vivo.
        cancelSessionEndAlarm(ctx);
        if (!st.optBoolean("running", false)) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(ONGOING_NOTIF_ID);
        }
        refreshAll(ctx);

        final WebView wv = liveWebView.get();
        if (wv != null) {
            new Handler(Looper.getMainLooper()).post(() -> {
                try {
                    wv.evaluateJavascript("window.hollowWidgetCommand && window.hollowWidgetCommand('" + cmd + "')", null);
                } catch (Exception ignored) {}
            });
        }
    }

    /** Aplica Pausar/Continuar ou Pular no estado do widget. false = nada a fazer. */
    private static boolean applyCommand(JSONObject st, String cmd) throws Exception {
        long now = System.currentTimeMillis();
        String timer = st.optString("timer", "none");
        boolean running = st.optBoolean("running", false);

        if ("toggle".equals(cmd)) {
            if ("countdown".equals(timer)) {
                if (running) {
                    long left = (long) Math.ceil(Math.max(0, st.optLong("endAt", 0) - now) / 1000.0);
                    st.put("sec", left).put("endAt", 0).put("running", false);
                } else {
                    long sec = st.optLong("sec", 0);
                    if (sec <= 0) return false;
                    st.put("endAt", now + sec * 1000).put("running", true);
                }
            } else if ("stopwatch".equals(timer)) {
                if (running) {
                    long sec = Math.max(0, now - st.optLong("startAt", now)) / 1000;
                    st.put("sec", sec).put("startAt", 0).put("running", false);
                } else {
                    st.put("startAt", now - st.optLong("sec", 0) * 1000).put("running", true);
                }
            } else {
                return false;
            }
        } else if ("skip".equals(cmd)) {
            JSONArray queue = st.optJSONArray("queue");
            st.put("pos", st.optInt("pos", 1) + 1);
            if (queue == null || queue.length() == 0) {
                st.put("active", false).put("done", true);
            } else {
                JSONObject n = queue.getJSONObject(0);
                JSONArray rest = new JSONArray();
                for (int i = 1; i < queue.length(); i++) rest.put(queue.get(i));
                long d = Math.max(0, n.optLong("d", 0));
                boolean sw = n.optBoolean("sw", false);
                String kind = n.optString("k", "");
                boolean breathing = "b".equals(kind);
                // Mesmas regras do app (loadSessionStep): respiração e guia começam sozinhos
                boolean run = breathing || "g".equals(kind) || (st.optBoolean("auto", true) && (d > 0 || sw));
                String nextTimer = breathing ? "none" : (sw ? "stopwatch" : (d > 0 ? "countdown" : "none"));
                st.put("queue", rest)
                    .put("step", n.optString("t", ""))
                    .put("next", rest.length() > 0 ? rest.getJSONObject(0).optString("t", "") : "")
                    .put("timer", nextTimer)
                    .put("running", run && (breathing || !"none".equals(nextTimer)))
                    .put("sec", "countdown".equals(nextTimer) ? d : 0)
                    .put("endAt", "countdown".equals(nextTimer) && run ? now + d * 1000 : 0)
                    .put("startAt", "stopwatch".equals(nextTimer) && run ? now : 0);
            }
        } else {
            return false;
        }
        st.put("savedAt", now);
        return true;
    }

    /** Cancela o alarme do aviso "tempo encerrado" agendado pelo plugin LocalNotifications. */
    private static void cancelSessionEndAlarm(Context ctx) {
        try {
            Intent i = new Intent().setClassName(ctx, "com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher");
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(ctx, SESSION_END_NOTIF_ID, i, flags);
            if (pi != null) {
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                if (am != null) am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {}
    }

    /* ---------------------------- DESENHO ---------------------------- */

    private static String fmt(long sec) {
        if (sec < 0) sec = 0;
        long h = sec / 3600, m = (sec % 3600) / 60, s = sec % 60;
        return h > 0
            ? String.format(Locale.US, "%d:%02d:%02d", h, m, s)
            : String.format(Locale.US, "%02d:%02d", m, s);
    }

    private static String isoDay(long ms) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(ms));
    }

    /** Primeiro instante de amanhã, no fuso do aparelho. */
    private static long nextMidnight() {
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_YEAR, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    private static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.hollow_routine_widget);

        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch != null) {
            launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            v.setOnClickPendingIntent(R.id.hw_root, PendingIntent.getActivity(
                ctx, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        v.setOnClickPendingIntent(R.id.hw_btn_toggle, actionIntent(ctx, ACTION_TOGGLE, 1));
        v.setOnClickPendingIntent(R.id.hw_btn_skip, actionIntent(ctx, ACTION_SKIP, 2));

        JSONObject st = loadState(ctx);
        long now = System.currentTimeMillis();
        boolean enabled = st.optBoolean("enabled", true);
        long staleAt = st.optLong("savedAt", 0) + STALE_MS;
        boolean fresh = now < staleAt;
        boolean active = st.optBoolean("active", false) && fresh;

        // Próxima vez que o texto muda sozinho (sem acordar o aparelho): meia-noite, sessão esquecida
        // ou, mais abaixo, o fim da etapa. O mesmo PendingIntent substitui o alarme anterior.
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        PendingIntent refresh = actionIntent(ctx, ACTION_REFRESH, 0);
        long nextChange = nextMidnight() + 1000;
        if (active || (fresh && st.optBoolean("done", false))) nextChange = Math.min(nextChange, staleAt + 1000);
        if (am != null) am.set(AlarmManager.RTC, nextChange, refresh);

        // Estado neutro (sem rotina, ou desligado nas configurações)
        v.setViewVisibility(R.id.hw_chrono, View.GONE);
        v.setChronometer(R.id.hw_chrono, SystemClock.elapsedRealtime(), null, false);
        v.setViewVisibility(R.id.hw_time, View.VISIBLE);
        v.setViewVisibility(R.id.hw_timer_row, View.GONE);
        v.setViewVisibility(R.id.hw_progress, View.GONE);
        v.setViewVisibility(R.id.hw_btn_toggle, View.GONE);
        v.setViewVisibility(R.id.hw_btn_skip, View.GONE);
        v.setTextViewText(R.id.hw_pos, "");
        v.setTextViewText(R.id.hw_title, "HollowOS");
        v.setTextViewText(R.id.hw_time, "--:--");

        if (!enabled) {
            v.setTextViewText(R.id.hw_step, "Widget desligado");
            v.setTextViewText(R.id.hw_next, "Ative em Configurações › Notificações");
            return v;
        }
        if (!active) {
            // Sem relógio vazio: mostra a próxima rotina do dia (textos vindos do app).
            // O texto de hoje vale até a meia-noite; depois, a primeira rotina do dia novo.
            String savedDay = st.optString("day", isoDay(st.optLong("savedAt", 0)));
            boolean sameDay = isoDay(now).equals(savedDay);
            boolean done = st.optBoolean("done", false) && fresh && sameDay;
            String idle = st.optString(sameDay ? "idleTitle" : "newDayTitle", "");
            v.setTextViewText(R.id.hw_title, idle.isEmpty() || done || "Tudo feito por hoje".equals(idle) ? "HollowOS" : "Próxima rotina");
            v.setTextViewText(R.id.hw_step, done ? "Rotina encerrada" : (idle.isEmpty() ? "Abrir minhas rotinas" : idle));
            String sub = done || idle.isEmpty() ? "" : st.optString(sameDay ? "idleSub" : "newDaySub", "");
            v.setTextViewText(R.id.hw_next, sub.isEmpty() ? "Toque para abrir" : sub + " · toque para abrir");
            return v;
        }

        int pos = st.optInt("pos", 1), total = Math.max(1, st.optInt("total", 1));
        v.setTextViewText(R.id.hw_title, st.optString("title", "HollowOS"));
        v.setTextViewText(R.id.hw_pos, pos + "/" + total);
        v.setTextViewText(R.id.hw_step, st.optString("step", ""));
        v.setViewVisibility(R.id.hw_timer_row, View.VISIBLE);
        v.setViewVisibility(R.id.hw_progress, View.VISIBLE);
        v.setProgressBar(R.id.hw_progress, total, pos, false);
        v.setViewVisibility(R.id.hw_btn_skip, View.VISIBLE);

        boolean running = st.optBoolean("running", false);
        String timer = st.optString("timer", "none");
        long endAt = st.optLong("endAt", 0), startAt = st.optLong("startAt", 0), sec = st.optLong("sec", 0);
        long elapsedNow = SystemClock.elapsedRealtime();
        String status;
        boolean canToggle = false;

        if ("countdown".equals(timer) && running && endAt > now) {
            if (Build.VERSION.SDK_INT >= 24) {
                showChrono(v, elapsedNow + (endAt - now), true);
            } else {
                setStatic(v, fmt((endAt - now) / 1000), true);
            }
            status = "Até " + new SimpleDateFormat("HH:mm", Locale.US).format(new Date(endAt));
            canToggle = true;
            // Ao zerar, redesenha mostrando "concluída" em vez de tempo negativo
            if (am != null) am.set(AlarmManager.RTC, endAt + 500, refresh);
        } else if ("countdown".equals(timer) && (running || sec <= 0)) {
            setStatic(v, "00:00", true);
            status = "Etapa concluída";
        } else if ("countdown".equals(timer)) {
            setStatic(v, fmt(sec), false);
            status = "Pausado";
            canToggle = true;
        } else if ("stopwatch".equals(timer) && running && startAt > 0) {
            showChrono(v, elapsedNow - Math.max(0, now - startAt), false);
            status = "Cronômetro";
            canToggle = true;
        } else if ("stopwatch".equals(timer)) {
            setStatic(v, fmt(sec), false);
            status = "Pausado";
            canToggle = true;
        } else {
            setStatic(v, "—", false);
            status = running ? "Em andamento" : "Sem cronômetro";
        }

        if (canToggle) {
            v.setViewVisibility(R.id.hw_btn_toggle, View.VISIBLE);
            v.setImageViewResource(R.id.hw_btn_toggle, running ? R.drawable.ic_hw_pause : R.drawable.ic_hw_play);
        }
        String next = st.optString("next", "");
        v.setTextViewText(R.id.hw_next, next.isEmpty() ? status + " · último passo" : status + " · A seguir: " + next);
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
        public String takePending() {
            try { return RoutineTimerWidget.takePending(ctx); } catch (Exception e) { return ""; }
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
