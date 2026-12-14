// Sans oyunlari (On Numara, Sayisal Loto, Super Loto, Sans Topu): cekilis kaydi, dogrulama, son N cekilis istatistigi.
// DURUST NOT: cekilisler noter onunde ve rastgeledir; gecmis siklik bir sonraki cekilisi ONGOREMEZ. Burada yapilan sey
// betimleyici istatistik + "gercekten sapma var mi" testidir. Kolon onerisi eglence amaclidir, sans artirmaz.
export const GAMES = {
  on: { ad: 'On Numara', N: 80, K: 22, kolon: 10, bonus: null, gun: 'Pzt · Cum' },
  sayisal: { ad: 'Sayısal Loto', N: 90, K: 6, kolon: 6, bonus: null, gun: 'Çar · Cmt' },
  super: { ad: 'Süper Loto', N: 60, K: 6, kolon: 6, bonus: null, gun: 'Per' },
  sans: { ad: 'Şans Topu', N: 34, K: 5, kolon: 5, bonus: { N: 14 }, gun: 'Çar · Paz' },
};
export const WIN = 20;
/** Metinden sayilari ayiklar: "5-7 8, 10" gibi her ayiraci kabul eder. */
export const parseNums = (s) => String(s || '').match(/\d+/g)?.map(Number) || [];
/** Bir cekilisi dogrular. Donus: { ok, hata, draw }. Sans Topu icin son sayi arti topudur (6 sayi verilir). */
export function validate(game, text, date) {
  const G = GAMES[game]; if (!G) return { ok: false, hata: 'Bilinmeyen oyun.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || Number.isNaN(Date.parse(date))) return { ok: false, hata: 'Tarih geçersiz.' };
  const v = parseNums(text), need = G.K + (G.bonus ? 1 : 0);
  if (v.length !== need) return { ok: false, hata: `${G.ad}: ${need} sayı gerekir${G.bonus ? ` (${G.K} sayı + 1 artı topu)` : ''}, ${v.length} bulundu.` };
  const main = v.slice(0, G.K), bonus = G.bonus ? v[G.K] : null;
  if (main.some((n) => n < 1 || n > G.N)) return { ok: false, hata: `Sayılar 1–${G.N} arasında olmalı.` };
  if (new Set(main).size !== G.K) return { ok: false, hata: 'Aynı sayı iki kez yazılmış.' };
  if (bonus != null && (bonus < 1 || bonus > G.bonus.N)) return { ok: false, hata: `Artı topu 1–${G.bonus.N} arasında olmalı.` };
  return { ok: true, draw: { d: date, n: [...main].sort((a, b) => a - b), ...(bonus != null ? { b: bonus } : {}) } };
}
/** Cekilis listesine ekler (ayni tarih varsa degistirir), tarihe gore yeni -> eski sirali. */
export const addDraw = (list, draw) => [draw, ...(list || []).filter((x) => x.d !== draw.d)].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 200);
const C = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
/** Son `win` cekilisin sayi bazli istatistigi + ki-kare rastgelelik testi. */
export function analyze(game, draws, win = WIN) {
  const G = GAMES[game], L = (draws || []).slice(0, win), n = L.length; if (n < 3) return { n, yetersiz: true };
  const p = G.K / G.N, E = n * p, sd = Math.sqrt(n * p * (1 - p));
  const row = Array.from({ length: G.N }, (_, i) => ({ s: i + 1, c: 0, son: null }));
  L.forEach((d, i) => { for (const s of d.n) { const r = row[s - 1]; r.c++; if (r.son == null) r.son = i; } });   // son: kac cekilis once (0 = en son cekilis)
  for (const r of row) { r.z = r3((r.c - E) / sd); r.bekleyen = r.son == null ? n : r.son; }
  const chi = row.reduce((a, r) => a + (r.c - E) ** 2 / (E * (1 - p)), 0), df = G.N - 1;
  // Wilson-Hilferty yaklasimi: ki-kare -> normal -> p degeri
  const zc = (Math.cbrt(chi / df) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df)), pv = 0.5 * erfc(zc / Math.SQRT2);
  const aralik = Math.max(...row.map((r) => Math.abs(r.z)));
  // 20 cekilis ve N sayi icin sansla beklenen en buyuk |z| (simulasyon yerine Bonferroni): z_crit(0.05 / N)
  const beklenenMax = r3(Math.sqrt(2) * erfinv(1 - 1 / G.N));
  // toplam, tek/cift ve alt/ust dagilimi
  const top = L.map((d) => d.n.reduce((a, b) => a + b, 0)), tek = L.map((d) => d.n.filter((x) => x % 2).length), alt = L.map((d) => d.n.filter((x) => x <= G.N / 2).length);
  const mean = (a) => r3(a.reduce((x, y) => x + y, 0) / a.length);
  const byC = [...row].sort((a, b) => b.c - a.c || a.s - b.s);
  return { n, beklenen: r3(E), p: r3(p), row, chi: r3(chi), df, pv: r3(pv), maxZ: aralik, sansMaxZ: beklenenMax,
    rastgele: pv > 0.05, sicak: byC.slice(0, 8), soguk: [...byC].reverse().slice(0, 8), gecikmis: [...row].sort((a, b) => b.bekleyen - a.bekleyen || a.s - b.s).slice(0, 8),
    ort: { toplam: mean(top), tek: mean(tek), alt: mean(alt), toplamBekl: r3((G.K * (G.N + 1)) / 2), tekBekl: r3(G.K / 2), altBekl: r3(G.K / 2) } };
}
function erfc(x) { const z = Math.abs(x), t = 1 / (1 + 0.5 * z), r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x >= 0 ? r : 2 - r; }
function erfinv(y) { const a = 0.147, ln = Math.log(1 - y * y), t = 2 / (Math.PI * a) + ln / 2; return Math.sign(y) * Math.sqrt(Math.sqrt(t * t - ln / a) - t); }
const r3 = (x) => Math.round(x * 1000) / 1000;
/** Eglence kolonu: son N cekilisin "sicak/soguk dengesine" gore, kolon boyutu kadar sayi. Ayni tarih icin hep ayni sonucu verir. */
export function kolon(game, an, seed = 0) {
  const G = GAMES[game]; if (!an || an.yetersiz) return null;
  let s = (seed * 2654435761 + an.n * 97 + an.row.reduce((a, r) => a + r.c * r.s, 0)) >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const half = Math.ceil(G.kolon / 2), hot = an.row.filter((r) => r.c >= an.beklenen).sort((a, b) => b.c - a.c).map((r) => r.s), cold = an.row.filter((r) => r.c < an.beklenen).map((r) => r.s);
  const pick = (A, k) => { const a = [...A], o = []; while (o.length < k && a.length) o.push(a.splice(Math.floor(rnd() * a.length), 1)[0]); return o; };
  const nums = [...pick(hot.slice(0, Math.max(half * 3, 6)), half), ...pick(cold, G.kolon - half)].sort((a, b) => a - b);
  return { n: nums, bonus: G.bonus ? 1 + Math.floor(rnd() * G.bonus.N) : null };
}
/** Bir kolonun bir cekilise gore tutan sayisi (Sans Topu: arti topu ayri). */
export const tutan = (game, col, draw) => ({ k: col.n.filter((x) => draw.n.includes(x)).length, b: !!(col.bonus != null && draw.b === col.bonus) });
/** Rastgele secimin beklenen tutan sayisi: kolon * K / N (hipergeometrik ortalama). */
export const beklenenTutan = (game) => { const G = GAMES[game]; return r3((G.kolon * G.K) / G.N); };
/** k tutma olasiligi (hipergeometrik) - ekranda "sansla beklenen" ile karsilastirmak icin. */
export const pTutan = (game, k) => { const G = GAMES[game]; return C(G.K, k) * C(G.N - G.K, G.kolon - k) / C(G.N, G.kolon); };
