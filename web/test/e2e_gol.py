"""Gol bildirimi: kupon maclari servise gider, Ayarlar karti, gol seridi (secim durumlariyla), VAR iptali, deneme dugmesi."""
import json, subprocess, sys, time, pathlib, datetime as dt
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
now = dt.datetime.now(dt.timezone.utc); iso = lambda m: (now + dt.timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M:00.000Z"); today = (now + dt.timedelta(hours=3)).strftime("%Y-%m-%d")
leg = lambda i, mk, lab, t, h, a: {"id": str(i), "io": i, "t": iso(t), "lg": "eng.1", "ln": "Premier Lig", "h": h, "a": a, "mk": mk, "label": lab, "odd": 1.5, "p": 0.6, "res": None}
G = {"fetched": int(time.time() * 1000), "days": {today: {"d": today,
  "combo": {"odds": 1.4, "legs": [leg(101, "KGV", "KG Var", -30, "Arsenal", "Chelsea"), leg(102, "1", "MS 1", 90, "Liverpool", "Everton")]},
  "h4orta": {"odds": 5.2, "legs": [leg(101, "A2.5", "2,5 Alt", -30, "Arsenal", "Chelsea"), leg(103, "U2.5", "2,5 Üst", -400, "Eski", "Mac")]},
  "t2": [{"odds": 1.8, "p": 0.4, "legs": [leg(104, "1X", "ÇŞ 1-X", 60, "Lens", "Lyon")]}],
  "g6": {"legs": [leg(105, "G6", "6+ gol", 30, "Liste", "Maci")]}}}}
MOCK = """
window.__w = []; window.__test = 0;
window.Native = { setGoalWatch: (j, on) => window.__w.push([JSON.parse(j), on]), goalState: () => 'bekliyor', goalTest: () => { window.__test++; },
  dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v),
  httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) };
localStorage.setItem('aad.fg_daily', JSON.stringify(%s));
""" % json.dumps(G)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8826", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8826/index.html"); pg.wait_for_timeout(400)
        W = pg.evaluate("window.__w"); print("WATCH:", W[0])
        L, on = W[0]; ids = [m["id"] for m in L]
        assert on is True and ids == ["101", "104", "102"], ids          # eski mac ve liste maci (g6) yok; saat sirasi
        assert L[0]["picks"] == ["KG Var", "2,5 Alt"] and L[0]["lg"] == "eng.1" and L[0]["h"] == "Arsenal"
        pg.click('#nav [data-v="settings"]'); pg.wait_for_selector("#gol-card"); c = pg.inner_text("#gol-card"); print("KART:", c[:300])
        assert "Gol bildirimi" in c and "sıradaki kupon maçında" in c and "takipte 3 maç" in c
        pg.evaluate("""AAD.onGoal({id:'101',side:1,team:'Chelsea',h:'Arsenal',a:'Chelsea',hs:1,as:1,min:"58'",who:'Cole Palmer (pen.)',iptal:false,picks:['KG Var','2,5 Alt']})"""); pg.wait_for_timeout(500)
        s = pg.inner_text("#golbar"); print("SERIT:", s)
        assert "GOL!" in s and "Chelsea" in s and "1 – 1" in s and "58'" in s and "Cole Palmer (pen.)" in s and "✓ KG Var" in s and "✓ 2,5 Alt" in s
        pg.screenshot(path="/tmp/gol_serit.png")
        pg.evaluate("""AAD.onGoal({id:'101',side:0,team:'Arsenal',h:'Arsenal',a:'Chelsea',hs:2,as:1,min:"71'",who:'Saka',iptal:false})""")
        pg.evaluate("""AAD.onGoal({id:'101',side:-1,team:'',h:'Arsenal',a:'Chelsea',hs:1,as:1,min:"73'",who:'',iptal:true})""")
        pg.click("#golbar .gs-x"); pg.wait_for_timeout(500); s = pg.inner_text("#golbar"); print("SERIT2:", s); assert "2 – 1" in s and "✗ 2,5 Alt" in s
        pg.click("#golbar .gs-x"); pg.wait_for_timeout(500); s = pg.inner_text("#golbar"); print("SERIT3:", s); assert "GOL İPTAL" in s and "VAR" in s
        pg.screenshot(path="/tmp/gol_iptal.png")
        pg.click("#golbar .gol-strip"); pg.wait_for_timeout(300); assert pg.inner_text("#title") == "Kombine"
        pg.click('#nav [data-v="settings"]'); pg.wait_for_selector("#gol-test"); pg.click("#gol-test"); pg.wait_for_timeout(400)
        assert pg.evaluate("window.__test") == 1 and "Deneme Oyuncu" in pg.inner_text("#golbar")
        pg.click("#golbar .gs-x"); pg.wait_for_timeout(400)
        pg.uncheck("#gol-on"); pg.wait_for_timeout(200); W = pg.evaluate("window.__w"); assert W[-1][1] is False
        b.close()
finally:
    srv.terminate()
print("hatalar:", errs); assert not errs
