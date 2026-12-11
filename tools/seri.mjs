// 15 GUNLUK SERILER: futbol banko, Teyitli 2'li ve basketbol banko icin. Her seri 15 takvim gunudur; 15. gun bitip sonuclar
// kesinlesince (ya da en gec 2 gun beklendikten sonra) seri kapanir, ozeti store.seri[k].gecmis'e yazilir ve ertesi gun yeni seri
// baslar. Baslangic gunu kalici tutulur; 45 gunden eski gunler arsive tasinsa da kapanmis serilerin ozeti kaybolmaz.
const DAY = 864e5;
export const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const r3 = (x) => Math.round(x * 1000) / 1000;

/** Tek kuponlu gun (banko): { r: 'W' | 'L' | 'V' | null (bekliyor) | '-' (kupon yok), p, odds } */
export const bankoGun = (days, today, ck = 'combo') => (d) => { const c = days[d]?.[ck]; if (!c) return { r: d < today ? '-' : null };
  return { r: c.res || null, p: c.p ?? null, odds: c.odds ?? null }; };
/** Cok kuponlu gun (Teyitli 2'li): r: W hepsi tuttu, L hicbiri, K karisik, null bekliyor, '-' kupon yok; n, w, l, ret (1 birim/kupon) */
export const t2Gun = (days, today, key = 't2') => (d) => { const C = days[d]?.[key] || []; if (!C.length) return { r: d < today ? '-' : null, n: 0 };
  const w = C.filter((c) => c.res === 'W').length, l = C.filter((c) => c.res === 'L').length, v = C.filter((c) => c.res === 'V').length, open = C.length - w - l - v;
  const ret = r3(C.reduce((a, c) => a + (c.res === 'W' ? c.odds : c.res === 'V' ? 1 : 0), 0)), p = r3(C.reduce((a, c) => a + c.p, 0));
  const r = open ? null : w + l === 0 ? 'V' : l === 0 ? 'W' : w === 0 ? 'L' : 'K';
  return { r, n: C.length, w, l, v, ret, p }; };

function ozet(no, start, G, cok) {
  const say = (r) => G.filter((g) => g.r === r).length;
  const o = { no, start, end: addDays(start, 14), W: say('W'), L: say('L'), V: say('V'), K: say('K'), yok: say('-'), bekleyen: G.filter((g) => g.r == null).length };
  let st = 0, best = 0, run = 0; for (const g of G) { if (g.r === 'W') { run++; best = Math.max(best, run); } else if (g.r === 'L' || g.r === 'K') run = 0; }
  for (let i = G.length - 1; i >= 0; i--) { if (G[i].r === 'W') st++; else if (G[i].r === 'L' || G[i].r === 'K') break; }
  o.seri = st; o.enUzun = best;
  if (cok) { o.kupon = G.reduce((a, g) => a + (g.n || 0), 0); o.tutan = G.reduce((a, g) => a + (g.w || 0), 0); o.yatan = G.reduce((a, g) => a + (g.l || 0), 0);
    o.ret = r3(G.reduce((a, g) => a + (g.ret || 0), 0)); o.bitenKupon = G.reduce((a, g) => a + (g.w || 0) + (g.l || 0) + (g.v || 0), 0); o.beklenen = r3(G.reduce((a, g) => a + (g.r != null && g.r !== '-' ? g.p || 0 : 0), 0)); }
  else { const ps = G.filter((g) => g.p != null); o.ortP = ps.length ? r3(ps.reduce((a, g) => a + g.p, 0) / ps.length) : null; o.beklenen = r3(G.filter((g) => g.r === 'W' || g.r === 'L').reduce((a, g) => a + (g.p || 0), 0)); }
  return o;
}

/**
 * store.seri[key]'i gunceller. gunOf(d) gunun sonucunu verir; ilk: verinin oldugu en eski gun (seri ilk kez kurulurken).
 * Donus: { no, start, gunler: [{ d, r, ... } x15], ozet, gecmis: [kapanan serilerin ozeti] }
 */
export function seriGuncelle(store, key, today, gunOf, ilk, cok = false) {
  const S = (store.seri ||= {});
  const s = (S[key] ||= { no: 1, start: ilk && ilk <= today ? ilk : today, gecmis: [] });
  for (let i = 0; i < 400 && addDays(s.start, 15) <= today; i++) {   // 15 gun doldu
    const G = Array.from({ length: 15 }, (_, j) => gunOf(addDays(s.start, j)));
    if (G.some((g) => g.r == null) && addDays(s.start, 17) > today) break;   // son maclarin sonucu icin en fazla 2 gun beklenir
    s.gecmis.push(ozet(s.no, s.start, G, cok)); s.no++; s.start = addDays(s.start, 15);
  }
  s.gecmis = s.gecmis.slice(-24);
  s.gunler = Array.from({ length: 15 }, (_, j) => { const d = addDays(s.start, j); return { d, ...gunOf(d) }; });
  s.gun = Math.min(15, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${s.start}T12:00:00Z`)) / DAY) + 1);
  s.ozet = ozet(s.no, s.start, s.gunler.filter((g) => g.d <= today), cok);
  return s;
}
