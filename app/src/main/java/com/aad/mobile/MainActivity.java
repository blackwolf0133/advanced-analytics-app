package com.aad.mobile;

import android.graphics.Color;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;

/** Ana pencere: arayuz bir WebView icinde calisir (assets/www). Ekran kaydi iznini ister ve yuzen pencere servisini baslatir. */
public class MainActivity extends Activity {
    private static final int REQ_CAPTURE = 41;
    private static final int REQ_NOTIFY = 42;
    private static final int REQ_NOTIFY_DAILY = 43;
    private static final int REQ_RESTORE = 44;
    private static final int REQ_NOTIFY_GOAL = 45;
    /** Ondeki pencere (gol seridi icin); arka plandayken null. */
    private static volatile MainActivity front = null;
    /** Uygulamanin veri indirebilecegi adresler. Baska hicbir yere baglanilmaz. */
    private static final List<String> HOSTS = Arrays.asList("www.football-data.co.uk", "raw.githubusercontent.com", "cdn.jsdelivr.net", "site.api.espn.com", "cdn.espn.com", "api-live.euroleague.net", "sportsbookv2.iddaa.com");
    /** Yapay zeka servisleri: yalnizca bunlara soru (POST) gonderilebilir. Anahtarlar telefonda kalir, baska yere gitmez. */
    private static final List<String> AI_HOSTS = Arrays.asList("oai.endpoints.kepler.ai.cloud.ovh.net", "api.kilo.ai", "api.groq.com", "generativelanguage.googleapis.com", "openrouter.ai");
    private static final int MAX_BODY = 12 * 1024 * 1024;
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xFF0E1319);
        getWindow().setNavigationBarColor(0xFF161D26);
        web = new WebView(this);
        Store.setup(web);
        web.setBackgroundColor(0xFF0E1319);
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");
        T2Watch.schedule(this);   // Teyitli 2'li bildirimi (varsayilan acik)
    }

    @Override
    protected void onResume() {
        super.onResume();
        T2Watch.schedule(this);   // teyitli kupon kontrol zinciri koptuysa (uygulama kapatildi vb.) yeniden kurulur
        front = this;
        web.evaluateJavascript("window.AAD&&AAD.onResume()", null);
        openFrom(getIntent());
    }

    @Override
    protected void onPause() {
        front = null;
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
    }

    /** Gol bildirimine dokunuldu: Kombine ekranina gec. */
    private void openFrom(Intent i) {
        if (i == null || i.getStringExtra("view") == null) return;
        String v = i.getStringExtra("view"); i.removeExtra("view");
        web.evaluateJavascript("window.AAD&&AAD.openView&&AAD.openView(" + JSONObject.quote(v) + ")", null);
    }

    /** Gol servisi cagirir: uygulama ondeyse serit + ses burada gosterilir (true), degilse bildirim gerekir (false). */
    static boolean onGoal(String json, boolean sound) {
        final MainActivity a = front; if (a == null) return false;
        a.runOnUiThread(() -> {
            if (sound) playGoal(a);
            if (a.web != null) a.web.evaluateJavascript("window.AAD&&AAD.onGoal&&AAD.onGoal(" + json + ")", null);
        });
        return true;
    }

    static void playGoal(android.content.Context c) {
        try {
            android.media.MediaPlayer mp = android.media.MediaPlayer.create(c, R.raw.gol);
            if (mp == null) return;
            mp.setOnCompletionListener(android.media.MediaPlayer::release);
            mp.start();
            android.os.Vibrator v = (android.os.Vibrator) c.getSystemService(VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) v.vibrate(android.os.VibrationEffect.createWaveform(new long[] {0, 180, 90, 180, 90, 420}, -1));
        } catch (Exception ignored) { }
    }

    @Override
    public void onBackPressed() {
        moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private void askCapture() {
        MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
        startActivityForResult(mpm.createScreenCaptureIntent(), REQ_CAPTURE);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == REQ_NOTIFY) askCapture();   // bildirim izni verilmese de okuma calisir
        if (code == REQ_NOTIFY_DAILY) DailyNotify.schedule(this);
        if (code == REQ_NOTIFY_GOAL) GoalWatch.schedule(this);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == REQ_RESTORE) { restore(result == RESULT_OK && data != null ? data.getData() : null); return; }
        if (request != REQ_CAPTURE) return;
        if (result != RESULT_OK || data == null) {
            Toast.makeText(this, "Ekran kaydı izni verilmedi.", Toast.LENGTH_LONG).show();
            return;
        }
        Intent svc = new Intent(this, CaptureService.class).putExtra("code", result).putExtra("data", data);
        startForegroundService(svc);
        Toast.makeText(this, "Yüzen pencere açıldı. Şimdi rulet oyununa geçin.", Toast.LENGTH_LONG).show();
    }

    /** Secilen yedek dosyasini okuyup arayuze verir: AAD.onBackup(metin) ; iptal edilirse bos metin. */
    private void restore(Uri uri) {
        String text = "";
        if (uri != null) {
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
                while (in != null && (n = in.read(buf)) > 0) { out.write(buf, 0, n); if (out.size() > 20 * 1024 * 1024) break; }
                text = new String(out.toByteArray(), StandardCharsets.UTF_8);
            } catch (Exception e) { text = ""; }
        }
        final String js = "window.AAD&&AAD.onBackup(" + JSONObject.quote(text) + ")";
        web.evaluateJavascript(js, null);
    }

    /** Uygulama ici guncelleme: yalnizca bu uygulamanin GitHub surumlerinden APK indirilir (yonlendirmeler dahil izinli adresler). */
    private static final String APK_URL = "https://github.com/blackwolf0133/advanced-analytics-app/releases/latest/download/AdvancedAnalytics.apk";
    private static final List<String> UPD_HOSTS = Arrays.asList("github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com");

    @SuppressWarnings("deprecation")
    private static long codeOf(PackageInfo p) { return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode; }

    private void updState(String state, int pct) {
        final String js = "window.AAD&&AAD.onUpdate&&AAD.onUpdate(" + JSONObject.quote(state) + "," + pct + ")";
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    /** APK'yi indirir, ayni paket ve daha yeni surum oldugunu dogrular, Android kurulum oturumunu baslatir (kullanici onaylar). */
    private void downloadAndInstall() {
        File f = new File(getCacheDir(), "update.apk");
        HttpURLConnection con = null;
        try {
            String address = APK_URL;
            for (int hop = 0; ; hop++) {
                URL url = new URL(address);
                if (!"https".equals(url.getProtocol()) || !UPD_HOSTS.contains(url.getHost())) throw new SecurityException("izinsiz adres");
                con = (HttpURLConnection) url.openConnection();
                con.setInstanceFollowRedirects(false);
                con.setConnectTimeout(20000);
                con.setReadTimeout(60000);
                int st = con.getResponseCode();
                if (st >= 300 && st < 400 && hop < 6) { address = new URL(url, con.getHeaderField("Location")).toString(); con.disconnect(); con = null; continue; }
                if (st != 200) throw new IllegalStateException("HTTP " + st);
                break;
            }
            long total = con.getContentLengthLong(), got = 0;
            try (InputStream in = con.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                byte[] buf = new byte[65536]; int n, last = -1;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n); got += n;
                    if (got > 200L * 1024 * 1024) throw new IllegalStateException("dosya çok büyük");
                    int p = total > 0 ? (int) (got * 100 / total) : -1;
                    if (p != last && (p < 0 || p % 5 == 0)) { last = p; updState("iniyor", p); }
                }
            }
        } catch (Exception e) {
            updState("hata:indirilemedi", 0); return;
        } finally {
            if (con != null) con.disconnect();
        }
        try {
            PackageInfo apk = getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
            if (apk == null || !getPackageName().equals(apk.packageName)) { updState("hata:dosya doğrulanamadı", 0); return; }
            if (codeOf(apk) <= codeOf(getPackageManager().getPackageInfo(getPackageName(), 0))) { updState("guncel", 0); return; }
            updState("kuruluyor", 100);
            PackageInstaller pi = getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            sp.setAppPackageName(getPackageName());
            int sid = pi.createSession(sp);
            try (PackageInstaller.Session s = pi.openSession(sid)) {
                try (InputStream in = new FileInputStream(f); OutputStream os = s.openWrite("app.apk", 0, f.length())) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                    s.fsync(os);
                }
                Intent done = new Intent(this, UpdateReceiver.class);
                PendingIntent cb = PendingIntent.getBroadcast(this, sid, done, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
                s.commit(cb.getIntentSender());
            }
        } catch (Exception e) {
            updState("hata:kurulum başlatılamadı", 0);
        }
    }

    /** Izinli bir adresten metin indirir; sonucu AAD.onHttp(id, durum, govde) ile arayuze bildirir. Arka planda calisir. */
    private void fetch(String id, String address, String headersJson) { fetch(id, address, headersJson, null); }

    private void fetch(String id, String address, String headersJson, String payload) {
        int status = 0;
        String body;
        HttpURLConnection con = null;
        try {
            URL url = new URL(address);
            boolean post = payload != null;
            if (!"https".equals(url.getProtocol()) || !(post ? AI_HOSTS : HOSTS).contains(url.getHost())) throw new SecurityException("bu adrese izin verilmiyor");
            con = (HttpURLConnection) url.openConnection();
            con.setConnectTimeout(20000);
            con.setReadTimeout(post ? 120000 : 45000);
            con.setInstanceFollowRedirects(false);
            JSONObject headers = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
            for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
                String k = it.next();
                con.setRequestProperty(k, headers.getString(k));
            }
            if (post) {
                byte[] data = payload.getBytes(StandardCharsets.UTF_8);
                con.setRequestMethod("POST");
                con.setDoOutput(true);
                con.setFixedLengthStreamingMode(data.length);
                if (con.getRequestProperty("Content-Type") == null) con.setRequestProperty("Content-Type", "application/json");
                java.io.OutputStream os = con.getOutputStream();
                os.write(data);
                os.close();
            }
            status = con.getResponseCode();
            InputStream in = status >= 400 ? con.getErrorStream() : con.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_BODY) throw new IllegalStateException("yanıt çok büyük");
                }
                in.close();
            }
            body = new String(out.toByteArray(), StandardCharsets.UTF_8);
            if (status != 200) body = body.length() > 400 ? body.substring(0, 400) : body;
        } catch (Exception e) {
            status = 0;
            body = "bağlantı kurulamadı (" + e.getClass().getSimpleName() + ")";
        } finally {
            if (con != null) con.disconnect();
        }
        final String js = "window.AAD&&AAD.onHttp(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(body) + ")";
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    /** JavaScript'ten cagrilan kopru (window.Native). Yontemler arka plan is parcaciginda calisir. */
    private final class Bridge {
        /** Gol bildirimi: bugunku kupon maclari (JSON dizi) ve acik/kapali. Bildirim izni yoksa ister. */
        @JavascriptInterface
        public void setGoalWatch(String json, boolean on) {
            Store.write(MainActivity.this, GoalWatch.KEY_LIST, json == null ? "[]" : json);
            Store.write(MainActivity.this, GoalWatch.KEY_ON, on ? "true" : "false");
            runOnUiThread(() -> {
                GoalService.channels(MainActivity.this);
                if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY_GOAL);
                } else GoalWatch.schedule(MainActivity.this);
            });
        }

        /** Teyitli 2'li bildirimi ac/kapat; Android 13+ icin bildirim izni ister. */
        @JavascriptInterface
        public void setT2(boolean on) {
            Store.write(MainActivity.this, T2Watch.KEY_ON, on ? "true" : "false");
            runOnUiThread(() -> {
                if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY_GOAL);
                }
                T2Watch.schedule(MainActivity.this);
            });
        }

        /** "acik", "kapali" ya da "izin" (bildirim izni yok). */
        @JavascriptInterface
        public String t2State() {
            if (!T2Watch.enabled(MainActivity.this)) return "kapali";
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return "izin";
            return "acik";
        }

        /** Pil optimizasyonu: "serbest" (uygulama muaf, arka plan kontrolu gecikmez) ya da "kisitli". */
        @JavascriptInterface
        public String batteryState() {
            android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName()) ? "serbest" : "kisitli";
        }

        /** Android'in "pil optimizasyonunu kapat" iznini sorar (teyitli kupon ve gol bildirimleri gecikmesin). */
        @JavascriptInterface
        public void askBattery() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + getPackageName()))); }
                catch (Exception e) { try { startActivity(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) { } }
            });
        }

        /** Deneme: f/t2.json'a hemen bakar (yeni kupon yoksa bildirim cikmaz). */
        @JavascriptInterface
        public void t2Check() { new Thread(() -> { try { T2Watch.check(MainActivity.this.getApplicationContext()); } catch (Exception ignored) { } }, "aad-t2c").start(); }

        /** "on" servis calisiyor, "bekliyor" acik ama mac saati degil, "kapali", "izin" bildirim izni yok. */
        @JavascriptInterface
        public String goalState() {
            if (!GoalWatch.enabled(MainActivity.this)) return "kapali";
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return "izin";
            return GoalService.running ? "on" : "bekliyor";
        }

        /** Deneme: ses + serit (uygulama icinde). */
        @JavascriptInterface
        public void goalTest() { runOnUiThread(() -> playGoal(MainActivity.this)); }

        @JavascriptInterface
        public int appVersion() {
            try { return (int) codeOf(getPackageManager().getPackageInfo(getPackageName(), 0)); } catch (Exception e) { return 0; }
        }

        /** "izin": once "bilinmeyen kaynaklardan yukle" izni gerekir (ayar ekrani acilir); "ok": indirme basladi. */
        @JavascriptInterface
        public String installUpdate() {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))));
                return "izin";
            }
            new Thread(MainActivity.this::downloadAndInstall, "aad-update").start();
            return "ok";
        }

        @JavascriptInterface
        public String dbRead(String key) {
            return Store.read(MainActivity.this, key);
        }

        @JavascriptInterface
        public void dbWrite(String key, String value) {
            Store.write(MainActivity.this, key, value);
        }

        @JavascriptInterface
        public void httpGet(String id, String url, String headersJson) {
            new Thread(() -> fetch(id, url, headersJson), "aad-http").start();
        }

        @JavascriptInterface
        public void httpPost(String id, String url, String headersJson, String payload) {
            new Thread(() -> fetch(id, url, headersJson, payload == null ? "" : payload), "aad-http").start();
        }

        @JavascriptInterface
        public String captureState() {
            return CaptureService.running ? "on" : "off";
        }

        @JavascriptInterface
        public String startCapture() {
            if (!Settings.canDrawOverlays(MainActivity.this)) {
                runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
                return "overlay";
            }
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
                } else {
                    askCapture();
                }
            });
            return "ok";
        }

        /** Kayitli anahtarlar (yedekleme icin). */
        @JavascriptInterface
        public String dbKeys() {
            org.json.JSONArray a = new org.json.JSONArray();
            java.io.File[] fs = getFilesDir().listFiles();
            if (fs != null) for (java.io.File f : fs) { String n = f.getName(); if (n.startsWith("db_") && n.endsWith(".json")) a.put(n.substring(3, n.length() - 5)); }
            return a.toString();
        }

        /** Yedegi Indirilenler klasorune yazar. Donus: dosya adi ya da "" (hata). */
        @JavascriptInterface
        public String saveBackup(String name, String text) {
            if (Build.VERSION.SDK_INT < 29) {
                try {
                    java.io.File f = new java.io.File(getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS), name);
                    try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) { out.write(text.getBytes(StandardCharsets.UTF_8)); }
                    return f.getAbsolutePath();
                } catch (Exception e) { return ""; }
            }
            try {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(android.provider.MediaStore.Downloads.MIME_TYPE, "application/json");
                Uri uri = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return "";
                try (java.io.OutputStream out = getContentResolver().openOutputStream(uri)) { if (out == null) return ""; out.write(text.getBytes(StandardCharsets.UTF_8)); }
                return "İndirilenler/" + name;
            } catch (Exception e) { return ""; }
        }

        /** Dosya secici acilir; secilen yedek AAD.onBackup ile gelir. */
        @JavascriptInterface
        public void pickBackup() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                startActivityForResult(i, REQ_RESTORE);
            });
        }

        /** Sabah bildirimi: acik/kapali. Acilirken bildirim izni istenir. */
        @JavascriptInterface
        public void setDailyNotify(boolean on) {
            Store.write(MainActivity.this, DailyNotify.KEY, on ? "true" : "false");
            runOnUiThread(() -> {
                if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY_DAILY);
                } else DailyNotify.schedule(MainActivity.this);
            });
        }

        /** Renk temasi: durum cubugu, alt gezinme cubugu ve sayfa arka plani (#rrggbb). */
        @JavascriptInterface
        public void setBars(String bg, String panel) {
            runOnUiThread(() -> {
                try {
                    int b = Color.parseColor(bg), p = Color.parseColor(panel);
                    getWindow().setStatusBarColor(b); getWindow().setNavigationBarColor(p);
                    if (web != null) web.setBackgroundColor(b);
                } catch (IllegalArgumentException e) { /* gecersiz renk: degistirme */ }
            });
        }

        @JavascriptInterface
        public void stopCapture() {
            if (CaptureService.running) {
                startService(new Intent(MainActivity.this, CaptureService.class).setAction(CaptureService.ACTION_STOP));
            }
        }
    }
}
