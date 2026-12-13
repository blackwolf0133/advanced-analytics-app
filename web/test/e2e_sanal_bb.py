"""Sanal kupon: basketbol secimleri sonuclanir (bb_daily), skor yazar; baslamis ama sonucu gelmemis mac "baslamamis" gibi
gorunmez ("Oynanıyor" / "Bitti · sonuç bekleniyor")."""
import json, subprocess, sys, time, pathlib, datetime as dt
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
now = dt.datetime.now(dt.timezone.utc); iso = lambda m: (now + dt.timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M:00.000Z"); today = (now + dt.timedelta(hours=3)).strftime("%Y-%m-%d")
bid = f"nba|{iso(-300)}|Portland Trail Blazers"
BB = {"fetched": int(time.time() * 1000), "updated": iso(-10), "days": {today: {"d": today, "combo": {"built": iso(-400), "odds": 1.35, "p": 0.63, "res": "W", "legs": [
  {"id": bid, "lg": "nba", "ln": "NBA", "t": iso(-300), "h": "Portland Trail Blazers", "a": "Atlanta Hawks", "mk": "H2-5.5", "label": "Hnd. 2 (+5,5)", "odd": 1.35, "mbs": 1, "p": 0.63, "res": "W", "sc": [114, 121]}]}}}}
legs = [{"id": bid, "lg": "nba", "t": iso(-300), "h": "Portland Trail Blazers", "a": "Atlanta Hawks", "mk": "H2-5.5", "label": "Hnd. 2 (+5,5)", "odd": 1.35, "mbs": 1, "res": None},
        {"id": "999001", "lg": "eng.1", "t": iso(-40), "h": "Arsenal", "a": "Chelsea", "mk": "1", "label": "MS 1", "odd": 1.6, "mbs": 1, "res": None},
        {"id": "999002", "lg": "eng.1", "t": iso(-200), "h": "Leeds", "a": "Everton", "mk": "1", "label": "MS 1", "odd": 1.7, "mbs": 1, "res": None},
        {"id": "999003", "lg": "eng.1", "t": iso(90), "h": "Spurs", "a": "Fulham", "mk": "1", "label": "MS 1", "odd": 1.8, "mbs": 1, "res": None}]
S = {"kasa0": 1000, "kasa": 900, "slip": [], "seq": 1, "kuponlar": [{"no": 1, "legs": legs, "sizes": [], "misli": 100, "kolon": 1, "tutar": 100, "max": 666, "res": None, "at": iso(-500)}]}
MOCK = """
window.Native = { dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v), httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) };
localStorage.setItem('aad.bb_daily', JSON.stringify(%s)); localStorage.setItem('aad.sanal', JSON.stringify(%s)); localStorage.setItem('aad.kb_sec', JSON.stringify('sanal'));
""" % (json.dumps(BB), json.dumps(S))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8836", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8836/index.html"); pg.wait_for_timeout(400)
        pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(600)
        L = pg.locator(".snc-l"); rows = [L.nth(i).inner_text().replace("\n", " | ") for i in range(L.count())]; print("\n".join(rows))
        assert "Kazandı" in rows[0] and "114 - 121" in rows[0] and "Handikap" in rows[0], rows[0]
        assert "Oynanıyor" in rows[1] and "Bitti · sonuç bekleniyor" in rows[2], rows[1:3]
        assert ":" in rows[3] and "Oynanıyor" not in rows[3]   # baslamamis: saat
        k = pg.evaluate("JSON.parse(localStorage.getItem('aad.sanal')).kuponlar[0].legs[0]"); assert k["res"] == "W" and k["sc"] == [114, 121], k
        pg.locator(".snc").first.screenshot(path="/tmp/sanal_bb.png")
        b.close()
finally: srv.terminate()
assert not errs, errs
print("SANAL BASKETBOL TAMAM")
