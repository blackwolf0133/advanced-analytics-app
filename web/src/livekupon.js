// Kombine ekranindaki kupon ve liste seciminin yaninda canli skor, dakika ve "su an tutuyor mu" rengi.
// Futbol: ESPN skor tablosu (secimin ESPN kimligiyle). Basketbol: ESPN + EuroLeague canli (takim adi ve saatle eslesir).
// Telefon dogrudan ceker, 45 saniyede bir yeniler; sonuc yalnizca ekranda gosterilir (kesin sonuc veri hattindan gelir).
import { httpGet } from './net.js';
import { parseEvents } from './espn.js';
import { fetchLive } from './bblive.js';
import { nameSim, cmbHit } from './oran.js';
import { esc } from './ui.js';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const st = { map: {}, timer: null, busy: false, at: 0, legs: [] };
const isBasket = (l) => String(l.id).includes('|');
export const liveKey = (l) => (isBasket(l) ? 'b:' : 'f:') + l.id;
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
const active = (l, now = Date.now()) => { const t = Date.parse(l.t); return l.res == null && t <= now + 5 * 6e4 && t >= now - (isBasket(l) ? 4.5 : 3.5) * 36e5; };

/** Futbol secimi su anki skorla: 'won' (kesinlesti), 'ok' (su an tutuyor), 'no' (su an tutmuyor), 'lost' (kesin kaybetti), null. */
export function footState(mk, sc, ht, fin, firstHalfOver) {
  if (!sc) return null; const [h, a] = sc, T = h + a; let m;
  mk = { G6: 'U5.5', IU05: 'IU0.5', IU15: 'IU1.5' }[mk] || mk;
  const end = (ok) => (fin ? (ok ? 'won' : 'lost') : ok ? 'ok' : 'no');
  if (mk === 'KKEH' || mk === 'KKHE' || mk === 'KKHH') {   // IY KG ve 2Y KG kombinasyonlari
    if (!firstHalfOver || !ht) return fin ? 'lost' : 'no'; const iy = ht[0] > 0 && ht[1] > 0, y2 = h - ht[0] > 0 && a - ht[1] > 0, want = { KKEH: [true, false], KKHE: [false, true], KKHH: [false, false] }[mk];
    if (iy !== want[0]) return 'lost'; if (want[1]) return y2 ? 'won' : fin ? 'lost' : 'no'; return y2 ? 'lost' : fin ? 'won' : 'ok'; }
  if (mk === 'KK2') { if (!firstHalfOver || !ht) return fin ? 'lost' : 'no'; if (!(ht[0] > 0 && ht[1] > 0)) return 'lost'; return h - ht[0] > 0 && a - ht[1] > 0 ? 'won' : fin ? 'lost' : 'no'; }
  if ((m = mk.match(/^HF(\d)(\d)$/))) { const r = (x, y) => (x > y ? '1' : x === y ? '0' : '2');
    if (!firstHalfOver) return r(h, a) === m[1] ? 'ok' : 'no';
    if (!ht) return null; if (r(ht[0], ht[1]) !== m[1]) return 'lost';
    return end(r(h, a) === m[2]); }
  if (/^C/.test(mk)) { const ok = cmbHit(mk, h, a); return ok == null ? null : end(ok); }   // birlesik pazar: su anki skorla tutuyor mu
  if (mk === '1') return end(h > a); if (mk === 'X') return end(h === a); if (mk === '2') return end(h < a);
  if (mk === '1X') return end(h >= a); if (mk === 'X2') return end(h <= a); if (mk === '12') return end(h !== a);
  if ((m = mk.match(/^U([\d.]+)$/))) return T > +m[1] ? 'won' : end(false);
  if ((m = mk.match(/^A([\d.]+)$/))) return T > +m[1] ? 'lost' : end(true);
  if (mk === 'KGV') return h > 0 && a > 0 ? 'won' : end(false);
  if (mk === 'KGY') return h > 0 && a > 0 ? 'lost' : end(true);
  const hs = firstHalfOver ? ht : sc, done = fin || firstHalfOver;
  if ((m = mk.match(/^IU([\d.]+)$/))) { if (!hs) return null; const t = hs[0] + hs[1]; return t > +m[1] ? 'won' : done ? 'lost' : 'no'; }
  if ((m = mk.match(/^IA([\d.]+)$/))) { if (!hs) return null; const t = hs[0] + hs[1]; return t > +m[1] ? 'lost' : done ? 'won' : 'ok'; }
  if (mk === 'IYKG') { if (!hs) return null; return hs[0] > 0 && hs[1] > 0 ? 'won' : done ? 'lost' : 'no'; }
  return null;
}
/** Basketbol: yalnizca tum mac pazarlari (mac sonucu, handikap, toplam). */
export function basketState(mk, sc, fin) {
  if (!sc) return null; const [h, a] = sc; let m;
  const end = (ok) => (fin ? (ok ? 'won' : 'lost') : ok ? 'ok' : 'no');
  if (mk === '1') return end(h > a); if (mk === '2') return end(h < a);
  if ((m = mk.match(/^H([12])(-?[\d.]+)$/))) { const L = +m[2]; return end(m[1] === '1' ? h - a + L > 0 : h - a + L < 0); }
  if ((m = mk.match(/^U([\d.]+)$/))) return h + a > +m[1] ? 'won' : fin ? 'lost' : null;
  if ((m = mk.match(/^A([\d.]+)$/))) return h + a > +m[1] ? 'lost' : fin ? 'won' : null;
  return null;
}
function badge(l) {
  const d = st.map[liveKey(l)]; if (!d || d.state === 'pre') return '';
  const fin = d.state === 'post', sc = d.sc ? `${d.sc[0]}-${d.sc[1]}` : '';
  const s = isBasket(l) ? basketState(l.mk, d.sc, fin) : footState(l.mk, d.sc, d.ht, fin, d.htOver);
  const cls = s === 'won' || s === 'ok' ? 'lok' : s === 'lost' || s === 'no' ? 'lno' : '';
  const tail = s === 'won' ? (fin ? ' ✓' : ' ✓ tuttu') : s === 'lost' ? ' ✗' : '';
  return `<span class="lvb ${cls}">${fin ? 'Bitti' : `<i class="dot"></i>${esc(d.clock || 'canlı')}`} <b>${sc}</b>${tail}</span>`;
}
/** Kupon satirina konan yer tutucu: canli veri gelince icerigi yerinde guncellenir. */
const tagKey = (l) => liveKey(l) + '#' + l.mk;
export const liveTag = (l) => (l.res == null && l.id ? `<span class="lv" data-lk="${esc(tagKey(l))}">${badge(l)}</span>` : '');

