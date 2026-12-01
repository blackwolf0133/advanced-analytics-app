# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Advanced Analytics
**Generated:** 2026-12-01 16:52:29
**Category:** Financial Dashboard
**Token files:** `tokens.json` (W3C Design Tokens Community Group JSON).
**CSS variables:** `tokens.css` (`:root` custom properties).
Token files are master-level only; `--page` overrides do not emit tokens.
**Design Dials:** Variance 4/10 (Balanced / Modern) | Motion 3/10 (Subtle) | Density 8/10 (Dense / Dashboard)

---

## Proje uyarlaması (ÖNCELİKLİ: aşağıdaki genel çıktıyla çelişirse bu bölüm geçerlidir)

Ürün: Android WebView içinde çalışan, koyu temalı, yoğun veri gösteren mobil analiz uygulaması (rulet, futbol, basketbol, kombine). Stil yöntemi: tek dosya `web/static/app.css` (CSS değişkenleri) + JS şablon dizgilerindeki sınıflar. Framework yok, eklenmeyecek.

Genel çıktıdan **uygulanmayacaklar:** "Enterprise Gateway" sayfa kalıbı (pazarlama sitesi içindir), GSAP/scroll reveal, Google Fonts bağlantısı (uygulama ağsız da açılmalı), kart hover kaldırma (kartlar tıklanabilir değil), beyaz modal, açık renk input kenarı, `#22C55E` vurgu (mevcut marka mavisi korunur).

### Renk token'ları (mevcut değerler korunur, adlar anlamsal olur)
| Token | Gece mavisi (varsayılan) | Kullanım |
|---|---|---|
| `--bg` | `#0e1319` | sayfa zemini |
| `--panel` | `#161d26` | kart yüzeyi (1. katman) |
| `--tile` | `#111821` | kart içi gömme kutu (2. katman) |
| `--btn` | `#1d2733` | ikincil düğme / kontrol zemini |
| `--line` | `#263242` | ayraç ve kart kenarı (dekoratif) |
| `--line-strong` | `#45597a` | kontrol kenarı (düğme, input); panel üzerinde 2,4:1 |
| `--text` | `#e8edf3` | ana metin |
| `--muted` | `#8c9aab` | ikincil metin (panel üzerinde 5,9:1) |
| `--accent` / `--on` | `#4c9dff` / `#06121f` | birincil eylem, seçili durum, bağlantı |
| `--ok` / `--ok-bg` / `--ok-line` | `#58e08f` / `#153b29` / `#2f9e6b` | tuttu, kâr, canlı iyi |
| `--bad` / `--bad-bg` / `--bad-line` | `#ff6b6b` / `#45201d` / `#c9403c` | yattı, zarar, silme |
| `--warn` / `--warn-bg` / `--warn-line` | `#ffe08a` / `#3a2f0e` / `#6b5418` | uyarı, nadir bahis |
| `--gold` | `#f2c94c` | yalnızca rulet yıldızı ve yüzde vurgusu |
| `--red` `--black` `--green` | değişmez | rulet sayı renkleri (temalardan bağımsız) |

Kurallar: bileşen kodunda ham hex yok; her renk bir token'dan gelir. Altı tema (`gece, zumrut, altin, mor, okyanus, siyah`) yalnızca token değerlerini değiştirir. "Tuttu" her yerde `--ok`, "yattı" her yerde `--bad` (şu an `.hit` bir yerde altın, bir yerde yeşil).

