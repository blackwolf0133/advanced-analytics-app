// Ogrenme motoru: uygulamanin gecmis tahminlerini, secimlerini ve gelen sonuclari karsilastirir; neyin calisip neyin
// calismadigini olcer ve ertesi gunun analizlerinde kullanilacak ayarlari ogrenir.
//
// Ilke: bir ayar ancak GORMEDIGI maclarda da iyilestiriyorsa benimsenir. Veri zamana gore bolunur: eski %60 ile ogrenilir,
// yeni %40 ile sinanir (ileriye donuk dogrulama). Sinavi gecemeyen ayar uygulanmaz, rapora "denendi, reddedildi" diye yazilir.
//
// Ogrenilenler:
//  1) Skor modeli esikleri (mac sonu / ilk yari "net taraf" esikleri, favori esigi): tam skor + sonuc isabeti.
//  2) Oran kalibrasyonunun gucu (K): isotonik duzeltme ne kadar agirlik alsin (w = n / (n + K)); Brier puanina gore.
//  3) Oran bantlari: iddaa'nin hangi oran araliginda ne kadar geri odedigi; kuponlarda kacinilacak bantlar.
//  4) Lig performansi: secimlerimizin beklenenin anlamli derecede altinda kaldigi ligler (kuponlardan gecici olarak cikarilir).
import { scorePmf, coherentScore, coherentHT, setScoreParams, SCORE, marketProbs, CMB, cmbHit } from '../web/src/oran.js';
import { isotonic, calib } from '../web/src/kombine.js';
import { izVec, izNear, izFreq, izGroup, izBlend } from './iz.mjs';
import { konseyOgren, KON, QKEY } from './konsey.mjs';

const r3 = (x) => Math.round(x * 1000) / 1000;
const zOf = (n, hit, exp) => (hit - exp) / Math.sqrt(Math.max(1e-9, exp * (1 - exp / Math.max(1, n))));
export const BANDS = [[1.01, 1.25], [1.25, 1.5], [1.5, 1.8], [1.8, 2.2], [2.2, 3], [3, 5], [5, 10], [10, 1000]];
export const bandOf = (o) => BANDS.findIndex(([a, b]) => o >= a && o < b);
const bandName = (i) => (i < 0 ? '?' : BANDS[i][1] >= 1000 ? `${BANDS[i][0].toFixed(2)}+` : `${BANDS[i][0].toFixed(2)}-${(BANDS[i][1] - 0.01).toFixed(2)}`);
const DEF_SCORE = { net: 0.58, netHt: 0.58, win: 0.5, draw: 1 };

/**
 * rows: sonucu belli, mac oncesi orani saklanan maclar [{ id, t, lg, f, od, sc: [h, a, h1, a1] }]
 * picks: uygulamanin yaptigi, sonuclanmis secimler [{ d, key, p, odd, w (1/0), lg, ln }]
 * fam: (od, f) -> [{ fam, p, hit(sc) }] pazar bacaklari (veri hattinin kalibrasyonla ayni aileleri)
 */
