// Uygulama ici guncelleme: GitHub'daki son surum numarasi (app/build.gradle) okunur. Yeni surum varsa telefon APK'yi
// GitHub surumlerinden indirir, dogrular (ayni paket, daha yeni surum) ve Android'in kurulum onay ekranini acar.
// Hicbir sey sessizce kurulmaz: Android her guncellemede "Guncelle" onayi ister.
import { read, write } from './veristore.js';
import { esc } from './ui.js';
import { httpGet } from './net.js';
import { icon } from './icons.js';

const SRC = 'https://raw.githubusercontent.com/blackwolf0133/advanced-analytics-app/main/app/build.gradle';
const st = { state: null, pct: 0 };

/** Kurulu surum kodu (telefon uygulamasinda); tarayicida 0. */
export const installed = () => { try { return window.Native?.appVersion ? Number(Native.appVersion()) || 0 : 0; } catch { return 0; } };
export const canUpdate = () => !!window.Native?.installUpdate;

/** Son surumu denetler (3 saatte bir ya da zorla). Donus: { code, name, at } ya da null. */
export async function check(force = false) {
  const c = read('upd', null); if (!force && c && Date.now() - c.at < 3 * 36e5) return c;
  const t = await httpGet(`${SRC}?t=${Date.now()}`);
  const code = Number(/versionCode\s+(\d+)/.exec(t)?.[1]), name = /versionName\s+'([^']+)'/.exec(t)?.[1];
  if (!code) throw new Error('sürüm bilgisi okunamadı');
  const r = { code, name, at: Date.now() }; write('upd', r); return r;
}
export const hasNew = () => { const c = read('upd', null), i = installed(); return !!(c && i && c.code > i); };

/** Native'den gelen ilerleme: iniyor (yuzde), kuruluyor, guncel, hata:neden. */
export function onUpdate(state, pct) { st.state = state; st.pct = pct; }

const MSG = { iniyor: (p) => `İndiriliyor… ${p >= 0 ? `%${p}` : ''}`, kuruluyor: () => 'Kurulum ekranı açılıyor; “Güncelle”ye dokun.', guncel: () => 'İnen dosya yüklü sürümden yeni değil; GitHub yeni sürümü birkaç dakika içinde hazırlar, sonra tekrar dene.' };
const stateText = () => (!st.state ? '' : st.state.startsWith('hata:') ? `<b class="miss">Güncelleme olmadı: ${esc(st.state.slice(5))}.</b> İnternet bağlantını kontrol edip tekrar dene.` : (MSG[st.state] || (() => esc(st.state)))(st.pct));

/** Ust bant: yeni surum varsa her ekranda gorunur. */
export function banner() {
  if (!hasNew() || !canUpdate()) return '';
  return `<div class="upd-bar" id="upd-bar">${icon('download')}<span class="grow">Yeni sürüm <b>${esc(read('upd', {}).name || '')}</b> hazır</span><button class="primary" data-upd="go">${st.state === 'iniyor' ? `%${Math.max(0, st.pct)}` : 'Güncelle'}</button></div>`;
}

/** Ayarlar karti. */
export function card(version) {
  const c = read('upd', null), n = hasNew();
  return `<div class="card" id="upd-card"><h2>${icon('download')} Uygulama güncellemesi</h2>
    <p style="margin:0">Yüklü sürüm <b>${esc(version)}</b>${c ? ` · GitHub'daki son sürüm <b>${esc(c.name || '?')}</b>` : ''}</p>
    ${n ? '<p class="hit" style="margin:6px 0 0"><b>Yeni sürüm var.</b></p>' : c ? `<p class="muted" style="margin:6px 0 0">Güncelsin (son denetim ${new Date(c.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}).</p>` : ''}
    ${st.state ? `<p style="margin:6px 0 0">${stateText()}</p>${st.state === 'iniyor' ? `<div class="sbar" style="margin-top:6px;height:8px"><i style="width:${Math.max(0, st.pct)}%;background:var(--accent)"></i></div>` : ''}` : ''}
    <div class="row" style="gap:8px;margin-top:10px"><button data-upd="check" class="grow">Denetle</button>${n && canUpdate() ? '<button data-upd="go" class="grow primary">Şimdi güncelle</button>' : ''}</div>
    <p class="muted" style="margin:8px 0 0;font-size:12.5px">Uygulama 3 saatte bir kendisi denetler. İlk güncellemede Android “bu kaynaktan uygulama yükle” izni ister: açılan ekranda Advanced Analytics için izni aç, geri dön ve tekrar dokun. Her kurulumda Android onay sorar; verilerin silinmez.</p></div>`;
}

/** Dugmeleri baglar (bant ve kart). re: ekrani yeniden ciz. */
export function bind(root, re, toast) {
  root.querySelectorAll('[data-upd]').forEach((b) => { b.onclick = async () => {
    if (b.dataset.upd === 'check') { b.disabled = true; b.textContent = 'Denetleniyor…'; try { await check(true); toast(hasNew() ? `Yeni sürüm ${read('upd', {}).name} hazır.` : 'Uygulama güncel.'); } catch (e) { toast(`Denetlenemedi: ${e.message}`); } re(); return; }
    if (st.state === 'iniyor') return;
    const r = window.Native.installUpdate();
    if (r === 'izin') { toast('Açılan ekranda “Bu kaynaktan izin ver”i aç, geri dön ve tekrar “Güncelle”ye dokun.', 8000); return; }
    st.state = 'iniyor'; st.pct = 0; re();
  }; });
}
