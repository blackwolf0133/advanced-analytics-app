// Gunluk: iddaa bulteninin gercek oranlariyla gunluk banko kombine (toplam oran 1,35-1,45), 6+ gol ve
// iki yarida karsilikli gol listeleri. Her gun bir kez, maclar baslamadan dondurulur; ertesi gun sonuclari islenir.
// Ayrica her macin mac oncesi son oranlari saklanir (f/oran.json): sonuc biriktikce oran olasiliklari kalibre edilir.
import { IDDAA, IDDAA_COMP, IDDAA_EVENT, parseIddaa, matchEvents, fair, HF, hfHit, nameSim, CMB, cmbHit, cmbOdd, cmbMbKey, cmbLabel, scoreDist, scorePmf, setScoreParams, marketProbs as mp0 } from '../web/src/oran.js';
import { isotonic, calib, footLegs } from '../web/src/kombine.js';
import { summarize } from './ozet.mjs';
import { seriGuncelle, bankoGun, t2Gun } from './seri.mjs';
import { consensus } from './konsensus.mjs';
import { learn, bandOf, famOf, grupOf, oaOf, okOf } from './ogren.mjs';
import { izIndex, izVec, izNear, izFreq, izGroup, izBlend } from './iz.mjs';
import { KON, QKEY, konseyP, konseyOgren } from './konsey.mjs';
import { indexOf as gpIndex, profil as gpProfil, golluLig, GPK, YK } from './golprofil.mjs';

const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
const istDay = (t) => new Date(Date.parse(t) + 3 * 36e5).toISOString().slice(0, 10);   // Turkiye saati (UTC+3, yaz saati yok)
const ln = (x) => String(x).replace('.', ',');

/** Banko icin secenekler: oran, marji temizlenmis olasilik, sonuc kurali. */
export function marketLegs(od) {
  const out = [], P = marketProbs(od), add = (mk, label, odd, pm, hit, fam, mbKey, ht = false) => { if (odd > 1 && pm > 0) out.push({ mk, label, odd, pm, hit, fam, mbKey, ht }); };
  if (od.ms) { add('1', 'MS 1', od.ms[0], P['1'], (h, a) => h > a, 'MS', 'ms'); add('2', 'MS 2', od.ms[2], P['2'], (h, a) => h < a, 'MS', 'ms'); }
  if (od.cs) { add('1X', 'ÇŞ 1-X', od.cs[0], P['1X'], (h, a) => h >= a, 'CS', 'cs'); add('12', 'ÇŞ 1-2', od.cs[1], P['12'], (h, a) => h !== a, 'CS', 'cs'); add('X2', 'ÇŞ X-2', od.cs[2], P.X2, (h, a) => h <= a, 'CS', 'cs'); }
  if (od.kg) { add('KGV', 'KG Var', od.kg[0], P.KGV, (h, a) => h > 0 && a > 0, 'KG', 'kg'); add('KGY', 'KG Yok', od.kg[1], P.KGY, (h, a) => !(h > 0 && a > 0), 'KG', 'kg'); }
  for (const [l, v] of Object.entries(od.ou || {})) { const n = Number(l); add(`A${l}`, `${ln(l)} Alt`, v[0], P[`A${l}`], (h, a) => h + a < n, 'OU', `ou${l}`); add(`U${l}`, `${ln(l)} Üst`, v[1], P[`U${l}`], (h, a) => h + a > n, 'OU', `ou${l}`); }
  for (const [l, v] of Object.entries(od.iou || {})) { const n = Number(l); add(`IA${l}`, `İY ${ln(l)} Alt`, v[0], P[`IA${l}`], (h, a, h1, a1) => h1 + a1 < n, 'IOU', `iou${l}`, true); add(`IU${l}`, `İY ${ln(l)} Üst`, v[1], P[`IU${l}`], (h, a, h1, a1) => h1 + a1 > n, 'IOU', `iou${l}`, true); }
  return out;
}
const MODEL_KEY = { '1': '1', '2': '2', '1X': '1X', X2: 'X2', 'A2.5': 'A', 'U2.5': 'U', KGV: 'KGV', KGY: 'KGY' };
const legRule = (mk) => {
  const L = marketLegs({ ms: [2, 3, 4], cs: [1.2, 1.3, 1.4], kg: [1.8, 1.9], ou: { [mk.replace(/^I?[AU]/, '')]: [1.9, 1.9] }, iou: { [mk.replace(/^I?[AU]/, '')]: [1.9, 1.9] } });
  return L.find((l) => l.mk === mk);
};
export const SPECIAL = {
  G6: { key: 'g6', hit: (h, a) => h + a >= 6, ht: false, odd: (od) => od.tg?.[3] },
  KK2: { key: 'kk2', hit: (h, a, h1, a1) => h1 > 0 && a1 > 0 && h - h1 > 0 && a - a1 > 0, ht: true, odd: (od) => od.kk2?.[0] },
  // IY KG ve 2Y KG kombinasyonlari (iddaa "1. ve 2. Yarida KG": Evet/Evet, Evet/Hayir, Hayir/Evet, Hayir/Hayir)
  KKEH: { key: 'kkeh', hit: (h, a, h1, a1) => h1 > 0 && a1 > 0 && !(h - h1 > 0 && a - a1 > 0), ht: true, odd: (od) => od.kk2?.[1] },
  KKHE: { key: 'kkhe', hit: (h, a, h1, a1) => !(h1 > 0 && a1 > 0) && h - h1 > 0 && a - a1 > 0, ht: true, odd: (od) => od.kk2?.[2] },
  KKHH: { key: 'kkhh', hit: (h, a, h1, a1) => !(h1 > 0 && a1 > 0) && !(h - h1 > 0 && a - a1 > 0), ht: true, odd: (od) => od.kk2?.[3] },
  'U3.5': { key: 'u35', hit: (h, a) => h + a >= 4, ht: false, odd: (od) => od.ou?.['3.5']?.[1] },
  KGV: { key: 'kgv', hit: (h, a) => h > 0 && a > 0, ht: false, odd: (od) => od.kg?.[0] },
  IYKG: { key: 'iykg', hit: (h, a, h1, a1) => h1 > 0 && a1 > 0, ht: true, odd: (od) => od.iykg?.[0] },
  IU05: { key: 'iu05', hit: (h, a, h1, a1) => h1 + a1 >= 1, ht: true, odd: (od) => od.iou?.['0.5']?.[1] },
  IU15: { key: 'iu15', hit: (h, a, h1, a1) => h1 + a1 >= 2, ht: true, odd: (od) => od.iou?.['1.5']?.[1] },
  'U1.5': { key: 'u15', hit: (h, a) => h + a >= 2, ht: false, odd: (od) => od.ou?.['1.5']?.[1] },
  'U2.5': { key: 'u25', hit: (h, a) => h + a >= 3, ht: false, odd: (od) => od.ou?.['2.5']?.[1] },
};
// IY/MS: dokuz secenek, her biri ayri liste (hf11 = IY 1 / MS 1, hf10 = IY 1 / MS 0 ...)
HF.forEach((k, i) => { SPECIAL[`HF${k}`] = { key: `hf${k}`, hit: (h, a, h1, a1) => hfHit(k, h, a, h1, a1), ht: true, odd: (od) => od.iyms?.[i], mb: 'iyms' }; });
// Herhangi bir secimin (birlesik, ozel liste, tek pazar ya da MS 0) iddaa'daki guncel orani; yoksa undefined
export const oddOf = (mk, od) => (!od ? undefined : /^C/.test(mk) ? cmbOdd(mk, od) : SPECIAL[mk] ? SPECIAL[mk].odd(od) : mk === 'X' ? od.ms?.[1] : marketLegs(od).find((x) => x.mk === mk)?.odd);
const SPL = { G6: '6+ gol', KK2: 'İki yarıda KG', KKEH: 'İY KG Var · 2Y KG Yok', KKHE: 'İY KG Yok · 2Y KG Var', KKHH: 'İY KG Yok · 2Y KG Yok', 'U1.5': '1,5 Üst', 'U2.5': '2,5 Üst', 'U3.5': '3,5 Üst', KGV: 'KG Var', IYKG: 'İY KG Var', IU05: 'İY 0,5 Üst', IU15: 'İY 1,5 Üst' };
const ouLabel = (mk) => { const m = /^(I?)([UA])(\d\.5)$/.exec(mk); return m ? `${m[1] ? 'İY ' : ''}${m[3].replace('.', ',')} ${m[2] === 'U' ? 'Üst' : 'Alt'}` : null; };
const labelOf = (mk) => (/^C/.test(mk) ? cmbLabel(mk) : /^HF/.test(mk) ? `İY/MS ${mk[2]}/${mk[3]}` : SPL[mk] || ouLabel(mk) || marketLegs({ ms: [2, 3, 4], cs: [1.2, 1.3, 1.4], kg: [1.8, 1.9], ou: { 2.5: [1.9, 1.9], 3.5: [1.9, 1.9], 1.5: [1.9, 1.9] }, iou: { 0.5: [1.9, 1.9], 1.5: [1.9, 1.9] } }).find((x) => x.mk === mk)?.label || mk);
const hitOf = (mk, h, a, h1, a1) => (mk === 'X' ? h === a : pickHit(mk, h, a, h1, a1));
const needHt = (mk) => !!(SPECIAL[mk]?.ht || (!/^C/.test(mk) && mk !== 'X' && legRule(mk)?.ht));
// Birlesik pazar listeleri: her mac icin ailenin en olasi secenegi (or. MS 1 ve 2,5 Ust ya da MS 2 ve 2,5 Ust)
/** Herhangi bir secimin (liste, kupon, guclu secim) verilen skorla tutup tutmadigi: h-a mac sonu, h1-a1 ilk yari. */
// Oran izi (bkz. iz.mjs): bu calismada izi bulunan maclarin olasiliklari, ogrenme motorunun kabul ettigi gruplarda arsivdeki
// benzer izli maclarin sikligiyla birlestirilir. Motor kabul etmediyse IZS bos kalir ve olasiliklar degismez.
let IZS = null;   // { I, M: { grup: m }, near: WeakMap(od -> komsular), cache: WeakMap }
const izKey = (k) => (k === 'X' ? '0' : k);
function izAdj(od, k, p) {
  if (!IZS || p == null) return p; const m = IZS.M[izGroup(k === '0' ? 'X' : k)], nb = IZS.near.get(od); if (!Number.isFinite(m) || !nb) return p;
  const fr = izFreq(IZS.I, nb, (a, b, c, d) => pickHit(izKey(k), a, b, c, d)); return fr ? izBlend(p, fr.f, fr.neff, m) : p;
}
let KONS = null;   // { W: { bahis: agirliklar }, by: WeakMap(od -> { q, pc }) }: robot konseyinin kabul edilen bahisleri
function konAdj(od, P) { const x = KONS?.by.get(od); if (!x) return P; for (const [k, w] of Object.entries(KONS.W)) if (P[k] != null) P[k] = konseyP(w, P[k], x.q?.[QKEY[k]] ?? null, x.pc?.p?.[k] ?? null); return P; }
let GPS = null;   // { W: { pazar: agirlik }, by: WeakMap(od -> gol profili) }: ogrenme motorunun kabul ettigi gol profili duzeltmesi
function marketProbs(od, f) { const P = marketProbs0(od, f), x = GPS?.by.get(od); if (!x) return P;
  for (const [k, w] of Object.entries(GPS.W)) { const [b, yy] = k.split('~'); if (P[b] == null) continue;
    if (yy) { if (x.y?.[b] != null && !GPS.W[b]) P[b] = konseyP(w, P[b], x.y[b], x.p[b] ?? null); } else if (x.p[k] != null) P[k] = konseyP(w, P[k], x.p[k], null); } return P; }
function marketProbs0(od, f) {
  if (!IZS || !IZS.near.has(od)) return konAdj(od, mp0(od, f));
  const P = mp0(od, f);
  const c = IZS.cache.get(od); if (c && c.f === f) return { ...c.P };
  for (const k of Object.keys(P)) if (typeof P[k] === 'number' && izGroup(k)) P[k] = izAdj(od, k, P[k]);
  konAdj(od, P); IZS.cache.set(od, { f, P: { ...P } }); return P;
}
const csvRows = (t) => { const L = String(t || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean), H = L[0].split(','); return L.slice(1).map((l) => { const v = l.split(','), o = {}; H.forEach((h, i) => (o[h] = v[i])); return o; }); };
const HITC = new Map();   // saf fonksiyon: (secim, skor) sonucu onbellekte tutulur (oran izi binlerce komsu skoru tarar)
export function pickHit(mk, h, a, h1 = null, a1 = null) {
  const key = `${mk}|${h}|${a}|${h1}|${a1}`; let r = HITC.get(key); if (r === undefined) { r = pickHit0(mk, h, a, h1, a1); HITC.set(key, r); } return r;
}
function pickHit0(mk, h, a, h1, a1) {
  if (SPECIAL[mk]) return SPECIAL[mk].ht && h1 == null ? null : SPECIAL[mk].hit(h, a, h1, a1);
  if (/^C/.test(mk)) return cmbHit(mk, h, a);
  const r = legRule(mk); if (!r) return null; return r.ht && h1 == null ? null : r.hit(h, a, h1, a1);
}
// Skor uzayi (mac sonu 0-8; ilk yari mac sonunu asamaz): iki secimin ayni anda tutup tutamayacagini denetlemek icin.
const SCORES = []; for (let h = 0; h <= 8; h++) for (let a = 0; a <= 8; a++) for (let h1 = 0; h1 <= h; h1++) for (let a1 = 0; a1 <= a; a1++) SCORES.push([h, a, h1, a1]);
export const FAM = { msu25: ['C1U2.5', 'C2U2.5'], msu35: ['C1U3.5', 'C2U3.5'], mskg: ['C1KG', 'C0KG', 'C2KG'], ukg: ['CUKG2.5'],
  msa25: ['C1A2.5', 'C2A2.5'], msa35: ['C1A3.5', 'C2A3.5'], msx: ['C0A2.5', 'C0A3.5'], akg: ['CAKG2.5'], aky: ['CAKY2.5'] };
// MS X ve 2,5 Alt ile MS X ve 3,5 Alt ayni sonuctur (beraberlikte gol sayisi cift: yalnizca 0-0 ve 1-1); iddaa ikisini ayri fiyatlar,
// listede orani yuksek olan secilir.
const PICK_ODD = new Set(['msx']);
// Birlesik kuponlar: A = MS + Ust (2,5 / 3,5), B = MS + KG Var ve 2,5 Ust + KG Var
export const CMB_COUPONS = { cmbA: ['msu25', 'msu35'], cmbB: ['mskg', 'ukg'], cmbC: '*' };   // cmbC: karisik, butun birlesik secenekler
export const LIST_KEYS = [...Object.values(SPECIAL).map((S) => S.key), ...Object.keys(FAM)];
/** Birlesik kupon: 2-3 farkli mac, toplam oran lo-hi, MBS kurali; en yuksek tutma olasiligi. */
export function bestCmb(legs, lo = 3, hi = 8) {
  const C = legs.filter((l) => l.odd > 1 && l.p >= 0.3).sort((a, b) => b.p - a.p).slice(0, 60); let best = null;
  const consider = (ls) => { const odds = ls.reduce((s, l) => s * l.odd, 1); if (odds < lo || odds > hi || Math.max(...ls.map((l) => l.mbs ?? 3)) > ls.length) return;
    const p = ls.reduce((s, l) => s * l.p, 1); if (!best || p > best.p) best = { legs: ls, odds, p }; };
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { if (C[i].id === C[j].id) continue; consider([C[i], C[j]]);
    for (let k = j + 1; k < C.length; k++) { if (C[k].id === C[i].id || C[k].id === C[j].id) continue; consider([C[i], C[j], C[k]]); } }
  return best;
}

/** Kombine: 2-3 secim, farkli maclar, toplam oran [lo, hi], MBS kurali; tutma olasiligi en yuksek olan. */
/** Oran birlestirme: baremli pazarlar ({'2.5': [...], '3.5': [...]}) baremi baremine birlesir; bultende sadece 2,5 gelince 3,5 silinmez. */
export function mergeOd(a = {}, b = {}) { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && a[k] && !Array.isArray(v) && !Array.isArray(a[k]) && typeof v === 'object' ? { ...a[k], ...v } : v; return o; }
export function bestCombo(legs, lo = 1.35, hi = 1.45, minLegs = 2) {
  const C = legs.filter((l) => l.odd >= 1.08 && l.odd <= hi && l.p >= 0.62).sort((a, b) => b.p - a.p).slice(0, 90);
  let best = null;
  const consider = (ls) => {
    const odds = ls.reduce((s, l) => s * l.odd, 1); if (odds < lo || odds > hi) return;
    if (Math.max(...ls.map((l) => l.mbs)) > ls.length) return;
    const p = ls.reduce((s, l) => s * l.p, 1), ev = p * odds;
    if (!best || p > best.p + 1e-9 || (Math.abs(p - best.p) < 1e-9 && ev > best.ev)) best = { legs: ls, odds, p, ev };
  };
  if (minLegs <= 1) for (const l of C) consider([l]);
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
    if (C[i].id === C[j].id) continue; consider([C[i], C[j]]);
    for (let k = j + 1; k < C.length; k++) { if (C[k].id === C[i].id || C[k].id === C[j].id) continue; consider([C[i], C[j], C[k]]); }
  }
  return best;
}

