package com.aad.uygulamanotu;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Uygulamanin ustunde cikan not: karartilmis zemin, ortada kart, sag ustte X. Servis ve "Dene" ayni gorunumu kullanir. */
final class NoteView {
    private NoteView() {}

    static int dp(Context c, float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, c.getResources().getDisplayMetrics()));
    }

    /**
     * @param onClose X'e basinca
     * @param onHome  "Ana ekrana don"e basinca (null ise dugme gosterilmez)
     */
    static View build(Context c, String appLabel, String text, View.OnClickListener onClose, View.OnClickListener onHome) {
        FrameLayout root = new FrameLayout(c);
        root.setBackgroundColor(0xCC000000);
        root.setClickable(true);            // alttaki uygulamaya dokunulmasin: once not okunur, sonra X
        root.setFocusable(false);

        LinearLayout card = new LinearLayout(c);
        card.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFFFFF6D5);
        bg.setCornerRadius(dp(c, 22));
        card.setBackground(bg);
        card.setPadding(dp(c, 22), dp(c, 14), dp(c, 14), dp(c, 22));
        card.setElevation(dp(c, 12));

        LinearLayout head = new LinearLayout(c);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = new TextView(c);
        title.setText(appLabel == null || appLabel.isEmpty() ? "Bir dakika" : appLabel + " açılmadan önce");
        title.setTextColor(0xFF6B5B2E);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        head.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        TextView x = new TextView(c);
        x.setText("✕");
        x.setContentDescription("Kapat");
        x.setTextColor(0xFF3A3220);
        x.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        x.setGravity(Gravity.CENTER);
        GradientDrawable xb = new GradientDrawable();
        xb.setShape(GradientDrawable.OVAL);
        xb.setColor(0x1A000000);
        x.setBackground(xb);
        x.setOnClickListener(onClose);
        head.addView(x, new LinearLayout.LayoutParams(dp(c, 48), dp(c, 48)));
        card.addView(head);

        ScrollView sv = new ScrollView(c);
        TextView body = new TextView(c);
        body.setText(text);
        body.setTextColor(0xFF221C10);
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        body.setTypeface(Typeface.DEFAULT_BOLD);
        body.setLineSpacing(0, 1.2f);
        body.setPadding(0, dp(c, 10), dp(c, 8), dp(c, 6));
        sv.addView(body);
        card.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

        if (onHome != null) {
            Button home = new Button(c);
            home.setText("Vazgeç, ana ekrana dön");
            home.setAllCaps(false);
            home.setTextColor(Color.WHITE);
            GradientDrawable hb = new GradientDrawable();
            hb.setColor(0xFF2E7D6B);
            hb.setCornerRadius(dp(c, 14));
            home.setBackground(hb);
            home.setOnClickListener(onHome);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(c, 50));
            lp.topMargin = dp(c, 14);
            lp.rightMargin = dp(c, 8);
            card.addView(home, lp);
        }

        // Kart ekranin ortasinda; uzun yazida en fazla ekranin %70'i, sonra kaydirilir
        int maxH = (int) (c.getResources().getDisplayMetrics().heightPixels * 0.7f);
        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        clp.leftMargin = clp.rightMargin = dp(c, 24);
        card.setMinimumHeight(dp(c, 160));
        root.addView(card, clp);
        card.post(() -> {
            if (card.getHeight() > maxH) {
                FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) card.getLayoutParams();
                p.height = maxH;
                card.setLayoutParams(p);
            }
        });
        return root;
    }
}
