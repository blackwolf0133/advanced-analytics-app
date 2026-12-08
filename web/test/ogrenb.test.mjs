// Basketbol ogrenme motoru: sentetik verilerle aile sapmasi, model kabul/ret ve ihtimal hesabi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { learnB, pOf, modelOn, samples, famB } from '../../tools/ogrenb.mjs';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const odds = (p, m = 1.06) => [1 / (p * m), 1 / ((1 - p) * m)];
/** n mac: gercek ev kazanma ihtimali pt, iddaa pm = pt * bias (ev favorisinde), model ev sahibine +hb ekler. */
function make(n, { bias = 1, hb = 0.08, seed = 1 } = {}) {
  const r = rng(seed), H = {};
  for (let i = 0; i < n; i++) {
    const pt = 0.25 + 0.6 * r(), pm = Math.min(0.95, pt >= 0.5 ? pt * bias : pt), y = r() < pt;
    const day = String(1 + Math.floor((i / n) * 28)).padStart(2, '0');
    H['g' + i] = { t: `2026-11-${day}T20:00:00Z`, lg: 'nba', h: 'H' + i, a: 'A' + i, neu: 0, ms: odds(pm), q: { ph: Math.min(0.97, pm + hb) }, sc: y ? [100, 90] : [90, 100] };
  }
  return H;
}

test('aile adlari', () => {
  assert.equal(famB('1', 0.7), 'msEvFav'); assert.equal(famB('2', 0.7), 'msDepFav'); assert.equal(famB('1', 0.3), null);
  assert.equal(famB('H1-4.5', 0.5), 'hndEv'); assert.equal(famB('U217.5', 0.5), 'topU'); assert.equal(famB('IU83.5', 0.5), null);
});

test('iddaa dogru, model ev sahibine fazla veriyor: model reddedilir, sapma kabul edilmez', () => {
  const O = learnB(make(1500, { seed: 3 }), '2026-12-08');
  assert.equal(O.n, 1500);
  assert.equal(O.model.ms.kabul, false); assert.equal(O.model.ms.w, 0);
  assert.ok(!O.aile.msEvFav?.kabul, JSON.stringify(O.aile.msEvFav));
  assert.ok(O.ev.model > O.ev.iddaa + 0.05, 'model ev egilimi olculur');
  assert.equal(modelOn(O, '1'), false);
  assert.equal(pOf(O, '1', 0.7, 0.85), 0.7);   // model karismaz
  assert.ok(O.bulgular.some((b) => /Ev sahibi eğilimi/.test(b)));
});

test('iddaa ev favorisini fazla gosteriyor: aile sapmasi kabul edilir ve ihtimal duser', () => {
  const O = learnB(make(3000, { bias: 1.12, seed: 7 }), '2026-12-08');
  assert.equal(O.aile.msEvFav.kabul, true, JSON.stringify(O.aile.msEvFav));
  assert.ok(O.aile.msEvFav.r < 0.95);
  assert.ok(pOf(O, '1', 0.8, null) < 0.77);
  assert.equal(pOf(O, '2', 0.8, null), 0.8);   // deplasman favorisi etkilenmez (ornek yok)
});

test('az veri: karar yok, bulgu kayit yeni', () => {
  const O = learnB(make(40), '2026-12-08');
  assert.equal(O.model.ms.kabul, false); assert.ok(/yeni başladı/.test(O.bulgular[0]));
  assert.equal(pOf(null, '1', 0.66, 0.8), 0.66);
});

test('ornekler: handikap ve toplam', () => {
  const S = samples({ t: 'x', ms: [1.5, 2.6], hcp: [-4.5, 1.9, 1.9], tot: [210.5, 1.9, 1.9], q: { ph: 0.7, ph1: 0.55, pu: 0.4 }, sc: [110, 100] });
  const by = Object.fromEntries(S.map((s) => [s.fam, s]));
  assert.equal(by.msEvFav.y, 1); assert.equal(by.hndEv.y, 1); assert.equal(by.hndDep.y, 0); assert.equal(by.topU.y, 0); assert.equal(by.topA.y, 1);
  assert.ok(Math.abs(by.hndDep.q - 0.45) < 1e-9 && Math.abs(by.topA.q - 0.6) < 1e-9);
});