export async function gunluk({ get, pool, readJson, writeJson, NOW, matches, cal, ev, leagues }) {
  GPS = null;
  const V = 2, now = NOW.getTime(), today = istDay(NOW.toISOString());
  const G = readJson('f/gunluk.json', null), store = G && G.v === V ? G : { v: V, days: {}, start: today };
  const hist = readJson('f/oran.json', { v: 2, ev: {} });
  // 1) bulten
  let iddaa = [];
  try {
    const [j, c] = await Promise.all([get(IDDAA), get(IDDAA_COMP)]);
    const comps = new Map((c?.data || []).map((x) => [x.i, x.n]));
    iddaa = (j?.data?.events || []).filter((e) => e.d * 1000 > now + 5 * 6e4).map((e) => parseIddaa(e, comps)).filter((e) => Object.keys(e.od).length);   // yalnizca baslamamis maclar (canli oranlar alinmaz)
  } catch (e) { console.warn('gunluk: iddaa', e.message); }
  const pairs = matchEvents(matches, iddaa);
  // 1b) ESPN'de olmayan ama sonuclarini football-data.co.uk'nin verdigi ligler (Polonya, Romanya, Isvicre). Fikstur ve oran
  // iddaa bulteninden, sonuc football-data'dan gelir: haftada bir guncellenir (sonuc birkac gun gecikebilir) ve ilk yari skoru
  // yoktur. Bu yuzden bu maclar yalnizca mac sonu pazarli listelere ve 4'lu kuponlara girer; banko ve guclu secimlere girmez.
  const FDX = { POL: { lg: 'fdx.pol', name: 'Polonya Ekstraklasa · sonuç gecikmeli', re: /^Polonya/ }, ROU: { lg: 'fdx.rou', name: 'Romanya Süper Lig · sonuç gecikmeli', re: /^Romanya/ },
    SWZ: { lg: 'fdx.sui', name: 'İsviçre Süper Lig · sonuç gecikmeli', re: /^İsviçre/ } };
  const fdRows = {}, fdStat = {};
  await Promise.all(Object.keys(FDX).map(async (c) => { try { const t = await get(`https://www.football-data.co.uk/new/${c}.csv`, { json: false, tries: 1 }); fdRows[c] = csvRows(t); } catch (e) { console.warn('football-data', c, e.message); } }));
  for (const [c, X] of Object.entries(FDX)) {
    const rows = fdRows[c]; if (!rows?.length) continue;
    const last = rows[rows.length - 1].Season, teams = [...new Set(rows.filter((r) => r.Season === last).flatMap((r) => [r.Home, r.Away]))];
    const best = (n) => teams.reduce((b, t) => { const sc = nameSim(t, n); return sc > b[1] ? [t, sc] : b; }, [null, 0]);
    const used = new Set([...pairs.values()].map((e) => e.io)); let n = 0;
    for (const e of iddaa) {
      if (used.has(e.io) || !X.re.test(e.lg || '') || /Kupa|Kadın|U\d|[2-9]\. Lig|Rezerv|Amatör/i.test(e.lg || '')) continue;
      const [th, sh] = best(e.h), [ta, sa] = best(e.a); if (sh < 0.5 || sa < 0.5 || th === ta) continue;
      const m = { id: `fdx|${e.io}`, lg: X.lg, t: e.d, h: e.h, a: e.a, st: 'pre', fdx: [c, th, ta] }; matches.push(m); pairs.set(m.id, e); n++;
      leagues[X.lg] ||= { name: X.name, ulke: 'Diğer' };
    }
    fdStat[c] = { satir: rows.length, sezon: last, takim: teams.length, mac: n }; if (n) console.log(`gunluk: ${X.name}: ${n} mac (football-data)`);
  }
  console.log(`gunluk: iddaa ${iddaa.length} mac, ESPN ile eslesen ${pairs.size}`);
  // kapsam teshisi: 48 saat icindeki iddaa maclarindan analiz edilemeyenler (lig bazinda) ve ayni saatteki en yakin ESPN maci
  try {
    const usedIo = new Set([...pairs.values()].map((e) => e.io)), soon = iddaa.filter((e) => Date.parse(e.d) < now + 48 * 36e5), byLg = {};
    for (const e of soon) { const L = (byLg[e.lg] ||= { n: 0, ok: 0, ex: [] }); L.n++; if (usedIo.has(e.io)) { L.ok++; continue; }
      if (L.ex.length < 3) { const t = Date.parse(e.d); let best = null, bs = 0; for (const m of matches) { if (Math.abs(Date.parse(m.t) - t) > 15 * 6e4) continue; const sc = nameSim(m.h, e.h) + nameSim(m.a, e.a); if (sc > bs) { bs = sc; best = m; } }
        L.ex.push([e.h, e.a, e.d.slice(5, 16), best ? `${best.h} - ${best.a} [${best.lg}] ${bs.toFixed(2)}` : null]); } }
    writeJson('f/kapsam.json', { v: 2, updated: NOW.toISOString(), fdx: { ...Object.fromEntries(Object.keys(FDX).map((c) => [c, fdStat[c] || 'indirilemedi'])) }, n: soon.length, ok: soon.filter((e) => usedIo.has(e.io)).length, lg: byLg });
  } catch (e) { console.warn('kapsam', e.message); }
  // 2) maclara oran ekle (telefonda gosterilir) ve mac oncesi son oranlari sakla
  const snap = (od) => [od.ms?.[0], od.ms?.[1], od.ms?.[2], od.ou?.['2.5']?.[1], od.ou?.['2.5']?.[0], od.kg?.[0], od.kg?.[1]].map((x) => x ?? null);
  let cons = new Map(); try { cons = await consensus(get, matches.filter((m) => m.st === 'pre' && pairs.has(m.id))); } catch (e) { console.warn('konsensus', e.message); }
  // IKINCI DUNYA ORANI KAYNAGI: football-data dosyasi haftada iki kez guncellenir (hafta ici maclar cogu zaman yok). ESPN tablosu
  // buyuk liglerde ve Avrupa kupalarinda bir ABD bahis sirketinin (DraftKings / ESPN BET) mac oncesi 1-X-2 ve alt/ust oranlarini verir;
  // football-data'da olmayan maclar icin bu oranlar marji temizlenerek "dunya piyasasi" olarak kullanilir (Pinnacle kadar keskin degil).
  { let n = 0; for (const m of matches) { if (m.st !== 'pre' || !pairs.has(m.id) || cons.has(m.id) || !m.wo) continue; const p = {};
      if (m.wo.ms) { const f = fair(m.wo.ms); p['1'] = f[0]; p.X = f[1]; p['2'] = f[2]; p['1X'] = f[0] + f[1]; p.X2 = f[1] + f[2]; p['12'] = f[0] + f[2]; }
      const ou = m.wo.ou?.['2.5']; if (ou) { const f = fair(ou); p['A2.5'] = f[0]; p['U2.5'] = f[1]; }
      if (Object.keys(p).length) { cons.set(m.id, { src: `${m.wo.src} (ESPN)`, p }); n++; } }
    console.log(`konsensus: ESPN ikinci kaynak ${n} mac (toplam dunya orani ${cons.size})`); }
  for (const m of matches) {
    const e = pairs.get(m.id); if (!e) continue;
    m.od = e.od; m.io = e.io; const c = cons.get(m.id); if (c) m.pc = { ...c, at: NOW.toISOString() };
    if (m.st !== 'pre') continue;
    const h0 = hist.ev[m.id], v = snap(e.od), s = h0?.s ? h0.s.slice() : h0?.od0 ? [[(h0.t0 || NOW.toISOString()).slice(0, 16), ...snap(h0.od0)]] : [];   // eski kayitlarda acilis od0'dan
    if (!s.length || JSON.stringify(s[s.length - 1].slice(1)) !== JSON.stringify(v)) s.push([NOW.toISOString().slice(0, 16), ...v]);
    while (s.length > 30) s.splice(1, 1);                                     // ilk (acilis) kalir, aradakiler seyrelir
    const q = m.pr ? Object.fromEntries(footLegs({ ...m, f: leagues[m.lg]?.f }, cal).map((l) => [l.mk, r3(l.q)])) : h0?.q || null;
    // od: bultenin ana pazarlari + daha once cekilen mac detayindaki pazarlar (skor, iki yarida KG, IY/MS ...); dt: detay zamani
    hist.ev[m.id] = { t: m.t, lg: m.lg, h: m.h, a: m.a, io: e.io, mbs: e.mbs, od: mergeOd(h0?.dt ? h0.od : {}, e.od), dt: h0?.dt || 0, od0: h0?.od0 || e.od, t0: h0?.t0 || NOW.toISOString(), s, q, pc: c ? { ...c, at: NOW.toISOString() } : h0?.pc || null, ...(m.fdx ? { fdx: m.fdx } : {}) };   // od0: ilk gorulen oranlar
  }
  for (const [id, h] of Object.entries(hist.ev)) if (Date.parse(h.t) < now - 120 * 864e5) delete hist.ev[id];
  writeJson('f/oran.json', hist);

  // 2b) football-data sonuclari (ESPN disi ligler): bitmis maclar icin tarih ve takim adiyla eslesir
  hist.fdres ||= {};
  for (const [id, h] of Object.entries(hist.ev)) {
    if (!h.fdx || hist.fdres[id] || Date.parse(h.t) > now - 2 * 36e5) continue;
    const [c, th, ta] = h.fdx, t = Date.parse(h.t), r = (fdRows[c] || []).find((x) => x.Home === th && x.Away === ta && Math.abs(Date.parse(x.Date.split('/').reverse().join('-') + 'T12:00:00Z') - t) < 1.6 * 864e5);
    if (r && r.HG !== '' && !isNaN(+r.HG)) hist.fdres[id] = [+r.HG, +r.AG];
  }
  for (const id of Object.keys(hist.fdres)) if (!hist.ev[id]) delete hist.fdres[id];
  // 3) oran olasiliklarinin kalibrasyonu (sonucu belli, mac oncesi orani saklanan maclar)
  const res = (id) => { const r = ev[id]; if (!r) { const f = hist.fdres?.[id]; return f ? [f[0], f[1], null, null] : null; } const aet = r[10]; return [aet ? r[11] : r[5], aet ? r[12] : r[6], r[7], r[8]]; };
  const samples = {};
  for (const [id, h] of Object.entries(hist.ev)) {
    const sc = res(id); if (!sc) continue;
    for (const l of marketLegs(h.od)) { if (l.ht && sc[2] == null) continue; (samples[l.fam] ||= []).push([l.pm, l.hit(...sc) ? 1 : 0]); }
    const P = marketProbs(h.od, leagues[h.lg]?.f);
    for (const [k, S] of Object.entries(SPECIAL)) if (P[k] != null && !(S.ht && sc[2] == null)) (samples[k] ||= []).push([P[k], S.hit(...sc) ? 1 : 0]);
    for (const k of CMB) if (P[k] != null) (samples[k] ||= []).push([P[k], cmbHit(k, sc[0], sc[1]) ? 1 : 0]);
  }
  // 3a) Ogrenme motoru (gunde bir kez): gecmis tahmin, secim ve sonuclardan ayar ogrenir (bkz. tools/ogren.mjs) -> f/ogren.json
  // 19) GOL PROFILI ROBOTU (tools/golprofil.mjs): takimlarin son 12 macta attigi/yedigi ve ligin gol karakteri.
  // (a) Tek basina: son 120 gunun ~10 bin macinda (o mactan onceki veriyle) profil ihtimalinin isabeti ve en gollu/en golsuz %20.
  // (b) iddaa'ya karsi: oranli maclarda konsey yontemi (eski %60 / yeni %40, t >= 2). Kabul edilen pazarda ihtimal duzeltilir.
  const GPI = gpIndex(ev);
  const gpLearn = (rows) => {
    const recs = []; for (const x of rows) { if (!x.hn || !x.an) continue; const pf = gpProfil(GPI, x.lg, x.hn, x.an, Date.parse(x.t)); if (!pf) continue; const P0 = marketProbs(x.od, x.f), sc = x.sc;
      for (const [k, G] of Object.entries(GPK)) { if (P0[k] == null || pf.p[k] == null || (G.ht && sc[2] == null)) continue; recs.push({ t: Date.parse(x.t), k, y: G.f(...sc) ? 1 : 0, a: P0[k], b: pf.p[k], c: null });
        // yari modeli (k~y): b = yari Poisson ihtimali, c = sayim profili
        if (YK.includes(k) && pf.y?.[k] != null) recs.push({ t: Date.parse(x.t), k: `${k}~y`, y: G.f(...sc) ? 1 : 0, a: P0[k], b: pf.y[k], c: pf.p[k] }); } }
    const karar = konseyOgren(recs, [...Object.keys(GPK), ...YK.map((k) => `${k}~y`)].filter((k) => recs.filter((r) => r.k === k).length >= 250));
    const t0 = now - 120 * 864e5, R = GPI.rows.filter((x) => x.t >= t0 && x.t < now && !/ncaa|friendly|\.w\./.test(x.lg)), A = {}, ll = (p, y) => -Math.log(Math.min(0.995, Math.max(0.005, y ? p : 1 - p)));
    for (const x of R) { const pf = gpProfil(GPI, x.lg, x.hn, x.an, x.t); if (!pf) continue;
      for (const [k, G] of Object.entries(GPK)) { if (pf.p[k] == null || pf.lig.r[k] == null || (G.ht && x.h1 == null)) continue; const y = G.f(x.h, x.a, x.h1, x.a1) ? 1 : 0; (A[k] ||= []).push([pf.p[k], pf.lig.r[k], y]);
        if (YK.includes(k) && pf.y?.[k] != null) (A[`${k}~y`] ||= []).push([pf.y[k], pf.lig.r[k], y]); } }
    const tek = Object.fromEntries(Object.entries(A).map(([k, L]) => { const s = [...L].sort((a, b) => b[0] - a[0]), q = Math.max(1, Math.floor(L.length / 5)), rt = (X) => r3(X.reduce((a, x) => a + x[2], 0) / X.length);
      return [k, { n: L.length, ust: rt(s.slice(0, q)), alt: rt(s.slice(-q)), ort: rt(L), kazanc: r3((L.reduce((a, x) => a + ll(x[1], x[2]) - ll(x[0], x[2]), 0) / L.length) * 1000) }]; }));
    const acc = Object.entries(karar).filter(([, o]) => o.kabul).map(([k]) => k), u = tek['U3.5'], g6 = tek.G6;
    const bulgu = `Gol profili robotu: son 120 günde ${R.length} maçta takımların son 12 maçı ve lig gol karakteri incelendi.${u ? ` Profili en gollü %20'lik maçlarda 3,5 Üst %${Math.round(u.ust * 100)}, en golsüz %20'de %${Math.round(u.alt * 100)} çıktı` : ''}${g6 ? `; 6+ gol %${Math.round(g6.ust * 100)} ve %${Math.round(g6.alt * 100)}` : ''}. iddaa oranlarına karşı sınavda ${acc.length ? `${acc.join(', ')} pazarlarında bilgi kattı; bu pazarlarda ihtimal profile göre düzeltiliyor.` : 'henüz bilgi katmadı (iddaa takım formunu zaten fiyatlıyor); profil yalnızca listelerde bilgi ve gollü/golsüz uyarısı olarak gösteriliyor.'}`;
    return { n: recs.length, karar, tek, bulgu };
  };
  let OG = readJson('f/ogren.json', null); const izJ = readJson('f/iz.json', null), izI = izIndex(izJ);
  if (!OG || OG.d !== today || OG.v !== 9 || (izI && OG.iz?.izv !== izJ.updated)) {   // v: motor surumu (yeni bolum eklenince ayni gun yeniden calisir)
    try {
      const rows = [], picks = [];
      for (const [id, h] of Object.entries(hist.ev)) { const sc = res(id); if (sc && h.od?.ms) rows.push({ id, t: h.t, lg: h.lg, f: leagues[h.lg]?.f ?? 0.443, od: h.od, od0: h.od0, q: h.q, pc: h.pc, sc, hn: h.h, an: h.a }); }
      for (const [d, T] of Object.entries(store.days)) for (const [k, v] of Object.entries(T)) if (v?.legs) for (const l of v.legs) if (l.res === 'W' || l.res === 'L') picks.push({ d, key: k, p: l.p, odd: l.odd, w: l.res === 'W' ? 1 : 0, lg: l.lg, ln: l.ln });
      const legsOf = (x) => { const o = [], sc = x.sc; for (const l of marketLegs(x.od)) { if (l.ht && sc[2] == null) continue; o.push({ fam: l.fam, mk: l.mk, p: l.pm, y: l.hit(...sc) ? 1 : 0, odd: l.odd }); }
        const P0 = marketProbs(x.od, x.f); for (const [k, S] of Object.entries(SPECIAL)) if (P0[k] != null && !(S.ht && sc[2] == null)) o.push({ fam: k, p: P0[k], y: S.hit(...sc) ? 1 : 0, odd: S.odd(x.od) });
        for (const k of CMB) if (P0[k] != null) o.push({ fam: k, p: P0[k], y: cmbHit(k, sc[0], sc[1]) ? 1 : 0, odd: cmbOdd(k, x.od) }); return o; };
      OG = learn({ rows, picks, legsOf, today, days: store.days, iz: izI ? { I: izI, hit: pickHit, v: izJ.updated } : null, izRows: izJ?.rows || null });
      try { OG.golprofil = gpLearn(rows); OG.bulgular.push(OG.golprofil.bulgu); } catch (e) { console.warn('gol profili', e.message); }
      writeJson('f/ogren.json', OG); console.log('ogren:', OG.bulgular.join(' | '));
    } catch (e) { console.warn('ogren', e.message); OG = OG || null; }
  }
  // KARAR DEFTERI (ECC "recursive decision ledger"): ogrenme motorunun her gunku ham kararlari f/ogren-defter.json'a eklenir.
  // Bir karar (lig/oran bandi/pazar ailesi kacinmasi, konsey ve hareket robotu kabulu) ancak IKI ogrenme gunu ust uste ayni
  // cikarsa degisir; tek gunluk dalgalanma kuponlari surekli bir yone bir yone itmez. Uygulanan (etkin) karar ogren.json'a yazilir.
  if (OG && OG.d === today && !OG.defterUygulandi) {
    const L = readJson('f/ogren-defter.json', []), prev = [...L].reverse().find((e) => e.d < today), raw = {
      kacinLig: OG.kacinLig || [], kacinBant: OG.kacinBant || [], clvKacin: OG.clv?.kacin || [],
      konsey: Object.entries(OG.konsey || {}).filter(([, o]) => o.kabul).map(([k]) => k), hareket: OG.hareketRobotu?.kabul ? ['hareket'] : [], sapma: Object.entries(OG.sapma || {}).filter(([, o]) => o.kabul).map(([k]) => k),
      golprofil: Object.entries(OG.golprofil?.karar || {}).filter(([, o]) => o.kabul).map(([k]) => k) };
    const eff = {}, deg = [];
    for (const k of Object.keys(raw)) { const now2 = new Set(raw[k]), pr = new Set(prev?.ham?.[k] || []), pe = new Set(prev?.etkin?.[k] ?? raw[k]), out2 = new Set(pe);
      for (const x of now2) if (pr.has(x) || !prev) out2.add(x);           // iki gun ust uste (ya da ilk kayit) -> eklenir
      for (const x of pe) if (!now2.has(x) && !pr.has(x)) out2.delete(x);  // iki gun ust uste yok -> cikar
      eff[k] = [...out2]; for (const x of now2) if (!out2.has(x)) deg.push(`${k}:${x} bekliyor`); for (const x of out2) if (!pe.has(x)) deg.push(`${k}:${x} eklendi`); for (const x of pe) if (!out2.has(x)) deg.push(`${k}:${x} çıkarıldı`); }
    OG.kacinLig = eff.kacinLig; OG.kacinBant = eff.kacinBant; if (OG.clv) OG.clv.kacin = eff.clvKacin;
    for (const [k, o] of Object.entries(OG.konsey || {})) o.kabul = eff.konsey.includes(k); if (OG.hareketRobotu) OG.hareketRobotu.kabul = eff.hareket.includes('hareket');
    for (const [k, o] of Object.entries(OG.sapma || {})) o.kabul = eff.sapma.includes(k);
    for (const [k, o] of Object.entries(OG.golprofil?.karar || {})) o.kabul = eff.golprofil.includes(k);
    const same = prev ? JSON.stringify(prev.etkin) === JSON.stringify(eff) : true;
    const entry = { d: today, v: OG.v, ham: raw, etkin: eff, degisim: deg, tutarlilik: { dunleAyni: same, not: same ? 'Kararlar dünle aynı.' : 'Kararlarda iki gündür süren değişiklik uygulandı.' } };
    const L2 = [...L.filter((e) => e.d !== today), entry].slice(-60); writeJson('f/ogren-defter.json', L2);
    OG.defter = L2.slice(-10).map((e) => ({ d: e.d, degisim: e.degisim, ayni: e.tutarlilik.dunleAyni }));
    OG.defterUygulandi = true; writeJson('f/ogren.json', OG);
    if (deg.length) console.log('gunluk: karar defteri', deg.join(', '));
  }
  setScoreParams(OG?.skor?.params);
  const KCAL = OG?.kal ? (OG.kal.K ?? Infinity) : 3000;
  // pazar x oran araligi (ogrenme 19): kanitlanmis guclu aralikta ihtimal r kadar artar, zayif araliktaki secim kuponlara girmez
  // hucre anahtari: ince aralik `grup|i<n>`, kaba aralik `grup|k<n>`; ikisi de varsa ince olan gecerli
  const OAH = new Map([...(OG?.oranAralik?.guclu || []), ...(OG?.oranAralik?.zayif || [])].map((c) => [`${c.g}|${c.kb ? 'k' : 'i'}${c.b}`, c.r]));
  const oaR = (mk, odd) => { if (!(odd > 1)) return null; const g = grupOf(mk); return OAH.get(`${g}|i${oaOf(odd)}`) ?? OAH.get(`${g}|k${okOf(odd)}`) ?? null; };
  // olasilik ayari: kanitlanmis hucrede secimin gercek tutma/beklenen orani (r) kadar; sinirlar %85 .. %125
  const oaP = (mk, odd, p) => { const r = oaR(mk, odd); return r && p != null ? Math.min(0.97, Math.max(0.03, p * Math.min(1.25, Math.max(0.85, r)))) : p; };
  const oaAdj = (l) => { const r = l && oaR(l.mk, l.odd); return r ? { ...l, p: r3(oaP(l.mk, l.odd, l.p)), oa: r } : l; };
  const okLearn = (lg, odd, mk) => !(OG?.kacinLig || []).includes(lg) && !(OG?.kacinBant || []).includes(bandOf(odd || 1)) && !(mk && (oaR(mk, odd) ?? 2) < 0.9)
    && !(mk && (OG?.clv?.kacin || []).includes(famOf(mk)));   // ogrenilen kacinma: kuponlara girmez (lig, oran bandi, kapanis orani surekli aleyhe giden pazar ailesi)
  const mcal = {}; for (const [k, s] of Object.entries(samples)) mcal[k] = { n: s.length, knots: s.length >= 400 ? isotonic(s, 50) : null };
  // Kalibrasyon buzulmesi: duzeltme ornek sayisiyla orantili agirlik alir (w = n / (n + 3000)). 400 ornekte w ~ %12, 3000'de %50.
  // Az ornekte isotonik egri basamakli ve gurultuludur (farkli maclar ayni olasiliga duser, sira bozulur); oranlar zaten iyi kalibre.
  // Pazar sapmasi (ogrenilen): iddaa'nin bir pazarda surekli fazla/eksik ihtimal verdigi (or. 1,5 Ust, 6+ gol) egitim ve sinavda
  // kanitlanmissa ihtimal o oranla duzeltilir; o pazar icin izotonik kalibrasyon yerine gecer (cift duzeltme olmasin).
  const SAP = Object.fromEntries(Object.entries(OG?.sapma || {}).filter(([, o]) => o.kabul).map(([k, o]) => [k, o.r]));
  const P = (fam, p) => { if (p == null) return p; if (SAP[fam]) return Math.min(0.97, Math.max(0.01, p * SAP[fam])); const c = mcal[fam]; if (!c?.knots || !Number.isFinite(KCAL)) return p; const w = c.n / (c.n + KCAL); return (1 - w) * p + w * calib(c.knots, p); };
  KONS = null;
  { const W = Object.fromEntries(Object.entries(OG?.konsey || {}).filter(([, o]) => o.kabul).map(([k, o]) => [k, o.w]));
    if (Object.keys(W).length) { KONS = { W, by: new WeakMap() }; for (const m of matches) if (m.od) KONS.by.set(m.od, { q: hist.ev[m.id]?.q, pc: hist.ev[m.id]?.pc }); console.log('gunluk: robot konseyi', Object.keys(W).join(', ')); } }
  // gol profili: her baslamamis mac icin (listelerde gosterilir); kabul edilen pazarlarda ihtimale islenir (konseyin baktigi pazarlar haric)
  GPS = null; const GPM = new Map();
  // (v0.52.3) kgOk en basta tanimlanir: cmbB'nin KG ayagi da kullanir (once asagida tanimliydi, KG ayagi gelince motor cokuyordu)
  const kgOk = (m, lig) => { const pf = GPM.get(m.id); if (!pf?.ev || !pf?.dep || pf.ev.n < 6 || pf.dep.n < 6) return false;
    if (lig === 'gevsek') return (pf.p.KGV ?? 0) >= 0.52 && (pf.gol ?? 0) >= 1 && pf.ev.att >= 0.6 && pf.dep.att >= 0.6;
    if (!(pf.ev.att >= 0.7 && pf.dep.att >= 0.7 && pf.ev.yed >= 0.6 && pf.dep.yed >= 0.6 && (pf.p.KGV ?? 0) >= 0.55)) return false;
    return !lig || !!golluLig(GPI, m.lg, now); };
  { const W = Object.fromEntries(Object.entries(OG?.golprofil?.karar || {}).filter(([k, o]) => o.kabul && !KONS?.W?.[k.split('~')[0]]).map(([k, o]) => [k, o.w]));
    if (Object.keys(W).length) { GPS = { W, by: new WeakMap() }; console.log('gunluk: gol profili duzeltmesi', Object.keys(W).join(', ')); }
    for (const m of matches) if (m.od && m.st === 'pre' && Date.parse(m.t) > now) { const pf = gpProfil(GPI, m.lg, m.h, m.a, now); if (pf) { GPM.set(m.id, pf); GPS?.by.set(m.od, pf); } } }
  const gpOf = (m, k) => { const pf = GPM.get(m.id); if (!pf) return {}; const T = (s) => (s ? [s.gf, s.ga, s.n, s.r[k] ?? null, s.att, s.yed] : null);
    return { gp: { e: T(pf.ev), d: T(pf.dep), l: [pf.lig.tot, pf.lig.r[k] ?? null, pf.lig.genel ? 1 : 0], p: pf.p[k] ?? null, g: pf.gol, ...(pf.y && YK.includes(k) ? { y: pf.y[k], yl: pf.y.l } : {}) } }; };
  IZS = null;
  if (izI && OG?.iz?.M && Object.values(OG.iz.M).some(Number.isFinite)) {
    IZS = { I: izI, M: OG.iz.M, near: new WeakMap(), cache: new WeakMap() };
    let n = 0; for (const m of matches) { if (m.st !== 'pre' || !m.od) continue; const nb = izNear(izI, izVec(hist.ev[m.id]?.od0, m.od)); if (nb) { IZS.near.set(m.od, nb); n++; } }
    console.log(`gunluk: oran izi ${n} macta kullaniliyor (${Object.entries(OG.iz.M).filter(([, v]) => Number.isFinite(v)).map(([g]) => g).join(', ')})`);
  }

  // 4) bugunun kombinesi ve listeleri (bir kez kurulur, sonra degismez)
  const htLeague = new Map(); { const c = {}; for (const r of Object.values(ev)) { const o = (c[r[1]] ||= [0, 0]); o[0]++; if (r[7] != null) o[1]++; } for (const [k, [n, h]] of Object.entries(c)) htLeague.set(k, n >= 10 && h / n >= 0.8); }
  const day = (store.days[today] ||= { d: today }), early = new Date(now + 3 * 36e5).getUTCHours() < 7;   // 07:00'den once kurulmaz (oranlar gun icinde oturur)
  // Olagandisi oran hareketi: mac sonucu oranlarindan biri ilk gorulduğunden bu yana %20+ degistiyse mac kupona/listeye alinmaz.
  // Arastirma: dusen oranin bilgisi kapanisa kadar fiyata zaten yansiyor (34.000+ secimde dususten sonra oynamak %10-13 kaybettirdi);
  // cok sert hareketler ayrica sike / sakatlik gibi bilinmeyen risk tasir. Telefon bu maclari "⚠️ olagandisi hareket" diye isaretler.
  const wild = (m) => { const a = hist.ev[m.id]?.od0?.ms, b = m.od?.ms; return !!(a && b && a.some((x, i) => x > 1 && b[i] > 1 && Math.abs(b[i] / x - 1) >= 0.2)); };
  const upcoming = matches.filter((m) => m.od && m.st === 'pre' && istDay(m.t) === today && Date.parse(m.t) > now + 20 * 6e4 && !leagues[m.lg]?.nat && !wild(m));
  // Mac basina tek tutarli "hikaye": kalibre olasiliklarin olasi taraflarina uyan ilk yari ve mac skoru (bkz. oran.js coherentScore).
  // Kuponlardaki her secim bu skorla tutmak zorundadir; boylece kuponlar ne birbiriyle ne de gosterilen skor tahminiyle celisir.
  const sidesFor = (m) => {
    const pr = marketProbs(m.od, leagues[m.lg]?.f), q = (fam, k) => (pr[k] != null ? P(fam, pr[k]) : null), p1 = q('MS', '1'), p2 = q('MS', '2'); if (p1 == null || p2 == null) return null;
    const px = Math.max(0, 1 - p1 - p2), u25 = q('OU', 'U2.5'), u35 = q('U3.5', 'U3.5'), kgv = q('KGV', 'KGV'), i05 = q('IU05', 'IU05'), i15 = q('IU15', 'IU15');
    return { r: [p1, px, p2], ou: { ...(u25 != null ? { 2.5: u25 } : {}), ...(u35 != null ? { 3.5: u35 } : {}) }, ...(kgv != null ? { kg: kgv } : {}),
      ht: { ...(i05 != null ? { u05: i05 } : {}), ...(i15 != null ? { u15: i15 } : {}) } };
  };
  const skFor = (m, od = m.od) => { try { return od ? scoreDist(od, leagues[m.lg]?.f ?? 0.443, 4, sidesFor({ ...m, od })) : null; } catch { return null; } };
  const story = new Map();
  for (const m of upcoming) { const fz = day.story?.[m.id]; if (fz) { story.set(m.id, fz); continue; }   // gunun secimlerinde kullanilan hikaye dondurulur
    const sk = skFor(m); if (!sk) continue; const [h, a] = sk.ft[0][0].split('-').map(Number), [h1, a1] = sk.ht[0][0].split('-').map(Number); story.set(m.id, [h, a, h1, a1]); }
  const okStory = (id, mk) => { const x = story.get(id); return !x || pickHit(mk, ...x) !== false; };
  const fresh = {};   // bu calismada yeni kurulan listeler (aday havuzlariyla); en sonda celiskisiz hale getirilir
  // mac detayi (butun pazarlar: skor, IY skor, iki yarida KG, IY/MS, ilk yari alt/ust ...): onumuzdeki 30 saatteki iddaa maclari.
  // Ilk kez gorulen hemen, baslamasina 4 saatten az kalan ~50 dakikada bir, digerleri 6 saatte bir yenilenir.
  if (pool) {
    const due = matches.filter((m) => m.io && m.st === 'pre' && hist.ev[m.id]).filter((m) => { const tt = Date.parse(m.t) - now, h = hist.ev[m.id], age = now - (h.dt || 0); return tt > 5 * 6e4 && tt < 30 * 36e5 && (!h.dt || (tt < 4 * 36e5 ? age > 50 * 6e4 : age > 6 * 36e5)); })
      .sort((x, y) => (hist.ev[x.id].dt || 0) - (hist.ev[y.id].dt || 0) || Date.parse(x.t) - Date.parse(y.t)).slice(0, 220);
    const det = await pool(due, 4, async (m) => { try { const j = await get(IDDAA_EVENT(m.io)); return j?.data ? [m, parseIddaa(j.data)] : null; } catch { return null; } });
    let n = 0; for (const x of det) { if (!x) continue; const [m, d] = x, h = hist.ev[m.id]; const { skor, iyskor, ...rest } = d.od; h.od = mergeOd(h.od, rest); delete h.od.skor; delete h.od.iyskor; if (skor) h.od.skor = skor; if (iyskor) h.od.iyskor = iyskor; h.dt = now; n++; }   // skor pazarlari birlesmez: kapanan skor secenegi kalmasin
    for (const m of matches) if (m.io && hist.ev[m.id]?.dt) { const H = hist.ev[m.id].od; m.od = mergeOd(H, m.od); if (H.skor) m.od.skor = H.skor; if (H.iyskor) m.od.iyskor = H.iyskor; }
    writeJson('f/oran.json', hist); console.log(`gunluk: ${n}/${due.length} mac detayi alindi`);
  }
  // Gunluk banko: birbirinden FARKLI maclardan uc ayri 2'li (combo, combo2, combo3); her biri o an kalan en saglam kombinasyon.
  const BK = ['combo', 'combo2', 'combo3'];
  if (BK.some((k) => !day[k]) && upcoming.length && !early) {
    const legs = [];
    for (const m of upcoming) {
      if (m.fdx) continue;                                             // sonucu gecikmeli lig bankoya girmez
      const model = m.pr ? Object.fromEntries(footLegs({ ...m, f: leagues[m.lg]?.f }, cal).map((l) => [l.mk, l.q])) : {};
      const L0 = hist.ev[m.id]?.od0 ? marketLegs(hist.ev[m.id].od0) : [];
      for (const l of marketLegs(m.od)) {
        const l0 = L0.find((x) => x.mk === l.mk);
        const pc = m.pc?.p?.[l.mk] ?? null, pm = pc != null ? (P(l.fam, izAdj(m.od, l.mk, l.pm)) + pc) / 2 : P(l.fam, izAdj(m.od, l.mk, l.pm)), q = model[MODEL_KEY[l.mk]] ?? null;   // Pinnacle/ortalama varsa iddaa ile ortalanir
        if (l.ht && !htLeague.get(m.lg)) continue;
        if (!okStory(m.id, l.mk) || !okLearn(m.lg, l.odd, l.mk)) continue;  // skor tahminiyle celisen ya da ogrenilen kacinmaya takilan secim bankoya girmez
        // Istatistik modeli ihtimali hesaba KATILMAZ: 625 macta model iddaa'dan farkli sonuc dediginde 114 macin 40'inda hakli cikti,
        // iddaa 53'unde; model iddaa'dan iyimser oldugunda secim beklenenden AZ tuttu. Model yalnizca bilgi olarak saklanir (q).
        const p = oaP(l.mk, l.odd, pm);
        legs.push({ id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, mk: l.mk, label: l.label, odd: l.odd, mbs: m.od && (iddaa.find((e) => e.io === m.io)?.mb?.[l.mbKey] ?? 3), pm: r3(pm), q: r3(q), p: r3(p), pc: r3(pc), ev: r3(p * l.odd - 1), mv: l0 ? r3(l.odd / l0.odd - 1) : null });
      }
    }
    const used = new Set(BK.flatMap((k) => (day[k]?.legs || []).map((l) => l.id)));
    for (const k of BK) { if (day[k]) continue; const b = bestCombo(legs.filter((l) => !used.has(l.id))); if (!b) break;
      day[k] = { built: NOW.toISOString(), odds: r3(b.odds), p: r3(b.p), legs: b.legs.map((l) => ({ ...l, res: null })) }; for (const l of b.legs) used.add(l.id); console.log(`gunluk ${k}:`, JSON.stringify(day[k])); }
  }
  const move = (m) => { const a = hist.ev[m.id]?.od0?.ou?.['2.5']?.[1], b = m.od?.ou?.['2.5']?.[1]; return a && b ? r3(b / a - 1) : null; };   // 2,5 ust oraninin ilk gorulenden degisimi
  if (day.uyum !== 1) {   // bir kerelik: celiski kurali gelmeden kurulmus, hic secimi baslamamis liste ve kuponlar yeniden kurulur
    for (const key of [...Object.keys(FAM), ...Object.keys(CMB_COUPONS), ...Object.values(SPECIAL).map((S) => S.key), 'h4kg', 'h4yuksek', 'h4orta']) if (day[key] && !day[key].legs.some((l) => Date.parse(l.t) <= now + 5 * 6e4)) delete day[key];
    day.uyum = 1;
  }
  if (day.crv !== 2) {   // bir kerelik: gurultulu kalibrasyonla kurulmus, hic secimi baslamamis birlesik liste ve kuponlar yeniden kurulur
    for (const key of [...Object.keys(FAM), ...Object.keys(CMB_COUPONS), ...Object.values(SPECIAL).map((S) => S.key)]) if (day[key] && !day[key].legs.some((l) => Date.parse(l.t) <= now + 5 * 6e4)) delete day[key];
    day.crv = 2;
  }
  // Listeler yalnizca iddaa'da o pazari ACIK olan maclardan kurulur (oran yoksa secim verilmez). Gun icinde, baslamamis bir secimin
  // pazari kapanir ya da mac bultenden kalkarsa, o secim siradaki oynanabilir macla degistirilir (baslamis secimler kalir).
  const inBulletin = new Set(iddaa.map((e) => e.io)), startedL = (l) => Date.parse(l.t) <= now + 5 * 6e4;
  // gun icinde degistirilen secim de ayni mactaki diger liste/kupon secimleriyle AYNI ANDA tutabilmeli (IY/MS listeleri kendi aralarinda serbest)
  const compatC = new Map(), compatMk = (x, y) => { if (x === y || (/^HF/.test(x) && /^HF/.test(y))) return true; const k = x < y ? `${x}|${y}` : `${y}|${x}`; if (!compatC.has(k)) compatC.set(k, SCORES.some((sc) => pickHit(x, ...sc) !== false && pickHit(y, ...sc) !== false)); return compatC.get(k); };
  const fits = (id, mk, self) => Object.entries(day).every(([k, v]) => k === self || !v?.legs || v.legs.every((l) => l.id !== id || compatMk(l.mk, mk))) && okStory(id, mk);
  // DEGERLI SECIM: iddaa'nin bu pazarda surekli yanildigi ogrenme motorunca kanitlanmissa (pazar sapmasi kabul) ve duzeltilmis
  // ihtimal x oran >= 1,03 ise secim "deger +%x" etiketi alir. Yuksek oranli ama gercek ihtimali oranin soylediginden yuksek secimler.
  // 6+ gol, iki yarida KG ve 3,5 Ust listelerine iki takimin gol profili lig ortalamasinin %15 altinda olan (golsuz) maclar girmez
  const GOLLU_LIST = new Set(['g6', 'kk2', 'u35']);
  const LISTN = { g6: [3, 4, 0.14], kk2: [3, 4, 0.09], iykg: [4, 5, 0.27], kkeh: [3, 4, 0], kkhe: [3, 4, 0], kkhh: [3, 4, 0] };   // [en az, en cok, en dusuk ihtimal]
  const dgOf = (l) => (l && SAP[l.mk] && l.odd > 1 && l.p * l.odd >= 1.03 ? { ...l, dg: r3(l.p * l.odd - 1) } : l);
  for (const [k, S] of Object.entries(SPECIAL)) {
    const key = S.key; if (!upcoming.length || early) continue;
    const L = upcoming.filter((m) => !(S.ht && !htLeague.get(m.lg)) && S.odd(m.od) > 1).map((m) => { const pr = marketProbs(m.od, leagues[m.lg]?.f); if (pr[k] == null) return null;
      return { id: m.id, io: m.io, mk: k, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, p: r3(P(k, pr[k])), pm: r3(pr[k + 'm'] ?? null), pd: r3(pr[k + 'd'] ?? null), odd: S.odd(m.od) ?? null, mv: move(m), ...(S.mb ? { mbs: iddaa.find((e) => e.io === m.io)?.mb?.[S.mb] ?? null } : {}), ...gpOf(m, k), res: null }; })
      .filter(Boolean).filter((l) => !GOLLU_LIST.has(key) || !(l.gp?.g != null && l.gp.g < 0.85)).map(oaAdj).map(dgOf).sort((x, y) => y.p - x.p);
    // 6+ gol ve iki yarida KG: yari modeli lig ortalamasinin %90'inin altinda kalan maclar (iki takimin yarilardaki gol ritmi dusuk) listeden
    // cikarilir; liste 7'nin altina dusecekse cikarilmaz (yari modeli tek basina ayirt ediyor ama iddaa'ya karsi henuz kanitlanmadi).
    if (key === 'g6' || key === 'kk2') { const Y = L.filter((l) => !(l.gp?.y != null && l.gp.l?.[1] != null && l.gp.y < 0.9 * l.gp.l[1])); if (Y.length >= 7) L.splice(0, L.length, ...Y); }
    // DUSUK IHTIMALLI PAZARLAR (6+ gol, iki yarida KG, IY KG ...): gecmis karnede ihtimal siralamasinin ilk 3'u beklentinin ustunde tutarken
    // 4-10. siradakiler beklentinin altinda kaldi (6+ gol: ilk 3 = 16/65 %25, 7-10. = 4/77 %5). Bu yuzden liste kisa ve secici:
    // yalniz ihtimali esigin ustundeki en iyi birkac mac; yeterli mac yoksa o gun liste kurulmaz (zorla 10 mac doldurulmaz).
    const [mn, mx, pmin] = LISTN[key] || [7, 10, 0], Lq = L.filter((l) => l.p >= pmin);
    if (!day[key]) { if (Lq.length >= mn) { day[key] = { built: NOW.toISOString(), legs: Lq.slice(0, mx) }; fresh[key] = Lq; if (day.eksik) delete day.eksik[key]; } else (day.eksik ||= {})[key] = [Lq.length, NOW.toISOString()]; continue; }
    const legs = day[key].legs, keep = legs.filter((l) => startedL(l) || (l.odd > 1 && inBulletin.has(l.io) && S.odd(matches.find((m) => m.id === l.id)?.od || {}) > 1));
    if (keep.length === legs.length) continue;
    const have = new Set(keep.map((l) => l.id)), add = Lq.filter((c) => !have.has(c.id) && fits(c.id, c.mk, key)).slice(0, legs.length - keep.length);
    day[key].legs = [...keep, ...add].sort((x, y) => y.p - x.p); day[key].fixed = NOW.toISOString();
    console.log(`gunluk: ${key} listesinde ${legs.length - keep.length} oynanamaz secim degistirildi`);
  }

  // gol profili her calismada baslamamis liste secimlerine (ve 4'lu KG'ye) yeniden yazilir: sabah kurulan listeler de profil gosterir
  { const byId = new Map(upcoming.map((m) => [m.id, m]));
    for (const [k, S] of Object.entries(SPECIAL)) for (const l of day[S.key]?.legs || []) { const m = byId.get(l.id); if (m && !startedL(l)) { const g = gpOf(m, k).gp; if (g) l.gp = g; } } }
  // 4a) birlesik pazarlar: listeler (her ailede 7+ mac) ve iki kupon; yalnizca iddaa'da o pazari ACIK maclar
  const cmbLeg = (m, k) => { const odd = cmbOdd(k, m.od); if (!(odd > 1)) return null; const pr = marketProbs(m.od, leagues[m.lg]?.f); if (pr[k] == null) return null;
    return { id: m.id, io: m.io, mk: k, label: cmbLabel(k), t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, p: r3(P(k, pr[k])), pm: r3(pr[k + 'm'] ?? null), pd: r3(pr[k + 'd'] ?? null), odd, mbs: iddaa.find((e) => e.io === m.io)?.mb?.[cmbMbKey(k)] ?? m.mbs ?? 3, res: null }; };
  // (dgOf yukarida) ogrenme motorunun kanitladigi pazar sapmasiyla ihtimal * oran >= 1,03 olan secim "degerli" isaretlenir
  if (upcoming.length && !early) {
    for (const [key, sides] of Object.entries(FAM)) {
      const L = upcoming.map((m) => sides.map((k) => dgOf(oaAdj(cmbLeg(m, k)))).filter(Boolean).sort((x, y) => (PICK_ODD.has(key) ? y.odd - x.odd : y.p - x.p))[0]).filter(Boolean).sort((x, y) => y.p - x.p);
      if (!day[key]) { if (L.length >= 7) { day[key] = { built: NOW.toISOString(), legs: L.slice(0, 10) }; fresh[key] = L; if (day.eksik) delete day.eksik[key]; } else (day.eksik ||= {})[key] = [L.length, NOW.toISOString()]; continue; }
      const legs = day[key].legs, keep = legs.filter((l) => startedL(l) || (inBulletin.has(l.io) && cmbOdd(l.mk, matches.find((m) => m.id === l.id)?.od || {}) > 1));
      if (keep.length === legs.length) continue;
      const have = new Set(keep.map((l) => l.id)), add = L.filter((c) => !have.has(c.id) && fits(c.id, c.mk, key)).slice(0, legs.length - keep.length);
      day[key].legs = [...keep, ...add].sort((x, y) => y.p - x.p); day[key].fixed = NOW.toISOString();
    }
    const usedC = new Set([...BK, ...Object.keys(CMB_COUPONS)].flatMap((k) => (day[k]?.legs || []).map((l) => l.id)));   // her mac yalnizca bir kuponda
    for (const [ck, fams] of Object.entries(CMB_COUPONS)) {
      if (day[ck]) continue;
      const keys = fams === '*' ? CMB : fams.flatMap((f) => FAM[f]);
      const pool = upcoming.filter((m) => !m.fdx && !usedC.has(m.id)).flatMap((m) => keys.map((k) => cmbLeg(m, k))).filter((l) => l && okStory(l.id, l.mk) && okLearn(l.lg, l.odd, l.mk) && (ck !== 'cmbB' || !/KG/.test(l.mk) || kgOk(upcoming.find((m) => m.id === l.id), 'gevsek'))), b = bestCmb(pool, 3, 8);   // v0.52: cmbB son 9 gunde 0/9 -> KG ayagi iki takimin gol profiliyle de desteklenir
      if (b) { day[ck] = { built: NOW.toISOString(), odds: r3(b.odds), p: r3(b.p), legs: b.legs.map((l) => ({ ...l, res: null })) }; for (const l of b.legs) usedC.add(l.id); console.log(`gunluk: ${ck}`, JSON.stringify(day[ck].legs.map((l) => [l.h, l.label, l.odd, l.p]))); }
    }
  }
  // 4c) Gunun guclu secimleri: her mactan TEK secim (en olasi), iddaa orani >= 1,20 ve olasilik >= %70; en fazla 10.
  // Nadir pazarlarin (6+ gol, iki yarida KG ...) aksine burada secimlerin cogu tutar; kayip kaynagi yalnizca iddaa marjidir.
  if (!day.guclu && upcoming.length && !early) {
    const L = upcoming.filter((m) => !m.fdx).map((m) => {
      const pr = marketProbs(m.od, leagues[m.lg]?.f), ht = htLeague.get(m.lg), io = iddaa.find((e) => e.io === m.io);
      const c = marketLegs(m.od).filter((l) => l.odd >= 1.2 && !(l.ht && !ht)).map((l) => ({ mk: l.mk, label: l.label, odd: l.odd, p: r3(oaP(l.mk, l.odd, P(l.fam, izAdj(m.od, l.mk, l.pm)))), pm: r3(l.pm), mbs: io?.mb?.[l.mbKey] ?? m.mbs ?? 3, ht: l.ht }))
        .concat(CMB.map((k) => { const odd = cmbOdd(k, m.od); return odd >= 1.2 && pr[k] != null ? { mk: k, label: cmbLabel(k), odd, p: r3(oaP(k, odd, P(k, pr[k]))), pm: r3(pr[k + 'm'] ?? pr[k]), mbs: io?.mb?.[cmbMbKey(k)] ?? 3 } : null; }).filter(Boolean));
      const b = c.filter((x) => okStory(m.id, x.mk) && okLearn(m.lg, x.odd, x.mk)).sort((x, y) => y.p - x.p)[0]; return b && b.p >= 0.7 ? { id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, ...b, res: null } : null;
    }).filter(Boolean).sort((x, y) => y.p - x.p).slice(0, 10);
    if (L.length >= 3) day.guclu = { built: NOW.toISOString(), legs: L };
  }
  // 4d) 4'lu yuksek oranli kuponlar (sosyal medyada paylasilan "MS & KG" kuponlari tarzinda), uc seviye.
  // Kurallar: (1) her mactan o oran araliginda tutma ihtimali en yuksek secim; esitlikte iddaa fiyati adil degere en yakin olan;
  // (2) bir mac yalnizca BIR kuponda yer alir (banko ve 3 oranli kuponlar dahil); ayni ligden mac sinirsiz;
  // (3) her secim macin skor hikayesine uyar, bu yuzden ayni mac iki kupondaysa secimler birbiriyle celismez.
  // En dar havuzlu seviye (MS & KG) once kurulur. Havuz: sonucu takip edilebilen, iddaa'da o pazari acik, baslamamis bugunku maclar.
  // 4'lu yuksek: eskiden 2,00-3,40 (kupon ~18 oran, kazanma %4: 25 gunde bir). Simdi 1,70-2,30 (kupon ~10 oran, kazanma ~%7.5).
  // 4'lu MS & KG: eskiden 2,80-7 (kupon ~70 oran, %0,9). Simdi 2,20-3,60 (kupon ~30 oran, ~%2,4). Uzun vadeli geri donus iddaa'nin
  // kesintisi yuzunden her ayarda ~100 TL'de 40 TL'dir; degisen yalnizca ne siklikla tuttugu.
  // 4'lu KG (v3, gol profili): yalnizca KG Var ailesi (KG Var, 2,5 Ust ve KG Var, MS 1/2 ve KG Var), secim basi oran 1,45-2,60.
  // Mac sarti: (1) gollu lig (son 150 gunde KG >= %55, mac basi >= 2,8 gol, 40+ mac) ve (2) iki takim da son 12 macinin en az
  // %70'inde gol atmis ve %60'inda gol yemis, profil KG ihtimali >= %55. 4 mac cikmazsa lig sarti kaldirilir (takim sarti kalir).
  // Eskiden MS & KG 2,20-3,60 (kupon ~30 oran, ~%2) idi: neredeyse piyango. Simdi kupon ~6-15 oran, hedef ~%10-15.
  // lig: true gollu lig + takim sarti; false yalnizca takim sarti; 'gevsek' (3. basamak, 4 mac cikmazsa): profil KG >= %52 ve
  // iki takimin gol ortalamasi lig ortalamasinin ustunde (gol puani >= 1)
  // 4'lu yuksek (v4, 11 Aralik): 4'lu KG'nin bir ust basamagi. Ayni gol profili ve gollu lig sartlari; secim basi 1,60-2,40
  // (cogunlukla "2,5 Ust ve KG Var" / "MS ve KG Var"), kupon ~8-20 oran, hedef ~%6-9. 4'lu KG'den sonra kurulur, onun maclarini almaz.
  // Eskiden butun birlesik bahislerden 1,70-2,30 idi (9 gunde 0 tutan, kupon basi ~%4,5).
  const H4 = [['h4kg', { lo: 1.45, hi: 2.6, keys: ['CUKG2.5', 'C1KG', 'C2KG'], kg: true }], ['h4yuksek', { lo: 1.6, hi: 2.4, keys: ['CUKG2.5', 'C1KG', 'C2KG'], kg: true }], ['h4orta', { lo: 1.5, hi: 2.2, keys: 'all' }]], H4K = H4.map((x) => x[0]);
  if ((day.h4v || 0) < 3) { if (day.h4kg && !day.h4kg.legs.some(startedL)) delete day.h4kg; day.h4v = 3; }
  if (day.h4v === 3) { if (day.h4yuksek && !day.h4yuksek.legs.some(startedL)) delete day.h4yuksek; day.h4v = 4; }
  // 12 Aralik: 4'lu kuponlar yerini TEYITLI 3'LU'ye birakti (asagida, Teyitli 2'li'nin yaninda). Bugun kurulmus ama hic maci
  // baslamamis 4'luler bir kerelik silinir; eski gunlerin 4'luleri ve karneleri arsivde kalir.
  const H4_OFF = today >= '2026-12-12';
  if (H4_OFF && day.h4v === 4) { for (const k of ['h4orta', 'h4yuksek', 'h4kg']) if (day[k] && !day[k].legs.some(startedL)) delete day[k]; if (day.eksik) for (const k of ['h4orta', 'h4yuksek', 'h4kg']) delete day.eksik[k]; day.h4v = 5; }   // bir kerelik: 4'lu yuksek KG kuralina gore yeniden kurulur   // bir kerelik: 4'lu KG yeni kurala gore yeniden kurulur   // bir kerelik: eski kurala gore kurulmus, baslamamis kuponlar yeniden kurulur
  // her mac butun kuponlar (banko, 3 oranli, 4'luler) arasinda yalnizca BIR kez kullanilir: kuponlar ayni maclarla dolmaz
  const usedH4 = new Map(); for (const ck of [...H4K, ...BK, ...Object.keys(CMB_COUPONS)]) for (const l of day[ck]?.legs || []) usedH4.set(l.id, (usedH4.get(l.id) || 0) + 1);
  for (const [ck, R] of H4) {
    if (day[ck] || !upcoming.length || early) continue;
    const build = (lig) => upcoming.filter((m) => !usedH4.get(m.id) && (!R.kg || kgOk(m, lig))).map((m) => {
      const pr = marketProbs(m.od, leagues[m.lg]?.f), ht = htLeague.get(m.lg), io = iddaa.find((e) => e.io === m.io);
      const cm = (R.keys === 'all' || R.keys === 'cmb' ? CMB : R.keys).map((k) => { const odd = cmbOdd(k, m.od); return odd >= R.lo && odd <= R.hi && pr[k] != null ? { mk: k, label: cmbLabel(k), odd, p: r3(P(k, pr[k])), mbs: io?.mb?.[cmbMbKey(k)] ?? 3 } : null; }).filter(Boolean);
      if (R.kg) { const odd = m.od.kg?.[0]; if (odd >= R.lo && odd <= R.hi && pr.KGV != null) cm.push({ mk: 'KGV', label: 'KG Var', odd, p: r3(oaP('KGV', odd, P('KGV', pr.KGV))), mbs: io?.mb?.kg ?? 3 }); }
      const ml = R.keys === 'all' ? marketLegs(m.od).filter((l) => l.odd >= R.lo && l.odd <= R.hi && !(l.ht && !ht)).map((l) => ({ mk: l.mk, label: l.label, odd: l.odd, p: r3(oaP(l.mk, l.odd, P(l.fam, izAdj(m.od, l.mk, l.pm)))), mbs: io?.mb?.[l.mbKey] ?? 3, ht: l.ht })) : [];
      const b = [...cm, ...ml].filter((x) => okStory(m.id, x.mk) && okLearn(m.lg, x.odd, x.mk)).sort((x, y) => y.p - x.p || y.p * y.odd - x.p * x.odd)[0];
      return b ? { id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, ...b, ...(R.kg ? gpOf(m, 'KGV') : {}), res: null } : null;
    }).filter(Boolean).sort((x, y) => y.p - x.p || y.p * y.odd - x.p * x.odd);
    if (H4_OFF) continue;
    let cands = build(true), kural = R.kg ? 'gollu-lig' : null; if (R.kg && cands.length < 4) { cands = build(false); kural = 'profil'; }
    if (R.kg && cands.length < 4) { cands = build('gevsek'); kural = 'gevsek'; }
    // ayni ligden en fazla 2 mac: ayni ligin ayni gunku maclari birlikte sasabilir (11 Aralik: 4'lu KG'nin 4 maci da Hollanda 2. ligi, 4'u de yatti)
    const per = [], perLg = new Map(); for (const l of cands) { if ((perLg.get(l.lg) || 0) >= 2) continue; per.push(l); perLg.set(l.lg, (perLg.get(l.lg) || 0) + 1); if (per.length === 4) break; }
    if (per.length === 4) {
      day[ck] = { built: NOW.toISOString(), odds: r3(per.reduce((a, l) => a * l.odd, 1)), p: r3(per.reduce((a, l) => a * l.p, 1)), pool: cands.length, legs: per, ...(kural ? { kural } : {}) };
      for (const l of per) usedH4.set(l.id, (usedH4.get(l.id) || 0) + 1); if (day.eksik) delete day.eksik[ck];
      console.log(`gunluk: ${ck} (${cands.length} mac tarandi)`, JSON.stringify(per.map((l) => [l.h, l.label, l.odd, l.p])));
    } else (day.eksik ||= {})[ck] = [cands.length, NOW.toISOString()];
  }
  // 4e) Listeler arasi uyum: ayni macta AYNI ANDA tutamayacak iki secim (or. "MS 1 ve 2,5 Ust" ile "MS 1 ve 2,5 Alt", iki ayri IY/MS)
  // yer almaz. Kuponlar ve onceden kurulmus listeler sabittir; bu calismada kurulan listeler sirayla (her listeye birer) doldurulur,
  // adaylar once skor tahminiyle uyumlu olanlar sonra olasilik sirasiyla. 7'den az secim kalirsa liste o gun kurulmaz.
  if (Object.keys(fresh).length) {
    const cache = new Map(), compat = (x, y) => { if (/^HF/.test(x) && /^HF/.test(y)) return true;   // IY/MS listeleri ayni macin farkli sonuc ihtimalleridir; kendi aralarinda ortusebilir
      const k = x < y ? `${x}|${y}` : `${y}|${x}`; if (!cache.has(k)) cache.set(k, SCORES.some((sc) => pickHit(x, ...sc) !== false && pickHit(y, ...sc) !== false)); return cache.get(k); };
    const acc = new Map(), add = (id, mk) => (acc.get(id) || acc.set(id, []).get(id)).push(mk), ok = (id, mk) => (acc.get(id) || []).every((x) => x === mk || compat(x, mk));
    for (const [k, v] of Object.entries(day)) if (v?.legs && !fresh[k]) for (const l of v.legs) add(l.id, l.mk);
    const Q = Object.fromEntries(Object.entries(fresh).map(([k, L]) => [k, [...L].sort((x, y) => okStory(y.id, y.mk) - okStory(x.id, x.mk) || y.p - x.p)]));
    // Cesitlilik: ayni bolumdeki listelerde (Gol listeleri; MS + Gol listeleri) bir mac once yalnizca BIR listeye girer; liste 10'a
    // dolmazsa ikinci turda en fazla iki, sonra serbest. IY/MS listeleri ayni maclarin farkli sonuclari oldugu icin sinirsizdir.
    const GRP = (k) => (/^hf/.test(k) ? null : Object.keys(FAM).includes(k) ? 'msgol' : 'gol'), gcnt = new Map(), gk = (g, id) => `${g}|${id}`;
    for (const [k, v] of Object.entries(day)) if (v?.legs && !fresh[k] && GRP(k) && LIST_KEYS.includes(k)) for (const l of v.legs) gcnt.set(gk(GRP(k), l.id), (gcnt.get(gk(GRP(k), l.id)) || 0) + 1);
    const got = Object.fromEntries(Object.keys(Q).map((k) => [k, []]));
    for (const cap of [1, 2, Infinity]) {
      const pos = Object.fromEntries(Object.keys(Q).map((k) => [k, 0]));
      for (let more = true; more;) { more = false; for (const k of Object.keys(Q)) { if (got[k].length >= (LISTN[k]?.[1] ?? 10)) continue; const g = GRP(k);
        while (pos[k] < Q[k].length) { const c = Q[k][pos[k]++]; if (got[k].some((x) => x.id === c.id) || !ok(c.id, c.mk) || (g && (gcnt.get(gk(g, c.id)) || 0) >= cap)) continue;
          got[k].push(c); add(c.id, c.mk); if (g) gcnt.set(gk(g, c.id), (gcnt.get(gk(g, c.id)) || 0) + 1); more = true; break; } } }
    }
    for (const k of Object.keys(Q)) { if (got[k].length >= (LISTN[k]?.[0] ?? 7)) day[k].legs = got[k].sort((x, y) => y.p - x.p).map((l) => { const x = story.get(l.id); return x && !okStory(l.id, l.mk) ? { ...l, sk: x } : l; }); else { delete day[k]; (day.eksik ||= {})[k] = [got[k].length, NOW.toISOString()]; } }
    console.log('gunluk: liste uyumu', Object.entries(got).map(([k, g]) => `${k}:${g.length}`).join(' '));
  }
  // gunun liste ve kuponlarinda gecen maclarin skor hikayesi dondurulur: oranlar gun icinde oynasa da gosterilen skor, secimler
  // kurulurken kullanilan skorla ayni kalir (secim ile skor sonradan celismez).
  if (!early) {
    day.story ||= {}; const CK = new Set(['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'guclu', 'h4orta', 'h4yuksek', 'h4kg']), mks = {}, byId = new Map(upcoming.map((m) => [m.id, m]));
    for (const [k, v] of Object.entries(day)) if (v?.legs && CK.has(k)) for (const l of v.legs) (mks[l.id] ||= []).push(l.mk);
    // kupon secimiyle celisen hikaye (or. secim kurulduktan sonra oran oynadi) duzeltilir: mac skoru mumkunse korunur, kupon secimlerinin hepsine uyan en olasi skor secilir
    const fix = (m, x, L) => { if (!m || L.every((mk) => pickHit(mk, ...x) !== false)) return x; const S = scorePmf(m.od, leagues[m.lg]?.f ?? 0.443); if (!S) return x; let best = null;
      for (const [fk, fp] of Object.entries(S.ft)) { const [h, a] = fk.split(':').map(Number); for (const [hk, hp] of Object.entries(S.ht)) { const [h1, a1] = hk.split(':').map(Number); if (h1 > h || a1 > a) continue;
        const y = [h, a, h1, a1], w = fp * hp * (h === x[0] && a === x[1] ? 4 : 1); if ((!best || w > best[1]) && L.every((mk) => pickHit(mk, ...y) !== false)) best = [y, w]; } }
      return best ? best[0] : x; };
    for (const v of Object.values(day)) if (v?.legs) for (const l of v.legs) if (!day.story[l.id] && story.has(l.id)) day.story[l.id] = fix(byId.get(l.id), story.get(l.id), mks[l.id] || []);
  }
  // 4b) kapanis orani: baslamamis secimlerin guncel oranı her calismada yazilir; mac baslayinca son deger kapanis olur
  const byIo = new Map(iddaa.map((e) => [e.io, e]));
  for (const d of Object.values(store.days)) {
    // teyit: baslamasina 90 dk'dan az kalan secimin orani sabahki (kurulus) oranla karsilastirilir. D = dustu (piyasa bizden yana),
    // S = sabit, Z = biraz yukseldi (%3-5), Y = belirgin yukseldi (%5+; son dakika robotu yedek arar). Mac baslayinca son hali kalir.
    const upd = (l, oddOf) => { if (Date.parse(l.t) <= now || !l.io) return; const e = byIo.get(l.io); if (!e) return; const o = oddOf(e.od); if (o > 1) { l.close = o; l.closeAt = NOW.toISOString().slice(0, 16);
      if (Date.parse(l.t) - now <= 90 * 6e4 && l.odd > 1) { const r = o / l.odd; l.ty = r <= 0.97 ? 'D' : r < 1.03 ? 'S' : r < 1.05 ? 'Z' : 'Y'; } } };
    for (const k of ['combo', 'combo2', 'combo3']) if (d[k]) for (const l of d[k].legs) upd(l, (od) => marketLegs(od).find((x) => x.mk === l.mk)?.odd);
    for (const S of Object.values(SPECIAL)) if (d[S.key]) for (const l of d[S.key].legs) upd(l, S.odd);
    for (const key of [...Object.keys(FAM), ...Object.keys(CMB_COUPONS)]) if (d[key]) for (const l of d[key].legs) upd(l, (od) => cmbOdd(l.mk, od));
    for (const key of ['h4orta', 'h4yuksek', 'h4kg', 'guclu']) if (d[key]) for (const l of d[key].legs) upd(l, (od) => (/^C/.test(l.mk) ? cmbOdd(l.mk, od) : marketLegs(od).find((x) => x.mk === l.mk)?.odd));
    for (const v of Object.values(d)) if (v?.guncel?.legs) for (const l of v.guncel.legs) upd(l, (od) => (/^C/.test(l.mk) ? cmbOdd(l.mk, od) : marketLegs(od).find((x) => x.mk === l.mk)?.odd));
    for (const c of d.t2 || []) for (const l of c.legs) upd(l, (od) => oddOf(l.mk, od));
    for (const c of d.t3 || []) for (const l of c.legs) upd(l, (od) => oddOf(l.mk, od));
    for (const c of d.hs || []) for (const l of c.legs) upd(l, (od) => oddOf(l.mk, od));
    for (const l of d.deger?.items || []) upd(l, (od) => oddOf(l.mk, od));
  }
  // 4b2) SON DAKIKA ROBOTU: bugunun kuponlarinda orani sabahtan bu yana %5+ yukselen (piyasa aleyhine donen; cogu zaman kadro ya da
  // sakatlik haberi) baslamamis secim icin yedek aranir: baslamasina en az 30 dk olan, kuponda olmayan, skor hikayesine uyan, ayni
  // oran bandinda (0,8x-1,25x) ve tutma ihtimali cikandan yuksek secim. Sonuc "guncel kupon" olarak saklanir; orijinal kupon karne
  // icin degismez. Gecmiste orani %8+ yukselen secimler beklenenden ~9 puan az, dusenler ~9 puan fazla tuttu (ogren.mjs her gun olcer).
  if (!early) {
    const LATE = 0.05, started = (l) => Date.parse(l.t) <= now + 5 * 6e4;
    const pickFor = (m, l, ck, lim, inC) => {
      if ((ck === 'h4kg' || ck === 'h4yuksek') && !kgOk(m, day[ck]?.kural === 'gevsek' ? 'gevsek' : false)) return [];   // 4'lu KG / yuksek yedegi de gol profili sartina uyar
      const TR = { h4orta: [1.5, 2.2], h4yuksek: [1.6, 2.4], h4kg: [1.45, 2.6], combo: [1.12, 9], combo2: [1.12, 9], combo3: [1.12, 9] }[ck] || [1.01, 99];   // yedek, kuponun kendi oran kuralina da uyar
      const pr = marketProbs(m.od, leagues[m.lg]?.f), io = iddaa.find((e) => e.io === m.io), ht = htLeague.get(m.lg), lo = Math.max(l.odd * 0.8, TR[0]), hi = Math.min(l.odd * 1.25, TR[1]), out = [];
      const KEYS = ck === 'h4kg' || ck === 'h4yuksek' ? ['CUKG2.5', 'C1KG', 'C2KG'] : CMB;
      const base = { id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, res: null };
      if (/^C/.test(l.mk)) { for (const k of KEYS) { const odd = cmbOdd(k, m.od); if (odd >= lo && odd <= hi && pr[k] != null) out.push({ ...base, mk: k, label: cmbLabel(k), odd, p: r3(oaP(k, odd, P(k, pr[k]))), mbs: io?.mb?.[cmbMbKey(k)] ?? 3 }); } }
      else for (const x of marketLegs(m.od)) { if (x.odd < lo || x.odd > hi || (x.ht && !ht) || ((ck === 'h4kg' || ck === 'h4yuksek') && x.mk !== 'KGV')) continue; out.push({ ...base, mk: x.mk, label: x.label, odd: x.odd, p: r3(oaP(x.mk, x.odd, P(x.fam, izAdj(m.od, x.mk, x.pm)))), mbs: io?.mb?.[x.mbKey] ?? 3, ...(x.ht ? { ht: true } : {}) }); }
      const pNow = l.close > 1 ? l.p * l.odd / l.close : l.p;   // cikan secimin oran yukseldikten sonraki guncel ihtimali
      return out.filter((x) => okStory(x.id, x.mk) && okLearn(x.lg, x.odd, x.mk) && x.mbs <= lim && x.p > pNow);
    };
    const LCK = ['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg'], allC = new Set(LCK.flatMap((k) => (day[k]?.legs || []).map((l) => l.id)));   // yedek de baska kupondaki maclardan secilmez
    for (const ck of LCK) {
      const c = day[ck]; if (!c?.legs) continue;
      if (c.guncel?.legs?.some((l, i) => started(l) && l.id !== c.legs[i]?.id)) continue;   // yedek mac basladiysa guncel kupon dondu
      const inC = new Set(c.legs.map((l) => l.id)), legs = [], swaps = [];
      for (const l of c.legs) {
        const dr = l.close > 1 ? l.close / l.odd - 1 : 0;
        if (started(l) || dr < LATE) { legs.push(l); continue; }
        const cand = upcoming.filter((m) => !inC.has(m.id) && !legs.some((x) => x.id === m.id) && !allC.has(m.id) && Date.parse(m.t) > now + 30 * 6e4 && !(/^combo/.test(ck) && m.fdx)).flatMap((m) => pickFor(m, l, ck, c.legs.length, inC)).sort((x, y) => y.p - x.p)[0];
        if (cand) { legs.push(cand); swaps.push({ out: l.id, in: cand.id, oh: l.h, oa: l.a, olabel: l.label, odd: l.odd, now: l.close, dr: r3(dr) }); }
        else { legs.push(l); swaps.push({ out: l.id, in: null, oh: l.h, oa: l.a, olabel: l.label, odd: l.odd, now: l.close, dr: r3(dr) }); }
      }
      if (swaps.length) c.guncel = { at: NOW.toISOString(), legs, swaps, odds: r3(legs.reduce((a, l) => a * (l.close > 1 ? l.close : l.odd), 1)), p: r3(legs.reduce((a, l) => a * l.p, 1)) };   // oran: su an oynanabilir guncel oranlar
      else delete c.guncel;
    }
  }
  // 4b3) TEYITLI 2'LI: gunun liste ve kuponlarindaki secimlerden, baslamasina 25-150 dk kalan ve orani sabahtan bu yana
  // YUKSELMEMIS (sabit ya da dusen; piyasa bizimle ayni yonde) olanlar arasindan, GUNCEL oranla tutma ihtimali en yuksek iki
  // farkli mac. Kadro/sakatlik haberleri cogunlukla bu saatlerde fiyata yansir; bu yuzden karar maca yakin verilir.
  // Bir seferde birbirinden farkli 6 mactan 3 kupon; yenileri ancak oncekilerin maclari basladiktan sonra (gunde en fazla 9). Ayri karnesi tutulur.
  // Not: dusen oranda oynamak ek kar getirmez (bilgi fiyata yansimistir); amac gunun en saglam, guncel bilgili iki secimi.
  const HR = OG?.hareketRobotu?.kabul ? OG.hareketRobotu.b : 0; let T2DBG = null;
  const curP = (m, mk) => { const pr = marketProbs(m.od, leagues[m.lg]?.f); if (pr[mk] == null) return null; const fam = /^C/.test(mk) || SPECIAL[mk] ? mk : marketLegs(m.od).find((x) => x.mk === mk)?.fam, p0 = fam ? P(fam, pr[mk]) : pr[mk]; return oaP(mk, oddOf(mk, m.od), p0); };
  const mbsOf = (m, mk) => { const io = iddaa.find((e) => e.io === m.io); if (!io) return 3; const k = /^C/.test(mk) ? cmbMbKey(mk) : SPECIAL[mk] ? SPECIAL[mk].mb : marketLegs(m.od).find((x) => x.mk === mk)?.mbKey; return (k && io.mb?.[k]) || io.mbs || hist.ev[m.id]?.mbs || 3; };   // pazar MBS'si yoksa macin MBS'si
  if (!early) {
    const T2 = (day.t2 ||= []);
    if (T2.length < 9 && !T2.some((c) => c.legs.some((l) => Date.parse(l.t) > now))) {   // bir seferde 3 kupon (6 farkli mac); yenileri oncekiler baslayinca
      // kupon maclari (banko, 3 oranli, 4'luler) ve onceki teyitli kuponlarin maclari kullanilmaz: ayni mac birden cok kuponu batirmasin
      const used = new Set([...T2.flatMap((c) => c.legs.map((l) => l.id)), ...(day.t3 || []).flatMap((c) => c.legs.map((l) => l.id)), ...['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg'].flatMap((k) => (day[k]?.legs || []).map((l) => l.id))]), byId = new Map(upcoming.map((m) => [m.id, m])), best = new Map();
      const DBG = {}, dbg = (k) => { if (DBG) DBG[k] = (DBG[k] || 0) + 1; }; T2DBG = DBG;
      for (const [key, v] of Object.entries(day)) if (v?.legs) for (const l of v.legs) {
        const m = byId.get(l.id), tt = Date.parse(l.t) - now; dbg('aday'); if (!m) { dbg('macYok'); continue; } if (tt < 25 * 6e4 || tt > 150 * 6e4) { dbg('zaman'); continue; } if (m.fdx || used.has(l.id) || tt < 25 * 6e4 || tt > 150 * 6e4 || !(l.odd > 1)) continue;
        if (needHt(l.mk) && !htLeague.get(m.lg)) continue;
        const cur = oddOf(l.mk, m.od); if (!(cur >= 1.2 && cur <= 1.85)) { dbg('oranAralik'); continue; } if (cur / l.odd > 1.005) { dbg('oranYukseldi'); continue; }   // orani yukselen secim teyit almaz
        let p = curP(m, l.mk); if (p != null && HR) { const o0 = oddOf(l.mk, hist.ev[m.id]?.od0); if (o0 > 1) p = Math.min(0.97, Math.max(0.03, p + HR * Math.log(cur / o0))); }   // hareket robotu (yalnizca kabul edildiyse)
        if (p == null || p < 0.58) { dbg('p'); continue; } if (!okStory(l.id, l.mk)) { dbg('hikaye'); continue; } if (!okLearn(m.lg, cur, l.mk)) { dbg('ogren'); continue; } if (mbsOf(m, l.mk) > 2) { dbg('mbs'); continue; } dbg('gecti');
        const x = { id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, mk: l.mk, label: l.label || labelOf(l.mk), odd: cur, odd0: l.odd, p: r3(p), mbs: mbsOf(m, l.mk), from: key, res: null };
        if (!best.has(m.id) || best.get(m.id).p < x.p) best.set(m.id, x);
      }
      console.log('gunluk: teyit adaylari', JSON.stringify(DBG));
      let C = [...best.values()].sort((x, y) => y.p - x.p).slice(0, 16);
      for (let n = 0; n < 3; n++) { let pick = null;
        for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const o = C[i].odd * C[j].odd, q = C[i].p * C[j].p; if (o >= 1.5 && o <= 3.2 && (!pick || q > pick.q)) pick = { q, o, legs: [C[i], C[j]] }; }
        if (!pick) break; const ids = new Set(pick.legs.map((l) => l.id)); C = C.filter((x) => !ids.has(x.id));
        T2.push({ at: NOW.toISOString(), odds: r3(pick.o), p: r3(pick.q), legs: pick.legs }); console.log("gunluk: teyitli 2'li", JSON.stringify(pick.legs.map((l) => [l.h, l.label, l.odd, l.p]))); }
    }
    // TEYITLI 3'LU (12 Aralik, 4'lulerin yerine): Teyitli 2'li ile ayni teyit (basa 25-150 dk, orani sabahtan beri yukselmemis,
    // guncel oranla ihtimal), ama 3 farkli macla ve iki turde:
    //  genel: gunun listeleri + penceredeki maclarin ana pazarlari, guncel oran 1,18-1,70, ihtimal >= %62 -> kupon ~1,8-4 oran, hedef ~%30
    //  kg   : yalnizca KG Var ailesi (KG Var, 2,5 Ust ve KG Var, MS ve KG Var), oran 1,45-2,20, ihtimal >= %56, gol profili
    //         (iki takim da son maclarinda duzenli gol atmis, profil KG >= %52) -> kupon ~3,5-8 oran, hedef ~%18-22
    // Ayni ligden en fazla 2 mac, MBS <= 3, banko / 3 oranli / Teyitli 2'li maclari kullanilmaz. Yeni kupon, oncekinin maclari
    // baslayinca; gunde her turden en fazla 4.
    const T3 = (day.t3 ||= []);
    if (!T3.some((c) => c.legs.some((l) => Date.parse(l.t) > now))) {
      const used3 = new Set([...T3.flatMap((c) => c.legs.map((l) => l.id)), ...(day.t2 || []).flatMap((c) => c.legs.map((l) => l.id)), ...['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg'].flatMap((k) => (day[k]?.legs || []).map((l) => l.id))]);
      const byId3 = new Map(upcoming.map((m) => [m.id, m])), KGK = new Set(['KGV', 'CUKG2.5', 'C1KG', 'C2KG']), D3 = {};
      // v0.49: 12-13 Aralik karnesi (genel 2/5, kg 0/1) uzerine sikilastirildi: genel ayak p >= 0,67 ve kupon ihtimali >= %36
      // (eskiden ~%33), kg ayak p >= 0,58 ve kupon >= %20. Pazar x oran araligi ogrenmesinde "kacin" cikan hucreler okLearn'de elenir.
      const RULE = { genel: { lo: 1.12, hi: 1.6, p: 0.67, ok: () => true, olo: 1.6, ohi: 3.2, cp: 0.36 }, kg: { lo: 1.45, hi: 2.1, p: 0.58, ok: (m, mk) => KGK.has(mk) && kgOk(m, 'gevsek'), olo: 2.8, ohi: 8, cp: 0.2 } };
      const legOf = (m, mk, label, odd0, key, R) => { const cur = oddOf(mk, m.od); if (!(cur >= R.lo && cur <= R.hi)) return 'oranAralik'; if (odd0 > 1 && cur / odd0 > 1.005) return 'oranYukseldi';
        let p = curP(m, mk); if (p != null && HR) { const o0 = oddOf(mk, hist.ev[m.id]?.od0); if (o0 > 1) p = Math.min(0.97, Math.max(0.03, p + HR * Math.log(cur / o0))); }
        if (p == null || p < R.p) return 'p'; if (!okStory(m.id, mk)) return 'hikaye'; if (!okLearn(m.lg, cur, mk)) return 'ogren'; const mb = mbsOf(m, mk); if (mb > 3) return 'mbs';
        return { id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, mk, label: label || labelOf(mk), odd: cur, odd0: odd0 > 1 ? odd0 : cur, p: r3(p), mbs: mb, from: key, ...(KGK.has(mk) ? gpOf(m, 'KGV') : {}), res: null }; };
      const taken = new Set();
      for (const [tur, R] of Object.entries(RULE)) {
        if (T3.filter((c) => c.tur === tur).length >= 4) continue;
        const best = new Map(), dbg = (k) => { D3[`${tur}:${k}`] = (D3[`${tur}:${k}`] || 0) + 1; };
        // aday havuzu: genel -> gunun listelerindeki secimler; kg -> penceredeki BUTUN maclarin KG Var ailesi (sabah orani: acilis)
        const pool = tur === 'kg'
          ? upcoming.flatMap((m) => [...KGK].map((mk) => ({ id: m.id, t: m.t, mk, label: mk === 'KGV' ? 'KG Var' : cmbLabel(mk), odd: oddOf(mk, hist.ev[m.id]?.od0) || oddOf(mk, m.od), key: 'kg' })))
          : [...Object.entries(day).filter(([key, v]) => v?.legs && !/^h4/.test(key)).flatMap(([key, v]) => v.legs.map((l) => ({ ...l, key }))),
             ...upcoming.filter((m) => { const tt = Date.parse(m.t) - now; return tt >= 25 * 6e4 && tt <= 150 * 6e4; })
               .flatMap((m) => marketLegs(m.od).filter((x) => !x.ht || htLeague.get(m.lg)).map((x) => ({ id: m.id, t: m.t, mk: x.mk, label: labelOf(x.mk), odd: oddOf(x.mk, hist.ev[m.id]?.od0) || x.odd, key: 'pazar' })))];
        for (const l of pool) { const key = l.key;
          const m = byId3.get(l.id), tt = Date.parse(l.t) - now; if (!m || tt < 25 * 6e4 || tt > 150 * 6e4 || m.fdx || used3.has(l.id) || taken.has(l.id) || !(l.odd > 1)) continue;
          if (needHt(l.mk) && !htLeague.get(m.lg)) continue; if (!R.ok(m, l.mk)) { dbg('tur'); continue; }
          const x = legOf(m, l.mk, l.label, l.odd, key, R); if (typeof x === 'string') { dbg(x); continue; } dbg('gecti');
          if (!best.has(m.id) || best.get(m.id).p < x.p) best.set(m.id, x);
        }
        // en iyi uclu: ilk 12 aday icinde oran araligina uyan ve ayni ligden en fazla 2 mac iceren uclulerden kupon ihtimali en yuksek olan
        const C = [...best.values()].sort((x, y) => y.p - x.p).slice(0, 12); let per = [], cp = 0, o = 1;
        for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) for (let k = j + 1; k < C.length; k++) { const tri = [C[i], C[j], C[k]];
          if (new Set(tri.map((l) => l.lg)).size === 1) continue;
          const oo = tri.reduce((a, l) => a * l.odd, 1), pp = tri.reduce((a, l) => a * l.p, 1); if (oo < R.olo || oo > R.ohi) continue; if (pp > cp) { per = tri; cp = pp; o = oo; } }
        if (C.length >= 3 && !per.length) dbg('uclu'); else if (per.length && cp < R.cp) dbg('kuponP');
        if (per.length === 3 && cp >= R.cp) { per.forEach((l) => taken.add(l.id)); T3.push({ tur, at: NOW.toISOString(), odds: r3(o), p: r3(cp), legs: per });
          console.log(`gunluk: teyitli 3'lu (${tur})`, JSON.stringify(per.map((l) => [l.h, l.label, l.odd, l.p]))); }
      }
      if (Object.keys(D3).length) console.log("gunluk: teyitli 3'lu adaylari", JSON.stringify(D3));
    }
  }
  // 4e2) HAFTA SONU / 3 GUNLUK KARISIK KUPONLAR (v0.52): bugun + sonraki iki gunun maclari. Her ayak ayri ayri guven esigini gecer;
  // kuponun TOPLAM ihtimali ayaklarin carpimidir (80-300 oranli kuponda ~%0,5-2) ve oldugu gibi gosterilir. Sabah bir kez kurulur;
  // hicbir maci baslamadiysa ve 6 saatten eskiyse yeniden kurulur (oranlar degisir). Maclar kuponlar arasinda tekrar etmez.
  const HSV = 4;   // kural surumu: degisince (ilk maci baslamamissa) kuponlar hemen yeniden kurulur
  if (!early && (day.hsV !== HSV && !day.hs?.some((c) => c.legs.some((l) => Date.parse(l.t) <= now)) || !(day.hs?.some((c) => c.legs.some((l) => Date.parse(l.t) <= now)) || (day.hs && now - Date.parse(day.hs[0]?.at) < 6 * 36e5)))) {
    const d2 = istDay(new Date(now + 2 * 864e5).toISOString()), pool3 = matches.filter((m) => m.od && m.st === 'pre' && istDay(m.t) >= today && istDay(m.t) <= d2 && Date.parse(m.t) > now + 40 * 6e4 && !leagues[m.lg]?.nat && !wild(m) && m.io);
    const cand = [];
    for (const m of pool3) { const L = [];
      for (const x of marketLegs(m.od)) { if (x.ht && !htLeague.get(m.lg)) continue; const p = curP(m, x.mk); if (p != null) L.push({ mk: x.mk, label: x.label, odd: x.odd, p, c: 0 }); }
      for (const k of CMB) { const l = cmbLeg(m, k); if (l) L.push({ mk: k, label: l.label, odd: l.odd, p: oaP(k, l.odd, l.p), c: 1 }); }
      for (const l of L) { if (!(l.odd >= 1.1) || !okLearn(m.lg, l.odd, l.mk)) continue; const mb = mbsOf(m, l.mk); if (mb > 3) continue;
        cand.push({ id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, mk: l.mk, label: l.label, odd: l.odd, p: r3(l.p), mbs: mb, c: l.c, res: null }); } }
    // GERIYE DONUK KALIBRASYON (v0.52.2): her kupon kuralinin ayak secimi gecmis maclarda (iddaa orani + gercek sonuc) aynen tekrarlanir.
    // Secilen ayaklar beklenenden surekli az tuttuysa (zaman sirasina gore ilk %60 ve son %40'ta ayni yonde, toplam |z| >= 2) o kuralin
    // ihtimalleri gercek/beklenen orani kadar dusurulur (en fazla %12). Esikler (%60, %68 ...) DUZELTILMIS ihtimale uygulanir.
    const RL = { g4: { f: (x) => !x.c && x.p >= 0.68 && x.odd >= 1.15, sc: (l) => l.p }, ms4: { f: (x) => x.c && !/^C[UA]/.test(x.mk) && x.p >= 0.5 && x.odd <= 2.6, sc: (l) => l.p },
      y: { f: (x) => x.p >= 0.6 && x.odd >= 1.25 && x.odd <= 2.2, sc: (l) => l.p * l.odd * (l.c ? 0.97 : 1) }, m: { f: (x) => x.c && x.p >= 0.5 && x.odd >= 1.4 && x.odd <= 3, sc: (l) => l.p * l.odd } };
    const BD = [1.5, 2, 2.5, 3.2, 4.5, 7, 15, 1000], BDA = ['1,50–1,99', '2,00–2,49', '2,50–3,19', '3,20–4,49', '4,50–6,99', '7,00–14,99', '15+'], bdOf = (o) => { for (let i = 0; i < BD.length - 1; i++) if (o >= BD[i] && o < BD[i + 1]) return i; return -1; }, DV = {}, DVB = {};
    const KR = {}; try {
      const H = []; for (const [id, h] of Object.entries(hist.ev)) { const sc = res(id); if (!sc || sc[0] == null || !h.od?.ms || leagues[h.lg]?.nat || Date.parse(h.t) >= now) continue; const m = { id, t: h.t, lg: h.lg, od: h.od };
        const L = []; for (const x of marketLegs(h.od)) { if (x.ht && sc[2] == null) continue; const p = curP(m, x.mk); if (p != null) L.push({ mk: x.mk, odd: x.odd, p, c: 0, y: x.hit(...sc) ? 1 : 0 }); }
        for (const k of CMB) { const l = cmbLeg(m, k); if (l) L.push({ mk: k, odd: l.odd, p: oaP(k, l.odd, l.p), c: 1, y: cmbHit(k, sc[0], sc[1]) ? 1 : 0 }); }
        H.push({ t: Date.parse(h.t), L }); }
      H.sort((a, b) => a.t - b.t); const cut = Math.floor(H.length * 0.6);
      for (const [tur, R] of Object.entries(RL)) { const S = [[0, 0, 0], [0, 0, 0]];
        H.forEach((x, i) => { const C = x.L.filter(R.f); if (!C.length) return; const l = C.reduce((a, b) => (R.sc(b) > R.sc(a) ? b : a)); const o = S[i < cut ? 0 : 1]; o[0] += l.y; o[1] += l.p; o[2] += l.p * (1 - l.p); });
        const [a, b] = S, w = a[0] + b[0], e = a[1] + b[1], z = (w - e) / Math.sqrt(Math.max(1e-9, a[2] + b[2])), ra = a[1] ? a[0] / a[1] : 1, rb = b[1] ? b[0] / b[1] : 1;
        const nM = H.filter((x) => x.L.some(R.f)).length, kabul = z <= -2 && ra < 1 && rb < 1;
        KR[tur] = { n: nM, tuttu: r3(w / Math.max(1, nM)), bekl: r3(e / Math.max(1, nM)), z: r3(z), r: kabul ? r3(Math.max(0.88, w / e)) : 1, kabul }; }
      console.log('gunluk: hafta sonu geriye donuk kalibrasyon', JSON.stringify(KR));
      // DEGERLI PAZARLAR (v0.53): pazar grubu x oran bandi; gecmiste 1 TL'nin ne dondurdugu (iddaa payi dahil). Iki zaman yarisinda da
      // >= 0,85 ve toplamda >= 0,93 olan hucreler "degerli" sayilir; az macli yuksek oranli kuponlar yalniz bunlardan kurulur.
      { const C = new Map(); H.forEach((x, i) => { const hf = i < H.length / 2 ? 0 : 1; for (const l of x.L) { const b = bdOf(l.odd); if (b < 0) continue; const k = grupOf(l.mk) + '|' + b, c = C.get(k) || [[0, 0], [0, 0]]; c[hf][0]++; c[hf][1] += l.y * l.odd; C.set(k, c); } });
        for (const [k, [a, b]] of C) { const n = a[0] + b[0]; if (a[0] < 35 || b[0] < 35) continue; const r = (a[1] + b[1]) / n, ra = a[1] / a[0], rb = b[1] / b[0];
          const o = { n, r: r3(r), rs: r3((n * r + 300 * 0.9) / (n + 300)), ra: r3(ra), rb: r3(rb), g: k.split('|')[0], b: BDA[+k.split('|')[1]] };
          if (r >= 0.93 && ra >= 0.85 && rb >= 0.85) DV[k] = o; else if (r >= 0.87 && ra >= 0.8 && rb >= 0.8) DVB[k] = o; }   // DVB: payi dusuk (adil fiyata yakin) ikinci sinif
        console.log('gunluk: degerli pazarlar', Object.entries(DV).map(([k, v]) => `${k} ${v.r} (${v.ra}/${v.rb}, n${v.n})`).join(' ; ')); }

    } catch (e) { console.warn('hs kalibrasyon', e.message); }
    const kr = (tur) => KR[/^y/.test(tur) ? 'y' : /^m\d/.test(tur) ? 'm' : tur]?.r ?? 1;
    const candR = (tur) => cand.map((l) => ({ ...l, p: r3(Math.min(0.97, l.p * kr(tur))) }));
    const used = new Set(), bestOf = (arr, sc) => { const by = new Map(); for (const l of arr) { if (used.has(l.id)) continue; const b = by.get(l.id); if (!b || sc(l) > sc(b)) by.set(l.id, l); } return [...by.values()].sort((x, y) => sc(y) - sc(x)); };
    const HS = [], push = (tur, ad, legs, hedef) => { if (!legs.length) return; legs.forEach((l) => used.add(l.id)); const o = legs.reduce((a, l) => a * l.odd, 1), q = legs.reduce((a, l) => a * l.p, 1);
      HS.push({ tur, ad, at: NOW.toISOString(), hedef, odds: r3(o), p: q < 0.01 ? +q.toPrecision(3) : r3(q), adil: Math.round(1 / q), legs: legs.sort((x, y) => Date.parse(x.t) - Date.parse(y.t)) }); };
    const lgOk = (legs, l) => legs.filter((x) => x.lg === l.lg).length < (legs.length >= 6 ? 3 : 2);
    // 4'luler UC GUNDEN secilir: once her gunun en iyi secimi (varsa), dorduncu en iyi kalan; ayri mac, ayni ligden en fazla 2
    const gunOf = (l) => istDay(l.t), pick4 = (list) => { const pick = []; for (const g of [today, istDay(new Date(now + 864e5).toISOString()), d2]) { const l = list.find((x) => gunOf(x) === g && !pick.some((y) => y.id === x.id) && lgOk(pick, x)); if (l) pick.push(l); }
      for (const l of list) { if (pick.length >= 4) break; if (!pick.some((y) => y.id === l.id) && lgOk(pick, l)) pick.push(l); } return pick; };
    // 1) MS + Gol 4'lu: birlesik pazarlar (MS & Ust/Alt/KG), ayak >= %50
    { const pick = pick4(bestOf(candR('ms4').filter(RL.ms4.f), RL.ms4.sc)); if (pick.length === 4) push('ms4', "MS + Gol 4'lü", pick, 0); }
    // 2) Guvenli 4'lu: ana pazarlar, ayak >= %68
    { const pick = pick4(bestOf(candR('g4').filter(RL.g4.f), RL.g4.sc)); if (pick.length === 4) push('g4', "Güvenli 4'lü", pick, 0); }
    // 3) yuksek oranli kuponlar: ayak >= %60; hedef orana varana kadar ihtimal x oran'i en yuksek (en degerli) ayaklar eklenir
    // AZ MACLI YUKSEK ORAN (v0.53): 2-5 mac. Her ayak "degerli" bir pazar hucresinden; hedef oranin 1-1,35 kati arasina dusen tum
    // kombinasyonlar (en iyi 14 aday icinden) denenir; gecmis getiri carpimi (1 TL'nin beklenen donusu) en yuksek olan secilir.
    const dvOf = (l, T) => T[grupOf(l.mk) + '|' + bdOf(l.odd)], azC = (T) => cand.filter((l) => dvOf(l, T)).map((l) => ({ ...l, dv: dvOf(l, T).rs }));
    const az = (tur, ad, hedef, maxN, C) => { const byCell = {}; for (const l of C.filter((l) => !used.has(l.id) && l.odd <= hedef / 1.4).sort((x, y) => y.p - x.p)) { const k = grupOf(l.mk) + '|' + bdOf(l.odd); if ((byCell[k] ||= []).length < 12) byCell[k].push(l); }
      const B = Object.values(byCell).flat().sort((x, y) => y.dv - x.dv || y.p - x.p); let best = null;   // her hucreden en olasi 7 aday (farkli oran araliklari kombinasyona girebilsin); kombinasyonda mac tekrar etmez
      const rec = (i, pick, o) => { if (o >= hedef) { if (o <= hedef * (hedef <= 60 ? 1.5 : 1.35) && pick.length >= 2) { const ev = pick.reduce((a, l) => a * l.dv, 1), q = pick.reduce((a, l) => a * l.p, 1), sc = ev + q * 5 - pick.length * 0.01; if (!best || sc > best.sc) best = { sc, pick: [...pick], ev }; } return; }
        if (pick.length >= maxN) return; for (let k = i; k < B.length; k++) { const l = B[k]; if (pick.some((x) => x.id === l.id) || !lgOk(pick, l)) continue; pick.push(l); rec(k + 1, pick, o * l.odd); pick.pop(); } };
      rec(0, [], 1); if (best) { push(tur, ad, best.pick, hedef); HS[HS.length - 1].ev = r3(best.ev); } };
    // 1) Degerli pazarlar (gecmiste kazandiran hucreler): 2-4 mac
    for (const [h, n] of [[60, 3], [100, 3], [300, 4]]) az('az' + h, `${h} oran · az maç`, h, n, azC(DV));
    // 2) MS 1/2 + Gol: beraberliksiz birlesik secimler, yalniz payi dusuk hucrelerden; 60 (en cok 4 mac) ve 100 (en cok 5 mac)
    { const C2 = azC({ ...DV, ...DVB }).filter((l) => l.c && !/^C0/.test(l.mk)); for (const [h, n] of [[60, 4], [100, 5]]) az('azm' + h, `MS + Gol · ${h} oran`, h, n, C2); }
    { const GS = {}; for (const k of ['g6', 'kk2', 'kkhh']) { const mk = k.toUpperCase(), S = SPECIAL[mk], L = pool3.filter((m) => !(S.ht && !htLeague.get(m.lg)) && S.odd(m.od) > 1).map((m) => { const pr = marketProbs(m.od, leagues[m.lg]?.f); if (pr[mk] == null) return null;
          return oaAdj({ id: m.id, io: m.io, mk, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, p: r3(P(mk, pr[mk])), odd: S.odd(m.od), ...(S.mb ? { mbs: iddaa.find((e) => e.io === m.io)?.mb?.[S.mb] ?? null } : {}), ...gpOf(m, mk), res: null }); }).filter(Boolean)
          .filter((l) => !GOLLU_LIST.has(S.key) || !(l.gp?.g != null && l.gp.g < 0.85)).filter((l) => !(k === 'g6' || k === 'kk2') || !(l.gp?.y != null && l.gp.l?.[1] != null && l.gp.y < 0.9 * l.gp.l[1])).sort((x, y) => y.p - x.p);
        const top = []; for (const l of L) if (top.length < 6 && top.filter((x) => x.lg === l.lg).length < 2) top.push(l); if (top.length >= 4) GS[k] = { built: NOW.toISOString(), legs: top.sort((x, y) => y.p - x.p) }; }
      // geriye donuk: gecmis maclar 3'er gunluk pencerelerde ayni siralamayla (gol profili suzgeci haric) -> en iyi 6 ve 7-30. siralar
      const GK = {}; try { const W = new Map();
        for (const [id, h] of Object.entries(hist.ev)) { const sc = res(id); if (!sc || !h.od?.ms || leagues[h.lg]?.nat || Date.parse(h.t) >= now) continue; const pr = marketProbs(h.od, leagues[h.lg]?.f);
          for (const k of Object.keys(GS)) { const mk = k.toUpperCase(), S = SPECIAL[mk]; if ((S.ht && sc[2] == null) || pr[mk] == null || !(S.odd(h.od) > 1)) continue;
            const key = k + '|' + Math.floor(Date.parse(h.t) / (3 * 864e5)); if (!W.has(key)) W.set(key, []); W.get(key).push({ p: oaP(mk, S.odd(h.od), P(mk, pr[mk])), y: S.hit(...sc) ? 1 : 0 }); } }
        for (const k of Object.keys(GS)) { const a = [0, 0, 0], b = [0, 0, 0]; for (const [key, L] of W) { if (!key.startsWith(k + '|')) continue; L.sort((x, y) => y.p - x.p); L.slice(0, 6).forEach((l) => { a[0] += l.y; a[1] += l.p; a[2]++; }); L.slice(6, 30).forEach((l) => { b[0] += l.y; b[1] += l.p; b[2]++; }); }
          GK[k] = { n: a[2], tuttu: r3(a[0] / Math.max(1, a[2])), bekl: r3(a[1] / Math.max(1, a[2])), n2: b[2], tuttu2: r3(b[0] / Math.max(1, b[2])) }; } } catch (e) { console.warn('gs geri', e.message); }
      day.gsKal = GK; console.log('gunluk: 3 gunluk gol geriye donuk', JSON.stringify(GK));
      if (Object.keys(GS).length) { day.gs = GS; console.log('gunluk: 3 gunluk gol listeleri', Object.entries(GS).map(([k, v]) => `${k}:${v.legs.length}`).join(' ')); } }
    if (HS.length) { day.hs = HS; day.hsKal = KR; day.hsDV = { ...DV, ...Object.fromEntries(Object.entries(DVB).map(([k, v]) => [k, { ...v, ikinci: 1 }])) }; day.hsV = HSV; console.log('gunluk: hafta sonu', HS.map((c) => `${c.tur} ${c.legs.length}x o${c.odds} p${c.p}`).join(' | ')); }
    else console.log('gunluk: hafta sonu kuponu kurulamadi', cand.length);
  }
  // 4f) DEGER RADARI: iddaa orani, dunya piyasasinin (Pinnacle ya da piyasa ortalamasi, marji temizlenmis) adil oranindan yuksekse
  // beklenen deger pozitiftir (Buchdahl "Wisdom of the Crowd"). Esik +%2; +%25 ustu eslestirme/eski veri suphesiyle alinmaz.
  // Dunya oranlari football-data dosyasindan gelir ve birkac saat gecikebilir; gercek getiri karnede olculur.
  const VK = { 1: (od) => od.ms?.[0], X: (od) => od.ms?.[1], 2: (od) => od.ms?.[2], '1X': (od) => od.cs?.[0], 12: (od) => od.cs?.[1], X2: (od) => od.cs?.[2], 'A2.5': (od) => od.ou?.['2.5']?.[0], 'U2.5': (od) => od.ou?.['2.5']?.[1] };
  const VL = { 1: 'MS 1', X: 'MS 0', 2: 'MS 2', '1X': 'ÇŞ 1-X', 12: 'ÇŞ 1-2', X2: 'ÇŞ X-2', 'A2.5': '2,5 Alt', 'U2.5': '2,5 Üst' };
  const pcFresh = (m) => m.pc || ((h) => (h?.pc?.at && now - Date.parse(h.pc.at) < 24 * 36e5 ? h.pc : null))(hist.ev[m.id]);   // dunya orani en fazla 24 saatlik
  const degerOf = (m, od) => { const pc = pcFresh(m)?.p; if (!pc || !od) return [];
    return Object.keys(VK).map((k) => { const odd = VK[k](od), p = pc[k]; if (!(odd > 1) || !(p > 0.08) || odd > 8) return null; const ev = odd * p - 1; return ev >= 0.02 && ev <= 0.25 ? { mk: k, label: VL[k], odd, pa: r3(p), ev: r3(ev) } : null; }).filter(Boolean); };
  if (!early) {
    const D = (day.deger ||= { items: [] });
    for (const m of upcoming) for (const v of degerOf(m, m.od)) { if (D.items.some((x) => x.id === m.id && x.mk === v.mk)) continue;
      D.items.push({ id: m.id, io: m.io, t: m.t, lg: m.lg, ln: leagues[m.lg]?.name, h: m.h, a: m.a, ...v, src: pcFresh(m)?.src || null, at: NOW.toISOString(), res: null }); }
  }
  // 4c) oran hareketi dosyasi (telefondaki "Oran hareketi" sekmesi): son 30 saat ve onumuzdeki 48 saat
  const mv = [];
  for (const [id, h] of Object.entries(hist.ev)) {
    const t = Date.parse(h.t); if (t < now - 30 * 36e5 || t > now + 48 * 36e5 || !h.s?.length) continue;
    mv.push({ id, io: h.io, t: h.t, lg: h.lg, ln: leagues[h.lg]?.name || h.lg, h: h.h, a: h.a, s: h.s, q: h.q, pc: h.pc?.p ? Object.fromEntries(Object.entries(h.pc.p).map(([k, v]) => [k, r3(v)])) : null, src: h.pc?.src || null, sc: res(id) });
  }
  writeJson('f/hareket.json', { v: 2, updated: NOW.toISOString(), list: mv.sort((x, y) => (x.t < y.t ? -1 : 1)) });
  writeJson('f/oran.json', hist);

  // 5) sonuclari isle
  const gunM = new Map(matches.map((m) => [m.id, m]));
  for (const d of Object.values(store.days)) {
    const settle = (l, hitF, needHt) => {
      if (l.res) return;
      const sc = res(l.id), gm = gunM.get(l.id);
      if (gm && /POSTP|CANC|ABAND|SUSP/i.test(gm.sn || '')) { l.res = 'V'; return; }
      if (!sc) { if (Date.parse(l.t) < now - (/^fdx\|/.test(l.id) ? 10 : 3) * 864e5) l.res = 'V'; return; }
      if (needHt && sc[2] == null) { l.res = 'V'; return; }
      l.sc = sc; l.res = hitF(...sc) ? 'W' : 'L';
    };
    for (const k of ['combo', 'combo2', 'combo3']) { const c = d[k]; if (!c) continue; for (const l of c.legs) { const R = legRule(l.mk); settle(l, R.hit, R.ht); }
      const rs = c.legs.map((l) => l.res); c.res = rs.includes('L') ? 'L' : rs.every((r) => r === 'W' || r === 'V') ? (rs.every((r) => r === 'V') ? 'V' : 'W') : null; }
    for (const ck of ['h4orta', 'h4yuksek', 'h4kg']) { const c = d[ck]; if (!c) continue; for (const l of c.legs) settle(l, /^C/.test(l.mk) ? (h, a) => cmbHit(l.mk, h, a) : legRule(l.mk)?.hit || (() => null), !!l.ht);
      const rs = c.legs.map((l) => l.res); c.hits = rs.filter((r) => r === 'W').length; c.res = rs.includes('L') ? 'L' : rs.every((r) => r === 'W' || r === 'V') ? (rs.every((r) => r === 'V') ? 'V' : 'W') : null; }
    if (d.guclu) { for (const l of d.guclu.legs) settle(l, /^C/.test(l.mk) ? (h, a) => cmbHit(l.mk, h, a) : legRule(l.mk)?.hit || (() => null), !!l.ht);
      const L = d.guclu.legs.filter((l) => l.res === 'W' || l.res === 'L'); d.guclu.hits = L.filter((l) => l.res === 'W').length; d.guclu.n = L.length; d.guclu.exp = r3(L.reduce((a, l) => a + l.p, 0)); d.guclu.done = d.guclu.legs.every((l) => l.res); }
    for (const key of Object.keys(FAM)) { if (!d[key]) continue; for (const l of d[key].legs) settle(l, (h, a) => cmbHit(l.mk, h, a), false);
      const top = d[key].legs.slice(0, 7); d[key].hits = top.filter((l) => l.res === 'W').length; d[key].done = top.every((l) => l.res); d[key].exp = r3(top.reduce((s, l) => s + l.p, 0)); }
    for (const ck of Object.keys(CMB_COUPONS)) { const c = d[ck]; if (!c) continue; for (const l of c.legs) settle(l, (h, a) => cmbHit(l.mk, h, a), false);
      const rs = c.legs.map((l) => l.res); c.res = rs.includes('L') ? 'L' : rs.every((r) => r === 'W' || r === 'V') ? (rs.every((r) => r === 'V') ? 'V' : 'W') : null; }
    for (const ck of ['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg']) { const g = d[ck]?.guncel; if (!g) continue;
      for (const l of g.legs) if (!l.res) settle(l, /^C/.test(l.mk) ? (h, a) => cmbHit(l.mk, h, a) : legRule(l.mk)?.hit || (() => null), !!(l.ht || legRule(l.mk)?.ht));
      const rs = g.legs.map((l) => l.res); g.res = rs.includes('L') ? 'L' : rs.every((r) => r === 'W' || r === 'V') ? (rs.every((r) => r === 'V') ? 'V' : 'W') : null; }
    for (const c of [...(d.t2 || []), ...(d.t3 || []), ...(d.hs || [])]) { for (const l of c.legs) settle(l, (...sc) => hitOf(l.mk, ...sc), needHt(l.mk));
      const rs = c.legs.map((l) => l.res); c.res = rs.includes('L') ? 'L' : rs.every((r) => r === 'W' || r === 'V') ? (rs.every((r) => r === 'V') ? 'V' : 'W') : null; }
    for (const l of d.deger?.items || []) settle(l, (...sc) => hitOf(l.mk, ...sc), false);
    for (const [k, v] of Object.entries(d.gs || {})) { const S = SPECIAL[k.toUpperCase()]; if (!S) continue; for (const l of v.legs) settle(l, S.hit, S.ht); v.hits = v.legs.filter((l) => l.res === 'W').length; v.done = v.legs.every((l) => l.res); v.exp = r3(v.legs.reduce((a, l) => a + l.p, 0)); }
    for (const [k, S] of Object.entries(SPECIAL)) { const key = S.key; if (!d[key]) continue; for (const l of d[key].legs) settle(l, S.hit, S.ht);
      const top = d[key].legs.slice(0, 7); d[key].hits = top.filter((l) => l.res === 'W').length; d[key].done = top.every((l) => l.res); d[key].exp = r3(top.reduce((s, l) => s + l.p, 0)); }
  }
  // 45 gunden eski gunler silinmeden once aylik arsive yazilir (f/arsiv/futbol-YYYY-AA.json); telefonda "Tarih" bolumunden acilir
  for (const d of Object.keys(store.days)) if (d < istDay(new Date(now - 45 * 864e5).toISOString())) {
    const f = `f/arsiv/futbol-${d.slice(0, 7)}.json`, A = readJson(f, null) || { v: 2, days: {} }; A.days[d] = store.days[d]; writeJson(f, A);
    const X = readJson('f/arsiv/index.json', null) || { v: 2 }; X['futbol'] = [...new Set([...(X['futbol'] || []), d.slice(0, 7)])].sort(); writeJson('f/arsiv/index.json', X);
    delete store.days[d];
  }
  // 6) ozet: deneme (ilk kombineden bugune), seri
  const ds = Object.keys(store.days).sort(), done = ds.map((d) => store.days[d].combo).filter((c) => c && c.res && c.res !== 'V');
  let streak = 0; for (let i = done.length - 1; i >= 0 && done[i].res === 'W'; i--) streak++;
  let best = 0, run = 0; for (const c of done) { run = c.res === 'W' ? run + 1 : 0; best = Math.max(best, run); }
  const lists = (key) => { const L = ds.map((d) => store.days[d][key]).filter((x) => x && x.done); return { days: L.length, hits: L.reduce((s, x) => s + x.hits, 0), exp: r3(L.reduce((s, x) => s + x.exp, 0)) }; };
  const cstat = (ck) => { const D = ds.map((d) => store.days[d][ck]).filter((c) => c && c.res && c.res !== 'V'); let st = 0; for (let i = D.length - 1; i >= 0 && D[i].res === 'W'; i--) st++; return { days: D.length, won: D.filter((c) => c.res === 'W').length, exp: r3(D.reduce((s, c) => s + c.p, 0)), streak: st }; };
  store.sum = { combo: { days: done.length, won: done.filter((c) => c.res === 'W').length, exp: r3(done.reduce((s, c) => s + c.p, 0)), streak, best }, combo2: cstat('combo2'), combo3: cstat('combo3'), cmbA: cstat('cmbA'), cmbB: cstat('cmbB'), cmbC: cstat('cmbC'), h4orta: cstat('h4orta'), h4yuksek: cstat('h4yuksek'), h4kg: cstat('h4kg'), guclu: (() => { const G = ds.map((d) => store.days[d].guclu).filter((g) => g?.n); return { days: G.length, n: G.reduce((a, g) => a + g.n, 0), hits: G.reduce((a, g) => a + g.hits, 0), exp: r3(G.reduce((a, g) => a + g.exp, 0)) }; })(), ...Object.fromEntries(LIST_KEYS.map((k) => [k, lists(k)])) };
  store.ozet = summarize(store.days, LIST_KEYS);
  { const C = ds.flatMap((d) => store.days[d].t2 || []).filter((c) => c.res && c.res !== 'V'), I = ds.flatMap((d) => store.days[d].deger?.items || []).filter((l) => l.res === 'W' || l.res === 'L');
    store.sum.t2 = { n: C.length, won: C.filter((c) => c.res === 'W').length, exp: r3(C.reduce((a, c) => a + c.p, 0)), ret: r3(C.reduce((a, c) => a + (c.res === 'W' ? c.odds : 0), 0)) };
    { const C3 = ds.flatMap((d) => store.days[d].t3 || []).filter((c) => c.res && c.res !== 'V'), sm = (L) => ({ n: L.length, won: L.filter((c) => c.res === 'W').length, exp: r3(L.reduce((a, c) => a + c.p, 0)), ret: r3(L.reduce((a, c) => a + (c.res === 'W' ? c.odds : 0), 0)) });
      store.sum.t3 = { ...sm(C3), genel: sm(C3.filter((c) => c.tur === 'genel')), kg: sm(C3.filter((c) => c.tur === 'kg')) }; }
    { const CH = ds.flatMap((d) => store.days[d].hs || []).filter((c) => c.res && c.res !== 'V'), hsm = (L) => ({ n: L.length, won: L.filter((c) => c.res === 'W').length, exp: r3(L.reduce((a, c) => a + c.p, 0)), ret: r3(L.reduce((a, c) => a + (c.res === 'W' ? c.odds : 0), 0)) }), per = {};
      for (const t of ['ms4', 'g4', 'y60', 'y100', 'y300', 'm60', 'm100', 'm300', 'az60', 'az100', 'az300', 'azm60', 'azm100', 'azm300']) per[t] = hsm(CH.filter((c) => c.tur === t)); store.sum.hs = { ...hsm(CH), ...per };
      store.sum.gs = Object.fromEntries(['g6', 'kk2', 'kkhh'].map((k) => { const L = ds.map((d) => store.days[d].gs?.[k]).filter((x) => x?.done); return [k, { days: L.length, hits: L.reduce((a, x) => a + x.hits, 0), exp: r3(L.reduce((a, x) => a + x.exp, 0)) }]; }));
      store.sum.hsAyak = (() => { const L = ds.flatMap((d) => (store.days[d].hs || []).flatMap((c) => c.legs)).filter((l) => l.res === 'W' || l.res === 'L'); return { n: L.length, won: L.filter((l) => l.res === 'W').length, exp: r3(L.reduce((a, l) => a + l.p, 0)) }; })(); }
    store.sum.deger = { n: I.length, won: I.filter((l) => l.res === 'W').length, exp: r3(I.reduce((a, l) => a + l.pa, 0)), ret: r3(I.reduce((a, l) => a + (l.res === 'W' ? l.odd : 0), 0)), ev: r3(I.reduce((a, l) => a + l.ev, 0) / Math.max(1, I.length)) }; }
  // 15 gunluk seriler (banko ve Teyitli 2'li): seri bitince yenisi baslar, kapananlarin ozeti saklanir
  { const ds2 = Object.keys(store.days).sort();
    seriGuncelle(store, 'combo', today, bankoGun(store.days, today, 'combo'), ds2.find((d) => store.days[d].combo));
    seriGuncelle(store, 't2', today, t2Gun(store.days, today), ds2.find((d) => store.days[d].t2?.length), true);
    seriGuncelle(store, 't3', today, t2Gun(store.days, today, 't3'), ds2.find((d) => store.days[d].t3?.length) || today, true); }
  store.cal = Object.fromEntries(Object.entries(mcal).map(([k, o]) => [k, { n: o.n, on: !!o.knots, w: o.knots ? r3(o.n / (o.n + 3000)) : 0 }]));
  store.updated = NOW.toISOString();
  // DENETCI ROBOT (ECC "santa-method" + "canary-watch"): her turda kurulan her seyi bagimsiz kurallarla denetler ve sistemin
  // sagligini olcer. Sonuc telefonda "Sistem sagligi" kartinda gorunur; hata varsa nedeni yazar (or. 5 Aralik'taki MBS hatasi
  // gibi bir sorun ayni gun yakalanir). Kurallar: kupon tekrari, celisen secim, hikaye celiskisi, oran mantigi, eksik sonuc,
  // teyitli 2'li kurulamamasi, ogrenme motoru tazeligi, bulten ve eslesme sayilari.
  { const K = [], add = (ad, durum, deger, not = '') => K.push({ ad, durum, deger, not }), hr = new Date(now + 3 * 36e5).getUTCHours();
    const CK = ['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg'], allLegs = Object.values(day).flatMap((v) => v?.legs || (Array.isArray(v) ? v.flatMap((c) => c.legs || []) : []));
    add('iddaa bülteni', iddaa.length > 30 ? 'iyi' : iddaa.length ? 'uyari' : 'hata', `${iddaa.length} maç`);
    const pairsN = matches.filter((m) => m.io && Date.parse(m.t) > now).length; add('Eşleşen maç (başlamamış)', pairsN >= 10 ? 'iyi' : pairsN || !iddaa.length ? 'uyari' : 'hata', `${pairsN} maç`, pairsN ? '' : 'iddaa bülteni ile maç verisi eşleşmiyor');
    if (!early) { const lists = LIST_KEYS.filter((k) => day[k]).length, cps = CK.filter((k) => day[k]).length;
      add('Bugünün listeleri', lists >= 20 ? 'iyi' : lists >= 10 ? 'uyari' : 'hata', `${lists}/${LIST_KEYS.length}`, day.eksik ? `eksik: ${Object.keys(day.eksik).join(', ')}` : '');
      const CK6 = H4_OFF ? CK.filter((k) => !/^h4/.test(k)) : CK, cps6 = CK6.filter((k) => day[k]).length; add('Bugünün kuponları', cps6 >= CK6.length - 2 ? 'iyi' : cps6 >= 3 ? 'uyari' : 'hata', `${cps6}/${CK6.length}`); }
    { const seen = new Map(); let dup = 0; for (const k of CK) for (const l of day[k]?.legs || []) { if (seen.has(l.id)) dup++; seen.set(l.id, k); } for (const c of [...(day.t2 || []), ...(day.t3 || [])]) for (const l of c.legs) { if (seen.has(l.id)) dup++; seen.set(l.id, 't'); } add('Kuponlarda aynı maç', dup ? 'hata' : 'iyi', dup ? `${dup} tekrar` : 'yok'); }
    { let bad = 0; const byM = new Map(); for (const [k, v] of Object.entries(day)) if (v?.legs && !/^hf/.test(k)) for (const l of v.legs) (byM.get(l.id) || byM.set(l.id, []).get(l.id)).push(l.mk);
      for (const L of byM.values()) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i] && L[j] && !compatMk(L[i], L[j])) bad++;
      add('Çelişen seçim', bad ? 'uyari' : 'iyi', bad ? `${bad} çift` : 'yok', 'aynı maçta birlikte tutamayacak iki seçim'); }
    { let bad = 0; for (const k of CK) for (const l of day[k]?.legs || []) { const x = day.story?.[l.id]; if (x && pickHit(l.mk, ...x) === false) bad++; } add('Kupon-skor hikâyesi', bad ? 'uyari' : 'iyi', bad ? `${bad} seçim` : 'uyumlu'); }
    { let bad = 0; for (const k of ['h4orta', 'h4yuksek', 'h4kg']) { const c = new Map(); for (const l of day[k]?.legs || []) c.set(l.lg, (c.get(l.lg) || 0) + 1); if (Math.max(0, ...c.values()) > 2) bad++; }
      add("4'lü kupon lig dağılımı", bad ? 'uyari' : 'iyi', bad ? `${bad} kuponda aynı ligden 3+ maç` : 'dengeli', 'aynı ligin aynı günkü maçları birlikte şaşabilir'); }
    { const bad = allLegs.filter((l) => l.odd != null && (l.odd < 1.01 || l.odd > 200)).length; add('Oran mantığı', bad ? 'hata' : 'iyi', bad ? `${bad} şüpheli oran` : 'normal'); }
    { const late = allLegs.filter((l) => !l.res && !/^fdx\|/.test(String(l.id)) && now - Date.parse(l.t) > 4 * 36e5).length; add('Sonuç gecikmesi', late > 10 ? 'uyari' : 'iyi', late ? `${late} seçimin sonucu 4 saattir yok` : 'yok'); }
    if (!early && hr >= 14) { const n = (day.t2 || []).length, ok = T2DBG?.gecti || 0; add("Teyitli 2'li", n ? 'iyi' : ok >= 2 ? 'hata' : 'iyi', n ? `${n} kupon` : ok >= 2 ? `${ok} uygun aday var ama kupon kurulmadı` : 'uygun aday yok', T2DBG ? Object.entries(T2DBG).map(([k, v]) => `${k} ${v}`).join(' · ') : ''); }
    add('Öğrenme motoru', OG?.d === today ? 'iyi' : 'uyari', OG?.d || 'yok', OG?.defter?.at?.(-1)?.degisim?.length ? `bugün: ${OG.defter.at(-1).degisim.join(', ')}` : '');
    { const fresh = matches.filter((m) => istDay(m.t) === today && m.pc).length; add('Dünya piyasası verisi', 'iyi', `${fresh} maç`, fresh ? '' : 'bugün eşleşme yok; değer radarı boş kalabilir'); }
    const worst = K.some((x) => x.durum === 'hata') ? 'hata' : K.some((x) => x.durum === 'uyari') ? 'uyari' : 'iyi';
    store.saglik = { at: NOW.toISOString(), durum: worst, kontroller: K, gecmis: [...(store.saglik?.gecmis || []), [NOW.toISOString().slice(0, 16), worst]].slice(-24) };
    if (worst !== 'iyi') console.log('gunluk: denetci', worst, JSON.stringify(K.filter((x) => x.durum !== 'iyi'))); }
  writeJson('f/gunluk.json', store);
  // TEYITLI 2'LI BILDIRIM DOSYASI (f/t2.json, ~1 KB): telefon arka planda 15 dakikada bir bu kucuk dosyaya bakar; yeni kupon
  // cikinca (ilk maci baslamadiysa) bildirim gosterir. Kimlik gun#sira oldugu icin ayni kupon iki kez bildirilmez.
  { const list = []; for (const d of [istDay(new Date(now - 864e5).toISOString()), today]) for (const [tk, n] of [['t2', 2], ['t3', 3]]) (store.days[d]?.[tk] || []).forEach((c, i) => { const t0 = Math.min(...c.legs.map((l) => Date.parse(l.t)));
      if (t0 > now) list.push({ id: tk === 't2' ? `${d}#${i}` : `${d}#3${c.tur === 'kg' ? 'k' : 'g'}${i}`, n, tur: tk === 't3' ? (c.tur === 'kg' ? "Teyitli 3'lü KG" : "Teyitli 3'lü") : "Teyitli 2'li", at: c.at, odds: c.odds, p: c.p, t: new Date(t0).toISOString(), legs: c.legs.map((l) => ({ h: l.h, a: l.a, label: l.label, odd: l.odd, t: l.t, ln: l.ln || null })) }); });
    writeJson('f/t2.json', { v: 1, at: NOW.toISOString(), list }); }
  console.log('gunluk ozet:', JSON.stringify(store.sum), 'kalibrasyon:', JSON.stringify(store.cal));
  // telefona giden mac listesi (f/gun.json): iddaa'da olan maclar 'io' ve sade oranlarla isaretlenir (baslamis maclar dahil,
  // bultenden dustukten sonra da son bilinen hali). skor / iyskor yalnizca iddaa'da skor bahsi ACIKSA vardir.
  // skor tahmini (iddaa maclari): mac oncesi her turda yeniden hesaplanir, mac baslayinca son hali dondurulur (karne icin)
  for (const m of matches) {
    const h = hist.ev[m.id]; if (!h) continue;
    if (m.st === 'pre') { try { const fz0 = day.story?.[m.id], sk = skFor(m, m.od || h.od) || (fz0 ? scoreDist(m.od || h.od, leagues[m.lg]?.f ?? 0.443, 4) : null); if (sk) { const fz = fz0;   // dondurulmus hikaye varsa skor her durumda ondan gosterilir
      if (fz) { const S = { ft: [...sk.ft], ht: [...sk.ht] }, fk = `${fz[0]}-${fz[1]}`, hk = `${fz[2]}-${fz[3]}`, all = scoreDist(m.od || h.od, leagues[m.lg]?.f ?? 0.443, 40), pick = (L, A, k) => [A.find((x) => x[0] === k) || [k, null, null], ...L.filter((x) => x[0] !== k)].slice(0, L.length);
        sk.ft = pick(S.ft, all.ft, fk); sk.ht = pick(S.ht, all.ht, hk); }
      h.sk = sk; } } catch { /* oran eksik */ } }
    if (h.sk) m.sk = h.sk;
    // robot konseyi (gosterim): iddaa, istatistik modeli, dunya piyasasi ve ortak karar
    if (m.st === 'pre' && (m.od || h.od)) { try { const od = m.od || h.od, P0 = mp0(od, leagues[m.lg]?.f ?? 0.443), kon = {};
      for (const k of Object.keys(KON)) if (P0[k] != null) { const b = h.q?.[QKEY[k]] ?? null, c = h.pc?.p?.[k] ?? null, w = KONS?.W?.[k]; kon[k] = [r3(P0[k]), b == null ? null : r3(b), c == null ? null : r3(c), r3(w ? konseyP(w, P0[k], b, c) : P0[k])]; }
      if (Object.keys(kon).length) { m.kon = kon; h.kon = kon; } } catch { /* yok */ } }
    if (!m.kon && m.st !== 'pre' && hist.ev[m.id]?.kon) m.kon = hist.ev[m.id].kon;   // mac basladiktan sonra da son karar gosterilir (Futbol ekrani)
    // oran izi ozeti (bilgi): acilis->kapanis izi benzeyen arsiv maclarinda en belirgin sapmalar. Tahmine katilmasi motorun sinavina bagli.
    if (izI && m.st === 'pre' && h.od0 && (m.od || h.od)) { try { const od = m.od || h.od, nb = izNear(izI, izVec(h.od0, od)); if (nb && nb.neff >= 30) {
      const P0 = mp0(od, leagues[m.lg]?.f ?? 0.443), lab = { 'U2.5': '2,5 Üst', 'A2.5': '2,5 Alt', 'U3.5': '3,5 Üst', 'U1.5': '1,5 Üst', KGV: 'KG Var', KGY: 'KG Yok', 'IU0.5': 'İY 0,5 Üst', 'IA0.5': 'İY 0,5 Alt', IYKG: 'İY KG Var', 1: 'MS 1', X: 'MS 0', 2: 'MS 2' };
      for (const k of Object.keys(P0)) if (/^HF[0-2]{2}$/.test(k)) lab[k] = `İY/MS ${k[2]}/${k[3]}`;
      const d = Object.entries(lab).map(([k, L]) => { const p = P0[k], fr = p == null ? null : izFreq(izI, nb, (a, b, c, e) => pickHit(izKey(k), a, b, c, e)); return fr ? [L, r3(fr.f), r3(p)] : null; }).filter(Boolean)
        .sort((x, y) => Math.abs(y[1] - y[2]) - Math.abs(x[1] - x[2])).slice(0, 3);
      const S = {}; let t = 0; for (let k = 0; k < nb.i.length; k++) { const o = nb.i[k] * 4, key = `${izI.Y[o]}-${izI.Y[o + 1]}`; S[key] = (S[key] || 0) + nb.w[k]; t += nb.w[k]; }
      const top = Object.entries(S).sort((x, y) => y[1] - x[1])[0];
      m.iz = { n: Math.round(nb.neff), d, sk: top ? [top[0], r3(top[1] / t)] : null, on: !!IZS };
    } } catch { /* iz yok */ } }
  }
  // skor karnesi: son 30 gun, en olasi skor ve ilk 3 skor ne siklikla tuttu, olasiliklara gore beklenen
  const SK = { log: (hist.sklog ||= {}) };   // kayit f/oran.json'da (buyuk), ozet f/gunluk.json'da (telefon)
  for (const [id, h] of Object.entries(hist.ev)) { if (!h.sk || SK.log[id]) continue; const r = res(id); if (!r) continue;
    const fs = `${r[0]}-${r[1]}`, hs = r[2] != null ? `${r[2]}-${r[3]}` : null;
    SK.log[id] = { t: h.t, f1: h.sk.ft[0][0] === fs ? 1 : 0, f3: h.sk.ft.slice(0, 3).some((x) => x[0] === fs) ? 1 : 0, p1: h.sk.ft[0][1], p3: r3(h.sk.ft.slice(0, 3).reduce((a, x) => a + x[1], 0)),
      ...(hs ? { h1: h.sk.ht[0][0] === hs ? 1 : 0, q1: h.sk.ht[0][1] } : {}) }; }
  for (const [id, l] of Object.entries(SK.log)) if (now - Date.parse(l.t) > 30 * 864e5) delete SK.log[id];
  { const L = Object.values(SK.log), H = L.filter((l) => l.h1 != null), sum = (A, k) => A.reduce((a, l) => a + l[k], 0);
    store.skor = { n: L.length, f1: sum(L, 'f1'), e1: r3(sum(L, 'p1')), f3: sum(L, 'f3'), e3: r3(sum(L, 'p3')), nh: H.length, h1: sum(H, 'h1'), eh: r3(sum(H, 'q1')) }; }
  writeJson('f/oran.json', hist); writeJson('f/gunluk.json', store);
  for (const m of matches) delete m.wo;   // ESPN ham oranlari telefona gitmez
  for (const m of matches) {
    const h = hist.ev[m.id], od = m.od || h?.od; if (!od) continue;
    m.io = m.io || h?.io; m.mbs = h?.mbs ?? null;
    m.od = { ms: od.ms, ...(od.ou?.['2.5'] ? { ou: { '2.5': od.ou['2.5'] } } : {}), kg: od.kg, ...(od.skor ? { skor: od.skor } : {}), ...(od.iyskor ? { iyskor: od.iyskor } : {}) };
  }
  for (let i = matches.length - 1; i >= 0; i--) if (matches[i].fdx) matches.splice(i, 1);   // ESPN disi maclar f/gun.json'a yazilmaz (listelerdeki secimler kendi bilgisini tasir)
}