async function tick() {
  const now = Date.now(), legs = st.legs.filter((l) => active(l, now)); if (!legs.length || st.busy) return;
  st.busy = true;
  try {
    // futbol: lig + gun basina bir istek
    const F = legs.filter((l) => !isBasket(l)), want = new Map();
    for (const l of F) { const t = Date.parse(l.t); for (const d of new Set([ymd(t), ymd(t - 6 * 36e5)])) want.set(l.lg + '|' + d, [l.lg, d]); }
    const need = new Set(F.map((l) => String(l.id)));
    for (const [lg, d] of want.values()) {
      if (![...need].length) break;
      let j = null; try { j = JSON.parse(await httpGet(`${ESPN}${lg}/scoreboard?dates=${d}`)); } catch (e) { continue; }
      for (const e of parseEvents(j, lg, d)) {
        if (!need.has(e.id)) continue; need.delete(e.id);
        const half2 = /2nd|second|FULL|FINAL|HALFTIME|HALF_TIME/i.test(e.sn || '') || /^(4[6-9]|[5-9]\d|1[0-2]\d)/.test(e.clock || '');
        st.map['f:' + e.id] = { state: e.st, sc: e.sc, ht: e.ht || (e.st === 'post' || half2 ? null : e.sc), htOver: e.st === 'post' || half2, clock: /HALFTIME|HALF_TIME/i.test(e.sn || '') ? 'Devre arası' : e.st === 'in' ? (e.det || e.clock) : e.det };
      }
    }
    // basketbol
    const B = legs.filter(isBasket);
    if (B.length) {
      const L = await fetchLive(httpGet, { ncaa: B.some((l) => /ncaa/.test(l.lg)) });
      for (const l of B) {
        const t = Date.parse(l.t); let best = null, bs = 0;
        for (const g of L.list) { if (Math.abs(g.t - t) > 3 * 36e5) continue; const s = (nameSim(g.h, l.h) + nameSim(g.a, l.a)) / 2; if (s > bs) { bs = s; best = g; } }
        if (best && bs >= 0.55) st.map['b:' + l.id] = { state: best.state, sc: [best.hs, best.as], clock: best.state === 'post' ? 'Bitti' : best.clock };
      }
    }
    st.at = now;
  } finally { st.busy = false; }
  paint();
}
function paint() {
  document.querySelectorAll('.lv[data-lk]').forEach((el) => { const l = st.legs.find((x) => tagKey(x) === el.dataset.lk); if (l) { const h = badge(l); if (el.innerHTML !== h) el.innerHTML = h; } });
}
/** Kombine ekrani her ciziminde cagrilir: ekrandaki secimleri kaydeder, canli mac varsa 45 sn'de bir yeniler. */
export function watchLive(legs) {
  st.legs = legs.filter((l) => l && l.id); paint();
  if (!st.legs.some((l) => active(l))) return;
  if (Date.now() - st.at > 40e3) tick();
  if (!st.timer) st.timer = setInterval(() => { if (!document.querySelector('.lv[data-lk]')) { clearInterval(st.timer); st.timer = null; return; } tick(); }, 45e3);
}
export const _st = st;
