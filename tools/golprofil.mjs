// GOL PROFILI ROBOTU: takimlarin son maclarinda ne kadar gol attigi / yedigi ve liglerin gol karakteri. Kaynak: f/sezon.json
// (ESPN'in ~1 yillik bitmis maclari, devre skoruyla). Her mac icin yalnizca O MACTAN ONCEKI maclar kullanilir (ileriye donuk).
//  Takim: son 12 maci (butun turnuvalar) -> attigi/yedigi ortalama, mac toplami, KG, 2,5/3,5 ust, 6+ gol, iki yarida KG orani.
//  Lig: son 150 gun -> mac basi gol ve ayni oranlar.
//  Profil ihtimali (her pazar): iki takimin son maclarindaki gerceklesme sayisi lig oranina dogru buzulur:
//    p = (K * lig + ev_tutan + dep_tutan) / (K + ev_mac + dep_mac),  K = 60  (son 120 gunluk ileriye donuk testte secildi: K 20-80, N 6-15 denendi)
// Bu ihtimal ogrenme motorunda iddaa ile yarisir (konsey yontemi: yigilmis lojistik, eski %60 / yeni %40, t >= 2);
// kanitlanirsa listelerde ve kuponlarda iddaa ihtimalini duzeltir, kanitlanmazsa yalnizca bilgi olarak gosterilir.
const DAY = 864e5, LIG_GUN = 150; let N = 12, K = 60;
/** Ayar (ileriye donuk testle secilir). */
export function setGP(o = {}) { if (o.N) N = o.N; if (o.K) K = o.K; }
export const GPK = {   // pazar -> (ev golu, dep golu, ev IY, dep IY) -> tuttu mu; ht: devre skoru gerekir
  KGV: { f: (h, a) => h > 0 && a > 0 }, 'U1.5': { f: (h, a) => h + a >= 2 }, 'U2.5': { f: (h, a) => h + a >= 3 }, 'U3.5': { f: (h, a) => h + a >= 4 },
  G6: { f: (h, a) => h + a >= 6 }, KK2: { f: (h, a, h1, a1) => h1 > 0 && a1 > 0 && h - h1 > 0 && a - a1 > 0, ht: true },
  IYKG: { f: (h, a, h1, a1) => h1 > 0 && a1 > 0, ht: true }, IU05: { f: (h, a, h1, a1) => h1 + a1 >= 1, ht: true }, IU15: { f: (h, a, h1, a1) => h1 + a1 >= 2, ht: true },
};
const r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;

/** sezon ev ({ id: [ymd, lg, iso, hid, aid, h, a, h1, a1, ..., hName, aName] }) -> takim ve lig gecmisleri (zamana gore sirali). */
export function indexOf(ev) {
  const team = new Map(), lig = new Map(), rows = [];
  for (const [id, r] of Object.entries(ev || {})) { const t = Date.parse(r[2]); if (!Number.isFinite(t) || r[5] == null || r[6] == null) continue;
    rows.push({ id, t, lg: r[1], hn: r[13], an: r[14], h: r[5], a: r[6], h1: r[7], a1: r[8] }); }
  rows.sort((x, y) => x.t - y.t);
  for (const x of rows) {
    const g = { id: x.id, t: x.t, h: x.h, a: x.a, h1: x.h1, a1: x.a1 };
    if (x.hn) (team.get(x.hn) || team.set(x.hn, []).get(x.hn)).push({ ...g, home: true });
    if (x.an) (team.get(x.an) || team.set(x.an, []).get(x.an)).push({ ...g, home: false });
    (lig.get(x.lg) || lig.set(x.lg, []).get(x.lg)).push(g);
  }
  return { team, lig, rows };
}
/** t anindan once biten son n kayit (ikili arama). */
function before(list, t, n) { if (!list) return []; let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].t < t) lo = m + 1; else hi = m; } return list.slice(Math.max(0, lo - n), lo); }
function teamStat(L, name) {
  if (!L.length) return null; let gf = 0, ga = 0; const c = {}, n = {};
  for (const g of L) { const f = g.home ? g.h : g.a, a = g.home ? g.a : g.h; gf += f; ga += a;
    for (const [k, S] of Object.entries(GPK)) { if (S.ht && g.h1 == null) continue; n[k] = (n[k] || 0) + 1; c[k] = (c[k] || 0) + (S.f(g.h, g.a, g.h1, g.a1) ? 1 : 0); } }
  const sc = L.filter((g) => (g.home ? g.h : g.a) > 0).length, cc = L.filter((g) => (g.home ? g.a : g.h) > 0).length;
  return { ad: name, n: L.length, gf: r2(gf / L.length), ga: r2(ga / L.length), att: r2(sc / L.length), yed: r2(cc / L.length), c, m: n };
}
function ligStat(L) {
  if (!L.length) return null; const c = {}, n = {}; let tot = 0;
  for (const g of L) { tot += g.h + g.a; for (const [k, S] of Object.entries(GPK)) { if (S.ht && g.h1 == null) continue; n[k] = (n[k] || 0) + 1; c[k] = (c[k] || 0) + (S.f(g.h, g.a, g.h1, g.a1) ? 1 : 0); } }
  return { n: L.length, tot: r2(tot / L.length), r: Object.fromEntries(Object.keys(GPK).map((k) => [k, n[k] >= 15 ? r3(c[k] / n[k]) : null])) };
}
/** Genel oranlar (lig verisi az olan ligler icin). */
export function genel(I, t) { const L = before(I.rows, t, 4000); return ligStat(L); }
/**
 * Maca ait gol profili: { ev, dep, lig, p: { pazar: profil ihtimali }, gol: 0-100 "gollu mac" puani }.
 * lig verisi < 30 macsa genel oranlar kullanilir.
 */
