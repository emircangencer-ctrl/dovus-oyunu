# Karakter Stüdyosu — tasarım

Tarih: 2026-12-01 · Durum: Emir'in kararıyla 1c'den hemen sonra başlıyor ("2 evet", 2026-11-30); teknik kararlar Claude'un.
Üst doküman: `2026-11-24-dovus-oyunu-design.md` (Bölüm 8.2 karakter üretim yolları, Aşama 4). İlgili:
`2026-11-28-kombo-sistemi-design.md`, `2026-11-30-gpu-onceligi-ve-gorsel-taban-design.md`.

## 1. Amaç ve neden

Emir, 2026-11-29: "her karakter için bu kadar uzun uğraşmamız gerekecek mi? … eklenecek karakterler için ayrı bir
uygulama yapmamız iyi bir fikir olabilir mi? uygulamada oluşturduğumuz karakteri oyun motoru içerisine import edecek
şekilde yapabilir miyiz?" Ana tasarımın vizyonu: Emir'in **kod yazmadan** karakter ekleyebildiği bir Stüdyo.

Bugün bir karakter, Claude'un makinesinde Python hattıyla ve elle ayarla günler sürüyor. Hedef: Emir videoları yükler,
Stüdyo hazırlar, Emir bakıp düzeltir, dener ve yayınlar; bir karakter günler değil saatler.

## 2. Hedefler, hedef olmayanlar, ters hedefler

Hedefler:
- Oyunun içinde, yalnız Emir'e açık Stüdyo (`/studyo`).
- Karakter paketi: oyunun okuduğu tek biçim (veri + doku sayfaları); kukla da bu biçime geçer.
- Videodan içe aktarma tarayıcıda ve ekran kartında: yeşil fon silme, gölge/dış hat, çekim bulma, döngü, zamanlama.
- Düzenleyici: hareket listesi ve durumları, kare zaman çizelgesi, kare verisi bütçesi, fareyle kutu düzenleme,
  özel hareket ve imza kombo kartları, doğrulayıcı sonucu, Stüdyo içinde kuklaya karşı deneme.
- Yayınlama ve sürümler: yayınlanan karakter oyunda seçilir; önceki sürüme dönülebilir.
- Her karakter yayından önce performans bütçesinden geçer (doku belleği, çizim maliyeti).

Hedef olmayanlar:
- Stüdyo içinden Canva'ya bağlanmak (Canva hesabı Emir'in; videolar Canva'da üretilir, Stüdyo'ya dosya olarak gelir).
- Herkese açık karakter paylaşımı; çok kullanıcılı düzenleme.
- 3D'den piksele dönüşüm (onaylı görsel yön videodan HD; Meshy/Mixamo yolu bırakıldı).

Ters hedefler:
- Stüdyo'dan çıkan karakterin oyunda farklı davranması (aynı simülasyon, aynı çizici, aynı veri).
- Emir'in sayı girmek zorunda kalması: her alan iyi bir önerilen değerle gelir; Emir yalnız beğenmediğini değiştirir.
- Yayınlanmış bir karakterin bozuk sürümle değişip geri alınamaması.
- Çocukların fotoğraflarının üçüncü taraf yapay zekâ servislerine gitmesi.

## 3. Yaklaşımlar

| Yol | Kazanç | Bedel | Karar |
| --- | --- | --- | --- |
| Ayrı masaüstü uygulaması | Dosya sistemine tam erişim | Ayrı kurulum, ayrı motor kopyası, oyunla kayma riski | Seçilmedi |
| Oyunun içinde `/studyo` (aynı kod, aynı motor) | Tek kod tabanı; Stüdyo'daki deneme oyunun kendisi; her yerden açılır | Video işleme tarayıcıda olmalı | **Seçildi** |
| Claude'un hattıyla devam (Python) | Hazır | Emir her karakter için Claude'a bağımlı; yavaş | Yalnız geçiş dönemi için |

Video işleme yeri: tarayıcıda, ekran kartında (WebGL2 gölgelendiriciler + WebCodecs). Sunucu (Worker) ağır görüntü
işleyemez; Emir'in bilgisayarındaki ekran kartı bu iş için en hızlı yer (GPU önceliği ilkesi).

Depolama: Cloudflare KV (ücretsiz katman, ödeme kartı gerektirmez; karakter başına ~10 MB, 16 karakter ≈ 160 MB) ve
yayın kaydı için aynı KV. R2 ödeme yöntemi istediği için seçilmedi.

