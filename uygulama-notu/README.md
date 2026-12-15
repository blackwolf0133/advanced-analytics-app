# Uygulama Notu

Seçtiğin bir uygulama her açıldığında, ona yazdığın notu ekranın üstünde gösteren küçük bir Android uygulaması.
Örnek: oyunu açınca “Bugün 1 saatini doldurdun mu? Önce işini bitir.” yazısı çıkar. Uygulama arkada açılır;
not okunduktan sonra sağ üstteki **✕** ile kapanır. İstersen **“Vazgeç, ana ekrana dön”** ile uygulamadan hemen çıkarsın.

Advanced Analytics’ten ayrı bir uygulamadır (ayrı simge, ayrı ayarlar); aynı depoda durur.

## Kurulum

1. Deponun **Releases** bölümünde en yeni “Uygulama Notu 1.x” sürümünü aç, `UygulamaNotu.apk` dosyasını telefona indir ve aç.
   Android “bilinmeyen kaynak” izni isterse bu kurulum için izin ver.
2. **Uygulama Notu**’nu aç → **Erişilebilirlik ayarlarını aç** → “Yüklü uygulamalar” (ya da “İndirilen uygulamalar”) →
   **Uygulama Notu** → aç.
   - Anahtar gri görünüyor ya da “Kısıtlanmış ayar” diyorsa (Android 13 ve üstünde mağaza dışından kurulan uygulamalarda olur):
     Uygulama Notu’ndaki **Uygulama bilgisini aç** düğmesine bas → sağ üstteki **⋮** → **Kısıtlanmış ayarlara izin ver** → sonra 2. adımı tekrarla.
3. **+ Uygulama ve not ekle** → uygulamayı seç (arama kutusu var) → notunu yaz → **Dene** ile nasıl görüneceğine bak → **Kaydet**.

## Nasıl çalışır

- Not, seçilen uygulama **her öne geldiğinde** çıkar: ana ekrandan, son uygulamalardan ya da başka bir uygulamadan dönünce.
  Aynı uygulamanın içinde sayfa değiştirmek, klavyenin açılması ya da bildirim perdesini indirmek yeni açılış sayılmaz.
- “Notlar açık” anahtarı kapatılırsa hiçbir not çıkmaz; notlar silinmez. Bir notu değiştirmek için listede üstüne dokun.
- Not penceresi açıkken alttaki uygulamaya dokunulmaz; önce not okunur, sonra ✕.

## Gizlilik

- Erişilebilirlik izni yalnızca **hangi uygulamanın öne geldiğini** öğrenmek için kullanılır. Ekrandaki yazılar okunmaz
  (`canRetrieveWindowContent=false`), tuşlara bakılmaz.
- Uygulamanın internet izni yoktur. Notlar yalnızca bu telefonda (uygulamanın kendi ayar dosyasında) durur.

## Geliştirme

- Düz Java, yalnızca Android’in kendi kütüphaneleri (AndroidX yok). `minSdk 26`, `targetSdk 34`.
- `NoteService`: erişilebilirlik servisi, `TYPE_WINDOW_STATE_CHANGED` olaylarından ön plandaki uygulamayı izler ve notu
  `TYPE_ACCESSIBILITY_OVERLAY` penceresiyle gösterir (ayrıca “diğer uygulamaların üzerinde göster” izni gerekmez).
- `NoteView`: not kartı (servis ve “Dene” aynı görünümü kullanır). `Store`: notlar (SharedPreferences, JSON).
- APK, `uygulama-notu/` klasörü değişip `main` ya da `uygulama-notu` dalına gönderildiğinde “Uygulama Notu APK” iş akışıyla
  derlenir ve **ön sürüm** olarak yayınlanır. “En son sürüm” yapılmaz; Advanced Analytics’in kendi güncelleme bağlantısı etkilenmez.
- İmza anahtarı (`app/not.keystore`) sabittir: yeni sürüm eskisinin üstüne kurulur, notlar silinmez. Yalnızca kişisel kurulum içindir.
