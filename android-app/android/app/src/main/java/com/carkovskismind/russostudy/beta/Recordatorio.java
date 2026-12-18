package com.carkovskismind.russostudy.beta;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;
import java.util.Scanner;

/**
 * 4.2.4 · Recordatorio diario. Lo programa el propio aparato (AlarmManager), sin
 * servicios de Google. A la hora elegida pregunta a Supabase si la cuenta ya practicó
 * ese día (en cualquier aparato); si ya practicó no avisa. Sin internet, avisa igual.
 */
final class Recordatorio {

    static final String PREFS = "recordatorio";
    static final String CANAL = "recordatorio-diario";
    private static final int ID_AVISO = 4240;

    private Recordatorio() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String hoy() {
        Calendar d = Calendar.getInstance();
        return String.format(Locale.US, "%04d-%02d-%02d",
                d.get(Calendar.YEAR), d.get(Calendar.MONTH) + 1, d.get(Calendar.DAY_OF_MONTH));
    }

    private static PendingIntent alarma(Context c) {
        Intent i = new Intent(c, RecordatorioReceiver.class).setAction(RecordatorioReceiver.AVISAR);
        return PendingIntent.getBroadcast(c, ID_AVISO, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Programa el siguiente aviso (hoy si la hora aún no pasa, si no mañana). */
    static void programar(Context c) {
        SharedPreferences p = prefs(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(alarma(c));
        if (!p.getBoolean("activo", false)) return;
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, p.getInt("hora", 19));
        t.set(Calendar.MINUTE, p.getInt("minuto", 0));
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        if (t.getTimeInMillis() <= System.currentTimeMillis() + 1000) t.add(Calendar.DAY_OF_MONTH, 1);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), alarma(c));
    }

    static void cancelar(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(alarma(c));
    }

    /** Pregunta a Supabase si ya practicó hoy. null = no se pudo saber (sin internet, etc.). */
    static Boolean yaPractico(Context c) {
        SharedPreferences p = prefs(c);
        String url = p.getString("url", null), llave = p.getString("llave", null), clave = p.getString("clave", null);
        if (url == null || llave == null || clave == null) return null;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(url + "/rest/v1/rpc/practico_hoy_beta").openConnection();
            con.setConnectTimeout(10000);
            con.setReadTimeout(10000);
            con.setRequestMethod("POST");
            con.setDoOutput(true);
            con.setRequestProperty("apikey", llave);
            con.setRequestProperty("Content-Type", "application/json");
            JSONObject body = new JSONObject().put("p_clave", clave).put("p_dia", hoy());
            try (OutputStream os = con.getOutputStream()) {
                os.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (con.getResponseCode() != 200) return null;
            try (Scanner s = new Scanner(con.getInputStream(), "UTF-8").useDelimiter("\\A")) {
                String r = s.hasNext() ? s.next().trim() : "";
                if (r.equals("true")) return true;
                if (r.equals("false")) return false;
                return null;
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }

    static void crearCanal(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CANAL) != null) return;
        NotificationChannel ch = new NotificationChannel(CANAL, "Recordatorio diario", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Un aviso al día si todavía no practicaste.");
        nm.createNotificationChannel(ch);
    }

    static void mostrar(Context c) {
        crearCanal(c);
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        SharedPreferences p = prefs(c);
        int n = hoy().equals(p.getString("palabrasDia", "")) ? p.getInt("palabras", 0) : 0;
        String texto = n > 0
                ? "Tu práctica de hoy te espera: " + n + (n == 1 ? " palabra" : " palabras") + " \uD83D\uDE42"
                : "Tu práctica de hoy te espera \uD83D\uDE42";
        Intent abrir = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 0, abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CANAL)
                .setSmallIcon(R.drawable.ic_stat_ruso)
                .setColor(0xFF4AF2D5)
                .setContentTitle("Ruso de bolsillo")
                .setContentText(texto)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        try {
            NotificationManagerCompat.from(c).notify(ID_AVISO, b.build());
        } catch (SecurityException e) {
            // Sin permiso de notificaciones: no se muestra nada.
        }
    }
}
