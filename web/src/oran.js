// Iddaa bulteni (Turkiye'de yasal butun bahis sitelerinde ayni olan resmi oranlar): ayristirma, marj temizleme,
// oranlardan gol beklentisi cikarma ve ESPN maclariyla eslestirme. Veri hatti ve telefon ortak kullanir.
export const IDDAA = 'https://sportsbookv2.iddaa.com/sportsbook/events?st=1&type=0&version=0';
export const IDDAA_COMP = 'https://sportsbookv2.iddaa.com/sportsbook/competitions';
export const IDDAA_EVENT = (id) => `https://sportsbookv2.iddaa.com/sportsbook/event/${id}`;   // tek macin butun pazarlari (or. iki yarida KG)

export const MK = {   // tip_alttip -> kisa ad ; secenek adlari sirasiyla
  '1_1': ['ms', ['1', '0', '2']], '2_92': ['cs', ['1 ve 0', '1 ve 2', '0 ve 2']], '2_89': ['kg', ['Var', 'Yok']], '2_4': ['tg', ['0-1 gol', '2-3 gol', '4-5 gol', '6+ gol']],
  '2_720': ['iykg', ['Var', 'Yok']], '2_821': ['y2kg', ['Var', 'Yok']], '2_866': ['kk2', ['Evet / Evet', 'Evet / Hayır', 'Hayır / Evet', 'Hayır / Hayır']], '2_88': ['iy', ['1', '0', '2']], '2_90': ['iyms', ['1/1', '1/0', '1/2', '0/1', '0/0', '0/2', '2/1', '2/0', '2/2']],
  '2_7': ['msou', ['1 ve Alt', '0 ve Alt', '2 ve Alt', '1 ve Üst', '0 ve Üst', '2 ve Üst']], '2_698': ['mskg', ['1 ve Var', '1 ve Yok', '0 ve Var', '0 ve Yok', '2 ve Var', '2 ve Yok']], '2_700': ['oukg', ['Alt ve Var', 'Üst ve Var', 'Alt ve Yok', 'Üst ve Yok']],
  '2_101': ['ou', ['Alt', 'Üst']], '2_60': ['iou', ['Alt', 'Üst']], '2_603': ['hou', ['Alt', 'Üst']], '2_604': ['aou', ['Alt', 'Üst']], '2_722': ['hiou', ['Alt', 'Üst']], '2_723': ['aiou', ['Alt', 'Üst']],
};
const LINE = new Set(['msou', 'oukg', 'ou', 'iou', 'hou', 'aou', 'hiou', 'aiou', 'hcp', 'tot', 'h1t', 'h1h', 'qt']);
// basketbol (uzatmalar dahil): mac sonucu, ev sahibine gore handikap, toplam sayi
export const MK_BASKET = { '1_2': ['ms', ['1', '2']], '2_113': ['hcp', ['1', '2']], '2_114': ['tot', ['Alt', 'Üst']],
  '2_116': ['h1t', ['Alt', 'Üst']], '2_115': ['h1h', ['1', '2']], '2_777': ['qt', ['Alt', 'Üst']] };   // ilk yari toplam, ilk yari handikap, ceyrek toplam ('ceyrek|cizgi')
export const IDDAA_BASKET = 'https://sportsbookv2.iddaa.com/sportsbook/events?st=2&type=0&version=0';
/** Bulten olayini sade bicime cevirir (olay listesi ya da tek mac detayi): { io, d (ISO), h, a, lg, mbs, od: { ms:[..], ou:{ '2.5': [alt, ust] }, ... }, mb: { pazar: mbs } } */
export function parseIddaa(ev, comps = new Map(), map = MK) {
  const od = {}, mb = {};
  for (const m of ev.m || []) {
    const id = `${m.t}_${m.st}`;
    // skor pazarlari degisken secenekli: Mac Skoru (2_86) ve Ilk Yari Skoru (2_717); "h:a" -> oran
    if (map === MK && (id === '2_86' || id === '2_717') && m.s !== 0) { const o = Object.fromEntries((m.o || []).filter((x) => x.odd > 1 && /^\d+:\d+$/.test(String(x.n).trim())).map((x) => [String(x.n).trim(), x.odd])); if (Object.keys(o).length) { od[id === '2_86' ? 'skor' : 'iyskor'] = o; mb[id === '2_86' ? 'skor' : 'iyskor'] = m.mbc ?? ev.mbc; } continue; }
    const def = map[id]; if (!def || m.s === 0) continue;
    const [k, names] = def, by = new Map((m.o || []).map((o) => [String(o.n).trim(), o.odd]));
    const vals = names.map((n) => by.get(n));
    if (vals.some((v) => !(v > 1))) continue;
    if (LINE.has(k)) { (od[k] ||= {})[String(m.sov)] = vals; mb[`${k}${m.sov}`] = m.mbc ?? ev.mbc; }
    else { od[k] = vals; mb[k] = m.mbc ?? ev.mbc; }
  }
  return { io: ev.i, d: new Date(ev.d * 1000).toISOString(), h: ev.hn, a: ev.an, lg: comps.get(ev.ci) || '', mbs: ev.mbc ?? 3, od, mb };
}

