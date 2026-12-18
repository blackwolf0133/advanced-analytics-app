// Geriye donuk test: yeni kupon kurallarinin secim tarzi gecmis maclarda (oran + sonuc) gercekten soylendigi kadar tutuyor mu?
// Kullanim: node tools/test/geriTest.mjs <veri klasoru>  (f/oran.json, f/sezon.json, f/gun.json)
import fs from 'fs'; import path from 'path';
import { marketLegs, SPECIAL } from '../gunluk.mjs';
import { CMB, cmbOdd, cmbHit, marketProbs } from '../../web/src/oran.js';
const DIR = process.argv[2], rj = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f)));
const H = rj('f/oran.json'), ev = rj('f/sezon.json').ev, G = rj('f/gun.json'), LG = G.leagues;
const res = (id) => { const r = ev[id]; if (!r) { const f = H.fdres?.[id]; return f ? [f[0], f[1], null, null] : null; } const aet = r[10]; return [aet ? r[11] : r[5], aet ? r[12] : r[6], r[7], r[8]]; };
const rows = []; for (const [id, h] of Object.entries(H.ev)) { const sc = res(id); if (sc && h.od?.ms && !LG[h.lg]?.nat) rows.push({ id, t: h.t, lg: h.lg, f: LG[h.lg]?.f ?? 0.443, od: h.od, sc }); }
console.log('mac', rows.length, rows.map((r) => r.t).sort()[0], '->', rows.map((r) => r.t).sort().at(-1));
const legs = []; for (const x of rows) { const pr = marketProbs(x.od, x.f);
  for (const l of marketLegs(x.od)) { if (l.ht && x.sc[2] == null) continue; legs.push({ id: x.id, t: x.t, lg: x.lg, mk: l.mk, c: 0, odd: l.odd, p: l.pm, y: l.hit(...x.sc) ? 1 : 0 }); }
  for (const k of CMB) { const o = cmbOdd(k, x.od); if (!(o > 1) || pr[k] == null) continue; legs.push({ id: x.id, t: x.t, lg: x.lg, mk: k, c: 1, odd: o, p: pr[k], y: cmbHit(k, x.sc[0], x.sc[1]) ? 1 : 0 }); }
  for (const [k, S] of Object.entries(SPECIAL)) { if (S.ht && x.sc[2] == null) continue; const o = S.odd(x.od); if (!(o > 1) || pr[k] == null) continue; legs.push({ id: x.id, t: x.t, lg: x.lg, mk: k, s: 1, odd: o, p: pr[k], y: S.hit(...x.sc) ? 1 : 0 }); } }
const st = (L) => { const n = L.length, w = L.reduce((a, l) => a + l.y, 0), e = L.reduce((a, l) => a + l.p, 0), r = L.reduce((a, l) => a + l.y * l.odd, 0); const z = (w - e) / Math.sqrt(Math.max(1e-9, L.reduce((a, l) => a + l.p * (1 - l.p), 0)));
  return `n=${n} tuttu %${(100 * w / n).toFixed(1)} beklenen %${(100 * e / n).toFixed(1)} z=${z.toFixed(1)} getiri ${(r / n).toFixed(3)}`; };
