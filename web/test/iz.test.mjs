// Oran izi: grup eslemesi, en yakin komsular ve siklik.
import test from 'node:test'; import assert from 'node:assert';
import { izIndex, izNear, izFreq, izGroup, izBlend } from '../../tools/iz.mjs';
test('yardimci alanlar bahis sayilmaz', () => {
  for (const k of ['IU05m', 'U35d', 'lt', 'xg']) assert.strictEqual(izGroup(k), null, k);
  assert.strictEqual(izGroup('U3.5'), 'gol'); assert.strictEqual(izGroup('HF21'), 'iyms'); assert.strictEqual(izGroup('C1KG'), 'birlesik'); assert.strictEqual(izGroup('X'), 'sonuc');
});
test('izi benzeyen maclar bulunur ve siklik onlardan hesaplanir', () => {
  // iki kume: ev sahibi favori ve acilistan kapanisa dusen (golcu, 4-1), dengeli (0-0)
  const rows = []; for (let i = 0; i < 300; i++) rows.push([600, 150, 600, 650, 120, 640, 4, 1, 2, 0], [350, 330, 420, 340, 340, 410, 0, 0, 0, 0]);
  const I = izIndex({ rows }), nb = izNear(I, [0.6, 0.15, 0.6, 0.65, 0.12, 0.64], 100);
  const f = izFreq(I, nb, (a, b) => a + b > 3.5); assert.ok(f.f > 0.95 && f.neff > 50, JSON.stringify(f));
  assert.strictEqual(izFreq(I, nb, (a, b, c, d) => (c == null ? null : c + d >= 1)).f, 1);
});
test('karisim: m sonsuzsa piyasa, m kucukse iz agir basar', () => {
  assert.strictEqual(izBlend(0.3, 0.9, 100, Infinity), 0.3); assert.ok(izBlend(0.3, 0.9, 100, 10) > 0.8);
});
