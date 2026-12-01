// Tutarlilik testleri: skor tahmini bahis taraflariyla uyumlu, celisen secimler taninir.
import test from 'node:test'; import assert from 'node:assert';
import { coherentScore, coherentHT, probsOf } from '../src/oran.js';
import { pickHit } from '../../tools/gunluk.mjs';

// Poisson skor dagilimi (lh, la gol beklentisi)
const pois = (l, n) => Math.exp(-l) * l ** n / [1, 1, 2, 6, 24, 120, 720, 5040, 40320][n];
const dist = (lh, la) => { const D = {}; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) D[`${i}:${j}`] = pois(lh, i) * pois(la, j); return D; };

test('skorlar maca gore cesitlenir: dengeli macta beraberlik, guclu favoride farkli galibiyet', () => {
  assert.strictEqual(coherentScore(dist(1.15, 1.05)), '1:1');
  const k = coherentScore(dist(2.8, 0.9)), [i, j] = k.split(':').map(Number); assert.ok(i >= 3 && i > j, k);
});
test('net taraf (%58+) zorunlu: 4+ gol cok olasiysa skor 4+ gol, KG var netse iki takim da atar', () => {
  const D = dist(3.0, 1.4); assert.ok(probsOf(D).ou[3.5] >= 0.58); const [i, j] = coherentScore(D).split(':').map(Number); assert.ok(i + j >= 4, `${i}-${j}`);
  const k = coherentScore(dist(1.5, 1.2), { r: [0.45, 0.27, 0.28], ou: { 2.5: 0.6 }, kg: 0.7 }), [a, b] = k.split(':').map(Number); assert.ok(a > 0 && b > 0 && a + b >= 3, k);
});
test('favori %50 ustundeyse skor favorinin galibiyeti', () => {
  const [i, j] = coherentScore(dist(1.3, 1.2), { r: [0.55, 0.25, 0.2] }).split(':').map(Number); assert.ok(i > j);
});
test('ilk yari skoru mac skorunu asmaz ve ilk yari 0,5 ust olasiysa gollu olur', () => {
  const H = dist(0.9, 0.5), k = coherentHT(H, 2, 0, { u05: 0.7 }), [i, j] = k.split(':').map(Number);
  assert.ok(i <= 2 && j === 0 && i + j >= 1, k);
  assert.strictEqual(coherentHT(H, 0, 0, { u05: 0.7 }), '0:0', 'mac 0-0 ise ilk yari da 0-0');
});
test('secim/skor uyumu: liste, birlesik ve IY/MS secimleri', () => {
  assert.strictEqual(pickHit('U3.5', 3, 1), true); assert.strictEqual(pickHit('U3.5', 2, 1), false);
  assert.strictEqual(pickHit('C1KY', 2, 0), true); assert.strictEqual(pickHit('C1KG', 2, 0), false);
  assert.strictEqual(pickHit('HF11', 2, 1, 1, 0), true); assert.strictEqual(pickHit('HF21', 2, 1, 1, 0), false);
  assert.strictEqual(pickHit('IU0.5', 1, 1, 0, 0), false); assert.strictEqual(pickHit('1X', 1, 1), true);
  assert.strictEqual(pickHit('IU05', 1, 1), null, 'ilk yari skoru yoksa karar verilmez');
});
