// SANAL OYUN: gercek para yok. Kullanici kendi sanal kasasini girer, analizlerdeki "Oyna" dugmeleriyle kupon kurar,
// kombine ya da sistem (2'li, 3'lu ... secimli), misli secer ve sanal oynar. Kuponlar mac sonuclari gelince kendiliginden
// sonuclanir ve kazanc sanal kasaya eklenir. iddaa kurallari: bir kolon 1 TL, kupon bedeli = kolon sayisi x misli,
// ayni mactan kuponda tek secim, iptal edilen mac oran 1 sayilir. Hicbir ayar ya da mevcut ekran degismez.
import { read, write } from './store.js';
import { esc, num } from './ui.js';
import { footState } from './livekupon.js';

const KEY = 'sanal', MAXLEG = 16, MINKUPON = 50;
const empty = () => ({ kasa0: null, kasa: 0, slip: [], kuponlar: [], seq: 0 });
export const loadS = () => ({ ...empty(), ...read(KEY, {}) });
const saveS = (S) => write(KEY, S);
export const tl = (x) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(x)} TL`;
const o2 = (x) => num(x, 2);
const C = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); };
function* combos(arr, k, start = 0, pre = []) { if (pre.length === k) { yield pre; return; } for (let i = start; i <= arr.length - (k - pre.length); i++) yield* combos(arr, k, i + 1, [...pre, arr[i]]); }

/** Secimin kupondaki anahtari (ayni mac + ayni pazar). */
const lk = (l) => `${l.id}|${l.mk}`;
export const inSlip = (l) => loadS().slip.some((x) => lk(x) === lk(l));
/** Analiz satirlarina eklenen "Oyna" dugmesi (baslamamis ve orani olan secimler icin). */
export function oynaBtn(l) {
  if (!l || !(l.odd > 1) || !l.id || Date.parse(l.t) <= Date.now()) return '';
  const d = { id: String(l.id), io: l.io, t: l.t, lg: l.lg, ln: l.ln, h: l.h, a: l.a, mk: l.mk, label: l.label, odd: l.close > 1 ? l.close : l.odd, mbs: l.mbs ?? null };
  const on = inSlip(d);
  return `<button class="oyna${on ? ' on' : ''}" data-oyna="${esc(JSON.stringify(d))}">${on ? '✓ Kuponda' : '+ Oyna'}</button>`;
}
/** Tum kuponu sanal kupona ekleyen dugme. */
export function oynaAllBtn(legs) {
  const L = (legs || []).filter((l) => l.odd > 1 && Date.parse(l.t) > Date.now()); if (!L.length) return '';
  const d = L.map((l) => ({ id: String(l.id), io: l.io, t: l.t, lg: l.lg, ln: l.ln, h: l.h, a: l.a, mk: l.mk, label: l.label, odd: l.close > 1 ? l.close : l.odd, mbs: l.mbs ?? null }));
  return `<button class="oyna-all" data-oynaall="${esc(JSON.stringify(d))}">+ Bu kuponu sanal oyna</button>`;
}
/** Secimi ekler ya da (zaten varsa) cikarir. Ayni mactan ikinci secim eskisinin yerine gecer. Donus: mesaj. */
export function toggle(d) {
  const S = loadS(), i = S.slip.findIndex((x) => lk(x) === lk(d));
  if (i >= 0) { S.slip.splice(i, 1); saveS(S); return 'Kupondan çıkarıldı.'; }
  const j = S.slip.findIndex((x) => x.id === d.id); let msg = 'Sanal kupona eklendi.';
  if (j >= 0) { S.slip.splice(j, 1, d); msg = 'Aynı maçtan kuponda tek seçim olabilir; eskisi değiştirildi.'; }
  else if (S.slip.length >= MAXLEG) return `Kuponda en fazla ${MAXLEG} maç olabilir.`;
  else S.slip.push(d);
  saveS(S); return msg;
}
export function addAll(L) { let n = 0; for (const d of L) { const S = loadS(); if (!S.slip.some((x) => lk(x) === lk(d))) { toggle(d); n++; } } return n ? `${n} seçim sanal kupona eklendi.` : 'Bu seçimler zaten kuponda.'; }

/** Kolon sayisi ve en yuksek kazanc. sizes: bos dizi = kombine (hepsi). */
export function calc(legs, sizes, misli) {
  const n = legs.length, S = sizes?.length ? sizes : [n], kolon = S.reduce((a, k) => a + C(n, k), 0);
  let max = 0; for (const k of S) for (const c of combos(legs, k)) max += c.reduce((a, l) => a * l.odd, 1);
  return { kolon, tutar: kolon * misli, max: max * misli, oran: legs.reduce((a, l) => a * l.odd, 1) };
}

/** Bir secimin sonucu: once gunluk analiz verisindeki ayni secimin sonucu, yoksa skordan hesap. W / L / V / null (bekliyor). */
function legRes(l) {
  const G = read('fg_daily', null);
  if (G?.days) for (const T of Object.values(G.days)) for (const v of Object.values(T)) { const legs = v?.legs || v?.items || (Array.isArray(v) ? v.flatMap((c) => c?.legs || []) : []); const x = legs.find((y) => String(y.id) === String(l.id) && y.mk === l.mk && y.res); if (x) return x.res; }
  const g = read('fg_gun', null), m = g?.matches?.find((y) => String(y.id) === String(l.id));
  if (m?.st === 'post' && m.r) { const s = footState(l.mk, m.r, m.r1 || null, true, true); if (s === 'won') return 'W'; if (s === 'lost') return 'L'; }
  if (Date.now() - Date.parse(l.t) > 7 * 864e5) return 'V';   // 7 gunde sonuc yoksa iptal (oran 1)
  return null;
}
/** Bekleyen kuponlari sonuclandirir; kazanc kasaya bir kez eklenir. */
export function settleAll() {
  const S = loadS(); let ch = false;
  for (const k of S.kuponlar) {
    if (k.res) continue; let changed = false;
    for (const l of k.legs) if (!l.res) { const r = legRes(l); if (r) { l.res = r; changed = true; } }
    if (changed) ch = true;
    if (k.legs.every((l) => l.res)) {
      const n = k.legs.length, sizes = k.sizes?.length ? k.sizes : [n]; let won = 0;
      for (const s of sizes) for (const c of combos(k.legs, s)) if (c.every((l) => l.res !== 'L')) won += c.reduce((a, l) => a * (l.res === 'V' ? 1 : l.odd), 1);
      k.odeme = Math.round(won * k.misli * 100) / 100; k.res = k.odeme > 0 ? 'W' : 'L'; S.kasa = Math.round((S.kasa + k.odeme) * 100) / 100; k.bitti = new Date().toISOString(); ch = true;
    }
  }
  if (ch) saveS(S); return S;
}

const st = { sizes: null, misli: null, sifir: false };
const legMark = (r) => (r === 'W' ? '<b class="hit">✓</b>' : r === 'L' ? '<b class="miss">✗</b>' : r === 'V' ? '<span class="muted">iptal</span>' : '<span class="muted">⏳</span>');
const hm = (t) => new Date(t).toLocaleString('tr-TR', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });

/** Kombine > Sanal oyun bolumu. */
export function viewSanal() {
  const S = settleAll(), n = S.slip.length;
  if (S.kasa0 == null) return `<h3 style="margin:4px 4px 8px">Sanal oyun</h3>
    <div class="card"><h2>Sanal kasanı oluştur</h2><p class="muted" style="margin:0 0 10px">Gerçek para yok. Bir başlangıç kasası gir; analizlerdeki <b>“+ Oyna”</b> düğmeleriyle maçları sanal kupona ekle, kombine ya da sistem seç, misli belirle ve sanal oyna. Kuponlar maç sonuçları gelince kendiliğinden sonuçlanır.</p>
      <div class="row" style="gap:8px"><input id="sn-kasa0" type="text" inputmode="decimal" class="grow" placeholder="ör. 15000"><button id="sn-basla" class="primary">Başlat</button></div></div>`;
  const tum = S.kuponlar, bitti = tum.filter((k) => k.res), yat = tum.reduce((a, k) => a + k.tutar, 0), don = bitti.reduce((a, k) => a + (k.odeme || 0), 0), bekl = tum.filter((k) => !k.res).reduce((a, k) => a + k.tutar, 0);
  const net = S.kasa + bekl - S.kasa0;
  // kupon ayarlari
  const sizesOk = (st.sizes || []).filter((k) => k >= 1 && k < n); const sizes = sizesOk.length ? sizesOk : [];
  const misli = Math.max(1, Math.floor(st.misli ?? 10)), R = n ? calc(S.slip, sizes, misli) : null, maxMbs = Math.max(0, ...S.slip.map((l) => l.mbs || 0)), minK = sizes.length ? Math.min(...sizes) : n;
  const warn = R ? [R.tutar > S.kasa ? `Sanal kasanda ${tl(S.kasa)} var.` : '', R.tutar < MINKUPON ? `iddaa'da en düşük kupon bedeli ${MINKUPON} TL.` : '', maxMbs > minK ? `Bu kuponda MBS ${maxMbs} olan maç var: en az ${maxMbs} maçlık kolonla oynanabilir.` : ''].filter(Boolean) : [];
  return `<h3 style="margin:4px 4px 8px">Sanal oyun</h3>
  <div class="card"><h2>Sanal kasa</h2>
    <div class="pa-k"><span>Kasa</span><b style="font-size:20px">${tl(S.kasa)}</b></div>
    <div class="pa-k"><span>Başlangıç</span><span>${tl(S.kasa0)}</span></div>
    <div class="pa-k"><span>Net (bekleyenler dahil)</span><b class="${net >= 0 ? 'hit' : 'miss'}">${net >= 0 ? '+' : ''}${tl(net)}</b></div>
    <div class="pa-k"><span>Oynanan / dönen</span><span>${tl(yat)} / ${tl(don)}</span></div>
    <div class="pa-k"><span>Kupon</span><span>${tum.length} · kazanan ${bitti.filter((k) => k.res === 'W').length} · bekleyen ${tum.length - bitti.length}</span></div>
    <div class="row" style="gap:8px;margin-top:10px"><input id="sn-ekle" type="text" inputmode="decimal" class="grow" placeholder="Kasaya ekle (TL)"><button id="sn-ekleb">Ekle</button><button id="sn-sifir" class="${st.sifir ? 'danger' : ''}">${st.sifir ? 'Emin misin? Sıfırla' : 'Sıfırla'}</button></div></div>
  <div class="card" id="sn-kupon"><h2>Sanal kupon <span class="tag">${n} maç</span></h2>
    ${n ? S.slip.map((l, i) => `<div class="kleg"><div><b>${esc(l.h)} – ${esc(l.a)}</b><div class="muted">${hm(l.t)} · ${esc(l.ln || l.lg || '')}${l.mbs ? ` · MBS ${l.mbs}` : ''}</div></div><div class="kpick"><b>${esc(l.label)}</b><div class="muted">oran ${o2(l.odd)}</div><button class="oyna on" data-sndel="${i}">✕ Çıkar</button></div></div>`).join('')
      : '<p class="muted" style="margin:0">Kupon boş. Kombine bölümündeki listelerde ve kuponlarda her seçimin yanındaki <b>“+ Oyna”</b> düğmesiyle maç ekle.</p>'}
    ${n ? `<p style="margin:10px 0 6px"><b>Oyun türü</b> <span class="muted" style="font-size:12.5px">(birden fazla sistem seçebilirsin)</span></p>
    <div class="chips" id="sn-sys"><button data-sys="k" class="${sizes.length ? '' : 'primary'}">Kombine (${n}'li)</button>${n >= 3 ? Array.from({ length: n - 2 }, (_, i) => i + 2).map((k) => `<button data-sys="${k}" class="${sizes.includes(k) ? 'primary' : ''}">Sistem ${k}</button>`).join('') : ''}</div>
    <div class="row" style="gap:8px;align-items:center;margin-top:8px"><span>Misli</span><input id="sn-misli" type="text" inputmode="numeric" value="${misli}" style="width:90px"><span class="muted" style="font-size:12.5px">1 kolon = 1 TL</span></div>
    <div class="pa-k" style="margin-top:8px"><span>${sizes.length ? `Sistem ${sizes.join('-')}` : 'Kombine'} · kolon</span><span>${R.kolon}</span></div>
    ${sizes.length ? '' : `<div class="pa-k"><span>Toplam oran</span><span>${o2(R.oran)}</span></div>`}
    <div class="pa-k"><span>Kupon bedeli</span><b>${tl(R.tutar)}</b></div>
    <div class="pa-k"><span>Hepsi tutarsa</span><b class="hit">${tl(R.max)}</b></div>
    ${warn.length ? `<p class="miss" style="margin:6px 0 0;font-size:13px">${warn.map(esc).join('<br>')}</p>` : ''}
    <div class="row" style="gap:8px;margin-top:10px"><button id="sn-oyna" class="primary grow" ${R.tutar > S.kasa ? 'disabled' : ''}>Sanal oyna · ${tl(R.tutar)}</button><button id="sn-temizle">Temizle</button></div>` : ''}</div>
  <div class="card"><h2>Oynanan sanal kuponlar</h2>${tum.length ? tum.slice().reverse().map((k) => `<div class="sn-k">
      <div class="row" style="justify-content:space-between;gap:8px"><b>#${k.no} · ${k.sizes?.length ? `Sistem ${k.sizes.join('-')}` : `${k.legs.length}'li kombine`}</b><span class="${k.res === 'W' ? 'hit' : k.res === 'L' ? 'miss' : 'muted'}">${k.res === 'W' ? `kazandı ${tl(k.odeme)}` : k.res === 'L' ? 'kaybetti' : 'sürüyor'}</span></div>
      <div class="muted" style="font-size:12.5px">${new Date(k.at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })} · ${k.kolon} kolon × ${k.misli} misli = ${tl(k.tutar)} · en çok ${tl(k.max)}</div>
      ${k.legs.map((l) => `<div class="sn-l">${legMark(l.res)} ${esc(l.h)} – ${esc(l.a)} · <b>${esc(l.label)}</b> <span class="muted">${o2(l.odd)}</span></div>`).join('')}</div>`).join('') : '<p class="muted" style="margin:0">Henüz sanal kupon oynamadın.</p>'}</div>
  <p class="muted" style="margin:0 6px 12px;font-size:12.5px">Sanal oyun eğlence içindir; gerçek para yatırılmaz ve hiçbir yere bağlanmaz. Oranlar seçimi eklediğin andaki orandır.</p>`;
}
/** Sanal oyun bolumunun dugmeleri. */
export function bindSanal(re, toast) {
  const $ = (s) => document.querySelector(s), numIn = (v) => Number(String(v || '').replace(/\./g, '').replace(',', '.'));
  if ($('#sn-basla')) $('#sn-basla').onclick = () => { const v = numIn($('#sn-kasa0').value); if (!(v > 0)) { toast('Geçerli bir tutar gir.'); return; } const S = loadS(); S.kasa0 = v; S.kasa = v; saveS(S); toast(`Sanal kasa ${tl(v)} ile açıldı.`); re(); };
  if ($('#sn-ekleb')) $('#sn-ekleb').onclick = () => { const v = numIn($('#sn-ekle').value); if (!(v > 0)) { toast('Geçerli bir tutar gir.'); return; } const S = loadS(); S.kasa += v; S.kasa0 += v; saveS(S); toast(`Kasaya ${tl(v)} eklendi.`); re(); };
  if ($('#sn-sifir')) $('#sn-sifir').onclick = () => { if (!st.sifir) { st.sifir = true; re(); setTimeout(() => { st.sifir = false; }, 4000); return; } st.sifir = false; saveS(empty()); toast('Sanal kasa sıfırlandı.'); re(); };
  if ($('#sn-sys')) $('#sn-sys').onclick = (e) => { const b = e.target.closest('[data-sys]'); if (!b) return; const v = b.dataset.sys;
    if (v === 'k') st.sizes = []; else { const k = Number(v), cur = new Set(st.sizes || []); cur.has(k) ? cur.delete(k) : cur.add(k); st.sizes = [...cur].sort((a, c) => a - c); } re(); };
  if ($('#sn-misli')) $('#sn-misli').onchange = (e) => { const v = Math.floor(numIn(e.target.value)); st.misli = v >= 1 ? Math.min(v, 100000) : 1; re(); };
  document.querySelectorAll('[data-sndel]').forEach((b) => { b.onclick = () => { const S = loadS(); S.slip.splice(Number(b.dataset.sndel), 1); saveS(S); re(); }; });
  if ($('#sn-temizle')) $('#sn-temizle').onclick = () => { const S = loadS(); S.slip = []; saveS(S); re(); };
  if ($('#sn-oyna')) $('#sn-oyna').onclick = () => {
    const S = loadS(), n = S.slip.length; if (!n) return; const sizes = (st.sizes || []).filter((k) => k < n), misli = Math.max(1, Math.floor(st.misli ?? 10)), R = calc(S.slip, sizes, misli);
    if (S.slip.some((l) => Date.parse(l.t) <= Date.now())) { toast('Kuponda başlamış maç var; çıkarıp tekrar dene.'); return; }
    if (R.tutar > S.kasa) { toast('Sanal kasada yeterli para yok.'); return; }
    S.seq = (S.seq || 0) + 1; S.kasa = Math.round((S.kasa - R.tutar) * 100) / 100;
    S.kuponlar.push({ no: S.seq, at: new Date().toISOString(), legs: S.slip.map((l) => ({ ...l, res: null })), sizes, misli, kolon: R.kolon, tutar: R.tutar, max: Math.round(R.max * 100) / 100, res: null });
    S.slip = []; saveS(S); toast(`Sanal kupon #${S.seq} oynandı: ${tl(R.tutar)}.`); re();
  };
}
/** Alt serit: kuponda secim varken her ekranda gorunur. */
export function slipBar() {
  const S = loadS(), n = S.slip.length; if (!n) return '';
  return `<button class="sn-bar" id="sn-bar"><span>🎟 Sanal kupon · <b>${n}</b> maç · oran ${o2(S.slip.reduce((a, l) => a * l.odd, 1))}</span><span>Kupona git ›</span></button>`;
}
