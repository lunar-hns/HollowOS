#!/usr/bin/env node
/**
 * Injeta de forma idempotente:
 * 1) Permissões Android (incluindo Android 13/14/15+) no AndroidManifest.xml
 * 2) Pedido nativo de permissões no primeiro boot + bridge HollowAndroidPerms na MainActivity.java
 * 3) Retorno da autorização do Google (escopo do Drive) para o plugin SocialLogin
 * 4) Widget de tela inicial do cronômetro da rotina (android-src/RoutineTimerWidget.java + <receiver>)
 * 5) Plugin ApkUpdaterPlugin (atualização direta via GitHub Releases) + file_paths.xml
 *
 * Flags:
 * - --strip-install-packages: remove REQUEST_INSTALL_PACKAGES do AndroidManifest.xml (build AAB do Google Play)
 *
 * Permissões declaradas:
 * - POST_NOTIFICATIONS (Android 13+ / API 33+): avisos de rotina e fim de cronômetro
 * - ACCESS_COARSE_LOCATION: cidade e clima (localização aproximada basta)
 * - CAMERA: digitalização de fotos nos Cadernos e captura de imagem
 * Sem permissão de galeria: imagens entram pelo seletor do sistema, que dá acesso só ao arquivo
 * escolhido (exigência da política de fotos e vídeos do Google Play).
 * - WAKE_LOCK / VIBRATE / SCHEDULE_EXACT_ALARM: timers confiáveis e feedback tátil
 */
import fs from 'node:fs';
import path from 'node:path';

const stripInstallPackages = process.argv.includes('--strip-install-packages');
const manifestPath = path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml');

if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  let changed = false;

  const REQUIRED_PERMISSIONS = [
    {
      name: 'android.permission.POST_NOTIFICATIONS',
      tag: '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'
    },
    {
      name: 'android.permission.ACCESS_COARSE_LOCATION',
      tag: '    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />'
    },
    {
      name: 'android.permission.CAMERA',
      tag: '    <uses-permission android:name="android.permission.CAMERA" />'
    },
    {
      // Reagenda os lembretes de rotina/medicação depois que o celular reinicia
      name: 'android.permission.RECEIVE_BOOT_COMPLETED',
      tag: '    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />'
    },
    {
      name: 'android.permission.WAKE_LOCK',
      tag: '    <uses-permission android:name="android.permission.WAKE_LOCK" />'
    },
    {
      name: 'android.permission.VIBRATE',
      tag: '    <uses-permission android:name="android.permission.VIBRATE" />'
    },
    {
      name: 'android.permission.SCHEDULE_EXACT_ALARM',
      tag: '    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />'
    }
  ];

  if (!stripInstallPackages) {
    REQUIRED_PERMISSIONS.push({
      name: 'android.permission.REQUEST_INSTALL_PACKAGES',
      tag: '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />'
    });
  } else if (xml.includes('REQUEST_INSTALL_PACKAGES')) {
    const stripped = xml.replace(
      /[ \t]*<uses-permission\b[^>]*android\.permission\.REQUEST_INSTALL_PACKAGES[^>]*\/>\s*\r?\n?/g,
      ''
    );
    if (stripped !== xml) {
      xml = stripped;
      changed = true;
      console.log('[patch-android-manifest] REQUEST_INSTALL_PACKAGES removida do AndroidManifest.xml (--strip-install-packages).');
    }
  }

  const missingTags = REQUIRED_PERMISSIONS
    .filter(p => !xml.includes(p.name))
    .map(p => p.tag);

  if (missingTags.length === 0) {
    if (!changed) {
      console.log('[patch-android-manifest] Todas as permissões já estão declaradas.');
    }
  } else {
    const insertion = `\n    <!-- Permissões HollowOS (Android 13/14/15+ e compatibilidade) -->\n${missingTags.join('\n')}\n`;
    if (xml.includes('<application')) {
      xml = xml.replace('<application', `${insertion}\n    <application`);
    } else if (xml.includes('</manifest>')) {
      xml = xml.replace('</manifest>', `${insertion}</manifest>`);
    }
    changed = true;
    console.log(`[patch-android-manifest] Injetadas ${missingTags.length} permissões em ${manifestPath}`);
  }

  if (changed) {
    fs.writeFileSync(manifestPath, xml, 'utf8');
  }
} else {
  console.log('[patch-android-manifest] Manifesto não encontrado em:', manifestPath);
}

