// ESPN tablosundaki mac oncesi oranlar (ikinci dunya orani kaynagi): yeni ve eski bicim, amerikan -> ondalik.
import test from 'node:test';
import assert from 'node:assert/strict';
import { espnOdds, amDec, parseEvents } from '../src/espn.js';

test('amerikan oran', () => { assert.equal(amDec('+120'), 2.2); assert.equal(amDec('-150'), 1.667); assert.equal(amDec('EVEN'), 2); assert.equal(amDec('abc'), null); assert.equal(amDec(50), null); });
test('yeni bicim', () => {
  const o = espnOdds([{ provider: { name: 'ESPN BET' }, moneyline: { home: { close: { odds: '+110' } }, away: { close: { odds: '+250' } }, draw: { close: { odds: '+240' } } }, total: { over: { close: { line: 'o2.5', odds: '-125' } }, under: { close: { line: 'u2.5', odds: '+105' } } } }]);
  assert.deepEqual(o, { src: 'ESPN BET', ms: [2.1, 3.4, 3.5], ou: { 2.5: [2.05, 1.8] } });
});
test('eski bicim ve eksik veri', () => {
  assert.deepEqual(espnOdds([{ provider: { name: 'DraftKings' }, homeTeamOdds: { moneyLine: -150 }, awayTeamOdds: { moneyLine: 400 }, drawOdds: { moneyLine: 280 } }]).ms, [1.667, 3.8, 5]);
  assert.equal(espnOdds([{ provider: { name: 'x' } }]), null); assert.equal(espnOdds(undefined), null); assert.equal(espnOdds([null, { provider: null, moneyline: null, total: null }]), null); assert.deepEqual(espnOdds([null, { homeTeamOdds: { moneyLine: 120 }, awayTeamOdds: { moneyLine: 200 }, drawOdds: { moneyLine: 230 } }]).ms, [2.2, 3.3, 3]);
});
test('parseEvents yalnizca baslamamis macta oran ekler', () => {
  const ev = (state) => ({ id: '1', date: '2026-12-09T20:00Z', status: { type: { state, name: 'STATUS_SCHEDULED' } }, competitions: [{ competitors: [{ homeAway: 'home', team: { id: 1, displayName: 'A' }, score: '0' }, { homeAway: 'away', team: { id: 2, displayName: 'B' }, score: '0' }],
    odds: [{ provider: { name: 'DraftKings' }, homeTeamOdds: { moneyLine: 120 }, awayTeamOdds: { moneyLine: 200 }, drawOdds: { moneyLine: 230 } }] }] });
  assert.deepEqual(parseEvents({ events: [ev('pre')] }, 'eng.1', '20261209')[0].wo.ms, [2.2, 3.3, 3]);
  assert.equal(parseEvents({ events: [ev('in')] }, 'eng.1', '20261209')[0].wo, undefined);
});
