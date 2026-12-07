# Bora IPTV Player

LG webOS TV'ler, Android ve Windows için hızlı, sade ve kumandayla rahat kullanılan bir IPTV oynatıcı.
Xtream Codes ve M3U liste hesaplarıyla çalışır.

| Platform | Durum | İndirme |
|---|---|---|
| LG webOS TV | ✅ | Homebrew Channel (aşağıdaki kurulum adımları) |
| Windows 10/11 | ✅ | [Releases](https://github.com/cemalerden-design/bora-iptv/releases) sayfasından kurulum veya taşınabilir sürüm |
| Android (telefon, tablet, Android TV) | ✅ | [Releases](https://github.com/cemalerden-design/bora-iptv/releases) sayfasından .apk |
| Samsung TV | Planlanıyor | — |

> **Not:** Bu uygulama yalnızca bir oynatıcıdır; içinde hiçbir kanal, film veya dizi yoktur.
> İzlenen içerik tamamen kullanıcının kendi eklediği hesaptan gelir. Yalnızca yasal olarak
> erişim hakkınız olan yayınları kullanın.

---

## Özellikler

### Canlı TV
- 3 sütunlu düzen: kategoriler (kanal sayılarıyla) · kanal listesi · önizleme penceresi
- Önizlemede ilk **OK** yayını açar, ikinci **OK** tam ekrana geçer
- Günlük yayın akışı (EPG), şu an yayındaki programın ilerleme çubuğu
- Favoriler, son izlenenler, numarayla kanala atlama, kanal arama
- İki oynatma motoru: TV'nin kendi oynatıcısı (M3U8) ve **mpegts.js** (TS)

### Film ve diziler
- Afişli ızgara görünümü, puan rozetleri
- Sıralama: varsayılan · son eklenen · A→Z · puan
- **İzlemeye devam et:** kaldığınız yerden sürdürme
- Dizilerde kapak, özet, sezon ve bölüm listesi

### Altyazı
- **Dahili altyazılar:** dosyanın içindeki altyazı parçaları
- **Altyazı siteleri:** OpenSubtitles ve SubDL'de aynı anda arama, tek tuşla indirme
- **Otomatik altyazı:** gömülü Türkçe altyazı varsa onu açar, yoksa sitelerden kendisi indirir; tercihinizi hatırlar
- **Akıllı eşleştirme:** dosya parmak iziyle (OpenSubtitles hash) tam bu dosyaya ait altyazıyı bulur; kalanları fps, çözünürlük ve güvenilirliğe göre sıralar, süresi uymayanı atlar, 23,976/25 fps farkını otomatik düzeltir
- Senkron (±0,5 sn), boyut, renk, gölge/arka plan, konum ve yazı tipi ayarları
- Birden fazla ses dili varsa ses dili değiştirme

### Yayın kararlılığı
- Donma koruması: görüntü durursa yayını otomatik yeniden açar
- Yedek sunucu desteği: ana sunucu yanıt vermezse yedeğe geçer
- İnternet kesilip gelince yayını kendiliğinden başlatır
- "En yüksek kalite" modu

### Bağlantı bilgisi paneli
Yayın sırasında **mavi tuşla** açılır: çözünürlük, kare hızı, bit hızı, codec,
arabellek grafiği, atlanan kare, yeniden bağlanma sayısı ve sebebi.
**Kırmızı tuş** ile hız testi yapılır.

### Hesaplar
- **Birden fazla hesap:** Xtream Codes veya M3U liste adresi
- Favoriler, geçmiş ve kaldığınız yerler her hesap için ayrı tutulur
- `get.php?username=…&password=…` biçimindeki M3U adresleri otomatik olarak Xtream hesabına çevrilir

---

## Kurulum

Uygulama LG Content Store'da değildir; **Developer Mode** ve **Homebrew Channel** ile kurulur.

1. **LG geliştirici hesabı açın:** [webostv.developer.lge.com](https://webostv.developer.lge.com) adresinden ücretsiz kayıt olun.
2. **Developer Mode'u açın:** TV'de LG Content Store'dan *Developer Mode* uygulamasını kurun, hesabınızla giriş yapın ve **Dev Mode Status**'u açın.
3. **Homebrew Channel'ı kurun:** [webosbrew/webos-homebrew-channel](https://github.com/webosbrew/webos-homebrew-channel) sayfasındaki talimatları izleyin.
4. **Bu depoyu ekleyin:** Homebrew Channel → ⚙️ Ayarlar → **Add repository** bölümüne şu adresi girin:

   ```
   https://raw.githubusercontent.com/cemalerden-design/bora-iptv/main/apps.json
   ```

5. Listede çıkan **Bora IPTV Player**'ı seçip **Install** deyin.

> **İpucu:** Developer Mode oturumu belirli aralıklarla sona erer. Süre dolarsa yüklü
> uygulamalar silinir. Homebrew Channel'daki otomatik süre yenileme (autodev) seçeneğini açık tutun.

### Güncelleme
Yeni sürüm yayınlandığında Homebrew Channel'da uygulamayı seçip **Update** demeniz yeterlidir.
Hesaplarınız, favorileriniz ve izleme geçmişiniz korunur.

---

## Android

[Releases](https://github.com/cemalerden-design/bora-iptv/releases) sayfasından **Bora-IPTV-Player-Android-x.y.z.apk** dosyasını indirip açın.
İlk kurulumda Android *"bilinmeyen kaynaklardan yükleme"* izni ister: açılan ekrandan izin verin.

- **Telefon ve tablet:** dokunarak kullanılır. Listelerde parmakla kaydırın; canlı yayında yukarı/aşağı kaydırarak kanal değiştirin, ekrana dokununca tuşlar çıkar.
- **Android TV / TV kutusu:** kumandayla kullanılır; renkli tuşlar, kanal +/- ve oynat/duraklat tuşları desteklenir.
- **Filmler ve diziler** Android'in yerel oynatıcısı **ExoPlayer** ile açılır: donanım kod çözücü, dosyadaki gömülü altyazı ve ses parçaları oynatıcının menüsünden seçilir; uygulamanın sitelerden bulduğu altyazı da eklenir. İstenirse **Ayarlar → Film ve dizi oynatıcı** ile uygulama içi oynatıcıya geçilebilir.

## Windows

[Releases](https://github.com/cemalerden-design/bora-iptv/releases) sayfasından şunlardan birini indirin:

- **Bora-IPTV-Player-Kurulum-x.y.z.exe:** normal kurulum, masaüstüne kısayol ekler
- **Bora-IPTV-Player-Tasinabilir-x.y.z.exe:** kurulum gerektirmez, çift tıklayıp çalıştırın

İmzasız bir uygulama olduğu için Windows ilk açılışta *"Windows kişisel bilgisayarınızı korudu"* uyarısı gösterebilir:
**Ek bilgi → Yine de çalıştır** deyin.

### Klavye

| Tuş | İşlev |
|---|---|
| Ok tuşları, Enter | Gezinme, seçme |
| Esc / Backspace | Geri |
| F1 · F2 · F3 · F4 | Kırmızı · Yeşil · Sarı · Mavi tuş |
| Boşluk | Duraklat / oynat |
| Page Up / Page Down | Sayfa / kanal değiştir |
| F11 | Tam ekran |
| Fare tekerleği | Listelerde yukarı / aşağı |

Windows sürümünde LG'ye özgü "dahili altyazılar" yoktur; altyazılar sitelerden (OpenSubtitles, SubDL) gelir.

## Kumanda tuşları

| Tuş | Canlı yayında | Film / dizide |
|---|---|---|
| ▲ ▼ / CH+ CH− | Kanal değiştir | — |
| ◀ ▶ | ◀ Kanal listesine dön | 10 sn geri / 30 sn ileri |
| OK | Yayın bilgisi | Duraklat / oynat |
| 0–9 | Numarayla kanala git | — |
| 🔴 Kırmızı | Hız testi | Hız testi |
| 🟢 Yeşil | Ses dili | Ses dili |
| 🟡 Sarı | Favorilere ekle/çıkar | Altyazı menüsü |
| 🔵 Mavi | Bağlantı bilgisi | Bağlantı bilgisi |

Menülerde **yeşil** arama, **sarı** favori, **kırmızı** sıralama veya kaldırma, **mavi** ana menüdür.

---

## Önerilen ayarlar

| Ayar | Öneri |
|---|---|
| Canlı yayın formatı | M3U8 (TV'nin donanım oynatıcısı) veya TS (mpegts.js) |
| Görüntü kalitesi | En yüksek |
| Donma koruması | Açık |
| Otomatik altyazı | Açık |

Çevrimiçi altyazı için şu sitelerden en az birinden ücretsiz API anahtarı alıp **Ayarlar**'a girin:

- [opensubtitles.com](https://www.opensubtitles.com) → profil → **API Consumers**
- [subdl.com](https://subdl.com) → panel → **API**

---

## Proje yapısı

```
app/                 Ortak uygulama (HTML/CSS/JS) — tüm platformlar bunu kullanır
platforms/windows/   Windows (Electron) kabuğu
platforms/android/   Android (WebView + ExoPlayer) kabuğu
tools/               Derleme betikleri, sahte test sunucusu, emülatör testi
apps.json            Homebrew Channel deposu
manifest.json        Homebrew Channel paket bilgisi
Bora-IPTV-Player_*.ipk   Güncel LG paketi
```

## Teknik bilgi

- Platformlar: LG webOS TV (webOS 22 / LG OLED C2 üzerinde test edildi), Android 6.0+ (telefon, tablet, Android TV), Windows 10/11 (Electron)
- Teknoloji: HTML, CSS, JavaScript (paketli web uygulaması)
- Kullanılan açık kaynak kütüphaneler: [mpegts.js](https://github.com/xqq/mpegts.js) (Apache 2.0), [hls.js](https://github.com/video-dev/hls.js) (Apache 2.0), [fflate](https://github.com/101arrowz/fflate) (MIT), [Electron](https://www.electronjs.org) (MIT), [Media3 ExoPlayer](https://github.com/androidx/media) (Apache 2.0)
