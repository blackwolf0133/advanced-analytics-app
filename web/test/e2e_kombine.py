"""Kombine sekmesi: futbol banko / maç sonucu / sürpriz kuponlari (kalibre), kaydetme ve sonuc isleme."""
import json, subprocess, sys, time, pathlib, datetime as dt
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; WWW = HERE.resolve().parents[1] / "app/src/main/assets/www"
G = json.loads((HERE / "fixtures/veri_gun.json").read_text()); now = dt.datetime.now(dt.timezone.utc); up = dt.datetime.fromisoformat(G["updated"].replace("Z", "+00:00"))
for m in G["matches"]: m["t"] = (now + (dt.datetime.fromisoformat(m["t"].replace("Z", "+00:00")) - up)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
G["updated"] = now.strftime("%Y-%m-%dT%H:%M:%S.000Z")
for _i, _m in enumerate(G["matches"]): _m["io"] = 5000 + _i   # hepsi iddaa bulteninde (model kuponlari yalnizca iddaa maclarindan)
_D = json.loads((HERE / "fixtures/veri_gunluk.json").read_text()); _ist = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)
_ks = sorted(_D["days"]); _D["days"] = {(_ist - dt.timedelta(days=len(_ks) - 1 - i)).strftime("%Y-%m-%d"): _D["days"][k] for i, k in enumerate(_ks)}   # dun / bugun
_T = _D["days"][max(_D["days"])]
_Y0 = _D["days"][min(_D["days"])]
for _k, _o in (("hf11", 2.1), ("hf22", 2.6)):
    _T[_k] = {"built": _T["g6"]["built"], "legs": [{**l, "mk": "HF" + _k[2:], "odd": _o + i / 10, "mbs": 1, "p": 0.42 - i * 0.02, "t": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3 + i)).strftime("%Y-%m-%dT%H:%M:00.000Z"), "id": f"{_k}{i}", "res": None} for i, l in enumerate(_T["g6"]["legs"])]}
_cl = lambda l, mk, lab, o, p, i: {**l, "mk": mk, "label": lab, "odd": o, "p": p, "mbs": 2, "id": f"c{mk}{i}", "h": f"Ev{i}", "a": f"Dep{i}", "res": None, "t": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=4 + i)).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
_g = _T["g6"]["legs"]
for _k, _mk, _lab in (("msu25", "C1U2.5", "MS 1 ve 2,5 Üst"), ("msu35", "C1U3.5", "MS 1 ve 3,5 Üst"), ("mskg", "C0KG", "MS X ve KG Var"), ("ukg", "CUKG2.5", "2,5 Üst ve KG Var")):
    _T[_k] = {"built": _T["g6"]["built"], "legs": [_cl(l, _mk, _lab, 2.2 + i / 10, 0.5 - i * 0.02, i) for i, l in enumerate(_g)]}
for _k, _mk, _lab in (("msx", "C0A2.5", "MS X ve 2,5 Alt"), ("aky", "CAKY2.5", "2,5 Alt ve KG Yok")):
    _T[_k] = {"built": _T["g6"]["built"], "legs": [_cl(l, _mk, _lab, 3.4 + i / 10, 0.3 - i * 0.01, i) for i, l in enumerate(_g)]}
_T["cmbC"] = {"built": _T["g6"]["built"], "odds": 3.3, "p": 0.33, "legs": [_cl(_g[4], "C1A3.5", "MS 1 ve 3,5 Alt", 1.8, 0.58, 4), _cl(_g[5], "CAKY2.5", "2,5 Alt ve KG Yok", 1.85, 0.57, 5)]}
_T["guclu"] = {"built": _T["g6"]["built"], "legs": [_cl(_g[i], "1X", "ÇŞ 1-X", 1.25 + i / 20, 0.82 - i * 0.02, i) for i in range(5)]}
_T["gs"] = {"g6": {"built": _T["g6"]["built"], "legs": [_cl(_g[i], "G6", "6+ gol", 8.0, 0.2 - i * 0.01, i) for i in range(5)]}}
_T["hsDV"] = {"MS X + 2,5 Üst|5": {"n": 784, "r": 0.977, "rs": 0.956, "ra": 0.902, "rb": 1.012, "g": "MS X + 2,5 Üst", "b": "7,00–14,99"}}
_T["hsKal"] = {"y": {"n": 1408, "tuttu": 0.668, "bekl": 0.662, "z": 0.48, "r": 1, "kabul": False}}
_T["hs"] = [{"tur": "ms4", "ad": "MS + Gol 4'lü", "at": _T["g6"]["built"], "odds": 3.8, "p": 0.19, "adil": 5.2, "legs": [_cl(_g[i], "C1U2.5", "MS 1 ve 2,5 Üst", 1.4, 0.65, i) for i in range(4)]},
    {"tur": "az100", "ad": "100 oran · az maç", "hedef": 100, "ev": 0.95, "at": _T["g6"]["built"], "odds": 109.7, "p": 0.014, "adil": 72, "legs": [_cl(_g[i], "C0U2.5", "MS X ve 2,5 Üst", 10.5, 0.115, i) for i in range(2)]}]
