package com.carkovskismind.russostudy.beta;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Suena la alarma del recordatorio, o el aparato se reinició y hay que volver a programarla. */
public class RecordatorioReceiver extends BroadcastReceiver {

    static final String AVISAR = "com.carkovskismind.russostudy.beta.AVISAR";

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        if (!AVISAR.equals(intent.getAction())) {
            Recordatorio.programar(c); // reinicio o app actualizada
            return;
        }
        final PendingResult pr = goAsync();
        new Thread(() -> {
            try {
                if (Recordatorio.prefs(c).getBoolean("activo", false)) {
                    Boolean ya = Recordatorio.yaPractico(c);
                    if (ya == null || !ya) Recordatorio.mostrar(c);
                }
                Recordatorio.programar(c); // el de mañana
            } finally {
                pr.finish();
            }
        }).start();
    }
}
