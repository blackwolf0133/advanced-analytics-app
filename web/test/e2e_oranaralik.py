"""Ogrenme bolumu: 'Oran araligi karnesi' (pazar x oran araligi) karti. Veri: prova ile uretilmis f/ogren.json -> /tmp/fx_ogren.json"""
import json, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
O = json.load(open("/tmp/fx_ogren.json"))
MOCK = """
window.Native = { dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v), httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) };
localStorage.setItem('aad.fg_ogren', JSON.stringify(%s)); localStorage.setItem('aad.kb_sec', JSON.stringify('ogren'));
""" % json.dumps(O)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8831", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8831/index.html"); pg.wait_for_timeout(400)
        pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(400)
        c = pg.locator(".card", has_text="Oran aralığı karnesi").first; t = c.inner_text(); print(t.replace("\n", " | ")[:700])
        assert "KG Var" in t and "MS 1/2 + 2,5 Üst" in t and "100 TL" in t, t
        assert c.locator("details").count() >= 10; c.locator("summary", has_text="MS 1/2 + KG Var").click(); pg.wait_for_timeout(150)
        c.screenshot(path="/tmp/oranaralik.png")
        b.close()
finally: srv.terminate()
assert not errs, errs
print("ORAN ARALIGI TAMAM")