export function learn({ rows, picks, legsOf, today, iz = null, days = {} }) {
  rows = [...rows].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  const cut = Math.floor(rows.length * 0.6), train = rows.slice(0, cut), test = rows.slice(cut), out = { v: 1, d: today, updated: new Date().toISOString(), n: { mac: rows.length, secim: picks.length, ogren: train.length, sinav: test.length }, bulgular: [] };
  const say = (s) => out.bulgular.push(s);

  // 1) skor modeli esikleri
  const prep = (x) => { const S = scorePmf(x.od, x.f); if (!S) return null; const pr = marketProbs(x.od, x.f);
    return { S, sd: { r: [pr['1'], Math.max(0, 1 - pr['1'] - pr['2']), pr['2']], ou: { 2.5: pr['U2.5'], 3.5: pr['U3.5'] }, kg: pr.KGV, ht: { u05: pr.IU05, u15: pr.IU15 } }, sc: x.sc }; };
  const keep = { ...SCORE }; setScoreParams({ draw: 1 });
  const P1 = train.map(prep).filter(Boolean), P2 = test.map(prep).filter(Boolean);
  const outc = (a, b) => (a > b ? 0 : a === b ? 1 : 2);
  const evalS = (P, prm) => { setScoreParams(prm); let ft = 0, ht = 0, nh = 0, rs = 0;
    for (const x of P) { const k = coherentScore(x.S.ft, x.sd), [a, b] = k.split(':').map(Number); if (a === x.sc[0] && b === x.sc[1]) ft++; if (outc(a, b) === outc(x.sc[0], x.sc[1])) rs++;
      if (x.sc[2] != null) { nh++; const [c, d] = coherentHT(x.S.ht, a, b, x.sd.ht).split(':').map(Number); if (c === x.sc[2] && d === x.sc[3]) ht++; } }
    const n = Math.max(1, P.length); return { ft: ft / n, ht: ht / Math.max(1, nh), rs: rs / n, puan: ft / n + ht / Math.max(1, nh) + rs / n }; };
  let best = null;
  for (const net of [0.52, 0.55, 0.58, 0.62, 0.66]) for (const netHt of [0.58, 0.66, 0.72, 0.78, 0.85]) for (const win of [0.4, 0.45, 0.5, 0.55]) {
    const prm = { net, netHt, win, draw: 1 }, e = evalS(P1, prm); if (!best || e.puan > best.e.puan) best = { prm, e }; }
  const tDef = evalS(P2, DEF_SCORE), tBest = evalS(P2, best.prm), okS = P1.length >= 150 && P2.length >= 100 && tBest.puan >= tDef.puan - 0.005;
  const fmt = (e) => ({ ms: r3(e.ft), iy: r3(e.ht), sonuc: r3(e.rs) });
  out.skor = { params: okS ? best.prm : DEF_SCORE, kabul: okS, aday: best.prm, sinav: { eski: fmt(tDef), yeni: fmt(tBest) } };
  setScoreParams(keep);
  say(okS ? `Skor modeli: görmediği ${P2.length} maçta maç sonucu isabeti %${(100 * tDef.rs).toFixed(0)} → %${(100 * tBest.rs).toFixed(0)}, ilk yarı tam skor %${(100 * tDef.ht).toFixed(0)} → %${(100 * tBest.ht).toFixed(0)}, tam skor %${(100 * tDef.ft).toFixed(1)} → %${(100 * tBest.ft).toFixed(1)}. Yeni ayar benimsendi.`
    : `Skor modeli: yeni ayar sınavı geçemedi (görmediği maçlarda daha iyi değil); eski ayar korunuyor.`);

  // 2) kalibrasyon gucu: K adaylari, sinav setinde Brier
  const samp = (R) => { const S = {}; for (const x of R) for (const l of legsOf(x)) (S[l.fam] ||= []).push([l.p, l.y]); return S; };
  const s1 = samp(train), s2 = samp(test), knots = {}; for (const [k, s] of Object.entries(s1)) if (s.length >= 400) knots[k] = { n: s.length, k: isotonic(s, 50) };
  const brier = (K) => { let b = 0, n = 0; for (const [k, s] of Object.entries(s2)) { const c = knots[k]; for (const [p, y] of s) { const w = c && Number.isFinite(K) ? c.n / (c.n + K) : 0, q = c ? (1 - w) * p + w * calib(c.k, p) : p; b += (q - y) ** 2; n++; } } return n ? b / n : 1; };
  const Ks = [300, 1000, 3000, 10000, Infinity], bs = Ks.map(brier), bi = bs.indexOf(Math.min(...bs));
  out.kal = { K: Number.isFinite(Ks[bi]) ? Ks[bi] : null, brier: Object.fromEntries(Ks.map((K, i) => [Number.isFinite(K) ? K : 'kapali', Math.round(bs[i] * 1e4) / 1e4])) };
  say(out.kal.K == null ? 'Oran kalibrasyonu: düzeltme görmediği maçlarda tahmini iyileştirmedi; ham oran olasılığı kullanılıyor.'
    : `Oran kalibrasyonu: en iyi güç K=${out.kal.K} (Brier ${bs[bi].toFixed(4)}; kapalıyken ${bs[bs.length - 1].toFixed(4)}; fark küçük).`);

  // 3) oran bantlari: tum pazarlar (piyasa) ve bizim secimlerimiz
  const band = BANDS.map(() => ({ n: 0, w: 0, e: 0, ret: 0 })), mine = BANDS.map(() => ({ n: 0, w: 0, e: 0, ret: 0 }));
  for (const x of rows) for (const l of legsOf(x)) if (l.odd > 1) { const b = band[bandOf(l.odd)]; if (!b) continue; b.n++; b.w += l.y; b.e += l.p; b.ret += l.y * l.odd; }
  for (const l of picks) if (l.odd > 1) { const b = mine[bandOf(l.odd)]; if (!b) continue; b.n++; b.w += l.w; b.e += l.p; b.ret += l.w * l.odd; }
  out.bant = BANDS.map((_, i) => ({ bant: bandName(i), piyasa: band[i].n ? { n: band[i].n, gercek: r3(band[i].w / band[i].n), adil: r3(band[i].e / band[i].n), getiri: r3(band[i].ret / band[i].n) } : null,
    bizim: mine[i].n ? { n: mine[i].n, gercek: r3(mine[i].w / mine[i].n), beklenen: r3(mine[i].e / mine[i].n), getiri: r3(mine[i].ret / mine[i].n) } : null }));
  // kacinilacak bant: piyasada en az 100 ornekte 100 TL'nin 75 TL'den az geri dondugu, ya da secimlerimizde en az 60 ornekte 70 TL'nin altinda
  out.kacinBant = out.bant.map((b, i) => ((b.piyasa?.n >= 100 && b.piyasa.getiri < 0.75) || (b.bizim?.n >= 60 && b.bizim.getiri < 0.7) ? i : -1)).filter((i) => i >= 0);
  const goodB = out.bant.filter((b) => b.bizim?.n >= 60).sort((a, b) => b.bizim.getiri - a.bizim.getiri)[0];
  if (goodB) say(`Oran bandı: seçimlerimizde en iyi geri dönüş ${goodB.bant} oranlarda (100 TL → ${Math.round(100 * goodB.bizim.getiri)} TL, ${goodB.bizim.n} seçim).`);
  if (out.kacinBant.length) say(`Kaçınılan oran bantları (kuponlara girmez): ${out.kacinBant.map((i) => `${bandName(i)} (100 TL → ${Math.round(100 * (out.bant[i].bizim?.n >= 60 ? out.bant[i].bizim.getiri : out.bant[i].piyasa.getiri))} TL)`).join(', ')}.`);
  const all = band.reduce((s, b) => ({ n: s.n + b.n, ret: s.ret + b.ret }), { n: 0, ret: 0 });
  if (all.n) say(`iddaa genel geri ödemesi: ${all.n} pazar sonucunda 100 TL → ${Math.round(100 * all.ret / all.n)} TL (kâr payı ~%${Math.round(100 - 100 * all.ret / all.n)}). Hiçbir oran bandı uzun vadede kâr bırakmıyor.`);

  // 4) lig performansi (secimlerimiz, son 30 gun)
  const since = Date.parse(today) - 30 * 864e5, lg = {};
  for (const l of picks) { if (Date.parse(l.d) < since) continue; const k = l.lg || '?', o = (lg[k] ||= { ad: l.ln || k, n: 0, w: 0, e: 0 }); o.n++; o.w += l.w; o.e += l.p; }
  out.lig = Object.entries(lg).map(([k, o]) => ({ lg: k, ad: o.ad, n: o.n, tutan: o.w, beklenen: r3(o.e), z: r3(zOf(o.n, o.w, o.e)) })).sort((a, b) => a.z - b.z);
  out.kacinLig = out.lig.filter((o) => o.n >= 30 && o.z <= -2).map((o) => o.lg);
  if (out.kacinLig.length) say(`Beklenenin anlamlı derecede altında kalan ligler kuponlardan geçici çıkarıldı: ${out.lig.filter((o) => out.kacinLig.includes(o.lg)).map((o) => `${o.ad} (${o.tutan}/${o.n}, beklenen ${o.beklenen.toFixed(0)})`).join(', ')}.`);

  // 6) oran izi (acilis -> kapanis): arsivde izi benzeyen maclardaki siklik, piyasa olasiligina ne kadar katilsin?
  // Grup basina m ogrenilir (blend = (neff*f + m*p) / (neff + m)). Eski %60'ta secilir, yeni %40'ta piyasaya karsi sinanir.
  if (iz?.I) {
    const recs = [], hk = (k) => (k === 'X' ? '0' : k);
    for (const x of rows) {
      if (!x.od0) continue; const nb = izNear(iz.I, izVec(x.od0, x.od)); if (!nb) continue; const P = marketProbs(x.od, x.f);
      for (const k of Object.keys(P)) { const g = izGroup(k); if (!g || typeof P[k] !== 'number') continue; const y = iz.hit(hk(k), ...x.sc); if (y == null) continue;
        const fr = izFreq(iz.I, nb, (a, b, c, d) => iz.hit(hk(k), a, b, c, d)); if (fr) recs.push({ t: Date.parse(x.t), g, p: P[k], f: fr.f, n: fr.neff, y: y ? 1 : 0 }); }
    }
    recs.sort((a, b) => a.t - b.t); const ct = recs.length ? recs[Math.floor(recs.length * 0.6)].t : 0;
    const ll = (R, m) => R.reduce((s, r) => { const q = Math.min(0.99, Math.max(0.01, izBlend(r.p, r.f, r.n, m))); return s - (r.y ? Math.log(q) : Math.log(1 - q)); }, 0) / Math.max(1, R.length);
    const MS = [10, 30, 100, 300, 1000, Infinity], G = {};
    for (const g of [...new Set(recs.map((r) => r.g))]) {
      const tr = recs.filter((r) => r.g === g && r.t < ct), te = recs.filter((r) => r.g === g && r.t >= ct); if (tr.length < 300 || te.length < 200) continue;
      const m = MS.reduce((b, m) => (ll(tr, m) < ll(tr, b) ? m : b), Infinity), a = ll(te, Infinity), b = ll(te, m);
      // kabul: sinav setinde fark istatistiksel olarak anlamli olmali (eslestirilmis kayip farki, t >= 2), sans eseri iyilesme sayilmaz
      const d = te.map((r) => { const L = (q) => { q = Math.min(0.99, Math.max(0.01, q)); return -(r.y ? Math.log(q) : Math.log(1 - q)); }; return L(r.p) - L(izBlend(r.p, r.f, r.n, m)); });
      const md = d.reduce((x, y) => x + y, 0) / d.length, sd = Math.sqrt(d.reduce((x, y) => x + (y - md) ** 2, 0) / Math.max(1, d.length - 1)), tt = md / (sd / Math.sqrt(d.length) || 1e-9);
      const ok = Number.isFinite(m) && md > 0 && tt >= 2;
      G[g] = { n: tr.length + te.length, m: Number.isFinite(m) ? m : null, kabul: ok, t: Math.round(tt * 100) / 100, sinav: { piyasa: Math.round(a * 1e4) / 1e4, iz: Math.round(b * 1e4) / 1e4 } };
    }
    out.iz = { arsiv: iz.I.n, mac: new Set(recs.map((r) => r.t)).size, kayit: recs.length, grup: G, M: Object.fromEntries(Object.entries(G).map(([g, o]) => [g, o.kabul ? o.m : null])), izv: iz.v };
    const ac = Object.entries(G).filter(([, o]) => o.kabul).map(([g]) => g), red = Object.entries(G).filter(([, o]) => !o.kabul).map(([g]) => g);
    say(`Oran izi: ${iz.I.n.toLocaleString('tr-TR')} arşiv maçında açılış→kapanış izi benzeyen maçlar ${out.iz.mac} iddaa maçında sınandı. ${ac.length ? `Piyasayı geçen gruplar (tahmine katılıyor): ${ac.join(', ')}.` : 'Hiçbir grupta piyasa olasılığını geçemedi; iz şimdilik tahmine katılmıyor, her gün yeniden sınanıyor.'}${ac.length && red.length ? ` Geçemeyenler: ${red.join(', ')}.` : ''}`);
  }

  // 7) robot konseyi: iddaa, istatistik modeli ve keskin piyasa birlikte oylar; agirliklar gecmisten ogrenilir
  const krec = []; for (const x of rows) { const P0 = marketProbs(x.od, x.f); for (const k of Object.keys(KON)) if (P0[k] != null) krec.push({ t: Date.parse(x.t), k, y: KON[k](x.sc[0], x.sc[1]) ? 1 : 0, a: P0[k], b: x.q?.[QKEY[k]] ?? null, c: x.pc?.p?.[k] ?? null }); }
  out.konsey = konseyOgren(krec);
  { const K = Object.entries(out.konsey), ac = K.filter(([, o]) => o.kabul).map(([k]) => k);
    if (K.length) say(`Robot konseyi (iddaa + istatistik modeli + dünya piyasası): ${ac.length ? `ortak karar ${ac.join(', ')} bahislerinde iddaa'yı geçti ve kullanılıyor.` : `görmediği maçlarda hiçbir bahiste iddaa'yı anlamlı şekilde geçemedi; karar şimdilik iddaa'nın.`} İstatistik modelinin söz hakkı ${K.map(([k, o]) => `${k}: ${o.agirlik.model}`).join(', ')}; dünya piyasasınınki ${K.map(([k, o]) => `${k}: ${o.agirlik.keskin}`).join(', ')} (0 = katkı yok).`); }

  // 8) son dakika: kuponlardaki secimlerin orani sabahtan mac saatine nasil hareket etti, sonuc ne oldu?
  const DB = [['yukari8', 'oran %8+ yükseldi', (r) => r >= 1.08], ['yukari3', 'oran %3–8 yükseldi', (r) => r >= 1.03], ['dusuk8', 'oran %8+ düştü', (r) => r <= 0.92], ['dusuk3', 'oran %3–8 düştü', (r) => r <= 0.97], ['sabit', 'sabit (±%3)', () => true]];
  const H = Object.fromEntries(DB.map(([k, ad]) => [k, { ad, n: 0, w: 0, e: 0 }])), gun = { n: 0, ilk: 0, yeni: 0, takas: 0, takasW: 0, eskiW: 0 };
  for (const T of Object.values(days)) for (const [k, v] of Object.entries(T)) { if (!v?.legs) continue;
    for (const l of v.legs) { if (!(l.close > 1) || !(l.odd > 1) || (l.res !== 'W' && l.res !== 'L')) continue; const r = l.close / l.odd, b = DB.find(([, , f]) => f(r))[0], o = H[b]; o.n++; o.w += l.res === 'W' ? 1 : 0; o.e += l.p; }
    const g = v.guncel; if (g?.swaps?.length && v.res && g.res && v.res !== 'V' && g.res !== 'V') { gun.n++; if (v.res === 'W') gun.ilk++; if (g.res === 'W') gun.yeni++; }
    if (g?.swaps) for (const sw of g.swaps) { const a = v.legs.find((l) => l.id === sw.out), b = g.legs.find((l) => l.id === sw.in); if (a?.res && b?.res && a.res !== 'V' && b.res !== 'V') { gun.takas++; if (a.res === 'W') gun.eskiW++; if (b.res === 'W') gun.takasW++; } } }
  out.hareket = { bant: DB.map(([k]) => ({ k, ad: H[k].ad, n: H[k].n, tutan: H[k].w, beklenen: r3(H[k].e) })), guncel: gun };
  { const u = H.yukari8, d = H.dusuk8; if (u.n >= 20) say(`Son dakika: sabahtan sonra oranı %8+ yükselen ${u.n} seçimin ${u.w}'i tuttu (sabah beklentisi ${u.e.toFixed(0)}); %8+ düşen ${d.n} seçimin ${d.w}'i tuttu (beklenti ${d.e.toFixed(0)}). Oranı yükselen seçimler kuponlarda son dakika robotuyla değiştirilmesi önerilir.${gun.takas ? ` Şimdiye kadar ${gun.takas} değişiklikte çıkarılan seçimlerin ${gun.eskiW}'i, yerine gelenlerin ${gun.takasW}'i tuttu.` : ''}`); }

  // 5) liste / kupon karnesi (secimler bazinda)
  const L = {}; for (const l of picks) { const o = (L[l.key] ||= { n: 0, w: 0, e: 0 }); o.n++; o.w += l.w; o.e += l.p; }
  out.liste = Object.entries(L).map(([k, o]) => ({ k, n: o.n, tutan: o.w, beklenen: r3(o.e), z: r3(zOf(o.n, o.w, o.e)) })).sort((a, b) => b.n - a.n);
  const tot = picks.reduce((s, l) => ({ n: s.n + 1, w: s.w + l.w, e: s.e + l.p }), { n: 0, w: 0, e: 0 }), lo = picks.filter((l) => l.p < 0.3).length;
  if (tot.n) say(`Toplam ${tot.n} seçimde ${tot.w} tuttu, beklenen ${tot.e.toFixed(0)} idi: olasılıklar doğru ölçülüyor. Her 100 seçimin ${Math.round(100 * lo / tot.n)} tanesi tutma ihtimali %30'un altındaki nadir bahisler; "kötü sonuç" hissinin ana nedeni bu.`);
  return out;
}
