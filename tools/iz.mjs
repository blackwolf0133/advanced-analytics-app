// Oran izi: acilis -> kapanis oran hareketi benzer olan gecmis maclarda ne oldu?
//
// Arsiv: football-data.co.uk, 22 lig x 10 sezon. Her mac icin Bet365 ACILIS (mactan gunler once toplanan) ve KAPANIS oranlari
// (1X2 ve 2,5 alt/ust), mac sonu ve ilk yari skoru. Oranlar marji temizlenip olasiliga cevrilir.
// Arama: bir macin iddaa'da ilk gorulen (acilis) ve son (kapanis) oranlari ayni bicime cevrilir; arsivde izi en cok benzeyen
// maclar (en yakin komsular) bulunur ve onlarda her bahsin (3,5 ust, IY/MS, KG, ilk yari golu, tam skor...) ne siklikla
// tuttugu sayilir. Kullanici ornegindeki "acilis 2,20 kapanis 2,10 olan 10 macin 9'u 3,5 ust" fikrinin istatistiksel hali budur:
// tek tek ayni oran yerine izi yakin olan yuzlerce mac, uzakliga gore agirliklandirilir.
// Bu sikliklarin tahmine ne kadar katilacagi ogrenme motorunda (ogren.mjs) gecmis iddaa maclariyla sinanarak ogrenilir;
// piyasa olasiligini gecemeyen bahis grubunda iz kullanilmaz.
import { powerFair } from './benzer.mjs';
import { fair } from '../web/src/oran.js';

const LG = ['E0', 'E1', 'E2', 'E3', 'EC', 'SC0', 'SC1', 'SC2', 'SC3', 'D1', 'D2', 'I1', 'I2', 'SP1', 'SP2', 'F1', 'F2', 'N1', 'B1', 'P1', 'T1', 'G1'];
const SS = ['1718', '1819', '1920', '2021', '2122', '2223', '2324', '2425', '2526', '2627'];
const csv = (t) => { const L = t.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean), H = L[0].split(','); return L.slice(1).map((l) => { const v = l.split(','), o = {}; H.forEach((h, i) => (o[h] = v[i])); return o; }); };
export const COLS = ['h0', 'a0', 'o0', 'h1', 'a1', 'o1', 'fh', 'fa', 'hh', 'ha'];

/** Haftalik: arsivi indirip f/iz.json'a yazar (olasiliklar binde, eksik deger -1). */
export async function izArchive({ get, readJson, writeJson, NOW }) {
  const old = readJson('f/iz.json', null);
  if (old && NOW - Date.parse(old.updated) < 6.5 * 864e5) return;
  const rows = [];
  for (const lg of LG) for (const s of SS) {
    let R; try { R = csv(await get(`https://www.football-data.co.uk/mmz4281/${s}/${lg}.csv`, { json: false, tries: 1 })); } catch { continue; }
    for (const m of R) {
      const fh = +m.FTHG, fa = +m.FTAG; if (m.FTHG === '' || m.FTHG == null || isNaN(fh) || isNaN(fa)) continue;
      const o0 = ['B365H', 'B365D', 'B365A'].map((k) => +m[k]), o1 = ['B365CH', 'B365CD', 'B365CA'].map((k) => +m[k]);
      if (!o0.every((x) => x > 1) || !o1.every((x) => x > 1)) continue;
      const p0 = powerFair(o0), p1 = powerFair(o1), u0 = [+m['B365>2.5'], +m['B365<2.5']], u1 = [+m['B365C>2.5'], +m['B365C<2.5']];
      const q0 = u0.every((x) => x > 1) ? powerFair(u0)[0] : -1, q1 = u1.every((x) => x > 1) ? powerFair(u1)[0] : -1;
      const hh = m.HTHG === '' || m.HTHG == null || isNaN(+m.HTHG) ? -1 : +m.HTHG, ha = m.HTAG === '' || m.HTAG == null || isNaN(+m.HTAG) ? -1 : +m.HTAG;
      const k = (x) => (x < 0 ? -1 : Math.round(x * 1000));
      rows.push([k(p0[0]), k(p0[2]), k(q0), k(p1[0]), k(p1[2]), k(q1), fh, fa, hh, ha]);
    }
  }
  if (rows.length < 20000) { console.warn('iz: az mac', rows.length); return; }
  writeJson('f/iz.json', { v: 1, updated: NOW.toISOString(), cols: COLS, n: rows.length, rows });
  console.log(`iz: ${rows.length} mac (acilis+kapanis)`);
}

