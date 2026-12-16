import assert from 'node:assert/strict';
import { marketProbs } from '../src/oran.js';
import { footState } from '../src/livekupon.js';
import { SPECIAL } from '../../tools/gunluk.mjs';
// iddaa "1. ve 2. Yarida KG": 4 sonuc; olasiliklar 1'e toplanir (piyasa ve model ayri ayri)
const od = { ms: [2.1, 3.3, 3.4], ou: { '2.5': [1.9, 1.9], '1.5': [1.3, 3.4], '3.5': [3, 1.35] }, kg: [1.8, 1.95], kk2: [9, 7, 5.5, 2.4] };
const P = marketProbs(od, 0.443);
assert.ok(Math.abs(P.KK2m + P.KKEHm + P.KKHEm + P.KKHHm - 1) < 1e-9);
assert.ok(Math.abs(P.KK2d + P.KKEHd + P.KKHEd + P.KKHHd - 1) < 1e-9);
for (const k of ['KK2', 'KKEH', 'KKHE', 'KKHH']) assert.ok(P[k] > 0 && P[k] < 1, k);
// sonuc fonksiyonlari: (ev, dep, iy ev, iy dep); 2. yari = mac - iy
const hit = (k, ...a) => SPECIAL[k].hit(...a);
assert.equal(hit('KK2', 2, 2, 1, 1), true);
assert.equal(hit('KKEH', 2, 2, 1, 1), false);   // IY 1-1 (var), 2Y 1-1 (var)
assert.equal(hit('KKEH', 2, 1, 1, 1), true);    // IY 1-1 (var), 2Y 1-0 (yok)
assert.equal(hit('KKHE', 2, 2, 2, 0), false);   // IY 2-0 (yok), 2Y 0-2 (yok)
assert.equal(hit('KKHH', 2, 2, 2, 0), true);
assert.equal(hit('KKHE', 2, 2, 1, 0), true);    // IY 1-0 (yok), 2Y 1-2 (var)
assert.equal(hit('KKHH', 0, 0, 0, 0), true);
// her sonuc icin tam bir secenek tutar
for (const [h, a, h1, a1] of [[0, 0, 0, 0], [2, 2, 1, 1], [3, 1, 1, 1], [1, 2, 0, 0], [4, 0, 2, 0], [2, 3, 1, 2]]) assert.equal(['KK2', 'KKEH', 'KKHE', 'KKHH'].filter((k) => hit(k, h, a, h1, a1)).length, 1);
// canli durum (devre arasindan sonra firstHalfOver = true)
const st = (mk, sc, ht, fin) => footState(mk, sc, ht, fin, true);
assert.equal(st('KKEH', [1, 1], [1, 1], false), 'ok');      // 2Y henuz 0-0: Evet/Hayir su an tutuyor
assert.equal(st('KKEH', [2, 2], [1, 1], false), 'lost');    // 2Y 1-1: KG var
assert.equal(st('KKEH', [2, 1], [1, 1], true), 'won');
assert.equal(st('KKHE', [1, 1], [1, 1], false), 'lost');    // IY KG var
assert.equal(st('KKHE', [2, 1], [1, 0], false), 'won');     // IY 1-0 (yok), 2Y 1-1 (var)
assert.equal(st('KKHH', [0, 0], [0, 0], true), 'won');
assert.equal(st('KKHH', [1, 1], [0, 0], true), 'lost');
console.log('kkvariants.test OK');
