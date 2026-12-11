// Ana uygulama (telefon): rulet, futbol (60+ lig ve milli maclar), basketbol (12 lig). Hesaplar telefonda yapilir.
import * as R from './roulette.js';
import { loadRoulette, saveRoulette, activeSession, newSession, withActive, read, write } from './veristore.js';
import { $, esc, pct, num, ball, Native } from './ui.js';
import { viewBasket } from './basketui.js';
import { viewFootball } from './footballui.js';
import { viewKombine } from './kombineui.js';
import * as AI from './aiui.js';
import { onHttp } from './net.js';
import * as U from './update.js';
import * as GOL from './goalui.js';
import { loadDaily, downloadDaily } from './gunlukui.js';
import { httpGet } from './net.js';
import * as SN from './sanalui.js';

const VERSION = '0.48.0';
const st = { view: 'roulette', db: null, lastPred: undefined, armed: null, cap: 'off' };
const TITLES = { roulette: 'Rulet', football: 'Futbol', basket: 'Basketbol', kombine: 'Kombine', settings: 'Ayarlar' };

function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }
/** Iki kez dokununca calisan tehlikeli islem dugmesi. */
function confirmTap(btn, label, fn) {
  if (st.armed === btn.id) { st.armed = null; fn(); return; }
  st.armed = btn.id; const old = btn.textContent; btn.textContent = label;
  setTimeout(() => { if (st.armed === btn.id) { st.armed = null; btn.textContent = old; } }, 3000);
}
function setView(v) {
  st.view = v; $('#title').textContent = TITLES[v];
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  ({ roulette: viewRoulette, football: () => viewFootball(toast), basket: () => viewBasket(toast), kombine: () => viewKombine(toast), settings: viewSettings })[v]();
  $('#main').scrollTop = 0; snBar();
}
/* ---------------- sanal oyun (ek) ---------------- */
/** Kuponda secim varken alttaki serit; Sanal oyun bolumundeyken gizlenir. */
function snBar() {
  const here = st.view === 'kombine' && read('kb_sec', null) === 'sanal', h = here ? '' : SN.slipBar(), el = $('#sanalbar');
  el.innerHTML = h; document.body.classList.toggle('snb', !!h);
  const b = $('#sn-bar'); if (b) b.onclick = () => { write('kb_sec', 'sanal'); setView('kombine'); };
}
// "+ Oyna" / "Bu kuponu sanal oyna" dugmeleri her ekranda: tek dinleyici (satirin kendi tiklamasini tetiklemez).
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-sec],#sn-oyna,#sn-temizle,[data-sndel]')) setTimeout(snBar, 0);
  const b = e.target.closest('[data-oyna],[data-oynaall]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  let d; try { d = JSON.parse(b.dataset.oyna || b.dataset.oynaall); } catch { return; }
  toast(b.dataset.oynaall ? SN.addAll(d) : SN.toggle(d), 2200);
  document.querySelectorAll('[data-oyna]').forEach((x) => { let y; try { y = JSON.parse(x.dataset.oyna); } catch { return; } const on = SN.inSlip(y); x.classList.toggle('on', on); x.textContent = on ? '✓ Kuponda' : '+ Oyna'; });
  snBar();
}, true);

