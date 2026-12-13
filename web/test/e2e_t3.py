"""Teyitli 3'lu bolumu (4'lulerin yerine): kuponlar, teyit satiri, karne + eski 4'lu karnesi, 15 gunluk seri, ozet satiri,
eski 'h4' bolum secimi -> 't3'. Veri: veri dalinin gunluk analizi uzerinde tools/test/prova.mjs ile bugunun saatleri simule
edilerek uretilmis f/gunluk.json (/tmp/vd9) -> T3_FIX ortam degiskeni ile verilir."""
import json, os, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
G = json.load(open(os.environ.get("T3_FIX", "/tmp/vd9/f/gunluk.json"))); G["fetched"] = int(time.time() * 1000)
import datetime as _dt
_td = (_dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(hours=3)).strftime("%Y-%m-%d")
_src = max(d for d, T in G["days"].items() if T.get("t3"))   # fikstur gunu bugune tasinir (test tarihten bagimsiz)
if _src != _td: G["days"][_td] = G["days"].pop(_src)
_now = _dt.datetime.now(_dt.timezone.utc)
for _c in G["days"][_td]["t3"]:   # mac saatleri de ileri alinir: "sanal oyna" yalnizca baslamamis maclarda cikar
    for _l in _c["legs"]: _l["res"] = None; _l["t"] = (_now + _dt.timedelta(minutes=90)).strftime("%Y-%m-%dT%H:%M:00.000Z")
    _c["res"] = None
MOCK = """
window.Native = { dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v), httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) };
localStorage.setItem('aad.fg_daily', JSON.stringify(%s)); localStorage.setItem('aad.kb_sec', JSON.stringify('h4'));
""" % json.dumps(G)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8834", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8834/index.html"); pg.wait_for_timeout(400)
        pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(400)
        t = pg.inner_text("#main"); print(t[:300].replace("\n", " | "))
        assert "Teyitli 3'lü ·" in t and "Nasıl kurulur?" in t and "Eski 4'lü kuponlar" in t, t[:600]   # eski 'h4' secimi t3'e yonlenir
        assert pg.locator("#ksec [data-sec='t3']").count() == 1 and pg.locator("#ksec [data-sec='h4']").count() == 0
        n = pg.locator(".kcard", has_text="Teyit:").count(); print("t3 kupon:", n); assert n >= 1
        assert pg.locator(".kcard", has_text="Teyit:").first.locator("[data-oynaall]").count() == 1
        pg.locator(".kcard", has_text="Teyit:").first.screenshot(path="/tmp/t3_kupon.png")
        assert "15 günlük seri · Teyitli 3'lü" in t
        pg.evaluate("() => localStorage.setItem('aad.kb_sec', JSON.stringify('ozet'))"); pg.click('#nav [data-v="roulette"]'); pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(300)
        o = pg.inner_text("#main"); assert "Teyitli 3'lü" in o, o[:500]
        b.close()
finally: srv.terminate()
assert not errs, errs
print("T3 TAMAM")
