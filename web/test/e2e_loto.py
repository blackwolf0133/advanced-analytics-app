"""Loto bolumu: cekilis ekleme (gecerli/gecersiz), 20 cekilis analizi, rastgelelik testi, kolon ve karne."""
import random, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
WWW = pathlib.Path(__file__).resolve().parents[2] / "app/src/main/assets/www"
MOCK = "window.Native = { dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v), httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) }; localStorage.setItem('aad.kb_sec', JSON.stringify('loto'));"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8832", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
random.seed(7)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8832/index.html"); pg.wait_for_timeout(400)
        pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(400)
        t = pg.inner_text("#main"); assert "On Numara" in t and "Sayısal Loto" in t and "Süper Loto" in t and "Şans Topu" in t and "öngörmez" in t, t[:400]
        def add(date, nums):
            pg.fill("#lo-date", date); pg.fill("#lo-nums", nums); pg.click("#lo-add"); pg.wait_for_timeout(150)
        add("2026-12-14", "1 2 3"); assert "22 sayı gerekir" in pg.inner_text("#lo-msg")
        add("2026-12-14", " ".join(["5"] * 22)); assert "iki kez" in pg.inner_text("#lo-msg")
        add("2026-12-14", " ".join(str(x) for x in range(60, 82))); assert "1–80" in pg.inner_text("#lo-msg")
        for i in range(20): add(f"2026-11-{i+1:02d}", " ".join(str(x) for x in random.sample(range(1, 81), 22)))
        t = pg.inner_text("#main"); assert "Son 20 çekilişte sayılar" in t and "rastgelelik testi" in t and "Eğlence kolonu" in t and "Kazanma şansını artırmaz" in t, t[:300]
        assert "Sapma şansla açıklanabilir" in t, "rastgele veride test sapma demedi"
        pg.click("#lo-save"); pg.wait_for_timeout(150)
        # sans topu: arti topu
        pg.click('#lo-tabs [data-g="sans"]'); pg.wait_for_timeout(200)
        add("2026-12-10", "3 9 17 22 30 15"); assert "Artı topu" in pg.inner_text("#lo-msg")
        add("2026-12-10", "3 9 17 22 30 7"); assert "12-10" in pg.inner_text("#main")
        # yeniden yukleme: veri kalici, sonraki cekilis kolonu sonuclandirir
        pg.reload(); pg.wait_for_timeout(500); pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(300)
        pg.click('#lo-tabs [data-g="on"]'); pg.wait_for_timeout(200); assert "20 çekiliş" in pg.inner_text("#lo-tabs"), pg.inner_text("#lo-tabs")
        add("2026-12-30", " ".join(str(x) for x in range(1, 23))); t = pg.inner_text("#main"); assert "Karne" in t and "Rastgele beklenen" in t and "2,75" in t, t[-600:]
        # silme: iki dokunus
        pg.locator(".lo-del").first.click(); pg.wait_for_timeout(100); pg.locator(".lo-del").first.click(); pg.wait_for_timeout(200); assert "19 çekiliş" in pg.inner_text("#lo-tabs") or "20 çekiliş" in pg.inner_text("#lo-tabs")
        pg.screenshot(path="/tmp/loto.png", full_page=False); b.close()
finally: srv.terminate()
assert not errs, errs
print("LOTO TAMAM")
