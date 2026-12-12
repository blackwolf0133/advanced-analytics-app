// Gol bildirimi: bugunku kuponlardaki (banko, 3 oranli, 4'luler, guclu secimler, teyitli 2'li) futbol maclari telefondaki
// canli takip servisine verilir. Gol olunca uygulama aciksa ekranin altinda serit + gol sesi, kapaliysa sesli bildirim gelir.
// Skor ESPN'den 30 sn'de bir okunur; ESPN'in gecikmesi kadar (genelde 30-90 sn) gec gelebilir.
import { read, write } from './veristore.js';
import { esc } from './ui.js';
import { loadDaily } from './gunlukui.js';
import { footState } from './livekupon.js';

const KEYS = ['combo', 'combo2', 'combo3', 'cmbA', 'cmbB', 'cmbC', 'h4orta', 'h4yuksek', 'h4kg', 'guclu'];
const st = { sent: null, q: [], cur: null, timer: null, onOpen: null };
export const goalOn = () => read('goal_on', true) !== false;
export const hasNative = () => !!window.Native?.setGoalWatch;

/** Kupondaki, bitmemis futbol secimleri (son 3 saatte baslamis ya da onumuzdeki 2 gunde baslayacak). */
function legsNow() {
  const G = loadDaily(), now = Date.now(), out = []; if (!G?.days) return out;
  const add = (l) => { if (!l?.id || l.res || /\|/.test(String(l.id))) return; const t = Date.parse(l.t); if (t > now - 3 * 36e5 && t < now + 2 * 864e5) out.push(l); };
  for (const T of Object.values(G.days)) {
    for (const k of KEYS) { const c = T?.[k]; for (const l of c?.legs || []) add(l); for (const l of c?.guncel?.legs || []) add(l); }
    for (const c of [...(T?.t2 || []), ...(T?.t3 || [])]) for (const l of c.legs || []) add(l);   // teyitli 2'li / 3'lu maclari da
    for (const c of T?.t2 || []) for (const l of c.legs || []) add(l);
  }
  return out;
}
/** Servise gidecek liste: mac basina bir kayit ve kupondaki secim adlari. */
export function watchList() {
  const M = new Map();
  for (const l of legsNow()) { const id = String(l.id), m = M.get(id) || { id, lg: l.lg, t: l.t, h: l.h, a: l.a, picks: [] }; const lab = l.label || l.mk; if (!m.picks.includes(lab)) m.picks.push(lab); M.set(id, m); }
  return [...M.values()].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
}
/** Listeyi servise bildirir (degistiyse ya da zorla). */
export function sync(force = false) {
  if (!hasNative()) return;
  const s = JSON.stringify(watchList()), key = s + goalOn();
  if (!force && key === st.sent) return; st.sent = key;
  try { Native.setGoalWatch(s, goalOn()); } catch (e) { /* eski surum kopru */ }
}

/** Secimin bu skorla durumu: tutuyor / tutmuyor / belli degil. */
function pickRows(id, hs, as) {
  const seen = new Set(), rows = [];
  for (const l of legsNow()) {
    if (String(l.id) !== String(id)) continue; const lab = l.label || l.mk; if (seen.has(lab)) continue; seen.add(lab);
    const s = footState(l.mk, [hs, as], null, false, false);
    rows.push(`<span class="gs-pk ${s === 'won' || s === 'ok' ? 'ok' : s === 'no' || s === 'lost' ? 'no' : ''}">${s === 'won' || s === 'ok' ? '✓' : s === 'no' || s === 'lost' ? '✗' : '·'} ${esc(lab)}</span>`);
  }
  return rows.join('');
}

