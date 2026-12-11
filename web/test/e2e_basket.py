"""Basketbol ekrani uctan uca: gercek EuroLeague verisi (veri dalindaki dosya) taklit koprusuyle indirilir; lig secimi, maclar, sonuclar, karne, siralama."""
import json, subprocess, sys, time, pathlib, datetime as dt
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
EL = json.loads((HERE / "fixtures/veri_euroleague.json").read_text()); IDX = (HERE / "fixtures/veri_index.json").read_text()
now = dt.datetime.now(dt.timezone.utc)
EL["upcoming"] = [[(now + dt.timedelta(hours=5 + 3 * i)).strftime("%Y-%m-%dT%H:%M:00.000Z"), u[1], u[2], u[3]] for i, u in enumerate(EL["upcoming"][:6])]
EL["updated"] = now.isoformat()
BCL = json.loads((HERE / "fixtures/veri_bcl.json").read_text()); BCL["updated"] = now.isoformat()
BCL["upcoming"] = [[(now + dt.timedelta(hours=8 + 2 * i)).strftime("%Y-%m-%dT%H:%M:00.000Z"), u[1], u[2], u[3]] for i, u in enumerate(BCL["upcoming"][:5])]
ix = json.loads(IDX); ix["basket"] += [{"id": "bcl", "name": "FIBA Şampiyonlar Ligi (BCL)", "country": "Avrupa"}, {"id": "fec", "name": "FIBA Europe Cup", "country": "Avrupa"}]; IDX = json.dumps(ix)
u0, u1 = EL["upcoming"][0], EL["upcoming"][1]
ORAN = {"v": 2, "updated": now.isoformat(), "ts": {"euroleague": 15.5}, "g": {f"euroleague|{u0[0]}|{u0[1]}": {"tot": [140.5, 1.85, 1.85], "pu": 0.5, "ms": [2.6, 1.45]}, f"euroleague|{u1[0]}|{u1[1]}": {"tot": [190.5, 1.8, 1.9], "pu": 0.49}}, "sum": {"all": {"n": 20, "w": 12, "exp": 12.4, "pl": 1.6}, "strong": {"n": 5, "w": 3, "exp": 3.4, "pl": 0.5}, "U": {"n": 10, "w": 6, "exp": 6.1, "pl": 0.8}, "A": {"n": 10, "w": 6, "exp": 6.3, "pl": 0.8}}, "recent": [{"h": "Real Madrid", "a": "Barcelona", "L": 165.5, "T": 172.1, "side": "U", "res": "W", "sc": [90, 85]}]}
DATA = {"index.json": IDX, "b/euroleague.json": json.dumps(EL), "b/bcl.json": json.dumps(BCL), "b/oran.json": json.dumps(ORAN)}
MOCK = "window.__d = %s; window.Native = { httpGet: (id, url, h) => setTimeout(() => { const k = Object.keys(window.__d).find((k) => url.endsWith('/veri/' + k) || url.endsWith('@veri/' + k)); k ? AAD.onHttp(id, 200, window.__d[k]) : AAD.onHttp(id, 404, 'Not Found'); }, 50) };" % json.dumps(DATA)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8812", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = b.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, has_touch=True).new_page()
        pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "404" not in m.text else None)
        pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8812/index.html"); pg.click('#nav [data-v="basket"]')
        # varsayilan: butun ligler. Taklitte yalnizca EuroLeague ve BCL var; digerleri alinamaz ama bunlar yine iner
        assert pg.input_value("#b-lg") == "all" and "veri yok" in pg.inner_text("#main"); pg.click("#b-all"); pg.wait_for_selector("#b-tabs", timeout=60000)
        print("bildirim:", pg.inner_text("#toast")[:120]); assert "2 lig indirildi" in pg.inner_text("#toast")
        opts = pg.eval_on_selector_all("#b-lg option", "o => o.map(x => x.textContent)"); print("ligler:", len(opts), opts[:4]); assert len(opts) == 15 and pg.eval_on_selector_all("#b-lg optgroup", "g => g.map(x => x.label)")[:2] == ["Türkiye", "Avrupa"]
        tags = pg.eval_on_selector_all("#b-body .lgtag", "t => t.map(x => x.firstChild.textContent.trim())"); print("yaklasan (butun ligler):", len(tags), sorted(set(tags))); assert len(tags) == 11 and set(tags) == {"EuroLeague", "FIBA Şampiyonlar Ligi (BCL)"}
        body = pg.inner_text("#b-body"); assert "baraj 140,5" in body and "ÜST +" in body and "baraj 190,5" in body and "ALT −" in body and "iddaa barajı" in body, body[:900]
        pg.locator("#b-body .card", has_text="baraj 140,5").first.screenshot(path="/tmp/bb_line.png")
        assert "iddaa bülteninde değil" in pg.inner_text("#b-body") and pg.locator("#b-body .itag:not(.no)").count() == 2
        pg.check("#b-iddaa"); pg.wait_for_timeout(250); assert pg.locator("#b-body .card .tiles").count() == 2, pg.locator("#b-body .card .tiles").count(); pg.uncheck("#b-iddaa"); pg.wait_for_timeout(250)
        c0 = pg.locator("#b-body .card", has_text="baraj 140,5").first.inner_text(); print("iddaa favori karti:", c0.replace("\n", " | ")[:420])
        assert "Favori · iddaa" in c0 and u0[2] in c0.split("Favori · iddaa")[1][:60] and "iddaa oranlarından" in c0 and "Model (ikinci görüş)" in c0, c0   # deplasman favori (1,45) secilir
        c1 = pg.locator("#b-body .card", has_text="baraj 190,5").first.inner_text(); assert "Favori · model" in c1 and "yalnızca model" in c1
        pg.click('#b-tabs [data-t="line"]'); pg.wait_for_timeout(300); lt = pg.inner_text("#b-body"); print("baraj farki:", lt[:400].replace("\n", " | "))
        assert "Baraj farkı" in lt and "140,5" in lt and "190,5" in lt and "Hepsi (%58+)" in lt and "12/20" in lt
        pg.screenshot(path="/tmp/bb_baraj.png"); pg.click('#b-tabs [data-t="games"]')
        pg.screenshot(path="/tmp/phone_bb_all.png")
        pg.click('[data-r="ABD"]'); assert "uyan maç yok" in pg.inner_text("#b-body"); pg.click('[data-r="Avrupa"]'); pg.click('[data-m="0.7"]'); n70 = pg.locator("#b-body .lgtag").count(); assert n70 < 11
        pg.click('[data-t="results"]'); rows = pg.locator("#b-body .res").count(); print("sonuclar (butun ligler):", rows, pg.inner_text("#b-body .card >> nth=1")[:80].replace("\n", " ")); assert rows > 3
        pg.click('[data-m="0.5"]'); pg.click('[data-t="games"]')
        pg.select_option("#b-lg", "euroleague"); pg.wait_for_selector("#b-tabs", timeout=30000)
        txt = pg.inner_text("#main"); assert "842 maç" in txt and "2024-25, 2025-26, 2026-27" in txt, txt[:300]
        n = pg.locator("#b-body .tiles").count(); print("yaklasan kart:", n, "|", pg.inner_text("#b-body .card >> nth=1").replace("\n", " | ")[:200]); assert n >= 4; pg.screenshot(path="/tmp/phone_bb.png")
        pg.click('[data-t="results"]'); marks = pg.locator("#b-body .mark").count(); oks = pg.locator("#b-body .mark.ok").count(); print("sonuclar:", marks, "satir,", oks, "tutan"); assert marks > 5 and 0 < oks < marks
        pg.click('[data-t="match"]'); pg.select_option("#b-a", index=3); pg.check("#b-n"); t = pg.inner_text("#b-body"); assert "Tarafsız saha" in t and "ev avantajı" not in t
        pg.click('[data-t="eval"]'); print("karne:", pg.inner_text("#b-body .tiles").replace("\n", " ")[:300]); assert "Ev avantajı (veriden)" in pg.inner_text("#b-body"); pg.screenshot(path="/tmp/phone_bb_eval.png")
        pg.click('[data-t="table"]'); assert pg.locator("#b-body tbody tr").count() == 20
        pg.click('#nav [data-v="roulette"]'); pg.click('#nav [data-v="basket"]'); assert pg.input_value("#b-lg") == "euroleague" and pg.locator("#b-tabs").count() == 1
        # model toplam sayida zayif (karne beklenenin %85'inin altinda): taraf onerilmez, Baraj farki sekmesinde uyari
        pg.evaluate("() => { const o = JSON.parse(localStorage.getItem('aad.bb_oran')); o.sum = { all: { n: 225, w: 103, exp: 138.7, pl: -56.8 }, U: { n: 159, w: 65, exp: 98.1, pl: -52.7 }, A: { n: 66, w: 38, exp: 40.6, pl: -4 } }; localStorage.setItem('aad.bb_oran', JSON.stringify(o)); }")
        pg.reload(); pg.wait_for_timeout(500); pg.click('#nav [data-v="basket"]'); pg.wait_for_timeout(500)
        pg.select_option("#b-lg", "all"); pg.wait_for_selector("#b-tabs", timeout=20000); pg.click('#b-tabs [data-t="games"]'); pg.wait_for_timeout(300)
        cz = pg.locator("#b-body .card", has_text="baraj 140,5").first.inner_text(); print("zayif model:", cz.replace("\n", " | ")[-330:])
        assert "taraf önerilmiyor" in cz and "103 kez" in cz and "ÜST +" not in cz, cz
        pg.click('#b-tabs [data-t="line"]'); pg.wait_for_timeout(300); lz = pg.inner_text("#b-body"); assert "model barajı yenemiyor" in lz and "Taraf (bilgi)" in lz, lz[:400]
        print("hatalar:", errs); b.close()
finally:
    srv.terminate()
assert not errs
