package com.aad.uygulamanotu;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.Editable;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import java.text.Collator;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Ayarlar: izin durumu, notlarin acik/kapali olmasi, uygulama bazinda notlar (ekle, duzenle, dene, sil). */
public class MainActivity extends Activity {
    private static final int GREEN = 0xFF2E7D6B;
    private static final int RED = 0xFFC0392B;
    private static final String EXAMPLE = "Bu uygulamayı açmadan önce bir nefes al.\nŞu an gerçekten buna mı vakit ayırmak istiyorsun?";

    private LinearLayout list;
    private TextView permState;
    private Button permBtn;
    private TextView restrictHelp;
    private Button detailsBtn;
    private Switch onSwitch;

    private int dp(float v) {
        return NoteView.dp(this, v);
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(GREEN);
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(0xFFF4F1EA);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(16), dp(16), dp(16), dp(32));
        sv.addView(col);

        TextView h = text("Uygulama Notu", 26, true, 0xFF1F2A26);
        col.addView(h);
        col.addView(text("Seçtiğin uygulama her açıldığında, ona yazdığın not ekranın üstünde çıkar. Okuyunca sağ üstteki ✕ ile kapatırsın; istersen “Vazgeç” ile ana ekrana dönersin.", 15, false, 0xFF4A5550));

        // izin karti
        LinearLayout perm = card(col);
        perm.addView(text("1. İzin", 17, true, 0xFF1F2A26));
        permState = text("", 15, true, RED);
        perm.addView(permState);
        perm.addView(text("Hangi uygulamanın açıldığını görebilmesi için Erişilebilirlik ayarlarında “Uygulama Notu”nu açman gerekiyor. Uygulama ekrandaki yazıları okumaz, internete bağlanmaz; notların yalnızca bu telefonda durur.", 14, false, 0xFF4A5550));
        permBtn = button("Erişilebilirlik ayarlarını aç", true);
        permBtn.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        perm.addView(permBtn);
        restrictHelp = text("Ayar gri görünüyor ya da “Kısıtlanmış ayar” diyorsa (Android 13 ve üstü, mağaza dışından kurulan uygulamalar): aşağıdaki düğmeyle uygulama bilgisini aç → sağ üstteki ⋮ menüsü → “Kısıtlanmış ayarlara izin ver”. Sonra yukarıdaki düğmeyle tekrar dene.", 13, false, 0xFF6B5B2E);
        perm.addView(restrictHelp);
        detailsBtn = button("Uygulama bilgisini aç", false);
        detailsBtn.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
        perm.addView(detailsBtn);

        // acik / kapali
        LinearLayout on = card(col);
        onSwitch = new Switch(this);
        onSwitch.setText("Notlar açık");
        onSwitch.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        onSwitch.setTypeface(Typeface.DEFAULT_BOLD);
        onSwitch.setChecked(Store.isOn(this));
        onSwitch.setOnCheckedChangeListener((x, checked) -> Store.setOn(this, checked));
        on.addView(onSwitch);
        on.addView(text("Kapalıyken hiçbir not çıkmaz; notların silinmez.", 13, false, 0xFF4A5550));

        // notlar
        LinearLayout notes = card(col);
        notes.addView(text("2. Notlarım", 17, true, 0xFF1F2A26));
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        notes.addView(list);
        Button add = button("+ Uygulama ve not ekle", true);
        add.setOnClickListener(v -> pickApp());
        notes.addView(add);