### Tipografi
- Yazı tipi: sistem fontu (Android'de Roboto). Sayılar `font-variant-numeric: tabular-nums`; skor ve oran rozetleri `--mono`.
- Ölçek (6 basamak): `--fs-xs 11.5px` etiket/rozet · `--fs-sm 13px` ikincil açıklama · `--fs-md 15px` gövde ve liste · `--fs-lg 17px` kart başlığı · `--fs-xl 20px` ekran ve bölüm başlığı · `--fs-2xl 28px` ekran içi öne çıkan sayı.
- Ağırlık: 400 gövde, 600 başlık ve etiket, 700 yalnızca sayı vurgusu.
- Satır yüksekliği: gövde 1.5, başlık 1.25.

### Boşluk (4px tabanı)
`--s1 4` · `--s2 8` · `--s3 12` · `--s4 16` · `--s5 20` · `--s6 24`. Kart içi boşluk `--s4`, kartlar arası `--s3`, bölüm arası `--s6`. Dış boşluk her zaman iç boşluktan büyük.

### Köşe, kenar, gölge
- Köşe dili tek: `--r-sm 8px` (rozet, küçük kontrol) · `--r-md 12px` (düğme, input, gömme kutu) · `--r-lg 16px` (kart) · `--r-pill 999px` (çip).
- Derinlik gölgeyle değil katmanla: `bg → panel → tile`. Gölge yalnızca toast ve yüzen öğelerde.
- Tek kenara renkli şerit yok; durum ikon + metin + tam kenarla gösterilir.

### Bileşen kuralları
- **Düğme:** birincil (dolu `--accent`), ikincil (`--btn` + `--line-strong` kenar), tehlike (`--bad` metin + `--bad-line` kenar). Yükseklik en az 44px; basınca `scale(.98)` + parlaklık; `:focus-visible` 2px `--accent` halka; devre dışı `opacity .45`.
- **Segment (`.seg`):** görünüm değiştirici (Futbol modu, lig sekmeleri, gün seçimi…). Uygulama genelinde tek görünüm: `--tile` zeminli hap şeklinde ray, tek satır, sığmazsa yana kayar, seçili olan dolu `--accent`.
- **Çip (`.chips`):** filtre (eşik, sıralama, bölge, liste seçimi). `--r-pill`, 36px, satıra sarar; `.chips.eq` eşit genişlik; seçili dolu `--accent`.
- **Kart:** `--panel`, 1px `--line`, `--r-lg`, `--s4` iç boşluk; başlık `--fs-lg` 600; başlık sağındaki `.tag` rozeti `--fs-xs`.
- **Bilgi/uyarı kutusu:** `.warn` ve `.rare` aynı bileşenin iki tonu (`--warn-*`), tam kenarlı, `--fs-sm`. Uzun açıklamalar `--fs-sm` ve `--muted` ile geri planda durur.
- **İkonlar:** emoji yerine tek setten (Lucide çizgi stili) satır içi SVG, `currentColor`, 18-20px. ✓ ✗ ★ durum işaretleri metin olarak kalır.
- **Durumlar:** yükleniyor (iskelet çubuk), boş (açıklama + yapılacak ilk adım), hata (ne oldu + ne yapılmalı) her ekranda aynı bileşenle.

### Hareket
150-200ms `ease-out`; yalnızca opaklık/transform. `prefers-reduced-motion` altında animasyonlar kapanır. Canlı nokta yanıp sönmesi tek istisna (anlam taşır).

### Yerleşim
Mobil taban. 600px üstünde içerik `max-width: 560px` ortalanır (tablet/masaüstü önizleme). Alt menü 5 öğe, ikon + etiket.

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#0F172A` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#1E293B` | `--color-secondary` |
| On Secondary | `#FFFFFF` | `--color-on-secondary` |
| Accent/CTA | `#22C55E` | `--color-accent` |
| On Accent/CTA | `#0F172A` | `--color-on-accent` |
| Background | `#020617` | `--color-background` |
| Foreground | `#F8FAFC` | `--color-foreground` |
| Card | `#0E1223` | `--color-card` |
| Card Foreground | `#F8FAFC` | `--color-card-foreground` |
| Muted | `#1A1E2F` | `--color-muted` |
| Muted Foreground | `#94A3B8` | `--color-muted-foreground` |
| Border | `#334155` | `--color-border` |
| Destructive | `#EF4444` | `--color-destructive` |
| On Destructive | `#000000` | `--color-on-destructive` |
| Ring | `#FFFFFF` | `--color-ring` |

**Color Notes:** Dark bg + green positive indicators

### Typography

- **Heading Font:** Inter
- **Body Font:** Inter
- **Mood:** dark, cinematic, technical, precision, clean, premium, developer, professional, high-end utility
- **Google Fonts:** [Inter + Inter](https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
```

### Spacing Variables

*Density: 8/10 — Dense / Dashboard*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `2px` / `0.125rem` | Tight gaps |
| `--space-sm` | `4px` / `0.25rem` | Icon gaps, inline spacing |
| `--space-md` | `8px` / `0.5rem` | Standard padding |
| `--space-lg` | `12px` / `0.75rem` | Section padding |
| `--space-xl` | `16px` / `1rem` | Large gaps |
| `--space-2xl` | `24px` / `1.5rem` | Section margins |
| `--space-3xl` | `32px` / `2rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #22C55E;
  color: #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #F8FAFC;
  border: 2px solid #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #020617;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #0F172A;
  outline: none;
  box-shadow: 0 0 0 3px #0F172A20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Dark Mode (OLED)

**Keywords:** Dark theme, low light, high contrast, deep black, midnight blue, eye-friendly, OLED, night mode, power efficient

**Best For:** Night-mode apps, coding platforms, entertainment, eye-strain prevention, OLED devices, low-light

**Key Effects:** Minimal glow (text-shadow: 0 0 10px), dark-to-light transitions, low white emission, high readability, visible focus

### Page Pattern

**Pattern Name:** Enterprise Gateway

- **Conversion Strategy:** Path selection (I am a...). Mega menu navigation. Trust signals prominent. Provide pause/stop for video and rotating logos; stop on focus and reduced motion. Logo carousel controls must be keyboard operable; pause moving media offscreen/hidden and render a static final state under reduced motion.
- **CTA Placement:** Contact Sales (Primary) + Login (Secondary)
- **Section Order:** Hero (Video/Mission) > Solutions by Industry > Solutions by Role > Client Logos > Contact Sales

---

## Motion

**Scroll Reveal** (Subtle) — Trigger: scroll (viewport enter) | Duration: 300-400ms | Easing: `power1.out`

```js
gsap.from(el, { opacity: 0, y: 12, duration: 0.35, ease: 'power1.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' } });
```

**Framework notes:** Requires the ScrollTrigger plugin registered once via gsap.registerPlugin(ScrollTrigger); Use matchMedia('(prefers-reduced-motion: reduce)') to skip non-essential motion and render the final state immediately

- ✅ Keep the y offset small (8-16px) so it reads as a fade, not a slide
- ❌ Don't reveal below-the-fold content needed for SEO/crawlers as invisible-by-default without a no-JS fallback
- ⚡ toggleActions 'play none none reverse' avoids re-triggering on every scroll direction change

---

## Anti-Patterns (Do NOT Use)

- ❌ Light mode default
- ❌ Slow rendering

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