/* ---------------- marj temizleme ---------------- */
/**
 * Marji temizlenmis olasiliklar. Us yontemi (sum (1/o)^k = 1) uzak ihtimallerin (or. 6+ gol) fazla fiyatlanmasini duzeltir;
 * iki secenekli pazarlarda us ve oransal yontemin ortalamasi alinir (bultende 1. yari KG gibi pazarlarda marj %20'yi bulabiliyor;
 * Kasim 2026 bulteninde 223 macin ortalamasi gercek orana en yakin bu karisimla cikti). Gercek sonuclar biriktikce ayrica kalibre edilir.
 */
export function fair(odds) {
  const q = odds.map((o) => 1 / o), s = q.reduce((a, b) => a + b, 0); if (!(s > 0)) return null;
  if (s <= 1) return q.map((x) => x / s);
  if (odds.length === 2) { const pw = power(q), pr = q.map((x) => x / s); return pw.map((x, i) => (x + pr[i]) / 2); }
  return power(q);
}
function power(q) {
  let lo = 1, hi = 4;
  for (let i = 0; i < 50; i++) { const k = (lo + hi) / 2, t = q.reduce((a, b) => a + b ** k, 0); if (t > 1) lo = k; else hi = k; }
  const k = (lo + hi) / 2, p = q.map((x) => x ** k), t = p.reduce((a, b) => a + b, 0); return p.map((x) => x / t);
}
export const margin = (odds) => odds.reduce((a, o) => a + 1 / o, 0) - 1;
const pLE = (l, k) => { let t = Math.exp(-l), s = 0; for (let i = 0; i <= k; i++) { s += t; t *= l / (i + 1); } return s; };
/** Alt/Ust cizgisinden (or. 2.5 alt olasiligi) Poisson ortalamasi. */
export function lambdaFromLine(line, pUnder) {
  const k = Math.floor(Number(line)); if (!(pUnder > 0 && pUnder < 1)) return null;
  let lo = 0.001, hi = 12; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (pLE(m, k) > pUnder) lo = m; else hi = m; } return (lo + hi) / 2;
}
/** Birden fazla cizgi varsa dengeli olana (alt/ust ~%50) en cok agirlik verilerek ortalama. */
function lambdaOf(lines) {
  if (!lines) return null; let s = 0, w = 0;
  for (const [ln, v] of Object.entries(lines)) { const f = fair(v); if (!f) continue; const l = lambdaFromLine(ln, f[0]); if (l == null) continue; const wt = 0.05 + f[0] * f[1]; s += l * wt; w += wt; }
  return w ? s / w : null;
}
const pois = (l) => { const a = [Math.exp(-l)]; for (let k = 1; k < 13; k++) a.push((a[k - 1] * l) / k); return a; };
/** Toplam gol ortalamasini 1X2 olasiliklarina gore ev/deplasman diye boler (goalmodel / penaltyblog yontemi, Poisson). */
export function splitLambda(lt, ph, pa) {
  let lo = 0.02, hi = 0.98;
  for (let it = 0; it < 40; it++) {
    const r = (lo + hi) / 2, A = pois(lt * r), B = pois(lt * (1 - r)); let d = 0;
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) if (i !== j) d += (i > j ? 1 : -1) * A[i] * B[j];
    if (d < ph - pa) lo = r; else hi = r;
  }
  const r = (lo + hi) / 2; return [lt * r, lt * (1 - r)];
}
const logit = (p) => Math.log(Math.min(0.999, Math.max(0.001, p)) / (1 - Math.min(0.999, Math.max(0.001, p))));
const expit = (z) => 1 / (1 + Math.exp(-z));
/**
 * Oranlardan pazar olasiliklari (marji temizlenmis): 1X2, cifte sans, KG, alt/ust, 6+ gol, iki yarida KG.
 * 6+ gol ve iki yarida KG iki yoldan hesaplanip birlestirilir:
 *  - dogrudan: bultendeki "Toplam Gol 6+" ve "1. ve 2. Yarida KG" oranlari
 *  - cizgilerden: alt/ust cizgilerinden toplam gol ortalamasi, 1X2'den takimlara bolunur, ligin ilk yari gol payiyla yarilara (Poisson).
 *    Bu yol 41.373 maclik arsivde (football-data, Pinnacle kapanis oranlari, 22 lig, 2021-2026) olculdu ve kalibre cikti.
 * f: ligin ilk yari gol payi (yoksa 0,443).
 */
