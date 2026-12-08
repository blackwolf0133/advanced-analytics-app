// BASKETBOL OGRENME MOTORU. Her calismada iddaa'daki butun eslesen basketbol maclarinin mac oncesi oranlari (mac sonucu, ana
// handikap ve ana toplam cizgisi) ve guc modelimizin tahmini b/hist.json'a yazilir; sonuc gelince islenir. Bu kayittan:
//  1) Aile sapmasi: iddaa'nin marji temizlenmis ihtimali hangi ailede (ev/deplasman favorisi, ev/deplasman handikap, alt/ust)
//     gercekte surekli fazla ya da eksik tutuyor? Eski %60'ta |z| >= 2 ve yeni %40'ta ayni yonde ise duzeltme (w+20)/(e+20) kabul.
//  2) Model mi iddaa mi: modelin piyasadan ayristigi maclarda kim hakli; model karisiminin (0 / 0,25 / 0,5) log kaybi eski ve yeni
//     donemde piyasadan iyi mi? Ikisinde de iyiyse model agirligi kabul edilir, degilse 0 (karar yalnizca piyasa + ogrenilmis sapma).
//  3) Ev sahibi egilimi: modelin ev sahibine piyasadan ortalama ne kadar fazla ihtimal verdigi ve kuponlarda ev/deplasman payi.
import { fair } from '../web/src/oran.js';

const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const clip = (p) => Math.min(0.985, Math.max(0.015, p));
const ll = (p, y) => -Math.log(clip(y ? p : 1 - p));
export const FAMS = { msEvFav: 'MS · ev sahibi favori', msDepFav: 'MS · deplasman favori', hndEv: 'Handikap · ev sahibi', hndDep: 'Handikap · deplasman', topU: 'Toplam · üst', topA: 'Toplam · alt' };
/** Secimin ailesi: MS'de favori tarafin ev/deplasman olmasi, handikap tarafi, toplam yonu. */
export function famB(mk, pm) {
  if (mk === '1') return pm >= 0.5 ? 'msEvFav' : null;
  if (mk === '2') return pm >= 0.5 ? 'msDepFav' : null;
  if (/^H1/.test(mk)) return 'hndEv'; if (/^H2/.test(mk)) return 'hndDep';
  if (/^U\d/.test(mk)) return 'topU'; if (/^A\d/.test(mk)) return 'topA';
  return null;
}
/** Bir kayittan ogrenme ornekleri: { fam, mkKind, p (piyasa), q (model), y }. */
export function samples(h) {
  const out = [], sc = h.sc; if (!sc) return out; const [H, A] = sc, M = H - A, T = H + A;
  if (h.ms) { const f = fair(h.ms), q = h.q?.ph; out.push({ k: 'ms', fam: famB('1', f[0]) || famB('2', f[1]), p: f[0] >= 0.5 ? f[0] : f[1], q: q == null ? null : f[0] >= 0.5 ? q : 1 - q, y: f[0] >= 0.5 ? (M > 0 ? 1 : 0) : (M < 0 ? 1 : 0) }); }
  if (h.hcp) { const [L, o1, o2] = h.hcp, f = fair([o1, o2]), v = M + L; if (v !== 0) { const q = h.q?.ph1; out.push({ k: 'hnd', fam: 'hndEv', p: f[0], q: q ?? null, y: v > 0 ? 1 : 0 }); out.push({ k: 'hnd', fam: 'hndDep', p: f[1], q: q == null ? null : 1 - q, y: v < 0 ? 1 : 0 }); } }
  if (h.tot) { const [L, oA, oU] = h.tot, f = fair([oA, oU]); if (T !== L) { const q = h.q?.pu; out.push({ k: 'top', fam: 'topU', p: f[1], q: q ?? null, y: T > L ? 1 : 0 }); out.push({ k: 'top', fam: 'topA', p: f[0], q: q == null ? null : 1 - q, y: T < L ? 1 : 0 }); } }
  return out.filter((x) => x.fam && x.p > 0);
}

