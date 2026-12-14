// Sans oyunlari sonuclari (mynet.com): sayfadaki son cekilisi okur, dogrular ve f/loto.json'a biriktirir.
// Sayfa ayrintili sayilari yalniz en son cekilis icin veriyor; her turda yeni cekilis eklenir, boylece gecmis zamanla dolar.
// Dogrulamadan gecmeyen veri KAYDEDILMEZ; basarisizlikta sayfanin ilgili kisminin ozeti loga yazilir (ayrac/yapi degisirse duzeltmek icin).
import { GAMES, validate, addDraw } from '../web/src/loto.js';
export const PAGES = { on: 'on-numara', sayisal: 'sayisal-loto', super: 'super-loto', sans: 'sans-topu' };
const AY = { ocak: 1, şubat: 2, subat: 2, mart: 3, nisan: 4, mayıs: 5, mayis: 5, haziran: 6, temmuz: 7, ağustos: 8, agustos: 8, eylül: 9, eylul: 9, ekim: 10, kasım: 11, kasim: 11, aralık: 12, aralik: 12 };
const toText = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|span|td|tr|h\d|b|strong|a)>|<(p|div|li|tr|h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#?\w+;/g, ' ').split(/\n+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
/** Metin satirlarindan ilk cekilisi cikarir: tarih, sonra ilk "yalniz sayi" satir dizisi. */
export function parseLatest(html, game) {
  const G = GAMES[game], lines = toText(html), need = G.K + (G.bonus ? 1 : 0), re = /(\d{1,2})\s+(Ocak|Şubat|Subat|Mart|Nisan|Mayıs|Mayis|Haziran|Temmuz|Ağustos|Agustos|Eylül|Eylul|Ekim|Kasım|Kasim|Aralık|Aralik)\s+(\d{4})/i;
  const dateOf = (line) => { const m = re.exec(line); return m ? `${m[3]}-${String(AY[m[2].toLocaleLowerCase('tr')]).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
  // sayfadaki ilk gecerli "yalniz sayi" dizisi son cekilistir; tarihi, dizinin hemen oncesindeki en yakin tarih satiridir
  for (let j = 0; j < lines.length; j++) {
    const run = []; let k = j;
    while (k < lines.length && /^\d{1,2}(\s+\d{1,2})*$/.test(lines[k]) && run.length < 40) { run.push(...lines[k].split(' ').map(Number)); k++; }
    if (run.length >= need) {
      let date = null, satir = null; for (let b = j - 1; b >= Math.max(0, j - 30) && !date; b--) { date = dateOf(lines[b]); satir = lines[b]; }
      if (date) { const v = validate(game, run.slice(0, need).join(' '), date); if (v.ok) return { draw: v.draw, satir }; }
    }
    if (run.length) j = k - 1;
  }
  return { hata: 'çekiliş bulunamadı', ozet: lines.slice(0, 40).join(' | ').slice(0, 700) };
}
export async function lotoVeri({ readJson, writeJson, NOW, fetchText = async (u) => { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; AAM-veri)', 'accept-language': 'tr' }, signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); } }) {
  const prev = readJson('f/loto.json', null), out = { v: 2, updated: NOW.toISOString(), kaynak: 'mynet.com', g: { on: [], sayisal: [], super: [], sans: [], ...(prev?.g || {}) } }; let eklenen = 0;
  for (const [g, slug] of Object.entries(PAGES)) {
    try {
      const r = parseLatest(await fetchText(`https://www.mynet.com/sans-oyunlari/${slug}-sonuclari`), g);
      if (!r.draw) { console.warn(`loto ${g}: ${r.hata}. Sayfa ozeti: ${r.ozet}`); continue; }
      const had = out.g[g].some((x) => x.d === r.draw.d && x.n.join() === r.draw.n.join() && x.b === r.draw.b); out.g[g] = addDraw(out.g[g], r.draw).slice(0, 60);
      if (!had) { eklenen++; console.log(`loto ${g}: ${r.draw.d} cekilisi eklendi (${r.draw.n.join(' ')}${r.draw.b != null ? ' + ' + r.draw.b : ''}), kayit ${out.g[g].length}`); }
    } catch (e) { console.warn(`loto ${g}: ${e.message}`); }
  }
  writeJson('f/loto.json', out); return eklenen;
}