export function marketProbs(od, f = 0.443) {
  const P = {};
  if (od.ms) { const g = fair(od.ms); P['1'] = g[0]; P.X = g[1]; P['2'] = g[2]; P['1X'] = g[0] + g[1]; P['12'] = g[0] + g[2]; P.X2 = g[1] + g[2]; }
  if (od.kg) { const g = fair(od.kg); P.KGV = g[0]; P.KGY = g[1]; }
  if (od.ou) for (const [ln, v] of Object.entries(od.ou)) { const g = fair(v); P[`A${ln}`] = g[0]; P[`U${ln}`] = g[1]; }
  if (od.iou) for (const [ln, v] of Object.entries(od.iou)) { const g = fair(v); P[`IA${ln}`] = g[0]; P[`IU${ln}`] = g[1]; }
  const sc = (l) => 1 - Math.exp(-Math.max(0.02, l));
  // cizgilerden turetilen
  const lt = lambdaOf(od.ou);
  if (lt != null) {
    P.lt = lt; const G = pois(lt); P.G6d = 1 - G.slice(0, 6).reduce((a, b) => a + b, 0); P.U35d = 1 - G.slice(0, 4).reduce((a, b) => a + b, 0);
    if (od.ms) {
      const [lh, la] = splitLambda(lt, P['1'], P['2']); P.xg = [lh, la];
      const a1 = sc(lh * f) * sc(la * f), a2 = sc(lh * (1 - f)) * sc(la * (1 - f));   // 1. yarida KG, 2. yarida KG (yarilar bagimsiz)
      P.KK2d = a1 * a2; P.KKEHd = a1 * (1 - a2); P.KKHEd = (1 - a1) * a2; P.KKHHd = (1 - a1) * (1 - a2); P.KGVd = sc(lh) * sc(la);
    }
  }
  // dogrudan pazarlar
  if (od.tg) { const g = fair(od.tg); P.G6m = g[3]; P.tg = g; }
  if (od.kk2) { P.KK2m = fair(od.kk2)[0]; if (od.kk2.length === 4 && od.kk2.every((x) => x > 1)) { const g = fair(od.kk2); P.KKEHm = g[1]; P.KKHEm = g[2]; P.KKHHm = g[3]; } }
  else {
    const lh = lambdaOf(od.hou), la = lambdaOf(od.aou), lh1 = lambdaOf(od.hiou), la1 = lambdaOf(od.aiou);
    const p1 = od.iykg ? fair(od.iykg)[0] : lh1 != null && la1 != null ? sc(lh1) * sc(la1) : null;
    let p2 = od.y2kg ? fair(od.y2kg)[0] : null;
    if (p2 == null && lh != null && la != null && lh1 != null && la1 != null) p2 = sc(lh - lh1) * sc(la - la1);
    if (p1 != null && p2 != null) P.KK2m = p1 * p2;
  }
  const mix = (a, b) => (a != null && b != null ? expit((logit(a) + logit(b)) / 2) : a ?? b ?? null);
  P.G6 = mix(P.G6m, P.G6d); P.KK2 = mix(P.KK2m, P.KK2d); for (const k of ['KKEH', 'KKHE', 'KKHH']) P[k] = mix(P[k + 'm'], P[k + 'd']);
  // ilk yari: KG var, 0,5 ust, 1,5 ust (dogrudan pazar + gol beklentisinin ilk yari payindan)
  if (od.iykg) P.IYKGm = fair(od.iykg)[0];
  if (od.iou?.['0.5']) P.IU05m = fair(od.iou['0.5'])[1];
  if (od.iou?.['1.5']) P.IU15m = fair(od.iou['1.5'])[1];
  if (P.xg) { const [lh, la] = P.xg, l1 = (lh + la) * f; P.IYKGd = sc(lh * f) * sc(la * f); P.IU05d = 1 - Math.exp(-l1); P.IU15d = 1 - Math.exp(-l1) * (1 + l1); }
  // ilk yari / mac sonu (IY/MS): dogrudan pazar + yarilara bolunmus gol beklentisinden (Poisson, iki yari bagimsiz)
  if (od.iyms?.every((x) => x > 1)) fair(od.iyms).forEach((p, i) => { P[`HF${HF[i]}m`] = p; });
  if (P.xg) { const d = htft(P.xg[0], P.xg[1], f); HF.forEach((k, i) => { P[`HF${k}d`] = d[i]; }); }
  for (const k of HF) P[`HF${k}`] = mix(P[`HF${k}m`], P[`HF${k}d`]);
  // birlesik pazarlar: MS + 2,5/3,5 Alt-Ust (2_7), MS + KG (2_698), 2,5 Alt-Ust + KG (2_700)
  for (const L of ['2.5', '3.5']) { const v = od.msou?.[L]; if (v?.every((x) => x > 1)) { const g = fair(v); ['1', '0', '2'].forEach((r, i) => { P[`C${r}A${L}m`] = g[i]; P[`C${r}U${L}m`] = g[3 + i]; }); } }
  if (od.mskg?.every((x) => x > 1)) { const g = fair(od.mskg); ['1', '0', '2'].forEach((r, i) => { P[`C${r}KGm`] = g[2 * i]; P[`C${r}KYm`] = g[2 * i + 1]; }); }
  if (od.oukg?.['2.5']?.every((x) => x > 1)) { const g = fair(od.oukg['2.5']); P['CAKG2.5m'] = g[0]; P['CUKG2.5m'] = g[1]; P['CAKY2.5m'] = g[2]; P['CUKY2.5m'] = g[3]; }
  if (P.xg) { const J = joint(P.xg[0], P.xg[1]); for (const k of CMB) P[k + 'd'] = J[k]; }
  for (const k of CMB) P[k] = mix(P[k + 'm'], P[k + 'd']);
  P.IYKG = mix(P.IYKGm, P.IYKGd); P.IU05 = mix(P.IU05m, P.IU05d); P.IU15 = mix(P.IU15m, P.IU15d);
  if (P['U3.5'] == null && P.U35d != null) P['U3.5'] = P.U35d;
  if (P.KGV == null && P.KGVd != null) P.KGV = P.KGVd;
  return P;
}