export function learnB(hist, today) {
  const done = Object.values(hist).filter((h) => h.sc).sort((a, b) => (a.t < b.t ? -1 : 1)), n = done.length, cut = done[Math.floor(n * 0.6)]?.t || '';
  const out = { v: 1, d: today, n, aile: {}, model: {}, ev: null, bulgular: [] };
  const zz = (b) => (b.v ? (b.w - b.e) / Math.sqrt(b.v) : 0);
  // 1) aile sapmasi
  const A = {}; for (const h of done) for (const s of samples(h)) { const o = (A[s.fam] ||= { tr: { n: 0, w: 0, e: 0, v: 0 }, te: { n: 0, w: 0, e: 0, v: 0 } }), b = h.t < cut ? o.tr : o.te; b.n++; b.w += s.y; b.e += s.p; b.v += s.p * (1 - s.p); }
  for (const [k, o] of Object.entries(A)) { const w = o.tr.w + o.te.w, e = o.tr.e + o.te.e, N = o.tr.n + o.te.n, z1 = zz(o.tr), z2 = zz(o.te);
    out.aile[k] = { ad: FAMS[k], n: N, tutan: w, beklenen: r3(e), r: r3((w + 20) / (e + 20)), z: r3(zz({ w, e, v: o.tr.v + o.te.v })), kabul: N >= 150 && Math.abs(z1) >= 2 && Math.sign(z2) === Math.sign(z1) && Math.abs(z2) >= 0.5 }; }
  // 2) model mi iddaa mi (mac sonucu, handikap, toplam ayri ayri)
  for (const k of ['ms', 'hnd', 'top']) {
    const S = done.flatMap((h) => samples(h).filter((s) => s.k === k && s.q != null && (k === 'ms' || /Ev$|U$/.test(s.fam))).map((s) => ({ ...s, tr: h.t < cut })));
    if (S.length < 60) { out.model[k] = { n: S.length, w: 0, kabul: false }; continue; }
    const loss = (w, f) => { const L = S.filter(f); return L.length ? L.reduce((a, s) => a + ll(s.p + w * (s.q - s.p), s.y), 0) / L.length : 0; };
    const W = [0, 0.25, 0.5], tr = W.map((w) => loss(w, (s) => s.tr)), te = W.map((w) => loss(w, (s) => !s.tr)), bi = tr.indexOf(Math.min(...tr));
    const dis = S.filter((s) => Math.abs(s.q - s.p) >= 0.05 && (s.q > 0.5) !== (s.p > 0.5) || Math.abs(s.q - s.p) >= 0.08), mH = dis.filter((s) => (s.q > s.p) === (s.y === 1)).length;
    const ok = bi > 0 && te[bi] < te[0];
    out.model[k] = { n: S.length, w: ok ? W[bi] : 0, kabul: ok, ll: tr.map(r3), llYeni: te.map(r3), ayrisan: dis.length, modelHakli: mH, iddaaHakli: dis.length - mH };
  }
  // 3) ev sahibi egilimi: model ev sahibine piyasadan ne kadar fazla veriyor, gercekte ev sahibi ne siklikla kazandi
  { const S = done.filter((h) => h.ms && h.q?.ph != null && !h.neu).map((h) => ({ p: fair(h.ms)[0], q: h.q.ph, y: h.sc[0] > h.sc[1] ? 1 : 0 }));
    if (S.length) out.ev = { n: S.length, model: r3(S.reduce((a, s) => a + s.q, 0) / S.length), iddaa: r3(S.reduce((a, s) => a + s.p, 0) / S.length), gercek: r3(S.reduce((a, s) => a + s.y, 0) / S.length) }; }
  // bulgular (telefondaki kart)
  const say = (t) => out.bulgular.push(t);
  if (n < 100) say(`Basketbol öğrenme kaydı yeni başladı: ${n} maç sonuçlandı. Sapma ve model kararları için en az birkaç yüz maç gerekir; o zamana kadar kuponlar yalnızca iddaa ihtimaliyle kurulur.`);
  else say(`${n} basketbol maçının maç öncesi oranı ve sonucu öğrenildi.`);
  if (out.ev && out.ev.n >= 30) say(`Ev sahibi eğilimi: ${out.ev.n} maçta model ev sahibine ortalama %${Math.round(100 * out.ev.model)}, iddaa %${Math.round(100 * out.ev.iddaa)} verdi; ev sahibi gerçekte %${Math.round(100 * out.ev.gercek)} kazandı.`);
  for (const [k, ad] of [['ms', 'maç sonucunda'], ['hnd', 'handikapta'], ['top', 'toplam sayıda']]) { const m = out.model[k]; if (m?.ayrisan >= 20) say(`Model ${ad} iddaa'dan ${m.ayrisan} maçta ayrıştı: model ${m.modelHakli}, iddaa ${m.iddaaHakli} kez haklı. ${m.kabul ? `Model %${m.w * 100} ağırlıkla kullanılıyor.` : 'Model kararlara katılmıyor (yalnızca ikinci görüş).'}`); }
  const acc = Object.entries(out.aile).filter(([, o]) => o.kabul);
  say(acc.length ? `iddaa'nın sürekli yanıldığı aileler düzeltiliyor: ${acc.map(([, o]) => `${o.ad} ${o.r > 1 ? '+' : '−'}%${Math.round(Math.abs(o.r - 1) * 100)} (${o.tutan}/${Math.round(o.beklenen)})`).join(', ')}.` : 'Kanıtlanmış aile sapması yok; iddaa ihtimali olduğu gibi kullanılıyor.');
  return out;
}
/** Kupon secimi icin ihtimal: piyasa (+ kabul edilmis aile sapmasi) (+ kabul edilmisse model agirligi). */
export function pOf(O, mk, pm, q) {
  const k = mk === '1' || mk === '2' ? 'ms' : /^H[12]/.test(mk) ? 'hnd' : /^[AU]\d/.test(mk) ? 'top' : null, w = (k && O?.model?.[k]?.kabul && O.model[k].w) || 0;
  let p = q != null && w ? pm + w * (q - pm) : pm; const f = famB(mk, pm), a = f && O?.aile?.[f];
  if (a?.kabul) p *= a.r; return clip(p);
}
/** Model kullaniliyor mu (secim filtresinde "model de inanmali" kurali yalnizca o zaman). */
export const modelOn = (O, mk) => { const k = mk === '1' || mk === '2' ? 'ms' : /^H[12]/.test(mk) ? 'hnd' : /^[AU]\d/.test(mk) ? 'top' : null; return !!(k && O?.model?.[k]?.kabul); };
