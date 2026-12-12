package com.aad.mobile;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Teyitli 2'li bildirimi. Veri dalindaki kucuk f/t2.json dosyasina (~1 KB) 09:00-02:00 arasi 15 dakikada bir bakar; ilk maci
 * baslamamis yeni bir kupon varsa bildirim gosterir. Gorulen kupon kimlikleri "t2_seen" anahtarinda tutulur (arayuz de yazar),
 * boylece ayni kupon iki kez bildirilmez. Varsayilan acik; Ayarlar'dan kapatilabilir.
 */
public class T2Watch extends BroadcastReceiver {
    static final String KEY_ON = "t2_on", KEY_SEEN = "t2_seen", CH = "teyit2";
    static final long STEP = 10 * 60000L;
    private static final String[] BASES = {
        "https://raw.githubusercontent.com/blackwolf0133/advanced-analytics-app/veri/",
        "https://cdn.jsdelivr.net/gh/blackwolf0133/advanced-analytics-app@veri/"};

    static boolean enabled(Context c) { return !"false".equals(Store.read(c, KEY_ON).trim()); }

    /**
     * Bir sonraki kontrol: 10 dakika sonra, gunun her saati (12 Aralik'a kadar 02:00-09:00 arasi kontrol yoktu; sabah 07:00'de
     * kurulan, Avustralya / Japonya maclarindan olusan kupon bu yuzden zamaninda bildirilemedi).
     */
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(c, 92, new Intent(c, T2Watch.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        if (!enabled(c)) return;
        long next = System.currentTimeMillis() + STEP;
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        final Context app = c.getApplicationContext();
        schedule(app);   // zincir once kurulur: kontrol takilsa bile bir sonraki alarm kaybolmaz
        // once kisa on plan hizmeti (pil tasarrufunda da internet var); baslatilamazsa eski yol (yalnizca telefon uyaniksa calisir)
        try { app.startForegroundService(new Intent(app, T2Service.class)); return; } catch (Exception ignored) { }
        final PendingResult pr = goAsync();
        new Thread(() -> { try { check(app); } catch (Exception ignored) { } finally { pr.finish(); } }, "aad-t2").start();
    }

    private static String get(String path) {
        for (String b : BASES) {
            HttpURLConnection con = null;
            try {
                con = (HttpURLConnection) new URL(b + path + "?t=" + System.currentTimeMillis() / 60000).openConnection();
                con.setConnectTimeout(12000); con.setReadTimeout(15000);
                if (con.getResponseCode() != 200) continue;
                try (InputStream in = con.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    return new String(out.toByteArray(), StandardCharsets.UTF_8);
                }
            } catch (Exception ignored) {
            } finally { if (con != null) con.disconnect(); }
        }
        return null;
    }

    static String hm(String iso) {
        try { SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.US); f.setTimeZone(TimeZone.getTimeZone("Europe/Istanbul")); return f.format(new java.util.Date(java.time.Instant.parse(iso).toEpochMilli())); }
        catch (Exception e) { return ""; }
    }

    /** f/t2.json'u okur, gorulmemis ve ilk maci baslamamis kuponlari bildirir. */
    static void check(Context c) throws Exception {
        String t = get("f/t2.json"); if (t == null) return;
        JSONArray list = new JSONObject(t).optJSONArray("list"); if (list == null) return;
        String seen = Store.read(c, KEY_SEEN); if (seen == null) seen = "";
        long now = System.currentTimeMillis();
        StringBuilder body = new StringBuilder(); int n = 0; StringBuilder add = new StringBuilder(); java.util.LinkedHashSet<String> turler = new java.util.LinkedHashSet<>();
        for (int i = 0; i < list.length(); i++) {
            JSONObject k = list.getJSONObject(i); String id = k.optString("id");
            if (id.isEmpty() || seen.contains("|" + id + "|")) continue;
            long t0; try { t0 = java.time.Instant.parse(k.optString("t")).toEpochMilli(); } catch (Exception e) { t0 = 0; }
            add.append('|').append(id).append('|');
            if (t0 <= now + 3 * 60000L) continue;   // maca 3 dakikadan az kaldiysa ya da basladiysa bildirilmez
            n++; if (body.length() > 0) body.append("\n\n");
            String tur = k.optString("tur", "Teyitli 2'li"); turler.add(tur);
            body.append(tur).append(String.format(Locale.US, " · oran %.2f · ~%%%d · ilk maç %d dk sonra", k.optDouble("odds"), Math.round(k.optDouble("p") * 100), (t0 - now) / 60000L));
            JSONArray legs = k.optJSONArray("legs");
            for (int j = 0; legs != null && j < legs.length(); j++) { JSONObject l = legs.getJSONObject(j);
                body.append("\n").append(hm(l.optString("t"))).append(" ").append(l.optString("h")).append("–").append(l.optString("a")).append(": ")
                    .append(l.optString("label")).append(String.format(Locale.US, " @%.2f", l.optDouble("odd"))); }
        }
        if (add.length() == 0) return;
        String all = seen + add; if (all.length() > 4000) all = all.substring(all.length() - 3000);   // eski kimlikler budanir
        Store.write(c, KEY_SEEN, all);
        if (n == 0) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CH, "Teyitli kupon yayınlandı", NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        ch.enableVibration(true); nm.createNotificationChannel(ch);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("view", "teyit");
        PendingIntent pi = PendingIntent.getActivity(c, 93, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String ad = turler.size() == 1 ? turler.iterator().next() : "teyitli kupon";
        String title = n == 1 ? ad + " yayınlandı ✓" : n + " yeni " + ad + " yayınlandı ✓";
        Notification nt = new Notification.Builder(c, CH).setSmallIcon(R.drawable.ic_ball).setContentTitle(title)
            .setContentText(body.toString().split("\n")[0]).setStyle(new Notification.BigTextStyle().bigText(body + "\nMaç saatine az kaldı; oynamadan önce güncel orana bakın. Eğlence içindir."))
            .setContentIntent(pi).setAutoCancel(true).setCategory(Notification.CATEGORY_RECOMMENDATION).build();
        nm.notify(920, nt);
    }
}