/** iddaa acilis (ilk gorulen) ve son oranlarindan iz vektoru: [h0, a0, o0, h1, a1, o1] (olasilik, 0-1; eksik -1). */
export function izVec(od0, od) {
  const ms = (o) => (o?.ms?.length === 3 && o.ms.every((x) => x > 1) ? fair(o.ms) : null), ou = (o) => { const u = o?.ou?.['2.5']; return u?.length === 2 && u.every((x) => x > 1) ? fair(u)[1] : -1; };
  const a = ms(od0), b = ms(od); if (!a || !b) return null;
  return [a[0], a[2], ou(od0), b[0], b[2], ou(od)];
}

/** Arsivi hizli aramaya hazirlar. */
export function izIndex(J) {
  if (!J?.rows?.length) return null; const n = J.rows.length, X = new Float32Array(n * 6), Y = new Int8Array(n * 4);
  J.rows.forEach((r, i) => { for (let j = 0; j < 6; j++) X[i * 6 + j] = r[j] < 0 ? -1 : r[j] / 1000; for (let j = 0; j < 4; j++) Y[i * 4 + j] = r[6 + j]; });
  return { n, X, Y };
}

/** En yakin K komsu (gauss agirlikli). Alt/ust izi olmayanlarda yalniz 1X2 boyutlari kullanilir. Donus: { i: [...], w: [...], neff }. */
export function izNear(I, v, K = 150) {
  if (!I || !v) return null; const useO = v[2] >= 0 && v[5] >= 0, best = [];
  // hareket (kapanis - acilis) ayrica agirliklandirilir: ayni kapanisa farkli yonden gelen maclar ayrilsin
  const W = [1, 1, 0.8, 1, 1, 0.8], M = 1.5;
  for (let i = 0; i < I.n; i++) {
    const o = i * 6; let d = 0;
    for (let j = 0; j < 6; j++) { if ((j === 2 || j === 5) && !useO) continue; const x = I.X[o + j]; if (x < 0) { d = 1e9; break; } d += W[j] * (x - v[j]) ** 2; }
    if (d >= 1e9) continue;
    d += M * ((I.X[o + 3] - I.X[o] - (v[3] - v[0])) ** 2 + (I.X[o + 4] - I.X[o + 1] - (v[4] - v[1])) ** 2);
    if (best.length < K) { best.push([d, i]); if (best.length === K) best.sort((a, b) => a[0] - b[0]); }
    else if (d < best[K - 1][0]) { let k = K - 1; while (k > 0 && best[k - 1][0] > d) { best[k] = best[k - 1]; k--; } best[k] = [d, i]; }
  }
  if (best.length < K) best.sort((a, b) => a[0] - b[0]);
  if (!best.length) return null;
  const h2 = Math.max(1e-6, best[Math.floor(best.length / 2)][0]), w = best.map(([d]) => Math.exp(-d / (2 * h2)));
  const sw = w.reduce((a, b) => a + b, 0), sw2 = w.reduce((a, b) => a + b * b, 0);
  return { i: best.map((b) => b[1]), w, neff: (sw * sw) / sw2 };
}

/** Komsularda bir bahsin tutma sikligi: hit(fh, fa, hh, ha) true/false/null (null: karar yok, or. ilk yari skoru eksik). */
export function izFreq(I, nb, hit) {
  let s = 0, t = 0, s2 = 0;
  for (let k = 0; k < nb.i.length; k++) { const o = nb.i[k] * 4, hh = I.Y[o + 2], ha = I.Y[o + 3], r = hit(I.Y[o], I.Y[o + 1], hh < 0 ? null : hh, ha < 0 ? null : ha); if (r == null) continue; const w = nb.w[k]; t += w; s2 += w * w; if (r) s += w; }
  return t ? { f: s / t, neff: (t * t) / s2 } : null;
}

/** Bahis anahtari -> grup (her grubun izden ne kadar alacagi ayri ogrenilir). */
export function izGroup(k) {
  if (/^HF[0-2]{2}$/.test(k)) return 'iyms';
  if (/^C[0-2](U|A)\d\.5$|^C[0-2]K[GY]$|^C[UA]K[GY]\d\.5$/.test(k)) return 'birlesik';
  if (/^I[AU]\d\.5$|^IU05$|^IU15$|^IYKG$/.test(k)) return 'ilkyari';
  if (/^KG[VY]$/.test(k)) return 'kg';
  if (/^[AU]\d\.5$|^G6$|^KK2$|^KK(EH|HE|HH)$/.test(k)) return 'gol';
  if (/^(1|2|X|1X|X2|12)$/.test(k)) return 'sonuc';
  return null;   // yardimci alanlar (or. IU05m, U35d: piyasa/model paylari) bahis degildir
}
/** Piyasa olasiligi p ile iz sikligi f'nin birlesimi: m buyudukce piyasa, neff buyudukce iz agir basar. */
export const izBlend = (p, f, neff, m) => (Number.isFinite(m) ? (neff * f + m * p) / (neff + m) : p);
