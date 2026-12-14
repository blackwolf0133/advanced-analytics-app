// Loto bolumu: 4 sans oyunu, son 20 cekilis analizi, rastgelelik testi, eglence kolonu ve karne. Veri elle girilir (kaynak sonradan baglanir).
import * as L from './loto.js';
import { read, write } from './veristore.js';
import { $, esc, num } from './ui.js';
import { httpGet } from './net.js';
const KEY = 'loto', today = () => new Date().toISOString().slice(0, 10);
const load = () => ({ on: [], sayisal: [], super: [], sans: [], kolon: [], ...read(KEY, {}) });
const save = (S) => write(KEY, S);
const ballH = (n, cls = '') => `<span class="lb ${cls}">${n}</span>`;
function karne(S) {
  return Object.entries(L.GAMES).map(([g, G]) => {
    const R = S.kolon.filter((k) => k.g === g).map((k) => { const d = (S[g] || []).filter((x) => x.d > k.d).slice(-1).concat((S[g] || []).filter((x) => x.d > k.d))[0]; return d ? { k, t: L.tutan(g, k, d), d } : { k, t: null }; });
    const done = R.filter((r) => r.t); if (!R.length) return '';
    const avg = done.length ? done.reduce((a, r) => a + r.t.k, 0) / done.length : null;
    return `<tr><td><b>${G.ad}</b></td><td>${R.length}</td><td>${done.length}</td><td>${avg == null ? '—' : num(avg, 2)}</td><td>${num(L.beklenenTutan(g), 2)}</td></tr>`;
  }).join('');
}
export function viewLoto() {
  const S = load(), g = read('loto_g', 'on'), G = L.GAMES[g], draws = S[g] || [], an = L.analyze(g, draws), kol = an.yetersiz ? null : L.kolon(g, an, draws.length ? Date.parse(draws[0].d) / 864e5 : 0);
  const tabs = Object.entries(L.GAMES).map(([k, v]) => `<button data-g="${k}" class="${k === g ? 'primary' : ''}" style="flex:1;min-width:0;padding:8px 4px"><b>${v.ad}</b><br><small>${(S[k] || []).length} çekiliş</small></button>`).join('');
  const grid = (arr, f) => arr.map((r) => `<span class="lb ${f(r)}" title="${r.s}">${r.s}</span>`).join('');
  const sicak = an.yetersiz ? '' : `<div class="card"><h2>Son ${an.n} çekilişte sayılar</h2>
    <p class="muted" style="margin:0 0 6px">Her sayı ${an.n} çekilişte ortalama <b>${num(an.beklenen, 1)}</b> kez çıkar (her çekilişte şansı %${num(100 * an.p, 1)}).</p>
    <p style="margin:6px 0 2px"><b>En çok çıkan</b></p><div class="lbrow">${an.sicak.map((r) => `<span class="lb hot">${r.s}<small>${r.c}×</small></span>`).join('')}</div>
    <p style="margin:8px 0 2px"><b>En az çıkan</b></p><div class="lbrow">${an.soguk.map((r) => `<span class="lb cold">${r.s}<small>${r.c}×</small></span>`).join('')}</div>
    <p style="margin:8px 0 2px"><b>En uzun süredir çıkmayan</b></p><div class="lbrow">${an.gecikmis.map((r) => `<span class="lb">${r.s}<small>${r.son == null ? `${an.n}+` : r.bekleyen}</small></span>`).join('')}</div>
    <details style="margin-top:8px"><summary>Tüm sayılar (kaç kez çıktı)</summary><div class="lbrow" style="margin-top:6px">${an.row.map((r) => `<span class="lb ${r.c >= an.beklenen + 1.5 ? 'hot' : r.c <= an.beklenen - 1.5 ? 'cold' : ''}">${r.s}<small>${r.c}×</small></span>`).join('')}</div></details></div>
    <div class="card"><h2>Gerçekten sapma var mı? <span class="tag">rastgelelik testi</span></h2>
    <p style="margin:0 0 6px">Ki-kare testi: p = <b>${num(an.pv, 2)}</b> → <b class="${an.rastgele ? 'hit' : 'miss'}">${an.rastgele ? 'Sapma şansla açıklanabilir (çekiliş rastgele davranıyor)' : 'Olağandışı dağılım (veri girişini kontrol et)'}</b></p>
    <p class="muted" style="margin:0">En uç sayının sapması ${num(an.maxZ, 1)} σ; ${G.N} sayıdan biri şansla ~${num(an.sansMaxZ, 1)} σ'ya kadar sapabilir. Yani çok çıkan sayılar "sıcak" değil, sadece şans dalgalanması. Ortalamalar: toplam ${num(an.ort.toplam, 0)} (beklenen ${num(an.ort.toplamBekl, 0)}), tek sayı ${num(an.ort.tek, 1)} (beklenen ${num(an.ort.tekBekl, 1)}).</p></div>
    <div class="card"><h2>Eğlence kolonu <span class="tag">${G.kolon} sayı${G.bonus ? ' + artı topu' : ''}</span></h2>
    <div class="lbrow">${kol.n.map((n) => ballH(n, 'pick')).join('')}${kol.bonus != null ? ballH(kol.bonus, 'plus') : ''}</div>
    <p class="muted" style="margin:8px 0">Son ${an.n} çekilişteki sıcak/soğuk dengesinden rastgele üretilir. <b>Kazanma şansını artırmaz</b>: her kolonun şansı aynıdır, rastgele bir kolon ortalama ${num(L.beklenenTutan(g), 2)} sayı tutturur.</p>
    <button id="lo-save" style="width:100%">Bu kolonu karneye ekle</button></div>`;
  const list = draws.slice(0, 20).map((d) => `<tr><td>${d.d.slice(5)}</td><td>${d.n.map((n) => `<span class="lbs">${n}</span>`).join('')}${d.b != null ? `<span class="lbs plus">${d.b}</span>` : ''}</td></tr>`).join('');
  const K = karne(S);
  return `<div class="card"><h2>Loto <span class="tag">4 oyun · son ${L.WIN} çekiliş</span></h2>
    <div class="warn" style="margin:0 0 8px">Çekilişler noter önünde ve rastgele. Geçmiş sıklık bir sonraki çekilişi <b>öngörmez</b>; bu bölüm istatistik ve eğlence içindir. Küçük tutar ve limit kullan.</div>
    <div style="display:flex;gap:6px" id="lo-tabs">${tabs}</div></div>
    <div class="card"><h2>${G.ad} çekiliş ekle</h2>
    <p class="muted" style="margin:0 0 6px">${G.K} sayı${G.bonus ? ' + artı topu (en sona)' : ''}, 1–${G.N}${G.bonus ? ` (artı 1–${G.bonus.N})` : ''}. Boşluk, virgül veya tire ile ayır. Çekiliş: ${G.gun}.<br>Yeni çekilişler otomatik gelir (kaynak mynet.com, doğrulanarak). Kaynak sayfa yalnız son çekilişi verdiği için geçmiş zamanla birikir; eksik eski çekilişleri buradan elle ekleyebilirsin.</p>
    <input id="lo-date" type="date" value="${today()}" style="width:100%;margin-bottom:6px"><textarea id="lo-nums" rows="2" placeholder="Örn: ${Array.from({ length: G.K + (G.bonus ? 1 : 0) }, (_, i) => i * 3 + 2).join(' ')}" style="width:100%"></textarea>
    <button id="lo-add" style="width:100%;margin-top:6px">Kaydet</button><div id="lo-msg" class="muted" style="margin-top:6px"></div></div>
    ${an.yetersiz ? `<div class="card"><p class="muted" style="margin:0">Analiz için en az 3 çekiliş gerekir (şimdi ${an.n}). ${G.ad} için son ${L.WIN} çekilişi ekle.</p></div>` : sicak}
    ${list ? `<div class="card"><h2>Kayıtlı çekilişler</h2><table class="ktab">${list}</table></div>` : ''}
    ${K ? `<div class="card"><h2>Karne <span class="tag">kolonlarım</span></h2><table class="ktab"><tr><th>Oyun</th><th>Kolon</th><th>Sonuçlanan</th><th>Ort. tutan</th><th>Rastgele beklenen</th></tr>${K}</table><p class="muted" style="margin:6px 0 0">Ortalama beklenene yakınsa motorun rastgeleden farkı yok demektir.</p></div>` : ''}`;
}
export function bindLoto(re) {
  const S0 = load(), g = read('loto_g', 'on'), draws = S0[g] || [], an = L.analyze(g, draws), kol = an.yetersiz ? null : L.kolon(g, an, draws.length ? Date.parse(draws[0].d) / 864e5 : 0);
  $('#lo-tabs').onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) { write('loto_g', b.dataset.g); re(); } };
  $('#lo-add').onclick = () => { const v = L.validate(g, $('#lo-nums').value, $('#lo-date').value); if (!v.ok) { $('#lo-msg').innerHTML = `<span class="miss">${esc(v.hata)}</span>`; return; } const T = load(); T[g] = L.addDraw(T[g], v.draw); save(T); re(); };
  if ($('#lo-save')) $('#lo-save').onclick = () => { const T = load(); T.kolon.push({ g, d: today(), n: kol.n, ...(kol.bonus != null ? { bonus: kol.bonus } : {}) }); save(T); $('#lo-save').textContent = 'Eklendi'; };
}
export const lotoBadge = () => { const S = load(); const n = Object.keys(L.GAMES).reduce((a, g) => a + (S[g] || []).length, 0); return n ? `${n} çekiliş kayıtlı` : '4 oyun · son 20 çekiliş'; };

const VERI = ['https://raw.githubusercontent.com/blackwolf0133/advanced-analytics-app/veri/', 'https://cdn.jsdelivr.net/gh/blackwolf0133/advanced-analytics-app@veri/'];
/** Otomatik cekilen sonuclari (f/loto.json) yerel kayitla birlestirir; elle girilenler silinmez, ayni tarihte yeni olan gecerlidir. */
export async function syncLoto() {
  let j = null; for (const b of VERI) { try { const o = JSON.parse(await httpGet(b + 'f/loto.json')); if (o?.g) { j = o; break; } } catch (e) { /* kaynak yok */ } }
  if (!j) return 0; const S = load(); let n = 0;
  for (const g of Object.keys(L.GAMES)) for (const d of j.g[g] || []) { const v = L.validate(g, [...d.n, ...(d.b != null ? [d.b] : [])].join(' '), d.d); if (!v.ok) continue; const had = (S[g] || []).some((x) => x.d === d.d && x.n.join() === v.draw.n.join()); if (!had) { S[g] = L.addDraw(S[g], v.draw); n++; } }
  if (n) save(S); return n;
}