/* ---------------- ESPN ile eslestirme ---------------- */
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', é: 'e', è: 'e', á: 'a', à: 'a', ã: 'a', â: 'a', í: 'i', ó: 'o', õ: 'o', ú: 'u', ñ: 'n', ø: 'o', å: 'a', ä: 'a', ë: 'e', ï: 'i', ć: 'c', č: 'c', ž: 'z', š: 's', ł: 'l', ș: 's', ț: 't', ý: 'y', ř: 'r' };
const STOP = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'fk', 'sk', 'cd', 'club', 'de', 'the', 'and', 'ca', 'cs', 'as', 'ss', 'us', 'sv', 'if', 'bk', 'ik', 'fs', 'kv', 'rc', 'cr', 'se', 'ec', 'sd', 'ud', 'rcd', 'real', 'city', 'united', 'utd', 'town', 'spor', 'kulubu', 'jk', 'nk', 'hnk', 'gnk', 'pfc', 'fsv', 'vfl', 'vfb', 'tsv', 'bv', 'al', 'el', 'la', 'le', 'calcio', 'football', 'futbol', 'atletico', 'sporting', 'deportivo', 'club', 'cp']);
export function normName(s) {
  return String(s || '').toLowerCase().replace(/[çğıöşüéèáàãâíóõúñøåäëïćčžšłșțýř]/g, (c) => TR[c] || c).replace(/&/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const toks = (s) => normName(s).split(' ').filter((t) => t && !STOP.has(t));
const bigr = (s) => { const t = normName(s).replace(/ /g, ''), b = new Set(); for (let i = 0; i < t.length - 1; i++) b.add(t.slice(i, i + 2)); return b; };
/** Iki takim adi benzerligi 0..1 (kelime ortakligi, kisaltma/on ek ve harf ikilileri). */
export function nameSim(a, b) {
  const na = normName(a), nb = normName(b); if (!na || !nb) return 0; if (na === nb) return 1;
  const ta = toks(a), tb = toks(b);
  let tok = 0;
  if (ta.length && tb.length) {
    let hit = 0; for (const x of ta) if (tb.some((y) => y === x || (x.length >= 4 && y.length >= 4 && (y.startsWith(x) || x.startsWith(y))))) hit++;
    tok = hit / Math.min(ta.length, tb.length) * (0.7 + 0.3 * hit / Math.max(ta.length, tb.length));
  }
  const A = bigr(a), B = bigr(b); let c = 0; for (const x of A) if (B.has(x)) c++; const dice = A.size + B.size ? (2 * c) / (A.size + B.size) : 0;
  const youth = (s) => (/\bu(17|18|19|20|21|23)\b|\bii\b|\bb\b|reserves?|women|kadin|\bw\b/.test(normName(s)) ? 1 : 0);
  const pen = youth(a) !== youth(b) ? 0.5 : 1;
  return Math.max(tok, dice) * pen;
}
/** Iddaa olaylarini ESPN maclarina baglar (baslama saati +-20 dk ve iki takim adi). Donus: Map(espnId -> iddaa olayi). */
export function matchEvents(espn, iddaa) {
  const out = new Map(), used = new Set(), byT = new Map();
  for (const e of iddaa) { const k = Math.round(Date.parse(e.d) / 6e5); for (let j = -2; j <= 2; j++) { (byT.get(k + j) || byT.set(k + j, []).get(k + j)).push(e); } }
  const cands = [];
  for (const m of espn) {
    const k = Math.round(Date.parse(m.t) / 6e5);
    for (const e of byT.get(k) || []) {
      const sh = nameSim(m.h, e.h), sa = nameSim(m.a, e.a), s = sh + sa;
      if ((sh >= 0.5 && sa >= 0.5) || (Math.max(sh, sa) >= 0.85 && Math.min(sh, sa) >= 0.3)) cands.push([s, m.id, e]);
    }
  }
  cands.sort((x, y) => y[0] - x[0]);
  for (const [, id, e] of cands) { if (out.has(id) || used.has(e.io)) continue; out.set(id, e); used.add(e.io); }
  return out;
}

/**
 * "Benzer oranli gecmis maclar" (veri hattinin f/benzer.json tablosu): oranlar olasiliga cevrilir, ayni olasilik dilimindeki
 * gecmis maclarin sonuclari toplanir. Az mac varsa komsu dilimler eklenir (en az `min` mac).
 */
export function benzerOf(B, od, min = 200) {
  if (!B) return null; const out = {};
  const grow = (T, keys) => { let n = 0; const acc = []; for (const ks of keys) { for (const k of ks) { const c = T[k]; if (c) { acc.push(c); n += c.n; } } if (n >= min) break; } return n ? acc : null; };
  if (od.ms?.every((x) => x > 1)) {
    const p = fair(od.ms), h = Math.round(p[0] / B.step), a = Math.round(p[2] / B.step), rings = [];
    for (let r = 0; r <= 3; r++) { const ks = []; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) ks.push(`${h + i}|${a + j}`); rings.push(ks); }
    const acc = grow(B.ms, rings);
    if (acc) { const n = acc.reduce((s, c) => s + c.n, 0), r = [0, 1, 2].map((i) => acc.reduce((s, c) => s + c.r[i], 0) / n), sc = {}; for (const c of acc) for (const [k, v] of Object.entries(c.s)) sc[k] = (sc[k] || 0) + v;
      out.ms = { n, r, p, top: Object.entries(sc).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => [k, v / n]) }; }
  }
  const o = od.ou?.['2.5'];
  if (o?.every((x) => x > 1)) {
    const pu = fair([o[1], o[0]])[0], k = Math.round(pu / B.ostep), rings = [[String(k)]]; for (let r = 1; r <= 3; r++) rings.push([String(k - r), String(k + r)]);
    const acc = grow(B.ou, rings);
    if (acc) { const n = acc.reduce((s, c) => s + c.n, 0), f = (x) => acc.reduce((s, c) => s + c[x], 0) / n; out.ou = { n, pu, o25: f('o25'), o35: f('o35'), u15: f('u15'), kg: f('kg') }; }
  }
  return out.ms || out.ou ? out : null;
}

