"""Sanal oyun: + Oyna ile ekle/cikar, tum kuponu ekle, alt serit, sanal kasa, kombine/sistem, misli, oyna ve sonuclandirma."""
import json, subprocess, sys, time, pathlib, datetime as dt
from math import comb
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
now = dt.datetime.now(dt.timezone.utc); iso = lambda m: (now + dt.timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M:00.000Z"); today = (now + dt.timedelta(hours=3)).strftime("%Y-%m-%d")
leg = lambda i, mk, lab, t, h, a, odd=1.5: {"id": str(i), "io": i, "t": iso(t), "lg": "eng.1", "ln": "Premier Lig", "h": h, "a": a, "mk": mk, "label": lab, "odd": odd, "p": 0.6, "res": None}
G = {"fetched": int(time.time() * 1000), "updated": iso(-30), "days": {today: {"d": today,
  "combo": {"built": iso(-60), "odds": 3.38, "p": 0.3, "legs": [leg(201, "1", "MS 1", 120, "Arsenal", "Chelsea", 1.5), leg(202, "U1.5", "1,5 Üst", 150, "Liverpool", "Everton", 1.5), leg(203, "1X", "ÇŞ 1-X", 180, "Lens", "Lyon", 1.5)]},
  "kgv": {"built": iso(-60), "legs": [leg(204, "KGV", "KG Var", 200, "Roma", "Lazio", 1.8), leg(205, "KGV", "KG Var", -30, "Basladi", "Mac", 1.7)]}}}}
MOCK = """
window.Native = { dbRead: (k) => localStorage.getItem('aad.' + k) || '', dbWrite: (k, v) => localStorage.setItem('aad.' + k, v),
  httpGet: (id, url) => setTimeout(() => AAD.onHttp(id, 404, ''), 10) };
if (!localStorage.getItem('aad.fg_daily')) localStorage.setItem('aad.fg_daily', JSON.stringify(%s));
""" % json.dumps(G)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8827", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
def sec(pg, s):
    pg.evaluate("s => localStorage.setItem('aad.kb_sec', JSON.stringify(s))", s); pg.click('#nav [data-v="roulette"]'); pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(250)
def slip(pg): return pg.evaluate("JSON.parse(localStorage.getItem('aad.sanal')||'{}').slip||[]")
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 390, "height": 860}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e) + str(e.stack)[:600])); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8827/index.html"); pg.wait_for_timeout(400)
        sec(pg, "banko")
        btn = pg.locator("[data-oyna]"); n0 = btn.count(); print("OYNA dugmesi (banko):", n0); assert n0 >= 3, errs
        assert pg.locator("[data-oynaall]").count() >= 1
        assert pg.inner_text("#sanalbar").strip() == ""
        btn.first.click(); pg.wait_for_timeout(200)
        assert btn.first.inner_text() == "✓ Kuponda" and len(slip(pg)) == 1; bar = pg.inner_text("#sanalbar"); print("SERIT:", bar); assert "1" in bar and "maç" in bar
        btn.first.click(); pg.wait_for_timeout(200); assert btn.first.inner_text() == "+ Oyna" and len(slip(pg)) == 0 and pg.inner_text("#sanalbar").strip() == ""
        pg.locator("[data-oynaall]").first.click(); pg.wait_for_timeout(200); assert len(slip(pg)) == 3, slip(pg); pg.screenshot(path="/tmp/sanal_banko.png")
        assert "Kombine" == pg.inner_text("#title")
        sec(pg, "gol"); ob = pg.locator("[data-oyna]"); print("OYNA dugmesi (gol/KG):", ob.count()); assert ob.count() == 1   # baslamis mac icin dugme yok
        ob.first.click(); pg.wait_for_timeout(200); assert len(slip(pg)) == 4 and slip(pg)[3]["label"] == "KG Var"
        # ayni mactan ikinci secim eskisinin yerine gecer
        pg.evaluate("""() => { const d = JSON.parse(document.querySelector('[data-oyna]').dataset.oyna); d.mk = 'KGY'; d.label = 'KG Yok'; d.odd = 2; document.querySelector('[data-oyna]').dataset.oyna = JSON.stringify(d); }""")
        pg.locator("[data-oyna]").first.click(); pg.wait_for_timeout(200); s = slip(pg); assert len(s) == 4 and s[3]["mk"] == "KGY", s
        pg.click("#sn-bar"); pg.wait_for_timeout(300); assert pg.inner_text("#sanalbar").strip() == ""
        t = pg.inner_text("#main"); assert "Sanal kasanı oluştur" in t
        pg.fill("#sn-kasa0", "1.000"); pg.click("#sn-basla"); pg.wait_for_timeout(250)
        t = pg.inner_text("#main"); print(t[:900]); assert "1.000 TL" in t and "4 maç" in t
        # kombine: 1 kolon, oran 1.5^3*2 = 6.75, misli 10 -> 10 TL (min 50 uyarisi)
        assert "6,75" in t and "iddaa'da en düşük kupon bedeli 50 TL" in t
        pg.click('#sn-sys [data-sys="2"]'); pg.wait_for_timeout(150); pg.click('#sn-sys [data-sys="3"]'); pg.wait_for_timeout(150)
        pg.fill("#sn-misli", "20"); pg.press("#sn-misli", "Tab"); pg.wait_for_timeout(250)
        t = pg.inner_text("#sn-kupon"); kol = comb(4, 2) + comb(4, 3); print("KUPON:", t)
        assert "Sistem 2-3" in t and str(kol) in t and f"{kol * 20} TL" in t
        pg.locator("[data-sndel]").nth(1).click(); pg.wait_for_timeout(200); assert len(slip(pg)) == 3
        t = pg.inner_text("#sn-kupon"); assert "Sistem 2" in t and f"{comb(3, 2) * 20} TL" in t   # 3 macta sistem 3 = kombine, sistem 2 kalir
        pg.click("#sn-oyna"); pg.wait_for_timeout(300)
        S = pg.evaluate("JSON.parse(localStorage.getItem('aad.sanal'))"); k = S["kuponlar"][0]; print("KUPON KAYIT:", {x: k[x] for x in ("no", "sizes", "misli", "kolon", "tutar", "max")}, "kasa", S["kasa"])
        assert k["sizes"] == [2] and k["kolon"] == 3 and k["tutar"] == 60 and S["kasa"] == 940 and S["slip"] == []
        t = pg.inner_text("#main"); assert "#1 · Sistem 2" in t and "Sürüyor · 0/3" in t and "Kupon Tutarı" in t and "Maks. Kazanç" in t and "Maç Sonucu:" in t, t
        # canli skor: 201 canli 1-0 (MS 1 su an tutuyor), 202 baslamadi
        pg.evaluate("g => localStorage.setItem('aad.fg_gun', JSON.stringify(g))", {"matches": [{"id": "201", "lg": "eng.1", "st": "in", "r": [1, 0], "r1": [1, 0], "clock": "67'", "sn": "2nd Half"}]}); pg.reload(); pg.wait_for_timeout(400)   # uygulama buyuk veriyi bellekte tutar: disari yazinca yeniden yukle
        pg.evaluate("() => { localStorage.setItem('aad.kb_sec', JSON.stringify('banko')); }"); sec(pg, "sanal")
        t = pg.inner_text("#sn-kuponlar"); print("CANLI:", t.replace("\n", " | ")[:400]); assert "1 - 0" in t and "Canlı · şu an tutuyor" in t and "67'" in t, t
        pg.locator(".snc").first.screenshot(path="/tmp/sanal_kupon.png")
        pg.screenshot(path="/tmp/sanal_oyun.png", full_page=True)
        # sonuc: 201 W, 202 L, 204 W (KGY 2.0) -> tutan kolon 201x204 = 1.5*2 = 3 x 20 misli = 60
        legs = k["legs"]; ids = [l["id"] for l in legs]; print("ids", ids)
        D = pg.evaluate("JSON.parse(localStorage.getItem('aad.fg_daily'))"); T = D["days"][today]
        for l in T["combo"]["legs"]:
            l["res"] = {"201": "W", "202": "L", "203": "W"}[l["id"]]
        pg.evaluate("d => localStorage.setItem('aad.fg_daily', JSON.stringify(d))", D)
        # 204 KGY: gunluk veride KGV var (farkli pazar) -> skordan hesaplanir
        pg.evaluate("g => localStorage.setItem('aad.fg_gun', JSON.stringify(g))", {"matches": [{"id": "204", "st": "post", "r": [2, 0], "r1": [1, 0]}]}); pg.reload(); pg.wait_for_timeout(400)
        sec(pg, "sanal"); S = pg.evaluate("JSON.parse(localStorage.getItem('aad.sanal'))"); k = S["kuponlar"][0]
        marks = {l["id"]: l["res"] for l in k["legs"]}; print("SONUC:", marks, k.get("odeme"), S["kasa"])
        exp = {i: r for i, r in {"201": "W", "202": "L", "203": "W", "204": "W"}.items() if i in ids}
        assert marks == exp, marks
        W = [l for l in k["legs"] if l["res"] == "W"]; pay = round(sum(a["odd"] * c["odd"] for i, a in enumerate(W) for c in W[i + 1:]) * 20, 2)
        assert k["res"] == ("W" if pay else "L") and k["odeme"] == pay and S["kasa"] == round(940 + pay, 2)
        t = pg.inner_text("#main"); assert ("Kazandı" in t) if pay else ("Kaybetti" in t)
        # tekrar acinca bir daha odenmez
        sec(pg, "banko"); sec(pg, "sanal"); assert pg.evaluate("JSON.parse(localStorage.getItem('aad.sanal')).kasa") == S["kasa"]
        pg.click("#sn-sifir"); pg.wait_for_timeout(100); assert "Emin misin" in pg.inner_text("#sn-sifir"); pg.click("#sn-sifir"); pg.wait_for_timeout(200)
        assert "Sanal kasanı oluştur" in pg.inner_text("#main")
        pg.evaluate("localStorage.removeItem('aad.fg_gun')"); pg.reload(); pg.wait_for_timeout(400)  # sahte fg_gun (yalniz sonuc) futbol ekrani icin eksik
        # diger ekranlar bozulmadi
        for v in ("football", "roulette", "settings"): pg.click(f'#nav [data-v="{v}"]'); pg.wait_for_timeout(200)
        b.close()
finally: srv.terminate()
assert not errs, errs
print("SANAL OYUN TAMAM")
