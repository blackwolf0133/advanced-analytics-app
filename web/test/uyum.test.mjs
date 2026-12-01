// Tutarlilik testleri: skor tahmini bahis taraflariyla uyumlu, celisen secimler taninir.
import test from 'node:test'; import assert from 'node:assert';
import { coherentScore, coherentHT, sidesOf } from '../src/oran.js';
import { pickHit } from '../../tools/gunluk.mjs';

// Poisson skor dagilimi (lh, la gol beklentisi)
const pois = (l, n) => Math.exp(-l) * l ** n / [1, 1, 2, 6, 24, 120, 720, 5040, 40320][n];
const dist = (lh, la) => { const D = {}; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) D[`${i}:${j}`] = pois(lh, i) * pois(la, j); return D; };

test('golcu macta skor 4+ gol gosterir (tek tek en olasi skor 3 gol olsa da)', () => {
  const D = dist(3.0, 1.1), S = sidesOf(D); assert.ok(S.ou[3.5], 'bu macta 4+ gol daha olasi olmali');
  const mode = Object.entries(D).sort((a, b) => b[1] - a[1])[0][0]; const [mi, mj] = mode.split(':').map(Number); assert.ok(mi + mj <= 3, 'en olasi tekil skor 3 ve alti gol');
  const k = coherentScore(D), [i, j] = k.split(':').map(Number); assert.ok(i + j >= 4 && i > j, k);
});
test('kalibre taraflar verilince onlara uyar (ornegin KG var ve 2,5 ust)', () => {
  const D = dist(1.4, 1.1), k = coherentScore(D, { r: 0, ou: { 2.5: true }, kg: true }), [i, j] = k.split(':').map(Number);
  assert.ok(i > j && i + j >= 3 && j > 0, k);
});
test('ilk yari skoru mac skorunu asmaz ve ilk yari 0,5 ust olasiysa gollu olur', () => {
  const H = dist(0.9, 0.5), k = coherentHT(H, 2, 0, { u05: true }), [i, j] = k.split(':').map(Number);
  assert.ok(i <= 2 && j === 0 && i + j >= 1, k);
  assert.strictEqual(coherentHT(H, 0, 0, { u05: true }), '0:0', 'mac 0-0 ise ilk yari da 0-0');
});
test('secim/skor uyumu: liste, birlesik ve IY/MS secimleri', () => {
  assert.strictEqual(pickHit('U3.5', 3, 1), true); assert.strictEqual(pickHit('U3.5', 2, 1), false);
  assert.strictEqual(pickHit('C1KY', 2, 0), true); assert.strictEqual(pickHit('C1KG', 2, 0), false);
  assert.strictEqual(pickHit('HF11', 2, 1, 1, 0), true); assert.strictEqual(pickHit('HF21', 2, 1, 1, 0), false);
  assert.strictEqual(pickHit('IU0.5', 1, 1, 0, 0), false); assert.strictEqual(pickHit('1X', 1, 1), true);
  assert.strictEqual(pickHit('IU05', 1, 1), null, 'ilk yari skoru yoksa karar verilmez');
});