Yetki: hesap sistemi (Aşama 3) gelene dek tek yönetici anahtarı — Worker gizli değişkeni; Emir Cloudflare panelinde bir
kez tanımlar, Stüdyo'da bir kez girer (tarayıcıda saklanır). Anahtar depoya ve sohbete girmez.

## 4. Tasarım

### 4.1 Karakter paketi (`CharPack`)

- `pack.json`: kimlik, ad, sürüm, `FighterDef` (kare verisi, kutular, özel hareketler, imza kombolar, kombo listesi),
  canlandırmalar (durum/saldırı → kare dizisi; her kare: sayfa, kaynak dikdörtgen, ayak noktası, süre), renk seçenekleri
  (kıspet maskesi), performans özeti (doku belleği, sayfa sayısı).
- Doku sayfaları: `sayfa_N.webp` (renk), `maske_N.webp` (tek kanal boya maskesi).
- Paket özeti (hash) çevrim içi eşleşmede iki tarafın aynı paketi kullandığını doğrular.
- Kukla da paket olur (kutu çizimli, doku yok); oyun yalnız paket okur.

### 4.2 Oyunda resimli dövüşçü

- Simülasyon değişmez; çizim dövüşçünün durumundan (durum, kare, saldırı) canlandırma karesini seçer.
- Eksik canlandırma: paket doğrulaması yayını engeller (oyunda eksik kare olmaz). Geliştirme sırasında yer tutucu.
- Boya maskesiyle renk seçenekleri gölgelendiricide (görsel kanıttaki gibi); aynı karakter seçilince 2. renk.

### 4.3 Hareket şablonu (KOF seti)

Zorunlu: bekle, yürü ileri/geri, atıl, geri sıçra, çömel (giriş + duruş), zıpla (dikey/ileri/geri), blok (ayakta,
çömelik), vurulma (hafif, ağır, çömelik, havada), yere düşme, yerde yatma, kalkma, KO; 4 ayakta, 4 çömelik, 4 havada
normal; karakterin özel hareketleri. İsteğe bağlı: giriş, zafer, süper (1d).

### 4.4 Videodan içe aktarma

1. Emir yeşil fonlu videoyu sürükler (Canva, 16:9, sabit kamera).
2. Çekimler bulunur (kesme noktaları); her çekim bir kart olur, Emir kartı bir harekete sürükler.
3. Ekran kartında: yerel arka plan tahmini, yeşil/fark alfa, yer gölgesi temizliği, kenar kapatma, çizgi film gölgesi,
   2 px dış hat, kıspet maskesi. Sonuç: şeffaf kareler.
4. Kök hareket (kalça izi), döngü noktası önerisi, kare bütçesine göre yeniden zamanlama (ör. hafif yumruk 4/3/9).
5. Kutular: vurulma kutusu silüetten; vuruş kutusu saldırı karesinde en uzak uzuv noktasından önerilir.

### 4.5 Düzenleyici

- Sol: hareket listesi (eksik / hazır / uyarı). Orta: oynatıcı (60 Hz, ileri-geri kare, döngü), kutular üstte.
  Sağ: kare verisi (başlangıç/aktif/toparlanma, hasar, sersemletme), komut ve imza kombo kartları.
- Doğrulayıcı her değişiklikte çalışır (kombolar gerçek mi, eksik hareket var mı, bütçe aşıldı mı).
- "Dene": Stüdyo içinde Antrenman (aynı simülasyon ve çizici), kuklaya karşı.

### 4.6 Yayınlama

- "Yayınla": paket KV'ye yüklenir, yayın kaydına yeni sürüm yazılır; oyun açılışta yayın kaydını okur.
- "Geri al": önceki sürüm yayın kaydında etkin yapılır.
- Yayından önce zorunlu denetim: eksiksiz hareket seti, doğrulayıcı geçti, performans bütçesi.

### 4.7 Performans bütçesi (karakter başına)

- Doku belleği (ekran kartında): karakter başına ≤ 128 MB; fazlası uyarı. Sıkıştırmasız RGBA piksel başına 4 bayt
  (4096² sayfa ≈ 67 MB): pehlivanın bugünkü 11 hareketi bile ~164 MB. Tam set (~600 kare) için sıkıştırılmış doku
  (KTX2/Basis → BC7 / ASTC / ETC2, piksel başına 1 bayt) şart; S3'ün çıktısı bu biçimde. S1'de yalnız uyarı.