/** IY/MS secenekleri (iddaa sirasiyla): ilk hane ilk yari, ikinci hane mac sonu; 0 = beraberlik. */
export const HF = ['11', '10', '12', '01', '00', '02', '21', '20', '22'];
const res3 = (h, a) => (h > a ? '1' : h === a ? '0' : '2');
export const hfHit = (k, h, a, h1, a1) => res3(h1, a1) + res3(h, a) === k;
/** Gol beklentisinden IY/MS olasiliklari: ilk yari payi f, iki yari bagimsiz Poisson. */
export function htft(lh, la, f = 0.443, N = 8) {
  const po = (l) => { const o = [Math.exp(-l)]; for (let i = 1; i <= N; i++) o.push((o[i - 1] * l) / i); return o; };
  const H1 = po(lh * f), A1 = po(la * f), H2 = po(lh * (1 - f)), A2 = po(la * (1 - f));
  // ikinci yari gol farki dagilimi
  const D2 = new Map(); for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const d = i - j; D2.set(d, (D2.get(d) || 0) + H2[i] * A2[j]); }
  const out = Object.fromEntries(HF.map((k) => [k, 0]));
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const p1 = H1[i] * A1[j], r1 = res3(i, j);
    for (const [d, p2] of D2) { const fd = i - j + d; out[r1 + (fd > 0 ? '1' : fd === 0 ? '0' : '2')] += p1 * p2; } }
  const s = Object.values(out).reduce((a, b) => a + b, 0); return HF.map((k) => out[k] / s);
}