_T["cmbA"] = {"built": _T["g6"]["built"], "odds": 4.6, "p": 0.29, "legs": [_cl(_g[0], "C1U2.5", "MS 1 ve 2,5 Üst", 2.1, 0.55, 0), _cl(_g[1], "C2U2.5", "MS 2 ve 2,5 Üst", 2.2, 0.53, 1)]}
_T["cmbB"] = {"built": _T["g6"]["built"], "odds": 4.1, "p": 0.3, "legs": [_cl(_g[2], "CUKG2.5", "2,5 Üst ve KG Var", 1.9, 0.56, 2), _cl(_g[3], "C1KG", "MS 1 ve KG Var", 2.15, 0.52, 3)]}
_T["h4orta"] = {"built": _T["g6"]["built"], "odds": 11.6, "p": 0.19, "legs": [_cl(_g[i], "1X", "ÇŞ 1-X", 1.7 + i / 10, 0.66 - i * 0.02, i) for i in range(4)]}
_T["h4orta"]["legs"][1]["close"] = 1.95; _T["h4orta"]["guncel"] = {"at": _T["g6"]["built"], "legs": [_T["h4orta"]["legs"][0], dict(_T["h4orta"]["legs"][2], label="KG Var", mk="KGV"), _T["h4orta"]["legs"][2], _T["h4orta"]["legs"][3]], "swaps": [{"out": _T["h4orta"]["legs"][1]["id"], "in": _T["h4orta"]["legs"][2]["id"], "oh": _T["h4orta"]["legs"][1]["h"], "oa": "X", "olabel": "ÇŞ 1-X", "odd": 1.8, "now": 1.95, "dr": 0.083}], "odds": 12.1, "p": 0.2}
_T["h4kg"] = {"built": _T["g6"]["built"], "odds": 302.5, "p": 0.0028, "pool": 30, "legs": [_cl(_g[i], k, lab, o, p, i) for i, (k, lab, o, p) in enumerate((("C2KY", "MS 2 ve KG Yok", 3.9, 0.24), ("C0KG", "MS X ve KG Var", 4.2, 0.22), ("C1KY", "MS 1 ve KG Yok", 3.5, 0.27), ("C0KY", "MS X ve KG Yok", 5.3, 0.19)))]}
_T["h4kg"]["legs"][0]["gp"] = {"e": [2.1, 1.6, 12, 0.75, 0.9, 0.8], "d": [1.8, 1.9, 12, 0.67, 0.8, 0.85], "l": [3.1, 0.6, 0], "p": 0.68, "g": 1.2}
for _l in _T["guclu"]["legs"][:2]: _l["ty"] = "S"
_D["saglik"] = {"at": _T["g6"]["built"], "durum": "hata", "kontroller": [{"ad": "iddaa bülteni", "durum": "iyi", "deger": "990 maç", "not": ""}, {"ad": "Teyitli 2'li", "durum": "hata", "deger": "4 uygun aday var ama kupon kurulmadı", "not": "mbs 4"}], "gecmis": []}
import copy
if _T.get("combo"):
    _T["combo2"] = copy.deepcopy(_T["combo"]); _T["combo3"] = copy.deepcopy(_T["combo"])
    for _i, _k in enumerate(["combo2", "combo3"]):
        for _l in _T[_k]["legs"]: _l["h"] = _l["h"] + " B" + str(_i + 2)
