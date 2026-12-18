package com.carkovskismind.russostudy.beta;

import android.Manifest;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Puente entre la beta (web) y el recordatorio nativo. Desde la página:
 * Capacitor.Plugins.Recordatorio.estado(), pedirPermiso(), activar({...}),
 * desactivar(), palabrasHoy({dia, palabras}).
 */
@CapacitorPlugin(
        name = "Recordatorio",
        permissions = @Permission(alias = "avisos", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class RecordatorioPlugin extends Plugin {

    private String permiso() {
        if (!NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) {
            if (Build.VERSION.SDK_INT >= 33) {
                PermissionState s = getPermissionState("avisos");
                if (s == PermissionState.PROMPT || s == PermissionState.PROMPT_WITH_RATIONALE) return "preguntar";
            }
            return "bloqueado";
        }
        return "si";
    }

    @PluginMethod
    public void estado(PluginCall call) {
        JSObject r = new JSObject();
        r.put("permiso", permiso());
        r.put("activo", Recordatorio.prefs(getContext()).getBoolean("activo", false));
        r.put("hora", Recordatorio.prefs(getContext()).getInt("hora", 19));
        r.put("minuto", Recordatorio.prefs(getContext()).getInt("minuto", 0));
        call.resolve(r);
    }

    @PluginMethod
    public void pedirPermiso(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || "si".equals(permiso())) {
            JSObject r = new JSObject();
            r.put("permiso", permiso());
            call.resolve(r);
            return;
        }
        requestPermissionForAlias("avisos", call, "trasPermiso");
    }

    @PermissionCallback
    private void trasPermiso(PluginCall call) {
        JSObject r = new JSObject();
        r.put("permiso", permiso());
        call.resolve(r);
    }

    @PluginMethod
    public void activar(PluginCall call) {
        Integer hora = call.getInt("hora"), minuto = call.getInt("minuto");
        String clave = call.getString("clave"), url = call.getString("url"), llave = call.getString("llave");
        if (hora == null || minuto == null || clave == null || url == null || llave == null) {
            call.reject("Faltan datos del recordatorio");
            return;
        }
        Recordatorio.prefs(getContext()).edit()
                .putBoolean("activo", true)
                .putInt("hora", hora)
                .putInt("minuto", minuto)
                .putString("clave", clave)
                .putString("url", url)
                .putString("llave", llave)
                .apply();
        Recordatorio.crearCanal(getContext());
        Recordatorio.programar(getContext());
        call.resolve();
    }

    @PluginMethod
    public void desactivar(PluginCall call) {
        Recordatorio.prefs(getContext()).edit().putBoolean("activo", false).apply();
        Recordatorio.cancelar(getContext());
        call.resolve();
    }

    /** La app avisa cuántas palabras tiene para hoy, para el texto del aviso. */
    @PluginMethod
    public void palabrasHoy(PluginCall call) {
        Recordatorio.prefs(getContext()).edit()
                .putString("palabrasDia", call.getString("dia", ""))
                .putInt("palabras", call.getInt("palabras", 0))
                .apply();
        call.resolve();
    }
}
