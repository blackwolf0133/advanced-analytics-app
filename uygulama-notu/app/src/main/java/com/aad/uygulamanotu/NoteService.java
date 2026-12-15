package com.aad.uygulamanotu;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.PixelFormat;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * One hangi uygulamanin geldigini izler; notu olan bir uygulama one geldiginde notu ustte gosterir.
 *
 * Ayni uygulamanin icindeki ekran degisimleri, klavye, bildirim perdesi ve kisa sureli sistem pencereleri "yeni acilis" sayilmaz;
 * baska bir uygulamaya ya da ana ekrana gidip geri donunce not yeniden cikar.
 */
public class NoteService extends AccessibilityService {
    private WindowManager wm;
    private View shown;
    private String shownPkg;
    private String foreground;
    private final Map<String, Boolean> appCache = new HashMap<>();
    private Set<String> ignore = new HashSet<>();
    private long ignoreAt;

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null || e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || e.getPackageName() == null) return;
        String pkg = e.getPackageName().toString();
        if (ignored(pkg) || !isApp(pkg) || pkg.equals(foreground)) return;
        foreground = pkg;
        if (shown != null && !pkg.equals(shownPkg)) hide();
        if (!Store.isOn(this)) return;
        Store.Rule r = Store.find(this, pkg);
        if (r != null && !r.text.trim().isEmpty() && shown == null) show(r);
    }

    /** Klavye, sistem arayuzu ve bu uygulamanin kendisi on plan degisimi sayilmaz. */
    private boolean ignored(String pkg) {
        if (pkg.equals(getPackageName()) || pkg.equals("com.android.systemui") || pkg.equals("android")) return true;
        long now = SystemClock.elapsedRealtime();
        if (now - ignoreAt > 60_000) {
            ignoreAt = now;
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
        if (wm == null) return;
        View v = NoteView.build(this, r.label, r.text, x -> hide(), x -> {
            hide();
            performGlobalAction(GLOBAL_ACTION_HOME);
        });
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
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
        if (shown != null && wm != null) {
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
    public void onInterrupt() {
        hide();
    }

    @Override
    public void onDestroy() {
        hide();
        super.onDestroy();
    }
}