/* ==================== PATCH MAINACTIVITY.JAVA (PEDIDO NATIVO NO 1º BOOT + BRIDGE JS) ==================== */
const mainActivityPath = path.resolve(
  process.cwd(),
  'android/app/src/main/java/com/hollowns/hollowos/MainActivity.java'
);

if (fs.existsSync(mainActivityPath)) {
  const mainActivitySource = `package com.hollowns.hollowos;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {
    private static final int HOLLOW_PERM_REQ_CODE = 9101;

    /** "Salvar em..." do sistema. Registrado na criação, para a resposta chegar mesmo se o Android recriar a tela. */
    private final ActivityResultLauncher<String> saveAs =
        registerForActivityResult(new ActivityResultContracts.CreateDocument("application/json"), this::writeExportTo);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                webView.addJavascriptInterface(new HollowPermsBridge(), "HollowAndroidPerms");
                webView.addJavascriptInterface(new HollowFilesBridge(), "HollowFiles");
                webView.addJavascriptInterface(new RoutineTimerWidget.JsBridge(this), "HollowWidget");
                RoutineTimerWidget.attachWebView(webView);
            }
        } catch (Exception ignored) {}

        // Voltar: o app fecha janelas e volta telas (window.hollowBack). Só sai quando ele responde false.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() == null ? null : getBridge().getWebView();
                if (webView == null) {
                    moveTaskToBack(true);
                    return;
                }
                webView.evaluateJavascript("window.hollowBack ? window.hollowBack() : false", handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        });

        // Sem pedidos na abertura: cada permissão é pedida pelo app na hora em que é usada.
    }

    private List<String> getPermissionsForGroup(String group) {
        List<String> perms = new ArrayList<>();
        String g = group == null ? "all" : group.toLowerCase();

        if ("all".equals(g) || "notifications".equals(g)) {
            if (Build.VERSION.SDK_INT >= 33) {
                perms.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
        if ("all".equals(g) || "location".equals(g)) {
            perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if ("all".equals(g) || "photos".equals(g) || "camera".equals(g)) {
            perms.add(Manifest.permission.CAMERA);
        }
        return perms;
    }

    private boolean isGroupGranted(String group) {
        String g = group == null ? "all" : group.toLowerCase();
        if ("notifications".equals(g) && Build.VERSION.SDK_INT < 33) {
            return true;
        }
        List<String> perms = getPermissionsForGroup(g);
        if (perms.isEmpty()) return true;
        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED) {
                return true;
            }
        }
        return false;
    }

    private void requestGroupPermissions(String group) {
        List<String> perms = getPermissionsForGroup(group);
        List<String> missing = new ArrayList<>();
        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                missing.add(p);
            }
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                missing.toArray(new String[0]),
                HOLLOW_PERM_REQ_CODE
            );
        } else {
            notifyWebPermissionsUpdated();
        }
    }

    private void dispatchToWeb(String event, String detail) {
        runOnUiThread(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('" + event + "', { detail: '" + detail + "' }));",
                        null
                    );
                }
            } catch (Exception ignored) {}
        });
    }

    private void notifyWebPermissionsUpdated() {
        dispatchToWeb("hollow-android-perms-updated", "");
    }

    private File exportFile() {
        return new File(getCacheDir(), "hollow_export.json");
    }

    /** Copia o arquivo preparado para onde a pessoa escolheu (fora da thread da tela). uri nulo = desistiu. */
    private void writeExportTo(Uri uri) {
        if (uri == null) {
            exportFile().delete();
            dispatchToWeb("hollow-file-saved", "cancel");
            return;
        }
        new Thread(() -> {
            String result = "ok";
            try (InputStream in = new FileInputStream(exportFile());
                 OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new java.io.IOException("sem destino");
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                out.flush();
            } catch (Exception e) {
                result = "error";
            }
            exportFile().delete();
            dispatchToWeb("hollow-file-saved", result);
        }).start();
    }

    @Override
    public void onDestroy() {
        if (getBridge() != null) RoutineTimerWidget.detachWebView(getBridge().getWebView());
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == HOLLOW_PERM_REQ_CODE) {
            notifyWebPermissionsUpdated();
        }
    }

    /** O Google pede ao usuário para liberar o Drive numa tela própria; a resposta volta aqui. */
    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN || requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) return;
        try {
            PluginHandle handle = getBridge().getPlugin("SocialLogin");
            if (handle == null) return;
            Plugin plugin = handle.getInstance();
            if (plugin instanceof SocialLoginPlugin) {
                ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}

    /**
     * O WebView ignora downloads de blob: o app manda o arquivo em pedaços (base64), que ficam no cache,
     * e save() abre o "Salvar em...". O resultado volta no evento hollow-file-saved: ok, cancel ou error.
     */
    private class HollowFilesBridge {
        @JavascriptInterface
        public boolean begin() {
            try (FileOutputStream out = new FileOutputStream(exportFile(), false)) {
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean append(String base64) {
            try (FileOutputStream out = new FileOutputStream(exportFile(), true)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean save(String filename) {
            runOnUiThread(() -> {
                try {
                    saveAs.launch(filename);
                } catch (Exception e) {
                    dispatchToWeb("hollow-file-saved", "error");
                }
            });
            return true;
        }
    }

    private class HollowPermsBridge {
        @JavascriptInterface
        public String checkGroup(String group) {
            return isGroupGranted(group) ? "granted" : "default";
        }

        @JavascriptInterface
        public void requestGroup(String group) {
            runOnUiThread(() -> requestGroupPermissions(group));
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.fromParts("package", getPackageName(), null));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {}
            });
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
  console.log('[patch-android-manifest] MainActivity.java atualizada com permissões nativas Android.');
} else {
  console.log('[patch-android-manifest] MainActivity.java não encontrada em:', mainActivityPath);
}

/* ==================== WIDGET DO CRONÔMETRO DA ROTINA ==================== */
// Layout, ícones e textos do widget vêm de android-res/ (copiado para res/ no CI).
const widgetSrc = path.resolve(process.cwd(), 'android-src/RoutineTimerWidget.java');
const widgetDest = path.resolve(process.cwd(), 'android/app/src/main/java/com/hollowns/hollowos/RoutineTimerWidget.java');
if (fs.existsSync(path.dirname(widgetDest)) && fs.existsSync(widgetSrc)) {
  fs.copyFileSync(widgetSrc, widgetDest);
  console.log('[patch-android-manifest] RoutineTimerWidget.java copiado.');
}

/* ==================== PLUGIN AUTO-UPDATER APK ==================== */
const updaterSrc = path.resolve(process.cwd(), 'android-src/ApkUpdaterPlugin.java');
const updaterDest = path.resolve(process.cwd(), 'android/app/src/main/java/com/hollowns/hollowos/ApkUpdaterPlugin.java');
if (fs.existsSync(path.dirname(updaterDest)) && fs.existsSync(updaterSrc)) {
  fs.copyFileSync(updaterSrc, updaterDest);
  console.log('[patch-android-manifest] ApkUpdaterPlugin.java copiado.');
}

/* ==================== FILEPROVIDER (CACHE DE ATUALIZAÇÕES APK) ==================== */
const androidResDir = path.resolve(process.cwd(), 'android/app/src/main/res');
const filePathsPath = path.join(androidResDir, 'xml/file_paths.xml');
const apkUpdatesEntry = '    <cache-path name="apk_updates" path="updates/" />';

if (fs.existsSync(androidResDir)) {
  fs.mkdirSync(path.dirname(filePathsPath), { recursive: true });
  if (!fs.existsSync(filePathsPath)) {
    const freshFilePaths = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
${apkUpdatesEntry}
</paths>
`;
    fs.writeFileSync(filePathsPath, freshFilePaths, 'utf8');
    console.log('[patch-android-manifest] file_paths.xml criado com cache-path apk_updates.');
  } else {
    let fpXml = fs.readFileSync(filePathsPath, 'utf8');
    if (!fpXml.includes('name="apk_updates"')) {
      if (fpXml.includes('</paths>')) {
        fpXml = fpXml.replace('</paths>', `${apkUpdatesEntry}\n</paths>`);
      } else if (/<paths\b[^>]*\/>/.test(fpXml)) {
        fpXml = fpXml.replace(/<paths([^>]*)\/>/, `<paths$1>\n${apkUpdatesEntry}\n</paths>`);
      }
      fs.writeFileSync(filePathsPath, fpXml, 'utf8');
      console.log('[patch-android-manifest] cache-path apk_updates adicionado em file_paths.xml.');
    } else {
      console.log('[patch-android-manifest] file_paths.xml já possui cache-path apk_updates.');
    }
  }
}
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (!xml.includes('.RoutineTimerWidget')) {
    const receiver = `
        <receiver
            android:name=".RoutineTimerWidget"
            android:exported="false"
            android:label="@string/hollow_widget_label">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/hollow_routine_widget_info" />
        </receiver>
`;
    xml = xml.replace('</application>', `${receiver}    </application>`);
    fs.writeFileSync(manifestPath, xml, 'utf8');
    console.log('[patch-android-manifest] Receiver do widget registrado no manifesto.');
  }
}