/* ---------------- birlesik pazarlar ---------------- */
/**
 * C1U2.5 = MS 1 ve 2,5 Ust, C0A3.5 = MS X ve 3,5 Alt, C2KY = MS 2 ve KG Yok, CAKG2.5 = 2,5 Alt ve KG Var, CUKY2.5 = 2,5 Ust ve KG Yok.
 * iddaa: MS ve Alt/Ust (2_7, baremli: 1A 0A 2A 1U 0U 2U), MS ve KG (2_698: 1V 1Y 0V 0Y 2V 2Y), Alt/Ust ve KG (2_700: AV UV AY UY).
 */
const SIDES = ['1', '0', '2'];
export const CMB = [...['2.5', '3.5'].flatMap((L) => SIDES.flatMap((r) => [`C${r}U${L}`, `C${r}A${L}`])), ...SIDES.flatMap((r) => [`C${r}KG`, `C${r}KY`]), 'CUKG2.5', 'CAKG2.5', 'CUKY2.5', 'CAKY2.5'];
const RN = { 1: 'MS 1', 0: 'MS X', 2: 'MS 2' }, LN = (L) => L.replace('.', ',');
const parse = (k) => { let m;
  if ((m = k.match(/^C([102])([UA])([\d.]+)$/))) return { t: 'msou', r: m[1], ou: m[2], L: m[3] };
  if ((m = k.match(/^C([102])K([GY])$/))) return { t: 'mskg', r: m[1], kg: m[2] };
  if ((m = k.match(/^C([UA])K([GY])([\d.]+)$/))) return { t: 'oukg', ou: m[1], kg: m[2], L: m[3] };
  return null; };
export function cmbLabel(k) { const q = parse(k); if (!q) return k; const ou = (x, L) => `${LN(L)} ${x === 'U' ? 'Üst' : 'Alt'}`, kg = (x) => `KG ${x === 'G' ? 'Var' : 'Yok'}`;
  return q.t === 'msou' ? `${RN[q.r]} ve ${ou(q.ou, q.L)}` : q.t === 'mskg' ? `${RN[q.r]} ve ${kg(q.kg)}` : `${ou(q.ou, q.L)} ve ${kg(q.kg)}`; }
export function cmbHit(k, h, a) { const q = parse(k); if (!q) return null; const r = h > a ? '1' : h === a ? '0' : '2', T = h + a, both = h > 0 && a > 0;
  const ouOk = (x, L) => (x === 'U' ? T > +L : T < +L), kgOk = (x) => (x === 'G' ? both : !both);
  return q.t === 'msou' ? r === q.r && ouOk(q.ou, q.L) : q.t === 'mskg' ? r === q.r && kgOk(q.kg) : ouOk(q.ou, q.L) && kgOk(q.kg); }
/** iddaa orani. */
export function cmbOdd(k, od) { const q = parse(k); if (!q) return null; const i = SIDES.indexOf(q.r);
  if (q.t === 'msou') return od.msou?.[q.L]?.[(q.ou === 'U' ? 3 : 0) + i] ?? null;
  if (q.t === 'mskg') return od.mskg?.[2 * i + (q.kg === 'G' ? 0 : 1)] ?? null;
  return od.oukg?.[q.L]?.[{ AG: 0, UG: 1, AY: 2, UY: 3 }[q.ou + q.kg]] ?? null; }
export const cmbMbKey = (k) => { const q = parse(k); return !q ? k : q.t === 'msou' ? `msou${q.L}` : q.t === 'oukg' ? `oukg${q.L}` : 'mskg'; };
/** Gol beklentisinden (bagimsiz Poisson) birlesik olasiliklar. */
export function joint(lh, la, N = 10) {
  const po = (l) => { const o = [Math.exp(-l)]; for (let i = 1; i <= N; i++) o.push((o[i - 1] * l) / i); return o; };
  const H = po(lh), A = po(la), out = Object.fromEntries(CMB.map((k) => [k, 0])); let tot = 0;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const p = H[i] * A[j]; tot += p; for (const k of CMB) if (cmbHit(k, i, j)) out[k] += p; }
  for (const k of CMB) out[k] /= tot; return out;
}

/* ---------------- skor tahmini ---------------- */
/**
 * Gercekci skor dagilimi: (1) oranlardan cikan gol beklentisiyle Dixon-Coles duzeltmeli Poisson (0-0 ve 1-1 biraz artar,
 * 1-0 / 0-1 biraz azalir; futbolda olculen etki) ve (2) iddaa'nin kendi skor oranlari (marji temizlenmis), logit ortalamayla.
 * Ilk yari: gol beklentisinin ilk yari payi (f) ile Poisson + iddaa ilk yari skor oranlari. Donen: en olasi skorlar.
 */
