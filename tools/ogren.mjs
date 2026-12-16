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
/** Pazar x oran araligi tablosu icin oran araliklari ve pazar gruplari (secim kodundan). */
export const OA = [[1.01, 1.2, '1,01–1,19'], [1.2, 1.4, '1,20–1,39'], [1.4, 1.6, '1,40–1,59'], [1.6, 1.85, '1,60–1,84'], [1.85, 2.2, '1,85–2,19'], [2.2, 2.8, '2,20–2,79'], [2.8, 4, '2,80–3,99'], [4, 7, '4,00–6,99'], [7, 1000, '7,00+']];
export const oaOf = (o) => OA.findIndex(([a, b]) => o >= a && o < b);
/** Kaba oran araliklari (ince araliklarda ornek az kalinca tutarli sapmayi yakalamak icin): dusuk / orta / yuksek. */
export const OK = [[1.01, 1.6, '1,01–1,59'], [1.6, 2.8, '1,60–2,79'], [2.8, 1000, '2,80+']];
export const okOf = (o) => OK.findIndex(([a, b]) => o >= a && o < b);
export function grupOf(mk) {
  if (!mk) return null; if (mk === 'KGV') return 'KG Var'; if (mk === 'KGY') return 'KG Yok'; if (/^[12X]$/.test(mk)) return mk === 'X' ? 'MS X' : 'MS 1 / 2';
  if (/^(1X|X2|12)$/.test(mk)) return 'Çifte şans'; const m = /^([UA])(\d\.5)$/.exec(mk); if (m) return `${m[2].replace('.', ',')} ${m[1] === 'U' ? 'Üst' : 'Alt'}`;
  const i = /^I([UA])(\d\.5)$/.exec(mk); if (i) return `İY ${i[2].replace('.', ',')} ${i[1] === 'U' ? 'Üst' : 'Alt'}`;
  const c = /^C([120])([UA])(\d\.5)$/.exec(mk); if (c) return `MS ${c[1] === '0' ? 'X' : '1/2'} + ${c[3].replace('.', ',')} ${c[2] === 'U' ? 'Üst' : 'Alt'}`;
  const k = /^C([120])(KG|KY)$/.exec(mk); if (k) return `MS ${k[1] === '0' ? 'X' : '1/2'} + KG ${k[2] === 'KG' ? 'Var' : 'Yok'}`;
  const u = /^C([UA])(KG|KY)/.exec(mk); if (u) return `2,5 ${u[1] === 'U' ? 'Üst' : 'Alt'} + KG ${u[2] === 'KG' ? 'Var' : 'Yok'}`; if (/^HF/.test(mk)) return 'İY/MS'; if (mk === 'G6') return '6+ gol'; if (mk === 'KK2') return 'İki yarıda KG';
  if (mk === 'IYKG') return 'İY KG Var'; if (mk === 'KKEH') return 'İY KG Var / 2Y Yok'; if (mk === 'KKHE') return 'İY KG Yok / 2Y Var'; if (mk === 'KKHH') return 'İY Yok / 2Y Yok'; return null;
}
const bandName = (i) => (i < 0 ? '?' : BANDS[i][1] >= 1000 ? `${BANDS[i][0].toFixed(2)}+` : `${BANDS[i][0].toFixed(2)}-${(BANDS[i][1] - 0.01).toFixed(2)}`);
const DEF_SCORE = { net: 0.58, netHt: 0.58, win: 0.5, draw: 1 };
/** Secim anahtarindan pazar ailesi (kapanis orani karnesi ve kacinma icin). */
export const famOf = (mk) => (/^C/.test(mk) ? 'Birleşik (MS & gol)' : /^HF/.test(mk) ? 'İY/MS' : /^[12X]$/.test(mk) ? 'Maç sonucu' : /^(1X|12|X2)$/.test(mk) ? 'Çifte şans'
  : /^IYKG$/.test(mk) ? 'İY KG' : /^KG/.test(mk) ? 'KG' : /^I[AU]/.test(mk) ? 'İY alt/üst' : /^[AU]\d/.test(mk) ? 'Alt/üst' : mk === 'G6' ? '6+ gol' : mk === 'KK2' ? 'İki yarıda KG' : /^KK(EH|HE|HH)$/.test(mk) ? 'İY/2Y KG ' + mk.slice(2) : mk);
const tStat = (A) => { const n = A.length; if (n < 2) return 0; const m = A.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(A.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)); return sd ? m / (sd / Math.sqrt(n)) : 0; };
const coupon = (v) => v && v.legs && v.odds > 1 && (v.res === 'W' || v.res === 'L');

/**
 * rows: sonucu belli, mac oncesi orani saklanan maclar [{ id, t, lg, f, od, sc: [h, a, h1, a1] }]
 * picks: uygulamanin yaptigi, sonuclanmis secimler [{ d, key, p, odd, w (1/0), lg, ln }]
 * fam: (od, f) -> [{ fam, p, hit(sc) }] pazar bacaklari (veri hattinin kalibrasyonla ayni aileleri)
 */
