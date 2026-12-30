package com.hollowns.hollowos;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.InstallSourceInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Plugin Capacitor 8 para download e instalação direta de atualizações APK via GitHub Releases.
 * Compatível com Android API 24-35 e Java 21.
 *
 * Copiado para android/app/src/main/java/com/hollowns/hollowos/ por scripts/patch-android-manifest.mjs.
 */
@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    private static final String EXPECTED_URL_PREFIX =
        "https://github.com/lunar-hns/HollowOS/releases/download/";
    private static final Set<String> ALLOWED_REDIRECT_HOSTS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com"
    )));
    private static final String PLAY_STORE_PACKAGE = "com.android.vending";
    private static final String UPDATES_DIR = "updates";
    private static final String PART_FILE_NAME = "HollowOS-update.apk.part";
    private static final String APK_FILE_NAME = "HollowOS-update.apk";
    private static final int MAX_REDIRECTS = 5;
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 30_000;
    private static final int IO_BUFFER_SIZE = 16 * 1024;
    private static final long PROGRESS_THROTTLE_MS = 150L;
    private static final int PROGRESS_MIN_PERCENT_STEP = 2;

    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile HttpURLConnection activeConnection;

    @Override
    public void load() {
        cleanUpdatesDir(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        cancelRequested.set(true);
        disconnectQuietly(activeConnection);
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void canSelfUpdate(PluginCall call) {
        Context ctx = getContext();
        boolean hasPermission = hasManifestInstallPermission(ctx);
        boolean isPlayStore = PLAY_STORE_PACKAGE.equals(getInstallerPackage(ctx));
        boolean canInstall = canRequestInstalls(ctx);
        boolean supported = hasPermission && !isPlayStore;

        JSObject ret = new JSObject();
        ret.put("supported", supported);
        ret.put("isPlayStore", isPlayStore);
        ret.put("canInstall", canInstall);
        call.resolve(ret);
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", canRequestInstalls(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            startActivityForResult(call, intent, "onInstallSettingsResult");
        } catch (Exception e) {
            call.reject("Unable to open install permission settings: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void onInstallSettingsResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        JSObject ret = new JSObject();
        ret.put("granted", canRequestInstalls(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (rawUrl == null || !rawUrl.startsWith(EXPECTED_URL_PREFIX) || rawUrl.length() <= EXPECTED_URL_PREFIX.length()) {
            call.reject("Invalid update URL.", "INVALID_URL");
            return;
        }
        if (containsControlOrWhitespace(rawUrl)) {
            call.reject("Invalid update URL.", "INVALID_URL");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("A download is already in progress.", "ALREADY_DOWNLOADING");
            return;
        }

        cancelRequested.set(false);
        final Context ctx = getContext().getApplicationContext();

        executor.execute(() -> {
            File updatesDir = new File(ctx.getCacheDir(), UPDATES_DIR);
            File partFile = new File(updatesDir, PART_FILE_NAME);
            File apkFile = new File(updatesDir, APK_FILE_NAME);
            HttpURLConnection conn = null;

            try {
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IOException("Could not create updates cache directory.");
                }
                if (partFile.exists() && !partFile.delete()) {
                    throw new IOException("Could not remove previous partial download.");
                }

                conn = openValidatedConnection(rawUrl);
                activeConnection = conn;

                long total = conn.getContentLengthLong();
                long received = 0L;
                int lastPercent = -1;
                long lastNotifyMs = 0L;

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream(), IO_BUFFER_SIZE);
                    FileOutputStream out = new FileOutputStream(partFile, false)
                ) {
                    byte[] buf = new byte[IO_BUFFER_SIZE];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        if (cancelRequested.get()) {
                            deleteQuietly(partFile);
                            JSObject cancelled = new JSObject();
                            cancelled.put("status", "cancelled");
                            call.resolve(cancelled);
                            return;
                        }
                        out.write(buf, 0, read);
                        received += read;

                        long now = SystemClock.elapsedRealtime();
                        int percent = total > 0 ? (int) Math.min(100L, (received * 100L) / total) : -1;
                        boolean percentStep = total > 0 && (lastPercent < 0 || percent - lastPercent >= PROGRESS_MIN_PERCENT_STEP || received == total);
                        boolean timeStep = now - lastNotifyMs >= PROGRESS_THROTTLE_MS;

                        if (percentStep || timeStep) {
                            lastPercent = percent;
                            lastNotifyMs = now;
                            emitProgress(received, total, percent);
                        }
                    }
                    out.flush();
                }

                if (cancelRequested.get()) {
                    deleteQuietly(partFile);
                    JSObject cancelled = new JSObject();
                    cancelled.put("status", "cancelled");
                    call.resolve(cancelled);
                    return;
                }

                if (total > 0 && received != total) {
                    deleteQuietly(partFile);
                    call.reject("Incomplete APK download (" + received + "/" + total + ").", "INCOMPLETE_DOWNLOAD");
                    return;
                }

                if (!hasZipMagic(partFile)) {
                    deleteQuietly(partFile);
                    call.reject("Downloaded file is not a valid APK archive.", "INVALID_APK");
                    return;
                }

                if (apkFile.exists() && !apkFile.delete()) {
                    deleteQuietly(partFile);
                    call.reject("Could not replace previous cached APK.", "FILE_ERROR");
                    return;
                }
                if (!partFile.renameTo(apkFile)) {
                    deleteQuietly(partFile);
                    call.reject("Could not finalize downloaded APK.", "FILE_ERROR");
                    return;
                }

                emitProgress(received, total > 0 ? total : received, 100);

                if (!canRequestInstalls(ctx)) {
                    JSObject ret = new JSObject();
                    ret.put("status", "permission_required");
                    call.resolve(ret);
                    return;
                }

                launchApkInstaller(ctx, apkFile);
                JSObject ret = new JSObject();
                ret.put("status", "installing");
                call.resolve(ret);
            } catch (Exception e) {
                deleteQuietly(partFile);
                if (cancelRequested.get()) {
                    JSObject cancelled = new JSObject();
                    cancelled.put("status", "cancelled");
                    call.resolve(cancelled);
                } else {
                    call.reject("Update download failed: " + e.getMessage(), "DOWNLOAD_FAILED", e);
                }
            } finally {
                activeConnection = null;
                disconnectQuietly(conn);
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void installCachedApk(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        File apkFile = new File(new File(ctx.getCacheDir(), UPDATES_DIR), APK_FILE_NAME);
        if (!apkFile.isFile() || !hasZipMagic(apkFile)) {
            call.reject("No valid cached APK available.", "APK_NOT_FOUND");
            return;
        }
        if (!canRequestInstalls(ctx)) {
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }
        try {
            launchApkInstaller(ctx, apkFile);
            JSObject ret = new JSObject();
            ret.put("status", "installing");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to launch APK installer: " + e.getMessage(), "INSTALL_FAILED", e);
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested.set(true);
        HttpURLConnection conn = activeConnection;
        if (conn != null) {
            new Thread(() -> disconnectQuietly(conn)).start();
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    private HttpURLConnection openValidatedConnection(String initialUrl) throws IOException {
        URI currentUri = URI.create(initialUrl);
        for (int redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
            URL currentUrl = currentUri.toURL();
            validateHttpsHost(currentUrl);
            if (cancelRequested.get()) {
                throw new IOException("Download cancelled.");
            }

            HttpURLConnection conn = (HttpURLConnection) currentUrl.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "HollowOS-Updater");
            conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*");

            int code = conn.getResponseCode();
            if (isRedirect(code)) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IOException("Redirect without Location header.");
                }
                if (redirectCount == MAX_REDIRECTS) {
                    throw new IOException("Too many redirects.");
                }
                currentUri = currentUri.resolve(location);
                continue;
            }

            if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IOException("Unexpected HTTP status: " + code);
            }
            return conn;
        }
        throw new IOException("Too many redirects.");
    }

    private static boolean isRedirect(int statusCode) {
        return statusCode == HttpURLConnection.HTTP_MOVED_PERM
            || statusCode == HttpURLConnection.HTTP_MOVED_TEMP
            || statusCode == HttpURLConnection.HTTP_SEE_OTHER
            || statusCode == 307
            || statusCode == 308;
    }

    private static void validateHttpsHost(URL url) throws IOException {
        String protocol = url.getProtocol();
        String host = url.getHost();
        if (!"https".equalsIgnoreCase(protocol)) {
            throw new IOException("Blocked non-HTTPS URL.");
        }
        if (host == null || !ALLOWED_REDIRECT_HOSTS.contains(host.toLowerCase(Locale.ROOT))) {
            throw new IOException("Blocked disallowed host: " + host);
        }
    }

    private static boolean containsControlOrWhitespace(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (Character.isWhitespace(c) || Character.isISOControl(c)) {
                return true;
            }
        }
        return false;
    }

    private static boolean hasZipMagic(File file) {
        if (!file.isFile() || file.length() < 4) {
            return false;
        }
        byte[] header = new byte[4];
        try (InputStream in = new FileInputStream(file)) {
            int read = in.read(header);
            return read == 4
                && header[0] == 0x50
                && header[1] == 0x4B
                && header[2] == 0x03
                && header[3] == 0x04;
        } catch (IOException e) {
            return false;
        }
    }

    private void emitProgress(long received, long total, int percent) {
        JSObject data = new JSObject();
        data.put("received", received);
        data.put("total", total);
        data.put("percent", percent);
        notifyListeners("downloadProgress", data);
    }

    private static void launchApkInstaller(Context ctx, File apkFile) {
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(intent);
    }

    private static boolean canRequestInstalls(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        try {
            return ctx.getPackageManager().canRequestPackageInstalls();
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static boolean hasManifestInstallPermission(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            String pkg = ctx.getPackageName();
            PackageInfo info = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS))
                : pm.getPackageInfo(pkg, PackageManager.GET_PERMISSIONS);
            if (info == null || info.requestedPermissions == null) {
                return false;
            }
            for (String perm : info.requestedPermissions) {
                if (Manifest.permission.REQUEST_INSTALL_PACKAGES.equals(perm)) {
                    return true;
                }
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static String getInstallerPackage(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            String pkg = ctx.getPackageName();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                InstallSourceInfo info = pm.getInstallSourceInfo(pkg);
                return info != null ? info.getInstallingPackageName() : null;
            }
            return pm.getInstallerPackageName(pkg);
        } catch (Exception e) {
            return null;
        }
    }

    private static void cleanUpdatesDir(Context ctx) {
        if (ctx == null) {
            return;
        }
        try {
            File dir = new File(ctx.getCacheDir(), UPDATES_DIR);
            if (!dir.isDirectory()) {
                return;
            }
            File[] files = dir.listFiles();
            if (files == null) {
                return;
            }
            for (File f : files) {
                deleteQuietly(f);
            }
        } catch (Exception ignored) {
            // Ignora falha de limpeza do cache antigo.
        }
    }

    private static void deleteQuietly(File file) {
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private static void disconnectQuietly(HttpURLConnection conn) {
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
                // Ignora erro ao desconectar.
            }
        }
    }
}
