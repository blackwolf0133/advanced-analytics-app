"""Uygulama ici guncelleme: yeni surum bandi, Ayarlar karti, izin ve ilerleme durumlari (Native taklidi)."""
import subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
MOCK = """
window.__calls = []; window.__perm = false;
window.Native = {
  appVersion: () => 49,
  installUpdate: () => { window.__calls.push('install'); return window.__perm ? 'ok' : 'izin'; },
  httpGet: (id, url) => setTimeout(() => { if (url.includes('app/build.gradle')) return AAD.onHttp(id, 200, "defaultConfig {\\n versionCode 51\\n versionName '0.36.0'\\n}"); AAD.onHttp(id, 404, ''); }, 20),
};
"""
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8825", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8825/index.html")
        pg.wait_for_selector("#upd-bar", timeout=8000); bar = pg.inner_text("#upd-bar"); print("BANT:", bar); assert "0.36.0" in bar and "Güncelle" in bar
        pg.click('#nav [data-v="settings"]'); pg.wait_for_selector("#upd-card"); c = pg.inner_text("#upd-card"); print("KART:", c)
        assert "Yüklü sürüm" in c and "0.36.0" in c and "Yeni sürüm var" in c and "Şimdi güncelle" in c
        pg.fill("#main input", "elle yazilan") if pg.locator("#main input[type=text]").count() else None
        pg.click('#upd-card [data-upd="go"]'); pg.wait_for_timeout(150); assert pg.evaluate("window.__calls.length") == 1 and "izin" in pg.inner_text("#toast")
        pg.evaluate("window.__perm = true"); pg.click('#upd-bar [data-upd="go"]'); pg.wait_for_timeout(150)
        pg.evaluate("AAD.onUpdate('iniyor', 40)"); pg.wait_for_timeout(100)
        assert "%40" in pg.inner_text("#upd-bar") and "İndiriliyor… %40" in pg.inner_text("#upd-card")
        pg.screenshot(path="/tmp/update.png")
        pg.evaluate("AAD.onUpdate('kuruluyor', 100)"); pg.wait_for_timeout(100); assert "Güncelle”ye dokun" in pg.inner_text("#upd-card")
        pg.evaluate("AAD.onUpdate('hata:indirilemedi', 0)"); pg.wait_for_timeout(100); assert "Güncelleme olmadı: indirilemedi" in pg.inner_text("#upd-card")
        b.close()
finally:
    srv.terminate()
print("hatalar:", errs); assert not errs
