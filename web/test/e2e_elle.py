"""Yuzen pencere: elle sayi girisi (otomatik okuma aksarsa son cikan sayi), geri alma ve top modunda gizlenme."""
import json, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).parent)); import e2e_helpers as H
WWW = pathlib.Path(__file__).resolve().parents[2] / "app/src/main/assets/www"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8817", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
spins = lambda ov: [x["v"] for x in json.loads(ov.evaluate("localStorage.getItem('aad.roulette')"))["sessions"][0]["spins"]]
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); ctx = b.new_context(viewport={"width": 356, "height": 628}, device_scale_factor=3, has_touch=True)
        pg = ctx.new_page(); pg.goto("http://127.0.0.1:8817/index.html"); pg.click("#new")
        for n in (5, 12, 30):                                       # uygulamada uc sayi (okunmus gecmis yerine)
            pg.click(f'.pad button:text-is("{n}")')
        ov = ctx.new_page(); ov.on("pageerror", lambda e: errs.append(str(e))); ov.add_init_script(H.MOCK); ov.goto("http://127.0.0.1:8817/overlay.html")
        ov.wait_for_selector("#man"); assert spins(ov) == [5, 12, 30], spins(ov)
        ov.click("#man"); assert ov.evaluate("document.body.className") == "full man"; assert "Kayıtta son sayı: 30" in ov.inner_text("#manlast")
        ov.screenshot(path="/tmp/elle_pad.png")
        ov.click('#manpad [data-n="17"]'); assert ov.evaluate("document.body.className") == ""; assert spins(ov) == [5, 12, 30, 17], spins(ov)
        assert "Elle eklendi: 17" in ov.inner_text("#status") and "son gelen 17" in ov.inner_text("#info") or "son tahmin tuttu" in ov.inner_text("#info")
        ov.click("#man"); ov.click("#manundo"); assert spins(ov) == [5, 12, 30], spins(ov)          # yanlis giris geri alinir
        ov.click("#man"); ov.click('#manpad [data-n="0"]'); assert spins(ov)[-1] == 0
        ov.click("#man"); ov.click("#manclose"); assert spins(ov)[-1] == 0                          # kapat: hicbir sey eklenmez
        ov.screenshot(path="/tmp/elle_mini.png")
        ov.click("#top", position={"x": 20, "y": 20}); assert ov.evaluate("document.body.className") == "ball"; assert not ov.is_visible("#man")
        print("oturum:", spins(ov), "| hatalar:", errs); b.close()
finally:
    srv.terminate()
assert not errs