const N_SC = 8;
const poisV = (l) => { const o = [Math.exp(-l)]; for (let i = 1; i <= N_SC; i++) o.push((o[i - 1] * l) / i); return o; };
function grid(lh, la, rho = 0) {
  const H = poisV(lh), A = poisV(la), g = {}; let s = 0;
  for (let i = 0; i <= N_SC; i++) for (let j = 0; j <= N_SC; j++) {
    let t = 1; if (rho) { if (i === 0 && j === 0) t = 1 - lh * la * rho; else if (i === 0 && j === 1) t = 1 + lh * rho; else if (i === 1 && j === 0) t = 1 + la * rho; else if (i === 1 && j === 1) t = 1 - rho; }
    const p = H[i] * A[j] * Math.max(0, t); g[`${i}:${j}`] = p; s += p; }
  for (const k in g) g[k] /= s; return g;
}
/** iddaa skor oranlarini (listede "diger" yok) modelin ayni skorlara verdigi toplam olasiliga gore power yontemiyle olasiliga cevirir. */
function marketScores(odds, model) {
  const ks = Object.keys(odds).filter((k) => odds[k] > 1 && model[k] != null); if (ks.length < 6) return null;
  const r = ks.map((k) => 1 / odds[k]), target = ks.reduce((s, k) => s + model[k], 0);
  let lo = 1, hi = 4; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (r.reduce((s, x) => s + x ** m, 0) > target) lo = m; else hi = m; }
  const k = (lo + hi) / 2; return Object.fromEntries(ks.map((x, i) => [x, r[i] ** k]));
}
function blendScores(model, mkt) {
  const out = { ...model }; if (mkt) for (const [k, p] of Object.entries(mkt)) { const a = Math.min(0.97, Math.max(0.001, model[k])), b = Math.min(0.97, Math.max(0.001, p)); out[k] = expit((logit(a) + logit(b)) / 2); }
  const s = Object.values(out).reduce((x, y) => x + y, 0); for (const k in out) out[k] /= s; return out;
}
/**
 * Skor tahmini ("hikaye"). Temel: her takimin TIPIK gol sayisi (skor dagiliminin takim bazinda medyani; or. 2,8 ve 0,9 gol
 * beklentisi -> 3-1, 1,2 ve 1,1 -> 1-1). Boylece skorlar maca gore cesitlenir ve beraberlik de cikar.
 * Sonra yalnizca NET taraflar zorunlu tutulur: bir taraf %50'nin ustundeyse sonuc o olur; 1,5 / 2,5 / 3,5 alt-ust ve KG'de
 * bir taraf %58'i gecerse skor o tarafa uyar (net bir bahisle celisen skor gosterilmez). Uymazsa kosullara uyan, tipik skora
 * en yakin (esitlikte en olasi) skor secilir; hic yoksa kosullar sirayla gevsetilir. Olasiliklar veri hattinda kalibre
 * edilmis degerlerdir (listelerle ayni sayilar); verilmeyenler skor dagilimindan hesaplanir. Ilk yari skoru mac skorunu asamaz.
 */
export const NET = 0.58;
/** Skor modeli ayarlari. Ogrenme motoru (tools/ogren.mjs) gecmisten ogrenip setScoreParams ile verir. net: mac sonu gol/KG net esigi,
 * netHt: ilk yari net esigi, win: sonucun skora zorunlu yansimasi icin esik, draw: beraberlik hucrelerinin carpani (gecmiste beraberlikler
 * oranlarin ima ettiginden sik cikar), drawBand: bu carpanin uygulandigi en buyuk |ev - deplasman| ima farki. */
export const SCORE = { net: NET, netHt: NET, win: 0.5, draw: 1 };
export function setScoreParams(p) { if (p) Object.assign(SCORE, p); }
const drawAdj = (D) => { if (!SCORE.draw || SCORE.draw === 1) return D; const O = {}; let t = 0; for (const [k, p] of Object.entries(D)) { const [i, j] = k.split(':'); O[k] = p * (i === j ? SCORE.draw : 1); t += O[k]; } for (const k in O) O[k] /= t; return O; };
const cells = (D) => Object.entries(D).map(([k, p]) => { const [i, j] = k.split(':').map(Number); return { k, i, j, p }; });
const median = (E, f) => { const m = new Map(); for (const e of E) m.set(f(e), (m.get(f(e)) || 0) + e.p); const tot = [...m.values()].reduce((a, b) => a + b, 0); let c = 0;
  for (const k of [...m.keys()].sort((a, b) => a - b)) { c += m.get(k); if (c >= tot / 2) return k; } return 0; };