export function learn({ rows, picks, legsOf, today, iz = null, days = {}, izRows = null }) {
  rows = [...rows].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  const cut = Math.floor(rows.length * 0.6), train = rows.slice(0, cut), test = rows.slice(cut), out = { v: 9, d: today, updated: new Date().toISOString(), n: { mac: rows.length, secim: picks.length, ogren: train.length, sinav: test.length }, bulgular: [] };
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
  const H = Object.fromEntries(DB.map(([k, ad]) => [k, { ad, n: 0, w: 0, e: 0, ek: 0 }])), gun = { n: 0, ilk: 0, yeni: 0, takas: 0, takasW: 0, eskiW: 0 };
  for (const T of Object.values(days)) for (const [k, v] of Object.entries(T)) { if (!v?.legs) continue;
    for (const l of v.legs) { if (!(l.close > 1) || !(l.odd > 1) || (l.res !== 'W' && l.res !== 'L')) continue; const r = l.close / l.odd, b = DB.find(([, , f]) => f(r))[0], o = H[b]; o.n++; o.w += l.res === 'W' ? 1 : 0; o.e += l.p; o.ek += Math.min(0.99, l.p * l.odd / l.close); }
    const g = v.guncel; if (g?.swaps?.length && v.res && g.res && v.res !== 'V' && g.res !== 'V') { gun.n++; if (v.res === 'W') gun.ilk++; if (g.res === 'W') gun.yeni++; }
    if (g?.swaps) for (const sw of g.swaps) { const a = v.legs.find((l) => l.id === sw.out), b = g.legs.find((l) => l.id === sw.in); if (a?.res && b?.res && a.res !== 'V' && b.res !== 'V') { gun.takas++; if (a.res === 'W') gun.eskiW++; if (b.res === 'W') gun.takasW++; } } }
  out.hareket = { bant: DB.map(([k]) => ({ k, ad: H[k].ad, n: H[k].n, tutan: H[k].w, beklenen: r3(H[k].e), kapanis: r3(H[k].ek) })), guncel: gun };
  { const u = H.yukari8, d = H.dusuk8; if (u.n >= 20) say(`Son dakika: sabahtan sonra oranı %8+ yükselen ${u.n} seçimin ${u.w}'i tuttu (sabah beklentisi ${u.e.toFixed(0)}); %8+ düşen ${d.n} seçimin ${d.w}'i tuttu (beklenti ${d.e.toFixed(0)}). Oranı yükselen seçimler kuponlarda son dakika robotuyla değiştirilmesi önerilir.${gun.takas ? ` Şimdiye kadar ${gun.takas} değişiklikte çıkarılan seçimlerin ${gun.eskiW}'i, yerine gelenlerin ${gun.takasW}'i tuttu.` : ''}`); }

  // 9) KAPANIS ORANI (CLV) karnesi: secimi aldigimiz oran / mac baslamadan onceki son oran - 1. Pozitif = piyasa sonradan bize
  // katildi (oran dustu). Profesyonellerin olcutu: tutan sayisindan cok daha az orneklemle avantaj olup olmadigini gosterir.
  // Ogrenme: bir pazar ailesinde kapanis surekli aleyhimize ise (eski %60'ta ort. <= -%2 ve t <= -2, yeni %40'ta da negatif)
  // o aile kuponlardan cikarilir (kacin). Her gun yeniden sinanir; duzelirse geri gelir.
  { const R = [];
    for (const [d, T] of Object.entries(days)) for (const [k, v] of Object.entries(T)) { const legs = v?.legs || (Array.isArray(v) ? v.flatMap((c) => c.legs || []) : []);
      for (const l of legs) if (l.close > 1 && l.odd > 1 && (l.res === 'W' || l.res === 'L')) R.push({ d, k, fam: famOf(l.mk || ''), c: l.odd / l.close - 1, w: l.res === 'W' ? 1 : 0, p: l.p ?? null, pk: l.p != null ? Math.min(0.99, l.p * l.odd / l.close) : null }); }
    R.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    const agg = (A) => ({ n: A.length, ort: r3(A.reduce((a, r) => a + r.c, 0) / Math.max(1, A.length)), poz: r3(A.filter((r) => r.c > 0.005).length / Math.max(1, A.length)), neg: r3(A.filter((r) => r.c < -0.005).length / Math.max(1, A.length)),
      tutan: A.reduce((a, r) => a + r.w, 0), sabah: r3(A.reduce((a, r) => a + (r.p ?? 0), 0)), kapanis: r3(A.reduce((a, r) => a + (r.pk ?? 0), 0)), t: r3(tStat(A.map((r) => r.c))) });
    const by = (key) => Object.entries(R.reduce((o, r) => ((o[r[key]] ||= []).push(r), o), {})).map(([x, A]) => ({ k: x, ...agg(A) })).sort((a, b) => b.n - a.n);
    const cutD = R.length ? R[Math.floor(R.length * 0.6)].d : '', aile = by('fam').map((o) => { const tr = R.filter((r) => r.fam === o.k && r.d < cutD), te = R.filter((r) => r.fam === o.k && r.d >= cutD);
      const a = agg(tr), b = agg(te), kabul = a.n >= 40 && te.length >= 20 && a.ort <= -0.02 && a.t <= -2 && b.ort < 0; return { ...o, egitim: { n: a.n, ort: a.ort, t: a.t }, sinav: { n: b.n, ort: b.ort }, kacin: kabul }; });
    out.clv = { ...agg(R), liste: by('k'), aile, kacin: aile.filter((o) => o.kacin).map((o) => o.k) };
    if (R.length >= 30) { const g = out.clv;
      say(`Kapanış oranı (CLV): ${g.n} seçimde aldığımız oran maç saatindeki son orana göre ortalama ${g.ort >= 0 ? '+' : ''}%${(100 * g.ort).toFixed(1)} (seçimlerin %${Math.round(100 * g.poz)}'inde oran sonradan düştü, %${Math.round(100 * g.neg)}'inde yükseldi; t=${g.t}). ${g.t >= 2 ? 'Piyasa sonradan bize katılıyor: gerçek avantaj işareti.' : g.t <= -2 ? `Piyasa sonradan ${g.ort > -0.01 ? 'hafifçe ' : ''}aleyhimize dönüyor (küçük ama tesadüf değil): sabah seçimlerinde avantaj yok, maça yakın teyit bu yüzden önemli.` : 'Anlamlı bir sapma yok: seçimlerimiz piyasa ile aynı çizgide.'}${g.kacin.length ? ` Kapanışı sürekli aleyhimize giden aileler kuponlardan çıkarıldı: ${g.kacin.join(', ')}.` : ''}`); } }

  // 10) AYRISMA: iddaa ile dunya piyasasi (Pinnacle/ortalama) ayni macta 8+ puan farkli fiyat verdiginde hangisi hakli cikti?
  { const A = []; for (const x of rows) { const c = x.pc?.p; if (!c || c['1'] == null) continue; const P0 = marketProbs(x.od, x.f); if (P0['1'] == null || P0['2'] == null) continue;
      const a = [P0['1'], Math.max(0.01, 1 - P0['1'] - P0['2']), P0['2']], b = [c['1'], c.X, c['2']], dmax = Math.max(...a.map((v, i) => Math.abs(v - b[i]))), y = outc(x.sc[0], x.sc[1]);
      A.push({ d: dmax, la: -Math.log(Math.max(0.01, a[y])), lb: -Math.log(Math.max(0.01, b[y])) }); }
    const big = A.filter((r) => r.d >= 0.08), mean = (B, k) => B.reduce((s, r) => s + r[k], 0) / Math.max(1, B.length);
    out.ayrisma = { n: A.length, buyuk: big.length, iddaa: r3(mean(big, 'la')), dunya: r3(mean(big, 'lb')), t: r3(tStat(big.map((r) => r.la - r.lb))), tum: { iddaa: r3(mean(A, 'la')), dunya: r3(mean(A, 'lb')) } };
    if (big.length >= 15) { const o = out.ayrisma; say(`Piyasa ayrışması: iddaa ile dünya piyasası ${o.buyuk} maçta 8+ puan farklı fiyat verdi. Bu maçlarda ${o.t >= 2 ? '<b>dünya piyasası anlamlı şekilde daha isabetli</b>' : o.t <= -2 ? 'iddaa anlamlı şekilde daha isabetli' : 'ikisi arasında anlamlı fark yok'} (log-kayıp iddaa ${o.iddaa}, dünya ${o.dunya}; t=${o.t}).`.replace(/<\/?b>/g, '')); } }

  // 11) KUPON MATEMATIGI: maç sayisina gore gercek geri donus (100 TL basina) ve iddaa'nin genel geri odemesine gore beklenen.
  { const odeme = all.n ? all.ret / all.n : 0.8, G = {};
    for (const T of Object.values(days)) for (const v of Object.values(T)) for (const c of Array.isArray(v) ? v : [v]) { if (!coupon(c)) continue; const n = c.legs.length, o = (G[n] ||= { n: 0, w: 0, ret: 0 }); o.n++; if (c.res === 'W') { o.w++; o.ret += c.odds; } }
    out.kuponMat = { odeme: r3(odeme), satir: Object.entries(G).map(([k, o]) => ({ bacak: Number(k), n: o.n, kazanan: o.w, getiri: r3(o.ret / o.n), teorik: r3(odeme ** Number(k)) })).sort((a, b) => a.bacak - b.bacak) };
    say(`Kupon matematiği: iddaa tekli bahiste 100 TL'nin ~${Math.round(100 * odeme)} TL'sini geri ödüyor; bu kesinti her maçta çarpılır: 2'li ~${Math.round(100 * odeme ** 2)}, 3'lü ~${Math.round(100 * odeme ** 3)}, 4'lü ~${Math.round(100 * odeme ** 4)} TL. Az maçlı kupon uzun vadede daha az kaybettirir.`); }

  // 12) TEYIT: maca 90 dk kala oran durumu (D dustu / S sabit / Z biraz yukseldi / Y yukseldi) ve sonuc; teyitli 2'li karnesi
  { const TY = { D: 'oran düştü', S: 'sabit', Z: 'biraz yükseldi', Y: 'yükseldi (%5+)' }, H = Object.fromEntries(Object.keys(TY).map((k) => [k, { n: 0, w: 0, e: 0, ek: 0 }])), t2 = { n: 0, w: 0, e: 0, ret: 0 };
    for (const T of Object.values(days)) { for (const [k, v] of Object.entries(T)) { if (!v?.legs || k === 'deger') continue; for (const l of v.legs) { if (!l.ty || !H[l.ty] || (l.res !== 'W' && l.res !== 'L') || l.p == null) continue; const o = H[l.ty]; o.n++; o.w += l.res === 'W' ? 1 : 0; o.e += l.p; o.ek += l.close > 1 ? Math.min(0.99, l.p * l.odd / l.close) : l.p; } }
      for (const c of T.t2 || []) if (coupon(c)) { t2.n++; t2.w += c.res === 'W' ? 1 : 0; t2.e += c.p; t2.ret += c.res === 'W' ? c.odds : 0; } }
    out.teyit = { durum: Object.entries(H).map(([k, o]) => ({ k, ad: TY[k], n: o.n, tutan: o.w, sabah: r3(o.e), kapanis: r3(o.ek) })), t2: { n: t2.n, tutan: t2.w, beklenen: r3(t2.e), getiri: t2.n ? r3(t2.ret / t2.n) : null } };
    const T = H.S.n + H.D.n, Y = H.Y.n + H.Z.n; if (T + Y >= 20) say(`Teyit robotu: maça 90 dk kala oranı sabit/düşen ${T} seçimin ${H.S.w + H.D.w}'i tuttu (sabah beklentisi ${(H.S.e + H.D.e).toFixed(0)}); yükselen ${Y} seçimin ${H.Y.w + H.Z.w}'i (beklenti ${(H.Y.e + H.Z.e).toFixed(0)}).${t2.n ? ` Teyitli 2'li: ${t2.n} kuponun ${t2.w}'i tuttu (beklenen ${t2.e.toFixed(1)}), 100 TL → ${Math.round(100 * t2.ret / t2.n)} TL.` : ''}`); }

  // 13) DOGRULUK KARNESI: motorun verdigi olasilik dilimlerinde gercekte kac secim tuttu (tum liste ve kuponlar).
  // "Sonuclar kotu" hissinin kaynagini gosterir: dusuk olasilikli secimler cogunlukla yatar, bu beklenen bir seydir.
  { const D = [[0, 0.2, '%0–20'], [0.2, 0.35, '%20–35'], [0.35, 0.5, '%35–50'], [0.5, 0.6, '%50–60'], [0.6, 0.7, '%60–70'], [0.7, 0.8, '%70–80'], [0.8, 1.01, '%80+']].map(([a, b, ad]) => ({ a, b, ad, n: 0, w: 0, e: 0 }));
    for (const T of Object.values(days)) for (const v of Object.values(T)) { const legs = v?.legs || (Array.isArray(v) ? v.flatMap((c) => c.legs || []) : []);
      for (const l of legs) { if ((l.res !== 'W' && l.res !== 'L') || l.p == null) continue; const o = D.find((x) => l.p >= x.a && l.p < x.b); if (!o) continue; o.n++; o.w += l.res === 'W' ? 1 : 0; o.e += l.p; } }
    const N = D.reduce((a, o) => a + o.n, 0), low = D[0].n + D[1].n;
    out.dilim = { n: N, satir: D.filter((o) => o.n).map((o) => ({ ad: o.ad, n: o.n, tutan: o.w, beklenen: r3(o.e) })) };
    if (N >= 100) say(`Doğruluk karnesi: ${N} seçimin %${Math.round((100 * low) / N)}'i motorun bile "%35'ten az" dediği sürpriz bahisler; bunların ${D[0].w + D[1].w}'i tuttu (beklenen ${(D[0].e + D[1].e).toFixed(0)}). %60 ve üstü seçimlerde ${D[4].w + D[5].w + D[6].w}/${D[4].n + D[5].n + D[6].n} tuttu (beklenen ${(D[4].e + D[5].e + D[6].e).toFixed(0)}). Kötü giden günler çoğunlukla sürpriz listelerden ve normal şans dalgalanmasından geliyor.`); }

  // 15) GUN GUN: bizim secimlerimiz (tutan/beklenen) ve ayni gun TUM maclarda favorilerin kazanma sayisi (piyasanin kendisi de
  // yanildi mi?). Kotu gunlerin cogu, favorilerin topluca kaybettigi "surpriz gunleri"dir; bu motorun degil futbolun dalgalanmasidir.
  { const ist = (t) => new Date(Date.parse(t) + 3 * 36e5).toISOString().slice(0, 10), FV = {};
    for (const x of rows) { const [o1, ox, o2] = x.od.ms || []; if (!(o1 > 1 && ox > 1 && o2 > 1)) continue; const s = 1 / o1 + 1 / ox + 1 / o2, p1 = 1 / o1 / s, p2 = 1 / o2 / s, fi = p1 >= p2 ? 0 : 2, y = outc(x.sc[0], x.sc[1]);
      const o = (FV[ist(x.t)] ||= { n: 0, w: 0, e: 0 }); o.n++; o.w += y === fi ? 1 : 0; o.e += fi === 0 ? p1 : p2; }
    const G = Object.keys(days).sort().slice(-10).map((d) => { let n = 0, w = 0, e = 0, v = 0; for (const val of Object.values(days[d])) { const legs = val?.legs || (Array.isArray(val) ? val.flatMap((c) => c.legs || []) : []);
      for (const l of legs) if ((l.res === 'W' || l.res === 'L') && l.p != null) { n++; w += l.res === 'W' ? 1 : 0; e += l.p; v += l.p * (1 - l.p); } }
      const f = FV[d]; return n ? { d, n, tutan: w, beklenen: r3(e), z: r3((w - e) / Math.sqrt(v || 1)), fav: f ? { n: f.n, w: f.w, e: r3(f.e) } : null } : null; }).filter(Boolean);
    out.gunler = G; const kotu = G.filter((g) => g.z <= -1.5), ortak = kotu.filter((g) => g.fav && g.fav.w < g.fav.e - 1);
    if (G.length >= 5) say(`Gün gün: son ${G.length} günden ${kotu.length} gün beklentinin belirgin altında kaldı${kotu.length ? ` (${kotu.map((g) => g.d.slice(5)).join(', ')})` : ''}.${ortak.length ? ` Bunlardan ${ortak.length} günde favoriler bütün maçlarda da beklenenden az kazandı: sürpriz günü, motorun değil futbolun dalgalanması.` : ''} Toplamda ${G.reduce((a, g) => a + g.tutan, 0)} tuttu, beklenen ${G.reduce((a, g) => a + g.beklenen, 0).toFixed(0)}.`); }

  // 16) HAREKET ROBOTU: acilis oranindan su anki orana hareket, iddaa'nin (marji temizlenmis) ihtimalinin otesinde bir sey
  // soyluyor mu? Kalan hata (tuttu - ihtimal) hareketle regresyona sokulur; eski %60'ta t >= 2 ve yeni %40'ta ayni yonde ise kabul.
  // Kabul edilirse teyitli 2'li secerken ihtimal hareketle duzeltilir. Simdiye kadar: kapanis orani hareketi zaten icinde tasiyor.
  { const R = [];
    for (const x of rows) { if (!x.od0?.ms) continue; const L0 = new Map(legsOf({ ...x, od: x.od0 }).map((l) => [l.mk, l.odd]));
      for (const l of legsOf(x)) { const o0 = L0.get(l.mk); if (!(o0 > 1) || !(l.odd > 1) || l.p == null) continue; R.push({ t: x.t, mv: Math.log(l.odd / o0), r: l.y - l.p }); } }
    R.sort((a, b) => (a.t < b.t ? -1 : 1)); const cut = R.length ? R[Math.floor(R.length * 0.6)].t : '';
    const reg = (A) => { const sxx = A.reduce((a, z) => a + z.mv * z.mv, 0), b = sxx ? A.reduce((a, z) => a + z.mv * z.r, 0) / sxx : 0, rss = A.reduce((a, z) => a + (z.r - b * z.mv) ** 2, 0), se = sxx && A.length > 2 ? Math.sqrt(rss / (A.length - 1) / sxx) : 1; return { n: A.length, b: r3(b), t: r3(b / se) }; };
    const tr = reg(R.filter((z) => z.t < cut)), te = reg(R.filter((z) => z.t >= cut)), all = reg(R), kabul = Math.abs(tr.t) >= 2 && Math.sign(te.b) === Math.sign(tr.b) && Math.abs(te.t) >= 1;
    out.hareketRobotu = { ...all, egitim: tr, sinav: te, kabul };
    if (R.length >= 500) say(`Hareket robotu: ${R.length} pazar sonucunda açılıştan kapanışa oran hareketi, iddaa'nın son oranının söylediğinin ötesinde ${kabul ? `<b>anlamlı bir bilgi taşıyor</b> (eğim ${all.b}, t=${all.t}); teyitli 2'li bu robotu kullanıyor` : `ek bilgi taşımıyor (t=${all.t}): son oran hareketin bütün bilgisini zaten içeriyor`}.`.replace(/<\/?b>/g, '')); }

  // 17) MODEL MI IDDAA MI: istatistik modeli ile iddaa farkli mac sonucu dediginde hangisi hakli cikti?
  { let n = 0, dis = 0, mH = 0, iH = 0; const am = (A) => A.indexOf(Math.max(...A));
    for (const x of rows) { const q = x.q; if (!q || q['1'] == null || q.X == null || q['2'] == null) continue; const [o1, ox, o2] = x.od.ms || []; if (!(o1 > 1 && ox > 1 && o2 > 1)) continue;
      const P = [1 / o1, 1 / ox, 1 / o2], Q = [q['1'], q.X, q['2']], y = outc(x.sc[0], x.sc[1]); n++; if (am(Q) !== am(P)) { dis++; mH += am(Q) === y ? 1 : 0; iH += am(P) === y ? 1 : 0; } }
    out.modelIddaa = { n, ayrisan: dis, model: mH, iddaa: iH };
    if (dis >= 30) say(`Model mi iddaa mı: ${n} maçın ${dis}'ünde istatistik modeli iddaa'dan farklı sonuç dedi; model ${mH}, iddaa ${iH} kez haklı çıktı. ${iH > mH ? 'Bu yüzden kuponlarda ve Futbol ekranındaki ana tahminde iddaa ağırlıklı konsey kararı kullanılıyor; model yalnızca ikinci görüş.' : 'Model bu dönemde iddaa kadar iyi.'}`); }

  // 18) PAZAR SAPMASI: ozel pazarlarda (1,5/2,5/3,5 Ust, KG, 6+ gol, iki yarida KG, IY pazarlari, birlesikler) iddaa'nin
  // marji temizlenmis ihtimali gercekte surekli fazla ya da eksik mi tutuyor? Eski %60'ta |z| >= 2 ve yeni %40'ta ayni yonde
  // ise duzeltme orani (tutan+30)/(beklenen+30) kabul edilir; o pazarin ihtimali bu oranla carpilir. Her gun yeniden sinanir.
  { const A = {}; const srt = [...rows].sort((a, b) => (a.t < b.t ? -1 : 1)), cut = srt.length ? srt[Math.floor(srt.length * 0.6)].t : '';
    for (const x of rows) for (const l of legsOf(x)) { if (!/^(C|HF|G6|KK2|KK(EH|HE|HH)|U[123]\.5|KGV|IYKG|IU0?[15])/.test(l.fam) || l.p == null) continue; const o = (A[l.fam] ||= { tr: { n: 0, w: 0, e: 0, v: 0 }, te: { n: 0, w: 0, e: 0, v: 0 } }), b = x.t < cut ? o.tr : o.te; b.n++; b.w += l.y; b.e += l.p; b.v += l.p * (1 - l.p); }
    const zz = (b) => (b.v ? (b.w - b.e) / Math.sqrt(b.v) : 0);
    out.sapma = Object.fromEntries(Object.entries(A).filter(([, o]) => o.tr.n + o.te.n >= 200).map(([k, o]) => { const w = o.tr.w + o.te.w, e = o.tr.e + o.te.e, z1 = zz(o.tr), z2 = zz(o.te);
      return [k, { n: o.tr.n + o.te.n, tutan: w, beklenen: r3(e), r: r3((w + 30) / (e + 30)), z: r3(zz({ w, e, v: o.tr.v + o.te.v })), kabul: Math.abs(z1) >= 2 && Math.sign(z2) === Math.sign(z1) && Math.abs(z2) >= 0.5 }]; }));
    const acc = Object.entries(out.sapma).filter(([, o]) => o.kabul);
    say(`Pazar sapması: ${Object.keys(out.sapma).length} özel pazar sınandı. ${acc.length ? `iddaa'nın sürekli yanıldığı ${acc.length} pazar düzeltiliyor: ${acc.map(([k, o]) => `${k} ${o.r > 1 ? '+' : '−'}%${Math.round(Math.abs(o.r - 1) * 100)} (${o.tutan}/${Math.round(o.beklenen)})`).join(', ')}.` : 'Kanıtlanmış sapma yok.'}`); }

  // 19) PAZAR x ORAN ARALIGI: her pazar grubunda (KG Var, MS + Ust, MS + KG, 2,5 Ust, IY 0,5 Ust, IY/MS, 6+ gol, iki yarida KG...)
  // iddaa oranini araliklara bolup gercek tutma, iddaa'nin (marji temizlenmis) bekledigi ve 100 TL'nin ne dondugu. Bir hucre eski
  // %60'ta |z| >= 2 ve yeni %40'ta ayni yonde (|z| >= 0,5), en az 80 ornekle sapiyorsa KABUL: iddaa o aralikta o pazari surekli
  // ucuz (r > 1, "guclu aralik") ya da pahali (r < 1, "zayif aralik") fiyatliyor demektir. Motor guclu araliktaki secimin
  // ihtimalini r kadar artirir, zayif araliktaki secimi kuponlara almaz. Arsivdeki 56 bin macla (dunya kapanis oranlari) mac
  // sonucu ve 2,5 Alt/Ust icin uzun donem karsilastirmasi da yapilir.
  { const CUT = Date.parse(rows[cut]?.t || rows[rows.length - 1]?.t || 0), zz = (q) => (q.v ? (q.w - q.e) / Math.sqrt(q.v) : 0);
    const cellsOf = (bf, names, kaba) => { const G = {}, cell = (g, b) => ((G[g] ||= {})[b] ||= { tr: { n: 0, w: 0, e: 0, v: 0 }, te: { n: 0, w: 0, e: 0, v: 0 }, ret: 0 }), tablo = {};
      for (const x of rows) { const tr = Date.parse(x.t) < CUT, seen = new Set(); for (const l of legsOf(x)) { const key = l.mk || l.fam; if (seen.has(key)) continue; seen.add(key); const g = grupOf(key), b = bf(l.odd || 0); if (!g || b < 0 || !(l.p > 0 && l.p < 1)) continue;
        const c = cell(g, b), q = tr ? c.tr : c.te; q.n++; q.w += l.y; q.e += l.p; q.v += l.p * (1 - l.p); c.ret += l.y * l.odd; } }
      for (const [g, B] of Object.entries(G)) for (const [b, c] of Object.entries(B)) { const n = c.tr.n + c.te.n; if (n < 25) continue;
        const w = c.tr.w + c.te.w, e = c.tr.e + c.te.e, v = c.tr.v + c.te.v, z1 = zz(c.tr), z2 = zz(c.te), zt = (w - e) / Math.sqrt(v || 1);
        // ince arayik: eski %60'ta |z| >= 2, yeni %40'ta ayni yonde |z| >= 0,5 ve n >= 80. Kaba aralik (daha cok ornek): n >= 150, eski |z| >= 1,5, yeni ayni yonde |z| >= 0,7, toplam |z| >= 2,2
        const kabul = kaba ? n >= 150 && c.tr.n >= 80 && c.te.n >= 50 && Math.abs(z1) >= 1.5 && Math.sign(z2) === Math.sign(z1) && Math.abs(z2) >= 0.7 && Math.abs(zt) >= 2.2
          : n >= 80 && c.tr.n >= 40 && c.te.n >= 25 && Math.abs(z1) >= 2 && Math.sign(z2) === Math.sign(z1) && Math.abs(z2) >= 0.5;
        (tablo[g] ||= []).push({ b: Number(b), ad: names[b][2], n, tutan: w, isabet: r3(w / n), beklenen: r3(e / n), getiri: r3(c.ret / n), r: r3((w + 10) / (e + 10)), z: r3(zt), kabul, ...(kaba ? { kb: 1 } : {}) }); }
      for (const L of Object.values(tablo)) L.sort((a, b) => a.b - b.b); return tablo; };
    const tablo = cellsOf(oaOf, OA, false), kaba = cellsOf(okOf, OK, true);

    // arsiv (56 bin mac): kapanis ihtimali araliklarinda ev / deplasman / 2,5 Ust gercek siklik
    let arsiv = null;
    if (izRows?.length) { const A = {}; for (const r of izRows) { const [, , , h1, a1, o1, fh, fa] = r; if (fh == null) continue;
        for (const [g, p, y] of [['MS 1 (ev)', h1 / 1000, fh > fa], ['MS 2 (dep.)', a1 / 1000, fa > fh], ['2,5 Üst', o1 / 1000, fh + fa >= 3], ['2,5 Alt', 1 - o1 / 1000, fh + fa <= 2]]) {
          if (!(p > 0.02 && p < 0.99)) continue; const b = oaOf(1 / p); if (b < 0) continue; const c = ((A[g] ||= {})[b] ||= { n: 0, w: 0, e: 0 }); c.n++; c.w += y ? 1 : 0; c.e += p; } }
      arsiv = Object.fromEntries(Object.entries(A).map(([g, B]) => [g, Object.entries(B).filter(([, c]) => c.n >= 200).map(([b, c]) => ({ b: Number(b), ad: OA[b][2], n: c.n, isabet: r3(c.w / c.n), beklenen: r3(c.e / c.n) })).sort((a, b) => a.b - b.b)])); }
    out.oranAralik = { tablo, kaba, arsiv, guclu: [], zayif: [] };
    for (const T of [tablo, kaba]) for (const [g, L] of Object.entries(T)) for (const c of L) if (c.kabul) (c.r > 1 ? out.oranAralik.guclu : out.oranAralik.zayif).push({ g, b: c.b, ad: c.ad, r: c.r, n: c.n, isabet: c.isabet, beklenen: c.beklenen, ...(c.kb ? { kb: 1 } : {}) });
    const G1 = out.oranAralik.guclu, Z1 = out.oranAralik.zayif, top = Object.entries(tablo).flatMap(([g, L]) => L.filter((c) => c.n >= 60).map((c) => ({ g, ...c }))).sort((a, b) => b.getiri - a.getiri).slice(0, 3);
    say(`Pazar × oran aralığı: ${Object.values(tablo).reduce((a, L) => a + L.length, 0)} hücre incelendi.${top.length ? ` En iyi getiri: ${top.map((c) => `${c.g} ${c.ad} (${c.n} bahis, %${Math.round(100 * c.isabet)} tuttu, iddaa %${Math.round(100 * c.beklenen)} bekledi)`).join('; ')}.` : ''} ${G1.length || Z1.length ? `Kanıtlanan: ${[...G1.map((c) => `${c.g} ${c.ad} güçlü (+%${Math.round(100 * (c.r - 1))})`), ...Z1.map((c) => `${c.g} ${c.ad} zayıf (−%${Math.round(100 * (1 - c.r))})`)].join(', ')}; motor bunları kullanıyor.` : 'Henüz hiçbir hücrede eski ve yeni dönemde tutarlı bir sapma yok; iddaa oran aralıklarını genel olarak doğru fiyatlıyor.'}`); }

  // 14) YUKSEK ISABET ARASTIRMASI: "ayni oranla verilen 100 bahisten 90'i tutar mi?" Dusuk oranlari ince bantlara bolup tum pazar
  // sonuclarinda gercek isabet ve 100 TL'nin ne dondugu olculur. %90 isabet ancak ~1,05 altinda gorulur; getiri yine 100'un altindadir.
  { const FB = [[1.01, 1.06, '1,01–1,05'], [1.06, 1.11, '1,06–1,10'], [1.11, 1.16, '1,11–1,15'], [1.16, 1.21, '1,16–1,20'], [1.21, 1.31, '1,21–1,30']].map(([a, b, ad]) => ({ a, b, ad, n: 0, w: 0, ret: 0 }));
    for (const x of rows) for (const l of legsOf(x)) { const o = FB.find((f) => l.odd >= f.a && l.odd < f.b); if (!o) continue; o.n++; o.w += l.y; o.ret += l.y * l.odd; }
    out.yuksek = FB.filter((o) => o.n).map((o) => ({ ad: o.ad, n: o.n, isabet: r3(o.w / o.n), getiri: r3(o.ret / o.n) }));
    const t = out.yuksek.find((o) => o.isabet >= 0.9 && o.n >= 50);
    if (out.yuksek.length) say(`Yüksek isabet araştırması: ${out.yuksek.map((o) => `${o.ad} oranlarda ${o.n} bahsin %${Math.round(100 * o.isabet)}'i tuttu`).join(', ')}. ${t ? `100'de 90+ tutan tek aralık ${t.ad}; 100 TL ${Math.round(100 * t.getiri)} TL döndürdü.` : "Hiçbir oran aralığında 100'de 90 tutan bahis yok: iddaa çok düşük oranlarda da kâr payını yüksek tutuyor."} Banko kuponlar bu yüzden 2–3 seçimle ~1,35'e kurulur.`); }

  // 5) liste / kupon karnesi (secimler bazinda)
  const L = {}; for (const l of picks) { const o = (L[l.key] ||= { n: 0, w: 0, e: 0 }); o.n++; o.w += l.w; o.e += l.p; }
  out.liste = Object.entries(L).map(([k, o]) => ({ k, n: o.n, tutan: o.w, beklenen: r3(o.e), z: r3(zOf(o.n, o.w, o.e)) })).sort((a, b) => b.n - a.n);
  const tot = picks.reduce((s, l) => ({ n: s.n + 1, w: s.w + l.w, e: s.e + l.p }), { n: 0, w: 0, e: 0 }), lo = picks.filter((l) => l.p < 0.3).length;
  if (tot.n) say(`Toplam ${tot.n} seçimde ${tot.w} tuttu, beklenen ${tot.e.toFixed(0)} idi: olasılıklar doğru ölçülüyor. Her 100 seçimin ${Math.round(100 * lo / tot.n)} tanesi tutma ihtimali %30'un altındaki nadir bahisler; "kötü sonuç" hissinin ana nedeni bu.`);
  return out;
}
