// BUYUK VERI ONBELLEGI (yalnizca ana pencere; yuzen rulet penceresi store.js'i dogrudan kullanir ve hic etkilenmez).
// Indirilen analiz verileri (fg_*, bb_*: gunluk analiz ~1,1 MB, mac listesi ~0,8 MB...) her okumada telefondaki dosyadan kopru
// ile tasinip yeniden cozumleniyordu; Kombine ekrani her acilista bunu ~100 kez yapiyor, dokunmalar geciyordu. Artik ilk
// okumada bellekte tutulur, yazilinca guncellenir. Bu anahtarlari yalnizca ana pencere yazar (rulet penceresi ve Android tarafi
// kullanmaz), bu yuzden bellekteki kopya hep diskteki ile aynidir. Rulet, sanal kasa gibi kullanici verileri her seferinde
// diskten okunmaya devam eder.
import { read as rd, write as wr } from './store.js';
export * from './store.js';
const big = new Map(), isBig = (k) => /^(fg|bb)_/.test(k);
export function read(key, fallback) {
  if (!isBig(key)) return rd(key, fallback);
  if (!big.has(key)) big.set(key, rd(key, null));
  const v = big.get(key); return v == null ? fallback : v;
}
export function write(key, value) { wr(key, value); if (isBig(key)) big.set(key, value); }
