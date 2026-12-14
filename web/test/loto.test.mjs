import assert from 'node:assert/strict';
import { GAMES, validate, addDraw, analyze, kolon, tutan, pTutan, beklenenTutan } from '../src/loto.js';
// dogrulama
assert.equal(validate('on', Array.from({ length: 22 }, (_, i) => i * 3 + 1).join(' '), '2026-12-14').ok, true);
assert.match(validate('on', '1 2 3', '2026-12-14').hata, /22 sayı/);
assert.match(validate('on', Array.from({ length: 22 }, (_, i) => i + 60).join(' '), '2026-12-14').hata, /1–80/);
assert.match(validate('on', Array.from({ length: 22 }, () => 5).join(' '), '2026-12-14').hata, /iki kez/);
assert.equal(validate('sans', '3 9 17 22 30 + 7', '2026-12-10').draw.b, 7);
assert.match(validate('sans', '3 9 17 22 30 15', '2026-12-10').hata, /Artı topu/);
assert.match(validate('super', '1 2 3 4 5 61', '2026-12-11').hata, /1–60/);
assert.match(validate('sayisal', '1 2 3 4 5 6', '14.12.2026').hata, /Tarih/);
// sira ve ayni tarih degisimi
let L = addDraw([], validate('super', '1 2 3 4 5 6', '2026-12-04').draw); L = addDraw(L, validate('super', '7 8 9 10 11 12', '2026-12-11').draw); L = addDraw(L, validate('super', '2 3 4 5 6 7', '2026-12-11').draw);
assert.equal(L.length, 2); assert.equal(L[0].d, '2026-12-11'); assert.deepEqual(L[0].n, [2, 3, 4, 5, 6, 7]);
// rastgele veri uzerinde: ki-kare p degeri ~uniform, "rastgele" sonucu cogunlukla dogru
let s = 12345; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = (g, n) => Array.from({ length: n }, (_, i) => { const G = GAMES[g], a = new Set(); while (a.size < G.K) a.add(1 + Math.floor(rnd() * G.N)); return { d: `2026-01-${String(i + 1).padStart(2, '0')}`, n: [...a].sort((x, y) => x - y) }; });
for (const g of ['on', 'sayisal', 'super', 'sans']) { let ok = 0, T = 300; for (let t = 0; t < T; t++) if (analyze(g, sim(g, 20)).rastgele) ok++; assert.ok(ok / T > 0.9 && ok / T < 0.99, `${g} rastgele orani ${ok / T}`); }
// hileli (her cekilis ayni sayilar) veri: test "rastgele degil" demeli
const fake = Array.from({ length: 20 }, (_, i) => ({ d: `2026-02-${String(i + 1).padStart(2, '0')}`, n: Array.from({ length: 22 }, (_, j) => j + 1) }));
assert.equal(analyze('on', fake).rastgele, false);
// yetersiz veri
assert.equal(analyze('on', sim('on', 2)).yetersiz, true);
// kolon: dogru boyut, aralik, tekil, deterministik
for (const g of ['on', 'sayisal', 'super', 'sans']) { const an = analyze(g, sim(g, 20)), k = kolon(g, an, 1); assert.equal(k.n.length, GAMES[g].kolon); assert.equal(new Set(k.n).size, GAMES[g].kolon); assert.ok(k.n.every((x) => x >= 1 && x <= GAMES[g].N)); assert.deepEqual(kolon(g, an, 1), k); }
// tutan ve olasilik
assert.deepEqual(tutan('on', { n: [1, 2, 3], bonus: null }, { n: [2, 3, 9] }), { k: 2, b: false });
assert.equal(beklenenTutan('on'), 2.75);
const sum = Array.from({ length: 11 }, (_, k) => pTutan('on', k)).reduce((a, b) => a + b, 0); assert.ok(Math.abs(sum - 1) < 1e-9);
console.log('loto.test OK');
