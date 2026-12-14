import assert from 'node:assert/strict';
import { parseLatest, lotoVeri } from '../../tools/lotoveri.mjs';
const nums = [1, 2, 3, 6, 10, 14, 16, 17, 18, 20, 25, 39, 40, 53, 54, 57, 58, 59, 60, 62, 69, 79];
// duzen 1: her sayi ayri etiket
let h = `<h2>Çekiliş No: 99</h2><div>11 Aralık 2026 Cuma</div><ul>${nums.map((n) => `<li><span class="ball">${n}</span></li>`).join('')}</ul><p>10 bilen kişi sayısı: 1</p>`;
let r = parseLatest(h, 'on'); assert.deepEqual(r.draw, { d: '2026-12-11', n: nums }, JSON.stringify(r));
// duzen 2: tek satirda bosluklu
r = parseLatest(`<div>04 Aralık 2026</div><div>${nums.join(' ')}</div>`, 'on'); assert.equal(r.draw.d, '2026-12-04');
// yanlis veri (80 ustu) kaydedilmez
r = parseLatest(`<div>11 Aralık 2026</div>${[...nums.slice(0, 21), 83].map((n) => `<i>${n}</i>`).join('')}`, 'on'); assert.ok(!r.draw && r.ozet);
// eksik sayi kaydedilmez
r = parseLatest(`<div>11 Aralık 2026</div>${nums.slice(0, 20).map((n) => `<i>${n}</i>`).join('')}`, 'on'); assert.ok(!r.draw);
// sans topu: 5 + arti
r = parseLatest(`<div>10 Aralık 2026</div><b>3</b><b>9</b><b>17</b><b>22</b><b>30</b><b>7</b>`, 'sans'); assert.deepEqual(r.draw, { d: '2026-12-10', n: [3, 9, 17, 22, 30], b: 7 });
// sayisal: cekilis no sayisi ve tarih sonrasi
r = parseLatest(`<div>Çekiliş 99</div><div>13 Aralık 2026</div><p>5</p><p>12</p><p>33</p><p>41</p><p>67</p><p>88</p>`, 'sayisal'); assert.equal(r.draw.n.length, 6);
// birikim: ayni cekilis iki kez eklenmez, yeni eklenir
const store = {}; const io = { readJson: (f) => store[f] || null, writeJson: (f, v) => { store[f] = v; }, NOW: new Date('2026-12-14T10:00:00Z') };
const page = (d) => `<div>${d}</div>${nums.map((n) => `<i>${n}</i>`).join('')}`;
assert.equal(await lotoVeri({ ...io, fetchText: async (u) => (u.includes('on-numara') ? page('11 Aralık 2026') : '<p>bos</p>') }), 1);
assert.equal(await lotoVeri({ ...io, fetchText: async (u) => (u.includes('on-numara') ? page('11 Aralık 2026') : '<p>bos</p>') }), 0);
assert.equal(await lotoVeri({ ...io, fetchText: async (u) => (u.includes('on-numara') ? page('14 Aralık 2026') : '<p>bos</p>') }), 1);
assert.equal(store['f/loto.json'].g.on.length, 2); assert.equal(store['f/loto.json'].g.on[0].d, '2026-12-14');
console.log('lotoveri.test OK');