const best = (L, sc) => { const m = new Map(); for (const l of L) { const b = m.get(l.id); if (!b || sc(l) > sc(b)) m.set(l.id, l); } return [...m.values()]; };
const out = (ad, L) => console.log(ad.padEnd(46), st(L));
// 1) yuksek oranli kuponun ayak havuzu: p >= 0,60, oran 1,25-2,20, mac basina tek ayak
const yA = legs.filter((l) => !l.s && l.p >= 0.6 && l.odd >= 1.25 && l.odd <= 2.2);
out('Y: mac basina en yuksek p*oran (simdiki kural)', best(yA, (l) => l.p * l.odd));
out('Y: mac basina en yuksek p', best(yA, (l) => l.p));
for (const [a, b] of [[0.6, 0.65], [0.65, 0.7], [0.7, 0.8], [0.8, 1]]) out(`  p ${a}-${b} (p*oran secimi)`, best(yA, (l) => l.p * l.odd).filter((l) => l.p >= a && l.p < b));
// pazar ailesine gore (p*oran secimi)
const fam = (mk) => (/^C/.test(mk) ? (/KG|KY/.test(mk) && /U|A/.test(mk.slice(1, 2)) ? 'UstAlt&KG' : /KG|KY/.test(mk) ? 'MS&KG' : 'MS&UstAlt') : /^[12X]$/.test(mk) ? 'MS' : /^(1X|12|X2)$/.test(mk) ? 'CS' : /^KG/.test(mk) ? 'KG' : /^I/.test(mk) ? 'IY gol' : /^[UA]/.test(mk) ? 'Ust/Alt' : mk);
const B = best(yA, (l) => l.p * l.odd), F = {}; for (const l of B) (F[fam(l.mk)] ||= []).push(l); for (const [k, L] of Object.entries(F)) if (L.length >= 40) out(`  aile ${k}`, L);
// 2) MS + Gol: birlesik, p >= 0,50, oran 1,4-3
const mA = legs.filter((l) => l.c && l.p >= 0.5 && l.odd >= 1.4 && l.odd <= 3);
out('M: MS+Gol p*oran secimi', best(mA, (l) => l.p * l.odd)); out('M: MS+Gol en yuksek p', best(mA, (l) => l.p));
// 3) 4'lu ayaklari
out("4: Guvenli (ana pazar p>=0,68, oran>=1,15)", best(legs.filter((l) => !l.c && !l.s && l.p >= 0.68 && l.odd >= 1.15), (l) => l.p));
out("4: MS+Gol (MS&.., p>=0,50, oran<=2,6)", best(legs.filter((l) => l.c && !/^C[UA]/.test(l.mk) && l.p >= 0.5 && l.odd <= 2.6), (l) => l.p));
// 4) 3 gunluk gol listeleri: 3 gunluk pencerelerde en yuksek p'li 6 mac, tek gunluk en iyi 4 ile kiyas
const day = (t) => new Date(Date.parse(t) + 3 * 36e5).toISOString().slice(0, 10), days = [...new Set(rows.map((r) => day(r.t)))].sort();
for (const k of ['G6', 'KK2', 'KKEH', 'KKHH']) { const L = legs.filter((l) => l.mk === k); const top3 = [], top1 = [], rest = [];
  for (let i = 0; i + 2 < days.length; i += 3) { const W = L.filter((l) => days.slice(i, i + 3).includes(day(l.t))).sort((a, b) => b.p - a.p); top3.push(...W.slice(0, 6)); rest.push(...W.slice(6, 30)); }
  for (const d of days) top1.push(...L.filter((l) => day(l.t) === d).sort((a, b) => b.p - a.p).slice(0, 4));
  out(`${k}: 3 gunun en iyi 6'si`, top3); out(`${k}: tek gunun en iyi 4'u`, top1); out(`${k}: 3 gunde 7-30. sira`, rest); }
// 5) Guvenli 4'lu ayak havuzunun dokumu (aile x oran)
{ const L = best(legs.filter((l) => !l.c && !l.s && l.p >= 0.68 && l.odd >= 1.15), (l) => l.p), F2 = {};
  for (const l of L) { const k = fam(l.mk) + ' ' + (l.odd < 1.25 ? '1.15-1.25' : l.odd < 1.35 ? '1.25-1.35' : '1.35+'); (F2[k] ||= []).push(l); }
  for (const [k, X] of Object.entries(F2).sort()) if (X.length >= 30) out(`  G4 ${k}`, X);
  const all = legs.filter((l) => !l.c && !l.s && l.p >= 0.68 && l.odd >= 1.15), F3 = {}; for (const l of all) (F3[l.mk] ||= []).push(l);
  for (const [k, X] of Object.entries(F3).sort((a, b) => b[1].length - a[1].length)) if (X.length >= 60) out(`  tum p>=0,68 pazar ${k}`, X); }
