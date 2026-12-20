// Kombine sekmesinin "Gunluk" bolumu: veri hattinin iddaa oranlariyla her sabah dondurdugu banko kombine,
// 6+ gol ve iki yarida KG listeleri; dunun sonuclari ve 15 gunluk deneme.
import { liveTag } from './livekupon.js';
import { read, write } from './veristore.js';
import { esc, num } from './ui.js';
import { icon } from './icons.js';
import { cmbLabel } from './oran.js';
import { oynaBtn, oynaAllBtn } from './sanalui.js';
import { VERI } from './today.js';

export const loadDaily = () => read('fg_daily', null);
export const loadDailyB = () => read('bb_daily', null);
async function grab(get, path, key) {
  let err; for (const b of VERI) { try { const j = JSON.parse(await get(b + path)); if (!j.days) throw new Error('biçim'); write(key, { ...j, fetched: Date.now() }); return j; } catch (e) { err = e; } }
  throw err;
}
/** Ogrenme motoru raporu: arka planda iner, gunluk verinin inmesini geciktirmez. */
async function grabOgren(get) { for (const b of VERI) { try { const o = JSON.parse(await get(b + 'f/ogren.json')); if (o?.bulgular) { write('fg_ogren', o); return; } } catch (e) { /* rapor henuz yok */ } } }
/** Arsiv: 45 gunden eski gunler aylik dosyalarda (f/arsiv/...). Liste arka planda iner; ay, Tarih bolumunde istenince iner. */
async function grabArsivIndex(get) { for (const b of VERI) { try { const o = JSON.parse(await get(b + 'f/arsiv/index.json')); if (o?.v) { write('fg_arsiv_idx', o); return; } } catch (e) { /* arsiv henuz yok */ } } }
export async function downloadArsivMonth(get, ym) {
  const A = read('fg_arsiv', { days: {}, bdays: {}, ay: [] });
  for (const [kind, key] of [['futbol', 'days'], ['basket', 'bdays']]) for (const b of VERI) { try { const o = JSON.parse(await get(b + `f/arsiv/${kind}-${ym}.json`)); if (o?.days) { Object.assign(A[key], o.days); break; } } catch (e) { /* o ay bu spor yok */ } }
  A.ay = [...new Set([...(A.ay || []), ym])]; write('fg_arsiv', A);
}
export async function downloadDaily(get) { const j = await grab(get, 'f/gunluk.json', 'fg_daily'); try { await grab(get, 'b/gunluk.json', 'bb_daily'); } catch (e) { /* basketbol dosyasi henuz yok */ } grabOgren(get); grabArsivIndex(get); return j; }
const istDay = (ms) => new Date(ms + 3 * 36e5).toISOString().slice(0, 10);
const hm = (t) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const dmk = (t) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(t));
const dm = (d) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
const o2 = (x) => (x ? num(x, 2) : '–');
const mark = (r) => (r === 'W' ? '<b class="hit">✓</b>' : r === 'L' ? '<b class="miss">✗</b>' : r === 'V' ? '<span class="muted">iptal</span>' : '<span class="muted">·</span>');
const scs = (l) => (l.sc ? ` <span class="muted">(${l.sc[0]}-${l.sc[1]}${l.sc[2] != null ? `, İY ${l.sc[2]}-${l.sc[3]}` : ''})</span>` : '');
const pct = (p) => `%${num(p * 100, p < 0.1 ? 1 : 0)}`;

/** Kapanis orani: aldigimiz oran son orandan yuksekse (oran sonradan dustu) yesil = iyi fiyat. */
const closeTag = (l) => { if (!(l.close > 1)) return ''; const c = l.odd / l.close - 1; return `<div class="muted" style="font-size:12px">${Date.parse(l.t) > Date.now() ? 'şimdi' : 'kapanış'} ${o2(l.close)} <b class="${c > 0.005 ? 'hit' : c < -0.005 ? 'miss' : ''}">${c >= 0 ? '+' : ''}%${num(c * 100, 1)}</b></div>`; };
/** Teyit robotu: maca 90 dk kala oranin sabaha gore durumu. */
const TYN = { D: ['hit', 'teyitli · oran düştü'], S: ['hit', 'teyitli · oran sabit'], Z: ['muted', 'oran biraz yükseldi'], Y: ['miss', 'teyit yok · oran yükseldi'] };
const tyTag = (l) => (l.ty && TYN[l.ty] ? `<div class="tyt ${TYN[l.ty][0]}">${l.ty === 'D' || l.ty === 'S' ? icon('check-circle') : icon('alert')} ${TYN[l.ty][1]}</div>` : '');
/** Son dakika robotu: orani sabahtan beri yukselen secimler icin onerilen degisiklik ve guncel kupon. */
function lateBox(c) {
  const g = c.guncel; if (!g?.swaps?.length) return '';
  const byId = new Map(g.legs.map((l) => [l.id, l])), gst = g.res === 'W' ? '<b class="hit">TUTTU ✓</b>' : g.res === 'L' ? '<b class="miss">YATTI ✗</b>' : '';
  return `<div class="late"><b>${icon('zap')} Son dakika robotu</b> <span class="muted">· ${hm(g.at)}</span>
    ${g.swaps.map((w) => { const n = w.in && byId.get(w.in); return `<p style="margin:6px 0 0">${esc(w.oh)} – ${esc(w.oa)} · ${esc(w.olabel)}: oran ${o2(w.odd)} → <b>${o2(w.now)}</b> (%${Math.round(100 * w.dr)} yükseldi). ${n ? `Öneri: yerine <b>${esc(n.h)} – ${esc(n.a)} · ${esc(n.label)}</b> (oran ${o2(n.odd)}, %${Math.round(100 * n.p)}, ${hm(n.t)}).` : 'Uygun yedek bulunamadı; bu seçimi çıkarmayı ya da küçük tutarla oynamayı düşün.'}</p>`; }).join('')}
    ${g.swaps.some((w) => w.in) ? `<p style="margin:6px 0 0">Güncel kupon: oran <b>${o2(g.odds)}</b> · tutma olasılığı ${pct(g.p)}${gst ? ` · ${gst}` : ''}</p>` : ''}
    <p class="muted" style="margin:6px 0 0">Geçmişte sabahtan sonra oranı %8+ yükselen seçimler beklenenden ~9 puan az tuttu. Kartın üstündeki kupon kayıt için değişmez; güncel kuponun karnesi ayrıca tutulur.</p></div>`;
}
function comboCard(c, title, cls = 'banko') {
  const st = c.res === 'W' ? '<b class="hit">TUTTU ✓</b>' : c.res === 'L' ? '<b class="miss">YATTI ✗</b>' : c.res === 'V' ? 'iptal' : '';
  return `<div class="card kcard ${cls}"><h2>${title} <span class="tag">toplam oran ${o2(c.odds)}</span></h2>
    ${c.legs.map((l) => `<div class="kleg"><div>${mark(l.res)} <b>${esc(l.h)} – ${esc(l.a)}</b>${scs(l)}${liveTag(l)}<div class="muted">${c.multi ? dmk(l.t) + ' ' : ''}${hm(l.t)} · ${esc(l.ln || l.lg)} · MBS ${l.mbs}${l.res ? '' : mvTag(l.mv)}</div>${!l.res && l.close > 1 && l.close / l.odd - 1 >= 0.05 ? `<div class="skn">${icon('alert')} Oran sabahtan beri %${Math.round(100 * (l.close / l.odd - 1))} yükseldi (${o2(l.odd)} → ${o2(l.close)}): piyasa bu seçimin aleyhine döndü, kadro ya da sakatlık haberi olabilir.</div>` : ''}${gpLine(l)}</div>
      <div class="kpick"><b>${esc(l.label)}</b><div class="muted">oran ${o2(l.odd)} · %${Math.round(l.p * 100)}</div>${closeTag(l)}${tyTag(l)}${oynaBtn(l)}</div></div>`).join('')}
    ${oynaAllBtn(c.legs)}
    <div class="ktot"><span>Tutma olasılığı (tahmin) <b>${pct(c.p)}</b></span><span>${st || `Oran ${o2(c.odds)}`}</span></div>
    ${lateBox(c)}
    ${c.p && c.odds ? `<p class="muted" style="margin:6px 0 0">Uzun vadede 100 TL'nin beklenen dönüşü ≈ <b>${Math.round(c.p * c.odds * 100)} TL</b> ${c.p * c.odds < 1 ? '(iddaa\'nın kâr payı yüzünden 100\'ün altında; maç sayısı arttıkça düşer)' : '(tahmin oranın üstünde görünüyor; bu nadirdir ve çoğu zaman tahminin iyimser olduğu anlamına gelir, temkinli ol)'}.</p>` : ''}
    <p class="muted" style="margin:6px 0 0">Oranlar ${hm(c.built)} itibarıyla iddaa bülteninden; maç saatine kadar değişebilir, oynarken sitedeki güncel orana bakın.</p></div>`;
}
const mvTag = (mv) => (mv != null && mv <= -0.06 ? ` · <span class="hit">${icon('trending-down')} oran %${Math.round(-mv * 100)} düştü</span>` : mv != null && mv >= 0.08 ? ` · ${icon('trending-up')} oran %${Math.round(mv * 100)} yükseldi` : '');
/** Gol profili satiri: iki takimin son 12 maci (attigi-yedigi, bu pazarin o maclarda gerceklesme orani) ve lig. */
const gpTag = (g) => (g == null ? '' : g >= 1.15 ? ' <span class="tag gpy">gollü profil</span>' : g < 0.85 ? ' <span class="tag gpd">golsüz profil</span>' : '');
function gpLine(l) {
  const g = l.gp; if (!g) return '';
  const T = (s, ad) => (s ? `${ad} son ${s[2]}: ${num(s[0], 1)} attı · ${num(s[1], 1)} yedi${s[3] != null ? ` · %${Math.round(100 * s[3])}` : ''}` : `${ad}: veri yok`);
  return `<div class="gpl">${T(g.e, 'Ev')} │ ${T(g.d, 'Dep')} │ Lig ${num(g.l[0], 1)} gol${g.l[1] != null ? ` · %${Math.round(100 * g.l[1])}` : ''}${g.p != null ? ` │ profil %${Math.round(100 * g.p)}` : ''}${g.y != null ? ` │ yarı modeli %${Math.round(100 * g.y)}${g.yl ? ` (1Y ${num(g.yl[0], 1)}–${num(g.yl[1], 1)}, 2Y ${num(g.yl[2], 1)}–${num(g.yl[3], 1)} gol beklentisi)` : ''}` : ''}${gpTag(g.g)}</div>`;
}
function listCard(L, title, info, cls, past) {
  const top = L.legs.slice(0, 7), more = L.legs.slice(7);
  const row = (l, i) => `<div class="kleg"><div>${past ? mark(l.res) + ' ' : `${i + 1}. `}<b>${esc(l.h)} – ${esc(l.a)}</b>${scs(l)}${liveTag(l)}${l.label && /^C/.test(l.mk) ? `<div class="klabel">${esc(l.label)}</div>` : ''}<div class="muted">${hm(l.t)} · ${esc(l.ln || l.lg)}${!past && l.pm != null && l.pd != null ? ` · oran ${pct(l.pm)}, çizgiler ${pct(l.pd)}` : ''}${past ? '' : mvTag(l.mv)}</div>${!past && l.sk && l.p >= 0.3 ? `<div class="skn">Skor tahmini İY ${l.sk[2]}-${l.sk[3]} · MS ${l.sk[0]}-${l.sk[1]}: bu seçim tutma ihtimali en yüksek maçlardan biri ama yine de ${pct(1 - l.p)} ihtimalle tutmaz.</div>` : ''}${gpLine(l)}</div>
    <div class="kpick"><b>${pct(l.p)}</b><div class="muted">${l.odd ? `oran ${o2(l.odd)}` : `adil ${o2(1 / l.p)}`}</div>${tyTag(l)}${l.dg ? `<div class="hit" style="font-size:12px" title="öğrenme motorunun kanıtladığı pazar sapmasıyla">değer +%${Math.round(100 * l.dg)}</div>` : ''}${past ? '' : oynaBtn({ ...l, label: l.label || labelOfMk(l.mk) })}</div></div>`;
  const exp = top.reduce((s, l) => s + l.p, 0);
  return `<div class="card kcard ${cls}"><h2>${title} <span class="tag">${past ? `${L.hits ?? 0} / 7 tuttu · beklenen ${num(exp, 1)}` : `beklenen ${num(exp, 1)} / 7`}</span></h2>
    ${!past && exp < 2.5 ? `<div class="rare">Nadir bahis türü: bu listedeki 7 maçtan ortalama <b>${num(exp, 1)}</b> tanesi tutar, yani çoğu yatar. Bu normaldir ve listenin kötü olduğu anlamına gelmez; kupon yapılmaz, istenirse tek tek ve çok küçük tutarla oynanır.</div>` : ''}
    ${past ? '' : `<p class="muted" style="margin:0 0 6px">${info}</p>`}${top.map(row).join('')}
    ${more.length && !past ? `<details><summary class="muted">Sıradaki ${more.length} maç</summary>${more.map((l, i) => row(l, i + 7)).join('')}</details>` : ''}
    <div class="ktot"><span>Beklenen tutan <b>${num(exp, 1)} / 7</b></span><span>7'si birden: <b>${oneIn(top.reduce((s, l) => s * l.p, 1))}</b></span></div></div>`;
}
const oneIn = (q) => { const x = 1 / q; return x >= 1e6 ? `${num(x / 1e6, 0)} milyonda 1` : x >= 1e3 ? `${Math.round(x / 1e3)} binde 1` : `${Math.round(x)}'de 1`; };

function trial(G, today, title) {
  const ds = Object.keys(G.days).sort(), first = ds.find((d) => G.days[d].combo), S = G.sum || {};
  if (!first) return '';
  const run = ds.filter((d) => d >= first).slice(0, 15), res = run.map((d) => G.days[d].combo?.res || (d < today ? '-' : '·'));
  const won = res.filter((r) => r === 'W').length, lost = res.filter((r) => r === 'L').length, ps = run.map((d) => G.days[d].combo?.p).filter(Boolean), avgP = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0.65;
  return `<div class="card"><h2>${title} <span class="tag">${run.length}. gün</span></h2>
    <div class="streak">${Array.from({ length: 15 }, (_, i) => { const r = res[i]; return `<span class="${r === 'W' ? 'w' : r === 'L' ? 'l' : ''}">${r === 'W' ? '✓' : r === 'L' ? '✗' : i + 1}</span>`; }).join('')}</div>
    <p style="margin:8px 0 0">Tutan <b>${won}</b> · yatan <b>${lost}</b> · şu anki seri <b>${S.combo?.streak ?? 0}</b> gün · en uzun seri <b>${S.combo?.best ?? 0}</b></p>
    <p class="muted" style="margin:6px 0 0">Gerçekçi beklenti: kuponların ortalama tutma olasılığı %${Math.round(avgP * 100)}. 15 günde ortalama ${num(avgP * 15, 0)} tutar; 15'inin art arda tutma olasılığı yaklaşık ${oneIn(avgP ** 15)}.</p></div>`;
}
/**
 * 15 gunluk seri karti (pipeline'daki store.seri[k]): 15 kutu, seri numarasi, ozet ve kapanmis seriler. cok: Teyitli 2'li gibi
 * gunde birden cok kupon (kutuda tutan/kupon). Seri bitince ertesi gun yeni seri baslar.
 */