function render(g) {
  const bar = document.getElementById('golbar'); if (!bar) return;
  const iptal = !!g.iptal, hs = g.hs, as = g.as, H = g.side === 0, A = g.side === 1;
  const picks = g.demo ? `<span class="gs-pk ok">✓ KG Var</span><span class="gs-pk no">✗ 2,5 Alt</span>` : pickRows(g.id, hs, as);
  bar.innerHTML = `<div class="gol-strip${iptal ? ' iptal' : ''}" role="status" aria-live="assertive">
    <div class="gs-ball" aria-hidden="true">${iptal ? 'VAR' : '⚽'}</div>
    <div class="gs-b">
      <div class="gs-t">${iptal ? '<b>Gol iptal</b>' : `<b>GOL!</b> ${esc(g.team || '')}`}${g.min ? ` <span class="gs-min">${esc(g.min)}</span>` : ''}</div>
      <div class="gs-s"><span class="${H ? 'gs-hl' : ''}">${esc(g.h)}</span> <b>${hs} – ${as}</b> <span class="${A ? 'gs-hl' : ''}">${esc(g.a)}</span></div>
      ${g.who ? `<div class="gs-w">${esc(g.who)}</div>` : ''}
      ${picks ? `<div class="gs-p">${picks}</div>` : ''}
    </div>
    <button class="gs-x" aria-label="Kapat">×</button></div>`;
  const el = bar.firstElementChild; requestAnimationFrame(() => el.classList.add('on'));
  el.querySelector('.gs-x').onclick = (e) => { e.stopPropagation(); next(); };
  el.onclick = () => { next(); st.onOpen?.(); };
}
function next() {
  clearTimeout(st.timer); const bar = document.getElementById('golbar'), el = bar?.firstElementChild;
  if (el) { el.classList.remove('on'); setTimeout(() => { if (bar.firstElementChild === el) bar.innerHTML = ''; show(); }, 280); } else show();
  st.cur = null;
}
function show() { if (st.cur || !st.q.length) return; st.cur = st.q.shift(); render(st.cur); st.timer = setTimeout(next, 10000); }

/** Servisten gelen gol (uygulama ondeyken). Ses Java tarafinda calinir. */
export function onGoal(g) { st.q.push(g); if (!st.cur) show(); }
export function setOpen(fn) { st.onOpen = fn; }