- Çizim: dövüşçü başına ≤ 2 çizim çağrısı (sayfa değişimi), karede doku yükleme yok.
- Kare sayısı: hareket başına önerilen üst sınır (bekle ≤ 24, normal ≤ 16 …); fazlası birleştirilir.

## 5. Bölümler (ayrı ayrı teslim)

- **S1 Paket ve oyunda resimli dövüşçü:** paket biçimi, yükleyici, çizim, durum→canlandırma eşlemesi, kukla pakete;
  pehlivanın mevcut hareketleriyle Antrenman'da deneme (eksik hareketler yer tutucu).
- **S2 Stüdyo düzenleyicisi:** `/studyo` (yerelde açık, yayında yönetici anahtarıyla), liste, oynatıcı, zamanlama,
  kutu düzenleme, kartlar, doğrulayıcı, deneme. Paket dışa/içe aktarma (dosya).
- **S3 Videodan içe aktarma:** tarayıcıda, ekran kartında; Python hattının karşılığı.
- **S4 Yayınlama:** KV, yönetici anahtarı, sürümler, geri alma; oyun yayın kaydından okur.
- **S5 Pehlivan tam set:** eksik hareketlerin videoları (Canva, her üretim Emir onaylı) → Stüdyo → yayın. İlk gerçek
  karakter.

## 6. Kararlar ve uygulayıcıya bırakılanlar

Claude'un kararları: Stüdyo oyunun içinde; işleme tarayıcıda/GPU'da; KV + yönetici anahtarı; hareket şablonu; bütçe
değerleri. Uygulayıcıya: dosya düzeni, gölgelendirici ayrıntıları, düzenleyici yerleşimi (Claude Design'da tasarlanıp
Emir'e gösterilir — arayüz kuralı).

## 7. S3 kesin kararları (2026-12-28, Emir onayı: "S3'e başla")

- **Kapsam:** ekran 22 (Videodan ekle); Pehlivan'a hareket ekleme/değiştirme; "Yeni karakter" kartı; bütçe. 3D denemesi
  S5'in başına bırakıldı (3D çıktı da yeşil fonlu video olarak aynı ekrandan geçebilir). Yayınlama S4'te: S3'te eklenenler
  taslaktır, Emir'in tarayıcısında durur.
- **Doku sıkıştırma (4.7'yi değiştirir):** KTX2/Basis yerine WebP dosya + yüklemede ekran kartında BC7 (renk) ve yarı
  çözünürlükte BC4 (maske). Neden: dosya ~4 kat küçük kalır, eski paketler de kazanır, 1–2 MB'lık çözücü/kodlayıcı WASM
  gerekmez. BC7 masaüstü tarayıcıların hepsinde var (hedef: bilgisayar); yoksa bugünkü sıkıştırmasız yol. Bütçe hesabı
  sıkıştırılmış boyuttur: piksel başına 1 + 0,125 bayt.
- **Sayfalar hareket başına:** içe aktarılan her hareket kendi sayfasını (gerekirse sayfalarını) üretir; dosya adı içeriğin
  özetidir. Hareket değişince eski sayfası pakete yük olmaz; eskileri yeniden kodlamak (kalite kaybı) gerekmez.
- **Çekim:** kesme noktası ya da duruşa dönüş. Başlangıç, bitiş, vuruş karesi ve yön elle değiştirilebilir.
- **Zamanlama oyundan gelir:** saldırıda kare verisi (başlangıç/vuruş/toparlanma), yürüyüşte dövüşçünün hızı değişmez;
  video karesi ona uydurulur. Oyun dengesi video yüzünden kaymaz.
- **Kutular:** vuruş kutusu her yeni saldırı çiziminde uçtan önerilir; vurulma kutusu yalnız o duruşun çizimi ilk kez
  geliyorsa silüetten önerilir (ayarlanmış değer ezilmez). Hepsi tek geri alma adımı.
- **Hayalet figür:** yapay zekânın eklediği sabit, yarı saydam ikinci figür kendiliğinden fon sayılır.
- **Tarayıcı:** WebCodecs + WebGL2 gerekir; yoksa ekran nedenini söyler, Stüdyo'nun geri kalanı çalışır.
