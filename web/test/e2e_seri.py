"""15 gunluk seri kartlari: futbol banko, Teyitli 2'li (alt kisimda) ve basketbol banko; Bugun ozetindeki seri satirlari.
Veri: canli veri dalindan alinmis f/gunluk.json ve b/gunluk.json (store.seri tools/seri.mjs ile hesaplanmis) -> /tmp/fx_*.json"""
import json, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
G = json.load(open("/tmp/fx_g.json")); B = json.load(open("/tmp/fx_b.json"))
MOCK = """
window.Native = { dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v), httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) };
localStorage.setItem('aad.fg_daily', JSON.stringify(%s)); localStorage.setItem('aad.bb_daily', JSON.stringify(%s));
""" % (json.dumps(G), json.dumps(B))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8829", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
def sec(pg, s):
    pg.evaluate("s => localStorage.setItem('aad.kb_sec', JSON.stringify(s))", s); pg.click('#nav [data-v="roulette"]'); pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(300)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8829/index.html"); pg.wait_for_timeout(400)
        sec(pg, "banko"); c = pg.locator(".card", has_text="15 günlük seri · banko #1").first; t = c.inner_text(); print("FUTBOL:", t.replace("\n", " | ")[:500])
        S = G["seri"]["combo"]; assert f"Seri {S['no']}" in t and "Önceki seriler" in t and "Seri 1 · 24.11–08.12" in t, t
        assert c.locator(".streak span").count() == 15; c.screenshot(path="/tmp/seri_futbol.png")
        sec(pg, "teyit"); cards = pg.locator("#main .card"); last = cards.nth(cards.count() - 1).inner_text(); print("T2 (son kart):", last.replace("\n", " | ")[:500])
        assert "15 günlük seri · Teyitli 2'li" in last and "Kutuda o günün tutan / toplam kupon" in last, last
        pg.locator(".card", has_text="15 günlük seri · Teyitli 2'li").first.screenshot(path="/tmp/seri_t2.png")
        sec(pg, "basket"); t = pg.locator(".card", has_text="15 günlük seri · basketbol banko").first.inner_text(); print("BASKET:", t.replace("\n", " | ")[:400]); assert "Seri 1" in t and "15. gün" in t
        sec(pg, "ozet"); n1 = pg.locator(".ozr [data-oyna]").count(); n2 = pg.locator(".kcard.guclu [data-oyna]").count(); print("ozet oyna:", n1, "guclu oyna:", n2)
        import datetime as _dt; _now = _dt.datetime.now(_dt.timezone.utc).isoformat(); _td = (_dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(hours=3)).strftime("%Y-%m-%d")
        _fut = [l for l in ((G["days"].get(_td) or {}).get("guclu") or {}).get("legs", []) if l["t"] > _now and not l.get("res")]
        assert n2 >= (1 if _fut else 0), (n2, len(_fut))   # bugunun guclu listesi henuz kurulmadiysa (gece) dugme beklenmez
        t = pg.inner_text("#main"); i = t.find("15 günlük seriler"); print("OZET:", t[i:i + 300].replace("\n", " | ")); assert i >= 0 and "Teyitli 2'li" in t[i:i + 300]
        b.close()
finally: srv.terminate()
assert not errs, errs
print("SERI TAMAM")
