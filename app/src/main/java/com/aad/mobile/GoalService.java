package com.aad.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Canli gol takibi (on plan servisi). Kupondaki maclarin skorunu ESPN'den 30 sn'de bir okur; skor artinca
 * gol sesli bildirim gonderir (uygulama aciksa ekranin altinda serit + ses). Pencerede mac kalmayinca kendini kapatir
 * ve bir sonraki mac icin alarm kurar. Yalnizca site.api.espn.com'a baglanir.
 */
public class GoalService extends Service {
    static final String CH_GOAL = "gol_v1", CH_RUN = "gol_takip", ACTION_STOP = "com.aad.mobile.GOL_DURDUR";
    private static final int ID_RUN = 931;
    private static final String ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/";
    static volatile boolean running = false;
    private volatile boolean stop = false;
    private Thread loop;
    private PowerManager.WakeLock wl;

    @Override public IBinder onBind(Intent i) { return null; }

    static void channels(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel g = new NotificationChannel(CH_GOAL, "Gol bildirimi", NotificationManager.IMPORTANCE_HIGH);
        g.setDescription("Kupondaki maçlarda gol olunca sesli bildirim");
        g.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/" + R.raw.gol), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        g.enableVibration(true); g.setVibrationPattern(new long[] {0, 180, 90, 180, 90, 420});
        nm.createNotificationChannel(g);
        NotificationChannel r = new NotificationChannel(CH_RUN, "Canlı gol takibi", NotificationManager.IMPORTANCE_LOW);
        r.setDescription("Maç saatlerinde gol takibi açıkken görünen sessiz bildirim"); r.setShowBadge(false);
        nm.createNotificationChannel(r);
    }