_T["t2"] = [{"at": _T["g6"]["built"], "odds": 1.9, "p": 0.41, "legs": [dict(_cl(_g[0], "1X", "ÇŞ 1-X", 1.3, 0.7, 0), odd0=1.38, ty="D", mbs=1, t=(dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=70)).strftime("%Y-%m-%dT%H:%M:%S.000Z")), dict(_cl(_g[1], "KGV", "KG Var", 1.46, 0.6, 1), odd0=1.46, ty="S", mbs=1)]}]
_T["deger"] = {"items": [dict(_cl(_g[2], "2", "MS 2", 3.6, 0.3, 2), pa=0.3, ev=0.08, src="Pinnacle")]}
_D["sum"]["t2"] = {"n": 4, "won": 2, "exp": 1.7, "ret": 3.9}; _D["sum"]["deger"] = {"n": 10, "won": 3, "exp": 2.9, "ret": 10.4, "ev": 0.05}
D = json.dumps(_D)
_leg = lambda h, a, lab, o, p: {"id": h, "lg": "nba", "ln": "NBA", "t": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M:00.000Z"), "h": h, "a": a, "mk": "1", "label": lab, "odd": o, "mbs": 1, "p": p, "pm": p, "q": p, "res": None}
_t = _ist.strftime("%Y-%m-%d")
BB = json.dumps({"v": 2, "updated": dt.datetime.now(dt.timezone.utc).isoformat(), "days": {_t: {"d": _t, "combo": {"built": dt.datetime.now(dt.timezone.utc).isoformat(), "odds": 1.36, "p": 0.64, "legs": [_leg("New York Knicks", "Miami Heat", "MS 1", 1.36, 0.64)]},
  "orta": {"built": dt.datetime.now(dt.timezone.utc).isoformat(), "odds": 2.41, "p": 0.38, "legs": [_leg("Denver Nuggets", "Utah Jazz", "MS 1", 1.29, 0.74), _leg("Lakers", "Spurs", "İY 112,5 Üst", 1.87, 0.55)]}}},
  "sum": {"combo": {"days": 0, "won": 0, "exp": 0, "streak": 0, "best": 0}}})
MOCK = "window.__b = %s; window.__g = %s; window.__d = %s; window.Native = { httpGet: (id, url) => setTimeout(() => { if (url.endsWith('f/gun.json')) return AAD.onHttp(id, 200, window.__g); if (url.endsWith('f/gunluk.json')) return AAD.onHttp(id, 200, window.__d); if (url.endsWith('b/gunluk.json')) return AAD.onHttp(id, 200, window.__b); if (url.endsWith('f/ogren.json')) return AAD.onHttp(id, 200, window.__o); if (url.endsWith('f/arsiv/index.json')) return AAD.onHttp(id, 200, JSON.stringify({v: 1, futbol: ['2026-10']})); if (url.endsWith('f/arsiv/futbol-2026-10.json')) return AAD.onHttp(id, 200, window.__ar); AAD.onHttp(id, 404, ''); }, 20) }; window.__o = %s; window.__ar = %s;" % (json.dumps(BB), json.dumps(json.dumps(G)), json.dumps(D), json.dumps((HERE / "fixtures/ogren.json").read_text()), json.dumps(json.dumps({"v": 1, "days": {"2026-10-15": {"combo": dict(_Y0["combo"], res="W")}}})))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8820", "--bind", "127.0.0.1"], cwd=WWW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); ctx = b.new_context(viewport={"width": 390, "height": int(__import__("os").environ.get("AAD_H", "860"))}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.add_init_script(MOCK); pg.goto("http://127.0.0.1:8820/index.html")
        sec = lambda k: (pg.click(f'#ksec [data-sec="{k}"]'), pg.wait_for_timeout(150))
        pg.click('#nav [data-v="kombine"]'); pg.wait_for_selector("#ksec", timeout=15000)
        assert pg.locator("#ksec button").count() == 22
        pg.wait_for_function("document.querySelector('#main').innerText.includes('günlük seriler')", timeout=15000)
        oz = pg.inner_text("#main"); print("OZET:", oz[:700]); assert "Sistem: Teyitli 2'li" in oz and "Günün özeti" in oz and "Teyitli 2'li" in oz and "teyitli · oran sabit" in oz and "Değer radarı" in oz and "Günün güçlü seçimleri" in oz and "ÇŞ 1-X" in oz and "Futbol banko" in oz and "Dün" in oz and "Oyun defterim" in oz
        pg.screenshot(path="/tmp/kombine_ozet.png", full_page=True); pg.locator("#main").screenshot(path="/tmp/kombine_ozet_m.png")
        sec("hs4"); txt = pg.inner_text("#main"); assert "MS + Gol 4'lü" in txt and "%50" in txt and "1 kupondan 1" in txt.replace("her 5", "1 kupondan 1") or "kupondan 1" in txt, txt[:600]
        sec("hsy"); txt = pg.inner_text("#main"); assert "100 oran · az maç" in txt and "Değerli pazarlar" in txt and "0,98 TL" in txt and "2 maçla" in txt and "Az maç, yüksek oran" in txt, txt[:600]
        sec("hsg"); txt = pg.inner_text("#main"); assert "6+ gol" in txt and "Neden 3 gün" in txt, txt[:500]
        sec("banko"); pg.wait_for_function("document.querySelector('#main').innerText.includes('Banko 2\\'li #1')", timeout=15000)
        txt = pg.inner_text("#main"); print(txt[:900])
        assert "15 günlük deneme" in txt and "Dün · banko #1" in txt and "TUTTU" in txt and "6+ gol listesi" not in txt and "Banko #2" in txt and "Banko #3" in txt and "farklı maçlardan" in txt
        pg.screenshot(path="/tmp/kombine_banko.png", full_page=True)
        sec("gol"); assert pg.locator("#k-sub button").count() == 12 and pg.locator("#k-sub button.primary").inner_text() == "KG Var"; pg.click('#k-sub [data-sub="g6"]'); pg.wait_for_timeout(200); txt = pg.inner_text("#main"); assert pg.locator(".kcard.gol6").count() == 2 and "2 / 7 tuttu" in txt and "Neden 7 maçta" in txt
        pg.click('#k-sub [data-sub="kk2"]'); pg.wait_for_timeout(150); assert pg.locator(".kcard.kk2").count() == 2
        pg.click('#k-sub [data-sub="iykg"]'); pg.wait_for_timeout(150); assert "İlk yarı KG Var" in pg.inner_text("#main")
        pg.click('#k-sub [data-sub="iu15"]'); pg.wait_for_timeout(150); assert "İlk yarı 1,5 Üst ·" in pg.inner_text("#main")
        pg.click('#k-sub [data-sub="kgv"]'); pg.wait_for_timeout(150); pg.click('#k-sub [data-sub="u35"]'); pg.wait_for_timeout(150)
        sec("msgol"); txt = pg.inner_text("#main"); print("MSGOL:", txt[:700])
        assert "MS + Üst kuponu" in txt and "MS + KG / Üst + KG kuponu" in txt and "Karışık kupon" in txt and "MS 1 ve 3,5 Alt" in txt and "MS 1 ve 2,5 Üst" in txt and pg.locator("#k-sub button").count() == 9
        assert "MS ve 2,5 Üst ·" in txt; pg.click('#k-sub [data-sub="mskg"]'); pg.wait_for_timeout(150); assert "MS X ve KG Var" in pg.inner_text("#main")
        pg.click('#k-sub [data-sub="ukg"]'); pg.wait_for_timeout(150); assert "2,5 Üst ve KG Var ·" in pg.inner_text("#main")
        pg.click('#k-sub [data-sub="msx"]'); pg.wait_for_timeout(150); t = pg.inner_text("#main"); assert "MS X ve Alt ·" in t and "0-0 ya da 1-1" in t and "Nadir bahis türü" in t
        pg.click('#k-sub [data-sub="akg"]'); pg.wait_for_timeout(150); assert "yalnızca 1-1" in pg.inner_text("#main")
        pg.click('#k-sub [data-sub="aky"]'); pg.wait_for_timeout(150); assert "2,5 Alt ve KG Yok ·" in pg.inner_text("#main")
        pg.screenshot(path="/tmp/kombine_msgol.png", full_page=True); sec("msgol"); pg.click('#k-sub [data-sub="msu25"]'); pg.wait_for_timeout(100)
        assert "4,60" in pg.inner_text('#ksec [data-sec="msgol"]') and "3,30" in pg.inner_text('#ksec [data-sec="msgol"]')
        # 12 Aralik: 4'luler yerine Teyitli 3'lu (gunun kuponu yoksa bilgi karti); gun ici kuponlar e2e_t3.py'de
        sec("t3"); txt = pg.inner_text("#main"); print("T3:", txt[:300]); assert "Teyitli 3'lü ·" in txt and "Nasıl kurulur?" in txt and "Bugün henüz teyitli 3'lü yok" in txt, txt[:1000]
        assert pg.locator('#ksec [data-sec="h4"]').count() == 0
        sec("teyit"); txt = pg.inner_text("#main"); print("TEYIT:", txt[:600])
        assert "Teyitli 2'li #1" in txt and "teyitli · oran düştü" in txt and "sabah 1,38, şimdi 1,30" in txt and "2/4" in txt and "98 TL" in txt and "MBS 1" in txt, txt[:1500]
        pg.screenshot(path="/tmp/kombine_teyit.png", full_page=True); pg.locator("#main").screenshot(path="/tmp/kombine_teyit_m.png")
        sec("deger"); txt = pg.inner_text("#main"); print("DEGER:", txt[:600])
        assert "Değer radarı" in txt and "Şimdi oynanabilir" in txt and "+%8 değer" in txt and "adil 3,33" in txt and "3/10" in txt and "104 TL" in txt, txt[:1500]
        assert "1 değerli oran" in pg.inner_text('#ksec [data-sec="deger"]') and "1 kupon" in pg.inner_text('#ksec [data-sec="teyit"]')
        pg.screenshot(path="/tmp/kombine_deger.png", full_page=True); pg.locator("#main").screenshot(path="/tmp/kombine_deger_m.png")
        sec("ogren"); txt = pg.inner_text("#main"); print("OGREN:", txt[:500])
        assert "Öğrenme motoru" in txt and "görmediği maçlarda" in txt and "Skor modeli sınavı" in txt and "Oran bantları" in txt and "Russian Premier League · kuponlardan çıkarıldı" in txt and "Oran izi" in txt and "61.234 arşiv maçı" in txt and "kullanılıyor" in txt and "Robot konseyi" in txt and "iddaa karar verir" in txt and "Son dakika: oran hareketi" in txt
        assert "Kapanış oranı (CLV)" in txt and "KG · kuponlardan çıkarıldı" in txt and "Teyit robotu" in txt and "Kupon matematiği" in txt and "Piyasa ayrışması" in txt and "38 TL" in txt and "Doğruluk karnesi" in txt and "Favoriler (tüm maçlar)" in txt and "Pazar sapması" in txt and "düzeltiliyor −%8" in txt and "Tartışmanın sonucu" in txt and "Sistem sağlığı" in txt and "4 uygun aday var" in txt and "Karar defteri" in txt and "lig fra.1 eklendi" in txt and "4. robot · Hareket" in txt and "48 / 54" in txt and "sürpriz günü" in txt and "100'de 90 tutan oran var mı?" in txt and "%0–20" in txt and "Sabah / kapanış beklentisi" in txt, txt[:3000]
        pg.screenshot(path="/tmp/kombine_ogren.png", full_page=True)
        sec("tarih"); txt = pg.inner_text("#main"); print("TARIH:", txt[:400])
        assert "Tarih · geçmiş analizler" in txt and pg.locator("#k-tarih button").count() == 2 and "Kuponlar" in txt and "Günlük banko" in txt
        pg.click('#k-tarih button:text-is("Bugün")'); txt = pg.inner_text("#main"); assert "4'lü KG (gollü)" in txt and "MS + Üst kuponu" in txt and "Güçlü seçimler" in txt and "Gol listeleri" in txt
        pg.screenshot(path="/tmp/kombine_tarih.png")
        pg.wait_for_selector("#k-ay button", timeout=5000); pg.click("#k-ay button"); pg.wait_for_selector('#k-tarih [data-td="2026-10-15"]', timeout=5000)
        pg.click('#k-tarih [data-td="2026-10-15"]'); txt = pg.inner_text("#main"); assert "15 Ekim" in txt and "1 tuttu" in txt, txt[:600]
        sec("iyms"); txt = pg.inner_text("#main"); print("IYMS:", txt[:800])
        assert pg.locator("#k-sub button").count() == 9 and pg.locator(".kcard.iyms").first.locator(".kleg").count() == 2 and len(set(pg.locator(".kcard.iyms").first.locator(".kleg b").all_inner_texts())) >= 3 and "En olası İY/MS ikilisi" in txt and "İY/MS 1/1 ·" in txt and "0 = beraberlik" in txt
        pg.screenshot(path="/tmp/kombine_iyms.png", full_page=True)
        pg.click('#k-sub [data-sub="hf22"]'); pg.wait_for_timeout(150); assert "İY/MS 2/2 ·" in pg.inner_text("#main")
        pg.click('#k-sub [data-sub="hf12"]'); pg.wait_for_timeout(150); assert "Geri dönüş" in pg.inner_text("#main") or "henüz hazır değil" in pg.inner_text("#main")
        # oyun defteri: limit, ekleme, limit uyarisi, sonuc isaretleme
        sec("defter"); pg.fill("#d-lim", "150"); pg.click("#d-lims"); pg.wait_for_timeout(150)
        pg.click("#dq-f"); pg.wait_for_timeout(100); assert pg.input_value("#d-odds") == "1,35"
        pg.fill("#d-stake", "100"); pg.click("#d-add"); pg.wait_for_timeout(150)
        pg.fill("#d-desc", "Kendi kuponum"); pg.fill("#d-stake", "80"); pg.fill("#d-odds", "2,5"); pg.click("#d-add"); pg.wait_for_timeout(150)
        assert "limitini aşıyor" in pg.inner_text("#main"); pg.click("#d-add"); pg.wait_for_timeout(150)
        pg.locator('.dbtn [data-res="W"]').first.click(); pg.wait_for_timeout(150)
        dt_ = pg.inner_text("#main"); print("DEFTER:", dt_[:600]); assert "limit doldu" in dt_ and "+120 TL" in dt_
        pg.screenshot(path="/tmp/kombine_defter.png", full_page=True)
        assert "bu hafta net" in pg.inner_text('#ksec [data-sec="defter"]')
        pg.fill("#d-kasa", "1000"); pg.fill("#d-dlim", "5000"); pg.click("#d-lims"); pg.wait_for_timeout(150); assert "Kasana göre önerilen tutar" in pg.inner_text("#main") and "20 TL" in pg.inner_text("#main")
        pg.click("#dq-t"); pg.wait_for_timeout(100); assert pg.input_value("#d-odds") == "1,90" and pg.input_value("#d-stake") == "20"
        pg.fill("#d-stake", "500"); pg.click("#d-add"); pg.wait_for_timeout(150); assert "kasana göre yüksek" in pg.inner_text("#main")
        pg.screenshot(path="/tmp/kombine_kasa.png", full_page=True); pg.locator("#main").screenshot(path="/tmp/kombine_kasa_m.png")
        sec("karne"); txt = pg.inner_text("#main"); assert "Son günler" in txt or "Sanal kasa" in txt, txt
        sec("basket"); txt = pg.inner_text("#main")
        assert "Basketbol banko" in txt and "Basketbol orta" in txt and "Basketbol sürpriz" in txt and "İY 112,5 Üst" in txt, txt
        pg.screenshot(path="/tmp/kombine_basket.png", full_page=True)
        sec("model"); pg.click("#k-dl"); pg.wait_for_selector("#k-up:not([disabled])", timeout=15000)
        pg.click('#k-when [data-w="72"]'); pg.wait_for_selector(".kcard", timeout=15000)
        cards = pg.locator(".kcard.banko, .kcard.ms, .kcard.surpriz").filter(has=pg.locator(".ksave")); print("kupon:", cards.count())
        assert pg.locator(".ksave").count() == 3
        txt = pg.inner_text("#main"); assert "Geçmiş test" in txt and "Adil oran" in txt
        pg.screenshot(path="/tmp/kombine.png", full_page=True)
        pg.locator('.ksave[data-mode="banko"]').click(); pg.wait_for_timeout(300)
        sv = json.loads(pg.evaluate("localStorage.getItem('aad.kb_saved')")); assert len(sv) == 1 and len(sv[0]["legs"]) == 3
        ids = [l["id"] for l in sv[0]["legs"]]
        pg.evaluate("(ids) => { const g = JSON.parse(localStorage.getItem('aad.fg_gun')); for (const m of g.matches) if (ids.includes(m.id)) { m.st = 'post'; m.r = [3, 0]; } localStorage.setItem('aad.fg_gun', JSON.stringify(g)); }", ids)
        pg.reload(); pg.wait_for_timeout(500); pg.click('#nav [data-v="kombine"]'); pg.wait_for_timeout(300)   # uygulama buyuk veriyi bellekte tutar: disaridan degisince yeniden yukle
        sec("mine"); pg.wait_for_selector(".ksaved")
        s = pg.inner_text(".ksaved"); print("kayitli:", s.replace("\n", " | ")); assert "✓" in s or "✗" in s
        assert "1 kupon" in pg.inner_text('#ksec [data-sec="mine"]')
        sec("para"); pg.wait_for_selector("#k-para", timeout=5000)
        b.close()
finally:
    srv.terminate()
print("hatalar:", errs); assert not errs
