package com.hollowns.hollowos;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Plugin nativo Capacitor 8 para trocar o ícone do HollowOS no launcher Android
 * alternando <activity-alias> via PackageManager.setComponentEnabledSetting().
 */
@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {
    private static final Map<String, String> ICON_ALIASES = new LinkedHashMap<>();

    static {
        ICON_ALIASES.put("default", ".LauncherDefault");
        ICON_ALIASES.put("light", ".LauncherLight");
        ICON_ALIASES.put("mono", ".LauncherMono");
        ICON_ALIASES.put("violet", ".LauncherViolet");
        ICON_ALIASES.put("ember", ".LauncherEmber");
        ICON_ALIASES.put("gold", ".LauncherGold");
        ICON_ALIASES.put("emerald", ".LauncherEmerald");
        ICON_ALIASES.put("sky", ".LauncherSky");
    }

    @PluginMethod
    public void getIcon(PluginCall call) {
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        String pkg = ctx.getPackageName();
        String activeId = "default";

        for (Map.Entry<String, String> entry : ICON_ALIASES.entrySet()) {
            ComponentName cn = new ComponentName(pkg, pkg + entry.getValue());
            int state = pm.getComponentEnabledSetting(cn);
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                activeId = entry.getKey();
                break;
            }
        }

        JSObject out = new JSObject();
        out.put("id", activeId);
        out.put("supported", true);
        call.resolve(out);
    }

    @PluginMethod
    public void setIcon(PluginCall call) {
        String targetId = call.getString("id", "default");
        if (targetId == null || !ICON_ALIASES.containsKey(targetId)) {
            targetId = "default";
        }

        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        String pkg = ctx.getPackageName();

        try {
            // Primeiro ativa o alias escolhido para nunca ficar sem ícone de launcher.
            String targetAlias = ICON_ALIASES.get(targetId);
            ComponentName targetCn = new ComponentName(pkg, pkg + targetAlias);
            pm.setComponentEnabledSetting(
                targetCn,
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            );

            // Depois desativa todos os demais aliases.
            for (Map.Entry<String, String> entry : ICON_ALIASES.entrySet()) {
                if (entry.getKey().equals(targetId)) continue;
                ComponentName otherCn = new ComponentName(pkg, pkg + entry.getValue());
                pm.setComponentEnabledSetting(
                    otherCn,
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP
                );
            }

            JSObject out = new JSObject();
            out.put("id", targetId);
            out.put("changed", true);
            call.resolve(out);
        } catch (Exception err) {
            call.reject("Não foi possível trocar o ícone do app: " + err.getMessage(), err);
        }
    }
}