/* ---------------- rulet ---------------- */
function viewRoulette() {
  st.db = loadRoulette(); st.cap = Native?.captureState ? Native.captureState() : 'none';
  const db = st.db, s = activeSession(db);
  const head = `<div class="row" style="margin-bottom:12px">
      <select id="sess" class="grow">${db.sessions.map((x) => `<option value="${x.id}" ${x.id === db.active ? 'selected' : ''}>${esc(x.name)} · ${x.spins.length} sayı</option>`).join('') || '<option>Oturum yok</option>'}</select>
      <button id="new">Yeni oturum</button></div>`;
  if (!s) {
    $('#main').innerHTML = head + `<div class="card"><h2>Başlamak için</h2><p class="muted">“Yeni oturum”a dokunun. Oturum, bir masadaki sayıların tutulduğu defter sayfasıdır. Sayıları elle girebilir ya da program ekrandan kendisi okuyabilir.</p></div>${honest()}`;
    bindHead(); return;
  }
  const p = R.pending(s), k = R.stats(s), last = s.spins[s.spins.length - 1], hc = R.hotCold(s);
  const why = !p ? 'İlk sayı gelince tahmin burada görünür.' : p.basis === 'follower'
    ? `Bu oturumda <b>${p.basedOn}</b> sayısından sonra en çok <b>${p.predicted}</b> geldi (${p.baseN} seferin ${p.support}’i).`
    : `<b>${p.basedOn}</b> sayısından sonra ne geldiği henüz bilinmiyor; oturumda en sık çıkan sayı gösteriliyor (${p.baseN} turun ${p.support}’i).`;
  const lastTxt = last && last.p !== undefined ? (last.ph ? `<span class="hit">★ Son tahmin tuttu: ${last.p}</span>` : `Son tahmin ${last.p} idi, gelen ${last.v}${last.zh ? ' (komşu bölgesi tuttu)' : ''}.`) : '';
  const fresh = p && st.lastPred !== undefined && st.lastPred !== s.spins.length;
  st.lastPred = s.spins.length;
  $('#main').innerHTML = head + `
  <div class="card"><h2>Programın tahmini <span class="tag">geçmiş dökümü, garanti değil</span></h2>
    <div class="pred"><div class="big ${p ? R.color(p.predicted) : 'unk'} ${fresh ? 'pop' : ''}">${p ? p.predicted : '—'}</div><div><div>${why}</div><div class="muted" style="margin-top:6px">${lastTxt}</div></div></div>
  </div>
  <div class="card"><h2>Sayı gir <button id="undo" ${s.spins.length ? '' : 'disabled'} style="min-height:34px;padding:4px 12px">Geri al</button></h2>
    <div class="pad" id="pad"><button class="zero green" data-n="0">0</button>${Array.from({ length: 36 }, (_, i) => `<button class="${R.color(i + 1)}" data-n="${i + 1}">${i + 1}</button>`).join('')}</div>
  </div>
  ${p ? `<div class="card"><h2>Sıcak komşu bölgeleri <span class="tag">merkez ± 2 komşu</span></h2>
    ${p.zones.map((z, i) => `<div class="zone"><b>${i + 1}.</b>${z.numbers.map((v) => ball(v, v === z.center ? 'center' : '')).join('')}</div>`).join('')}</div>` : ''}
  <div class="card"><h2>Karne</h2>
    <div class="tiles"><div class="tile"><span>Tahmin</span><b>${k.n}</b></div><div class="tile gold"><span>Tutan ★</span><b>${k.hits}</b></div><div class="tile"><span>Şansla beklenen</span><b>${num(k.expected)}</b></div>
      <div class="tile"><span>Bölge tuttu</span><b>${k.zhits}</b></div><div class="tile"><span>Şansla beklenen</span><b>${num(k.zexpected)}</b></div><div class="tile"><span>Toplam sayı</span><b>${k.total}</b></div></div>
    <p class="muted" style="margin:10px 0 0">Çarkın hafızası yoktur: hangi sayı gösterilirse gösterilsin tutma şansı ${pct(R.CHANCE)}’dir; üç bölge 15 sayı kaplar ve şansla ${pct(R.ZONE_CHANCE)} tutar. “Tutan” sayısı “Şansla beklenen”e yakınsa tahmin rastgele seçimden farklı değildir.</p>
  </div>
  ${trialCard(s)}
  ${screenCard()}
  <div class="card"><h2>Geçmiş <span class="tag">en yeni başta</span></h2>
    <div class="hist">${s.spins.slice(-80).reverse().map((x) => ball(x.v, (x.ph ? 'star ' : '') + (x.imp ? 'imp' : ''))).join('') || '<span class="muted">Henüz sayı yok.</span>'}</div>
    ${s.spins.length ? `<p class="muted" style="margin:12px 0 4px">En çok çıkanlar</p><div class="row">${hc.hot.map((x) => ball(x.v) + `<small class="muted">×${x.n}</small>`).join('')}</div>
    <p class="muted" style="margin:10px 0 4px">En az çıkanlar</p><div class="row">${hc.cold.map((x) => ball(x.v) + `<small class="muted">×${x.n}</small>`).join('')}</div>` : ''}
    <p class="muted" style="margin:10px 0 0">Soluk toplar ekrandan içe aktarılan geçmiştir; analize girer, karneye sayılmaz.</p>
  </div>
  <div class="row"><button id="del" class="danger grow">Bu oturumu sil</button></div>`;
  bindHead();
  $('#pad').onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; withActive((x) => R.addSpin(x, Number(b.dataset.n))); viewRoulette(); };
  $('#undo').onclick = () => { withActive((x) => R.undo(x)); viewRoulette(); };
  $('#del').onclick = (e) => confirmTap(e.target, 'Emin misiniz? Tekrar dokunun', () => { const d = loadRoulette(); d.sessions = d.sessions.filter((x) => x.id !== d.active); d.active = d.sessions[0]?.id ?? null; saveRoulette(d); st.lastPred = undefined; viewRoulette(); });
  bindScreen(); bindTrial();
}
/* ---------- deneme karnesi: oynamadan, tahminler sansa gore nasil ve oynansaydi ne olurdu ---------- */
const TL = (v) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(Math.round(v)).toLocaleString('tr-TR')} TL`;
const VERDICT = { az: ['muted', 'Karar için en az 10 tahmin gerekli.'], ust: ['hit', 'Şansın belirgin üstünde (az veriyle yine de tesadüf olabilir; uzun denemede düşer mi bakın).'],
  biraz: ['', 'Şansın biraz üstünde, ama tesadüf sınırları içinde.'], esit: ['', 'Şans düzeyinde: rastgele seçimden farkı yok.'], altbiraz: ['', 'Şansın biraz altında, tesadüf sınırları içinde.'], alt: ['miss', 'Şansın belirgin altında.'] };
function trialCard(s) {
  const o = read('trial', { stake: 5, pay: 35 }), t = R.trial(s, o.stake, o.pay);
  const line = (name, x, note) => `<div class="trow"><b>${name}</b>: ${t.n} tahminde <b>${x.hit}</b> tuttu · şansla beklenen ${num(x.exp)}
    <div class="${VERDICT[x.v][0]}">${VERDICT[x.v][1]}${x.v !== 'az' ? ` <span class="muted">(Şansla bu kadar ya da daha iyisi: %${Math.round(x.p * 100)})</span>` : ''}</div>
    <div class="muted">Oynansaydı (${note}): yatan ${TL(x.cost).replace('+', '')}, sonuç <b class="${x.pl > 0 ? 'hit' : x.pl < 0 ? 'miss' : ''}">${TL(x.pl)}</b></div></div>`;
  return `<div class="card"><h2>Deneme karnesi <span class="tag">oynamadan</span></h2>
    <div class="row" style="gap:8px;align-items:center"><label class="muted">Sayı başına <input id="tstake" type="number" min="1" step="1" value="${o.stake}" style="width:70px"> TL</label>
      <select id="tpay"><option value="35" ${o.pay === 35 ? 'selected' : ''}>Standart masa (35'e 1)</option><option value="29" ${o.pay === 29 ? 'selected' : ''}>Çarpanlı masa (29'a 1)</option></select></div>
    ${line('Komşu bölgeleri (15 sayı)', t.zone, `her elde 15 sayıya ${o.stake} TL`)}
    ${line('Tek tahmin sayısı', t.single, `her elde 1 sayıya ${o.stake} TL`)}
    <p class="muted" style="margin:10px 0 0">Çarpan kazançları (100x, 300x…) hesaba katılmaz; rastgele gelir, tahmin edilemez. Uzun vadede her bahis ortalama yaklaşık %2,7 kaybettirir (çarpanlı masalarda da benzer: düşük ödeme çarpanlarla dengelenir). Bu kart eğlence içindir.</p></div>`;
}
function bindTrial() {
  const save = () => { const stake = Math.max(1, Number($('#tstake').value) || 5), pay = Number($('#tpay').value) || 35; write('trial', { stake, pay }); viewRoulette(); };
  if ($('#tstake')) { $('#tstake').onchange = save; $('#tpay').onchange = save; }
}
function bindHead() {
  $('#sess').onchange = (e) => { const d = loadRoulette(); d.active = Number(e.target.value); saveRoulette(d); st.lastPred = undefined; viewRoulette(); };
  $('#new').onclick = () => { const d = loadRoulette(); newSession(d, 'Masa ' + (d.seq + 1) + ' · ' + new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })); saveRoulette(d); st.lastPred = undefined; viewRoulette(); };
}
function screenCard() {
  if (st.cap === 'none') return `<div class="card"><h2>Ekrandan otomatik okuma</h2><p class="muted">Bu özellik yalnızca telefona kurulan uygulamada çalışır.</p></div>`;
  const on = st.cap === 'on', cfg = read('screen', null);
  return `<div class="card"><h2>Ekrandan otomatik okuma ${on ? '<span class="tag live">açık</span>' : '<span class="tag">kapalı</span>'}</h2>
    <button id="cap" class="${on ? '' : 'primary'}" style="width:100%">${on ? 'Okumayı ve yüzen pencereyi kapat' : 'Yüzen pencereyi aç'}</button>
    ${on ? `<p class="muted" style="margin:10px 0 0">Şimdi rulet oyununa geçin. Yüzen pencerede ${cfg ? '“Başlat”a' : '“Bölge”ye'} dokunun.</p>` : `<ol class="steps">
      <li>Düğmeye dokunun. Telefon iki izin ister: “diğer uygulamaların üzerinde göster” ve “ekranı kaydet”. Ekran kaydında <b>tüm ekran</b>ı seçin.</li>
      <li>Rulet oyununa geçin. Sayıların göründüğü yer ekranda olsun: “Sonuçlar” tablosu ya da üstteki tek sıralık şerit.</li>
      <li>Yüzen pencerede “Bölge”ye dokunun, geçmiş tablosunun çevresine kabaca bir çerçeve çizin (tek sıralık şerit için şeride bir kez dokunun). Satırları ve en yeni sayıyı program bulur; yeşil kutu doğruysa “Kaydet”.</li>
      <li>Tarayıcı tam ekrana geçer ya da sayfa kayarsa program bunu fark eder ve okuma yerini kendisi kaydırır.</li>
      <li>“Başlat”a dokunun. Yeni sayılar kendiliğinden kaydedilir; tahmin yüzen pencerede görünür.</li></ol>`}
  </div>`;
}
function bindScreen() {
  const b = $('#cap'); if (!b) return;
  b.onclick = () => {
    if (st.cap === 'on') { Native.stopCapture(); setTimeout(viewRoulette, 400); return; }
    const r = Native.startCapture();
    if (r === 'overlay') toast('Önce “diğer uygulamaların üzerinde göster” iznini açın, sonra geri dönüp düğmeye tekrar dokunun.', 6000);
  };
}
const honest = () => `<div class="warn"><b>Bilmeniz gereken:</b> Program gelen sayıları sayar ve geçmişte ne olduğunu gösterir. Sıradaki sayıyı bilemez; rulette her tur bir öncekinden bağımsızdır ve kasa avantajı (%2,7) hangi sayıya oynarsanız oynayın değişmez.</div>`;

/* ---------------- renk temasi ---------------- */
const THEMES = [['gece', 'Gece mavisi', ['#0e1319', '#161d26', '#4c9dff']], ['zumrut', 'Zümrüt', ['#0a1411', '#11201b', '#34d399']], ['altin', 'Altın', ['#0f0e0b', '#1a1813', '#f2c94c']],
  ['mor', 'Mor gece', ['#110e1b', '#1a1528', '#a78bfa']], ['okyanus', 'Okyanus', ['#06171e', '#0c242e', '#22d3ee']], ['siyah', 'Simsiyah', ['#000000', '#0c0c0e', '#4c9dff']],
  // ekleme: kullanicinin paletleri (renk orneklerinde verilen kodlar gorunur; 4. oge durum/gezinme cubugu renkleri)
  ['lacivert', 'Lacivert buz', ['#00246B', '#CADCFC'], ['#001640', '#00246B']], ['orman', 'Orman', ['#2C5F2D', '#97BC62'], ['#112412', '#1b3a1c']],
  ['kraliyet', 'Kraliyet', ['#1E2761', '#408EC6', '#7A2048'], ['#121840', '#1E2761']], ['adacayi', 'Adaçayı', ['#31473A', '#EDF4F2'], ['#1d2b23', '#26392e']],
  ['toprak', 'Toprak', ['#2A3132', '#763626', '#90AFC5'], ['#1a1f20', '#2A3132']]];
function applyTheme() {
  const t = read('theme', 'gece'), th = THEMES.find((x) => x[0] === t) || THEMES[0]; if (t === 'gece') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const bars = th[3] || th[2]; if (window.Native?.setBars) try { Native.setBars(bars[0], bars[1]); } catch (e) { /* eski surum */ }
}
applyTheme();

/* ---------------- diger ekranlar ---------------- */
function viewSettings() {
  const d = loadRoulette(), n = d.sessions.reduce((a, s) => a + s.spins.length, 0);
  $('#main').innerHTML = `${honest()}
  <div class="card"><h2>Uygulama</h2><p class="muted">Advanced Analytics · telefon sürümü ${VERSION}<br>Veriler yalnızca bu telefonda saklanır. Uygulama yalnızca izinli adreslere bağlanır: maç verisi (GitHub, ESPN, football-data.co.uk) ve isterseniz yapay zekâ servisleri. Oyuna müdahale etmez ve bahis yapmaz; rulette yalnızca ekrandaki sayıları okur.</p></div>
  ${U.card(VERSION)}
  ${GOL.card()}
  <div class="card"><h2>Ekran okuma hakkında</h2><ol class="steps"><li>Yalnızca Avrupa ruleti (0-36) desteklenir.</li><li>Brave ve Chrome’da ek ayar gerekmez.</li><li><b>Tor Browser</b> ekran kaydını varsayılan olarak engeller; görüntü siyah gelir. Okuma için Tor Browser’da Ayarlar → Gelişmiş → “Ekran görüntülerine izin ver” (Allow screenshots) açılmalıdır. Bu ayar açıkken telefondaki başka uygulamalar da Tor ekranını kaydedebilir ve sayfa “son uygulamalar” önizlemesinde görünür; işiniz bitince kapatın.</li><li>Uygulama bu engeli kendisi aşmaz ve aşmaya çalışmaz.</li><li>Yüzen pencere okunan tablonun üstünü kapatmamalıdır.</li><li>Telefonu döndürürseniz bölgeyi yeniden seçmeniz gerekir.</li><li>Okunamayan sayı kaydedilmez; yanlış kayıt olursa “Geri al” ile silin.</li></ol></div>
  ${AI.settingsCard()}
  <div class="card"><h2>Renk teması</h2><div class="themes" id="themes">${THEMES.map(([k, n, c]) => `<button data-th="${k}" class="${(read('theme', 'gece')) === k ? 'on' : ''}"><span class="sw">${c.map((x) => `<i style="background:${x}"></i>`).join('')}</span>${n}</button>`).join('')}</div>
    <p class="muted" style="margin:8px 0 0">Hemen uygulanır. Rulet sayılarının renkleri (kırmızı, siyah, yeşil) değişmez. Simsiyah tema AMOLED ekranlarda pil tasarrufu sağlar.</p></div>
  <div class="card"><h2>Sabah bildirimi</h2><label style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="ntf" ${read('notify_daily', false) ? 'checked' : ''}> Her sabah 07:30'da günlük banko kombinelerini (futbol ve basketbol) bildir</label>
    <p class="muted" style="margin:6px 0 0">Bildirim izni istenir. Pil tasarrufu nedeniyle birkaç dakika gecikebilir. ${window.Native?.setDailyNotify ? '' : 'Bu özellik yalnızca telefon uygulamasında çalışır.'}</p></div>
  <div class="card"><h2>Yedekleme</h2><p class="muted" style="margin:0 0 8px">Rulet oturumları, kayıtlı kuponlar, ayarlar ve seçimler tek dosyaya yazılır (İndirilenler klasörü). Yeni telefonda “Geri yükle” ile o dosyayı seçin. İndirilebilen maç verileri dosyaya konmaz, kendiliğinden yeniden iner. Yapay zekâ anahtarı eklediyseniz o da dosyadadır; dosyayı kimseyle paylaşmayın.</p>
    <div class="row"><button id="bk-save" class="grow primary">Yedekle</button><button id="bk-load" class="grow">Geri yükle</button></div></div>
  <div class="card"><h2>Veri</h2><p class="muted">${d.sessions.length} oturum, ${n} sayı kayıtlı.</p><button id="wipe" class="danger" style="width:100%">Bütün rulet verisini sil</button></div>`;
  AI.bindSettings(toast);
  U.bind($('#upd-card'), updRefresh, toast);
  GOL.bind(toast, viewSettings);
  $('#themes').onclick = (e) => { const b = e.target.closest('[data-th]'); if (!b) return; write('theme', b.dataset.th); applyTheme(); viewSettings(); };
  $('#ntf').onchange = (e) => { write('notify_daily', e.target.checked); if (window.Native?.setDailyNotify) Native.setDailyNotify(e.target.checked); toast(e.target.checked ? 'Sabah bildirimi açıldı (07:30).' : 'Sabah bildirimi kapatıldı.'); };
  $('#bk-save').onclick = () => {
    const keys = window.Native?.dbKeys ? JSON.parse(Native.dbKeys()) : Object.keys(localStorage).filter((k) => k.startsWith('aad.')).map((k) => k.slice(4));
    const SKIP = /^(fg_gun|fg_daily|fg_move|fg_benzer|fg_move_live|bb_daily|bb_index|fd_|fdn_|om_|ai_\d)/, data = {};
    for (const k of keys) { if (SKIP.test(k) || (/^bb_/.test(k) && !/^bb_(sel|region|ncaa)$/.test(k))) continue; const v = read(k, undefined); if (v !== undefined && JSON.stringify(v).length < 3e6) data[k] = v; }
    const text = JSON.stringify({ app: 'advanced-analytics', v: 1, made: new Date().toISOString(), data }), name = `aad-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    if (window.Native?.saveBackup) { const r = Native.saveBackup(name, text); toast(r ? `Yedek kaydedildi: ${r} (${Object.keys(data).length} kayıt)` : 'Yedek yazılamadı.', 6000); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); toast('Yedek indirildi.'); }
  };
  $('#bk-load').onclick = () => { if (window.Native?.pickBackup) Native.pickBackup(); else toast('Geri yükleme telefon uygulamasında çalışır.'); };
  $('#wipe').onclick = (e) => confirmTap(e.target, 'Hepsi silinecek. Tekrar dokunun', () => { saveRoulette({ sessions: [], active: null, seq: 0 }); toast('Rulet verisi silindi.'); viewSettings(); });
}

