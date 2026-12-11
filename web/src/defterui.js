// Kombine -> Oyun defterim: gercekten oynadigin kuponlar (tutar, oran), kar / zarar ve kendi koydugun haftalik limit.
// Sanal kasa uygulamanin performansini gosterir; defter senin gercek durumunu. Veriler yalnizca telefonda (yedeklemeye dahil).
import { read, write } from './veristore.js';
import { $, esc, num } from './ui.js';
import { icon } from './icons.js';
import { loadDaily, loadDailyB } from './gunlukui.js';

const ist = (ms) => new Date(ms + 3 * 36e5);
const dayOf = (ms) => ist(ms).toISOString().slice(0, 10);
const weekStart = (ms = Date.now()) => { const d = ist(ms), wd = (d.getUTCDay() + 6) % 7; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wd) - 3 * 36e5; };
const monthStart = (ms = Date.now()) => { const d = ist(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 3 * 36e5; };
const tl = (x) => `${num(x, Math.abs(x) < 100 && x % 1 ? 1 : 0)} TL`;
const st = { warn: null };
export const loadDefter = () => read('defter', { limit: null, list: [] });
// Kesirli stake (profesyonel kasa yonetimi): oran yukseldikce kasanin daha kucuk bir kismi. Kelly formulu gercek olasiligi
// bilmeyi ister; avantaj kanitlanmadigi icin burada sabit ve temkinli oranlar kullanilir.
const STK = [[2, 0.02, 'oran ≤ 2 (banko, teyitli 2\'li)'], [4, 0.01, 'oran 2–4 (3–4\'lü)'], [10, 0.005, 'oran 4–10 (4\'lü yüksek)'], [Infinity, 0.0025, 'oran 10+ (sürpriz)']];
const stakeFor = (kasa, odds) => (kasa ? kasa * STK.find(([o]) => odds <= o)[1] : null);
const todayStaked = (list) => { const d = dayOf(Date.now()); return list.filter((e) => e.d === d).reduce((a, e) => a + e.stake, 0); };
const save = (D) => write('defter', D);

/** Uygulamanin kendi kuponlarina bagli kayitlar sonuc gelince kendiliginden isaretlenir. */
function autoSettle(D) {
  let ch = false; const src = { f: loadDaily(), b: loadDailyB() };
  for (const e of D.list) { if (e.res || !e.ref) continue; const T = src[e.ref.src]?.days?.[e.ref.day], c = e.ref.tier === 't2' ? T?.t2?.[e.ref.i] : T?.[e.ref.tier]; if (c?.res) { e.res = c.res; ch = true; } }
  if (ch) save(D); return D;
}
const ret = (e) => (e.res === 'W' ? e.stake * e.odds : e.res === 'V' ? e.stake : 0);
function totals(list, from = 0) {
  const L = list.filter((e) => e.at >= from), done = L.filter((e) => e.res);
  const staked = L.reduce((a, e) => a + e.stake, 0), back = done.reduce((a, e) => a + ret(e), 0), settledStake = done.reduce((a, e) => a + e.stake, 0);
  return { n: L.length, staked, back, net: back - settledStake, open: L.filter((e) => !e.res).reduce((a, e) => a + e.stake, 0), won: done.filter((e) => e.res === 'W').length, done: done.length, roi: settledStake ? (back - settledStake) / settledStake : null };
}
export function defterBadge() { const D = loadDefter(); if (!D.list.length) return 'kâr / zarar · limit'; const w = totals(D.list, weekStart()); return w.n ? `bu hafta net ${w.net >= 0 ? '+' : ''}${tl(w.net)}` : 'bu hafta kayıt yok'; }
const dayBar = (D) => { if (!D.dlimit) return ''; const u = todayStaked(D.list), r = u / D.dlimit; return `<div class="muted" style="margin-top:4px">Günlük limit ${tl(D.dlimit)} · bugün ${tl(u)} · ${r >= 1 ? '<b class="miss">bugünlük limit doldu</b>' : `kalan <b>${tl(D.dlimit - u)}</b>`}</div>`; };
const limitBar = (D, w) => { if (!D.limit) return ''; const r = w.staked / D.limit, col = r >= 1 ? 'var(--bad)' : r >= 0.8 ? 'var(--warn-mid)' : 'var(--accent)';
  return `<div class="dlim"><div class="sbar"><i style="width:${Math.min(100, r * 100)}%;background:${col}"></i></div><div class="muted" style="margin-top:4px">Haftalık limit ${tl(D.limit)} · kullanılan ${tl(w.staked)} · ${r >= 1 ? '<b class="miss">limit doldu</b>' : `kalan <b>${tl(D.limit - w.staked)}</b>`}</div></div>`; };
/** Bugun ozetindeki kucuk kart. */
export function defterMini() {
  const D = autoSettle(loadDefter()), w = totals(D.list, weekStart());
  if (!D.list.length && !D.limit) return `<div class="card"><h2>${icon('notebook')} Oyun defterim</h2><p class="muted" style="margin:0">Gerçekten oynadığın kuponları “Oyun defterim”e kaydet; kâr/zararını ve kendi koyduğun haftalık limiti burada görürsün.</p></div>`;
  return `<div class="card"><h2>${icon('notebook')} Bu hafta</h2><div class="pa-k"><span>Yatırılan</span><b>${tl(w.staked)}</b></div><div class="pa-k"><span>Net (sonuçlanan)</span><b class="${w.net > 0 ? 'hit' : w.net < 0 ? 'miss' : ''}">${w.net >= 0 ? '+' : ''}${tl(w.net)}</b></div>${w.open ? `<div class="pa-k"><span>Sonuç bekleyen</span><span>${tl(w.open)}</span></div>` : ''}${limitBar(D, w)}</div>`;
}
export function viewDefter() {
  const D = autoSettle(loadDefter()), now = Date.now(), w = totals(D.list, weekStart()), m = totals(D.list, monthStart()), all = totals(D.list);
  const today = dayOf(now), F = loadDaily()?.days?.[today]?.combo, B = loadDailyB()?.days?.[today]?.combo, T2L = loadDaily()?.days?.[today]?.t2 || [], T2 = T2L.filter((c) => !c.res).slice(-1)[0];
  const recent = D.list.slice().sort((a, b) => b.at - a.at).slice(0, 40);
  const lost2 = D.list.filter((e) => e.res).sort((a, b) => b.at - a.at).slice(0, 3), streakL = lost2.length === 3 && lost2.every((e) => e.res === 'L');
  const row = (k, t) => `<tr><td>${k}</td><td>${tl(t.staked)}</td><td class="${t.net > 0 ? 'hit' : t.net < 0 ? 'miss' : ''}">${t.net >= 0 ? '+' : ''}${tl(t.net)}</td><td>${t.roi == null ? '–' : `${t.roi >= 0 ? '+' : ''}%${Math.round(t.roi * 100)}`}</td><td>${t.won}/${t.done}</td></tr>`;
  return `<h3 style="margin:4px 4px 8px">${icon('notebook')} Oyun defterim</h3>
    <div class="card"><h2>Özet</h2><table class="ktab"><tr><th></th><th>Yatırılan</th><th>Net</th><th>Getiri</th><th>Tutan</th></tr>${row('Bu hafta', w)}${row('Bu ay', m)}${row('Toplam', all)}</table>
      ${limitBar(D, w)}${dayBar(D)}${streakL ? '<p class="miss" style="margin:8px 0 0">Son 3 kupon yattı. Kaybı geri almak için tutarı artırmak en sık yapılan hatadır; bir mola vermek iyi bir fikir olabilir.</p>' : ''}</div>
    <div class="card"><h2>Kupon ekle</h2>
      ${F || B || T2 ? `<div class="row" style="gap:8px;margin-bottom:8px;flex-wrap:wrap">${F ? `<button class="grow" id="dq-f">+ Futbol banko (${num(F.odds, 2)})</button>` : ''}${B ? `<button class="grow" id="dq-b">+ Basketbol banko (${num(B.odds, 2)})</button>` : ''}${T2 ? `<button class="grow" id="dq-t">+ Teyitli 2'li (${num(T2.odds, 2)})</button>` : ''}</div>` : ''}
      ${D.kasa ? `<p class="muted" style="margin:0 0 8px;font-size:12.5px">Kasana göre önerilen tutar: ${STK.map(([, f, ad]) => `${ad}: <b>${tl(D.kasa * f)}</b>`).join(' · ')}</p>` : ''}
      <input type="text" id="d-desc" placeholder="Açıklama (ör. Günlük banko)" style="width:100%;margin-bottom:8px" value="${esc(st.draft?.desc || '')}">
      <div class="row" style="gap:8px"><input type="text" inputmode="decimal" id="d-stake" placeholder="Tutar (TL)" class="grow" value="${st.draft?.stake ?? ''}"><input type="text" inputmode="decimal" id="d-odds" placeholder="Toplam oran" class="grow" value="${st.draft?.odds ?? ''}"></div>
      ${st.warn ? `<p class="miss" style="margin:8px 0 0">${st.warn}</p>` : ''}
      <button class="primary" id="d-add" style="width:100%;margin-top:8px">${st.warn ? 'Yine de ekle' : 'Ekle'}</button></div>
    <div class="card"><h2>Kayıtlar <span class="tag">${D.list.length}</span></h2>
      ${recent.length ? recent.map((e) => `<div class="drow"><div class="grow"><b>${esc(e.desc || 'Kupon')}</b><div class="muted">${e.d.slice(8)}.${e.d.slice(5, 7)} · ${tl(e.stake)} × ${num(e.odds, 2)}${e.res === 'W' ? ` → <b class="hit">${tl(e.stake * e.odds)}</b>` : ''}${e.ref ? ' · otomatik' : ''}</div></div>
        <div class="dbtn">${[['W', '✓'], ['L', '✗'], ['', '…']].map(([r, t]) => `<button data-res="${r}" data-id="${e.id}" class="${(e.res || '') === r ? (r === 'W' ? 'on-w' : r === 'L' ? 'on-l' : 'on') : ''}">${t}</button>`).join('')}<button data-del="${e.id}" aria-label="Sil">${icon('trash')}</button></div></div>`).join('') : '<p class="muted" style="margin:0">Henüz kayıt yok.</p>'}</div>
    <div class="card"><h2>Kasa ve limitler</h2><p class="muted" style="margin:0 0 8px">Bir günde ve haftada en fazla ne kadar oynayacağını kendin belirle; limit dolunca uygulama uyarır. Kasa: bahis için ayırdığın, kaybetsen de hayatını etkilemeyecek toplam para. Profesyoneller tek kupona kasanın küçük bir yüzdesini yatırır (kesirli stake); oran yükseldikçe yüzde küçülür.</p>
      <label class="muted" style="font-size:12.5px">Haftalık limit (TL)</label><input type="text" inputmode="decimal" id="d-lim" style="width:100%;margin-bottom:8px" placeholder="ör. 200" value="${D.limit ?? ''}">
      <label class="muted" style="font-size:12.5px">Günlük limit (TL)</label><input type="text" inputmode="decimal" id="d-dlim" style="width:100%;margin-bottom:8px" placeholder="ör. 50" value="${D.dlimit ?? ''}">
      <label class="muted" style="font-size:12.5px">Kasa (TL)</label><input type="text" inputmode="decimal" id="d-kasa" style="width:100%;margin-bottom:8px" placeholder="ör. 1000" value="${D.kasa ?? ''}">
      <button id="d-lims" style="width:100%">Kaydet</button></div>
    <p class="muted" style="margin:0 4px 12px">Kayıtlar yalnızca bu telefonda tutulur ve Ayarlar'daki yedeklemeye dahildir. Uygulamanın kuponlarından eklenenler sonuç gelince kendiliğinden işaretlenir.</p>`;
}
const numIn = (v) => { const x = Number(String(v || '').replace(',', '.').replace(/[^\d.]/g, '')); return x > 0 ? x : null; };
export function bindDefter(re, toast) {
  const D = loadDefter(), today = dayOf(Date.now());
  const quick = (src, c) => { st.draft = { desc: src === 'f' ? 'Günlük futbol banko' : 'Basketbol banko', stake: st.draft?.stake ?? '', odds: num(c.odds, 2), ref: { src, day: today, tier: 'combo' } }; st.warn = null; re(); };
  if ($('#dq-f')) $('#dq-f').onclick = () => quick('f', loadDaily().days[today].combo);
  if ($('#dq-b')) $('#dq-b').onclick = () => quick('b', loadDailyB().days[today].combo);
  if ($('#dq-t')) $('#dq-t').onclick = () => { const L = loadDaily().days[today].t2, i = L.map((c) => !c.res).lastIndexOf(true), c = L[i]; st.draft = { desc: "Teyitli 2'li", stake: st.draft?.stake ?? (D.kasa ? Math.round(stakeFor(D.kasa, c.odds)) : ''), odds: num(c.odds, 2), ref: { src: 'f', day: today, tier: 't2', i } }; st.warn = null; re(); };
  $('#d-add').onclick = () => {
    const desc = $('#d-desc').value.trim(), stake = numIn($('#d-stake').value), odds = numIn($('#d-odds').value);
    st.draft = { ...st.draft, desc, stake: $('#d-stake').value, odds: $('#d-odds').value };
    if (!stake || !odds || odds < 1) { toast('Tutar ve oranı yaz (oran 1\'den büyük olmalı).'); return; }
    const w = totals(D.list, weekStart());
    if (!st.warn && D.dlimit && todayStaked(D.list) + stake > D.dlimit) { st.warn = `Bu kupon günlük limitini aşıyor: bugün ${tl(todayStaked(D.list))} oynadın, günlük limitin ${tl(D.dlimit)}. Yarın tekrar bakmak en iyisi.`; re(); return; }
    if (!st.warn && D.kasa && stake > 2 * stakeFor(D.kasa, odds)) { st.warn = `Bu tutar kasana göre yüksek: ${num(odds, 2)} oranlı kupon için önerilen en fazla ${tl(stakeFor(D.kasa, odds))}. Tek kupona kasanın büyük kısmını yatırmak kısa bir kötü seride kasayı eritir.`; re(); return; }
    if (!st.warn && D.limit && w.staked + stake > D.limit) { st.warn = `Bu kupon haftalık limitini aşıyor: bu hafta ${tl(w.staked)} oynadın, limitin ${tl(D.limit)}. Emin değilsen bu hafta burada durmak en iyisi.`; re(); return; }
    const avg = D.list.length ? D.list.reduce((a, e) => a + e.stake, 0) / D.list.length : null, last = D.list.filter((e) => e.res).sort((a, b) => b.at - a.at)[0];
    if (!st.warn && avg && last?.res === 'L' && stake > avg * 1.5) { st.warn = `Son kupon yattı ve bu tutar ortalamanın (${tl(avg)}) çok üstünde. Kaybı geri almak için tutarı artırmak riskli; yine de eklemek istiyor musun?`; re(); return; }
    D.list.push({ id: Date.now().toString(36), at: Date.now(), d: today, desc, stake, odds, res: null, ...(st.draft?.ref ? { ref: st.draft.ref } : {}) });
    save(D); st.draft = null; st.warn = null; toast('Deftere eklendi.'); re();
  };
  document.querySelectorAll('.dbtn [data-res]').forEach((b) => { b.onclick = () => { const e = D.list.find((x) => x.id === b.dataset.id); if (e) { e.res = b.dataset.res || null; if (!e.res) delete e.ref; save(D); re(); } }; });
  document.querySelectorAll('.dbtn [data-del]').forEach((b) => { b.onclick = () => { save({ ...D, list: D.list.filter((x) => x.id !== b.dataset.del) }); re(); }; });
  $('#d-lims').onclick = () => { const v = numIn($('#d-lim').value), dv = numIn($('#d-dlim').value), k = numIn($('#d-kasa').value); save({ ...D, limit: v, dlimit: dv, kasa: k }); toast('Kasa ve limitler kaydedildi.'); re(); };
}
