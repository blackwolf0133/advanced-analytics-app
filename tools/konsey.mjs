// Robot konseyi: uc bagimsiz "robot" ayni maca bakar, tartisir, ortak karar verir.
//  Robot 1 · iddaa piyasasi: oranlardan (kar payi temizlenmis, kalibre) olasilik.
//  Robot 2 · istatistik modeli: takimlarin gecmis sonuclari ve gol uretimi (Dixon-Coles); oranlara hic bakmaz.
//  Robot 3 · keskin piyasa: dunya bahis piyasasinin ortalamasi / Pinnacle (football-data yaklasan mac dosyasi).
// Ortak karar (yigilmis lojistik regresyon): logit(p) = w0 + w1*logit(iddaa) + w2*(logit(model) - logit(iddaa)) + w3*(logit(keskin) - logit(iddaa)).
// Agirliklar her gun gecmis maclardan ogrenilir (eski %60), yeni %40'ta sinanir. Karsilastirma, ayni yeniden-olceklemeyi
// yalniz iddaa ile yapan modele karsidir (w2 = w3 = 0): konsey ancak diger robotlarin gorusu gercekten bilgi katiyorsa kazanir.
// Kabul: eslestirilmis kayip farki anlamli (t >= 2). Kabul edilmeyen bahiste ortak karar = iddaa (robotlar yine gosterilir).
const lg = (p) => { p = Math.min(0.995, Math.max(0.005, p)); return Math.log(p / (1 - p)); };
const sg = (z) => 1 / (1 + Math.exp(-z));
export const KON = { 1: (h, a) => h > a, X: (h, a) => h === a, 2: (h, a) => h < a, 'U2.5': (h, a) => h + a > 2.5, KGV: (h, a) => h > 0 && a > 0 };
export const QKEY = { 1: '1', X: 'X', 2: '2', 'U2.5': 'U', KGV: 'KGV' };
const feats = (r, use) => [1, lg(r.a), use.b && r.b != null ? lg(r.b) - lg(r.a) : 0, use.c && r.c != null ? lg(r.c) - lg(r.a) : 0];
/** Ridge'li Newton: oncel ortalama [0, 1, 0, 0] (yani "iddaa'ya guven"); lam buyudukce iddaa'dan uzaklasmak zorlasir. */
function fit(R, use, lam = 2) {
  let w = [0, 1, 0, 0]; const mu = [0, 1, 0, 0], on = [true, true, !!use.b, !!use.c];
  for (let it = 0; it < 25; it++) {
    const g = [0, 0, 0, 0], Hm = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    for (const r of R) { const x = feats(r, use), p = sg(x.reduce((s, v, i) => s + v * w[i], 0)), e = p - r.y, v = p * (1 - p); for (let i = 0; i < 4; i++) { g[i] += e * x[i]; for (let j = 0; j < 4; j++) Hm[i][j] += v * x[i] * x[j]; } }
    for (let i = 0; i < 4; i++) { g[i] += lam * (w[i] - mu[i]); Hm[i][i] += lam; if (!on[i]) { g[i] = 0; Hm[i] = [0, 0, 0, 0]; Hm[i][i] = 1; for (let j = 0; j < 4; j++) if (j !== i) Hm[j][i] = 0; } }
    const d = solve(Hm, g); w = w.map((x, i) => x - d[i]); if (Math.max(...d.map(Math.abs)) < 1e-7) break;
  }
  return w;
}
function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; const v = M[c][c] || 1e-12; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / v; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[n] / (r[i] || 1e-12)); }
export const konseyP = (w, a, b, c) => sg(feats({ a, b, c }, { b: true, c: true }).reduce((s, v, i) => s + v * w[i], 0));

/** recs: [{ t, k, y, a (iddaa), b (model, null), c (keskin, null) }] -> { [k]: { w, kabul, sinav, n } } */
export function konseyOgren(recs, keys = Object.keys(KON)) {
  const out = {};
  for (const k of keys) {
    const R = recs.filter((r) => r.k === k).sort((x, y) => x.t - y.t); if (R.length < 250) continue;
    const ct = Math.floor(R.length * 0.6), tr = R.slice(0, ct), te = R.slice(ct);
    const w0 = fit(tr, { b: false, c: false }), w1 = fit(tr, { b: true, c: true });
    const L = (p, y) => -(y ? Math.log(Math.min(0.995, Math.max(0.005, p))) : Math.log(1 - Math.min(0.995, Math.max(0.005, p))));
    const pr = (w, r) => sg(feats(r, { b: true, c: true }).reduce((s, v, i) => s + v * w[i], 0));
    const d = te.map((r) => L(pr(w0, r), r.y) - L(pr(w1, r), r.y)), md = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - md) ** 2, 0) / Math.max(1, d.length - 1)), t = md / (sd / Math.sqrt(d.length) || 1e-9);
    const ll = (f) => te.reduce((s, r) => s + L(f(r), r.y), 0) / te.length, kabul = md > 0 && t >= 2;
    out[k] = { n: R.length, kabul, t: Math.round(t * 100) / 100, w: (kabul ? fit(R, { b: true, c: true }) : fit(R, { b: false, c: false })).map((x) => Math.round(x * 1e4) / 1e4),
      sinav: { iddaa: +ll((r) => r.a).toFixed(4), iddaaOlcekli: +ll((r) => pr(w0, r)).toFixed(4), konsey: +ll((r) => pr(w1, r)).toFixed(4), model: +ll((r) => (r.b ?? r.a)).toFixed(4) },
      agirlik: { model: Math.round(w1[2] * 100) / 100, keskin: Math.round(w1[3] * 100) / 100 } };
  }
  return out;
}