        setContentView(sv);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
    }

    private void refresh() {
        boolean ok = serviceOn();
        permState.setText(ok ? "✓ Açık: notlar çıkacak" : "✗ Kapalı: notların çıkması için izni aç");
        permState.setTextColor(ok ? GREEN : RED);
        permBtn.setText(ok ? "Erişilebilirlik ayarları" : "Erişilebilirlik ayarlarını aç");
        boolean help = !ok && Build.VERSION.SDK_INT >= 33;
        restrictHelp.setVisibility(help ? View.VISIBLE : View.GONE);
        detailsBtn.setVisibility(help ? View.VISIBLE : View.GONE);
        onSwitch.setChecked(Store.isOn(this));

        list.removeAllViews();
        List<Store.Rule> rules = Store.rules(this);
        if (rules.isEmpty()) {
            list.addView(text("Henüz not yok. “Uygulama ve not ekle” ile bir uygulama seç ve notunu yaz.", 14, false, 0xFF6B746F));
        }
        PackageManager pm = getPackageManager();
        for (Store.Rule r : rules) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(0, dp(10), 0, dp(10));
            ImageView icon = new ImageView(this);
            try {
                icon.setImageDrawable(pm.getApplicationIcon(r.pkg));
            } catch (PackageManager.NameNotFoundException e) {
                icon.setImageDrawable(new ColorDrawable(0xFFCCCCCC));
            }
            row.addView(icon, new LinearLayout.LayoutParams(dp(40), dp(40)));
            LinearLayout t = new LinearLayout(this);
            t.setOrientation(LinearLayout.VERTICAL);
            t.setPadding(dp(12), 0, dp(8), 0);
            t.addView(text(r.label, 16, true, 0xFF1F2A26));
            TextView prev = text(r.text, 14, false, 0xFF4A5550);
            prev.setMaxLines(2);
            prev.setEllipsize(TextUtils.TruncateAt.END);
            t.addView(prev);
            row.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            Button del = button("Sil", false);
            del.setOnClickListener(v -> new AlertDialog.Builder(this)
                    .setMessage(r.label + " için not silinsin mi?")
                    .setPositiveButton("Sil", (d, w) -> { Store.remove(this, r.pkg); refresh(); })
                    .setNegativeButton("Vazgeç", null).show());
            row.addView(del, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(42)));
            row.setOnClickListener(v -> editNote(r.pkg, r.label, r.text));
            list.addView(row);
        }
    }

    private boolean serviceOn() {
        String flat = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (flat == null) return false;
        ComponentName me = new ComponentName(this, NoteService.class);
        for (String s : flat.split(":")) {
            ComponentName c = ComponentName.unflattenFromString(s);
            if (me.equals(c)) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------- uygulama secimi
    private static final class App {
        final String pkg;
        final String label;
        final Drawable icon;

        App(String pkg, String label, Drawable icon) {
            this.pkg = pkg;
            this.label = label;
            this.icon = icon;
        }
    }

    private void pickApp() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(16), dp(8), dp(16), 0);
        EditText search = new EditText(this);
        search.setHint("Uygulama ara");
        search.setSingleLine(true);
        box.addView(search);
        ProgressBar wait = new ProgressBar(this);
        box.addView(wait);
        ListView lv = new ListView(this);
        box.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(420)));
        AlertDialog dlg = new AlertDialog.Builder(this).setTitle("Hangi uygulama?").setView(box).setNegativeButton("Vazgeç", null).show();

        Handler ui = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            List<App> apps = loadApps();
            ui.post(() -> {
                wait.setVisibility(View.GONE);
                AppAdapter ad = new AppAdapter(apps);
                lv.setAdapter(ad);
                lv.setOnItemClickListener((p, v, pos, id) -> {
                    App a = ad.get(pos);
                    dlg.dismiss();
                    Store.Rule old = Store.find(this, a.pkg);
                    editNote(a.pkg, a.label, old != null ? old.text : "");
                });
                search.addTextChangedListener(new TextWatcher() {
                    public void beforeTextChanged(CharSequence s, int a, int b2, int c) {}
                    public void onTextChanged(CharSequence s, int a, int b2, int c) {}
                    public void afterTextChanged(Editable s) { ad.filter(s.toString()); }
                });
            });
        }).start();
    }

    private List<App> loadApps() {
        PackageManager pm = getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<App> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo ri : pm.queryIntentActivities(main, 0)) {
            String pkg = ri.activityInfo.packageName;
            if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
            ApplicationInfo ai = ri.activityInfo.applicationInfo;
            out.add(new App(pkg, String.valueOf(ai.loadLabel(pm)), ai.loadIcon(pm)));
        }
        Collator tr = Collator.getInstance(new Locale("tr", "TR"));
        out.sort((a, b) -> tr.compare(a.label, b.label));
        return out;
    }

    private final class AppAdapter extends BaseAdapter {
        private final List<App> all;
        private List<App> shown;

        AppAdapter(List<App> all) {
            this.all = all;
            this.shown = all;
        }

        void filter(String q) {
            String s = q.trim().toLowerCase(new Locale("tr", "TR"));
            if (s.isEmpty()) {
                shown = all;
            } else {
                shown = new ArrayList<>();
                for (App a : all) {
                    if (a.label.toLowerCase(new Locale("tr", "TR")).contains(s)) shown.add(a);
                }
            }
            notifyDataSetChanged();
        }

        App get(int i) {
            return shown.get(i);
        }

        @Override public int getCount() { return shown.size(); }
        @Override public Object getItem(int i) { return shown.get(i); }
        @Override public long getItemId(int i) { return i; }

        @Override
        public View getView(int i, View convert, ViewGroup parent) {
            LinearLayout row = new LinearLayout(MainActivity.this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(4), dp(8), dp(4), dp(8));
            App a = shown.get(i);
            ImageView icon = new ImageView(MainActivity.this);
            icon.setImageDrawable(a.icon);
            row.addView(icon, new LinearLayout.LayoutParams(dp(36), dp(36)));
            TextView t = text(a.label, 16, false, 0xFF1F2A26);
            t.setPadding(dp(12), 0, 0, 0);
            row.addView(t);
            if (Store.find(MainActivity.this, a.pkg) != null) {
                TextView has = text("  · notu var", 13, false, GREEN);
                row.addView(has);
            }
            return row;
        }
    }

    // ---------------------------------------------------------------- not yazma
    private void editNote(String pkg, String label, String current) {
        EditText et = new EditText(this);
        et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        et.setMinLines(4);
        et.setGravity(Gravity.TOP | Gravity.START);
        et.setHint(EXAMPLE);
        et.setText(current);
        et.setSelection(et.getText().length());
        LinearLayout box = new LinearLayout(this);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        box.addView(et, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle(label + " açılınca çıkacak not")
                .setView(box)
                .setPositiveButton("Kaydet", null)
                .setNeutralButton("Dene", null)
                .setNegativeButton("Vazgeç", null)
                .show();
        dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String t = et.getText().toString().trim();
            if (t.isEmpty()) {
                et.setError("Bir not yaz");
                return;
            }
            Store.put(this, new Store.Rule(pkg, label, t));
            dlg.dismiss();
            refresh();
            Toast.makeText(this, serviceOn() ? "Kaydedildi. " + label + " açılınca bu not çıkacak." : "Kaydedildi. Notun çıkması için 1. adımdaki izni aç.", Toast.LENGTH_LONG).show();
        });
        dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v -> {
            String t = et.getText().toString().trim();
            preview(label, t.isEmpty() ? EXAMPLE : t);
        });
    }

    /** Notun uygulamanin ustunde nasil gorunecegi (ayni gorunum). */
    private void preview(String label, String text) {
        Dialog d = new Dialog(this, android.R.style.Theme_Translucent_NoTitleBar_Fullscreen);
        d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        d.setContentView(NoteView.build(this, label, text, v -> d.dismiss(), v -> {
            d.dismiss();
            Toast.makeText(this, "Gerçekte burada ana ekrana dönülür.", Toast.LENGTH_SHORT).show();
        }));
        d.show();
    }

    // ---------------------------------------------------------------- yardimcilar
    private LinearLayout card(LinearLayout parent) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(dp(16));
        c.setBackground(bg);
        c.setPadding(dp(16), dp(14), dp(16), dp(14));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(14);
        parent.addView(c, lp);
        return c;
    }

    private TextView text(String s, float sp, boolean bold, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(4), 0, dp(4));
        return t;
    }

    private Button button(String s, boolean primary) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextColor(primary ? Color.WHITE : GREEN);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(primary ? GREEN : 0x142E7D6B);
        bg.setCornerRadius(dp(12));
        b.setBackground(bg);
        b.setPadding(dp(14), 0, dp(14), 0);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        lp.topMargin = dp(8);
        b.setLayoutParams(lp);
        return b;
    }
}