export function probsOf(D) {
  const E = cells(D), sum = (f) => E.reduce((s, e) => s + (f(e) ? e.p : 0), 0);
  return { r: [sum((e) => e.i > e.j), sum((e) => e.i === e.j), sum((e) => e.i < e.j)], ou: Object.fromEntries([1.5, 2.5, 3.5].map((L) => [L, sum((e) => e.i + e.j > L)])), kg: sum((e) => e.i > 0 && e.j > 0) };
}
function pickNear(E, conds, ci, cj) {
  for (let n = conds.length; n >= 0; n--) {
    const ok = E.filter((e) => conds.slice(0, n).every((f) => f(e))); if (!ok.length) continue;
    return ok.sort((a, b) => Math.abs(a.i - ci) + Math.abs(a.j - cj) - (Math.abs(b.i - ci) + Math.abs(b.j - cj)) || b.p - a.p)[0].k;
  }
  return E.sort((a, b) => b.p - a.p)[0].k;
}
export function coherentScore(D, pr = null) {
  const E = cells(D), g = probsOf(D), r = pr?.r || g.r, ou = { ...g.ou, ...(pr?.ou || {}) }, kg = pr?.kg ?? g.kg;
  const ci = median(E, (e) => e.i), cj = median(E, (e) => e.j), conds = [];   // gevsetme sirasi: sondan basa (1,5 > KG > 3,5 > 2,5 > sonuc)
  const NT = SCORE.net, w = r.findIndex((x) => x > SCORE.win); if (w >= 0) conds.push((e) => (w === 0 ? e.i > e.j : w === 1 ? e.i === e.j : e.i < e.j));
  for (const L of [2.5, 3.5]) { if (ou[L] >= NT) conds.push((e) => e.i + e.j > L); else if (ou[L] <= 1 - NT) conds.push((e) => e.i + e.j < L); }
  if (kg >= NT) conds.push((e) => e.i > 0 && e.j > 0); else if (kg <= 1 - NT) conds.push((e) => !(e.i > 0 && e.j > 0));
  if (ou[1.5] >= NT) conds.push((e) => e.i + e.j > 1.5); else if (ou[1.5] <= 1 - NT) conds.push((e) => e.i + e.j < 1.5);
  return pickNear(E, conds, ci, cj);
}
export function coherentHT(D, fi, fj, hp = null) {
  const E = cells(D).filter((e) => e.i <= fi && e.j <= fj); if (!E.length) return '0:0';
  const tot = E.reduce((s, e) => s + e.p, 0), sum = (f) => E.reduce((s, e) => s + (f(e) ? e.p : 0), 0) / tot;
  const u05 = hp?.u05 ?? sum((e) => e.i + e.j >= 1), u15 = hp?.u15 ?? sum((e) => e.i + e.j >= 2), conds = [], NT = SCORE.netHt;
  if (u05 >= NT) conds.push((e) => e.i + e.j >= 1); else if (u05 <= 1 - NT) conds.push((e) => e.i + e.j === 0);
  if (u15 >= NT) conds.push((e) => e.i + e.j >= 2); else if (u15 <= 1 - NT) conds.push((e) => e.i + e.j <= 1);
  return pickNear(E, conds, median(E, (e) => e.i), median(E, (e) => e.j));
}
/** sides: olasiliklar { r: [p1, px, p2], ou: {2.5, 3.5}, kg, ht: { u05, u15 } } (istege bagli; veri hatti kalibre degerleri verir). */
/** Skor dagilimlari (mac sonu ve ilk yari): Dixon-Coles Poisson + iddaa skor oranlari. Ogrenme motoru da kullanir. */
export function scorePmf(od, f = 0.443) {
  const P = marketProbs(od, f); if (!P.xg) return null; const [lh, la] = P.xg;
  const ft = drawAdj(blendScores(grid(lh, la, -0.08), od.skor ? marketScores(od.skor, grid(lh, la, -0.08)) : null));
  const g1 = grid(lh * f, la * f, -0.05), ht = blendScores(g1, od.iyskor ? marketScores(od.iyskor, g1) : null);
  return { ft, ht, lh, la };
}
export function scoreDist(od, f = 0.443, top = 4, sides = null) {
  const S = scorePmf(od, f); if (!S) return null; const { ft, ht, lh, la } = S;
  const best = (D, n, odds, first) => { const E = Object.entries(D).sort((a, b) => b[1] - a[1]); if (first) E.sort((a, b) => (b[0] === first) - (a[0] === first));
    return E.slice(0, n).map(([k, p]) => [k.replace(':', '-'), Math.round(p * 1000) / 1000, odds?.[k] ?? null]); };
  const fk = coherentScore(ft, sides), [fi, fj] = fk.split(':').map(Number), hk = coherentHT(ht, fi, fj, sides?.ht);
  return { ft: best(ft, top, od.skor, fk), ht: best(ht, 3, od.iyskor, hk), xg: [Math.round(lh * 100) / 100, Math.round(la * 100) / 100], mk: !!od.skor };
}
