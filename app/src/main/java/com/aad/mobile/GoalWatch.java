package com.aad.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Gol bildirimi zamanlayicisi. Arayuz bugunku kupon maclarini (ESPN kimligi, lig, saat, takimlar, secimler) "goal_watch"
 * anahtarina yazar. Mac penceresi icindeysek (baslamadan 3 dk once - baslangictan 150 dk sonra) canli takip servisi
 * calisir; degilse bir sonraki macin baslangicina tam zamanli alarm kurulur ve servis o an kendiliginden baslar.
 */
public class GoalWatch extends BroadcastReceiver {
    static final String KEY_ON = "goal_on", KEY_LIST = "goal_watch";
    static final long BEFORE = 3 * 60000L, AFTER = 150 * 60000L;

    static boolean enabled(Context c) { String v = Store.read(c, KEY_ON).trim(); return !"false".equals(v); }   // varsayilan acik

    static JSONArray list(Context c) {
        try { String t = Store.read(c, KEY_LIST); return t == null || t.trim().isEmpty() ? new JSONArray() : new JSONArray(t); } catch (Exception e) { return new JSONArray(); }
    }

    static long kickoff(JSONObject m) {
        try { return java.time.Instant.parse(m.optString("t")).toEpochMilli(); } catch (Exception e) { return 0; }
    }

    static String istDay(long ms) { java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US); f.setTimeZone(java.util.TimeZone.getTimeZone("Europe/Istanbul")); return f.format(new java.util.Date(ms)); }

    /** Bu mac takip edilmeli mi: bitmemis ve "bugunluk kapat" denmemis. */
    static boolean live(Context c, JSONObject m, JSONObject state) {
        long t = kickoff(m); if (t <= 0 || state.optInt("bitti_" + m.optString("id")) == 1) return false;
        return !istDay(t).equals(Store.read(c, "goal_pause").trim());
    }

    static JSONObject state(Context c) { try { String t = Store.read(c, "goal_state"); return t == null || t.trim().isEmpty() ? new JSONObject() : new JSONObject(t); } catch (Exception e) { return new JSONObject(); } }

    /** Su an penceresi acik mac var mi? */
    static boolean activeNow(Context c, long now) {
        JSONArray a = list(c); JSONObject s = state(c);
        for (int i = 0; i < a.length(); i++) { JSONObject m = a.optJSONObject(i); long t = kickoff(m); if (live(c, m, s) && now >= t - BEFORE && now <= t + AFTER) return true; }
        return false;
    }

    /** Servisi baslatir ya da bir sonraki mac icin alarm kurar. Arayuz, acilis ve telefon yeniden baslangicinda cagrilir. */
    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(c, 91, new Intent(c, GoalWatch.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        if (!enabled(c)) { c.stopService(new Intent(c, GoalService.class)); return; }
        long now = System.currentTimeMillis();
        if (activeNow(c, now)) { start(c); return; }
        long next = Long.MAX_VALUE; JSONArray a = list(c); JSONObject s = state(c);
        for (int i = 0; i < a.length(); i++) { JSONObject m = a.optJSONObject(i); long t = kickoff(m) - BEFORE; if (live(c, m, s) && t > now && t < next) next = t; }
        if (next == Long.MAX_VALUE || next - now > 3 * 86400000L) return;
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
    }

    static void start(Context c) {
        try { c.startForegroundService(new Intent(c, GoalService.class)); } catch (Exception e) { /* arka plandan baslatma engellendi: uygulama acilinca yeniden denenir */ }
    }

    @Override
    public void onReceive(Context c, Intent intent) { schedule(c.getApplicationContext()); }
}
