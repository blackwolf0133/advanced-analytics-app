// Tutarlilik denetimi: bir gunun butun ciktilarini (skor tahmini, listeler, kuponlar, guclu secimler) capraz kontrol eder.
// Kullanim: node tools/denetim.mjs <gunluk.json> <gun.json> [gun YYYY-MM-DD]
// Raporlar: (1) ayni macta birbiriyle AYNI ANDA tutamayacak iki secim, (2) skor tahminiyle celisen secimler,
// (3) ilk yari skoru mac skorundan buyuk, (4) ayni kuponda ayni mac.
import fs from 'node:fs';
import { pickHit } from './gunluk.mjs';

const [, , fG, fM, dArg] = process.argv;
const G = JSON.parse(fs.readFileSync(fG)), M = JSON.parse(fs.readFileSync(fM));
const day = dArg || Object.keys(G.days).sort().pop(), T = G.days[day];
const byId = new Map(M.matches.map((m) => [m.id, m]));
const COUPONS = ['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4kg', 'h4yuksek', 'h4orta'];

// skor uzayi: mac sonu 0-8, ilk yari mac sonunu asamaz
const S = []; for (let h = 0; h <= 8; h++) for (let a = 0; a <= 8; a++) for (let h1 = 0; h1 <= h; h1++) for (let a1 = 0; a1 <= a; a1++) S.push([h, a, h1, a1]);
const compatible = (m1, m2) => S.some(([h, a, h1, a1]) => pickHit(m1, h, a, h1, a1) !== false && pickHit(m2, h, a, h1, a1) !== false);

const picks = new Map();   // mac id -> [{src, mk, label, p, coupon}]
for (const [k, v] of Object.entries(T)) {
  if (!v?.legs) continue;
  const coupon = COUPONS.includes(k) || k === 'guclu';
  const legs = coupon ? v.legs : v.legs.slice(0, 7);   // listelerde ilk 7 gosterilir
  const seen = new Set();
  for (const l of legs) {
    if (coupon && COUPONS.includes(k)) { if (seen.has(l.id)) console.log(`[AYNI KUPONDA TEKRAR] ${k}: ${l.h}-${l.a}`); seen.add(l.id); }
    (picks.get(l.id) || picks.set(l.id, []).get(l.id)).push({ src: k, mk: l.mk, label: l.label || l.mk, p: l.p, coupon, h: l.h, a: l.a, t: l.t });
  }
}
const out = { celiski: [], skor: [], ht: 0, nMac: picks.size, nSecim: 0 };
for (const [id, P] of picks) {
  out.nSecim += P.length;
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const x = P[i], y = P[j]; if (x.mk === y.mk) continue;
    if (/^HF/.test(x.mk) && /^HF/.test(y.mk)) continue;   // IY/MS listeleri ayni macin sonuc ihtimalleri (bilerek ortusur)
    if (!compatible(x.mk, y.mk)) out.celiski.push({ mac: `${x.h}-${x.a}`, a: `${x.src}: ${x.label}`, b: `${y.src}: ${y.label}`, kupon: x.coupon || y.coupon });
  }
  const sk = byId.get(id)?.sk; if (!sk) continue;
  const [h, a] = sk.ft[0][0].split('-').map(Number), [h1, a1] = sk.ht[0][0].split('-').map(Number);
  if (h1 > h || a1 > a) out.ht++;
  for (const x of P) { const r = pickHit(x.mk, h, a, h1, a1); if (r === false) out.skor.push({ mac: `${x.h}-${x.a}`, skor: `İY ${sk.ht[0][0]} · MS ${sk.ft[0][0]}`, secim: `${x.src}: ${x.label}`, p: x.p, kupon: x.coupon }); }
}
console.log(`gun ${day}: ${out.nMac} mac, ${out.nSecim} secim`);
console.log(`celisen secim cifti: ${out.celiski.length} (kuponu iceren: ${out.celiski.filter((c) => c.kupon).length})`);
for (const c of out.celiski.slice(0, 15)) console.log(`   ${c.mac}: ${c.a}  <>  ${c.b}`);
console.log(`skor tahminiyle celisen secim: ${out.skor.length} (kuponlarda: ${out.skor.filter((c) => c.kupon).length})`);
for (const c of out.skor.filter((c) => c.kupon).slice(0, 12)) console.log(`   [kupon] ${c.mac} ${c.skor} <> ${c.secim} (%${Math.round(c.p * 100)})`);
for (const c of out.skor.filter((c) => !c.kupon).slice(0, 8)) console.log(`   [liste] ${c.mac} ${c.skor} <> ${c.secim} (%${Math.round(c.p * 100)})`);
console.log(`ilk yari skoru mac skorundan buyuk: ${out.ht}`);
if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(out));
