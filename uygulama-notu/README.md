# Uygulama Notu

Seçtiğin bir uygulama her açıldığında, ona yazdığın notu ekranın üstünde gösteren küçük bir Android uygulaması.
Örnek: oyunu açınca “Bugün 1 saatini doldurdun mu? Önce işini bitir.” yazısı çıkar. Uygulama arkada açılır;
not okunduktan sonra sağ üstteki **✕** ile kapanır. İstersen **“Vazgeç, ana ekrana dön”** ile uygulamadan hemen çıkarsın.

Advanced Analytics’ten ayrı bir uygulamadır (ayrı simge, ayrı ayarlar); aynı depoda durur.

## Kurulum

1. Deponun **Releases** bölümünde en yeni “Uygulama Notu 1.x” sürümünü aç, `UygulamaNotu.apk` dosyasını telefona indir ve aç.
   Android “bilinmeyen kaynak” izni isterse bu kurulum için izin ver.
2. **Uygulama Notu**’nu aç ve 1. bölümdeki iki izni ver:
   - **Kullanım erişimi** → listede “Uygulama Notu” → izin ver (hangi uygulamanın açıldığını görmek için).
     “Uygulamanın erişimi reddedildi” derse (Android 13+, mağaza dışından kurulan uygulamalar): **Kapat** → Uygulama Notu’ndaki
     **Uygulama bilgisini aç** → sağ üstteki **⋮** → **Kısıtlı ayarlara izin ver** → tekrar dene.
   - **Diğer uygulamaların üzerinde göster** → aç (notun uygulamanın üstünde çıkması için).
   - Önerilir: **Pil kısıtlamasını kaldır**. Bazı telefonlar (ColorOS, MIUI, One UI) arka plandaki uygulamaları kapatır; o zaman not çıkmaz.
     Gerekirse telefonun ayarlarında Uygulama Notu için “Otomatik başlatma / Arka planda çalışmaya izin ver”i de aç.
3. **+ Uygulama ve not ekle** → uygulamayı seç (arama kutusu var) → notunu yaz → **Dene** ile nasıl görüneceğine bak → **Kaydet**.

Neden Erişilebilirlik izni yok? 1.0 sürümü onu kullanıyordu; Google Play Protect’in “gelişmiş sahtekârlık koruması”
tarayıcıdan indirilen ve Erişilebilirlik isteyen uygulamaların kurulmasını engelliyor. 1.1 bu izni hiç istemez.

## Nasıl çalışır

- Not, seçilen uygulama **her öne geldiğinde** çıkar: ana ekrandan, son uygulamalardan ya da başka bir uygulamadan dönünce.
  Aynı uygulamanın içinde sayfa değiştirmek, klavyenin açılması ya da bildirim perdesini indirmek yeni açılış sayılmaz.
- “Notlar açık” anahtarı kapatılırsa hiçbir not çıkmaz; notlar silinmez. Bir notu değiştirmek için listede üstüne dokun.
- Not penceresi açıkken alttaki uygulamaya dokunulmaz; önce not okunur, sonra ✕.

## Gizlilik

- Kullanım erişimi yalnızca **hangi uygulamanın öne geldiğini** öğrenmek için kullanılır. Ekrandaki yazılar okunmaz, tuşlara bakılmaz.
- Ekran açıkken yaklaşık 0,6 saniyede bir bakılır; ekran kapalıyken izleme durur. Çalıştığını gösteren sessiz bir bildirim vardır.
- Uygulamanın internet izni yoktur. Notlar yalnızca bu telefonda (uygulamanın kendi ayar dosyasında) durur.

## Geliştirme

- Düz Java, yalnızca Android’in kendi kütüphaneleri (AndroidX yok). `minSdk 26`, `targetSdk 34`.
- `WatchService`: ön plan servisi (`specialUse`), `UsageStatsManager` olaylarından ön plandaki uygulamayı izler ve notu
  `TYPE_APPLICATION_OVERLAY` penceresiyle gösterir. `BootReceiver`: telefon açılınca / güncellemeden sonra yeniden başlatır.
  Erişilebilirlik, SMS ve bildirim dinleme izinleri kullanılmaz (Play Protect bunları içeren elle kurulan uygulamaları engelliyor).
- `NoteView`: not kartı (servis ve “Dene” aynı görünümü kullanır). `Store`: notlar (SharedPreferences, JSON).
- APK, `uygulama-notu/` klasörü değişip `main` ya da `uygulama-notu` dalına gönderildiğinde “Uygulama Notu APK” iş akışıyla
  derlenir ve **ön sürüm** olarak yayınlanır. “En son sürüm” yapılmaz; Advanced Analytics’in kendi güncelleme bağlantısı etkilenmez.
- İmza anahtarı (`app/not.keystore`) sabittir: yeni sürüm eskisinin üstüne kurulur, notlar silinmez. Yalnızca kişisel kurulum içindir.
