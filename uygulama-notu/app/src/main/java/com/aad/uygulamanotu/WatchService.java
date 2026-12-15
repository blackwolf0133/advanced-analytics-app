package com.aad.uygulamanotu;

import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Arka planda one gelen uygulamayi izler (Kullanim erisimi; ekran acikken ~0,6 saniyede bir) ve notu olan bir uygulama
 * one geldiginde notu diger uygulamalarin uzerinde gosterir.
 *
 * Ayni uygulamanin icindeki ekran degisimleri, klavye, sistem arayuzu ve simgesi olmayan kisa sureli pencereler
 * "yeni acilis" sayilmaz; baska bir uygulamaya ya da ana ekrana gidip geri donunce not yeniden cikar.
 * Ekran kapaliyken izleme durur (pil).
 */
public class WatchService extends Service {
    static final String CHANNEL = "calisiyor";
    private static final int NOTIF_ID = 1;
    private static final long TICK_MS = 600;

    private final Handler h = new Handler(Looper.getMainLooper());
    private UsageStatsManager usm;
    private WindowManager wm;
    private View shown;
    private String shownPkg;
    private String foreground;
    private long since;
    private boolean ticking;
    private final Map<String, Boolean> appCache = new HashMap<>();
    private Set<String> ignore = new HashSet<>();
    private long ignoreAt;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            try {
                check();
            } catch (RuntimeException ignoredEx) {
                // tek bir okuma hatasi izlemeyi durdurmasin
            }
            if (ticking) h.postDelayed(this, TICK_MS);
        }
    };

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) stopTicking();
            else startTicking();
        }
    };

    /** Izinler tamam ve notlar aciksa servisi baslatir, degilse durdurur. */
    static void sync(Context c) {
        Intent i = new Intent(c, WatchService.class);
        if (Store.isOn(c) && hasUsage(c) && Settings.canDrawOverlays(c) && !Store.rules(c).isEmpty()) {
            try {
                c.startForegroundService(i);
            } catch (RuntimeException ignoredEx) {
                // arka plandan baslatma kisitlamasi: uygulama acilinca yeniden denenir
            }
        } else {
            c.stopService(i);
        }
    }

    static boolean hasUsage(Context c) {
        AppOpsManager ao = (AppOpsManager) c.getSystemService(APP_OPS_SERVICE);
        @SuppressWarnings("deprecation")
        int mode = ao.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
        if (mode == AppOpsManager.MODE_DEFAULT) {
            return c.checkCallingOrSelfPermission(android.Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED;
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        usm = (UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Uygulama Notu çalışıyor", NotificationManager.IMPORTANCE_MIN);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Uygulama Notu açık")
                .setContentText("Seçtiğin uygulamalar açılınca notun çıkacak")
                .setContentIntent(open)
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, n);
        }
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        registerReceiver(screen, f);
        since = System.currentTimeMillis() - 5000;
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm == null || pm.isInteractive()) startTicking();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    private void startTicking() {
        if (ticking) return;
        ticking = true;
        h.post(tick);
    }

    private void stopTicking() {
        ticking = false;
        h.removeCallbacks(tick);
    }

    private void check() {
        if (!Store.isOn(this) || !Settings.canDrawOverlays(this)) {
            hide();
            return;
        }
        long now = System.currentTimeMillis();
        if (since < now - 60_000) since = now - 60_000;
        UsageEvents ev = usm.queryEvents(since, now);
        UsageEvents.Event e = new UsageEvents.Event();
        String top = null;
        while (ev != null && ev.hasNextEvent()) {
            ev.getNextEvent(e);
            if (e.getTimeStamp() >= since) since = e.getTimeStamp() + 1;
            @SuppressWarnings("deprecation")
            boolean resumed = e.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND;   // = ACTIVITY_RESUMED
            if (!resumed || e.getPackageName() == null) continue;
            String pkg = e.getPackageName();
            if (ignored(pkg) || !isApp(pkg)) continue;
            top = pkg;
        }
        if (top == null || top.equals(foreground)) return;
        foreground = top;
        if (shown != null && !top.equals(shownPkg)) hide();
        Store.Rule r = Store.find(this, top);
        if (r != null && !r.text.trim().isEmpty() && shown == null) show(r);
    }

    /** Klavye, sistem arayuzu ve bu uygulamanin kendisi on plan degisimi sayilmaz. */
    private boolean ignored(String pkg) {
        if (pkg.equals(getPackageName()) || pkg.equals("com.android.systemui") || pkg.equals("android")) return true;
        long t = SystemClock.elapsedRealtime();
        if (t - ignoreAt > 60_000) {
            ignoreAt = t;
            Set<String> s = new HashSet<>();
            InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (imm != null) {
                for (InputMethodInfo i : imm.getEnabledInputMethodList()) s.add(i.getPackageName());
            }
            ignore = s;
        }
        return ignore.contains(pkg);
    }

    /** Simgesi olan bir uygulama ya da ana ekran mi? (Arka plandaki servislerin kisa pencereleri sayilmaz.) */
    private boolean isApp(String pkg) {
        Boolean v = appCache.get(pkg);
        if (v == null) {
            PackageManager pm = getPackageManager();
            v = pm.getLaunchIntentForPackage(pkg) != null;
            if (!v) {
                Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
                for (ResolveInfo ri : pm.queryIntentActivities(home, 0)) {
                    if (pkg.equals(ri.activityInfo.packageName)) {
                        v = true;
                        break;
                    }
                }
            }
            appCache.put(pkg, v);
        }
        return v;
    }

    private void show(Store.Rule r) {
        View v = NoteView.build(this, r.label, r.text, x -> hide(), x -> {
            hide();
            Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                startActivity(home);
            } catch (RuntimeException ignoredEx) {
                // ana ekran acilamadi: not yine de kapandi
            }
        });
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        try {
            v.setAlpha(0f);
            wm.addView(v, lp);
            v.animate().alpha(1f).setDuration(180).start();
            shown = v;
            shownPkg = r.pkg;
        } catch (RuntimeException ignoredEx) {
            shown = null;
        }
    }

    private void hide() {
        if (shown != null) {
            try {
                wm.removeView(shown);
            } catch (RuntimeException ignoredEx) {
                // pencere zaten kalkmis
            }
        }
        shown = null;
        shownPkg = null;
    }

    @Override
    public void onDestroy() {
        stopTicking();
        hide();
        try {
            unregisterReceiver(screen);
        } catch (RuntimeException ignoredEx) {
            // kayitli degildi
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