const T2S = { acik: 'Açık · yeni kupon çıkınca bildirir', kapali: 'Kapalı', izin: 'Bildirim izni verilmemiş: Android ayarlarından Advanced Analytics bildirimlerine izin ver' };
const t2Native = () => !!window.Native?.setT2;
const t2State = () => { try { return Native.t2State(); } catch { return 'acik'; } };
const batState = () => { try { return window.Native?.batteryState ? Native.batteryState() : ''; } catch { return ''; } };
export const t2On = () => read('t2_on', true) !== false;
const STATE = { on: 'Açık · şu an maç izleniyor', bekliyor: 'Açık · sıradaki kupon maçında kendiliğinden başlar', kapali: 'Kapalı', izin: 'Bildirim izni verilmemiş: Android ayarlarından Advanced Analytics bildirimlerine izin ver' };
/** Ayarlar karti. */
export function card() {
  const W = watchList(), s = hasNative() ? (() => { try { return Native.goalState(); } catch { return 'bekliyor'; } })() : null;
  return `<div class="card" id="gol-card"><h2>⚽ Gol bildirimi</h2>
    <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="gol-on" ${goalOn() ? 'checked' : ''}> Kupondaki maçlarda gol olunca sesli bildir</label>
    <p class="muted" style="margin:6px 0 0">${hasNative() ? `Durum: <b>${esc(STATE[s] || s)}</b>` : 'Bu özellik yalnızca telefon uygulamasında çalışır.'}${W.length ? ` · takipte ${W.length} maç (ilki ${new Date(W[0].t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })})` : ' · bugün takip edilecek kupon maçı yok'}</p>
    <div class="row" style="gap:8px;margin-top:10px"><button id="gol-test" class="grow">Deneme: sesi ve şeridi göster</button></div>
    <p class="muted" style="margin:8px 0 0;font-size:12.5px">Banko, 3 oranlı, 4'lü kuponlar, güçlü seçimler ve teyitli 2'lideki maçlar izlenir. Uygulama açıkken ekranın altında şerit çıkar ve gol sesi çalar; kapalıyken telefon sesli bildirim gönderir (takım, skor, dakika, golü atan ve kupondaki seçimler). Maç saatlerinde “Canlı gol takibi” diye sessiz bir bildirim durur; oradan “Bugünlük kapat” diyebilirsin. Skorlar ESPN'den 30 saniyede bir okunur; gol bildirimi 30–90 saniye gecikebilir. VAR iptalleri de bildirilir.</p></div>
  <div class="card" id="t2-card"><h2>✓ Teyitli kupon bildirimi (2'li ve 3'lü)</h2>
    <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="t2-on" ${t2On() ? 'checked' : ''}> Teyitli 2'li ya da 3'lü yayınlanınca sesli bildir</label>
    <p class="muted" style="margin:6px 0 0">${t2Native() ? `Durum: <b>${esc(T2S[t2State()] || 'Açık')}</b>` : 'Bu özellik yalnızca telefon uygulamasında çalışır.'}</p>
    ${batState() === 'kisitli' ? `<p style="margin:8px 0 0"><b class="miss">Pil kısıtlaması açık:</b> Android ekran kapalıyken arka plan kontrollerini geciktirebilir. Bildirimler zamanında gelsin diye uygulamayı pil optimizasyonundan çıkar.</p>` : batState() === 'serbest' ? '<p class="muted" style="margin:8px 0 0">Pil kısıtlaması kapalı ✓ (bildirimler gecikmez)</p>' : ''}
    <div class="row" style="gap:8px;margin-top:10px"><button id="t2-test" class="grow">Şimdi kontrol et</button>${batState() === 'kisitli' ? '<button id="t2-bat" class="grow primary">Pil kısıtlamasını kaldır</button>' : ''}</div>
    <p class="muted" style="margin:8px 0 0;font-size:12.5px">Teyitli 2'li ve 3'lü, maç saatine 25–150 dakika kala oranlar teyit edilince kurulur; saati önceden belli değildir. Telefon günün her saati 10 dakikada bir çok küçük bir dosyaya (~1 KB) bakar (ekran kapalıyken de, birkaç saniyelik sessiz bir kontrolle), yeni kupon çıkınca maçlar, saatler ve oranlarla bildirim gönderir. Bildirime dokununca doğrudan Teyitli 2'li bölümü açılır (3'lüler bir yanındaki bölümde). Maça 3 dakikadan az kalmışsa bildirim gönderilmez.</p></div>`;
}
export function bind(toast, re) {
  const on = document.getElementById('gol-on'); if (!on) return;
  on.onchange = (e) => { write('goal_on', e.target.checked); sync(true); toast(e.target.checked ? 'Gol bildirimi açıldı.' : 'Gol bildirimi kapatıldı.'); setTimeout(re, 400); };
  const t2 = document.getElementById('t2-on');
  if (t2) t2.onchange = (e) => { write('t2_on', e.target.checked); if (t2Native()) try { Native.setT2(e.target.checked); } catch (x) { /* eski surum */ } toast(e.target.checked ? "Teyitli 2'li bildirimi açıldı." : "Teyitli 2'li bildirimi kapatıldı."); setTimeout(re, 400); };
  const t2b = document.getElementById('t2-bat');
  if (t2b) t2b.onclick = () => { try { Native.askBattery(); } catch (x) { /* eski surum */ } toast('Açılan pencerede "İzin ver" de; sonra bu ekrana dön.', 4000); setTimeout(re, 8000); };
  const t2t = document.getElementById('t2-test');
  if (t2t) t2t.onclick = () => { if (t2Native()) { try { Native.t2Check(); } catch (x) { /* eski surum */ } toast('Kontrol edildi: yeni Teyitli 2\'li varsa bildirim gelir.', 3500); } else toast('Yalnızca telefon uygulamasında.'); };
    document.getElementById('gol-test').onclick = () => {
    if (hasNative()) try { Native.goalTest(); } catch (e) { /* eski surum */ }
    onGoal({ demo: true, side: 0, team: 'Ev Sahibi', h: 'Ev Sahibi', a: 'Deplasman', hs: 2, as: 1, min: "67'", who: 'Deneme Oyuncu' });
  };
}
