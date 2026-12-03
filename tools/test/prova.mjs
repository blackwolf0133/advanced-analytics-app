// Kullanim: veri dalindaki f/*.json dosyalarini bir klasore koy, sonra: node tools/test/prova.mjs <klasor> [ISO zaman] [io:x:carpan]
// Veri hatti provasi: gercek veri dosyalari + iddaa bulteni (oran.json'daki oranlardan geri kurulur) ile gunluk() uctan uca calisir.
import fs from 'fs'; import path from 'path';
import { gunluk } from '../gunluk.mjs';
import { MK, IDDAA, IDDAA_COMP } from '../../web/src/oran.js';
const DIR = process.argv[2] || '/tmp/vd', NOW = new Date(process.argv[3] || '2026-12-04T07:30:00Z'), BUMP = process.argv[4] || null;   // BUMP: "io:mk:carpan" bir pazarin oranini yukselt
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f))); } catch { return d; } };
const writeJson = (f, v) => { const p = path.join(DIR, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v)); };
const G = readJson('f/gun.json'), H = readJson('f/oran.json'), ev = readJson('f/sezon.json').ev;
const LINE = new Set(['msou', 'oukg', 'ou', 'iou', 'hou', 'aou', 'hiou', 'aiou']);
const inv = Object.entries(MK).map(([id, [k, names]]) => ({ id, k, names }));
const bump = BUMP ? BUMP.split(':') : null;
const rawOf = (h, io, t) => { const m = []; for (const { id, k, names } of inv) { const [tt, st] = id.split('_'), v = h.od[k]; if (!v) continue;
    const put = (vals, sov) => m.push({ t: +tt, st: +st, s: 1, sov, mbc: 1, o: names.map((n, i) => ({ n, odd: vals[i] })) });
    if (LINE.has(k)) for (const [sov, vals] of Object.entries(v)) put(vals, +sov); else put(v); }
  if (h.od.skor) m.push({ t: 2, st: 86, s: 1, o: Object.entries(h.od.skor).map(([n, odd]) => ({ n, odd })) });
  if (h.od.iyskor) m.push({ t: 2, st: 717, s: 1, o: Object.entries(h.od.iyskor).map(([n, odd]) => ({ n, odd })) });
  return { i: io, d: Math.floor(Date.parse(t) / 1000), hn: h.h, an: h.a, ci: 1, mbc: 1, m }; };
const evs = []; for (const m of G.matches) { const h = H.ev[m.id]; if (!h?.io || !h.od?.ms || Date.parse(m.t) <= NOW.getTime()) continue; evs.push(rawOf(h, h.io, m.t)); }
if (bump) { const e = evs.find((x) => String(x.i) === bump[0]); for (const mk of e?.m || []) for (const o of mk.o) o.odd = +(o.odd * +bump[2]).toFixed(2); console.log('prova: bulten oranlari yukseltildi', bump[0]); }
const get = async (u, o) => { if (u === IDDAA) return { data: { events: evs } }; if (u === IDDAA_COMP) return { data: [{ i: 1, n: 'Prova' }] }; if (/sportsbook\/event\//.test(u)) { const io = +u.split('/').pop(); const e = evs.find((x) => x.i === io); return e ? { data: e } : null; } throw new Error('ag yok ' + u.slice(0, 50)); };
const pool = async (arr, n, f) => Promise.all(arr.map(f));
const matches = G.matches.map((m) => ({ ...m, st: Date.parse(m.t) > NOW.getTime() ? 'pre' : m.st, od: undefined }));
console.log('prova: bulten mac', evs.length, 'NOW', NOW.toISOString());
await gunluk({ get, pool, readJson, writeJson, NOW, matches, cal: null, ev, leagues: G.leagues });
const T = readJson('f/gunluk.json').days[new Date(NOW.getTime() + 3 * 36e5).toISOString().slice(0, 10)] || {};
console.log('prova: kurulan', Object.entries(T).filter(([, v]) => v?.legs).map(([k, v]) => `${k}:${v.legs.length}`).join(' '));
for (const ck of ['combo', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg']) if (T[ck]?.guncel) console.log('prova: GUNCEL', ck, JSON.stringify(T[ck].guncel.swaps));
const m = matches.find((x) => x.kon); console.log('prova: konsey ornek', m ? JSON.stringify(m.kon) : 'yok', '| iz ornek', matches.find((x) => x.iz) ? 'var' : 'yok');
const O = readJson('f/ogren.json'); console.log('prova: ogren', O.d, O.konsey ? Object.keys(O.konsey).join(',') : 'konsey yok', O.hareket ? JSON.stringify(O.hareket.bant.map((b) => [b.k, b.n, b.tutan])) : 'hareket yok');