/* ---------------- baslangic ---------------- */
$('#nav').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); };
$('#ver').textContent = 'v' + VERSION;
// Yuzen pencere arka planda sayi ekleyebilir: uygulama one gelince ve acikken duzenli olarak diskten yeniden okunur.
/** Geri yukleme: secilen yedek dosyasi (Native dosya secicisinden gelir). */
function onBackup(text) {
  if (!text) { toast('Dosya seçilmedi.'); return; }
  let j; try { j = JSON.parse(text); } catch { toast('Dosya okunamadı (yedek dosyası değil).', 6000); return; }
  if (j?.app !== 'advanced-analytics' || !j.data) { toast('Bu bir Advanced Analytics yedeği değil.', 6000); return; }
  for (const [k, v] of Object.entries(j.data)) write(k, v);
  applyTheme();
  if (j.data.notify_daily && window.Native?.setDailyNotify) Native.setDailyNotify(true);
  toast(`${Object.keys(j.data).length} kayıt geri yüklendi (${String(j.made).slice(0, 10)}).`, 6000); setView(st.view);
}
/** Guncelleme bandi ve Ayarlar karti: ilerleme gelince yalnizca bu parcalar yeniden cizilir (ekrandaki girisler silinmez). */
function updRefresh() {
  $('#updb').innerHTML = U.banner(); U.bind($('#updb'), updRefresh, toast);
  const c = $('#upd-card'); if (c) { c.outerHTML = U.card(VERSION); U.bind($('#upd-card'), updRefresh, toast); }
}
const updCheck = () => { if (U.installed()) U.check().then(updRefresh, () => {}); };
/** Gol takibi: kupon maclarini servise ver; gunluk veri eskiyse (30 dk) arka planda yenile. */
function golSync(force) {
  GOL.sync(force);
  const G = loadDaily(); if (GOL.hasNative() && (!G || Date.now() - (G.fetched || 0) > 30 * 6e4) && !golSync.busy) { golSync.busy = true; downloadDaily(httpGet).then(() => GOL.sync(), () => {}).finally(() => { golSync.busy = false; }); }
}
GOL.setOpen(() => setView('kombine'));
window.AAD = { onHttp, onBackup, onUpdate: (s, p) => { U.onUpdate(s, p); updRefresh(); }, onGoal: GOL.onGoal, openView: (v) => { if (v === 'teyit') { write('kb_sec', 'teyit'); setView('kombine'); } else if (TITLES[v]) setView(v); },
  onResume: () => { if (st.view === 'roulette') viewRoulette(); updCheck(); golSync(false); SN.settleAll(); snBar(); } };
updRefresh(); updCheck(); golSync(true);
setInterval(() => {
  if (st.view !== 'roulette' || document.hidden || st.armed) return;
  const cap = Native?.captureState ? Native.captureState() : 'none', s = activeSession(loadRoulette());
  if (cap !== st.cap || (s && s.spins.length !== st.lastPred)) viewRoulette();
}, 1500);
setView('roulette');
