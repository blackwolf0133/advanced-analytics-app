package com.aad.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Teyitli kupon kontrolu icin birkac saniyelik on plan hizmeti. Ekran kapaliyken Android'in pil tasarrufu (Doze) arka plandaki
 * uygulamalarin internetini keser; 12 Aralik'a kadar kontrol bu yuzden dosyayi indiremiyor, bildirim telefon uyaninca (maclar
 * baslayip bittikten sonra) geliyordu. On plan hizmetinin interneti kesilmez: alarm bu hizmeti baslatir, kucuk dosyaya bakar,
 * gerekiyorsa bildirimi gosterir ve hemen kapanir. Bildirim kanali sessiz ve en dusuk onemde (durum cubugunda gorunmez).
 */
public class T2Service extends Service {
    static final String CH_RUN = "teyit_kontrol";
    private static final int ID_RUN = 921;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CH_RUN, "Teyitli kupon kontrolü (sessiz)", NotificationManager.IMPORTANCE_MIN);
        ch.setShowBadge(false); nm.createNotificationChannel(ch);
        Notification n = new Notification.Builder(this, CH_RUN).setSmallIcon(R.drawable.ic_ball).setContentTitle("Teyitli kupon kontrol ediliyor").setOngoing(true).build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(ID_RUN, n);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        new Thread(() -> {
            try { T2Watch.check(getApplicationContext()); } catch (Exception ignored) { }
            finally { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(startId); }
        }, "aad-t2s").start();
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