    private Notification runNote(String text) {
        PendingIntent open = PendingIntent.getActivity(this, 932, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent st = PendingIntent.getService(this, 933, new Intent(this, GoalService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CH_RUN).setSmallIcon(R.drawable.ic_ball).setContentTitle("Canlı gol takibi").setContentText(text)
            .setContentIntent(open).setOngoing(true).setShowWhen(false)
            .addAction(new Notification.Action.Builder(null, "Bugünlük kapat", st).build()).build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        channels(this);
        Notification n = runNote("Kupondaki maçlar izleniyor");
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(ID_RUN, n);
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            Store.write(this, "goal_pause", today());   // bugun icin kapat; yarin yeniden acilir
            stop = true; stopSelf(); GoalWatch.schedule(getApplicationContext()); return START_NOT_STICKY;
        }
        if (!GoalWatch.enabled(this) || !GoalWatch.activeNow(this, System.currentTimeMillis())) { stopSelf(); GoalWatch.schedule(getApplicationContext()); return START_NOT_STICKY; }
        if (loop == null || !loop.isAlive()) {
            stop = false; running = true;
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aad:gol"); wl.acquire(4 * 3600000L);
            loop = new Thread(this::run, "aad-gol"); loop.start();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stop = true; running = false;
        if (loop != null) loop.interrupt();
        if (wl != null && wl.isHeld()) wl.release();
        super.onDestroy();
    }

    private static String today() { SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US); f.setTimeZone(TimeZone.getTimeZone("Europe/Istanbul")); return f.format(new java.util.Date()); }
    private static String ymd(long ms) { SimpleDateFormat f = new SimpleDateFormat("yyyyMMdd", Locale.US); f.setTimeZone(TimeZone.getTimeZone("UTC")); return f.format(new java.util.Date(ms)); }

    private void run() {
        while (!stop) {
            try {
                long now = System.currentTimeMillis();
                JSONArray W = GoalWatch.list(this);
                JSONObject state = readState();
                // penceredeki maclar: lig + gun basina tek istek
                Map<String, JSONObject> want = new HashMap<>(); Map<String, String[]> req = new LinkedHashMap<>();
                for (int i = 0; i < W.length(); i++) {
                    JSONObject m = W.optJSONObject(i); if (m == null) continue; long t = GoalWatch.kickoff(m);
                    if (!GoalWatch.live(this, m, state) || now < t - GoalWatch.BEFORE || now > t + GoalWatch.AFTER) continue;
                    want.put(m.optString("id"), m);
                    for (long d : new long[] {t, t - 6 * 3600000L}) { String k = m.optString("lg") + "|" + ymd(d); req.put(k, new String[] {m.optString("lg"), ymd(d)}); }
                }
                if (want.isEmpty()) break;
                int live = 0;
                for (String[] r : req.values()) {
                    if (stop) break;
                    String body = get(ESPN + r[0] + "/scoreboard?dates=" + r[1]); if (body == null) continue;
                    JSONArray evs = new JSONObject(body).optJSONArray("events"); if (evs == null) continue;
                    for (int i = 0; i < evs.length(); i++) {
                        JSONObject e = evs.optJSONObject(i); if (e == null) continue; JSONObject m = want.get(e.optString("id")); if (m == null) continue;
                        try { if (handle(e, m, state)) live++; } catch (Exception ignored) { }
                    }
                }
                // eski kayitlari temizle: yalnizca takip listesindeki maclar kalir
                java.util.Set<String> ids = new java.util.HashSet<>(); for (int i = 0; i < W.length(); i++) ids.add(W.optJSONObject(i).optString("id"));
                JSONObject keep = new JSONObject(); for (java.util.Iterator<String> it = state.keys(); it.hasNext(); ) { String k = it.next(); if (ids.contains(k.replace("bitti_", ""))) keep.put(k, state.get(k)); }
                writeState(keep);
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                nm.notify(ID_RUN, runNote(live > 0 ? live + " maç canlı · " + want.size() + " maç takipte" : want.size() + " maç takipte · başlaması bekleniyor"));
                Thread.sleep(live > 0 ? 30000 : 60000);
                if (wl != null && !wl.isHeld()) wl.acquire(4 * 3600000L);
            } catch (InterruptedException ie) {
                break;
            } catch (Exception e) {
                try { Thread.sleep(60000); } catch (InterruptedException ie) { break; }
            }
        }
        if (!stop) { stopSelf(); GoalWatch.schedule(getApplicationContext()); }
    }

    private JSONObject readState() { try { String t = Store.read(this, "goal_state"); return t == null || t.trim().isEmpty() ? new JSONObject() : new JSONObject(t); } catch (Exception e) { return new JSONObject(); } }
    private void writeState(JSONObject s) { Store.write(this, "goal_state", s.toString()); }

    /** Bir maci isler; canliysa true. Skor artisi = gol, azalis = VAR iptali. Ilk gozlem yalnizca kayit (eski goller bildirilmez). */
    private boolean handle(JSONObject e, JSONObject m, JSONObject state) throws Exception {
        String id = e.optString("id");
        JSONObject c = e.getJSONArray("competitions").getJSONObject(0);
        JSONObject stt = e.optJSONObject("status") != null ? e.optJSONObject("status") : c.optJSONObject("status");
        JSONObject type = stt != null ? stt.optJSONObject("type") : null;
        String st = type != null ? type.optString("state", "pre") : "pre";
        if ("pre".equals(st)) return false;
        JSONObject H = null, A = null; JSONArray cs = c.optJSONArray("competitors");
        for (int i = 0; cs != null && i < cs.length(); i++) { JSONObject x = cs.optJSONObject(i); if ("home".equals(x.optString("homeAway"))) H = x; else A = x; }
        if (H == null || A == null) return false;
        int hs = parse(H.optString("score")), as = parse(A.optString("score")); if (hs < 0 || as < 0) return false;
        String clock = stt.optString("displayClock", "");
        JSONArray prev = state.optJSONArray(id);
        state.put(id, new JSONArray().put(hs).put(as));
        if ("post".equals(st)) state.put("bitti_" + id, 1);
        if (prev == null) return "in".equals(st);
        int ph = prev.optInt(0), pa = prev.optInt(1);
        String hn = m.optString("h", H.optJSONObject("team") != null ? H.optJSONObject("team").optString("displayName") : "Ev"), an = m.optString("a", A.optJSONObject("team") != null ? A.optJSONObject("team").optString("displayName") : "Deplasman");
        for (int side = 0; side < 2; side++) {
            int now = side == 0 ? hs : as, was = side == 0 ? ph : pa;
            if (now > was) {
                JSONObject team = (side == 0 ? H : A).optJSONObject("team"); String tid = team != null ? team.optString("id") : "";
                String who = "", min = clock; JSONArray d = c.optJSONArray("details");
                for (int i = 0; d != null && i < d.length(); i++) { JSONObject x = d.optJSONObject(i);
                    if (x == null || !x.optBoolean("scoringPlay") || x.optBoolean("shootout")) continue;
                    JSONObject tm = x.optJSONObject("team"); if (tm != null && !tid.isEmpty() && !tid.equals(tm.optString("id"))) continue;
                    JSONArray ath = x.optJSONArray("athletesInvolved"); who = ath != null && ath.length() > 0 ? ath.optJSONObject(0).optString("displayName", "") : "";
                    if (x.optBoolean("ownGoal")) who += " (k.k.)"; else if (x.optBoolean("penaltyKick")) who += " (pen.)";
                    JSONObject ck = x.optJSONObject("clock"); if (ck != null && !ck.optString("displayValue").isEmpty()) min = ck.optString("displayValue");
                }
                goal(m, side, hn, an, hs, as, min, who.trim(), false);
            }
        }
        if (hs + as < ph + pa) goal(m, -1, hn, an, hs, as, clock, "", true);
        return "in".equals(st);
    }

    private static int parse(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return -1; } }