export function profil(I, lg, home, away, t, G = null) {
  const lgL = before(I.lig.get(lg), t, 400).filter((g) => g.t >= t - LIG_GUN * DAY), L0 = lgL.length >= 30 ? ligStat(lgL) : null, base = L0 || G || genel(I, t);
  if (!base) return null;
  const e = teamStat(before(I.team.get(home), t, N), home), d = teamStat(before(I.team.get(away), t, N), away), p = {};
  for (const k of Object.keys(GPK)) { const b = base.r[k]; if (b == null) continue;
    const ne = e?.m[k] || 0, nd = d?.m[k] || 0, ce = e?.c[k] || 0, cd = d?.c[k] || 0; p[k] = r3((K * b + ce + cd) / (K + ne + nd)); }
  // gollu mac puani: iki takimin atma/yeme ortalamasinin lig ortalamasina orani (1 = lig ortalamasi)
  const xg = e && d ? ((e.gf + d.ga) / 2 + (d.gf + e.ga) / 2) : null, gol = xg != null && base.tot ? r2(xg / base.tot) : null;
  const y = yari(I, lgL.length >= 30 ? lgL : before(I.rows, t, 4000), home, away, t);
  return { ev: e && { ...e, c: undefined, m: undefined, r: rateOf(e) }, dep: d && { ...d, c: undefined, m: undefined, r: rateOf(d) }, lig: { n: base.n, tot: base.tot, r: base.r, genel: !L0 }, p, gol, y };
}
// YARI MODELI (iki yarida KG, 6+ gol, IY KG, 3,5 Ust icin): her takimin son 12 macindaki 1. ve 2. yari attigi / yedigi gol,
// lig ortalamasina dogru buzulur (8 mac agirligi). Devre basina beklenen gol (ev 1Y, dep 1Y, ev 2Y, dep 2Y):
//   lambda = lig_ev_yari * (takim_atak_yari / lig_yari) * (rakip_savunma_yari / lig_yari)   (Dixon-Coles tarzi carpimsal)
// Iki yarida KG = (1 - e^-l1)(1 - e^-l2)(1 - e^-l3)(1 - e^-l4); 6+ gol ve 3,5 Ust toplam lambda ile Poisson kuyrugu.
const KY = 8, pois = (l, k) => { let p = Math.exp(-l), s = p; for (let i = 1; i < k; i++) { p *= l / i; s += p; } return 1 - s; };   // P(X >= k)
function yari(I, ligL, home, away, t) {
  const LH = ligL.filter((g) => g.h1 != null); if (LH.length < 30) return null;
  let h1 = 0, a1 = 0, h2 = 0, a2 = 0; for (const g of LH) { h1 += g.h1; a1 += g.a1; h2 += g.h - g.h1; a2 += g.a - g.a1; } const n = LH.length;
  const L = { h1: h1 / n, a1: a1 / n, h2: h2 / n, a2: a2 / n }, Y1 = (L.h1 + L.a1) / 2, Y2 = (L.h2 + L.a2) / 2; if (!(Y1 > 0 && Y2 > 0)) return null;
  const tm = (name) => { const G = before(I.team.get(name), t, N).filter((g) => g.h1 != null); let f1 = 0, c1 = 0, f2 = 0, c2 = 0;
    for (const g of G) { const F1 = g.home ? g.h1 : g.a1, C1 = g.home ? g.a1 : g.h1, F = g.home ? g.h : g.a, C = g.home ? g.a : g.h; f1 += F1; c1 += C1; f2 += F - F1; c2 += C - C1; }
    const sh = (x, b) => (KY * b + x) / (KY + G.length); return { n: G.length, f1: sh(f1, Y1), c1: sh(c1, Y1), f2: sh(f2, Y2), c2: sh(c2, Y2) }; };
  const e = tm(home), d = tm(away); if (e.n < 4 || d.n < 4) return null;
  const l1 = L.h1 * (e.f1 / Y1) * (d.c1 / Y1), l2 = L.a1 * (d.f1 / Y1) * (e.c1 / Y1), l3 = L.h2 * (e.f2 / Y2) * (d.c2 / Y2), l4 = L.a2 * (d.f2 / Y2) * (e.c2 / Y2), q = (l) => 1 - Math.exp(-l), T = l1 + l2 + l3 + l4;
  return { KK2: r3(q(l1) * q(l2) * q(l3) * q(l4)), IYKG: r3(q(l1) * q(l2)), G6: r3(pois(T, 6)), 'U3.5': r3(pois(T, 4)), IU15: r3(pois(l1 + l2, 2)), l: [r2(l1), r2(l2), r2(l3), r2(l4)] };
}
export const YK = ['KK2', 'IYKG', 'G6', 'U3.5', 'IU15'];
const rateOf = (s) => Object.fromEntries(Object.keys(GPK).filter((k) => s.m[k]).map((k) => [k, r3(s.c[k] / s.m[k])]));

/** Gollu ligler: son 150 gunde en az 40 mac, KG >= %55 ve mac basi >= 2,8 gol. */
export function golluLig(I, lg, t) {
  const L = before(I.lig.get(lg), t, 400).filter((g) => g.t >= t - LIG_GUN * DAY); if (L.length < 40) return null; const s = ligStat(L);
  return s.r.KGV >= 0.55 && s.tot >= 2.8 ? s : null;
}
