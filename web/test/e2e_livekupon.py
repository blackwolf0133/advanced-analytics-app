"""Kombine: kupon / liste secimlerinin yaninda canli skor, dakika ve 'su an tutuyor mu' rengi (futbol ESPN, basketbol ESPN)."""
import json, subprocess, sys, time, pathlib, datetime as dt
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
now = dt.datetime.now(dt.timezone.utc); ist = now + dt.timedelta(hours=3); iso = lambda d: d.strftime("%Y-%m-%dT%H:%M:00.000Z")
D = json.loads((HERE / "fixtures/veri_gunluk.json").read_text()); ks = sorted(D["days"])
D["days"] = {(ist - dt.timedelta(days=len(ks) - 1 - i)).strftime("%Y-%m-%d"): D["days"][k] for i, k in enumerate(ks)}
T = D["days"][ist.strftime("%Y-%m-%d")]
T["combo"]["legs"] = [{**T["combo"]["legs"][0], "id": "L1", "lg": "eng.1", "t": iso(now - dt.timedelta(minutes=65)), "h": "Arsenal", "a": "Chelsea", "mk": "1", "label": "MS 1", "res": None},
                      {**T["combo"]["legs"][0], "id": "L2", "lg": "eng.1", "t": iso(now - dt.timedelta(minutes=115)), "h": "Leeds", "a": "Fulham", "mk": "A3.5", "label": "3,5 Alt", "res": None}]
T["g6"]["legs"][0].update({"id": "L1", "lg": "eng.1", "t": iso(now - dt.timedelta(minutes=65)), "h": "Arsenal", "a": "Chelsea", "mk": "G6", "res": None})
BB = {"v": 2, "updated": now.isoformat(), "days": {ist.strftime("%Y-%m-%d"): {"combo": {"built": now.isoformat(), "odds": 1.4, "p": 0.66, "legs": [{"id": f"nba|{iso(now - dt.timedelta(minutes=80))}|New York Knicks", "lg": "nba", "ln": "NBA", "t": iso(now - dt.timedelta(minutes=80)), "h": "New York Knicks", "a": "Miami Heat", "mk": "H1-4.5", "label": "Handikap Knicks -4,5", "odd": 1.4, "mbs": 1, "p": 0.66, "res": None}]}}}, "sum": {}}
ev = lambda i, h, a, hs, as_, state, sn, clk: {"id": i, "date": iso(now), "status": {"displayClock": clk, "type": {"state": state, "name": sn, "shortDetail": clk}}, "competitions": [{"competitors": [{"homeAway": "home", "score": str(hs), "team": {"id": h, "displayName": h}}, {"homeAway": "away", "score": str(as_), "team": {"id": a, "displayName": a}}], "details": []}]}
SOC = {"events": [ev("L1", "Arsenal", "Chelsea", 2, 0, "in", "STATUS_SECOND_HALF", "63'"), ev("L2", "Leeds", "Fulham", 3, 1, "post", "STATUS_FULL_TIME", "FT")]}
NBA = {"events": [{"id": "9", "date": iso(now - dt.timedelta(minutes=80)), "status": {"type": {"state": "in", "shortDetail": "Q3 4:12"}}, "competitions": [{"competitors": [{"homeAway": "home", "score": "71", "team": {"displayName": "New York Knicks"}}, {"homeAway": "away", "score": "60", "team": {"displayName": "Miami Heat"}}]}]}]}
MOCK = """window.__d=%s;window.__b=%s;window.__s=%s;window.__n=%s;window.__calls=0;window.Native={httpGet:(id,url)=>setTimeout(()=>{
 if(url.endsWith('f/gunluk.json'))return AAD.onHttp(id,200,window.__d); if(url.endsWith('b/gunluk.json'))return AAD.onHttp(id,200,window.__b);
 if(url.includes('/soccer/eng.1/scoreboard')){window.__calls++;return AAD.onHttp(id,200,window.__s);} if(url.includes('/basketball/nba/scoreboard'))return AAD.onHttp(id,200,window.__n);
 if(url.includes('/basketball/'))return AAD.onHttp(id,200,'{"events":[]}'); if(url.includes('euroleague'))return AAD.onHttp(id,200,'{"data":[]}'); AAD.onHttp(id,404,'');},20)};""" % tuple(json.dumps(json.dumps(x)) for x in (D, BB, SOC, NBA))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8823", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_context(viewport={"width": 390, "height": 860}, device_scale_factor=2).new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8823/index.html")
        pg.click('#nav [data-v="kombine"]'); pg.wait_for_selector("#ksec"); pg.click('#ksec [data-sec="banko"]')
        pg.wait_for_selector(".lvb", timeout=15000); pg.wait_for_timeout(300)
        b0 = pg.locator(".lv >> nth=0").inner_text(); b1 = pg.locator(".lv >> nth=1").inner_text(); print("canli:", b0, "|", b1)
        assert "63'" in b0 and "2-0" in b0 and pg.locator(".lv >> nth=0 >> .lvb.lok").count() == 1      # MS 1, 2-0 onde: yesil
        assert "Bitti" in b1 and "3-1" in b1 and "✗" in b1 and pg.locator(".lv >> nth=1 >> .lvb.lno").count() == 1   # 3,5 Alt, 4 gol: kaybetti
        pg.locator(".kcard >> nth=0").screenshot(path="/tmp/live_kupon.png")
        pg.click('#ksec [data-sec="gol"]'); pg.click('#k-sub [data-sub="g6"]'); pg.wait_for_selector(".lvb", timeout=5000); g = pg.locator(".lv >> nth=0").inner_text(); print("6+:", pg.locator(".lv >> nth=0").inner_html(), pg.locator(".lv").count()); assert "2-0" in g and pg.locator(".lv >> nth=0 >> .lvb.lno").count() == 1
        pg.click('#ksec [data-sec="basket"]'); pg.wait_for_selector(".lvb", timeout=15000); k = pg.locator(".lv >> nth=0").inner_text(); print("basket:", k)
        assert "Q3" in k and "71-60" in k and pg.locator(".lv >> nth=0 >> .lvb.lok").count() == 1          # -4,5 handikap, 11 fark: yesil
        pg.locator(".kcard >> nth=0").screenshot(path="/tmp/live_basket.png")
        print("hatalar:", errs); assert not errs; b.close()
finally:
    srv.terminate()
