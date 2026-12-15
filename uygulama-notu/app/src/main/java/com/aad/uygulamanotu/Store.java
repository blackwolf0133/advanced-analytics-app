package com.aad.uygulamanotu;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Notlar: hangi uygulamada hangi yazi cikacak. Telefonda (SharedPreferences) saklanir, hicbir yere gonderilmez. */
final class Store {
    static final String PREFS = "notlar";
    static final String KEY_RULES = "kurallar";
    static final String KEY_ON = "acik";

    static final class Rule {
        final String pkg;
        final String label;
        final String text;

        Rule(String pkg, String label, String text) {
            this.pkg = pkg;
            this.label = label;
            this.text = text;
        }
    }

    private Store() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isOn(Context c) {
        return prefs(c).getBoolean(KEY_ON, true);
    }

    static void setOn(Context c, boolean on) {
        prefs(c).edit().putBoolean(KEY_ON, on).apply();
    }

    static List<Rule> rules(Context c) {
        List<Rule> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(KEY_RULES, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                out.add(new Rule(o.getString("pkg"), o.optString("label", o.getString("pkg")), o.optString("text", "")));
            }
        } catch (JSONException ignored) {
            // bozuk kayit: bos liste
        }
        return out;
    }

    static Rule find(Context c, String pkg) {
        for (Rule r : rules(c)) {
            if (r.pkg.equals(pkg)) return r;
        }
        return null;
    }

    /** Ekler ya da ayni uygulamanin notunu degistirir. */
    static void put(Context c, Rule rule) {
        List<Rule> list = rules(c);
        boolean replaced = false;
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i).pkg.equals(rule.pkg)) {
                list.set(i, rule);
                replaced = true;
            }
        }
        if (!replaced) list.add(rule);
        save(c, list);
    }

    static void remove(Context c, String pkg) {
        List<Rule> list = rules(c);
        List<Rule> keep = new ArrayList<>();
        for (Rule r : list) {
            if (!r.pkg.equals(pkg)) keep.add(r);
        }
        save(c, keep);
    }

    private static void save(Context c, List<Rule> list) {
        JSONArray a = new JSONArray();
        try {
            for (Rule r : list) {
                a.put(new JSONObject().put("pkg", r.pkg).put("label", r.label).put("text", r.text));
            }
        } catch (JSONException ignored) {
            return;
        }
        prefs(c).edit().putString(KEY_RULES, a.toString()).apply();
    }
}