function seriCard(S, title, cok = false) {
  if (!S?.gunler) return '';
  const o = S.ozet || {}, cell = (g, i) => {
    const t = g.d.slice(8, 10) + '.' + g.d.slice(5, 7), lab = cok && g.n ? `${g.w ?? 0}/${g.n}` : null;
    if (g.r === 'W') return `<span class="w" title="${t}">${lab || '✓'}</span>`;
    if (g.r === 'L') return `<span class="l" title="${t}">${lab || '✗'}</span>`;
    if (g.r === 'K') return `<span class="k" title="${t}">${lab}</span>`;
    if (g.r === 'V') return `<span class="v" title="${t} · iade">–</span>`;
    if (g.r === '-') return `<span class="y" title="${t} · kupon yok">·</span>`;
    return `<span class="${i + 1 === S.gun ? 'bug' : ''}" title="${t}">${cok && g.n ? `${g.w || 0}/${g.n}?` : i + 1}</span>`; };
  const ozetSatir = cok
    ? `Kupon <b>${o.tutan ?? 0}/${o.bitenKupon ?? 0}</b> tuttu (beklenen ${num(o.beklenen ?? 0, 1)}) · ${o.bitenKupon ? `100 TL/kupon → <b class="${o.ret / o.bitenKupon >= 1 ? 'hit' : 'miss'}">${Math.round((100 * o.ret) / o.bitenKupon).toLocaleString('tr-TR')} TL</b>` : 'sonuç bekleniyor'}<br>Hepsi tutan gün <b>${o.W ?? 0}</b> · karışık <b>${o.K ?? 0}</b> · hiç tutmayan <b>${o.L ?? 0}</b>${o.yok ? ` · kupon çıkmayan ${o.yok}` : ''} · şu anki seri <b>${o.seri ?? 0}</b> gün`
    : `Tutan <b>${o.W ?? 0}</b> · yatan <b>${o.L ?? 0}</b>${o.V ? ` · iade ${o.V}` : ''}${o.yok ? ` · kupon çıkmayan ${o.yok}` : ''} · beklenen ${num(o.beklenen ?? 0, 1)} · şu anki seri <b>${o.seri ?? 0}</b> gün · en uzun <b>${o.enUzun ?? 0}</b>`;
  const G = (S.gecmis || []).slice().reverse(), gl = (x) => `<div class="pa-k"><span>Seri ${x.no} · ${x.start.slice(8, 10)}.${x.start.slice(5, 7)}–${x.end.slice(8, 10)}.${x.end.slice(5, 7)}</span><span>${cok ? `<b>${x.tutan}/${x.bitenKupon}</b> kupon · 100 TL → ${x.bitenKupon ? Math.round((100 * x.ret) / x.bitenKupon) : 0} TL` : `<b>${x.W}/${x.W + x.L}</b> tuttu · en uzun seri ${x.enUzun}`}</span></div>`;
  return `<div class="card"><h2>${title} <span class="tag">Seri ${S.no} · ${S.gun}. gün</span></h2>
    <div class="streak">${S.gunler.map(cell).join('')}</div>
    <p style="margin:8px 0 0">${ozetSatir}</p>
    <p class="muted" style="margin:6px 0 0;font-size:12.5px">${S.start.slice(8, 10)}.${S.start.slice(5, 7)} – ${S.ozet?.end ? `${S.ozet.end.slice(8, 10)}.${S.ozet.end.slice(5, 7)}` : ''} · 15. gün bitince sonuçlar kesinleşir ve ertesi gün Seri ${S.no + 1} başlar.${cok ? ' Kutuda o günün tutan / toplam kupon sayısı yazar.' : ''}</p>
    ${G.length ? `<p class="muted" style="margin:10px 0 4px"><b>Önceki seriler</b></p>${G.map(gl).join('')}` : ''}</div>`;
}
const TL = (v) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(Math.round(v)).toLocaleString('tr-TR')} TL`;
function chart(series) {
  const all = series.flatMap((s) => s.pts.map((p) => p[1])); if (!all.length) return '';
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all), n = Math.max(...series.map((s) => s.pts.length)), W = 320, H = 120, P = 6;
  const x = (i, len) => P + (len <= 1 ? 0 : (i / (len - 1)) * (W - 2 * P)), y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - 2 * P);
  return `<svg viewBox="0 0 ${W} ${H}"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(255,255,255,.25)" stroke-dasharray="4 4"/>
    ${series.map((s) => `<polyline fill="none" stroke="${s.col}" stroke-width="2.5" points="${s.pts.map((p, i) => `${x(i, s.pts.length).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}"/>`).join('')}</svg>
    <div class="muted" style="font-size:12px">${series.map((s) => `<span style="color:${s.col}">━</span> ${s.name}: <b>${TL(s.pts[s.pts.length - 1]?.[1] || 0)}</b>`).join(' · ')}</div>`;
}
const COLS = ['#7aa2ff', '#ffb454', '#58e08f', '#ff6b6b', '#c58cff', '#4dd0e1', '#f48fb1', '#d4e157'];
function kasaCard(O, title, listNames = {}) {
  if (!O?.kasa) return ''; const S = [];
  if (O.kasa.combo.length) S.push({ name: 'Günlük kombine', pts: O.kasa.combo, col: COLS[0] });
  Object.entries(O.kasa.lists || {}).forEach(([k, pts], i) => { if (pts.length) S.push({ name: listNames[k] || k, pts, col: COLS[i + 1] }); });
  if (!S.length) return '';
  return `<div class="card kasa"><h2>${title} <span class="tag">sanal</span></h2>${chart(S)}
    <p class="muted" style="margin:6px 0 0">Gerçek para değil: her günlük kombineye ${O.kasa.stake.combo} TL${Object.keys(O.kasa.lists || {}).length ? `, listelerdeki her maça tek tek ${O.kasa.stake.list} TL` : ''} yatırılmış gibi hesaplanır (o günkü iddaa oranıyla; iptal maç 1,00). Kasanın uzun vadede sıfırın üstünde kalıp kalmadığı, "tuttu" hissinden çok daha doğru ölçüdür; 100–200 kupondan önce karar vermeyin.</p></div>`;
}
function clvCard(O, title) {
  const c = O?.clv?.combo; if (!c || !c.n) return '';
  const l = Object.entries(O.clv.lists || {}).filter(([, v]) => v.n);
  const v = c.avg > 0.005 ? '<b class="hit">Olumlu</b>: seçimlerimiz sonradan düşen oranlara denk geliyor, yani piyasa bizim yönümüze hareket ediyor. Kalıcı olursa gerçek bir avantaj işaretidir.' : c.avg < -0.005 ? '<b class="miss">Olumsuz</b>: seçtiğimiz oranlar sonradan yükseliyor, piyasa bize katılmıyor. Kalıcı olursa avantaj yok demektir.' : 'Nötr: piyasa ne bize doğru ne karşı hareket ediyor.';
  return `<div class="card"><h2>${title} <span class="tag">${c.n} seçim</span></h2>
    <p style="margin:0">Ortalama: <b class="${c.avg > 0 ? 'hit' : c.avg < 0 ? 'miss' : ''}">${c.avg >= 0 ? '+' : ''}%${num(c.avg * 100, 1)}</b> · lehimize olan: %${Math.round(c.pos * 100)}</p>
    ${l.length ? `<p class="muted" style="margin:4px 0 0">${l.map(([k, x]) => `${k}: ${x.avg >= 0 ? '+' : ''}%${num(x.avg * 100, 1)} (${x.n})`).join(' · ')}</p>` : ''}
    <p class="muted" style="margin:6px 0 0">${v} Profesyonellerin ölçütü budur: aldığınız oran maç başlamadan önceki son orandan iyiyse (+), sonuçlar ne olursa olsun uzun vadede kazanma şansı vardır. 15 günlük sonuç şansa çok bağlıdır, kapanış oranı 2–3 haftada daha net konuşur.</p></div>`;
}
function weeklyCard(O, title, lists = []) {
  const W = (O?.weeks || []).filter((w) => w.combo.n || Object.keys(w.lists).length).slice(-6).reverse(); if (!W.length) return '';
  const dd = (d) => `${d.slice(8)}.${d.slice(5, 7)}`;
  return `<div class="card"><h2>${title}</h2><table class="ktab"><tr><th>Hafta</th><th>Kombine</th><th>Kasa</th><th>CLV</th>${lists.map(([, n]) => `<th>${n}</th>`).join('')}</tr>
    ${W.map((w) => `<tr><td>${dd(w.w)}</td><td>${w.combo.n ? `${w.combo.won}/${w.combo.n} <span class="muted">(${num(w.combo.exp, 1)})</span>` : '–'}</td><td class="${w.combo.pl > 0 ? 'hit' : w.combo.pl < 0 ? 'miss' : ''}">${w.combo.n ? TL(w.combo.pl) : '–'}</td><td>${w.clv == null ? '–' : `${w.clv >= 0 ? '+' : ''}%${num(w.clv * 100, 1)}`}</td>
      ${lists.map(([k]) => { const x = w.lists[k]; return `<td>${x ? `${x.hits}/${x.days * 7} <span class="muted">(${num(x.exp, 1)})</span>` : '–'}</td>`; }).join('')}</tr>`).join('')}</table>
    <p class="muted" style="margin:6px 0 0">Parantez içi: olasılıklara göre beklenen. Gerçekleşen beklenene yakınsa sistem dürüst çalışıyor; sürekli üstündeyse avantaj, altındaysa kalibrasyon sorunu vardır.</p></div>`;
}
/** Basketbol ogrenme motoru karti + kuponlardaki ev/deplasman dagilimi (son gunler, gercek sonuclar). */
function bOgrenCard(B) {
  const O = B.ogren, side = { ev: [0, 0, 0], dep: [0, 0, 0] }, seen = new Set();
  for (const d of Object.values(B.days || {})) for (const k of ['combo', 'orta', 'surpriz']) for (const l of d[k]?.legs || []) {
    if (seen.has(l.id + l.mk)) continue; seen.add(l.id + l.mk);
    const sd = /^(1|H1|IH1)/.test(l.mk) ? 'ev' : /^(2|H2|IH2)/.test(l.mk) ? 'dep' : null; if (!sd) continue;
    side[sd][0]++; if (l.res === 'W' || l.res === 'L') { side[sd][1]++; side[sd][2] += l.res === 'W' ? 1 : 0; } }
  const row = (t, [n, d, w]) => `<div>${t}: <b>${n}</b> seçim${d ? ` · sonuçlanan ${d}, tutan <b>${w}</b> (%${Math.round(100 * w / d)})` : ''}</div>`;
  const aile = O ? Object.values(O.aile || {}).filter((a) => a.n >= 30) : [];
  return `<div class="card"><h2>Basketbol öğrenme motoru <span class="tag">${O ? `${O.n} maç öğrenildi` : 'başlıyor'}</span></h2>
    ${O ? O.bulgular.map((b) => `<p style="margin:0 0 6px">${esc(b)}</p>`).join('') : '<p class="muted" style="margin:0">Öğrenme kaydı ilk veri güncellemesinde başlar.</p>'}
    ${aile.length ? `<table class="t" style="margin-top:6px"><thead><tr><th>Aile</th><th>Maç</th><th>Tutan</th><th>iddaa bekledi</th></tr></thead><tbody>${aile.map((a) => `<tr><td>${esc(a.ad)}${a.kabul ? ' ✓' : ''}</td><td>${a.n}</td><td><b>${a.tutan}</b></td><td>${num(a.beklenen, 0)}</td></tr>`).join('')}</tbody></table>` : ''}
    <p class="muted" style="margin:10px 0 4px"><b>Kuponlardaki taraf dağılımı</b> (son günler)</p>${row('Ev sahibi tarafı', side.ev)}${row('Deplasman tarafı', side.dep)}
    <p class="muted" style="margin:8px 0 0;font-size:12.5px">Kuponlar artık iddaa ihtimaliyle kuruluyor; NCAA'da güçlü takımlar zayıf rakipleri çoğunlukla kendi salonunda ağırladığı için ev sahibi seçimleri yine fazla olabilir, ama artık modelin ev avantajı abartısından gelmiyor. ✓ işaretli aileler düzeltiliyor.</p></div>`;
}
function basketPart(today, yest) {
  const B = loadDailyB(); if (!B) return '';
  const T = B.days[today] || {}, Y = B.days[yest] || {}, S = B.sum || {}, out = [`<h3 style="margin:4px 4px 8px">Basketbol kuponları · ${dm(today)}</h3>`];
  const TI = [['combo', 'Basketbol banko', 'en az 1,35 · 15 günlük seri', 'bbanko'], ['orta', 'Basketbol orta', 'oran 2,00–3,50', 'bbanko'], ['surpriz', 'Basketbol sürpriz', 'oran 3,50–9,00', 'surpriz']];
  for (const [k, title, rule, cls] of TI) out.push(T[k] ? comboCard(T[k], title, cls) : `<div class="card"><h2>${title} <span class="tag">${rule}</span></h2><p class="muted" style="margin:0">Bugün için kurala uyan kupon yok ya da henüz kurulmadı. Seçimler yalnızca tutma olasılığı yeterince yüksek ve modelin karşı çıkmadığı maçlardan alınır; uygun seçenek yoksa zorla kupon kurulmaz.</p></div>`);
  const yy = TI.filter(([k]) => Y[k]); if (yy.length) { out.push(`<h3 style="margin:14px 4px 8px">Dünün basketbol kuponları</h3>`); for (const [k, title, , cls] of yy) out.push(comboCard(Y[k], 'Dün · ' + title.replace('Basketbol ', ''), cls)); }
  out.push(B.seri?.combo ? seriCard(B.seri.combo, '15 günlük seri · basketbol banko') : trial(B, today, '15 günlük deneme · basketbol banko'));
  const st = TI.map(([k, title]) => [title, S[k]]).filter(([, x]) => x?.days);
  if (st.length) out.push(`<div class="card"><h2>Basketbol kupon karnesi</h2>${st.map(([t, x]) => `<div>${t.replace('Basketbol ', '')}: <b>${x.won}/${x.days}</b> tuttu <span class="muted">(beklenen ${num(x.exp, 1)})</span></div>`).join('')}</div>`);
  out.push(bOgrenCard(B));
  out.push(kasaCard(B.ozet, 'Sanal kasa · basketbol banko')); out.push(clvCard(B.ozet, 'Kapanış oranı · basketbol'));
  out.push(`<details class="card"><summary><b>Basketbol kuponları nasıl kuruluyor?</b></summary><p class="muted" style="margin:8px 0 0">Pazarlar: maç sonucu, handikap, toplam sayı (uzatmalar dahil), ilk yarı toplam ve handikap, çeyrek toplamları. Her seçimin olasılığı iddaa oranından kâr payı temizlenerek bulunur; basketbol öğrenme motoru iddaa'nın sürekli yanıldığı bir aile (ör. ev sahibi favorileri) kanıtlarsa o düzeltme eklenir. Güç modelimiz yalnızca öğrenme motoru onun iddaa'dan iyi olduğunu kanıtlarsa karışır; şu an ikinci görüştür (eskiden sabit karışıyordu ve ev sahibine fazla ihtimal verdiği için kuponlar hep ev sahibine kayıyordu). İlk yarı ve çeyrekler için model, maçın tahmini toplamını ligin ölçülen ilk yarı/çeyrek payıyla böler (NBA, NCAA, G League, NBL, EuroLeague, EuroCup çeyrek skorlarından). Banko: toplam oran 1,35–2,00, en yüksek tutma olasılığı. Orta ve sürpriz: her seçim en az %60 / %57 olasılıklı; yüksek oran zayıf takımla değil, daha çok sayıda sağlam seçimle kurulur. Aynı maçtan tek seçim alınır, MBS kuralına uyulur.</p></details>`);
  return out.join('');
}
const LISTS = { g6: ['6+ gol listesi', 'gol6', 'Maçta 6 ya da daha fazla gol. İki yol birleştirilir: iddaa\'nın “Toplam Gol 6+” oranı ve alt/üst + 1X2 çizgilerinden hesaplanan gol beklentisi. Sıradan bir maçta %6.'],
  kk2: ['İki yarıda karşılıklı gol', 'kk2', 'İlk yarıda da ikinci yarıda da iki takım gol atar. İddaa\'nın “1. ve 2. Yarıda KG” oranı ile çizgilerden hesaplanan değer birleştirilir. Sıradan bir maçta %5.'],
  kkeh: ['İY KG Var · 2Y KG Yok', 'kk2', 'İlk yarıda iki takım da gol atar, ikinci yarıda en az biri gol atamaz (iddaa “1. ve 2. Yarıda KG”: Evet / Hayır). Oran ve gol beklentisinin yarılara bölünmüş hâli birleştirilir. Sıradan bir maçta ~%14. Yeni liste: karnesi birikiyor.'],
  kkhe: ['İY KG Yok · 2Y KG Var', 'kk2', 'İlk yarıda en az biri gol atamaz, ikinci yarıda iki takım da gol atar (Hayır / Evet). Yarıların bağımsız olduğu varsayılır. Sıradan bir maçta ~%22. Yeni liste: karnesi birikiyor.'],
  kkhh: ['İY KG Yok · 2Y KG Yok', 'kk2', 'İki yarıda da karşılıklı gol olmaz (Hayır / Hayır): düşük skorlu, kapalı maçlar. Sıradan bir maçta ~%30. Yeni liste: karnesi birikiyor, ilk günlerde sonuçlara temkinli bak.'],
  u15: ['1,5 Üst listesi (2+ gol)', 'u35', 'En sık tutan gol listesi: maçta en az 2 gol. Listedeki maçlarda ihtimal genelde %75–85, oranı düşüktür (1,15–1,35). Not: iddaa\'nın 1,5 Üst fiyatı gerçekte ~%8 fazla iyimser çıktı; öğrenme motoru bunu sınayıp düzeltir.'],
  u25: ['2,5 Üst listesi (3+ gol)', 'u35', 'Maçta en az 3 gol. Listedeki maçlarda ihtimal genelde %60–75.'],
  u35: ['3,5 Üst listesi (4+ gol)', 'u35', 'Daha gerçekçi gol listesi: maçta en az 4 gol. Listedeki maçlarda ihtimal genelde %45–60.'],
  kgv: ['KG Var listesi', 'kgv', 'Daha gerçekçi gol listesi: iki takım da gol atar. Listedeki maçlarda ihtimal genelde %60–67.'],
  iykg: ['İlk yarı KG Var', 'kk2', 'İlk yarıda iki takım da gol atar. İddaa\'nın “1. Yarı KG” oranı ile gol beklentisinin ilk yarı payından hesaplanan değer birleştirilir. Sıradan bir maçta yaklaşık %20; listedeki maçlarda genelde %25–35.'],
  iu05: ['İlk yarı 0,5 Üst', 'iu', 'İlk yarıda en az 1 gol. En sık tutan gol listesi: listedeki maçlarda ihtimal genelde %75–85. Oranı düşüktür.'],
  iu15: ['İlk yarı 1,5 Üst', 'iu', 'İlk yarıda en az 2 gol. Listedeki maçlarda ihtimal genelde %40–50.'] };
const HFI = { '11': 'İlk yarıyı ev sahibi önde kapatır, maçı da ev sahibi kazanır. Güçlü ev sahibi favorilerinde %35–50.', '22': 'İlk yarıyı deplasman önde kapatır, maçı da deplasman kazanır. Güçlü deplasman favorilerinde %30–45.',
  '10': 'İlk yarı ev sahibi önde, maç berabere biter. Nadir bir sonuç: listedeki maçlarda bile genelde %5–7.', '20': 'İlk yarı deplasman önde, maç berabere biter. Nadir: genelde %5–7.',
  '12': 'Geri dönüş: ilk yarı ev sahibi önde, maçı deplasman kazanır. Çok nadir (%2–4), oranı çok yüksek; tutması şans işidir.', '21': 'Geri dönüş: ilk yarı deplasman önde, maçı ev sahibi kazanır. Çok nadir (%3–5), oranı çok yüksek.',
  '01': 'İlk yarı berabere, maçı ev sahibi kazanır. Ev sahibi favorilerinde %15–20.', '00': 'İlk yarı da maç da berabere. Az gollü, dengeli maçlarda %15–20.', '02': 'İlk yarı berabere, maçı deplasman kazanır. Deplasman favorilerinde %13–18.' };
const hfName = (k) => `${k[0]}/${k[1]}`;
for (const [k, info] of Object.entries(HFI)) LISTS['hf' + k] = [`İY/MS ${hfName(k)}`, 'iyms', info + ' İddaa\'nın İY/MS oranı ile gol beklentisinden (iki yarıya bölünmüş) hesaplanan değer birleştirilir.'];
LISTS.msu25 = ['MS ve 2,5 Üst', 'cmb', 'Maçı kazanan taraf ve maçta en az 3 gol. Her maç için daha olası olan taraf (1 ya da 2) seçilir. İddaa\'nın “MS ve 2,5 Alt/Üst” oranı ile gol beklentisinden hesaplanan değer birleştirilir; ikisi bu pazarda neredeyse birebir örtüşüyor.'];
LISTS.msu35 = ['MS ve 3,5 Üst', 'cmb', 'Maçı kazanan taraf ve maçta en az 4 gol. Güçlü favorilerin gollü maçlarında çıkar; olasılıklar 2,5\'e göre belirgin düşüktür, oranlar yüksektir.'];
LISTS.mskg = ['MS ve KG Var', 'cmb', 'Maç sonucu ve iki takımın da gol atması. Her maç için 1, X ya da 2\'den en olası olanı seçilir; dengeli maçlarda “X ve KG Var” (1-1, 2-2) öne çıkabilir.'];
LISTS.ukg = ['2,5 Üst ve KG Var', 'cmb', 'Maçta en az 3 gol ve iki takımın da gol atması (2-1, 1-2, 2-2, 3-1 …). Taraf seçmez; gollü, karşılıklı oynanan maçlar.'];
LISTS.msa25 = ['MS ve 2,5 Alt', 'cmb', 'Kazanan taraf ve en fazla 2 gol: 1-0, 2-0 (ya da 0-1, 0-2). Favorinin az gollü kazandığı maçlar; her maç için daha olası taraf seçilir.'];
LISTS.msa35 = ['MS ve 3,5 Alt', 'cmb', 'Kazanan taraf ve en fazla 3 gol: 1-0, 2-0, 2-1, 3-0 (ya da tersleri). Favorilerde en sık tutan birleşik seçenektir; “MS ve 3,5 Üst”ün tam tersidir.'];
LISTS.msx = ['MS X ve Alt', 'cmb', 'Beraberlik ve az gol. Dikkat: “MS X ve 2,5 Alt” ile “MS X ve 3,5 Alt” aynı sonuçtur, çünkü beraberlikte gol sayısı çifttir; ikisi de yalnızca 0-0 ya da 1-1 ile tutar. iddaa ikisini ayrı fiyatladığı için her maçta oranı yüksek olan barem seçilir.'];
LISTS.akg = ['2,5 Alt ve KG Var', 'cmb', 'Dikkat: bu seçenek yalnızca 1-1 ile tutar (en fazla 2 gol ve iki takım da gol atar). Olasılıklar düşüktür (%10–14), oranlar yüksektir; dengeli, az gollü maçlar seçilir.'];
LISTS.aky = ['2,5 Alt ve KG Yok', 'cmb', 'En fazla 2 gol ve bir takım gol atamaz: 0-0, 1-0, 0-1, 2-0, 0-2. Az gollü, tek taraflı ya da kilitli maçlarda en sık tutan seçenek.'];
export const CMBL = [['msu25', 'MS & 2,5 Üst'], ['msu35', 'MS & 3,5 Üst'], ['msa25', 'MS & 2,5 Alt'], ['msa35', 'MS & 3,5 Alt'], ['msx', 'MS X & Alt'], ['mskg', 'MS & KG Var'], ['ukg', '2,5 Üst & KG Var'], ['akg', '2,5 Alt & KG Var'], ['aky', '2,5 Alt & KG Yok']];
export const GOL = [['kgv', 'KG Var'], ['iu05', 'İY 0,5 Üst'], ['u15', '1,5 Üst'], ['u25', '2,5 Üst'], ['u35', '3,5 Üst'], ['iu15', 'İY 1,5 Üst'], ['iykg', 'İY KG'], ['g6', '6+ gol · sürpriz'], ['kk2', '2 yarı KG · sürpriz'], ['kkeh', 'İY Var · 2Y Yok'], ['kkhe', 'İY Yok · 2Y Var'], ['kkhh', 'İY Yok · 2Y Yok']];
export const HFORD = ['11', '22', '10', '20', '12', '21', '01', '00', '02'];
const LN = { g6: '6+ gol', kk2: '2 yarı KG', kkeh: 'İY Var/2Y Yok', kkhe: 'İY Yok/2Y Var', kkhh: 'İY Yok/2Y Yok', u15: '1,5 Üst', u25: '2,5 Üst', u35: '3,5 Üst', kgv: 'KG Var', iykg: 'İY KG', iu05: 'İY 0,5Ü', iu15: 'İY 1,5Ü', msu25: 'MS+2,5Ü', msu35: 'MS+3,5Ü', mskg: 'MS+KG', ukg: '2,5Ü+KG', msa25: 'MS+2,5A', msa35: 'MS+3,5A', msx: 'X+Alt', akg: '2,5A+KG', aky: '2,5A+KGY', ...Object.fromEntries(HFORD.map((k) => ['hf' + k, 'İY/MS ' + hfName(k)])) };
const RESEARCH = `<details class="card"><summary><b>Neden 7 maçta 1-2 tutuyor?</b> <span class="muted">(araştırma)</span></summary>
    <p class="muted" style="margin:8px 0 0">22 Avrupa liginin 2021-2026 arasındaki 41.373 maçında (football-data.co.uk, Pinnacle kapanış oranları) test ettim. Oranlardan hesaplanan olasılık gerçekle çok iyi uyuştu: bahisçinin en yüksek gördüğü %1'lik maçlarda bile 6+ gol %28,5, iki yarıda KG %13,5 oranında çıktı. Lig, güç farkı ve gol ortalaması gibi ek bilgiler eklemek tahmini iyileştirmedi; yani bu pazarlarda piyasayı geçmek çok zor. Bu yüzden 7 maçlık listede ortalama 1–2 maç tutması normal; liste “en olası maçlar”dır, kombine değildir. Daha sık tutan seçenek isterseniz 3,5 Üst ve KG Var listelerine bakın.</p>
    <p class="muted" style="margin:6px 0 0">${icon('trending-down')} işareti: 2,5 Üst oranı ilk görüldüğü andan bu yana belirgin düştü, yani piyasaya gol yönünde para geliyor (profesyonellerin takip ettiği “düşen oran” sinyali).</p></details>`;
const needDaily = (busy) => `<div class="card"><h2>Günlük <span class="tag">gerçek oranlar</span></h2><p class="muted">Günlük banko kombine, basketbol kuponları ve gol listeleri her sabah iddaa oranlarıyla hazırlanır.</p>
    <button id="k-dd" class="primary" style="width:100%">${busy ? 'İndiriliyor…' : 'Günlük verisini indir'}</button></div>`;
/** Veri hattinin son guncellemesi: 2 saatten eskiyse gecikme oldugu acikca yazilir. */
const stale = (G) => { const age = Date.now() - Date.parse(G.updated || 0); return age > 2 * 36e5 ? `<b class="miss">Veri hattı gecikti</b>: son güncelleme ${hm(G.updated)}. Birazdan kendiliğinden gelir; aşağıdaki “Yenile” ile kontrol edebilirsin.` : `Kuponlar sabah 07:00'den sonra iddaa bülteniyle kurulur (son güncelleme ${hm(G.updated)}).`; };
const days = () => ({ today: istDay(Date.now()), yest: istDay(Date.now() - 864e5) });
/** Bolum dugmelerindeki kisa durum yazisi. */
export function dailyBadges() {
  const G = loadDaily(), Bk = loadDailyB(), { today, yest } = days(), out = {};
  const T = G?.days[today], Y = G?.days[yest];
  if (G) {
    { const B3 = [T?.combo, T?.combo2, T?.combo3].filter(Boolean); out.banko = B3.length ? `bugün ${B3.map((c) => `${o2(c.odds)}${c.res === 'W' ? ' ✓' : c.res === 'L' ? ' ✗' : ''}`).join(' · ')}` : 'bugün hazırlanıyor'; }
    for (const k of Object.keys(LISTS)) out[k] = Y?.[k] ? `dün ${Y[k].hits ?? 0}/7 tuttu` : T?.[k] ? 'bugün hazır' : 'hazırlanıyor';
    const nG = GOL.filter(([k]) => T?.[k]).length; out.gol = nG ? `bugün ${nG} liste hazır` : 'hazırlanıyor';
    out.msgol = T?.cmbA || T?.cmbB || T?.cmbC ? `bugün ${[T.cmbA, T.cmbB, T.cmbC].filter(Boolean).map((c) => o2(c.odds)).join(' · ')}` : Y?.cmbA ? `dün ${Y.cmbA.res === 'W' ? '✓' : Y.cmbA.res === 'L' ? '✗' : '…'}` : 'hazırlanıyor';
    { const t3 = T?.t3 || [], t3o = t3.filter((c) => !c.res).length; out.t3 = t3.length ? `bugün ${t3.length} kupon${t3o ? ` · ${t3o} sürüyor` : ''}` : 'maça 2 saat kala kurulur'; out.h4 = out.t3; }
    { const H = T?.hs || [], n4 = H.filter((c) => c.tur === 'ms4' || c.tur === 'g4'), ny = H.filter((c) => /^(y|az\d)/.test(c.tur)), op = (L) => L.filter((c) => !c.res).length;
      out.hsm = H.some((c) => /^azm/.test(c.tur)) ? 'MS 1/2 + Gol · 4–5 maç' : 'bugün + 2 gün'; out.hsg = T?.gs ? '6+ gol · 2 yarı KG · en iyi 6' : 'bugün + 2 gün';
      out.hs4 = n4.length ? `${n4.length} kupon · 3 gün${op(n4) ? ` · ${op(n4)} sürüyor` : ''}` : 'bugün + 2 gün'; out.hsy = ny.length ? `${ny.map((c) => `${c.hedef} (${c.legs.length} maç)`).join(' · ')}` : 'bugün + 2 gün'; }
    out.iyms = T?.hf11 ? 'bugün 9 liste hazır' : Y?.hf11 ? `dün 1/1 ${Y.hf11.hits ?? 0}/7` : 'hazırlanıyor';
    out.karne = G.sum?.combo?.days ? `kombine ${G.sum.combo.won}/${G.sum.combo.days}` : 'sonuçlar birikiyor';
    const t2 = T?.t2 || [], t2o = t2.filter((c) => !c.res).length; out.teyit = t2.length ? `bugün ${t2.length} kupon${t2o ? ` · ${t2o} sürüyor` : ''}` : 'maça 2 saat kala kurulur';
    const dg = (T?.deger?.items || []).filter((l) => Date.parse(l.t) > Date.now()).length; out.deger = dg ? `şu an ${dg} değerli oran` : 'şu an değerli oran yok';
  }
  if (Bk) { const t = Bk.days[today] || {}, n = ['combo', 'orta', 'surpriz'].filter((k) => t[k]).length; out.basket = n ? `bugün ${n} kupon` : 'bugün kupon yok'; }
  return out;
}
function listPart(G, k, today, yest) {
  const [title, cls, info] = LISTS[k], T = G.days[today], Y = G.days[yest], S = G.sum?.[k];
  const parts = [`<h3 style="margin:4px 4px 8px">${title} · ${dm(today)}</h3>`];
  parts.push(T?.[k] ? listCard(T[k], title, info, cls, false) : `<div class="card"><h2>${title}</h2><p class="muted" style="margin:0">${T?.eksik?.[k] ? `Bugün iddaa'da bu bahsi açık ve henüz başlamamış bu liste için ölçütü geçen yalnızca <b>${T.eksik[k][0]}</b> maç var; ${['g6', 'kk2', 'kkeh', 'kkhe', 'kkhh'].includes(k) ? 'bu düşük ihtimalli pazarlarda liste kısa ve seçici tutulur (en az 3 maç); zorla doldurulmaz' : k === 'iykg' ? 'liste en az 4 sağlam maçla kurulur' : 'liste en az 7 maçla kurulur'}. Veri hattı her turda (yaklaşık saatte bir) yeniden dener; maç detayları geldikçe sayı artabilir.` : `Bugün için henüz hazır değil. ${stale(G)}`}</p>${info ? `<p class="muted" style="margin:6px 0 0;font-size:12.5px">${info}</p>` : ''}</div>`);
  if (Y?.[k]) parts.push(listCard(Y[k], `Dün · ${title}`, '', cls, true));
  const ds = Object.keys(G.days).sort().filter((d) => d < today && G.days[d][k]).slice(-10).reverse();
  if (ds.length) parts.push(`<div class="card"><h2>Son günler <span class="tag">${S ? `${S.hits ?? 0} maç tuttu · beklenen ${num(S.exp ?? 0, 1)}` : ''}</span></h2><table class="ktab"><tr><th>Gün</th><th>Tutan</th><th>Beklenen</th></tr>
    ${ds.map((d) => { const L = G.days[d][k], e = L.legs.reduce((a, l) => a + l.p, 0); return `<tr><td>${d.slice(8)}.${d.slice(5, 7)}</td><td><b>${L.hits ?? 0}</b>/${L.legs.length}</td><td class="muted">${num(e, 1)}</td></tr>`; }).join('')}</table></div>`);
  if (k === 'g6' || k === 'kk2') parts.push(RESEARCH);
  return parts.join('');
}
function bankoPart(G, today, yest) {
  const T = G.days[today], Y = G.days[yest];
  return [`<h3 style="margin:4px 4px 8px">Günlük · ${dm(today)}</h3>`,
    T?.combo ? comboCard(T.combo, 'Banko 2\'li #1') : `<div class="card"><h2>Günlük banko kuponları</h2><p class="muted">Bugün için henüz kurulmadı. ${stale(G)}</p></div>`,
    T?.combo2 ? comboCard(T.combo2, 'Banko #2') : '', T?.combo3 ? comboCard(T.combo3, 'Banko #3') : '',
    T?.combo ? `<p class="muted" style="margin:-4px 6px 12px;font-size:12.5px">Üç banko kupon birbirinden farklı maçlardan kurulur; bir maç günün kuponlarından yalnızca birinde yer alır.</p>` : '',
    G.seri?.combo ? seriCard(G.seri.combo, '15 günlük seri · banko #1') : trial(G, today, '15 günlük deneme · banko #1'),
    G.sum?.combo2?.days ? `<div class="card"><h2>Banko #2 ve #3 karnesi</h2><div class="pa-k"><span>Banko #2</span><span><b>${G.sum.combo2.won}/${G.sum.combo2.days}</b> tuttu (beklenen ${num(G.sum.combo2.exp, 1)})</span></div>${G.sum.combo3?.days ? `<div class="pa-k"><span>Banko #3</span><span><b>${G.sum.combo3.won}/${G.sum.combo3.days}</b> tuttu (beklenen ${num(G.sum.combo3.exp, 1)})</span></div>` : ''}</div>` : '',
    Y?.combo ? comboCard(Y.combo, `Dün · banko #1 · ${dm(yest)}`) : '', Y?.combo2 ? comboCard(Y.combo2, 'Dün · banko #2') : '', Y?.combo3 ? comboCard(Y.combo3, 'Dün · banko #3') : '',
    `<details class="card"><summary><b>Kombine nasıl kuruluyor?</b></summary><p class="muted" style="margin:8px 0 0">Kombine iddaa'nın gerçek oranlarıyla kurulur: her seçimin olasılığı oranlardan kâr payı temizlenerek bulunur, istatistik modeli açıkça karşı çıkıyorsa seçim alınmaz; toplam oranı 1,35–1,45 olan, MBS kuralına uyan ve tutma olasılığı en yüksek 2–3'lü seçilir. Sonuçlar biriktikçe oran olasılıkları gerçekleşen oranlara göre kendiliğinden düzeltilir. Son güncelleme ${hm(G.updated)}.</p></details>`].join('');
}
function karnePart(G, today) {
  const S = G.sum || {}, parts = [`<h3 style="margin:4px 4px 8px">Karne ve sanal kasa · futbol</h3>`];
  parts.push(kasaCard(G.ozet, 'Sanal kasa · futbol', LN)); parts.push(clvCard(G.ozet, 'Kapanış oranı (CLV) · futbol'));
  const rows = Object.entries(LN).filter(([k]) => S[k]?.days);
  if (S.combo?.days || rows.length) parts.push(`<div class="card"><h2>Toplam karne</h2><table class="ktab"><tr><th></th><th>Gün</th><th>Tutan</th><th>Beklenen</th></tr>
    ${S.combo?.days ? `<tr><td><b>Günlük kombine</b></td><td>${S.combo.days}</td><td><b>${S.combo.won}</b></td><td class="muted">${num(S.combo.exp ?? 0, 1)}</td></tr>` : ''}
    ${rows.map(([k, n]) => `<tr><td>${n}</td><td>${S[k].days}</td><td><b>${S[k].hits}</b> / ${S[k].days * 7}</td><td class="muted">${num(S[k].exp ?? 0, 1)}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Listelerde her gün ilk 7 maç sayılır. Tutan sayısı beklenene yakınsa olasılıklar dürüst demektir; sürekli üstündeyse avantaj, altındaysa kalibrasyon sorunu vardır.</p></div>`);
  parts.push(weeklyCard(G.ozet, 'Haftalık rapor · futbol', []));
  const ds = Object.keys(G.days).sort(), pastDays = ds.filter((d) => d < today).slice(-14).reverse(), keys = Object.keys(LN);
  if (pastDays.length) parts.push(`<div class="card"><h2>Son günler</h2><table class="ktab"><tr><th>Gün</th><th>Kombine</th><th>Listeler (tutan/7)</th></tr>
    ${pastDays.map((d) => { const x = G.days[d]; return `<tr><td>${d.slice(8)}.${d.slice(5, 7)}</td><td>${x.combo ? (x.combo.res === 'W' ? '✓ ' : x.combo.res === 'L' ? '✗ ' : '… ') + o2(x.combo.odds) : '–'}</td><td class="muted" style="font-size:12.5px">${keys.filter((k) => x[k]).map((k) => `${LN[k]} <b>${x[k].hits ?? 0}</b>`).join(' · ') || '–'}</td></tr>`; }).join('')}</table></div>`);
  if (parts.length === 1) parts.push('<div class="card muted">Sonuçlar birikiyor; ilk günler bitince burada görünecek.</div>');
  return parts.join('');
}
/** Kombine sekmesinin gunluk bolumleri: banko, basket, g6, kk2, u35, kgv, karne. */
export function dailySection(key, busy) {
  const { today, yest } = days();
  if (key === 'basket') return basketPart(today, yest) || needDaily(busy);
  if (key === 'tarih') return tarihPart(loadDaily(), loadDailyB()) || needDaily(busy);
  if (key === 'ogren') return saglikCard(loadDaily()) + (ogrenPart(read('fg_ogren', null)) || `<div class="card"><h2>Öğrenme motoru</h2><p class="muted" style="margin:0">${busy ? 'Rapor iniyor…' : 'Motor raporu henüz inmedi. Aşağıdaki Yenile düğmesine bas; rapor her sabah 07:00 civarında güncellenir.'}</p></div>`);
  const G = loadDaily(); if (!G) return needDaily(busy);
  if (key === 'banko') return bankoPart(G, today, yest);
  if (key === 'karne') return karnePart(G, today);
  if (key === 'gol') { const k = GOL.some(([x]) => x === read('kb_gol', 'kgv')) ? read('kb_gol', 'kgv') : 'kgv';
    return `<div class="chips" id="k-sub">${GOL.map(([v, l]) => `<button data-sub="${v}" class="${k === v ? 'primary' : ''}">${l}</button>`).join('')}</div>` + listPart(G, k, today, yest); }
  if (key === 'iyms') { const k = HFORD.includes(read('kb_hf', '11')) ? read('kb_hf', '11') : '11';
    return `<div class="card"><h2>İY / MS <span class="tag">ilk yarı / maç sonu</span></h2><p class="muted" style="margin:0">İlk rakam ilk yarı, ikinci rakam maç sonucu; <b>0 = beraberlik</b>. Örnek: 1/0 = ilk yarı ev sahibi önde, maç berabere. Bir maç birden fazla İY/MS listesinde görünebilir: bunlar aynı maçın farklı sonuç ihtimalleridir, aynı anda tutmazlar, birlikte oynanmaz. Her seçenek için günün en olası 7 maçı listelenir.</p></div>`
      + hfPair(G.days[today]) + `<div class="chips hf" id="k-sub">${HFORD.map((v) => `<button data-sub="hf${v}" class="${k === v ? 'primary' : ''}">${hfName(v)}</button>`).join('')}</div>` + listPart(G, 'hf' + k, today, yest); }
  if (key === 't3' || key === 'h4') return t3Part(G, today, yest);
  if (key === 'hs4' || key === 'hsy' || key === 'hsm') return hsPart(G, today, yest, key);
  if (key === 'hsg') return hsgPart(G, today);
  if (key === 'teyit') return teyitPart(G, today, yest);
  if (key === 'deger') return degerPart(G, today, yest);
  if (key === 'msgol') return msgolPart(G, today, yest);
  if (key === 'ozet') return ozetPart(G, today, yest);
  if (key === 'iyu') { const k = read('kb_iyu', 'iu05'); return `<div class="seg" id="k-iyu">${[['iu05', 'İY 0,5 Üst'], ['iu15', 'İY 1,5 Üst']].map(([v, l]) => `<button data-iyu="${v}" class="${k === v ? 'primary' : ''}">${l}</button>`).join('')}</div>` + listPart(G, k, today, yest); }
  if (LISTS[key]) return listPart(G, key, today, yest);
  return '';
}

/** Ekrandaki (bugun + dun) butun kupon ve liste secimleri: canli skor icin. */
export function screenLegs() {
  const out = [], { today, yest } = days();
  for (const G of [loadDaily(), loadDailyB()]) for (const d of [today, yest]) { const x = G?.days?.[d]; if (!x) continue; for (const v of Object.values(x)) if (v?.legs) out.push(...v.legs); for (const c of x.t2 || []) out.push(...c.legs); }
  return out;
}

/** En olasi IY/MS ikilisi: 1/1 ve 2/2 listelerinden, baslamamis, farkli iki mac (MBS 3 olanlar alinmaz). */
function hfPair(T) {
  const now = Date.now(), pool = ['11', '22'].flatMap((k) => (T?.['hf' + k]?.legs || []).map((l) => ({ ...l, label: 'İY/MS ' + hfName(k) })))
    .filter((l) => Date.parse(l.t) > now + 5 * 6e4 && l.odd > 1 && (l.mbs == null || l.mbs <= 2)).sort((a, b) => b.p - a.p);
  const legs = []; for (const l of pool) { if (legs.some((x) => x.id === l.id || (x.h === l.h && x.a === l.a))) continue; legs.push(l); if (legs.length === 2) break; }
  if (legs.length < 2) return '';
  const c = { built: T.hf11?.built || T.hf22?.built, odds: legs[0].odd * legs[1].odd, p: legs[0].p * legs[1].p, legs };
  return comboCard(c, 'En olası İY/MS ikilisi', 'iyms').replace('</h2>', '</h2><p class="muted" style="margin:-4px 0 6px">1/1 ve 2/2 listelerinin en olası iki maçı. İY/MS iki ayrı tahminin birlikte tutmasını ister; tek maç olarak da oynanabilir.</p>');
}
/** "Bugun" ozeti: futbol ve basketbol bankosu canli skorlariyla, dunun sonuclari, seriler. */
/** Gunun guclu secimleri: her mactan tek, en olasi secim (%70+). */
function gucluCard(g, title, past) {
  if (!g) return '';
  const rows = g.legs.map((l, i) => `<div class="kleg"><div>${past || l.res ? mark(l.res) + ' ' : `${i + 1}. `}<b>${esc(l.h)} – ${esc(l.a)}</b>${scs(l)}${liveTag(l)}<div class="klabel">${esc(l.label)}</div><div class="muted">${hm(l.t)} · ${esc(l.ln || l.lg)}${l.mbs ? ` · MBS ${l.mbs}` : ''}</div></div>
    <div class="kpick"><b>${pct(l.p)}</b><div class="muted">oran ${o2(l.odd)}</div>${past || l.res || Date.parse(l.t) <= Date.now() ? '' : oynaBtn(l)}</div></div>`).join('');
  const exp = g.legs.reduce((a, l) => a + l.p, 0);
  return `<div class="card kcard guclu"><h2>${title} <span class="tag">${g.n ? `${g.hits}/${g.n} tuttu` : `beklenen ${num(exp, 1)} / ${g.legs.length}`}</span></h2>${past ? '' : '<p class="muted" style="margin:0 0 6px">Her maçtan tek seçim: maç sonucu, çifte şans, alt/üst, KG, ilk yarı ve birleşik bahisler arasından tutma ihtimali en yüksek olan (%70 ve üstü, iddaa oranı en az 1,20). Tek tek ya da 2\'li oynanır; çoğu tutar ama hepsi birden tutmaz.</p>'}${rows}</div>`;
}
/** Gunun ozeti: acilista tek bakista en saglam 3 karar (baslamamis guclu secimler), suren teyitli 2'li ve deger radari. */
function gunOzet(T) {
  const now = Date.now(), top = (T.guclu?.legs || []).filter((l) => Date.parse(l.t) > now).sort((a, b) => b.p - a.p).slice(0, 3);
  const t2 = (T.t2 || []).filter((c) => !c.res).slice(-1)[0], t3 = (T.t3 || []).filter((c) => !c.res).slice(-1)[0], dg = (T.deger?.items || []).filter((l) => Date.parse(l.t) > now);
  if (!top.length && !t2 && !t3 && !dg.length) return '';
  return `<div class="card"><h2>${icon('check-circle')} Günün özeti</h2><div class="ozg">
    ${top.map((l, i) => `<div class="ozr"><div><b>${i + 1}.</b> ${esc(l.h)} – ${esc(l.a)} <span class="muted">· ${hm(l.t)}</span></div><div><b>${esc(l.label)}</b> <span class="muted">· oran ${o2(l.close > 1 ? l.close : l.odd)} · tutma ihtimali ${pct(l.p)}</span></div>${tyTag(l)}${oynaBtn({ ...l, odd: l.close > 1 ? l.close : l.odd })}</div>`).join('')}
    ${t2 ? `<div class="ozr"><b>${icon('check-circle')} Teyitli 2'li</b> <span class="muted">· oran ${o2(t2.odds)} · %${Math.round(100 * t2.p)}</span><div class="muted" style="font-size:12.5px">${t2.legs.map((l) => `${esc(l.h)} – ${esc(l.a)}: ${esc(l.label)}`).join(' · ')}</div>${t2.legs.some((l) => Date.parse(l.t) <= now) ? '' : oynaAllBtn(t2.legs)}</div>` : ''}
    ${t3 ? `<div class="ozr"><b>${icon('check-circle')} ${t3.tur === 'kg' ? "Teyitli 3'lü KG" : "Teyitli 3'lü"}</b> <span class="muted">· oran ${o2(t3.odds)} · %${Math.round(100 * t3.p)}</span><div class="muted" style="font-size:12.5px">${t3.legs.map((l) => `${esc(l.h)} – ${esc(l.a)}: ${esc(l.label)}`).join(' · ')}</div>${t3.legs.some((l) => Date.parse(l.t) <= now) ? '' : oynaAllBtn(t3.legs)}</div>` : ''}
    ${dg.length ? `<div class="ozr"><b>${icon('gem')} Değer radarı</b> <span class="muted">· ${dg.length} seçimde iddaa oranı dünya adil oranının üstünde</span></div>` : ''}
  </div><p class="muted" style="margin:6px 0 0;font-size:12.5px"><b>Ne zaman oynamalı?</b> Sabah çıkan seçimi hemen oynama; maça 1,5 saat kala her seçimin altında teyit yazısı çıkar. “Teyit yok · oran yükseldi” olanı çıkar: oranı %10+ yükselen seçimler maç saatindeki orana göre bile yarı yarıya az tuttu. Önce limitini koy, küçük tutarla ve az maçlı oyna.</p></div>`;
}
function ozetPart(G, today, yest) {
  const Bk = loadDailyB(), T = G.days[today] || {}, Y = G.days[yest] || {}, BT = Bk?.days?.[today] || {}, BY = Bk?.days?.[yest] || {};
  const legRows = (c) => c.legs.map((l) => `<div class="oz-leg">${mark(l.res)} <span class="grow">${esc(l.h)} – ${esc(l.a)} <span class="muted">· ${esc(l.label)}</span></span>${liveTag(l)}${!l.res && Date.parse(l.t) > Date.now() ? `<span class="muted">${hm(l.t)}</span>` : ''}</div>`).join('');
  const box = (c, title) => (c ? `<div class="oz-box"><div class="oz-h"><b>${title}</b><span>oran <b>${o2(c.odds)}</b> · %${Math.round(c.p * 100)}${c.res === 'W' ? ' · <b class="hit">TUTTU ✓</b>' : c.res === 'L' ? ' · <b class="miss">YATTI ✗</b>' : ''}</span></div>${legRows(c)}</div>` : `<div class="oz-box"><div class="oz-h"><b>${title}</b><span class="muted">bugün yok</span></div></div>`);
  const res = (c) => (!c ? '<span class="muted">yok</span>' : c.res === 'W' ? '<b class="hit">✓ tuttu</b>' : c.res === 'L' ? '<b class="miss">✗ yattı</b>' : '<span class="muted">bekliyor</span>');
  const lists = [...GOL, ...HFORD.slice(0, 2).map((k) => ['hf' + k, 'İY/MS ' + hfName(k)])].filter(([k]) => Y[k]);
  const sF = G.sum?.combo, sB = Bk?.sum?.combo;
  const SG = G.sum?.guclu;
  return `<h3 style="margin:4px 4px 8px">Bugün · ${dm(today)}</h3>
    ${G.saglik && G.saglik.durum !== 'iyi' ? `<div class="card"><p style="margin:0"><b class="${G.saglik.durum === 'hata' ? 'miss' : ''}">Sistem: ${G.saglik.kontroller.filter((k) => k.durum !== 'iyi').map((k) => `${esc(k.ad)} (${esc(k.deger)})`).join(' · ')}</b> <span class="muted">· ayrıntı Öğrenme motoru bölümünde</span></p></div>` : ''}
    ${gunOzet(T)}
    ${gucluCard(T.guclu, `${icon('zap')} Günün güçlü seçimleri`, false)}${SG?.n ? `<p class="muted" style="margin:-4px 6px 12px;font-size:12.5px">Güçlü seçim karnesi: ${SG.hits}/${SG.n} tuttu (%${Math.round((SG.hits / SG.n) * 100)}), beklenen ${num(SG.exp, 0)}.</p>` : ''}
    <div class="card">${box(T.combo, `${icon('star')} Futbol banko`)}${box(BT.combo, `${icon('basketball')} Basketbol banko`)}${BT.orta ? box(BT.orta, `${icon('basketball')} Basketbol orta`) : ''}${T.cmbA ? box(T.cmbA, `${icon('target')} MS + Üst`) : ''}${T.cmbB ? box(T.cmbB, `${icon('target')} MS + KG`) : ''}${T.cmbC ? box(T.cmbC, `${icon('target')} Karışık`) : ''}</div>
    ${Y.guclu ? gucluCard(Y.guclu, 'Dün · güçlü seçimler', true) : ''}
    <div class="card"><h2>Dün</h2>
      <div class="pa-k"><span>${icon('star')} Futbol banko</span>${res(Y.combo)}</div><div class="pa-k"><span>${icon('basketball')} Basketbol banko</span>${res(BY.combo)}</div>
      ${Y.cmbA ? `<div class="pa-k"><span>${icon('target')} MS + Üst</span>${res(Y.cmbA)}</div>` : ''}${Y.cmbB ? `<div class="pa-k"><span>${icon('target')} MS + KG</span>${res(Y.cmbB)}</div>` : ''}${Y.cmbC ? `<div class="pa-k"><span>${icon('target')} Karışık</span>${res(Y.cmbC)}</div>` : ''}
      ${BY.orta ? `<div class="pa-k"><span>${icon('basketball')} Orta</span>${res(BY.orta)}</div>` : ''}${BY.surpriz ? `<div class="pa-k"><span>${icon('basketball')} Sürpriz</span>${res(BY.surpriz)}</div>` : ''}
      ${lists.length ? `<p class="muted" style="margin:8px 0 0">Listeler (tutan/7): ${lists.map(([k, n]) => `${n} <b>${Y[k].hits ?? '–'}</b>`).join(' · ')}</p>` : ''}</div>
    <div class="card"><h2>15 günlük seriler</h2>${[[icon('star') + ' Futbol banko', G.seri?.combo, sF], [icon('basketball') + ' Basketbol banko', Bk?.seri?.combo, sB]].map(([ad, S, o]) => `<div class="pa-k"><span>${ad}</span><span>${S ? `Seri ${S.no} · ${S.gun}. gün · <b>${S.ozet?.W ?? 0}/${(S.ozet?.W ?? 0) + (S.ozet?.L ?? 0)}</b> tuttu · seri <b>${S.ozet?.seri ?? 0}</b> gün` : `<b>${o?.won ?? 0}/${o?.days ?? 0}</b> tuttu · seri <b>${o?.streak ?? 0}</b> gün`}</span></div>`).join('')}
      ${G.seri?.t2 ? `<div class="pa-k"><span>${icon('check-circle')} Teyitli 2'li</span><span>Seri ${G.seri.t2.no} · ${G.seri.t2.gun}. gün · <b>${G.seri.t2.ozet?.tutan ?? 0}/${G.seri.t2.ozet?.bitenKupon ?? 0}</b> kupon tuttu</span></div>` : ''}
      ${G.seri?.t3 ? `<div class="pa-k"><span>${icon('check-circle')} Teyitli 3'lü</span><span>Seri ${G.seri.t3.no} · ${G.seri.t3.gun}. gün · <b>${G.seri.t3.ozet?.tutan ?? 0}/${G.seri.t3.ozet?.bitenKupon ?? 0}</b> kupon tuttu</span></div>` : ''}</div>`;
}

/** MS + gol: iki birlesik kupon (MS + Ust, MS + KG / Ust + KG) ve dort liste. */
function msgolPart(G, today, yest) {
  const T = G.days[today] || {}, Y = G.days[yest] || {}, S = G.sum || {}, k = CMBL.some(([x]) => x === read('kb_cmb', 'msu25')) ? read('kb_cmb', 'msu25') : 'msu25';
  const coupon = (c, title, ck) => (c ? comboCard(c, title, 'cmb') : `<div class="card"><h2>${title}</h2><p class="muted" style="margin:0">Bugün için henüz kurulmadı. ${stale(G)}</p></div>`);
  const rate = (o) => (o?.days ? `<b>${o.won}/${o.days}</b> tuttu (beklenen ${num(o.exp, 1)})${o.streak > 1 ? ` · seri ${o.streak}` : ''}` : '<span class="muted">sonuç birikiyor</span>');
  return `<h3 style="margin:4px 4px 8px">MS + Gol · ${dm(today)}</h3>
    <div class="card"><p class="muted" style="margin:0">Birleşik bahisler: maç sonucu ile gol bahsi aynı seçimde (iddaa'da “MS ve Alt/Üst”, “MS ve KG”, “Alt/Üst ve KG”). Karışık kupon bunların hepsinden (üst, alt, KG var/yok) en sağlam seçimleri birleştirir. Tek seçim olarak oranları 1,6–3 arasıdır; kuponlar 2–3 maçla 3–8 oran aralığında, iddaa'nın MBS kuralına uyarak, tutma olasılığı en yüksek olacak şekilde kurulur. Yalnızca iddaa'da bu pazarı açık maçlar kullanılır.</p></div>
    ${coupon(T.cmbA, 'MS + Üst kuponu', 'cmbA')}${coupon(T.cmbB, 'MS + KG / Üst + KG kuponu', 'cmbB')}${coupon(T.cmbC, 'Karışık kupon (Üst + Alt + KG)', 'cmbC')}
    <div class="card"><h2>Karne</h2><div class="pa-k"><span>MS + Üst kuponu</span><span>${rate(S.cmbA)}</span></div><div class="pa-k"><span>MS + KG / Üst + KG</span><span>${rate(S.cmbB)}</span></div><div class="pa-k"><span>Karışık kupon</span><span>${rate(S.cmbC)}</span></div>
      ${Y.cmbA || Y.cmbB || Y.cmbC ? `<p class="muted" style="margin:6px 0 0">Dün: MS + Üst ${Y.cmbA ? (Y.cmbA.res === 'W' ? '<b class="hit">✓</b>' : Y.cmbA.res === 'L' ? '<b class="miss">✗</b>' : '…') : '–'} · MS + KG ${Y.cmbB ? (Y.cmbB.res === 'W' ? '<b class="hit">✓</b>' : Y.cmbB.res === 'L' ? '<b class="miss">✗</b>' : '…') : '–'} · Karışık ${Y.cmbC ? (Y.cmbC.res === 'W' ? '<b class="hit">✓</b>' : Y.cmbC.res === 'L' ? '<b class="miss">✗</b>' : '…') : '–'}</p>` : ''}</div>
    ${Y.cmbA ? comboCard(Y.cmbA, `Dün · MS + Üst kuponu`, 'cmb') : ''}${Y.cmbB ? comboCard(Y.cmbB, `Dün · MS + KG kuponu`, 'cmb') : ''}${Y.cmbC ? comboCard(Y.cmbC, `Dün · Karışık kupon`, 'cmb') : ''}
    <div class="chips" id="k-sub">${CMBL.map(([v, l]) => `<button data-sub="${v}" class="${k === v ? 'primary' : ''}">${l}</button>`).join('')}</div>` + listPart(G, k, today, yest);
}

/** 4'lu yuksek oranli kuponlar: orta (~10), yuksek (~50), MS & KG (~200+). Gercek tutma ihtimali "N'de 1" olarak yazilir. */
const MKL = { G6: '6+ gol', KK2: 'İki yarıda KG', KKEH: 'İY KG Var · 2Y KG Yok', KKHE: 'İY KG Yok · 2Y KG Var', KKHH: 'İY KG Yok · 2Y KG Yok', 'U1.5': '1,5 Üst', 'U2.5': '2,5 Üst', 'U3.5': '3,5 Üst', KGV: 'KG Var', IYKG: 'İY KG Var', IU05: 'İY 0,5 Üst', IU15: 'İY 1,5 Üst' };
const ouLab = (k) => { const m = /^(I?)([UA])(\d\.5)$/.exec(k); return m ? `${m[1] ? 'İY ' : ''}${m[3].replace('.', ',')} ${m[2] === 'U' ? 'Üst' : 'Alt'}` : null; };
const labelOfMk = (k) => MKL[k] || (/^C/.test(k) ? cmbLabel(k) : /^HF/.test(k) ? `İY/MS ${k[2]}/${k[3]}` : ouLab(k) || ({ 1: 'MS 1', X: 'MS X', 2: 'MS 2', '1X': 'Çifte şans 1-X', X2: 'Çifte şans X-2', 12: 'Çifte şans 1-2', KGY: 'KG Yok' })[k] || k);
/** Sistem 3/4: 4 maclik kupon 4 ayri 3'lu kupon olarak oynanir (100 TL = 4 x 25 TL); 3 mac tutarsa da para doner. */
function sysBox(c) {
  const L = (c.legs || []).filter((l) => l.odd > 1 && l.p != null); if (L.length !== 4) return '';
  const p4 = L.reduce((a, l) => a * l.p, 1), miss = L.map((_, i) => L.reduce((a, l, j) => a * (j === i ? 1 - l.p : l.p), 1)), p3 = miss.reduce((a, b) => a + b, 0);
  const tri = L.map((_, i) => L.reduce((a, l, j) => (j === i ? a : a * l.odd), 1)), r3s = tri.map((o) => 25 * o), all4 = r3s.reduce((a, b) => a + b, 0);
  const lo = Math.min(...r3s), hi = Math.max(...r3s);
  return `<div class="card" style="margin-top:-6px"><h2 style="font-size:15px">Sistem 3/4 seçeneği</h2>
    <p class="muted" style="margin:0 0 6px;font-size:13px">iddaa'da “Sistem 3/4” ile oynanır: aynı 4 maç, 4 ayrı 3'lü kupon olur (100 TL = 4 × 25 TL). 3 maç tutması yeter.</p>
    <div class="pa-k"><span>Para dönme ihtimali</span><span><b>%${Math.round(100 * (p4 + p3))}</b> <span class="muted">(normal kupon %${(100 * p4).toFixed(1)})</span></span></div>
    <div class="pa-k"><span>3 maç tutarsa</span><span>${Math.round(lo)}–${Math.round(hi)} TL</span></div>
    <div class="pa-k"><span>4'ü tutarsa</span><span>${Math.round(all4)} TL <span class="muted">(normal kupon ${Math.round(100 * c.odds)} TL)</span></span></div>
    <p class="muted" style="margin:6px 0 0;font-size:12px">Uzun vadede ikisi de iddaa'nın kesintisi kadar kaybettirir; sistem kupon daha sık para döndürür ama 4'ü tutunca daha az kazandırır.</p></div>`;
}
function h4Part(G, today, yest) {
  const T = G.days[today] || {}, Y = G.days[yest] || {}, S = G.sum || {};
  const TIERS = [['h4orta', "4'lü orta", 'Her maçtan 1,50–2,20 oranlı, tutma ihtimali en yüksek seçim (maç sonucu, çifte şans, alt/üst, KG, ilk yarı, birleşik).'],
    ['h4yuksek', "4'lü yüksek (KG)", '4\'lü KG\'nin bir üst basamağı: yine yalnızca KG Var ailesi (çoğunlukla 2,5 Üst ve KG Var, MS ve KG Var), seçim başı 1,60–2,40 oran, kupon ~8–20 oran. Aynı şartlar: gollü lig ve iki takım da son 12 maçında çoğunlukla gol atmış ve yemiş; 4\'lü KG\'deki maçlar kullanılmaz. Her seçimin altında gol profili yazar. 11 Aralık\'a kadar bütün birleşik bahislerden 1,70–2,30 idi (9 günde 0 tutan, kupon başı ~%4,5); hedef artık ~%6–9.'],
    ['h4kg', "4'lü KG (gollü)", 'Yalnızca KG Var ailesi (KG Var, 2,5 Üst ve KG Var, MS ve KG Var), seçim başı 1,45–2,60 oran. Maç şartları: gollü lig (son 150 günde KG %55+, maç başı 2,8+ gol) ve iki takım da son 12 maçının en az %70\'inde gol atmış, %60\'ında gol yemiş. Her seçimin altında takımların gol profili yazar. 8 Aralık\'a kadar MS & KG 2,20–3,60 oranlıydı (100 günde ~2 tutan piyango); artık kupon ~5–15 oran, hedef ~%10–15.']];
  const card = (c, title, info, past) => {
    if (!c) return `<div class="card"><h2>${title}</h2><p class="muted" style="margin:0">Bugün için henüz kurulmadı. ${stale(G)}</p></div>`;
    const html = comboCard(c, title, 'h4') + (past ? '' : sysBox(c));
    return html.replace('</h2>', `</h2>${past ? '' : `<p class="muted" style="margin:-4px 0 6px">${info}${c.pool ? ` Bugün oynanabilen ${c.pool} maç tarandı. Bir maç günün kuponlarından yalnızca birinde yer alır; aynı maçtaki seçimler skor tahminiyle uyumlu olduğu için birbiriyle çelişmez.` : ''}</p><div class="rare">Gerçek tutma ihtimali: <b>${oneIn(c.p)}</b>. Kazanırsa yüksek öder ama çoğu gün yatar; sadece çok küçük tutarla oynanır.</div>`}`);
  };
  const rate = (o) => (o?.days ? `<b>${o.won}/${o.days}</b> tuttu (beklenen ${num(o.exp, 2)})` : '<span class="muted">sonuç birikiyor</span>');
  return `<h3 style="margin:4px 4px 8px">4'lü yüksek oran · ${dm(today)}</h3>
    <details class="card"><summary><b>Sosyal medyadaki 300 oranlı kuponlar hakkında</b></summary><p class="muted" style="margin:8px 0 0">Böyle hesaplar yalnızca tutan kuponları paylaşır. 300 oranlı bir kupon, iddaa'nın kâr payıyla birlikte gerçekte yaklaşık 350–400'de 1 tutar. Her gün onlarca kupon yapılıp sadece tutanlar gösterilince “hep tutuyor” gibi görünür; çoğu da “katılım” için para ister. Bu bölüm aynı tarzda kupon kurar ama gerçek ihtimali saklamaz ve karnesini tutar.</p></details>
    ${TIERS.map(([k, t, i]) => card(T[k], t, i, false)).join('')}
    <div class="card"><h2>Karne</h2>${TIERS.map(([k, t]) => `<div class="pa-k"><span>${t}</span><span>${rate(S[k])}</span></div>`).join('')}</div>
    ${TIERS.map(([k, t]) => (Y[k] ? card(Y[k], `Dün · ${t}`, '', true) : '')).join('')}`;
}

/** Sistem sagligi: denetci robotun her turdaki kontrolleri (gunluk.json -> saglik). */
const SD = { iyi: ['hit', 'İyi'], uyari: ['', 'Uyarı'], hata: ['miss', 'Hata'] };
export function saglikCard(G) {
  const S = G?.saglik; if (!S?.kontroller) return '';
  return `<div class="card"><h2>Sistem sağlığı <span class="tag ${SD[S.durum][0]}">${SD[S.durum][1]}</span></h2>
    <p class="muted" style="margin:0 0 8px">Denetçi robot her veri turunda kurulan her şeyi bağımsız kurallarla kontrol eder (son kontrol ${hm(S.at)}).</p>
    ${S.kontroller.map((k) => `<div class="pa-k"><span>${k.durum === 'iyi' ? '✓' : k.durum === 'hata' ? '✗' : '!'} ${esc(k.ad)}</span><span class="${SD[k.durum][0]}" style="text-align:right">${esc(k.deger)}${k.not && k.durum !== 'iyi' ? `<br><span class="muted" style="font-size:12px">${esc(k.not)}</span>` : ''}</span></div>`).join('')}</div>`;
}
/** Teyitli 2'li: maca 2 saat kala, orani sabahtan beri yukselmemis secimlerden kurulan iki macli kuponlar. */
function teyitPart(G, today, yest) {
  const T = G.days[today]?.t2 || [], Y = G.days[yest]?.t2 || [], S = G.sum?.t2;
  const from = (c) => `<p class="muted" style="margin:-2px 0 8px;font-size:12.5px">Kaynak: ${c.legs.map((l) => `${esc(l.h)} → sabah ${o2(l.odd0)}, şimdi ${o2(l.odd)}${l.odd < l.odd0 - 0.005 ? ' <b class="hit">▼</b>' : ' (sabit)'}`).join(' · ')}</p>`;
  const card = (c, i, past) => comboCard({ ...c, built: c.at }, `${past ? 'Dün · ' : ''}${icon('check-circle')} Teyitli 2'li #${i + 1} <span class="muted" style="font-weight:400;font-size:13px">${hm(c.at)}</span>`, 'banko').replace('</h2>', `</h2>${past ? '' : from(c)}`);
  return `<h3 style="margin:4px 4px 8px">Teyitli 2'li · ${dm(today)}</h3>
    <div class="card"><h2>Nasıl kurulur?</h2><p class="muted" style="margin:0">Sabah kurulan liste ve kuponlardaki seçimler maç saatine kadar izlenir. Kadro ve sakatlık haberleri çoğunlukla son 1–2 saatte oranlara yansır. Başlamasına <b>25–150 dakika</b> kalan, oranı sabahtan beri <b>yükselmemiş</b> (piyasa bizimle aynı yönde), güncel oranla tutma ihtimali %58+ olan seçimlerden birbirinden farklı 6 maçla <b>3 ayrı 2'li</b> kurulur (her kupon toplam oran 1,50–3,20, MBS ≤ 2). Yeni üçlü, öncekilerin maçları başlayınca kurulur; günde en fazla 9 kupon.</p>
      <p class="muted" style="margin:6px 0 0">Dürüst not: düşmüş oranda oynamak ekstra kâr getirmez, çünkü haber fiyata yansımıştır. Amaç, günün en güncel bilgili ve en az maçlı kuponunu vermek: iddaa'nın kesintisi her ek maçta çarpıldığından 2'li, 4'lüye göre uzun vadede çok daha az kaybettirir.</p></div>
    ${T.length ? T.map((c, i) => card(c, i, false)).join('') : `<div class="card"><p class="muted" style="margin:0">Bugün henüz teyitli 2'li yok. İlk maçlara 2 saat kala, oranı sabit ya da düşen iki sağlam seçim bulununca burada belirir. ${stale(G)}</p></div>`}
    <div class="card"><h2>Karne</h2>${S?.n ? `<div class="pa-k"><span>Kupon</span><span><b>${S.won}/${S.n}</b> tuttu (beklenen ${num(S.exp, 1)})</span></div><div class="pa-k"><span>100 TL → </span><b class="${S.ret / S.n >= 1 ? 'hit' : 'miss'}">${Math.round((100 * S.ret) / S.n)} TL</b></div>` : '<p class="muted" style="margin:0">Sonuçlar birikiyor.</p>'}</div>
    ${Y.map((c, i) => card(c, i, true)).join('')}
    ${seriCard(G.seri?.t2, "15 günlük seri · Teyitli 2'li", true)}`;
}
/** Teyitli 3'lu (12 Aralik'ta 4'lulerin yerine): mac saatine yakin, orani teyit edilmis 3 farkli mac; genel ve KG turu. */
/** Hafta sonu / 3 gunluk karisik kuponlar: bugun + sonraki iki gunun maclari. Ayak guveni ayri, kupon ihtimali carpimdir. */
function hsPart(G, today, yest, key) {
  const four = key === 'hs4', mg = key === 'hsm', want = (c) => (four ? c.tur === 'ms4' || c.tur === 'g4' : mg ? /^(m\d|azm)/.test(c.tur) : /^(y|az\d)/.test(c.tur));
  const T = (G.days[today]?.hs || []).filter(want), Y = (G.days[yest]?.hs || []).filter(want).filter((c) => !c.res || c.legs.some((l) => Date.parse(l.t) > Date.now() - 36e5 * 24));
  const S = G.sum?.hs, A = G.sum?.hsAyak, TN = { ms4: "MS + Gol 4'lü", g4: "Güvenli 4'lü", y60: '~60 oranlı kupon', y100: '~100 oranlı kupon', y300: '~300 oranlı kupon', m60: 'MS + Gol · ~60 oran', m100: 'MS + Gol · ~100 oran', m300: 'MS + Gol · ~300 oran', az60: '~60 oran · az maç', az100: '~100 oran · az maç', az300: '~300 oran · az maç', azm60: 'MS + Gol · ~60 oran', azm100: 'MS + Gol · ~100 oran' };
  const card = (c0, past) => { const c = { ...c0, p: c0.legs.reduce((a, l) => a * l.p, 1) }; return comboCard({ ...c, built: c.at, multi: true }, `${past ? 'Dün · ' : ''}${icon(four ? 'target' : 'trending-up')} ${TN[c.tur] || c.ad} <span class="muted" style="font-weight:400;font-size:13px">${c.legs.length} maç</span>`, four ? 'banko' : 'h4')
    .replace('</h2>', /^az/.test(c.tur) ? `</h2><p class="muted" style="margin:-2px 0 8px;font-size:12.5px">${c.legs.length} maçla ${num(c.odds, 0)} oran. Tutma ihtimali: model <b>her ${Math.round(1 / c.p).toLocaleString('tr-TR')} kupondan 1</b>${c.ev ? `, geçmiş verilere göre her ${Math.round(c.odds / c.ev).toLocaleString('tr-TR')} kupondan 1 · 1 TL'nin geçmişteki ortalama dönüşü <b>${num(c.ev, 2)} TL</b>` : ''}.</p>` : `</h2><p class="muted" style="margin:-2px 0 8px;font-size:12.5px">Her seçim tek başına en az %${(four && c.tur === 'ms4') || mg ? 50 : four ? 68 : 60} · tüm kuponun tutması <b>yaklaşık ${c.p >= 0.1 ? 'her ' + Math.round(1 / c.p) + ' kupondan 1' : 'her ' + Math.round(1 / c.p).toLocaleString('tr-TR') + ' kupondan 1'}</b> (%${num(c.p * 100, c.p < 0.01 ? 2 : c.p < 0.1 ? 1 : 0)}).</p>`); };
  const kr = (o, ad) => (o?.n ? `<div class="pa-k"><span>${ad}</span><span><b>${o.won}/${o.n}</b> tuttu (beklenen ${num(o.exp, 1)})</span></div>` : '');
  return `<h3 style="margin:4px 4px 8px">${four ? "3 günlük 4'lü" : mg ? 'MS + Gol yüksek oranlı' : 'Yüksek oranlı kuponlar'} · ${dm(today)} + 2 gün</h3>
    <div class="card"><h2>Nasıl kurulur?</h2><p class="muted" style="margin:0">Bugün ve sonraki iki günün maçlarından kurulur (bu yüzden her maçın gün ve saati yazılır). Her maç bir kuponda yalnız bir kez geçer.</p>
      ${four ? `<p class="muted" style="margin:6px 0 0"><b>MS + Gol 4'lü</b>: maç sonucu ile gol aynı seçimde (örn. MS 1 ve 2,5 Üst); dört ayrı maç, her biri %50+.<br><b>Güvenli 4'lü</b>: ana pazarlardan dört maç, her biri %68+ (oranı düşük, tutma ihtimali yüksek).</p>`
        : `<p class="muted" style="margin:6px 0 0"><b>Az maç, yüksek oran.</b> iddaa her seçimde pay alır: geçmiş ~1.500 maçta bir seçim 1 TL'ye ortalama 0,80–0,90 TL döndürdü. Kupona eklenen her maç bu kaybı katlar (15 maçlık kuponda 1 TL → ~0,15 TL). Bu yüzden kupon 2–5 maçla kurulur ve seçimler yalnız <b>payı düşük ya da geçmişte kazandıran</b> pazar × oran hücrelerinden alınır.</p>
      <p class="muted" style="margin:6px 0 0">${mg ? 'Bu bölüm beraberliksiz MS 1/2 + Üst ve MS 1/2 + KG seçimleri (payı en düşük oran aralıklarından).' : 'Geçmişte en iyi sonucu gollü beraberlikler verdi (MS X + Üst / KG Var): iddaa bunları düşük fiyatlıyor. Yine de tek maçta tutma ihtimali %5–20; kupon her yüz kupondan birkaç kez tutar.'} Yüksek oran = düşük ihtimal; bunun matematiği değişmez. Küçük pay, eğlence.</p>`}
      <p class="muted" style="margin:6px 0 0">Sabah kurulur; ilk maç başlamadıysa ve 6 saatten eskiyse oranlarla yenilenir. Garanti yoktur.</p></div>
    ${T.length ? T.map((c) => card(c, false)).join('') : `<div class="card"><p class="muted" style="margin:0">Bugün için henüz kurulmadı (bülten bekleniyor). ${stale(G)}</p></div>`}
    ${four ? geriKart(G.days[today]?.hsKal, ['g4', 'ms4']) : dvKart(G.days[today]?.hsDV, mg)}
    <div class="card"><h2>Karne</h2>${S?.n ? (four ? kr(S.ms4, "MS + Gol 4'lü") + kr(S.g4, "Güvenli 4'lü") : mg ? kr(S.azm60, '~60 oran') + kr(S.azm100, '~100 oran') + kr(S.m60, 'eski ~60 (çok maçlı)') + kr(S.m100, 'eski ~100') + kr(S.m300, 'eski ~300') : kr(S.az60, '~60 · az maç') + kr(S.az100, '~100 · az maç') + kr(S.az300, '~300 · az maç') + kr(S.y60, 'eski ~60 (çok maçlı)') + kr(S.y100, 'eski ~100') + kr(S.y300, 'eski ~300')) : '<p class="muted" style="margin:0">Sonuçlar birikiyor (kuponlar üç güne yayıldığı için ilk sonuç hafta sonundan sonra).</p>'}
      ${A?.n ? `<p class="muted" style="margin:8px 0 0">Tek tek seçimler: <b>${A.won}/${A.n}</b> tuttu (beklenen ${num(A.exp, 1)})</p>` : ''}</div>
    ${Y.map((c) => card(c, true)).join('')}`;
}
/** Degerli pazarlar karti: gecmiste 1 TL'nin ne dondurdugu (pazar x oran araligi), iki zaman yarisinda da. */
function dvKart(DV, mg) {
  const R = Object.values(DV || {}).filter((v) => !v.ikinci || mg).sort((a, b) => b.r - a.r).slice(0, 8); if (!R.length) return '';
  return `<div class="card"><h2>Değerli pazarlar <span class="tag">geçmiş maçlar</span></h2><p class="muted" style="margin:0 0 6px">Bitmiş maçlarda, o günkü iddaa oranıyla 1 TL'nin ortalama dönüşü (zamanın ilk ve ikinci yarısında ayrı ayrı). 1,00 üstü = geçmişte kazandırdı.</p>
    ${R.map((v) => `<div class="pa-k"><span>${esc(v.g)} <span class="muted">${v.b}</span></span><span><b>${num(v.r, 2)} TL</b> <span class="muted">(${num(v.ra, 2)} / ${num(v.rb, 2)} · ${v.n} maç)</span></span></div>`).join('')}
    <p class="muted" style="margin:6px 0 0;font-size:12.5px">Geçmiş gelecek için garanti değil; kuponlar bu değerleri kendi içinde temkinli (küçültülmüş) kullanır.</p></div>`;
}
/** Geriye donuk test karti: kuralin gecmis maclarda sectigi ayaklar gercekte ne kadar tuttu, motor ne bekledi. */
const GKAD = { g4: "Güvenli 4'lü ayakları", ms4: "MS + Gol 4'lü ayakları", y: 'Yüksek oranlı kupon ayakları', m: 'MS + Gol yüksek oranlı ayakları' };
function geriKart(K, keys) {
  const R = keys.map((k) => [k, K?.[k]]).filter(([, o]) => o?.n); if (!R.length) return '';
  return `<div class="card"><h2>Geriye dönük test <span class="tag">geçmiş maçlar</span></h2><p class="muted" style="margin:0 0 6px">Aynı kural son haftaların bitmiş maçlarına (o günkü iddaa oranıyla) uygulandı: seçtiği maçlar gerçekte ne kadar tuttu?</p>
    ${R.map(([k, o]) => `<div class="pa-k"><span>${GKAD[k]}</span><span><b>%${Math.round(o.tuttu * 100)}</b> tuttu · motor %${Math.round(o.bekl * 100)} bekledi · ${o.n} maç</span></div>
      <p class="muted" style="margin:0 0 6px;font-size:12.5px">${o.kabul ? `Beklenenden anlamlı az tuttu → bu kuralın ihtimalleri %${Math.round((1 - o.r) * 100)} düşürüldü, eşik düzeltilmiş ihtimale uygulanır.` : Math.abs(o.tuttu - o.bekl) <= 0.02 ? 'Tahminler gerçekle uyumlu (fark 2 puan içinde).' : `Fark ${Math.round(Math.abs(o.tuttu - o.bekl) * 100)} puan, ama istatistiksel olarak kanıtlanmadı (şans payı içinde); izleniyor.`}</p>`).join('')}</div>`;
}
/** 3 gunluk gol listeleri: 6+ gol ve iki yarida KG icin bugun + 2 gunun en iyi 6 maci (genis havuzdan secildigi icin tek gunden iyi). */
function hsgPart(G, today) {
  const T = G.days[today]?.gs || {}, S = G.sum?.gs || {}, GK = G.days[today]?.gsKal || {}, N = { g6: '6+ gol', kk2: 'İki yarıda da KG', kkeh: 'İY KG Var · 2Y KG Yok', kkhh: 'İY KG Yok · 2Y KG Yok' };
  const one = (k) => { const v = T[k]; if (!v) return ''; const r = S[k];
    return `<div class="card"><h2>${N[k]} <span class="tag">en iyi ${v.legs.length}</span></h2>${v.legs.map((l) => `<div class="kleg"><div>${mark(l.res)} <b>${esc(l.h)} – ${esc(l.a)}</b>${scs(l)}<div class="muted">${dmk(l.t)} ${hm(l.t)} · ${esc(l.ln || l.lg)}</div></div><div class="kpick"><b>%${Math.round(l.p * 100)}</b><div class="muted">oran ${o2(l.odd)}</div></div></div>`).join('')}
      ${GK[k]?.n ? `<p class="muted" style="margin:6px 0 0">Geriye dönük: geçmişte 3 günün en iyi 6'sı <b>%${Math.round(GK[k].tuttu * 100)}</b> tuttu (motor %${Math.round(GK[k].bekl * 100)} bekledi, ${GK[k].n} maç); 7–30. sıradakiler %${Math.round(GK[k].tuttu2 * 100)}.</p>` : ''}
      <p class="muted" style="margin:6px 0 0">${r?.days ? `Karne: <b>${r.hits}</b> tuttu (beklenen ${num(r.exp, 1)}) · ${r.days} gün` : 'Karne birikiyor.'}</p></div>`; };
  return `<h3 style="margin:4px 4px 8px">6+ gol ve KG · 3 gün</h3>
    <div class="card"><h2>Neden 3 gün?</h2><p class="muted" style="margin:0">Bu pazarlar nadirdir (tek maçta %6–25). Bir günün 40 maçı yerine üç günün ~250 maçından en iyi altısını seçmek, listeyi gerçekten güçlendirir: gol ritmi yüksek, iki yarıda da gol atan takımlar öne çıkar. Yine de bir maçın tutma ihtimali en iyi ihtimalle %20–40; 6 maçtan 1–2'si tutması beklenen sonuçtur, hepsi tutmaz.</p></div>
    ${['g6', 'kk2', 'kkhh'].map(one).join('') || `<div class="card"><p class="muted" style="margin:0">Bugün için henüz kurulmadı. ${stale(G)}</p></div>`}`;
}
function t3Part(G, today, yest) {
  const T = G.days[today]?.t3 || [], Y = G.days[yest]?.t3 || [], S = G.sum?.t3, TN = { genel: "Teyitli 3'lü", kg: "Teyitli 3'lü KG" };
  const from = (c) => `<p class="muted" style="margin:-2px 0 8px;font-size:12.5px">Teyit: ${c.legs.map((l) => `${esc(l.h)} → sabah ${o2(l.odd0)}, şimdi ${o2(l.odd)}${l.odd < l.odd0 - 0.005 ? ' <b class="hit">▼</b>' : ' (sabit)'}`).join(' · ')}</p>`;
  const card = (c, i, past) => comboCard({ ...c, built: c.at }, `${past ? 'Dün · ' : ''}${icon('check-circle')} ${TN[c.tur] || "Teyitli 3'lü"} <span class="muted" style="font-weight:400;font-size:13px">${hm(c.at)}</span>`, c.tur === 'kg' ? 'h4' : 'banko').replace('</h2>', `</h2>${past ? '' : from(c)}`);
  const kr = (o, ad) => (o?.n ? `<div class="pa-k"><span>${ad}</span><span><b>${o.won}/${o.n}</b> tuttu (beklenen ${num(o.exp, 1)}) · 100 TL → <b class="${o.ret / o.n >= 1 ? 'hit' : 'miss'}">${Math.round((100 * o.ret) / o.n)} TL</b></span></div>` : '');
  const H = G.sum || {}, eski = [['h4orta', "4'lü orta"], ['h4yuksek', "4'lü yüksek"], ['h4kg', "4'lü KG"]].filter(([k]) => H[k]?.days);
  return `<h3 style="margin:4px 4px 8px">Teyitli 3'lü · ${dm(today)}</h3>
    <div class="card"><h2>Nasıl kurulur?</h2><p class="muted" style="margin:0">Teyitli 2'li gibi: başlamasına <b>25–150 dakika</b> kalan, oranı sabahtan beri <b>yükselmemiş</b> maçlardan, güncel oranla en sağlam üç seçim. Üç maç farklı, aynı ligden en fazla iki, MBS ≤ 3; banko, 3 oranlı ve Teyitli 2'li maçları kullanılmaz.</p>
      <p class="muted" style="margin:6px 0 0"><b>Teyitli 3'lü</b>: günün listeleri ve maçların ana pazarlarından, seçim başı 1,18–1,70 oran, her biri %62+ tutma ihtimali → kupon ~1,8–4 oran, ~%30–40.<br><b>Teyitli 3'lü KG</b>: yalnızca KG Var ailesi, seçim başı 1,45–2,20, her biri %56+ ve iki takımın gol profili uygun → kupon ~3–8 oran, ~%18–20.<br>Yeni kupon, öncekinin maçları başlayınca kurulur; her türden günde en fazla 4. Kupon çıkınca telefona bildirim gelir.</p>
      <p class="muted" style="margin:6px 0 0">Dürüst not: her ek maçta iddaa'nın kesintisi çarpılır; 3'lü, 4'lüden daha az, 2'liden biraz daha çok kaybettirir. 12 Aralık'a kadar burada 4'lü kuponlar vardı (4 maçın birden tutması zordu).</p></div>
    ${T.length ? T.map((c, i) => card(c, i, false)).join('') : `<div class="card"><p class="muted" style="margin:0">Bugün henüz teyitli 3'lü yok. Maçlara 2 saat kala, oranı sabit ya da düşen üç sağlam seçim bulununca burada belirir. ${stale(G)}</p></div>`}
    <div class="card"><h2>Karne</h2>${S?.n ? kr(S.genel, "Teyitli 3'lü") + kr(S.kg, "Teyitli 3'lü KG") : '<p class="muted" style="margin:0">Sonuçlar birikiyor.</p>'}
      ${eski.length ? `<p class="muted" style="margin:10px 0 4px"><b>Eski 4'lü kuponlar</b> (12 Aralık'a kadar)</p>${eski.map(([k, ad]) => `<div class="pa-k"><span>${ad}</span><span><b>${H[k].won}/${H[k].days}</b> tuttu (beklenen ${num(H[k].exp, 1)})</span></div>`).join('')}` : ''}</div>
    ${Y.map((c, i) => card(c, i, true)).join('')}
    ${seriCard(G.seri?.t3, "15 günlük seri · Teyitli 3'lü", true)}`;
}
/** Deger radari: iddaa orani, dunya piyasasinin marji temizlenmis adil oranindan yuksek olan secimler; karnesiyle. */
function degerPart(G, today, yest) {
  const T = G.days[today]?.deger?.items || [], Y = G.days[yest]?.deger?.items || [], S = G.sum?.deger, now = Date.now();
  const row = (l) => `<div class="kleg"><div>${mark(l.res)} <b>${esc(l.h)} – ${esc(l.a)}</b>${scs(l)}${liveTag(l)}<div class="muted">${hm(l.t)} · ${esc(l.ln || l.lg)} · ${esc(l.src || 'dünya')}</div></div>
    <div class="kpick"><b>${esc(l.label)}</b><div class="muted">iddaa ${o2(l.odd)} · adil ${o2(1 / l.pa)}</div><div class="hit" style="font-size:12px">+%${Math.round(100 * l.ev)} değer</div>${closeTag(l)}${oynaBtn(l)}</div></div>`;
  const up = T.filter((l) => Date.parse(l.t) > now), done = T.filter((l) => Date.parse(l.t) <= now);
  return `<h3 style="margin:4px 4px 8px">${icon('gem')} Değer radarı · ${dm(today)}</h3>
    <div class="card"><h2>Mantığı</h2><p class="muted" style="margin:0">Profesyonellerin en bilinen yöntemi: dünyanın en keskin bürosunun (Pinnacle; yoksa piyasa ortalaması) oranından kâr payı çıkarılınca gerçek olasılığa en yakın tahmin elde edilir. iddaa'nın oranı bu adil orandan yüksekse bahis uzun vadede <b>artı değerlidir</b>. Eşik +%2; +%25 üstü veri hatası şüphesiyle alınmaz. iddaa'nın kâr payı yüksek olduğu için bu nadir görülür.</p>
      <p class="muted" style="margin:6px 0 0">Dikkat: dünya oranları football-data dosyasından gelir ve birkaç saat gecikebilir; değerin bir kısmı bu gecikmeden doğabilir. Gerçek getiri aşağıdaki karnede ölçülür. Değerli bahis de çoğu zaman tek tek yatar; avantaj ancak çok sayıda bahiste görünür.</p></div>
    <div class="card kcard"><h2>Şimdi oynanabilir <span class="tag">${up.length}</span></h2>${up.length ? up.map(row).join('') : '<p class="muted" style="margin:0">Şu an değerli oran yok. Dünya oranı olan maçlar çoğunlukla Avrupa liglerinin hafta sonu maçlarıdır.</p>'}</div>
    ${done.length ? `<div class="card kcard"><h2>Bugün başlayanlar</h2>${done.map(row).join('')}</div>` : ''}
    <div class="card"><h2>Karne</h2>${S?.n ? `<div class="pa-k"><span>Seçim</span><span><b>${S.won}/${S.n}</b> tuttu (adil olasılığa göre beklenen ${num(S.exp, 1)})</span></div><div class="pa-k"><span>100 TL → </span><b class="${S.ret / S.n >= 1 ? 'hit' : 'miss'}">${Math.round((100 * S.ret) / S.n)} TL</b></div><div class="pa-k"><span>Ortalama değer</span><span>+%${num(100 * S.ev, 1)}</span></div>` : '<p class="muted" style="margin:0">Sonuçlar birikiyor.</p>'}</div>
    ${Y.length ? `<div class="card kcard"><h2>Dün</h2>${Y.map(row).join('')}</div>` : ''}`;
}

/** Ogrenme motoru raporu (f/ogren.json): gecmis tahmin, secim ve sonuclardan ne ogrenildi, hangi ayarlar kullaniliyor. */
const LNO = { combo: 'Günlük banko', combo2: 'Banko #2', combo3: 'Banko #3', guclu: 'Güçlü seçimler', cmbA: 'MS + Üst/Alt', cmbB: 'MS + KG', cmbC: 'Karışık', h4orta: "4'lü orta", h4yuksek: "4'lü yüksek (KG)", h4kg: "4'lü KG (gollü)", msu25: 'MS ve 2,5 Üst', msu35: 'MS ve 3,5 Üst', mskg: 'MS ve KG Var', ukg: '2,5 Üst ve KG Var', msa25: 'MS ve 2,5 Alt', msa35: 'MS ve 3,5 Alt', msx: 'MS 0 ve Alt', akg: '2,5 Alt ve KG Var', aky: '2,5 Alt ve KG Yok' };
function ogrenPart(O) {
  if (!O?.bulgular) return '';
  const pc = (x) => (x == null ? '–' : `%${(100 * x).toFixed(x < 0.1 ? 1 : 0)}`), tl = (x) => (x == null ? '–' : `${Math.round(100 * x)} TL`);
  const S = O.skor || {}, kb = new Set(O.kacinBant || []), kl = new Set(O.kacinLig || []);
  const name = (k) => LISTS[k]?.[0] || LNO[k] || (k.startsWith('hf') ? `İY/MS ${k[2]}/${k[3]}` : k);
  const lig = [...(O.lig || [])].filter((o) => o.n >= 15), worst = lig.slice(0, 5), bestL = lig.slice(-3).reverse();
  return `<h3 style="margin:4px 4px 8px">Öğrenme motoru</h3>
  ${O.defter?.length ? `<div class="card"><h2>Karar defteri <span class="tag">${O.defter.at(-1).ayni ? 'dünle aynı' : 'değişti'}</span></h2>
    <p class="muted" style="margin:0 0 8px">Motorun her günkü kararları (hangi lig ve oran bandından kaçınılacağı, hangi robotun söz hakkı olduğu) deftere yazılır. Bir karar ancak <b>iki gün üst üste</b> aynı çıkarsa uygulanır; tek günlük dalgalanma kuponları sağa sola savurmaz.</p>
    ${O.defter.slice().reverse().map((e) => `<div class="pa-k"><span>${dm(e.d)}</span><span style="text-align:right">${e.degisim.length ? esc(e.degisim.map((x) => x.replace('kacinLig:', 'lig ').replace('kacinBant:', 'oran bandı ').replace('clvKacin:', 'pazar ').replace('konsey:', 'konsey ').replace('hareket:hareket', 'hareket robotu')).join(' · ')) : '<span class="muted">değişiklik yok</span>'}</span></div>`).join('')}</div>` : ''}
  <div class="card"><h2>Ne yapıyor? <span class="tag">${O.d ? dm(O.d) : ''}</span></h2><p class="muted" style="margin:0">Her sabah, sonucu belli <b>${O.n?.mac ?? 0}</b> maçı (iddaa oranlarıyla) ve uygulamanın yaptığı <b>${O.n?.secim ?? 0}</b> seçimi gelen sonuçlarla karşılaştırır. Bir ayarı ancak <b>görmediği maçlarda</b> da daha iyi sonuç veriyorsa benimser: eski ${O.n?.ogren ?? 0} maçla öğrenir, yeni ${O.n?.sinav ?? 0} maçla sınar. Bugünkü skor tahminleri, kuponlar ve listeler bu ayarlarla kuruldu.</p></div>
  <div class="card"><h2>Bugün öğrendikleri</h2>${O.bulgular.map((b) => `<p style="margin:0 0 8px;font-size:14px;line-height:1.5">${esc(b)}</p>`).join('')}</div>
  <div class="card"><h2>Skor modeli sınavı <span class="tag">${S.kabul ? 'yeni ayar kullanılıyor' : 'eski ayar korunuyor'}</span></h2>
    <table class="ktab"><tr><th>Görmediği maçlarda</th><th>Eski</th><th>Yeni</th></tr>
    <tr><td>Maç sonucu (1/X/2)</td><td>${pc(S.sinav?.eski?.sonuc)}</td><td><b>${pc(S.sinav?.yeni?.sonuc)}</b></td></tr>
    <tr><td>İlk yarı tam skor</td><td>${pc(S.sinav?.eski?.iy)}</td><td><b>${pc(S.sinav?.yeni?.iy)}</b></td></tr>
    <tr><td>Maç sonu tam skor</td><td>${pc(S.sinav?.eski?.ms)}</td><td><b>${pc(S.sinav?.yeni?.ms)}</b></td></tr></table>
    <p class="muted" style="margin:8px 0 0">Tam skor doğası gereği zordur: en iyi modeller bile maçların ~%10'unda tutturur. Ayar: favori eşiği %${Math.round(100 * (S.params?.win ?? 0.5))}, maç sonu net taraf %${Math.round(100 * (S.params?.net ?? 0.58))}, ilk yarı net taraf %${Math.round(100 * (S.params?.netHt ?? 0.58))}.</p></div>
  ${O.iz ? `<div class="card"><h2>Oran izi <span class="tag">${(O.iz.arsiv || 0).toLocaleString('tr-TR')} arşiv maçı</span></h2>
    <p class="muted" style="margin:0 0 8px">Her maç için iddaa'daki açılış ve kapanış oranları alınır; arşivde açılış→kapanış izi en çok benzeyen maçlar bulunur ve her bahsin onlarda ne sıklıkla tuttuğu sayılır. Bu sıklık, geçmiş ${O.iz.mac} iddaa maçında piyasa olasılığına karşı sınanır (eski maçlarla ayar, yeni maçlarla sınav). Yalnızca anlamlı şekilde daha iyi tahmin eden gruplarda tahmine katılır.</p>
    <table class="ktab"><tr><th>Grup</th><th>iddaa</th><th>İz</th><th>Durum</th></tr>${Object.entries(O.iz.grup || {}).map(([g, o]) => `<tr><td>${({ sonuc: 'Maç sonucu', gol: 'Gol alt/üst', kg: 'KG var/yok', ilkyari: 'İlk yarı golleri', iyms: 'İY/MS', birlesik: 'Birleşik (MS & gol/KG)' })[g] || g}</td><td>${o.sinav.piyasa}</td><td>${o.sinav.iz}</td><td${o.kabul ? ' class="hit"' : ''}>${o.kabul ? 'kullanılıyor' : 'geçemedi'}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Sayılar ortalama tahmin kaybıdır: küçük olan daha iyi. Sınavı geçemeyen grupta iz yalnızca maç kartında bilgi olarak görünür; motor her gün yeniden dener.</p></div>` : ''}
  ${O.konsey && Object.keys(O.konsey).length ? `<div class="card"><h2>Robot konseyi <span class="tag">3 robot</span></h2>
    <p class="muted" style="margin:0 0 8px">iddaa piyasası, istatistik modeli (takımların geçmiş sonuçları; oranlara bakmaz) ve dünya bahis piyasası aynı maça bakar. Ortak kararın ağırlıkları her sabah geçmiş maçlardan öğrenilir; görmediği maçlarda iddaa'yı anlamlı şekilde geçerse kullanılır.</p>
    <table class="ktab"><tr><th>Bahis</th><th>iddaa</th><th>Konsey</th><th>Model payı</th><th>Durum</th></tr>${Object.entries(O.konsey).map(([k, o]) => `<tr><td>${({ 1: 'MS 1', X: 'MS 0', 2: 'MS 2', 'U2.5': '2,5 Üst', KGV: 'KG Var' })[k] || k}</td><td>${o.sinav.iddaaOlcekli}</td><td>${o.sinav.konsey}</td><td>${o.agirlik.model}</td><td${o.kabul ? ' class="hit"' : ''}>${o.kabul ? 'kullanılıyor' : 'iddaa karar verir'}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Sayılar ortalama tahmin kaybıdır (küçük daha iyi). Model payı 0'a yakın ya da eksiyse istatistik modeli oranların bilmediği bir şey bilmiyor demektir.</p>
    ${O.modelIddaa?.ayrisan ? `<p style="margin:8px 0 0"><b>Tartışmanın sonucu:</b> ${O.modelIddaa.n} maçın ${O.modelIddaa.ayrisan}'ünde model ile iddaa farklı sonuç dedi; model <b>${O.modelIddaa.model}</b>, iddaa <b>${O.modelIddaa.iddaa}</b> kez haklı çıktı. ${O.modelIddaa.iddaa > O.modelIddaa.model ? 'Bu yüzden bankoda ve Futbol ekranındaki ana tahminde konsey kararı (iddaa ağırlıklı) kullanılıyor; model ikinci görüş olarak gösteriliyor.' : ''}</p>` : ''}
    ${O.hareketRobotu?.n ? `<p style="margin:8px 0 0"><b>4. robot · Hareket:</b> açılıştan kapanışa oran hareketi ${O.hareketRobotu.n} pazar sonucunda sınandı (t=${O.hareketRobotu.t}). ${O.hareketRobotu.kabul ? 'Anlamlı çıktı; teyitli 2\'li seçimlerinde kullanılıyor.' : 'Son oranın ötesinde ek bilgi taşımıyor; söz hakkı yok. Her gün yeniden sınanıyor.'}</p>` : ''}</div>` : ''}
  ${O.dilim?.n ? `<div class="card"><h2>Doğruluk karnesi <span class="tag">${O.dilim.n} seçim</span></h2>
    <table class="ktab"><tr><th>Motorun verdiği ihtimal</th><th>Seçim</th><th>Tuttu</th><th>Beklenen</th></tr>${O.dilim.satir.map((r) => `<tr><td>${r.ad}</td><td>${r.n}</td><td><b>${r.tutan}</b></td><td>${num(r.beklenen, 0)}</td></tr>`).join('')}</table>
    ${O.gunler?.length ? `<table class="ktab" style="margin-top:10px"><tr><th>Gün</th><th>Bizim seçimler<br><span class="muted">tuttu / beklenen</span></th><th>Favoriler (tüm maçlar)<br><span class="muted">kazandı / beklenen</span></th></tr>${O.gunler.slice().reverse().map((g) => `<tr><td>${g.d.slice(8, 10)}.${g.d.slice(5, 7)}</td><td class="${g.z <= -1.5 ? 'miss' : g.z >= 1.5 ? 'hit' : ''}"><b>${g.tutan}</b> / ${num(g.beklenen, 0)}</td><td class="${g.fav && g.fav.w < g.fav.e - 1 ? 'miss' : ''}">${g.fav ? `${g.fav.w} / ${num(g.fav.e, 0)}` : '–'}</td></tr>`).join('')}</table>` : ''}
    <p class="muted" style="margin:8px 0 0">Her satırda “tuttu” ile “beklenen” birbirine yakınsa motor doğru ölçüyor demektir. Gün tablosunda favorilerin de beklenenden az kazandığı günler “sürpriz günü”dür: o gün bütün piyasa yanılmıştır. Seçimlerin büyük kısmı motorun bile düşük ihtimal verdiği sürpriz bahisler (İY/MS, 6+ gol, iki yarı KG, yüksek oranlı 4'lüler); bunlar çoğunlukla yatar. Kötü giden günlerin ana nedeni bu ve normal şans dalgalanması.</p></div>` : ''}
  ${O.golprofil?.tek ? (() => { const G = O.golprofil, NM = { KGV: 'KG Var', 'U1.5': '1,5 Üst', 'U2.5': '2,5 Üst', 'U3.5': '3,5 Üst', G6: '6+ gol', KK2: 'İki yarıda KG', IYKG: 'İY KG', IU05: 'İY 0,5 Üst', IU15: 'İY 1,5 Üst' };
    const rows = Object.entries(G.tek).filter(([k]) => NM[k]).map(([k, o]) => { const kr = G.karar?.[k]; return `<tr><td>${NM[k]}</td><td>%${Math.round(100 * o.ust)}</td><td>%${Math.round(100 * o.alt)}</td><td>%${Math.round(100 * o.ort)}</td><td>${kr ? (kr.kabul ? '<b class="hit">katıyor ✓</b>' : 'katmıyor') : '—'}</td></tr>`; }).join('');
    return `<div class="card"><h2>Gol profili robotu <span class="tag">takım + lig gol karakteri</span></h2><p style="margin:0 0 8px">${esc(G.bulgu)}</p>
      <table class="t"><thead><tr><th>Pazar</th><th>En gollü %20</th><th>En golsüz %20</th><th>Ortalama</th><th>iddaa'ya ek bilgi</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted" style="margin:8px 0 0;font-size:12.5px">Profil: iki takımın son 12 maçında attığı/yediği goller ve o pazarın ne sıklıkla gerçekleştiği, ligin son 150 günlük oranına doğru büzülerek (az maçlı takımda lig ağır basar). Her maç yalnızca kendinden önceki maçlarla değerlendirildi. "iddaa'ya ek bilgi": oranlı maçlarda profil iddaa ihtimalini iyileştiriyor mu (eski %60'ta öğren, yeni %40'ta sına, t ≥ 2). Katmıyorsa iddaa takım formunu zaten fiyatlıyor demektir; profil yine listelerde bilgi olarak ve 6+ gol / iki yarıda KG / 3,5 Üst listelerinde golsüz profilli maçları ayıklamak için kullanılır.</p></div>`; })() : ''}
  ${O.sapma ? (() => { const A = Object.entries(O.sapma).filter(([, o]) => o.kabul || Math.abs(o.z) >= 2).sort((a, b) => Math.abs(b[1].z) - Math.abs(a[1].z)).slice(0, 8); return A.length ? `<div class="card"><h2>Pazar sapması <span class="tag">iddaa nerede yanılıyor?</span></h2>
    <table class="ktab"><tr><th>Pazar</th><th>Tuttu / iddaa'nın beklentisi</th><th>Durum</th></tr>${A.map(([k, o]) => `<tr><td>${esc(labelOfMk(k))}</td><td>${o.tutan} / ${num(o.beklenen, 0)}</td><td class="${o.kabul ? 'hit' : 'muted'}">${o.kabul ? `düzeltiliyor ${o.r > 1 ? '+' : '−'}%${Math.round(Math.abs(o.r - 1) * 100)}` : 'izleniyor'}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Bir pazarda iddaa'nın ihtimali sürekli fazla ya da eksik tutuyorsa (eski dönemde kanıtlanıp yeni dönemde de aynı yönde), motor o pazarın ihtimalini düzeltir ve listeler buna göre sıralanır. Karar defterindeki iki gün kuralına tabidir.</p></div>` : ''; })() : ''}
  ${O.oranAralik?.tablo ? (() => { const T = O.oranAralik.tablo, ON = ['KG Var', '2,5 Üst', 'MS 1/2 + 2,5 Üst', 'MS 1/2 + KG Var', '2,5 Üst + KG Var', 'İY 0,5 Üst', '1,5 Üst', '3,5 Üst', 'İki yarıda KG', '6+ gol', 'MS 1 / 2', 'Çifte şans'];
    const keys = [...ON.filter((g) => T[g]), ...Object.keys(T).filter((g) => !ON.includes(g)).sort()], K = new Map([...(O.oranAralik.guclu || []), ...(O.oranAralik.zayif || [])].map((c) => [`${c.g}|${c.b}`, c]));
    const row = (g, c) => { const k = K.get(`${g}|${c.b}`); return `<tr><td>${c.ad}</td><td>${c.n}</td><td class="${c.isabet > c.beklenen + 0.02 ? 'hit' : c.isabet < c.beklenen - 0.02 ? 'miss' : ''}"><b>%${Math.round(100 * c.isabet)}</b> / %${Math.round(100 * c.beklenen)}</td><td>${Math.round(100 * c.getiri)} TL</td><td class="${k ? (k.r > 1 ? 'hit' : 'miss') : 'muted'}">${k ? (k.r > 1 ? 'güçlü' : 'kaçın') : '—'}</td></tr>`; };
    return `<div class="card"><h2>Oran aralığı karnesi <span class="tag">pazar × oran</span></h2>
    <p class="muted" style="margin:0 0 6px">Geçmişte biten maçlarda her pazarın her oran aralığında kaç bahis tuttu, iddaa'nın beklentisi neydi ve 100 TL ne döndü. Bir aralık eski ve yeni dönemde aynı yönde sapıyorsa motor onu öğrenir: <b>güçlü</b> aralıkta seçimin ihtimali artırılır, <b>kaçın</b> aralığı kuponlara alınmaz.</p>
    ${keys.map((g, i) => `<details${i < 2 ? ' open' : ''}><summary><b>${esc(g)}</b> <span class="muted">${T[g].reduce((a, c) => a + c.n, 0)} bahis</span></summary><table class="ktab"><tr><th>Oran</th><th>Bahis</th><th>Tuttu / beklenen</th><th>100 TL →</th><th>Motor</th></tr>${T[g].map((c) => row(g, c)).join('')}</table></details>`).join('')}
    ${O.oranAralik.arsiv && Object.keys(O.oranAralik.arsiv).length ? `<details><summary><b>Arşiv: 56 bin maç</b> <span class="muted">dünya kapanış oranları</span></summary><table class="ktab"><tr><th>Pazar</th><th>Oran</th><th>Maç</th><th>Tuttu / beklenen</th></tr>${Object.entries(O.oranAralik.arsiv).flatMap(([g, L]) => L.map((c) => `<tr><td>${esc(g)}</td><td>${c.ad}</td><td>${c.n}</td><td>%${Math.round(100 * c.isabet)} / %${Math.round(100 * c.beklenen)}</td></tr>`)).join('')}</table></details>` : ''}
    <p class="muted" style="margin:8px 0 0">Okuma: tablo, iddaa'nın oranları her aralıkta genelde doğru fiyatladığını gösteriyor; 100 TL'nin dönüşü düşük oranlarda ~85–90 TL, yüksek oranlı birleşik bahislerde (MS + Üst 4,00+, MS + KG 4,00+) 45–75 TL'ye iniyor. Bu yüzden kuponlar düşük–orta oranlı, kanıtlı aralıklardan kurulur.</p></div>`; })() : ''}
  ${O.yuksek?.length ? `<div class="card"><h2>100'de 90 tutan oran var mı? <span class="tag">düşük oranlar</span></h2>
    <table class="ktab"><tr><th>iddaa oranı</th><th>Bahis</th><th>Tuttu</th><th>100 TL →</th></tr>${O.yuksek.map((r) => `<tr><td>${r.ad}</td><td>${r.n}</td><td class="${r.isabet >= 0.9 ? 'hit' : ''}"><b>%${Math.round(100 * r.isabet)}</b></td><td>${Math.round(100 * r.getiri)} TL</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Bütün pazarlarda (MS, çifte şans, alt/üst, KG, İY) gerçekleşen sonuçlar. %90 isabet ancak 1,05 altındaki oranlarda görülür ve bunlar bile 100 TL'yi geri getirmez; iddaa düşük oranlarda da kâr payı alır. 56 bin maçlık arşivde de “%90 tutar” denilen favoriler gerçekten ~%91 kazandı, ama adil oranları zaten ~1,08'di. Bu yüzden banko kuponlar 2–3 güçlü seçimle ~1,35'e kurulur.</p></div>` : ''}
  ${O.hareket ? `<div class="card"><h2>Son dakika: oran hareketi <span class="tag">sabah → maç saati</span></h2>
    <table class="ktab"><tr><th>Seçimin oranı</th><th>Seçim</th><th>Tuttu</th><th>Sabah / kapanış beklentisi</th></tr>${O.hareket.bant.filter((b) => b.n).map((b) => `<tr><td>${b.ad}</td><td>${b.n}</td><td><b>${b.tutan}</b></td><td>${num(b.beklenen, 0)}${b.kapanis != null ? ` / ${num(b.kapanis, 0)}` : ''}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Kadro ve sakatlık haberleri maça doğru oranlara yansır. Oranı sonradan yükselen seçimler beklenenden az, düşenler fazla tutar. Son dakika robotu bu yüzden kupondaki yükselen seçim için yedek önerir.${O.hareket.guncel?.takas ? ` Şimdiye kadar ${O.hareket.guncel.takas} değişiklik: çıkarılanların ${O.hareket.guncel.eskiW}'i, yerine gelenlerin ${O.hareket.guncel.takasW}'i tuttu.` : ''}</p></div>` : ''}
  ${O.clv?.n ? `<div class="card"><h2>Kapanış oranı (CLV) <span class="tag">${O.clv.n} seçim</span></h2>
    <p style="margin:0 0 8px">Ortalama <b class="${O.clv.t >= 2 ? 'hit' : O.clv.t <= -2 ? 'miss' : ''}">${O.clv.ort >= 0 ? '+' : ''}%${num(100 * O.clv.ort, 1)}</b> · oran sonradan düştü %${Math.round(100 * O.clv.poz)} · yükseldi %${Math.round(100 * O.clv.neg)}</p>
    <table class="ktab"><tr><th>Pazar ailesi</th><th>Seçim</th><th>CLV</th><th>Tuttu / sabah / kapanış</th></tr>${(O.clv.aile || []).filter((o) => o.n >= 10).map((o) => `<tr${o.kacin ? ' class="miss"' : ''}><td>${esc(o.k)}${o.kacin ? ' · kuponlardan çıkarıldı' : ''}</td><td>${o.n}</td><td class="${o.t >= 2 ? 'hit' : o.t <= -2 ? 'miss' : ''}">${o.ort >= 0 ? '+' : ''}%${num(100 * o.ort, 1)}</td><td>${o.tutan} / ${num(o.sabah, 0)} / ${num(o.kapanis, 0)}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">CLV = aldığımız oran ÷ maç başlamadan önceki son oran − 1. Artı ise piyasa sonradan bize katılmıştır; profesyoneller başarıyı tutan kupondan çok buna bakar, çünkü çok daha az örnekle konuşur. Kapanışı eğitim ve sınav döneminde sürekli aleyhimize giden aile kuponlardan otomatik çıkarılır.</p></div>` : ''}
  ${O.teyit ? `<div class="card"><h2>Teyit robotu <span class="tag">maça 90 dk kala</span></h2>
    <table class="ktab"><tr><th>Oran durumu</th><th>Seçim</th><th>Tuttu</th><th>Sabah / kapanış beklentisi</th></tr>${O.teyit.durum.filter((b) => b.n).map((b) => `<tr><td>${b.ad}</td><td>${b.n}</td><td><b>${b.tutan}</b></td><td>${num(b.sabah, 0)} / ${num(b.kapanis, 0)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sonuçlar birikiyor</td></tr>'}</table>
    <p class="muted" style="margin:8px 0 0">${O.teyit.t2?.n ? `Teyitli 2'li: ${O.teyit.t2.n} kuponun <b>${O.teyit.t2.tutan}</b>'i tuttu (beklenen ${num(O.teyit.t2.beklenen, 1)}), 100 TL → ${Math.round(100 * O.teyit.t2.getiri)} TL. ` : ''}Kupon kartlarında her seçimin altında “teyitli” ya da “teyit yok” yazar.</p></div>` : ''}
  ${O.kuponMat?.satir?.length ? `<div class="card"><h2>Kupon matematiği <span class="tag">maç sayısı</span></h2>
    <table class="ktab"><tr><th>Maç</th><th>Kupon</th><th>Tuttu</th><th>100 TL → gerçek</th><th>Teorik</th></tr>${O.kuponMat.satir.map((r) => `<tr><td>${r.bacak}'li</td><td>${r.n}</td><td>${r.kazanan}</td><td class="${r.getiri >= 1 ? 'hit' : 'miss'}">${Math.round(100 * r.getiri)} TL</td><td>${Math.round(100 * r.teorik)} TL</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">iddaa tekli bahiste 100 TL'nin ~${Math.round(100 * O.kuponMat.odeme)} TL'sini geri öder; bu kesinti kupondaki her maçta çarpılır (teorik sütun). Az kupondaki “gerçek” sonuç şansa çok bağlıdır; uzun vadede teorik değere yaklaşır.</p></div>` : ''}
  ${O.ayrisma?.buyuk ? `<div class="card"><h2>Piyasa ayrışması <span class="tag">iddaa ↔ dünya</span></h2>
    <p style="margin:0">iddaa ile dünya piyasası <b>${O.ayrisma.buyuk}</b> maçta 8+ puan farklı fiyat verdi. Bu maçlarda tahmin kaybı: iddaa <b>${O.ayrisma.iddaa}</b>, dünya <b>${O.ayrisma.dunya}</b> (küçük olan daha isabetli; t=${O.ayrisma.t}).</p>
    <p class="muted" style="margin:8px 0 0">${O.ayrisma.t >= 2 ? 'Dünya piyasası bu maçlarda anlamlı şekilde daha isabetli: değer radarı bu yüzden önemli.' : O.ayrisma.t <= -2 ? 'iddaa bu maçlarda anlamlı şekilde daha isabetli.' : 'Henüz anlamlı fark yok; örnek biriktikçe netleşecek.'} Ayrışma şike demek değildir: çoğu zaman kadro haberinin bürolara farklı zamanlarda yansımasıdır. Profesyonel şike tespit sistemleri bile maçların yalnızca ~%0,2'sini şüpheli bulur.</p></div>` : ''}
  <div class="card"><h2>Oran bantları <span class="tag">100 TL ne döndü?</span></h2>
    <table class="ktab"><tr><th>Oran</th><th>iddaa geneli</th><th>Bizim seçimler</th></tr>${(O.bant || []).map((b, i) => `<tr${kb.has(i) ? ' class="miss"' : ''}><td>${b.bant}${kb.has(i) ? ' · kaçınılıyor' : ''}</td><td>${b.piyasa ? `${tl(b.piyasa.getiri)} <span class="muted">(${b.piyasa.n})</span>` : '–'}</td><td>${b.bizim ? `${tl(b.bizim.getiri)} <span class="muted">(${b.bizim.n})</span>` : '–'}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">100 TL'nin altı = uzun vadede kayıp. Parantez içi örnek sayısıdır; az örnekli satırlar şans etkisi taşır.</p></div>
  ${lig.length ? `<div class="card"><h2>Ligler <span class="tag">son 30 gün</span></h2><table class="ktab"><tr><th>Lig</th><th>Tutan</th><th>Beklenen</th></tr>${[...worst, ...bestL.filter((x) => !worst.includes(x))].map((o) => `<tr${kl.has(o.lg) ? ' class="miss"' : ''}><td>${esc(o.ad)}${kl.has(o.lg) ? ' · kuponlardan çıkarıldı' : ''}</td><td>${o.tutan}/${o.n}</td><td>${num(o.beklenen, 1)}</td></tr>`).join('')}</table></div>` : ''}
  <div class="card"><h2>Listeler ve kuponlar <span class="tag">tutan / beklenen</span></h2><table class="ktab"><tr><th>Liste</th><th>Seçim</th><th>Tutan</th><th>Beklenen</th></tr>${(O.liste || []).map((o) => `<tr><td>${esc(name(o.k))}</td><td>${o.n}</td><td${o.z <= -2 ? ' class="miss"' : o.z >= 2 ? ' class="hit"' : ''}>${o.tutan}</td><td>${num(o.beklenen, 1)}</td></tr>`).join('')}</table>
    <p class="muted" style="margin:8px 0 0">Tutan sayısı beklenene yakınsa olasılıklar doğru ölçülüyor demektir. Nadir bahis listeleri (6+ gol, İY/MS) çoğu gün yatar; bu bir hata değil, bahsin doğasıdır.</p></div>`;
}

/** Tarih: gecmiste kurulan kuponlar, guclu secimler, basketbol kuponlari ve listeler; sonuclariyla. Son 45 gun gunluk veriden,
 * daha eskisi aylik arsivden gelir. Mevcut bolumlerin kart tasarimlari aynen kullanilir (gecmis gorunumu). */
const FC = [['combo', 'Günlük banko', 'banko'], ['combo2', 'Banko #2', 'banko'], ['combo3', 'Banko #3', 'banko'], ['cmbA', 'MS + Üst kuponu', 'cmb'], ['cmbB', 'MS + KG / Üst + KG kuponu', 'cmb'], ['cmbC', 'Karışık kupon (Üst + Alt + KG)', 'cmb'], ['h4orta', "4'lü orta", 'h4'], ['h4yuksek', "4'lü yüksek (KG)", 'h4'], ['h4kg', "4'lü KG (gollü)", 'h4']];
const BC = [['combo', 'Basketbol banko', 'bbanko'], ['orta', 'Basketbol orta', 'bbanko'], ['surpriz', 'Basketbol sürpriz', 'surpriz']];
const LGR = [['Gol listeleri', GOL.map(([k]) => k)], ['MS + Gol listeleri', CMBL.map(([k]) => k)], ['İY / MS listeleri', HFORD.map((v) => 'hf' + v)]];
function tarihPart(G, B) {
  const A = read('fg_arsiv', { days: {}, bdays: {}, ay: [] }), X = read('fg_arsiv_idx', null), today = istDay(Date.now());
  const FD = { ...A.days, ...(G?.days || {}) }, BD = { ...A.bdays, ...(B?.days || {}) };
  const dates = [...new Set([...Object.keys(FD), ...Object.keys(BD)])].filter((d) => d <= today).sort().reverse();
  if (!dates.length) return '';
  let d = read('kb_tarih', null); if (!dates.includes(d)) d = dates.find((x) => x < today) || dates[0];
  const T = FD[d] || {}, Bt = BD[d] || {}, short = (x) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' }).format(new Date(x + 'T12:00:00Z'));
  const coupons = [...FC.map(([k, t, c]) => (T[k] ? [T[k], t, c] : null)), ...BC.map(([k, t, c]) => (Bt[k] ? [Bt[k], t, c] : null))].filter(Boolean);
  const won = coupons.filter(([c]) => c.res === 'W').length, lost = coupons.filter(([c]) => c.res === 'L').length, wait = coupons.filter(([c]) => !c.res).length;
  const lists = LGR.map(([g, ks]) => [g, ks.filter((k) => T[k]?.legs)]).filter(([, ks]) => ks.length);
  const lh = lists.flatMap(([, ks]) => ks).reduce((a, k) => { const top = T[k].legs.slice(0, 7); return [a[0] + top.filter((l) => l.res === 'W').length, a[1] + top.reduce((s, l) => s + l.p, 0), a[2] + top.length]; }, [0, 0, 0]);
  const months = (X ? [...new Set([...(X.futbol || []), ...(X.basket || [])])] : []).filter((m) => !(A.ay || []).includes(m)).sort().reverse();
  const g = T.guclu, gw = g ? g.legs.filter((l) => l.res === 'W').length : 0;
  return `<h3 style="margin:4px 4px 8px">Tarih · geçmiş analizler</h3>
    <div class="card"><p class="muted" style="margin:0 0 8px">Bir gün seç: o gün kurulan kuponlar, güçlü seçimler ve listeler sonuçlarıyla görünür. Son 45 gün hazır; daha eskisi aylık arşivden iner.</p>
      <div class="seg" id="k-tarih">${dates.map((x) => `<button data-td="${x}" class="${x === d ? 'primary' : ''}">${x === today ? 'Bugün' : short(x)}</button>`).join('')}</div>
      ${months.length ? `<div class="chips" id="k-ay" style="margin:0"><span class="muted" style="align-self:center">Daha eski:</span>${months.map((m) => `<button data-ay="${m}">${new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(m + '-15T12:00:00Z'))}</button>`).join('')}</div>` : ''}</div>
    <div class="card"><h2>${dm(d)}</h2>
      <div class="pa-k"><span>Kuponlar</span><span><b class="hit">${won} tuttu</b> · <b class="miss">${lost} yattı</b>${wait ? ` · ${wait} bekliyor` : ''}</span></div>
      ${g ? `<div class="pa-k"><span>Güçlü seçimler</span><span><b>${gw}/${g.legs.length}</b> tuttu</span></div>` : ''}
      ${lh[2] ? `<div class="pa-k"><span>Listeler (ilk 7'ler)</span><span><b>${lh[0]}</b> tuttu · beklenen ${num(lh[1], 1)}</span></div>` : ''}
      ${!coupons.length && !g && !lh[2] ? '<p class="muted" style="margin:0">Bu gün için kayıt yok.</p>' : ''}</div>
    ${coupons.map(([c, t, cls]) => comboCard(c, t, cls)).join('')}
    ${g ? gucluCard(g, 'Güçlü seçimler', true) : ''}
    ${lists.map(([gr, ks]) => `<details class="card"><summary><b>${gr}</b> <span class="muted">· ${ks.length} liste · ${ks.reduce((a, k) => a + T[k].legs.slice(0, 7).filter((l) => l.res === 'W').length, 0)} tutan</span></summary><div style="margin-top:10px">${ks.map((k) => listCard(T[k], LISTS[k][0], '', LISTS[k][1], true)).join('')}</div></details>`).join('')}`;
}