    /** Gol (side 0 ev, 1 deplasman) ya da VAR iptali: uygulama acik ve ondeyse serit + ses, degilse sesli bildirim. */
    private void goal(JSONObject m, int side, String hn, String an, int hs, int as, String min, String who, boolean cancel) {
        String team = side == 0 ? hn : side == 1 ? an : "";
        String score = hn + " " + hs + " – " + as + " " + an;
        try {
            JSONObject j = new JSONObject().put("id", m.optString("id")).put("side", side).put("team", team).put("h", hn).put("a", an).put("hs", hs).put("as", as)
                .put("min", min).put("who", who).put("iptal", cancel).put("picks", m.optJSONArray("picks") != null ? m.optJSONArray("picks") : new JSONArray());
            if (MainActivity.onGoal(j.toString(), !cancel)) return;   // uygulama acik: serit ve ses orada
        } catch (Exception ignored) { }
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        String title = cancel ? "VAR: gol iptal · " + hn + " – " + an : "⚽ GOL! " + team + (min.isEmpty() ? "" : " · " + min);
        StringBuilder big = new StringBuilder(score);
        if (!who.isEmpty()) big.append("\n").append(who);
        JSONArray p = m.optJSONArray("picks");
        if (p != null && p.length() > 0) { big.append("\nKuponda: "); for (int i = 0; i < p.length(); i++) big.append(i > 0 ? ", " : "").append(p.optString(i)); }
        PendingIntent open = PendingIntent.getActivity(this, 934, new Intent(this, MainActivity.class).putExtra("view", "kombine").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, cancel ? CH_RUN : CH_GOAL).setSmallIcon(R.drawable.ic_ball).setContentTitle(title)
            .setContentText(score + (who.isEmpty() ? "" : " · " + who)).setStyle(new Notification.BigTextStyle().bigText(big.toString()))
            .setCategory(Notification.CATEGORY_EVENT).setColor(0xFF22C55E).setContentIntent(open).setAutoCancel(true).setGroup("gol").build();
        nm.notify((m.optString("id") + hs + "-" + as).hashCode(), n);
    }

    private static String get(String address) {
        HttpURLConnection con = null;
        try {
            URL url = new URL(address);
            if (!"https".equals(url.getProtocol()) || !"site.api.espn.com".equals(url.getHost())) return null;
            con = (HttpURLConnection) url.openConnection(); con.setConnectTimeout(15000); con.setReadTimeout(20000);
            if (con.getResponseCode() != 200) return null;
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
                while ((n = in.read(b)) > 0) { out.write(b, 0, n); if (out.size() > 8 * 1024 * 1024) return null; }
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } catch (Exception e) { return null; } finally { if (con != null) con.disconnect(); }
    }
}
